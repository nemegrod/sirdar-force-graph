import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceRadial,
  forceSimulation,
  forceX,
  forceY,
} from 'd3-force';
import type { Simulation, SimulationNodeDatum } from 'd3-force';
import type { ModelLink, Graph, NodeId } from '../data/graph.js';
import type { LayoutKind, ResolvedSettings } from '../types.js';
import type { Point } from '../view/types.js';
import type { Drawing } from '../data/forms.js';
import { overhang } from './contour.js';
import { nodeExtent, nodeReach } from './geometry.js';
import type { Extent } from './geometry.js';
import { layoutTargets } from './layout-targets.js';
import type { LayoutTarget } from './layout-targets.js';

export interface SimNode extends SimulationNodeDatum {
  readonly id: NodeId;
  /** Half the width. */
  radius: number;
  picture: Drawing | null;
  /** How far the lines of a picture go beyond the circle with the radius. */
  overhang: number;
  /** The disc the node takes against collision. */
  reach: number;
  /** The box the fit takes, with rings, label and loops. */
  extent: Extent;
  x: number;
  y: number;
}

export interface Arrangement {
  readonly nodes: ReadonlySet<NodeId>;
  readonly links: readonly ModelLink[];
  readonly layout: LayoutKind;
  readonly linkDistance: number;
  readonly repulsion: number;
  readonly focusRoot: NodeId | null;
  readonly settings: Pick<ResolvedSettings, 'layout' | 'spacing' | 'labels'>;
  /** That of the labels, in px. */
  readonly fontSize: number;
}

const NO_EXTENT: Extent = { left: 0, right: 0, top: 0, bottom: 0 };

/**
 * `link` is a factor of D3's default strength, `charge` one of the repulsion;
 * the others are the strengths of the pulls.
 */
export const LAYOUT_FORCES = {
  force: { link: 1, charge: 1 },
  layered: { link: 0.2, charge: 0.3, row: 0.9 },
  radial: { link: 0.2, charge: 0.3, ring: 0.9 },
  grouped: { link: 0.03, charge: 0.3, cluster: 0.25 },
} as const;

/** The forces that a new arrangement does not take over from the old one. */
const REPLACED_FORCES = ['link', 'x', 'y', 'radial'] as const;
const ALL_FORCES = [...REPLACED_FORCES, 'charge', 'collide'] as const;

/** What the forces leave of an overlap when they have settled, in px. */
const TOLERANCE = 1;

/** D3's default spiral, on which it starts the nodes. */
const SPIRAL_RADIUS = 10;
const SPIRAL_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** The alpha the run is held near while a node is dragged. */
export const DRAG_ALPHA = 0.3;

export const ALPHA_DECAY = 0.03;
export const ALPHA_MIN = 0.01;
/** The longest a frame is held up when the run is not drawn. */
const SLICE_MS = 12;

/** Where every node was, and how far the run had come. */
export interface LayoutSnapshot {
  readonly positions: ReadonlyMap<NodeId, Point>;
  readonly alpha: number;
}

interface EngineEvents {
  tick(): void;
  settled(): void;
  fail(error: unknown): void;
}

/**
 * One force simulation over the shown nodes. A node object lives as long as its
 * node is in the data, so a hidden node keeps its place. A node is fixed while it is dragged,
 * pinned or held, in this order of priority.
 */
export class LayoutEngine {
  private nodes = new Map<NodeId, SimNode>();
  private readonly simulation: Simulation<SimNode, undefined>;
  private readonly on: EngineEvents;
  private graph: Graph;
  private frame: number | null = null;
  private held: readonly SimNode[] = [];
  private pins: ReadonlySet<NodeId> = new Set();
  /** The nodes being dragged and where they were before; first the one held. */
  private readonly drag = new Map<SimNode, Point>();
  private linkDistance = 0;
  /** What the reaches and extents were last measured for. */
  private measured = '';

  constructor(graph: Graph, on: EngineEvents) {
    this.on = on;
    this.graph = graph;
    this.simulation = forceSimulation<SimNode>()
      .stop()
      .alphaDecay(ALPHA_DECAY)
      .alphaMin(ALPHA_MIN)
      .on('tick', () => on.tick())
      .on('end', () => {
        this.release();
        on.settled();
      });
    this.setGraph(graph);
  }

  /**
   * Takes over new data. What stays keeps its place, speed and pin; what is new
   * gets a place of D3's spiral. An arrangement must follow, which gives the
   * nodes their measures and the forces that this takes away.
   */
  setGraph(graph: Graph): void {
    this.graph = graph;
    this.measured = '';
    const before = this.nodes;
    this.nodes = new Map();
    for (const { id, radius, picture } of graph.nodes.values()) {
      // D3 replaces the missing numbers by its spiral, in node order.
      const empty = {
        overhang: 0,
        reach: 0,
        extent: NO_EXTENT,
        x: NaN,
        y: NaN,
      };
      const node = before.get(id) ?? { id, radius, picture, ...empty };
      node.radius = radius;
      node.picture = picture;
      node.overhang = picture === null ? 0 : overhang(picture, radius);
      this.nodes.set(id, node);
    }
    if (
      before.size === this.nodes.size &&
      [...before.keys()].every((id) => this.nodes.has(id))
    ) {
      return;
    }
    // There is no half drag.
    if ([...this.drag.keys()].some(({ id }) => !graph.nodes.has(id))) {
      this.cancelDrag();
    }
    this.held = this.held.filter(({ id }) => graph.nodes.has(id));
    this.pins = new Set([...this.pins].filter((id) => graph.nodes.has(id)));
    // The forces hold nodes that may be gone.
    for (const name of ALL_FORCES) this.simulation.force(name, null);
    this.simulation.nodes([...this.nodes.values()]);
  }

  /**
   * True when one of the nodes given has less room than the spacing demands:
   * another shown node reaches into its own, or a link of it is too short. To be
   * asked after an arrangement.
   */
  isTight(
    changed: ReadonlySet<NodeId>,
    links: readonly ModelLink[],
    minLinkLength: number,
  ): boolean {
    const near = (a: SimNode, b: SimNode, least: number) =>
      a !== b && Math.hypot(a.x - b.x, a.y - b.y) < least - TOLERANCE;
    const shown = this.simulation.nodes();
    return (
      shown.some(
        (a) =>
          changed.has(a.id) && shown.some((b) => near(a, b, a.reach + b.reach)),
      ) ||
      links.some(({ source, target }) => {
        if (!changed.has(source) && !changed.has(target)) return false;
        const [a, b] = [this.node(source), this.node(target)];
        return near(a, b, roomOf(a) + roomOf(b) + minLinkLength);
      })
    );
  }

  node(id: NodeId): SimNode {
    const node = this.nodes.get(id);
    if (node === undefined) throw new Error('unknown node');
    return node;
  }

  /** Sets the nodes, targets and forces; starts nothing. */
  arrange({
    nodes,
    links: shown,
    layout,
    linkDistance,
    repulsion,
    focusRoot,
    settings,
    fontSize,
  }: Arrangement): void {
    const { minLinkLength } = settings.spacing;
    this.linkDistance = linkDistance;
    this.measure(settings, fontSize);
    const links = shown
      .filter(({ source, target }) => source !== target)
      .map(({ source, target }) => ({ source, target }));
    const targets = layoutTargets(
      layout,
      [...nodes].map((id) => {
        const node = this.node(id);
        const { group = null, level = null } = this.graph.nodes.get(id) ?? {};
        return { id, group, level, radius: roomOf(node), reach: node.reach };
      }),
      links,
      { focusRoot, linkDistance, minLinkLength },
    );
    const forces = LAYOUT_FORCES[layout];
    // Longer where large ends would leave too little line between them. Read
    // by the ids, before D3 replaces them by the nodes.
    const distances = links.map(({ source, target }) =>
      Math.max(
        linkDistance,
        roomOf(this.node(source)) + roomOf(this.node(target)) + minLinkLength,
      ),
    );

    // D3 initialises every force again when the nodes change, and the old
    // targets lack the new nodes.
    for (const name of REPLACED_FORCES) this.simulation.force(name, null);
    this.simulation.nodes([...nodes].map((id) => this.node(id)));

    const link = forceLink<SimNode, (typeof links)[number]>(links)
      .id(({ id }) => id)
      .distance((_, index) => distances[index] ?? linkDistance);
    this.simulation
      .force('link', link)
      .force(
        'charge',
        forceManyBody()
          .strength(-repulsion * forces.charge)
          .distanceMax(settings.layout.repulsionReach),
      )
      .force(
        'collide',
        forceCollide<SimNode>(({ reach }) => reach).iterations(2),
      );
    // D3's default knows the links only once the force is in the simulation.
    const standard = link.strength();
    link.strength(
      (each, index, all) => forces.link * standard(each, index, all),
    );
    this.pull(layout, targets, settings.layout.centrePull);
  }

  /** Ends the run and puts the free shown nodes back on the starting spiral. */
  scatter(): void {
    this.stop();
    this.simulation.nodes().forEach((node, index) => {
      if (this.pins.has(node.id) || this.isDragged(node)) return;
      const radius = SPIRAL_RADIUS * Math.sqrt(0.5 + index);
      const angle = index * SPIRAL_ANGLE;
      Object.assign(node, {
        x: radius * Math.cos(angle),
        y: radius * Math.sin(angle),
        vx: 0,
        vy: 0,
      });
    });
  }

  /** Takes steps at once, without events. */
  advance(steps: number): void {
    this.simulation.tick(steps);
  }

  /** Fixes a newly pinned node where it is and frees an unpinned one. */
  setPins(pins: ReadonlySet<NodeId>): void {
    for (const id of this.pins) {
      const node = this.node(id);
      if (!pins.has(id) && !this.isDragged(node) && !this.held.includes(node)) {
        free(node);
      }
    }
    for (const id of pins) {
      const node = this.node(id);
      if (!this.pins.has(id) && !this.isDragged(node)) fix(node);
    }
    this.pins = pins;
  }

  /**
   * Takes hold of nodes, the first of which follows the pointer. With `animate`
   * the other nodes adjust around them while they move, warming up gradually;
   * without, no run is started.
   */
  beginDrag(ids: readonly NodeId[], animate: boolean): void {
    this.drag.clear();
    for (const id of ids) {
      const node = this.node(id);
      this.drag.set(node, { x: node.x, y: node.y });
      fix(node);
    }
    if (!animate) return;
    // A drag is a new reaction: nodes held for the one before are free.
    this.release();
    this.simulation
      .alpha(Math.max(this.simulation.alpha(), ALPHA_MIN))
      .alphaTarget(DRAG_ALPHA)
      .restart();
  }

  /** Moves the first node there, and the others by the same offset. */
  dragTo(at: Point): void {
    const [first] = this.drag.values();
    if (first === undefined) return;
    for (const [node, from] of this.drag) {
      const x = at.x + (from.x - first.x);
      const y = at.y + (from.y - first.y);
      Object.assign(node, { x, y, fx: x, fy: y, vx: 0, vy: 0 });
    }
  }

  /** Leaves the nodes fixed where they are; the pins follow from the state. */
  endDrag(): void {
    this.drag.clear();
    this.simulation.alphaTarget(0);
  }

  /** Puts the nodes back to their places, fixed only if they are pinned. */
  cancelDrag(): void {
    if (this.drag.size === 0) return;
    for (const [node, from] of this.drag) {
      Object.assign(node, { ...from, vx: 0, vy: 0 });
      if (this.pins.has(node.id)) fix(node);
      else free(node);
    }
    this.endDrag();
  }

  /**
   * Spaces newcomers evenly around a node, a link's length away. A pinned one
   * stays where it is; the others keep the angles they would have with it.
   */
  placeAround(centre: NodeId, newcomers: readonly NodeId[]): void {
    const { x, y } = this.node(centre);
    newcomers.forEach((id, index) => {
      if (this.pins.has(id)) return;
      const angle = (2 * Math.PI * index) / newcomers.length;
      Object.assign(this.node(id), {
        x: x + this.linkDistance * Math.cos(angle),
        y: y + this.linkDistance * Math.sin(angle),
        vx: 0,
        vy: 0,
      });
    });
  }

  /** A node being dragged is recorded where it was before the drag. */
  snapshot(): LayoutSnapshot {
    const positions = new Map<NodeId, Point>(
      [...this.nodes].map(([id, { x, y }]) => [id, { x, y }]),
    );
    for (const [{ id }, from] of this.drag) positions.set(id, { ...from });
    return { positions, alpha: this.simulation.alpha() };
  }

  /**
   * Puts every node back that is not pinned. The answer is the alpha to resume
   * with when the run had not settled, else null.
   */
  restore({ positions, alpha }: LayoutSnapshot): number | null {
    this.stop();
    for (const [id, { x, y }] of positions) {
      const node = this.node(id);
      if (!this.pins.has(id) && !this.isDragged(node)) {
        Object.assign(node, { x, y, vx: 0, vy: 0 });
      }
    }
    this.simulation.alpha(alpha);
    return alpha >= ALPHA_MIN ? alpha : null;
  }

  /**
   * Runs the layout, drawn step by step or only reported when settled. Held
   * nodes stay where they are until the run ends.
   */
  heat(
    alpha: number,
    {
      animate,
      held,
    }: { animate: boolean; held?: ReadonlySet<NodeId> | undefined },
  ): void {
    this.stop();
    this.held = [...(held ?? [])].map((id) => this.node(id));
    for (const node of this.held) fix(node);
    this.simulation.alpha(Math.max(this.simulation.alpha(), alpha));
    if (animate) this.simulation.restart();
    else this.slice();
  }

  stop(): void {
    this.simulation.stop();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.release();
  }

  /** Gives every node its reach and extent, when what they follow is new. */
  private measure(
    { spacing, labels }: Arrangement['settings'],
    fontSize: number,
  ): void {
    const { aroundNode } = spacing;
    const { maxLength } = labels;
    const key = [aroundNode, maxLength, fontSize].join();
    if (key === this.measured) return;
    this.measured = key;
    for (const node of this.nodes.values()) {
      const { label, square } = this.graph.nodes.get(node.id) ?? {
        label: '',
        square: false,
      };
      // The loops of the full graph, in the order of their places.
      const loops = (this.graph.linksByNode.get(node.id) ?? [])
        .filter(({ source, target }) => source === target)
        .sort((a, b) => a.bend.index - b.bend.index)
        .map(({ always, name }) => (always ? name : null));
      node.reach = nodeReach(roomOf(node), square, aroundNode);
      const { radius, picture } = node;
      node.extent = nodeExtent({ radius, square, picture }, label, loops, {
        fontSize,
        maxLength,
      });
    }
  }

  /** The forces that draw each node to its place in the layout. */
  private pull(
    layout: LayoutKind,
    targets: ReadonlyMap<NodeId, LayoutTarget>,
    centrePull: number,
  ): void {
    const { layered, radial, grouped } = LAYOUT_FORCES;
    const point = ({ id }: SimNode): Point => {
      const target = targets.get(id);
      return target?.kind === 'point' ? target : { x: 0, y: 0 };
    };
    switch (layout) {
      case 'force':
        this.simulation
          .force('x', forceX(0).strength(centrePull))
          .force('y', forceY(0).strength(centrePull));
        break;
      case 'layered':
        this.simulation.force('x', forceX(0).strength(centrePull)).force(
          'y',
          forceY<SimNode>(({ id }) => {
            const target = targets.get(id);
            return target?.kind === 'row' ? target.y : 0;
          }).strength(layered.row),
        );
        break;
      case 'radial':
        this.simulation.force(
          'radial',
          forceRadial<SimNode>(({ id }) => {
            const target = targets.get(id);
            return target?.kind === 'ring' ? target.r : 0;
          }).strength(radial.ring),
        );
        break;
      case 'grouped':
        this.simulation
          .force(
            'x',
            forceX<SimNode>((node) => point(node).x).strength(grouped.cluster),
          )
          .force(
            'y',
            forceY<SimNode>((node) => point(node).y).strength(grouped.cluster),
          );
        break;
    }
  }

  private release(): void {
    for (const node of this.held) {
      if (!this.pins.has(node.id) && !this.isDragged(node)) free(node);
    }
    this.held = [];
  }

  private isDragged(node: SimNode): boolean {
    return this.drag.has(node);
  }

  private slice(): void {
    try {
      const start = performance.now();
      while (this.simulation.alpha() >= ALPHA_MIN) {
        if (performance.now() - start >= SLICE_MS) {
          this.frame = requestAnimationFrame(() => this.slice());
          return;
        }
        this.simulation.tick();
      }
      this.frame = null;
      this.release();
      this.on.settled();
    } catch (error) {
      this.on.fail(error);
    }
  }
}

/** The radius with what the lines of a picture add to it. */
const roomOf = ({ radius, overhang: more }: SimNode) => radius + more;

/** False when the user asks for reduced motion. */
export function animates(): boolean {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function fix(node: SimNode): void {
  node.fx = node.x;
  node.fy = node.y;
}

function free(node: SimNode): void {
  node.fx = null;
  node.fy = null;
}
