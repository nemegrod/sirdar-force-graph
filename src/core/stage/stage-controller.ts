import { select } from 'd3-selection';
import type { Selection } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import type { D3ZoomEvent, ZoomBehavior } from 'd3-zoom';
import type { Graph, LinkId, ModelLink, NodeId } from '../data/graph.js';
import { DEFAULT_TEXTS } from '../texts.js';
import type { GraphTexts } from '../texts.js';
import type { Insets, ResolvedSettings } from '../types.js';
import type {
  CameraRequest,
  DerivedView,
  StageHandle,
  Point,
  ViewAction,
  ViewState,
  ZoomLimits,
} from '../view/types.js';
import {
  centreCamera,
  fitCamera,
  freeRegion,
  pointCamera,
  resizeCamera,
  revealCamera,
  FOCUS_MARGIN,
  ZOOM_STEP,
  pinchCamera,
  zoomCamera,
} from './camera.js';
import type { Camera, Region, Size } from './camera.js';
import {
  actsOnce,
  entryNode,
  keyCommand,
  nearestNode,
  nodeActionOf,
  nodeCommandAction,
  STEPS,
} from './keyboard.js';
import type { Direction, PlacedNode } from './keyboard.js';
import { Fingers, NEAR } from './fingers.js';
import { animates, LayoutEngine } from './layout-engine.js';
import type { LayoutSnapshot, SimNode } from './layout-engine.js';
import {
  appendHatch,
  Arrowheads,
  joinLinkLabels,
  joinLinks,
  joinNodes,
  linkMiddles,
  markLinkNames,
  markNodes,
  Outsides,
  placeMarks,
  setKeyboardRing,
} from './marks.js';
import type { HoverContent } from './marks.js';
import { Images } from './images.js';
import { joinLinkMarks, nameBelow, placeLinkMarks } from './link-marks.js';
import { CLICK_DISTANCE, NodeDrag } from './node-drag.js';
import {
  acted,
  endsFocusByRestore,
  endsReset,
  groupOf,
  revealedNode,
  showsSame,
  sizeText,
} from './stage-input.js';
import type { StageInput } from './stage-input.js';

/** What the tooltip says, and where the pointer is on the stage. */
export interface HoverInfo {
  readonly content: HoverContent;
  readonly at: Point;
}

export interface StageCallbacks {
  dispatch(this: void, action: ViewAction): void;
  hover(this: void, info: HoverInfo | null): void;
  /** The menu of a node is asked for, at a point of the window. */
  onNodeMenu(this: void, node: NodeId, at: Point): void;
  /** A press on the graph ends the open menu. */
  onCloseMenu(this: void): void;
  /** A zoom limit is reached or left. */
  onZoomLimits(this: void, limits: ZoomLimits): void;
  /** Says what a keyboard move did, for a screen reader. */
  announce(this: void, text: string): void;
  /** The graph is on screen for the first time. */
  drawn(this: void): void;
  /** The room that parts over the graph take, inside the insets. */
  reserved(this: void): Insets;
  /** Ends the graph with an exception. */
  fail(this: void, error: unknown): void;
}

/** Steps taken before the first drawing, so that the first fit is of a spread. */
const FIRST_STEPS = 30;
/** The font size of the labels where the browser tells none. */
const FONT_SIZE = 12;
/** How far one press of Shift with an arrow key pans. */
const PAN_STEP = 80;
/** How strongly a new or reset arrangement stirs the layout. */
const ARRANGEMENT_HEAT = 1;
/** How strongly nodes that missed an arrangement stir the layout. */
const MISSED_HEAT = 0.5;
/** How strongly a focus stirs the layout. */
const FOCUS_HEAT = 0.5;
/** How strongly another shown set stirs the layered, radial and grouped one. */
const SHOWN_HEAT = 0.5;
/** How strongly new nodes and links, or other clusters, stir the layout. */
const DATA_HEAT = 0.5;
/** How strongly nodes of another size that lack room stir the layout. */
const SIZE_HEAT = 0.3;
/** How strongly the layout is stirred to place a node that was unpinned. */
const UNPIN_HEAT = 0.3;
/** How strongly the layout is stirred by another link distance or repulsion. */
const SLIDER_HEAT = 0.3;
/** On what took focus after a pointer press: no ring, label or outline. */
const QUIET_FOCUS = 'is-quiet-focus';

/** A run of the layout that a change asks for. */
interface Run {
  readonly alpha: number;
  readonly held?: ReadonlySet<NodeId> | undefined;
}

/** The full graph as it was when a focus began. */
interface FocusSnapshot {
  readonly layout: LayoutSnapshot;
  readonly camera: Camera;
  /** The stage size that the camera was for. */
  readonly size: Size;
  readonly linkDistance: number;
  readonly repulsion: number;
  readonly view: DerivedView;
  readonly missed: ReadonlySet<NodeId>;
}

const NO_GRAPH: Graph = {
  nodes: new Map(),
  links: [],
  linksByNode: new Map(),
  neighbours: new Map(),
};
const NONE: ReadonlySet<string> = new Set();

/** What an update does with the nodes: the run it asks for, if any. */
interface Moved {
  readonly run: Run | null;
  /** Nodes that missed an arrangement and are shown with this update. */
  readonly found: ReadonlySet<NodeId>;
}

type Group = Selection<SVGGElement, unknown, null, undefined>;

/**
 * Owns everything inside the graph's `<svg>`. Nothing is drawn or laid out until
 * it has both an input and a stage size.
 */
export class StageController {
  private readonly svg: Selection<SVGSVGElement, unknown, null, undefined>;
  private readonly viewLayer: Group;
  private readonly linkLayer: Group;
  private readonly nodeLayer: Group;
  private readonly heads: Arrowheads;
  private readonly outsides: Outsides;
  private readonly images: Images;
  /** The computed font size, read when the nodes are arranged. */
  private textSize = FONT_SIZE;
  private readonly hatchId: string;
  private readonly engine: LayoutEngine;
  private graph: Graph = NO_GRAPH;
  private readonly callbacks: StageCallbacks;

  private input: StageInput | null = null;
  private size: Size | null = null;
  private camera: Camera = { x: 0, y: 0, k: 1 };
  private started = false;
  private drawn = false;
  /** True while the camera follows the running layout. */
  private following = false;
  /** The node the camera follows; null when it fits the graph. */
  private followed: NodeId | null = null;
  /** The unfinished run of the layout; null once it has settled. */
  private run: Run | null = null;
  /** True while the controller itself moves the camera. */
  private moving = false;
  private limits: ZoomLimits = { atMin: false, atMax: false };
  /** True from a press on the graph until the browser has focused for it. */
  private pressed = false;
  /** True while focus is put on the graph because its node is gone. */
  private returningFocus = false;
  /** True while the window is away and the graph itself keeps the focus. */
  private awayWithFocus = false;
  private lastFocused: NodeId | null = null;
  /** The element of the node that has keyboard focus. */
  private focusedElement: SVGGElement | null = null;
  /** True from a press until its click, which a pan takes away. */
  private unclicked = false;
  /** True from a press that closed a menu until the next click sequence. */
  private swallowing = false;
  /** Dropped by a change or reset of the layout. */
  private beforeFocus: FocusSnapshot | null = null;
  /** The nodes whose place belongs to an earlier arrangement. */
  private missed: ReadonlySet<NodeId> = new Set();
  /** Where the node with keyboard focus was, when new data took it away. */
  private goneFrom: Point | null = null;
  /** True when the last press anywhere in the window was a key. */
  private keyWasLast = true;
  /** The element that has focus without showing it. */
  private quiet: Element | null = null;
  /** The nodes that have a place in this focus, the hidden ones included. */
  private arranged = new Set<NodeId>();
  private hovered: Element | null = null;
  private readonly zoom: ZoomBehavior<SVGSVGElement, unknown>;
  private readonly nodeDrag: NodeDrag;
  private readonly fingers: Fingers;
  /** A finger holds down the button of the mouse it stands for. */
  private fingerDown = false;
  /** True while the 3D graph is in view and this one is not. */
  private away = false;
  /** The places as they were last seen, taken when the graph was hidden. */
  private seenPlaces: ReadonlyMap<NodeId, Point> | null = null;

  /** The commands of the view controls. Each but `unpinAll` ends following. */
  readonly handle: StageHandle = {
    zoomIn: () => this.command(() => this.zoomBy(ZOOM_STEP)),
    zoomOut: () => this.command(() => this.zoomBy(1 / ZOOM_STEP)),
    fit: () => this.command(() => this.fit()),
    centreView: () => this.command(() => this.centre()),
    unpinAll: () => this.callbacks.dispatch({ type: 'unpinAll' }),
  };

  constructor(
    svg: SVGSVGElement,
    /** Begins the id of every element that needs one; no two graphs share it. */
    prefix: string,
    callbacks: StageCallbacks,
  ) {
    this.hatchId = `${prefix}-hatch`;
    this.callbacks = callbacks;
    this.svg = select<SVGSVGElement, unknown>(svg);
    const defs = this.svg.append('defs');
    appendHatch(defs, this.hatchId);
    this.heads = new Arrowheads(defs, prefix);
    this.outsides = new Outsides(defs, prefix);
    this.images = new Images(() => this.guard(() => this.showImages()));
    this.viewLayer = this.svg.append('g').attr('class', 'sfg-view');
    // Must stay before `svg.call(this.zoom)` below: `d3-zoom` stops `wheel` and
    // `mousedown` for the listeners added after its own, so `wheel.page` and
    // `mousedown.stage` would not run.
    this.listen();
    window.addEventListener('keydown', this.keyPressed, true);
    window.addEventListener('pointerdown', this.pointerPressed, true);
    this.linkLayer = this.viewLayer
      .append('g')
      .attr('class', 'sfg-links')
      .attr('aria-hidden', 'true');
    this.nodeLayer = this.viewLayer.append('g').attr('class', 'sfg-nodes');
    this.engine = new LayoutEngine(NO_GRAPH, {
      tick: () => this.guard(() => this.redraw()),
      settled: () => this.guard(() => this.settled()),
      fail: (error) => this.fail(error),
    });
    this.zoom = zoom<SVGSVGElement, unknown>()
      // The size the controller knows, not one read from the element.
      .extent(() => [
        [0, 0],
        [this.size?.width ?? 0, this.size?.height ?? 0],
      ])
      .clickDistance(CLICK_DISTANCE)
      .touchable(false)
      .on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) =>
        this.guard(() => this.zoomed(event)),
      );
    // A double-click on the graph does not zoom.
    this.svg.call(this.zoom).on('dblclick.zoom', null);
    this.nodeDrag = new NodeDrag(svg, NO_GRAPH, this.engine, {
      begun: () => {
        // With motion, taking a node restarts the layout; a camera request
        // that arrives before it has settled must follow.
        if (animates()) this.run = { alpha: 0 };
        this.following = false;
        this.hover(null);
      },
      group: (node) =>
        this.input === null
          ? [node]
          : groupOf(this.input.state, this.input.view, node),
      moved: () => this.place(),
      reveal: (at) => this.reveal(at),
      scale: () => this.camera.k,
      pin: (node) => callbacks.dispatch({ type: 'pinNode', node }),
      announce: callbacks.announce,
      texts: () => this.texts(),
      guard: (run) => this.guard(run),
    });
    this.fingers = this.fingersOn(svg);
  }

  update(input: StageInput): void {
    const previous = this.input;
    // Before anything else, while the elements are those of the old graph.
    if (input.graph !== this.graph) this.setGraph(input);
    this.input = input;
    const { min, max } = input.settings.zoom;
    this.zoom.scaleExtent([min, max]);
    // Before anything reads the size.
    const svg = this.svg.node();
    if (svg !== null) sizeText(svg, input);
    if (!this.started || previous === null) {
      this.start();
      return;
    }
    const { diff } = input;
    const structure = diff?.structure === true;
    if (
      min !== previous.settings.zoom.min ||
      max !== previous.settings.zoom.max
    ) {
      this.zoomBy(1);
      this.reportLimits();
    }
    if (input.menuOpen !== previous.menuOpen) this.menuChanged(input.menuOpen);
    // Before the snapshot of a focus and before the node's element goes.
    this.nodeDrag.cancelIfHidden(input.view.shownNodes);
    const { pins } = input.state;
    const unpinned = [...previous.state.pins].some((id) => !pins.has(id));
    // Before a snapshot is restored, which leaves the pinned nodes alone.
    if (pins !== previous.state.pins) this.engine.setPins(pins);
    // By content: a new view of the same nodes and links is no change.
    const changed = structure || !showsSame(previous.view, input.view);
    // Before anything of the new input touches the layout.
    if (
      previous.state.focus === null &&
      input.state.focus !== null &&
      this.size !== null
    ) {
      this.beforeFocus = {
        layout: this.engine.snapshot(),
        camera: this.camera,
        size: this.size,
        linkDistance: previous.state.linkDistance,
        repulsion: previous.state.repulsion,
        view: previous.view,
        missed: new Set(this.missed),
      };
    }
    const reset = previous.state.layoutReset !== input.state.layoutReset;
    const rearranged = reset || previous.state.layout !== input.state.layout;
    if (rearranged) this.beginArrangement(input);
    const animate = this.animates();
    const resized = differs(previous.state, input.state);
    const rooted = previous.state.focus?.root !== input.state.focus?.root;
    const respaced = otherForces(previous.settings, input.settings);
    const relabelled =
      previous.settings.labels.maxLength !== input.settings.labels.maxLength;
    // Only the boxes for the fit are others then: nothing moves.
    const retexted = textSizeOf(previous) !== textSizeOf(input);
    if (
      changed ||
      resized ||
      rooted ||
      rearranged ||
      respaced ||
      relabelled ||
      retexted ||
      diff !== null
    ) {
      this.arrange(input);
    }
    if (reset) this.engine.scatter();
    // With motion the layout follows the slider; without, it waits for the
    // value to be final.
    const slid = animate
      ? resized
      : previous.state.layoutCommit !== input.state.layoutCommit;
    // Nothing follows the graph once a slider has moved: the camera stays.
    if (
      resized ||
      respaced ||
      previous.state.textSize !== input.state.textSize
    ) {
      this.following = false;
    }
    // Nor after a node action, which neither pans nor zooms; a run goes on.
    const requested = input.state.camera.seq !== previous.state.camera.seq;
    if (!requested && acted(previous.state, input.state)) {
      this.following = false;
    }
    const moved = this.moveNodes(previous, input, changed, rearranged);
    // One update starts at most one run.
    const run =
      moved.run ??
      (slid || respaced
        ? { alpha: SLIDER_HEAT }
        : unpinned
          ? { alpha: UNPIN_HEAT }
          : null);
    if (this.drawn) {
      const redress = relabelled
        ? {
            nodes: input.view.shownNodes,
            links: new Set(input.view.shownLinks.map(({ id }) => id)),
          }
        : diff?.look;
      if (changed || (redress?.nodes.size ?? 0) + (redress?.links.size ?? 0)) {
        this.draw(input, redress);
      } else {
        const renamed = previous.state.linkLabels !== input.state.linkLabels;
        if (renamed) this.labelLinks(input);
        // A name beside a mark stands by the size of the text.
        if (renamed || retexted) this.place();
        this.mark(input);
      }
    }
    const running = run !== null || this.run !== null;
    if (requested) {
      this.moveCamera(input.state.camera, running, animate);
    } else if (
      previous.view.shownNodes.size === 0 &&
      (structure ? input.view.shownNodes.size > 0 : moved.found.size > 0)
    ) {
      // An empty stage has no view worth keeping for nodes placed anew.
      this.follow(null, running, animate);
    }
    // New data ends a focus or what is hidden without a press on a control.
    if (!structure) {
      this.focusAfterReturn(previous.state, input.state);
      this.focusAfterReset(previous, input);
    }
    this.focusAfterReveal(previous, input);
    if (run !== null) this.heat(run.alpha, animate, run.held);
    this.showLabels();
  }

  /**
   * Takes over new data. Nodes in both keep all they have; what names one that
   * is gone goes. The new ones that are not shown have no place yet.
   */
  private setGraph({ graph, view }: StageInput): void {
    const focused = this.focusedElement?.dataset.node;
    this.goneFrom = null;
    if (focused !== undefined && !graph.nodes.has(focused)) {
      const { x, y } = this.engine.node(focused);
      this.goneFrom = { x, y };
    }
    if (this.followed !== null && !graph.nodes.has(this.followed)) {
      this.followed = null;
      this.following = false;
    }
    this.nodeDrag.setGraph(graph);
    this.images.keep(graph);
    this.engine.setGraph(graph);

    const has = (id: NodeId) => graph.nodes.has(id);
    const added = this.started
      ? [...graph.nodes.keys()].filter(
          (id) => !this.graph.nodes.has(id) && !view.shownNodes.has(id),
        )
      : [];
    const missing = (ids: ReadonlySet<NodeId>) =>
      new Set([...[...ids].filter(has), ...added]);
    this.missed = missing(this.missed);
    this.arranged = new Set([...this.arranged].filter(has));
    if (this.beforeFocus !== null) {
      const { layout, missed } = this.beforeFocus;
      this.beforeFocus = {
        ...this.beforeFocus,
        layout: {
          ...layout,
          positions: new Map([...layout.positions].filter(([id]) => has(id))),
        },
        missed: missing(missed),
      };
    }
    this.graph = graph;
  }

  /**
   * Hides the graph while another stage is in view. It still gets every input
   * and size, but moves no focus, reports no zoom limits and computes its runs
   * without drawing them step by step, so that places, pins and camera are as
   * if it had been in view.
   */
  setAway(away: boolean): void {
    if (away === this.away) return;
    this.away = away;
    this.svg.classed('is-away', away);
    this.guard(() => {
      if (away) {
        this.nodeDrag.drop();
        this.hover(null);
        // Before the run goes on, which moves nodes at once.
        this.seenPlaces = this.engine.snapshot().positions;
        // The rest of a run that is under way, from the alpha it has reached.
        if (this.run !== null) this.heat(0, false, this.run.held);
      } else {
        this.seenPlaces = null;
        if (this.drawn) this.redraw();
        this.reportLimits();
      }
    });
  }

  /** Pins a shown node where it stands, unless it is being moved. */
  pin(node: NodeId): void {
    // Until the first drawing it stands nowhere.
    if (!this.drawn || this.nodeDrag.moves(node)) return;
    this.callbacks.dispatch({ type: 'pinNode', node });
  }

  /**
   * Where every node of the graph is, hidden ones included; while the graph is
   * away, where it was when it was hidden.
   */
  places(): ReadonlyMap<NodeId, Point> {
    return this.seenPlaces ?? this.engine.snapshot().positions;
  }

  /** Focus to the node where it enters the graph, without a pan. */
  takeFocus(): void {
    this.guard(() => this.focusWithoutPan(this.entry()));
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const from = this.size;
    this.size = { width, height };
    if (!this.started) {
      this.start();
    } else if (this.drawn && from !== null) {
      this.setCamera(resizeCamera(this.camera, from, this.size));
    }
  }

  destroy(): void {
    window.removeEventListener('keydown', this.keyPressed, true);
    window.removeEventListener('pointerdown', this.pointerPressed, true);
    this.fingers.destroy();
    this.nodeDrag.destroy();
    this.images.destroy();
    this.engine.stop();
    this.zoom.on('zoom', null);
    // Of a pan by finger, `d3-zoom` would wait for the end for ever.
    this.fingerUp();
    this.svg
      .on('.stage', null)
      .on('.menu', null)
      .on('.page', null)
      .attr('tabindex', null);
    this.hover(null);
    // The next controller of this element starts from no camera.
    this.svg.on('.zoom', null).property('__zoom', null);
    this.svg
      .classed('is-labels-hidden', false)
      .classed('has-highlight', false)
      .classed('is-far', false)
      .selectChildren()
      .remove();
  }

  private start(): void {
    const { input } = this;
    if (input === null || this.size === null) return;
    this.started = true;
    this.missed = this.notShown(input);
    const animate = this.animates();
    this.engine.setPins(input.state.pins);
    this.arrange(input);
    this.engine.advance(FIRST_STEPS);
    // A node may be centred before there is a drawing.
    const { camera } = input.state;
    this.followed =
      camera.kind === 'centre' && input.view.shownNodes.has(camera.node)
        ? camera.node
        : null;
    this.following = animate || this.followed !== null;
    if (animate) this.firstDrawing(input);
    this.heat(1, animate);
  }

  /** Motion counts as reduced while nothing of the graph is seen. */
  private animates(): boolean {
    return !this.away && animates();
  }

  private heat(
    alpha: number,
    animate: boolean,
    held?: ReadonlySet<NodeId>,
  ): void {
    // Before the engine, which without motion may settle within the call.
    this.run = { alpha, held };
    this.engine.heat(alpha, { animate, held });
  }

  private arrange({ state, view, settings }: StageInput): void {
    this.engine.arrange({
      nodes: view.shownNodes,
      links: view.shownLinks,
      layout: state.layout,
      linkDistance: state.linkDistance,
      repulsion: state.repulsion,
      focusRoot: state.focus?.root ?? null,
      settings,
      fontSize: (this.textSize = this.fontSize()),
    });
  }

  /** That of the labels, in px, as the style sheet and the page set it. */
  private fontSize(): number {
    const svg = this.svg.node();
    const size =
      svg === null ? NaN : parseFloat(getComputedStyle(svg).fontSize);
    return size > 0 ? size : FONT_SIZE;
  }

  /**
   * A change or reset of the layout: nothing from before a focus can be
   * restored, and the hidden nodes have places of the earlier arrangement.
   */
  private beginArrangement(input: StageInput): void {
    this.beforeFocus = null;
    this.missed = this.notShown(input);
  }

  private notShown({ graph, view }: StageInput): ReadonlySet<NodeId> {
    return new Set(
      [...graph.nodes.keys()].filter((id) => !view.shownNodes.has(id)),
    );
  }

  /**
   * Gives the nodes their places for what changed, and says which run of the
   * layout follows: that of the first reaction that applies and starts one.
   */
  private moveNodes(
    previous: StageInput,
    input: StageInput,
    changed: boolean,
    rearranged: boolean,
  ): Moved {
    const before = previous.state.focus;
    const after = input.state.focus;
    const { shownNodes } = input.view;
    // Read before a restore ends the run.
    const unfinished = this.run;
    const returning =
      before !== null && after === null ? this.beforeFocus : null;
    let resume: number | null = null;
    if (returning !== null) {
      resume = this.engine.restore(returning.layout);
      this.run = null;
      // A pinned node keeps the place it was given.
      this.missed = new Set(
        [...returning.missed].filter((id) => !input.state.pins.has(id)),
      );
    }
    const found = new Set([...this.missed].filter((id) => shownNodes.has(id)));
    this.missed = new Set([...this.missed].filter((id) => !found.has(id)));

    // A focus is chosen: it begins, its root changes, or a member leaves it.
    const chosen =
      after !== null &&
      (before === null ||
        before.root !== after.root ||
        [...before.members].some(
          (id) => input.graph.nodes.has(id) && !after.members.has(id),
        ));
    let newcomers: readonly NodeId[] = [];
    if (after !== null) {
      // A newcomer was not on screen immediately before, nor since the focus
      // was chosen, or it missed an arrangement.
      const known = chosen ? previous.view.shownNodes : this.arranged;
      newcomers = [...shownNodes].filter(
        (id) => !known.has(id) || found.has(id),
      );
      if (chosen) this.arranged = new Set(shownNodes);
      else for (const id of newcomers) this.arranged.add(id);
      this.placeByBringer(newcomers, after.broughtInBy);
    } else if (!rearranged) {
      // New ones and, with a limit, those that it has left out until now: in a
      // large graph their first place could be far from all they belong to.
      const structure = input.diff?.structure === true;
      const limited = input.state.limit !== null;
      if (structure || (limited && found.size > 0)) {
        const unplaced = [...shownNodes].filter(
          (id) => !previous.graph.nodes.has(id) || (limited && found.has(id)),
        );
        this.placeByNeighbour(unplaced, previous, input);
      }
    }

    const run = (): Run | null => {
      if (rearranged) return { alpha: ARRANGEMENT_HEAT };
      const force = input.state.layout === 'force';
      if (chosen) {
        return {
          alpha: FOCUS_HEAT,
          held: force ? new Set([after.root]) : undefined,
        };
      }
      if (before !== null && after === null) {
        if (returning === null) return { alpha: ARRANGEMENT_HEAT };
        const run = returnRun(returning, input, resume, found);
        if (run !== null) return run;
      }
      const { diff } = input;
      if (
        diff?.structure === true ||
        (diff?.groups === true && input.state.layout === 'grouped') ||
        (diff?.levels === true &&
          (input.state.layout === 'layered' || input.state.layout === 'radial'))
      ) {
        this.following = false;
        return { alpha: DATA_HEAT };
      }
      if (newcomers.length > 0 || found.size > 0) {
        // A view that grows keeps its camera, also while a fit is followed.
        this.following = false;
        // No node on the graph moves, unless a run that holds nothing has the
        // nodes still on their way.
        const still =
          force && (unfinished === null || Boolean(unfinished.held?.size));
        return {
          alpha: newcomers.length > 0 ? FOCUS_HEAT : MISSED_HEAT,
          held: still ? previous.view.shownNodes : undefined,
        };
      }
      // In the force layout every node is where it was, and after a return the
      // restored places are kept.
      if (changed && !force && returning === null) {
        this.following = false;
        return { alpha: SHOWN_HEAT };
      }
      return diff?.size === true &&
        this.engine.isTight(
          diff.look.nodes,
          input.view.shownLinks,
          input.settings.spacing.minLinkLength,
        )
        ? { alpha: SIZE_HEAT }
        : null;
    };
    return { run: run(), found };
  }

  /** Places each node around its first neighbour that was shown before. */
  private placeByNeighbour(
    unplaced: readonly NodeId[],
    previous: StageInput,
    { graph, view }: StageInput,
  ): void {
    const by = new Map<NodeId, NodeId>();
    for (const id of unplaced) {
      const neighbour = [...(graph.neighbours.get(id) ?? [])].find(
        (other) =>
          previous.view.shownNodes.has(other) && view.shownNodes.has(other),
      );
      if (neighbour !== undefined) by.set(id, neighbour);
    }
    this.placeByBringer(unplaced, by);
  }

  /** Places each newcomer around the node that brought it in. */
  private placeByBringer(
    newcomers: readonly NodeId[],
    broughtInBy: ReadonlyMap<NodeId, NodeId>,
  ): void {
    const groups = new Map<NodeId, NodeId[]>();
    for (const id of newcomers) {
      const by = broughtInBy.get(id);
      if (by !== undefined) groups.set(by, [...(groups.get(by) ?? []), id]);
    }
    for (const [by, group] of groups) this.engine.placeAround(by, group);
  }

  /** Carries out one camera request. Each ends the following before it. */
  private moveCamera(
    request: CameraRequest,
    running: boolean,
    animate: boolean,
  ): void {
    this.following = false;
    if (request.kind === 'fitAndFollow') {
      this.follow(null, running, animate);
    } else if (request.kind === 'centre') {
      // New data may have come after the request, and without the node.
      if (!this.graph.nodes.has(request.node)) return;
      this.follow(request.node, running, animate);
    } else {
      const snapshot = this.beforeFocus;
      this.beforeFocus = null;
      if (snapshot === null || this.size === null) {
        // Nothing to restore: the full graph is fitted, or the node centred.
        this.follow(request.thenCentre, running, animate);
        return;
      }
      // The point that was in the middle is in the middle of the stage as it is.
      this.setCamera(resizeCamera(snapshot.camera, snapshot.size, this.size));
      // After the restore, so that its zoom is the one that is kept.
      if (request.thenCentre !== null) {
        this.follow(request.thenCentre, running, animate);
      }
    }
  }

  /**
   * Fits the graph, or centres a node, now and on each tick of a running layout.
   * Without motion a run is aimed at once, when it has settled.
   */
  private follow(
    node: NodeId | null,
    running: boolean,
    animate: boolean,
  ): void {
    this.followed = node;
    this.following = running;
    if (!running || animate) this.aim();
  }

  private aim(): void {
    if (this.followed === null) this.fit();
    else this.centreNode(this.followed);
  }

  private centreNode(id: NodeId): void {
    if (this.size === null) return;
    this.setCamera(pointCamera(this.camera, this.engine.node(id), this.size));
  }

  /**
   * "Show full graph" takes its own button away, and the browser then leaves
   * focus on the page. It goes to the node the view was focused on, without a
   * pan: the camera has just been restored.
   */
  private focusAfterReturn(before: ViewState, after: ViewState): void {
    if (
      before.focus === null ||
      !endsFocusByRestore(before, after) ||
      document.activeElement !== document.body
    ) {
      return;
    }
    const { root } = before.focus;
    this.focusWithoutPan(
      this.input?.view.shownNodes.has(root) ? root : this.entry(),
    );
  }

  /**
   * "Bring all back" takes its own button away too. Focus goes to the node where
   * it enters the graph, again without a pan. A control that has focus keeps it,
   * except in a browser that does not focus a button on a click.
   */
  private focusAfterReset(previous: StageInput, input: StageInput): void {
    if (
      !endsReset(previous, input) ||
      document.activeElement !== document.body
    ) {
      return;
    }
    this.focusWithoutPan(this.entry());
  }

  /**
   * "Show it" takes its own button away too. Focus goes to the node it has
   * shown, which the camera centres.
   */
  private focusAfterReveal(previous: StageInput, input: StageInput): void {
    const node = revealedNode(previous, input);
    if (node === null || document.activeElement !== document.body) return;
    this.focusWithoutPan(node);
  }

  /**
   * On a node where it is on screen; the graph itself takes it without one.
   * After a pointer press the focus is not shown.
   */
  private focusWithoutPan(id: NodeId | null): void {
    if (this.away) return;
    const element = id === null ? this.svg.node() : this.elementOf(id);
    if (id === null) this.focusGraph();
    else element?.focus({ preventScroll: true });
    if (!this.keyWasLast && element !== null) {
      this.quiet = element;
      element.classList.add(QUIET_FOCUS);
      this.markNames();
    }
  }

  private readonly keyPressed = (): void => {
    this.keyWasLast = true;
    this.showFocus();
  };

  private readonly pointerPressed = (): void => {
    this.keyWasLast = false;
    // The names that the keyboard ring kept go with it.
    this.markNames();
  };

  /** Ends the silence about the focus that the stage moved. */
  private showFocus(): void {
    this.quiet?.classList.remove(QUIET_FOCUS);
    this.quiet = null;
    this.markNames();
  }

  private menuChanged(open: boolean): void {
    if (open) {
      this.hover(null);
    } else if (document.activeElement === this.svg.node()) {
      // Focus was given back while the window was away: coming back to it is
      // no keyboard entry.
      this.awayWithFocus = true;
    }
  }

  private firstDrawing(input: StageInput): void {
    this.drawn = true;
    this.draw(input);
    this.fit();
    // A search result may have been chosen before there was a drawing.
    if (this.following && this.followed !== null)
      this.centreNode(this.followed);
    this.callbacks.drawn();
  }

  /** What has another look is dressed again. */
  private draw(
    input: StageInput,
    redress: {
      readonly nodes: ReadonlySet<NodeId>;
      readonly links: ReadonlySet<LinkId>;
    } = { nodes: NONE, links: NONE },
  ): void {
    const { view, settings } = input;
    const focused = this.focusedNode();
    joinLinks(this.linkLayer, view.shownLinks, this.heads, redress.links);
    this.labelLinks(input, redress.links);
    joinNodes(
      this.nodeLayer,
      this.graph,
      [...view.shownNodes].map((id) => this.engine.node(id)),
      {
        maxLength: settings.labels.maxLength,
        hatchId: this.hatchId,
        outsides: this.outsides,
        images: this.images,
      },
      redress.nodes,
    );
    // It went with the rest of the content.
    if (redress.nodes.has(this.focusedElement?.dataset.node ?? '')) {
      if (this.focusedElement?.isConnected === true) {
        setKeyboardRing(this.focusedElement, true);
      }
    }
    this.nodeDrag.attach(
      this.nodeLayer.selectChildren<SVGGElement, SimNode>('g.sfg-node'),
    );
    this.place();
    this.mark(input);
    // A node that has left the graph keeps no name of a link shown.
    if (this.focusedElement?.isConnected === false) {
      this.focusedElement = null;
      this.markNames();
    }
    if (focused !== null && !focused.isConnected) this.focusNearest(focused);
    if (this.hovered !== null && !this.hovered.isConnected) this.hover(null);
  }

  /** Dresses the shown nodes whose image has come. */
  private showImages(): void {
    if (this.input === null) return;
    const shown = [...this.input.view.shownNodes];
    const nodes = this.images.taken(
      shown.flatMap((id) => this.graph.nodes.get(id) ?? []),
    );
    if (nodes.size > 0) this.draw(this.input, { nodes, links: NONE });
  }

  /**
   * The node with keyboard focus has left the graph. Focus goes to the shown
   * node nearest to where it was, or to the graph, without a pan.
   */
  private focusNearest(gone: Element): void {
    const id = (gone as SVGElement).dataset.node;
    if (id === undefined) return;
    const from = this.graph.nodes.has(id)
      ? this.engine.node(id)
      : this.goneFrom;
    if (from === null) return;
    this.focusWithoutPan(entryNode(this.placedNodes(), null, null, from));
  }

  private labelLinks(
    { state, view, settings }: StageInput,
    redress: ReadonlySet<LinkId> = NONE,
  ): void {
    const { maxLength } = settings.labels;
    joinLinkLabels(
      this.linkLayer,
      view.shownLinks,
      state.linkLabels,
      maxLength,
      redress,
    );
    joinLinkMarks(this.linkLayer, view.shownLinks, maxLength, redress);
    this.markNames();
  }

  /**
   * Tells the names that always show which of them touch a selected,
   * highlighted, hovered or keyboard-focused node.
   */
  private markNames(): void {
    const ringed =
      this.keyWasLast && this.focusedElement !== this.quiet
        ? this.focusedElement
        : null;
    const hovered = nodeElement(this.hovered);
    markLinkNames(
      this.linkLayer,
      new Set(
        [
          ...(this.input?.state.selected ?? []),
          this.input?.state.highlight,
          hovered?.dataset.node,
          ringed?.dataset.node,
        ].filter((id) => typeof id === 'string'),
      ),
    );
  }

  private mark({ state, view, settings, hasMenu }: StageInput): void {
    // While the highlighted node is hidden, nothing is dimmed.
    this.svg.classed(
      'has-highlight',
      state.highlight !== null && view.shownNodes.has(state.highlight),
    );
    markNodes(this.nodeLayer, this.graph, {
      selected: new Set(state.selected),
      highlight: state.highlight,
      focusRoot: state.focus?.root ?? null,
      pins: state.pins,
      pinnedSpoken: settings.texts.pinnedSpoken,
      hasMenu,
    });
    this.markNames();
  }

  private listen(): void {
    const on = <E extends Event>(
      type: string,
      handle: (event: E) => void,
      options?: AddEventListenerOptions,
    ) =>
      this.svg.on(type, (event: E) => this.guard(() => handle(event)), options);

    // `d3-zoom` leaves a wheel turn alone at a limit, and with Ctrl or a pinch
    // the browser would then zoom the page.
    this.svg.on('wheel.page', (event: WheelEvent) => event.preventDefault(), {
      passive: false,
    });
    // Before every other listener, those of the nodes included.
    for (const type of ['mousedown', 'click', 'dblclick']) {
      on<MouseEvent>(`${type}.menu`, (event) => this.underMenu(event), {
        capture: true,
      });
    }
    on<MouseEvent>('contextmenu.stage', (event) => this.contextMenu(event));
    // In the capture phase: `d3-drag` stops a press on a node from bubbling.
    on<MouseEvent>('mousedown.stage', (event) => this.press(event), {
      capture: true,
    });
    on<MouseEvent>('click.stage', (event) => this.click(event));
    on<MouseEvent>('dblclick.stage', (event) => this.doubleClick(event));
    on<KeyboardEvent>('keydown.stage', (event) => this.key(event));
    on<FocusEvent>('focusin.stage', (event) => this.focusIn(event));
    on<FocusEvent>('focusout.stage', (event) => this.focusOut(event));
    on<MouseEvent>('mouseover.stage', (event) => this.pointAt(event));
    on<MouseEvent>('mousemove.stage', (event) => this.pointAt(event));
    on<MouseEvent>('mouseout.stage', (event) => {
      if (markOf(event.relatedTarget) === null) this.hover(null);
    });
    this.svg.attr('tabindex', 0);
  }

  /**
   * A press while a menu is open only closes it; with the primary button, the
   * clicks that come of it do nothing either.
   */
  private underMenu(event: MouseEvent): void {
    if (event.type === 'mousedown') {
      if (event.detail <= 1) this.swallowing = false;
      if (this.input?.menuOpen !== true) return;
      this.callbacks.onCloseMenu();
      if (event.button !== 0) return;
      this.swallowing = true;
      event.preventDefault();
    } else if (!this.swallowing) {
      return;
    }
    event.stopImmediatePropagation();
  }

  /** The browser's own menu never opens on the graph. */
  private contextMenu(event: MouseEvent): void {
    event.preventDefault();
    const node = nodeElement(event.target)?.dataset.node;
    if (node === undefined) return;
    this.callbacks.onNodeMenu(node, { x: event.clientX, y: event.clientY });
  }

  /**
   * A finger does what the mouse does because it is one: what it does is sent
   * as events of the mouse, and only the pinch has a way of its own.
   */
  private fingersOn(svg: SVGSVGElement): Fingers {
    const PRIMARY = { button: 0, buttons: 1 };
    /** Null for a node that has gone meanwhile. */
    const press = (at: Point, node: NodeId | null, more: MouseEventInit) => {
      const target = node === null ? svg : this.elementOf(node);
      if (target !== null) send('mousedown', target, at, more);
      return target;
    };
    return new Fingers(
      svg,
      {
        guard: (run) => this.guard(run),
        nodeOn: ({ target }) => nodeElement(target)?.dataset.node ?? null,
        nodeNear: (at) => this.nodeNear(at),
        tap: ({ at }, node, shiftKey, detail) => {
          const more = { shiftKey, detail };
          const target = press(at, node, { ...PRIMARY, ...more });
          if (target === null) return;
          send('mouseup', window, at, more);
          send('click', target, at, more);
          if (detail === 2) send('dblclick', target, at, more);
        },
        menu: ({ at }, node) => {
          if (press(at, node, { button: 2, buttons: 2 }) === null) return;
          this.callbacks.onNodeMenu(node, at);
        },
        take: ({ at }, node) => {
          this.fingerDown = press(at, node, PRIMARY) !== null;
        },
        // On the window, so that nothing is pointed at.
        drag: ({ at }) => {
          if (this.fingerDown) send('mousemove', window, at, PRIMARY);
        },
        drop: ({ at }) => this.fingerUp(at),
        undo: ({ at }) => {
          this.nodeDrag.cancel();
          this.fingerUp(at);
        },
        pinch: (from, to, factor) => this.pinch(from, to, factor),
      },
      true,
    );
  }

  private fingerUp(at: Point = { x: 0, y: 0 }): void {
    if (this.fingerDown) send('mouseup', window, at);
    this.fingerDown = false;
  }

  /** The nearest node whose edge a finger may miss by a little. */
  private nodeNear(at: Point): NodeId | null {
    const { x, y } = this.onStage(at);
    const { camera } = this;
    let nearest: NodeId | null = null;
    let least = NEAR;
    for (const node of this.placedNodes()) {
      const dx = camera.x + camera.k * node.x - x;
      const dy = camera.y + camera.k * node.y - y;
      const away = Math.hypot(dx, dy) - camera.k * node.radius;
      if (away > least) continue;
      least = away;
      nearest = node.id;
    }
    return nearest;
  }

  /** A point of the window in px of the stage. */
  private onStage({ x, y }: Point): Point {
    const box = this.svg.node()?.getBoundingClientRect();
    return { x: x - (box?.left ?? 0), y: y - (box?.top ?? 0) };
  }

  private pinch(from: Point, to: Point, factor: number): void {
    const { input } = this;
    if (input === null) return;
    if (input.menuOpen) this.callbacks.onCloseMenu();
    this.following = false;
    this.hover(null);
    this.setCamera(
      pinchCamera(
        this.camera,
        this.onStage(from),
        this.onStage(to),
        factor,
        input.settings.zoom,
      ),
    );
  }

  private press(event: MouseEvent): void {
    const { target, button } = event;
    // A right or middle press leaves keyboard focus where it is.
    if (button !== 0) event.preventDefault();
    this.hover(null);
    this.nodeDrag.press(button);
    this.pressed = true;
    this.unclicked = true;
    // The focus that a press gives follows at once, before any timer.
    setTimeout(() => (this.pressed = false));
    // The camera must not move a node away from under the pointer.
    if (nodeElement(target) !== null) this.following = false;
  }

  /** The browser sends no click after a pan, so this is a press that stayed. */
  private click(event: MouseEvent): void {
    if (this.nodeDrag.takesClick()) return;
    this.unclicked = false;
    const node = nodeElement(event.target)?.dataset.node;
    if (this.addsToSelection(event)) {
      if (node !== undefined) {
        this.callbacks.dispatch({ type: 'toggleNode', node });
      }
      return;
    }
    this.callbacks.dispatch(
      node === undefined
        ? { type: 'clearSelection' }
        : { type: 'selectNode', node },
    );
  }

  /** With Shift, while several nodes can be selected. */
  private addsToSelection({ shiftKey }: MouseEvent): boolean {
    return shiftKey && (this.input?.settings.selection.max ?? 1) > 1;
  }

  /**
   * The two clicks before it have selected the node. The browser also sends it
   * when the second press panned or dragged, or counts a drag as the first
   * click; neither is a double-click.
   */
  private doubleClick(event: MouseEvent): void {
    if (this.unclicked || this.nodeDrag.afterDrag) return;
    // Its two clicks have added the node and taken it out, or the reverse.
    if (this.addsToSelection(event)) return;
    if (this.input?.actions.includes('expand') !== true) return;
    const node = nodeElement(event.target)?.dataset.node;
    if (node !== undefined) {
      this.callbacks.dispatch({ type: 'expandNode', node });
    }
  }

  private key(event: KeyboardEvent): void {
    const command = keyCommand(event);
    if (command === null) return;
    if (this.nodeDrag.carrying) {
      event.preventDefault();
      this.nodeDrag.key(command);
      return;
    }
    const node = nodeElement(event.target)?.dataset.node;
    const ofNode =
      command.kind === 'select' ||
      command.kind === 'pickUp' ||
      command.kind === 'unpin' ||
      command.kind === 'menu' ||
      command.kind === 'focus' ||
      command.kind === 'expand' ||
      command.kind === 'collapse' ||
      command.kind === 'hide' ||
      command.kind === 'remove';
    if (ofNode && node === undefined) return;
    // What the application has taken from the user is left to the browser.
    const action = nodeActionOf(command);
    if (action !== null && this.input?.actions.includes(action) !== true) {
      return;
    }
    if (command.kind === 'menu' && this.input?.hasMenu !== true) return;
    event.preventDefault();
    // A key that is held takes away one node, not one after the other as focus
    // moves to the next.
    if (event.repeat && actsOnce(command)) return;

    switch (command.kind) {
      case 'move':
        this.moveFocus(node, command.direction);
        break;
      case 'pan':
        this.pan(command.direction);
        break;
      case 'select':
        if (node !== undefined) {
          this.callbacks.dispatch({ type: 'selectNode', node });
        }
        break;
      case 'focus':
      case 'expand':
      case 'collapse':
      case 'hide':
      case 'remove': {
        const action =
          node === undefined ? null : nodeCommandAction(command, node);
        if (action !== null) this.callbacks.dispatch(action);
        break;
      }
      case 'pickUp':
        if (node !== undefined) this.nodeDrag.pickUp(node);
        break;
      case 'unpin':
        if (node !== undefined) {
          this.callbacks.dispatch({ type: 'unpinNode', node });
        }
        break;
      case 'menu': {
        const element = nodeElement(event.target);
        if (node === undefined || element === null) break;
        // Beside the node: the lower right corner of its box.
        const { right, bottom } = element.getBoundingClientRect();
        this.callbacks.onNodeMenu(node, { x: right, y: bottom });
        break;
      }
      case 'zoomIn':
        this.handle.zoomIn();
        break;
      case 'zoomOut':
        this.handle.zoomOut();
        break;
      case 'fit':
        this.handle.fit();
        break;
      case 'escape':
        this.callbacks.dispatch({ type: 'stageEscape' });
        break;
    }
  }

  private focusIn({ target }: FocusEvent): void {
    const returned = this.awayWithFocus;
    this.awayWithFocus = false;
    const element = nodeElement(target);
    if (element !== null) {
      this.lastFocused = element.dataset.node ?? null;
      this.svg.attr('tabindex', -1);
      setKeyboardRing(element, true);
      this.focusedElement = element;
      this.markNames();
    } else if (
      !returned &&
      !this.pressed &&
      !this.returningFocus &&
      // A menu that closes gives focus back; that is no entry either.
      this.input?.menuOpen !== true
    ) {
      // The graph itself was reached by keyboard: pass focus on to a node.
      this.focusEntry();
    }
  }

  private focusOut({ target, relatedTarget }: FocusEvent): void {
    if (target === this.quiet) this.showFocus();
    const element = nodeElement(target);
    if (element !== null) {
      setKeyboardRing(element, false);
      this.focusedElement = null;
      this.markNames();
      // Only a picked-up node can have focus while one is: leaving drops it.
      this.nodeDrag.drop();
    }
    const svg = this.svg.node();
    // A blur that leaves the element active is the window losing focus. The
    // browser focuses the element again on return: that is no keyboard entry.
    this.awayWithFocus = target === svg && document.activeElement === svg;
    if (!(relatedTarget instanceof Node && svg?.contains(relatedTarget))) {
      this.svg.attr('tabindex', 0);
    }
  }

  private focusedNode(): Element | null {
    const active = document.activeElement;
    return this.svg.node()?.contains(active) ? nodeElement(active) : null;
  }

  private focusGraph(): void {
    this.returningFocus = true;
    this.svg.node()?.focus({ preventScroll: true });
    this.returningFocus = false;
  }

  /** The shown nodes where the layout has them, in model order. */
  private placedNodes(): SimNode[] {
    return [...(this.input?.view.shownNodes ?? [])].map((id) =>
      this.engine.node(id),
    );
  }

  private focusEntry(): void {
    const entry = this.entry();
    if (entry !== null) this.focusOn(entry);
  }

  /** The node where keyboard focus enters the graph. */
  private entry(): NodeId | null {
    const { size, camera } = this;
    if (!this.drawn || size === null) return null;
    return entryNode(
      this.placedNodes(),
      this.lastFocused,
      this.input?.state.selection ?? null,
      {
        x: (size.width / 2 - camera.x) / camera.k,
        y: (size.height / 2 - camera.y) / camera.k,
      },
    );
  }

  private moveFocus(from: NodeId | undefined, direction: Direction): void {
    if (from === undefined) {
      this.focusEntry();
      return;
    }
    const next = nearestNode(
      this.engine.node(from),
      this.placedNodes(),
      direction,
    );
    if (next !== null) this.focusOn(next);
  }

  private elementOf(id: NodeId): SVGGElement | null {
    return this.nodeLayer
      .selectChildren<SVGGElement, PlacedNode>('g.sfg-node')
      .filter((node) => node.id === id)
      .node();
  }

  /** Puts keyboard focus on a node and pans until it is well inside. */
  private focusOn(id: NodeId): void {
    const element = this.elementOf(id);
    if (element === null || this.size === null) return;
    this.following = false;
    element.focus({ preventScroll: true });
    this.reveal(this.engine.node(id));
  }

  /** Pans by the least that keeps a point well inside the stage. */
  private reveal(at: Point): void {
    if (this.size === null) return;
    const camera = revealCamera(this.camera, at, this.size, FOCUS_MARGIN);
    if (camera !== this.camera) this.setCamera(camera);
  }

  /** Moves the view in a direction, so the graph goes the other way. */
  private pan(direction: Direction): void {
    const { x, y, k } = this.camera;
    const step = STEPS[direction];
    this.following = false;
    this.setCamera({ x: x - step.x * PAN_STEP, y: y - step.y * PAN_STEP, k });
  }

  private pointAt(event: MouseEvent): void {
    const svg = this.svg.node();
    const mark = markOf(event.target);
    // No tooltip while a button drags or a menu is open.
    const quiet =
      event.buttons !== 0 ||
      this.nodeDrag.dragging ||
      this.input?.menuOpen === true;
    if (mark === null || quiet || svg === null) {
      this.hover(null);
      return;
    }
    const { left, top } = svg.getBoundingClientRect();
    this.hover(mark, {
      content: this.hoverContent(mark),
      at: { x: event.clientX - left, y: event.clientY - top },
    });
  }

  private hoverContent(mark: Element): HoverContent {
    const node = nodeElement(mark)?.dataset.node;
    if (node !== undefined) {
      const pinned = this.input?.state.pins.has(node) === true;
      return { kind: 'node', node, pinned };
    }
    return { kind: 'link', link: select<Element, ModelLink>(mark).datum() };
  }

  private hover(mark: Element | null, info: HoverInfo | null = null): void {
    if (mark === null && this.hovered === null) return;
    if (mark !== this.hovered) {
      this.hovered?.classList.remove('is-hovered');
      nodeElement(mark)?.classList.add('is-hovered');
      this.hovered = mark;
      this.markNames();
    }
    this.callbacks.hover(info);
  }

  private place(): void {
    const position = (id: NodeId) => this.engine.node(id);
    placeMarks(this.nodeLayer, this.linkLayer, this.graph, position, (mark) =>
      nameBelow(mark, this.textSize),
    );
    placeLinkMarks(this.linkLayer, linkMiddles(this.graph, position));
  }

  private redraw(): void {
    this.place();
    if (this.following) this.aim();
  }

  private settled(): void {
    this.run = null;
    if (this.drawn) this.redraw();
    else if (this.input !== null) this.firstDrawing(this.input);
    this.following = false;
  }

  private fit(): void {
    const { input, size } = this;
    if (input === null || size === null) return;
    const camera = fitCamera(
      [...input.view.shownNodes].map((id) => this.engine.node(id)),
      this.region(input, size),
      input.settings.zoom,
    );
    this.setCamera(camera ?? this.camera);
  }

  /** The part of the stage that nothing covers, as it is now. */
  private region({ settings }: StageInput, size: Size): Region {
    return freeRegion(size, settings.insets, this.callbacks.reserved());
  }

  private zoomBy(factor: number): void {
    const { input, size } = this;
    if (input === null || size === null) return;
    this.setCamera(zoomCamera(this.camera, factor, size, input.settings.zoom));
  }

  private centre(): void {
    const { input, size } = this;
    if (input === null || size === null) return;
    const camera = centreCamera(
      this.camera,
      [...input.view.shownNodes].map((id) => this.engine.node(id)),
      this.region(input, size),
    );
    this.setCamera(camera ?? this.camera);
  }

  /** Every change of the camera goes through the zoom behaviour. */
  private setCamera({ x, y, k }: Camera): void {
    this.moving = true;
    try {
      this.zoom.transform(this.svg, zoomIdentity.translate(x, y).scale(k));
    } finally {
      this.moving = false;
    }
  }

  private zoomed({ transform }: D3ZoomEvent<SVGSVGElement, unknown>): void {
    const { x, y, k } = transform;
    this.camera = { x, y, k };
    // The user zoomed or panned: the camera is theirs from here on.
    if (!this.moving) {
      this.following = false;
      // What was under the pointer may have moved from there.
      this.hover(null);
    }
    this.viewLayer.attr('transform', `translate(${x},${y}) scale(${k})`);
    this.showLabels();
    this.reportLimits();
  }

  private reportLimits(): void {
    if (this.away || this.input === null) return;
    const { min, max } = this.input.settings.zoom;
    const atMin = this.camera.k <= min;
    const atMax = this.camera.k >= max;
    if (atMin === this.limits.atMin && atMax === this.limits.atMax) return;
    this.limits = { atMin, atMax };
    this.callbacks.onZoomLimits(this.limits);
  }

  private texts(): GraphTexts {
    return this.input?.settings.texts ?? DEFAULT_TEXTS;
  }

  private command(run: () => void): void {
    this.following = false;
    this.guard(run);
  }

  private showLabels(): void {
    if (this.input === null) return;
    const { settings, state } = this.input;
    const far = this.camera.k < settings.labels.hideLinkNamesBelow;
    this.svg
      .classed('is-labels-hidden', !state.nodeLabels || far)
      // The names that always show follow the zoom and no switch.
      .classed('is-far', far);
  }

  /** For what runs from an event, whose exception nobody else would see. */
  private guard(run: () => void): void {
    try {
      run();
    } catch (error) {
      this.fail(error);
    }
  }

  private fail(error: unknown): void {
    this.engine.stop();
    this.callbacks.fail(error);
  }
}

/**
 * The run after a return that restored the places: only what changed during the
 * focus asks for one, and the strongest reason counts.
 */
function returnRun(
  snapshot: FocusSnapshot,
  { state, view }: StageInput,
  resume: number | null,
  found: ReadonlySet<NodeId>,
): Run | null {
  const force = state.layout === 'force';
  // Another slider value, or outside force another shown set: the restored
  // places no longer fit.
  const unfit =
    differs(snapshot, state) || (!force && !showsSame(snapshot.view, view));
  const alpha = Math.max(
    unfit ? SLIDER_HEAT : 0,
    resume ?? 0,
    found.size > 0 ? MISSED_HEAT : 0,
  );
  if (alpha === 0) return null;
  // When only missed nodes need a place, in force the others stay.
  const still = force && !unfit && resume === null;
  return {
    alpha,
    held: still
      ? new Set([...view.shownNodes].filter((id) => !found.has(id)))
      : undefined,
  };
}

/** True when the settings give the layout other room or forces. */
function otherForces(a: ResolvedSettings, b: ResolvedSettings): boolean {
  return (
    a.spacing.aroundNode !== b.spacing.aroundNode ||
    a.spacing.minLinkLength !== b.spacing.minLinkLength ||
    a.layout.centrePull !== b.layout.centrePull ||
    a.layout.repulsionReach !== b.layout.repulsionReach
  );
}

/** That in force, in px. */
function textSizeOf({ textSize, settings }: StageInput): number {
  return textSize ?? settings.sliders.textSize.normal;
}

/** True when a slider value differs between the two. */
function differs(
  a: Pick<ViewState, 'linkDistance' | 'repulsion'>,
  b: Pick<ViewState, 'linkDistance' | 'repulsion'>,
): boolean {
  return a.linkDistance !== b.linkDistance || a.repulsion !== b.repulsion;
}

/** Sends an event that the listeners cannot tell from one of the mouse. */
function send(
  type: string,
  target: EventTarget,
  { x, y }: Point,
  more: MouseEventInit = {},
): void {
  target.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: document.defaultView,
      clientX: x,
      clientY: y,
      ...more,
    }),
  );
}

/** The element of the node that an event is about, if it is about one. */
function nodeElement(target: EventTarget | null): SVGGElement | null {
  return target instanceof Element
    ? target.closest<SVGGElement>('g.sfg-node')
    : null;
}

/** The node or link under the pointer, which has a tooltip. */
function markOf(target: EventTarget | null): Element | null {
  return target instanceof Element
    ? target.closest(
        'g.sfg-node, path.sfg-link-hit, text.sfg-link-label.is-always, g.sfg-link-mark',
      )
    : null;
}
