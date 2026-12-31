/*
 * The 3D stage: what it does with its input, the pointer gestures that turn,
 * pan, zoom and move a node, what the pointer and the keys do with a node, the
 * move of a node by keyboard, the following of a settling layout and its
 * disposal. It draws on demand only: at rest no animation frame runs.
 */
import { Vector3 } from 'three';
import type { Graph, ModelLink, NodeId } from '../core/data/graph.js';
import {
  FOCUS_MARGIN,
  freeRegion,
  revealCamera,
  ZOOM_STEP,
} from '../core/stage/camera.js';
import type { Region, Size } from '../core/stage/camera.js';
import { Fingers, NEAR } from '../core/stage/fingers.js';
import type { Finger } from '../core/stage/fingers.js';
import { labelWidth } from '../core/stage/geometry.js';
import {
  actsOnce,
  keyCommand,
  MOVE_STEP,
  nodeActionOf,
  nodeCommandAction,
  STEPS,
} from '../core/stage/keyboard.js';
import type { Direction, KeyCommand } from '../core/stage/keyboard.js';
import { animates } from '../core/stage/layout-engine.js';
import type { HoverContent } from '../core/stage/marks.js';
import type { Stage3D, Stage3DCallbacks } from '../core/stage/stage-3d.js';
import {
  groupOf,
  leavesFocusOnBody,
  showsSame,
  sizeText,
} from '../core/stage/stage-input.js';
import type { StageInput } from '../core/stage/stage-input.js';
import { DEFAULT_TEXTS } from '../core/texts.js';
import type { GraphTexts } from '../core/texts.js';
import type { ResolvedSettings } from '../core/types.js';
import type { Point, ZoomLimits } from '../core/view/types.js';
import { Colours } from './colour.js';
import { Engine3D } from './engine-3d.js';
import { createOverlay } from './overlay.js';
import type { Overlay, OverlayName } from './overlay.js';
import { dimColour, linkLine } from './lines.js';
import type { LineEnd, LinkLine, Rgb, Strip } from './lines.js';
import { pick, pickNear } from './pick.js';
import type { Hit, PickLink, PickNode, PickScene } from './pick.js';
import type {
  Body,
  Cone,
  CreatePicture,
  Picture,
  PictureTokens,
  Room,
  SolidUse,
} from './picture.js';
import { solidOf } from './solids.js';
import type { Solid } from './solids.js';
import {
  centreView,
  fitView,
  frontView,
  moveInPlane,
  nearLimit,
  panBy,
  project,
  turnBy,
  zoomTo,
} from './viewpoint.js';
import type { FitNode, Frame, Viewpoint } from './viewpoint.js';

/** A movement of this many px is a gesture, less is none. */
const GESTURE_DISTANCE = 4;
/** The factor of the wheel, as `d3-zoom` has it, by the unit of `deltaY`. */
const WHEEL_PIXELS = 0.002;
const WHEEL_LINES = 0.05;
const WHEEL_PAGES = 1;
const WHEEL_CTRL = 10;
/** How strongly the layout is stirred, by the reason for it. */
const FIRST_HEAT = 1;
const CHANGE_HEAT = 0.5;
const SLIDER_HEAT = 0.3;
/** The width of the strokes of an open head, in px. */
const OPEN_WIDTH = 1.5;
const DASH = [6, 4] as const;
/** On what took focus after a pointer press: no outline. */
const QUIET_FOCUS = 'is-quiet-focus';
/** The font size of the labels where the browser tells none. */
const FONT_SIZE = 12;
/** What dimming leaves of a colour where the variable cannot be read. */
const DIMMED = 0.35;
/** The variables of the look that the picture reads from the host. */
const VARIABLES = ['background', 'ring', 'link', 'node', 'dimmed'] as const;
/** A turn by an arrow key is that of a drag of this many px: 15 degrees. */
const KEY_TURN = 37.5;
/** A pan by an arrow key, as in 2D. */
const KEY_PAN = 80;
/** The cursor, by what the pointer is over or does. */
const OVER_NODE = 'is-over-node';
const TURNING = 'is-turning';
const PANNING = 'is-panning';
const DRAGGING = 'is-dragging';

/** A shown link and how it lies in the picture. */
interface DrawnLink {
  readonly link: ModelLink;
  readonly line: LinkLine;
}

/** The look that the style sheet gives. */
interface Tokens extends PictureTokens {
  /** Of the links and nodes without a colour of their own. */
  readonly link: Rgb;
  readonly node: Rgb;
}

/** What a press does once the pointer has moved, decided at the press. */
type Gesture =
  | { readonly kind: 'turn' | 'pan' }
  | {
      readonly kind: 'move';
      readonly node: NodeId;
      /**
       * From the pressed point to the middle of the node, in units of the plane
       * the node is in, so that it holds at any zoom.
       */
      readonly grab: Point;
    }
  /** A move that was cancelled: the rest of the gesture does nothing. */
  | { readonly kind: 'spent' };

/** A press that has not ended. */
interface Press {
  readonly pointer: number;
  /** Its button, as `buttons` of a pointer event has it. */
  readonly button: number;
  gesture: Gesture;
  /**
   * Where the pointer was last acted on; for a move under way, where it is. In
   * window coordinates.
   */
  x: number;
  y: number;
  /** True once it has moved far enough to be a gesture. */
  moving: boolean;
}

/** A node picked up with the keyboard. */
interface Carry {
  readonly node: NodeId;
  moved: boolean;
}

const BLACK: Rgb = [0, 0, 0];
const NO_LOOK: Tokens = {
  background: BLACK,
  ring: BLACK,
  link: BLACK,
  node: BLACK,
  dimmed: DIMMED,
};

export class Stage3DController implements Stage3D {
  private readonly host: HTMLDivElement;
  private graph: Graph;
  private readonly callbacks: Stage3DCallbacks;
  private readonly canvas: HTMLCanvasElement;
  private readonly picture: Picture;
  private readonly overlay: Overlay;
  private readonly engine: Engine3D;
  private readonly colours: Colours;
  private tokens = NO_LOOK;
  /** The variables as they were last read. */
  private look = '';
  /** That of the labels, in px. */
  private fontSize = FONT_SIZE;

  private input: StageInput | null = null;
  private size: Size | null = null;
  /** The size the canvas does not have yet. */
  private resized = false;
  private middle: Point = { x: 0, y: 0 };
  private view: Viewpoint = frontView();
  /** True while the viewpoint follows the running layout. */
  private following = false;
  /** The node that is followed or waits to be centred; null: the graph. */
  private followed: NodeId | null = null;
  /** A fit or a centring that waits for the size of the stage. */
  private aimPending = false;
  private press: Press | null = null;
  private carry: Carry | null = null;
  private limits: ZoomLimits | null = null;
  private frameRequest: number | null = null;
  /** True once the first picture is drawn; errors before are thrown. */
  private shown = false;
  private stopped = false;
  private destroyed = false;
  private keyWasLast = true;
  /** A key has been pressed, not held, since the last pointer press. */
  private keyedSincePress = false;
  /** The node under the pointer, whose label lies over the others. */
  private over: NodeId | null = null;
  /** The lines as they lie now; null when something has moved. */
  private lines: readonly DrawnLink[] | null = null;
  /** Whether the next picture has to be drawn, and not only looked at. */
  private dirty = false;
  /** Where the pointer was last, in window coordinates, while over the stage. */
  private pointer: { x: number; y: number; quiet: boolean } | null = null;
  /** What the tooltip is about, and where; null: no tooltip. */
  private hovered: string | null = null;
  /** The press under way closed a menu: its clicks do nothing. */
  private swallowPress = false;
  private swallowing = false;
  /** The press under way has been a gesture: it is no click. */
  private gestured = false;
  /** A context menu has ended the press under way. */
  private contextual = false;
  /** What the last two clicks were on, for a double-click. */
  private clicks: readonly (NodeId | null)[] = [null, null];
  private fingers: Fingers | null = null;
  private readonly listening = new AbortController();

  constructor(
    host: HTMLDivElement,
    { graph, settings }: StageInput,
    places: ReadonlyMap<NodeId, Point>,
    callbacks: Stage3DCallbacks,
    createPicture: CreatePicture,
  ) {
    this.host = host;
    this.graph = graph;
    this.callbacks = callbacks;
    this.colours = new Colours(host);
    this.readLook();
    this.engine = new Engine3D(graph, places, {
      tick: () => this.guard(() => this.ticked()),
      settled: () => this.guard(() => this.settled()),
    });
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    host.append(this.canvas);
    try {
      this.picture = createPicture(
        this.canvas,
        this.tokens,
        (error) => this.fail(error),
        roomFor(graph),
      );
    } catch (error) {
      this.canvas.remove();
      throw error;
    }
    this.overlay = createOverlay(host);
    host.setAttribute('tabindex', '0');
    host.setAttribute('role', 'application');
    host.setAttribute('aria-label', settings.texts.graphName3D);
    this.listen();
    this.fingers = this.fingersOn(host);
  }

  readonly handle = {
    zoomIn: () => this.command(() => this.zoomBy(ZOOM_STEP)),
    zoomOut: () => this.command(() => this.zoomBy(1 / ZOOM_STEP)),
    fit: () =>
      this.command(() => {
        this.followed = null;
        this.aim();
      }),
    centreView: () =>
      this.command(() => {
        this.measure();
        this.view = centreView(this.view, this.fitNodes());
      }),
  };

  pin(node: NodeId): void {
    if (!this.shown || this.stopped || this.engine.dragged.includes(node)) {
      return;
    }
    const { x, y, z } = this.engine.node(node);
    this.callbacks.dispatch({ type: 'pinNode3D', node, at: { x, y, z } });
  }

  update(input: StageInput): void {
    if (this.stopped) return;
    if (this.shown) {
      this.guard(() => this.apply(input));
      return;
    }
    // The first picture at once, so that a shader that does not compile shows
    // while the 2D graph can still stay.
    this.apply(input);
  }

  resize(width: number, height: number): void {
    if (this.stopped || width <= 0 || height <= 0) return;
    this.guard(() => {
      this.size = { width, height };
      this.resized = true;
      if (this.input === null) return;
      this.measure();
      if (this.aimPending || this.aimsAgain()) this.aim();
      if (this.shown) this.requestFrame();
      else this.draw();
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.halt();
    this.listening.abort();
    this.picture.dispose();
    this.host.replaceChildren();
    this.host.classList.remove(
      QUIET_FOCUS,
      OVER_NODE,
      TURNING,
      PANNING,
      DRAGGING,
    );
    for (const name of ['tabindex', 'role', 'aria-label']) {
      this.host.removeAttribute(name);
    }
  }

  /** Carries out what differs from the input before. */
  private apply(input: StageInput): void {
    const previous = this.input;
    // A node that goes is put back before anything else reads its place.
    this.cancelHiddenMove(input);
    const renewed = input.graph !== this.graph;
    if (renewed) this.setGraph(input.graph);
    this.input = input;
    const { settings } = input;
    this.host.setAttribute('aria-label', settings.texts.graphName3D);
    if (previous === null || renewed) reportMeshes(this.graph);
    // Before the look, which has the size.
    sizeText(this.host, input);
    const relooked = this.takeLook();
    if (previous === null || renewed || relooked) this.giveSolids();
    // Nothing that is drawn is another, as when an application renders again.
    if (previous !== null && !relooked && sameInput(previous, input)) return;
    if (
      input.diff !== null ||
      settings.labels.maxLength !== previous?.settings.labels.maxLength
    ) {
      this.overlay.redress();
    }
    // Under a menu there is no tooltip, and no gesture or keyboard move goes on.
    if (input.menuOpen) {
      this.drop();
      this.endPress();
      this.showHover(null);
      this.over = null;
      this.host.classList.remove(OVER_NODE);
    }
    if (previous === null) {
      this.start(input);
    } else {
      this.react(previous, input);
      if (
        leavesFocusOnBody(previous, input) &&
        document.activeElement === document.body
      ) {
        this.takeFocus();
      }
    }
    this.reportLimits();
    if (this.shown) this.requestFrame();
    else this.draw();
  }

  /** Takes over new data. What names a node that is gone goes. */
  private setGraph(graph: Graph): void {
    if (this.followed !== null && !graph.nodes.has(this.followed)) {
      this.followed = null;
      this.following = false;
    }
    this.graph = graph;
    this.engine.setGraph(graph);
    this.picture.reserve(roomFor(graph));
    // The tooltip under a resting pointer is asked for anew.
    if (this.hovered !== null) this.hovered = '';
  }

  /**
   * Hands over the plates and meshes of the full graph, each with the nodes that
   * have it.
   */
  private giveSolids(): void {
    const solids = new Map<Solid, SolidUse>();
    for (const id of this.graph.nodes.keys()) {
      const { solid } = this.engine.node(id);
      if (solid === null) continue;
      const use = solids.get(solid);
      solids.set(solid, {
        nodes: (use?.nodes ?? 0) + 1,
        colours:
          use?.colours ??
          solid.colours.map((colour) => this.colourOn(solid, colour)),
      });
    }
    this.picture.setSolids(solids);
  }

  /**
   * A form of a picture covers what is under it, as in 2D, whatever its colour
   * says. A colour on a mesh is read as that of a sphere.
   */
  private colourOn({ kind }: Solid, colour: string): Rgb {
    return kind === 'tile'
      ? this.colours.opaqueOf(colour)
      : this.colours.rgbOf(colour);
  }

  /** Follows the variables of the style sheet; true when one is another. */
  private takeLook(): boolean {
    if (!this.readLook()) return false;
    this.picture.setTokens(this.tokens);
    return true;
  }

  /** Reads the look that the host has now; true when it is another. */
  private readLook(): boolean {
    const style = getComputedStyle(this.host);
    this.fontSize = parseFloat(style.fontSize) || FONT_SIZE;
    const texts = VARIABLES.map((name) =>
      style.getPropertyValue(`--sfgi-${name}`).trim(),
    );
    // The size as well: the labels are placed by it.
    const look = [...texts, this.fontSize].join('\n');
    if (look === this.look) return false;
    this.look = look;
    const [background = '', ring = '', link = '', node = '', dimmed = ''] =
      texts;
    const { colours } = this;
    this.tokens = {
      // First: it is the ground of the others.
      background: colours.setBackground(background),
      ring: colours.rgbOf(ring),
      link: colours.rgbOf(link),
      node: colours.rgbOf(node),
      dimmed: shareOf(dimmed),
    };
    return true;
  }

  private start(input: StageInput): void {
    this.engine.setPins(input.state.pins3D);
    this.arrange(input, null);
    this.measure();
    // A request that the first input carries is an old one.
    this.follow(null, FIRST_HEAT);
  }

  private react(previous: StageInput, input: StageInput): void {
    const { pins3D } = input.state;
    const pinsBefore = previous.state.pins3D;
    if (pins3D !== pinsBefore) this.engine.setPins(pins3D);
    const unpinned = [...pinsBefore.keys()].some((id) => !pins3D.has(id));
    const structure = input.diff?.structure === true;
    const changed = structure || !showsSame(previous.view, input.view);
    const sliders =
      previous.state.linkDistance !== input.state.linkDistance ||
      previous.state.repulsion !== input.state.repulsion;
    const respaced = otherForces(previous.settings, input.settings);
    this.view = this.zoomed(this.view.k, this.middle);
    if (changed || sliders || respaced || input.diff !== null) {
      // After a focus has ended, a node starts where it was.
      const ended = previous.state.focus !== null && input.state.focus === null;
      this.arrange(input, previous.state.focus, ended);
    }
    // With motion the layout follows the slider; without, it waits for the
    // value to be final.
    const slid = animates()
      ? sliders
      : previous.state.layoutCommit !== input.state.layoutCommit;
    if (
      sliders ||
      respaced ||
      previous.state.textSize !== input.state.textSize
    ) {
      this.following = false;
    }

    const { camera } = input.state;
    if (camera.seq !== previous.state.camera.seq) {
      this.following = false;
      const node =
        camera.kind === 'centre'
          ? camera.node
          : camera.kind === 'restore'
            ? camera.thenCentre
            : null;
      // A focus or a return stirs the layout; centring a node does so only
      // when other nodes are shown with it.
      this.follow(node, node === null || changed ? CHANGE_HEAT : null);
      return;
    }
    const before = previous.view.shownNodes;
    const newcomers = [...input.view.shownNodes].some((id) => !before.has(id));
    if (newcomers) {
      this.following = false;
      if (before.size === 0) this.follow(null, CHANGE_HEAT);
      else this.heat(CHANGE_HEAT);
      return;
    }
    // Other links, with the nodes from before.
    if (structure) {
      this.following = false;
      this.heat(CHANGE_HEAT);
      return;
    }
    // Nodes or links only leave: a running run goes on, the viewpoint stays.
    if (changed) this.following = false;
    if (slid) this.following = false;
    // A released node goes where the layout has it; following goes on.
    const tight =
      input.diff?.size3D === true &&
      this.engine.isTight(input.diff.look.nodes, input.view.shownLinks);
    if (slid || respaced || unpinned || tight) this.heat(SLIDER_HEAT);
  }

  private arrange(
    { state, view, settings }: StageInput,
    previousFocus: StageInput['state']['focus'],
    focusEnded = false,
  ): void {
    // Only an entry that is new says where its node comes from now; a member
    // that returns keeps the entry of the node that brought it in first.
    const broughtInBy =
      state.focus &&
      new Map(
        [...state.focus.broughtInBy].filter(
          ([id, by]) => previousFocus?.broughtInBy.get(id) !== by,
        ),
      );
    this.engine.arrange({
      nodes: view.shownNodes,
      links: view.shownLinks,
      linkDistance: state.linkDistance,
      repulsion: state.repulsion,
      settings,
      anchoring: focusEnded
        ? null
        : { broughtInBy, selection: state.selection },
    });
  }

  private heat(alpha: number): void {
    this.engine.heat(alpha, animates());
  }

  /**
   * Runs the layout, when asked, and fits the graph or centres a node: now, and
   * on each tick until a running layout has settled.
   */
  private follow(node: NodeId | null, alpha: number | null): void {
    if (alpha !== null) this.heat(alpha);
    this.followed = node;
    this.following = this.engine.running;
    this.aim();
  }

  /** Never while nodes are moved: viewpoint and node would chase each other. */
  private aimsAgain(): boolean {
    return this.following && this.engine.dragged.length === 0;
  }

  private ticked(): void {
    if (this.aimsAgain()) this.aim();
    this.requestFrame();
  }

  private settled(): void {
    if (this.following) this.aim();
    this.following = false;
    this.requestFrame();
  }

  /** The free region of the stage, whose middle the turning centre takes. */
  private measure(): Region | null {
    if (this.size === null || this.input === null) return null;
    const { insets } = this.input.settings;
    const region = freeRegion(this.size, insets, this.callbacks.reserved());
    this.middle = region.middle;
    return region;
  }

  private frame(size: Size): Frame {
    return { width: size.width, height: size.height, middle: this.middle };
  }

  /** The shown nodes as the fit sees them. */
  private fitNodes(): FitNode[] {
    return [...(this.input?.view.shownNodes ?? [])].map((id) => {
      const { x, y, z, body } = this.engine.node(id);
      return {
        at: new Vector3(x, y, z),
        body,
        labelWidth: labelWidth(this.labelOf(id), this.textSize()),
        labelHeight: this.lineHeight(),
        loops: (this.graph.linksByNode.get(id) ?? []).some(
          ({ source, target }) => source === target,
        ),
      };
    });
  }

  private aim(): void {
    const region = this.measure();
    this.aimPending = region === null;
    const { input, size } = this;
    if (region === null || size === null || input === null) return;
    if (this.followed === null) {
      this.view = fitView(
        this.view,
        this.fitNodes(),
        this.frame(size),
        region,
        input.settings.zoom,
      );
    } else {
      const { x, y, z } = this.engine.node(this.followed);
      this.view = { ...this.view, centre: new Vector3(x, y, z) };
    }
    this.reportLimits();
  }

  private zoomBy(factor: number): void {
    this.view = this.zoomed(this.view.k * factor, this.middle);
  }

  /** The viewpoint at another zoom, within the range, about a point. */
  private zoomed(k: number, at: Point): Viewpoint {
    const { input, size, view } = this;
    if (input === null || size === null) return view;
    return zoomTo(view, k, at, this.frame(size), input.settings.zoom);
  }

  private reportLimits(): void {
    if (this.input === null) return;
    const { min, max } = this.input.settings.zoom;
    const atMin = this.view.k <= min;
    const atMax = this.view.k >= max;
    // The first report replaces what the other stage has said.
    if (atMin === this.limits?.atMin && atMax === this.limits.atMax) return;
    this.limits = { atMin, atMax };
    this.callbacks.onZoomLimits(this.limits);
  }

  private command(run: () => void): void {
    if (this.stopped) return;
    this.callbacks.onUsed();
    this.following = false;
    this.guard(() => {
      run();
      this.reportLimits();
      this.requestFrame();
    });
  }

  /** A frame that draws, or one that only looks for what is under the pointer. */
  private requestFrame(redraw = true): void {
    if (redraw) {
      this.dirty = true;
      this.lines = null;
    }
    if (this.stopped || this.frameRequest !== null) return;
    this.frameRequest = requestAnimationFrame(() => {
      this.frameRequest = null;
      this.guard(() => {
        if (this.dirty) this.draw();
        this.hover();
      });
    });
  }

  /** The nodes that are drawn: a node beyond the near limit is left out whole. */
  private drawnNodes(frame: Frame): PickNode[] {
    const near = nearLimit(frame);
    const nodes: PickNode[] = [];
    for (const id of this.input?.view.shownNodes ?? []) {
      const { x, y, z, radius, square, body } = this.engine.node(id);
      const at = new Vector3(x, y, z);
      if (project(at, this.view, frame).depth - body < near) continue;
      nodes.push({ id, at, radius, square });
    }
    return nodes;
  }

  private lineEnd(id: NodeId): LineEnd {
    const { x, y, z, radius, square, solid, body } = this.engine.node(id);
    const thickness = this.input?.settings.tile.thickness ?? 0;
    const half = thickness / 2 / radius;
    return { at: new Vector3(x, y, z), radius, square, solid, half, body };
  }

  /** The shown links as they are drawn, computed once for each picture. */
  private drawnLinks(frame: Frame): readonly DrawnLink[] {
    this.lines ??= (this.input?.view.shownLinks ?? []).map((link) => {
      const { source, target, bend, open } = link;
      const line = linkLine(
        {
          source: this.lineEnd(source),
          target: this.lineEnd(target),
          loop: source === target,
          bend,
          open,
        },
        this.view,
        frame,
      );
      return { link, line };
    });
    return this.lines;
  }

  /** What the pointer can find of the links. */
  private pickLinks(frame: Frame): PickLink[] {
    const text = this.textSize();
    return this.drawnLinks(frame).map(({ link, line }) => {
      const { points, cone, name } = line;
      return {
        id: link.id,
        // A line with a filled head is found up to the tip of its cone.
        points:
          cone === null
            ? points
            : [...points, project(cone.tip, this.view, frame)],
        dashed: link.dashed,
        width: link.width,
        name:
          link.always && link.name !== null && name !== null
            ? {
                x: name.x,
                y: name.y,
                depth: name.depth,
                width: labelWidth(link.name, text),
                height: this.lineHeight(),
              }
            : null,
      };
    });
  }

  /** The height of a line of text on the graph, in px. */
  private lineHeight(): number {
    return (this.fontSize * 4) / 3;
  }

  /** How long a text on the graph is, and how large. */
  private textSize() {
    const maxLength = this.input?.settings.labels.maxLength ?? 0;
    return { fontSize: this.fontSize, maxLength };
  }

  private draw(): void {
    const { input, size } = this;
    if (input === null || size === null) return;
    this.dirty = false;
    // Before anything reads the places of the nodes.
    this.followPointer();
    this.lines = null;
    // Only with a picture to follow, so that the canvas is never left empty.
    if (this.resized) {
      this.picture.resize(size.width, size.height);
      this.resized = false;
    }
    const frame = this.frame(size);
    const highlight = this.dimmedBy(input);
    const fade = (colour: Rgb) =>
      highlight === null
        ? colour
        : dimColour(colour, this.tokens.background, this.tokens.dimmed);
    const nodes = this.drawnNodes(frame);
    const bodies: Body[] = [];
    for (const { id, at, radius, square } of nodes) {
      const node = this.graph.nodes.get(id);
      if (node === undefined) continue;
      const { color, pattern } = node;
      const colour =
        color === null ? this.tokens.node : this.colours.rgbOf(color);
      const dimmed = highlight !== null && id !== highlight;
      const { solid } = this.engine.node(id);
      bodies.push({
        at,
        radius,
        square,
        solid,
        colour: dimmed ? fade(colour) : colour,
        own:
          color !== null && solid?.current.includes(true)
            ? this.colourOn(solid, color)
            : null,
        // A plate shows its picture and a mesh its colour, without a pattern.
        mark: pattern === 'none' || solid !== null ? null : pattern,
        dimmed,
        pinned: input.state.pins3D.has(id),
      });
    }
    const strips: Strip[] = [];
    const cones: Cone[] = [];
    for (const { link, line } of this.drawnLinks(frame)) {
      const { color, width, dashed } = link;
      const colour = fade(
        color === null ? this.tokens.link : this.colours.rgbOf(color),
      );
      const dash = dashed ? DASH : null;
      strips.push({ points: line.points, width, dash, colour });
      if (line.cone !== null) cones.push({ ...line.cone, colour });
      for (const points of line.open) {
        strips.push({ points, width: OPEN_WIDTH, dash: null, colour });
      }
    }
    this.picture.draw({
      view: this.view,
      frame,
      bodies,
      thickness: input.settings.tile.thickness,
      cones,
      strips,
    });
    // In the same task as the picture, so that both show in the same frame.
    this.label(input, frame, nodes);
    this.shown = true;
  }

  /** The highlighted node while it is shown, which fades all others. */
  private dimmedBy({ state, view }: StageInput): NodeId | null {
    const { highlight } = state;
    return highlight !== null && view.shownNodes.has(highlight)
      ? highlight
      : null;
  }

  /** Puts labels, names and rings where the picture has nodes and lines. */
  private label(
    input: StageInput,
    frame: Frame,
    nodes: readonly PickNode[],
  ): void {
    const { state } = input;
    this.overlay.draw({
      nodes: nodes.map(({ id, at }) => {
        const { x, y, depth, scale } = project(at, this.view, frame);
        const outline = this.engine.node(id).body * scale;
        return { id, label: this.labelOf(id), x, y, depth, outline };
      }),
      selected: new Set(state.selected),
      highlight: state.highlight,
      hovered: this.over,
      focusRoot: state.focus?.root ?? null,
      names: this.linkNames(input, frame),
      nodeLabels: state.nodeLabels,
      maxLength: input.settings.labels.maxLength,
      dimming: this.dimmedBy(input) !== null,
    });
  }

  /** The names that always show, the others while the switch is on. */
  private linkNames({ state }: StageInput, frame: Frame): OverlayName[] {
    const names: OverlayName[] = [];
    for (const { link, line } of this.drawnLinks(frame)) {
      const { id, name: text, always, italic } = link;
      if (line.name === null || text === null) continue;
      if (!always && !state.linkLabels) continue;
      const { x, y, depth } = line.name;
      names.push({ id, text, italic, x, y, depth });
    }
    return names;
  }

  /** Only the overlay changes with the node under the pointer. */
  private setOver(node: NodeId | null): void {
    const { input, size } = this;
    if (node === this.over) return;
    this.over = node;
    if (input === null || size === null) return;
    const frame = this.frame(size);
    this.label(input, frame, this.drawnNodes(frame));
  }

  private scene(size: Size): PickScene {
    const frame = this.frame(size);
    return {
      nodes: this.drawnNodes(frame),
      links: this.pickLinks(frame),
      view: this.view,
      frame,
    };
  }

  /** A point of the window in px of the stage. */
  private stagePoint({ x, y }: Point): Point {
    const { left, top } = this.host.getBoundingClientRect();
    return { x: x - left, y: y - top };
  }

  private hitAt({ clientX, clientY }: MouseEvent): Hit {
    if (this.size === null) return null;
    const at = this.stagePoint({ x: clientX, y: clientY });
    return pick(at, this.scene(this.size));
  }

  private nodeAt(event: MouseEvent): NodeId | null {
    const hit = this.hitAt(event);
    return hit?.kind === 'node' ? hit.node : null;
  }

  /** The cursor and the tooltip for what is under the pointer. */
  private hover(): void {
    const { pointer, size, press, input } = this;
    if (pointer === null) return;
    const busy = press?.moving === true || input?.menuOpen === true;
    const at = this.stagePoint(pointer);
    const hit = busy || size === null ? null : pick(at, this.scene(size));
    const node = hit?.kind === 'node' ? hit.node : null;
    this.host.classList.toggle(OVER_NODE, node !== null);
    this.setOver(node);
    this.showHover(pointer.quiet ? null : hit, at);
  }

  private showHover(hit: Hit, at: Point = { x: 0, y: 0 }): void {
    // A pin that comes or goes under a resting pointer renews the tooltip.
    const key =
      hit === null
        ? null
        : `${at.x} ${at.y} ${
            hit.kind === 'node'
              ? `node ${hit.node} ${this.isPinned(hit.node)}`
              : `link ${hit.link}`
          }`;
    if (key === this.hovered) return;
    this.hovered = key;
    const content = hit === null ? null : this.hoverContent(hit);
    this.callbacks.hover(content === null ? null : { content, at });
  }

  private isPinned(node: NodeId): boolean {
    return this.input?.state.pins3D.has(node) === true;
  }

  private hoverContent(hit: NonNullable<Hit>): HoverContent | null {
    if (hit.kind === 'node') {
      const { node } = hit;
      return { kind: 'node', node, pinned: this.isPinned(node) };
    }
    const link = this.input?.view.shownLinks.find(({ id }) => id === hit.link);
    return link === undefined ? null : { kind: 'link', link };
  }

  private listen(): void {
    const { signal } = this.listening;
    const on = <E extends Event>(
      target: EventTarget,
      type: string,
      handle: (event: E) => void,
      options: AddEventListenerOptions = {},
    ) =>
      target.addEventListener(
        type,
        (event) => this.guard(() => handle(event as E)),
        { ...options, signal },
      );
    // What a finger does is told by the recogniser.
    const onPointer = (type: string, handle: (event: PointerEvent) => void) =>
      on<PointerEvent>(this.host, type, (event) => {
        if (event.pointerType !== 'touch') handle(event);
      });

    onPointer('pointerdown', (event) => this.pressed(event));
    onPointer('pointermove', (event) => this.moved(event));
    onPointer('pointerleave', () => this.pointerGone());
    on<MouseEvent>(this.host, 'click', (event) => this.click(event));
    on<MouseEvent>(this.host, 'dblclick', (event) => this.doubleClick(event));
    on<KeyboardEvent>(this.host, 'keydown', (event) => this.key(event));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      onPointer(type, (event) => this.released(event));
    }
    on(window, 'blur', () => {
      this.endPress();
      this.drop();
    });
    // Another button than the primary takes no focus and starts no scrolling;
    // nor does a press that only closes a menu.
    on<MouseEvent>(this.host, 'mousedown', (event) => {
      if (event.button !== 0 || this.swallowPress) event.preventDefault();
    });
    on<MouseEvent>(this.host, 'contextmenu', (event) => this.menuAt(event));
    // Every wheel event, or the browser would zoom or scroll the page.
    on<WheelEvent>(this.host, 'wheel', (event) => this.wheel(event), {
      passive: false,
    });
    on<KeyboardEvent>(
      window,
      'keydown',
      (event) => {
        // Escape while a node is moved only puts it back.
        if (
          event.key === 'Escape' &&
          this.press?.moving === true &&
          this.press.gesture.kind === 'move'
        ) {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.cancelMove();
        }
        if (!event.repeat) this.keyedSincePress = true;
        this.keyWasLast = true;
        this.host.classList.remove(QUIET_FOCUS);
      },
      { capture: true },
    );
    on(
      window,
      'pointerdown',
      () => {
        this.keyWasLast = false;
        this.keyedSincePress = false;
      },
      { capture: true },
    );
    // Also focus that a closing menu gives back after a pointer press.
    on(this.host, 'focus', () =>
      this.host.classList.toggle(QUIET_FOCUS, !this.keyWasLast),
    );
    on(this.host, 'blur', () => {
      this.host.classList.remove(QUIET_FOCUS);
      this.drop();
    });
  }

  /**
   * A finger does what the mouse does because it is one: each call goes to the
   * methods of the mouse, and only the pinch has a way of its own.
   */
  private fingersOn(host: HTMLElement): Fingers {
    const PRIMARY = { button: 0, buttons: 1 };
    const mouse = (type: string, { id, at }: Finger, more?: PointerEventInit) =>
      new PointerEvent(type, {
        pointerId: id,
        pointerType: 'mouse',
        clientX: at.x,
        clientY: at.y,
        ...more,
      });
    /** False for a node that has gone meanwhile. */
    const press = (
      finger: Finger,
      node: NodeId | null,
      more: PointerEventInit,
    ): boolean => {
      if (node !== null && this.input?.view.shownNodes.has(node) !== true) {
        return false;
      }
      this.pressed(mouse('pointerdown', finger, more), node);
      return true;
    };
    /** Nothing is pointed at when a finger has done something. */
    const acting =
      <A extends unknown[]>(act: (...given: A) => void) =>
      (...given: A) => {
        act(...given);
        this.pointerGone();
      };
    return new Fingers(
      host,
      {
        guard: (run) => this.guard(run),
        nodeOn: (event) => this.nodeAt(event),
        nodeNear: (at) =>
          this.size === null
            ? null
            : pickNear(this.stagePoint(at), this.scene(this.size), NEAR),
        tap: acting((finger, node, shiftKey, detail) => {
          const more = { shiftKey, detail };
          if (!press(finger, node, { ...PRIMARY, ...more })) return;
          this.released(mouse('pointerup', finger, more));
          this.click(mouse('click', finger, more), node);
          if (detail === 2) this.doubleClick(mouse('dblclick', finger, more));
        }),
        menu: acting((finger, node) => {
          if (!press(finger, node, { button: 2, buttons: 2 })) return;
          this.callbacks.onNodeMenu(node, finger.at);
        }),
        take: acting((finger, node) => press(finger, node, PRIMARY)),
        drag: acting((finger) =>
          this.moved(mouse('pointermove', finger, PRIMARY)),
        ),
        drop: acting((finger) => this.released(mouse('pointerup', finger))),
        undo: acting((finger) => {
          // The mouse may be the one that moves a node.
          if (this.press?.pointer !== finger.id) return;
          this.cancelMove();
          this.released(mouse('pointerup', finger));
        }),
        pinch: acting((from, to, factor) => this.pinch(from, to, factor)),
      },
      false,
    );
  }

  /** Moves the graph with what was between two fingers, and zooms there. */
  private pinch(from: Point, to: Point, factor: number): void {
    this.callbacks.onUsed();
    if (this.input?.menuOpen === true) this.callbacks.onCloseMenu();
    this.following = false;
    this.view = panBy(this.view, to.x - from.x, to.y - from.y);
    this.view = this.zoomed(this.view.k * factor, this.stagePoint(to));
    this.reportLimits();
    this.requestFrame();
  }

  /** Nothing is pointed at: no tooltip, cursor or label of its own. */
  private pointerGone(): void {
    this.pointer = null;
    this.showHover(null);
    this.setOver(null);
    this.host.classList.remove(OVER_NODE);
  }

  private takeFocus(): void {
    this.host.focus({ preventScroll: true });
    this.host.classList.toggle(QUIET_FOCUS, !this.keyWasLast);
  }

  /** `node`: what is meant, where that is not what is under the pointer. */
  private pressed(event: PointerEvent, node?: NodeId | null): void {
    // Before the press does anything else.
    this.drop();
    // Any button, also one that only closes a menu.
    this.callbacks.onUsed();
    this.following = false;
    const { button, buttons, pointerId, clientX, clientY } = event;
    const held = this.press;
    if (held?.moving === true) {
      // Another button or pointer during a gesture changes nothing. The same
      // pointer without the button: its release was never seen.
      if (pointerId !== held.pointer || (buttons & held.button) !== 0) return;
      this.endPress();
    }
    this.gestured = false;
    this.contextual = false;
    this.swallowPress = false;
    // No tooltip until the pointer moves again.
    this.pointer = { x: clientX, y: clientY, quiet: true };
    this.showHover(null);
    // With a menu open a press of any button only closes it.
    if (this.input?.menuOpen === true) {
      this.callbacks.onCloseMenu();
      this.swallowPress = button === 0;
      return;
    }
    // Primary and middle only.
    if (button > 1) return;
    this.press = {
      pointer: pointerId,
      button: button === 1 ? 4 : 1,
      // Shift or the middle button pans, on a node too.
      gesture:
        button === 1 || event.shiftKey
          ? { kind: 'pan' }
          : this.gripAt(event, node),
      x: clientX,
      y: clientY,
      moving: false,
    };
  }

  /** A move of the node under the press, else a turn. */
  private gripAt(event: PointerEvent, node = this.nodeAt(event)): Gesture {
    if (node === null || this.size === null) return { kind: 'turn' };
    const at = this.stagePoint({ x: event.clientX, y: event.clientY });
    const { x, y, z } = this.engine.node(node);
    const middle = project(
      new Vector3(x, y, z),
      this.view,
      this.frame(this.size),
    );
    const grab = {
      x: (middle.x - at.x) / middle.scale,
      y: (middle.y - at.y) / middle.scale,
    };
    return { kind: 'move', node, grab };
  }

  private moved(event: PointerEvent): void {
    const { clientX, clientY, buttons } = event;
    this.pointer = { x: clientX, y: clientY, quiet: buttons !== 0 };
    const { press } = this;
    if (press === null || event.pointerId !== press.pointer) {
      this.requestFrame(false);
      return;
    }
    // The release was not seen here.
    if ((buttons & press.button) === 0) {
      this.endPress();
      return;
    }
    const { gesture } = press;
    if (gesture.kind === 'spent') return;
    const dx = clientX - press.x;
    const dy = clientY - press.y;
    if (!press.moving) {
      if (Math.hypot(dx, dy) < GESTURE_DISTANCE) return;
      this.begin(press);
    }
    press.x = clientX;
    press.y = clientY;
    // A moved node is placed by the frame, from where the pointer then is.
    if (gesture.kind === 'pan') this.view = panBy(this.view, dx, dy);
    else if (gesture.kind === 'turn') this.view = turnBy(this.view, dx, dy);
    this.requestFrame();
  }

  /** The press has moved far enough: it is a gesture, and no click. */
  private begin(press: Press): void {
    const { gesture } = press;
    press.moving = true;
    this.gestured = true;
    this.clicks = [null, null];
    this.following = false;
    this.host.classList.remove(OVER_NODE);
    if (gesture.kind === 'move') {
      const { node } = gesture;
      const group =
        this.input === null
          ? [node]
          : groupOf(this.input.state, this.input.view, node);
      this.engine.beginDrag(group, animates());
      this.host.classList.add(DRAGGING);
    } else {
      this.host.classList.add(gesture.kind === 'pan' ? PANNING : TURNING);
    }
    this.showHover(null);
    this.over = null;
    // Only now, so that a press without a movement stays a click.
    this.host.setPointerCapture?.(press.pointer);
  }

  /**
   * Puts the held node where the point of it that was taken is under the
   * pointer, in the plane that faces the viewer now, so its depth is kept. Those
   * that move with it get the same offset in space, also one that is not drawn.
   * Asked for every picture, so wheel, keys and resize need nothing of their
   * own. While the held node is beyond the near limit, all stay where they are.
   */
  private followPointer(): void {
    const { press, size } = this;
    if (press?.moving !== true || press.gesture.kind !== 'move') return;
    if (size === null) return;
    const { node, grab } = press.gesture;
    const frame = this.frame(size);
    const { x, y, z, body } = this.engine.node(node);
    const from = new Vector3(x, y, z);
    const drawn = project(from, this.view, frame);
    if (drawn.depth - body < nearLimit(frame)) return;
    const at = this.stagePoint(press);
    this.engine.dragTo(
      moveInPlane(
        from,
        at.x + grab.x * drawn.scale - drawn.x,
        at.y + grab.y * drawn.scale - drawn.y,
        this.view,
        frame,
      ),
    );
  }

  private released(event: PointerEvent): void {
    const { press } = this;
    if (event.pointerId !== press?.pointer) return;
    // Only a release says where the pointer is.
    if (event.type === 'pointerup' && press.moving) {
      press.x = event.clientX;
      press.y = event.clientY;
      this.pointer = { x: press.x, y: press.y, quiet: true };
    }
    this.endPress();
  }

  /** Ends a gesture, and drops what was moved; nothing goes on after it. */
  private endPress(): void {
    const { press } = this;
    // A drawing that is lost or gone pins nothing.
    if (press === null || this.stopped) return;
    const { gesture, moving } = press;
    // Once more, from where the pointer was last.
    this.followPointer();
    this.press = null;
    this.host.classList.remove(TURNING, PANNING, DRAGGING);
    if (!moving) return;
    if (gesture.kind === 'move') this.pinDropped();
    this.requestFrame();
  }

  /** Pins what was dragged where it is, in one task, so as one change. */
  private pinDropped(): void {
    for (const [node, at] of this.engine.endDrag() ?? []) {
      this.callbacks.dispatch({ type: 'pinNode3D', node, at });
    }
  }

  /**
   * Puts what was moved back, pinned or not as before. The press stays until its
   * release, so that nothing else comes of it.
   */
  private cancelMove(): void {
    const { press } = this;
    if (press === null || press.gesture.kind !== 'move') return;
    this.engine.cancelDrag();
    press.gesture = { kind: 'spent' };
    press.moving = true;
    this.gestured = true;
    this.clicks = [null, null];
    this.host.classList.remove(OVER_NODE, DRAGGING);
    this.requestFrame();
  }

  /** A move that loses one of its nodes is cancelled whole. */
  private cancelHiddenMove({ view }: StageInput): void {
    const isGone = (node: NodeId) => !view.shownNodes.has(node);
    if (this.carry !== null && isGone(this.carry.node)) this.cancelCarry();
    const gesture = this.press?.gesture;
    if (gesture?.kind !== 'move') return;
    if ([gesture.node, ...this.engine.dragged].some(isGone)) this.cancelMove();
  }

  /** Shift makes a click add a node to the selection or take it out. */
  private toggles({ shiftKey }: MouseEvent): boolean {
    return shiftKey && (this.input?.settings.selection.max ?? 1) > 1;
  }

  private click(event: MouseEvent, under = this.nodeAt(event)): void {
    // A double-click whose first press closed a menu does nothing either.
    this.swallowing =
      this.swallowPress || (this.swallowing && event.detail > 1);
    this.swallowPress = false;
    const ignored = this.swallowing || this.gestured || this.contextual;
    const node = ignored ? null : under;
    this.clicks = [this.clicks[1] ?? null, node];
    if (ignored) return;
    if (this.toggles(event)) {
      if (node !== null) this.callbacks.dispatch({ type: 'toggleNode', node });
      return;
    }
    this.callbacks.dispatch(
      node === null ? { type: 'clearSelection' } : { type: 'selectNode', node },
    );
  }

  /**
   * Expands the node that both clicks were on. The host is the target of every
   * click, so the browser does not tell whether they were on the same node. With
   * Shift they have toggled it twice, and that is all.
   */
  private doubleClick(event: MouseEvent): void {
    if (this.toggles(event)) return;
    const [first, second] = this.clicks;
    if (first === null || first === undefined || first !== second) return;
    if (this.input?.actions.includes('expand') !== true) return;
    this.callbacks.dispatch({ type: 'expandNode', node: first });
  }

  /** The browser's own menu never opens on the graph. */
  private menuAt(event: MouseEvent): void {
    event.preventDefault();
    // The menu key and Shift+F10 act through `keydown` alone.
    if (this.keyedSincePress) return;
    // A gesture opens no menu, also after its end, until the next press: some
    // systems send the event only at the release of a second button.
    if (this.gestured) return;
    // It ends a press that has not moved, as Ctrl with the primary button does
    // on macOS: nothing turns any more and no click follows.
    if (this.press !== null) {
      this.press = null;
      this.contextual = true;
    }
    const node = this.nodeAt(event);
    if (node === null) return;
    this.callbacks.onNodeMenu(node, { x: event.clientX, y: event.clientY });
  }

  private key(event: KeyboardEvent): void {
    const command = keyCommand(event);
    if (command === null) return;
    // Enter is the graph's only while a node is picked up.
    if (command.kind === 'select' && this.carry === null) return;
    // What the application has taken from the user is left to the browser.
    const action = nodeActionOf(command);
    if (
      this.carry === null &&
      ((action !== null && this.input?.actions.includes(action) !== true) ||
        (command.kind === 'menu' && this.input?.hasMenu !== true))
    ) {
      return;
    }
    event.preventDefault();
    // Also a command that only announces something.
    this.callbacks.onUsed();
    if (event.repeat && actsOnce(command)) return;
    if (this.carry !== null) {
      this.carryKey(this.carry, command);
      return;
    }

    switch (command.kind) {
      case 'move': {
        const { x, y } = STEPS[command.direction];
        this.command(() => {
          this.view = turnBy(this.view, x * KEY_TURN, y * KEY_TURN);
        });
        break;
      }
      case 'pan': {
        // The view moves in the direction, so the graph goes the other way.
        const { x, y } = STEPS[command.direction];
        this.command(() => {
          this.view = panBy(this.view, -x * KEY_PAN, -y * KEY_PAN);
        });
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
      default:
        this.onSelected(command);
    }
  }

  /** A command on a node acts on the selected one, while it is shown. */
  private onSelected(command: KeyCommand): void {
    const node = this.input?.state.selection ?? null;
    if (node === null) {
      this.callbacks.announce(this.texts().noSelection);
      return;
    }
    if (this.input?.view.shownNodes.has(node) !== true) {
      this.callbacks.announce(this.texts().notInView(this.labelOf(node)));
      return;
    }
    if (command.kind === 'menu') {
      this.callbacks.onNodeMenu(node, this.besideNode(node));
      return;
    }
    if (command.kind === 'pickUp') {
      this.pickUp(node);
      return;
    }
    if (command.kind === 'unpin') {
      this.callbacks.dispatch({ type: 'unpinNode3D', node });
      return;
    }
    const action = nodeCommandAction(command, node);
    if (action !== null) this.callbacks.dispatch(action);
  }

  private texts(): GraphTexts {
    return this.input?.settings.texts ?? DEFAULT_TEXTS;
  }

  private labelOf(id: NodeId): string {
    return this.graph.nodes.get(id)?.label ?? '';
  }

  /** Where a node is in the picture; null when it is too near to be drawn. */
  private placeInPicture(id: NodeId, frame: Frame) {
    const { x, y, z, body } = this.engine.node(id);
    const at = new Vector3(x, y, z);
    const tooNear =
      project(at, this.view, frame).depth - body < nearLimit(frame);
    return tooNear ? null : at;
  }

  private pickUp(node: NodeId): void {
    // Not while the pointer has a node or the graph.
    if (this.press !== null || this.size === null) return;
    if (this.placeInPicture(node, this.frame(this.size)) === null) {
      this.callbacks.announce(this.texts().notInView(this.labelOf(node)));
      return;
    }
    this.carry = { node, moved: false };
    this.following = false;
    this.engine.beginDrag([node], animates());
    // No tooltip until the pointer moves again.
    if (this.pointer !== null) this.pointer = { ...this.pointer, quiet: true };
    this.showHover(null);
    this.callbacks.announce(this.texts().pickedUp(this.labelOf(node)));
    this.requestFrame();
  }

  /** While a node is picked up, the other keys of the graph do nothing. */
  private carryKey(carry: Carry, command: KeyCommand): void {
    if (command.kind === 'move') this.step(carry, command.direction);
    else if (command.kind === 'select') this.drop();
    else if (command.kind === 'escape') this.cancelCarry();
  }

  /**
   * Moves the picked-up node on screen, in the plane that faces the viewer, and
   * pans by the least that keeps it well inside the stage.
   */
  private step(carry: Carry, direction: Direction): void {
    const { size } = this;
    if (size === null) return;
    const frame = this.frame(size);
    const from = this.placeInPicture(carry.node, frame);
    if (from === null) return;
    const { x, y } = STEPS[direction];
    const to = moveInPlane(
      from,
      x * MOVE_STEP,
      y * MOVE_STEP,
      this.view,
      frame,
    );
    this.engine.dragTo(to);
    carry.moved = true;
    this.following = false;
    const at = project(to, this.view, frame);
    const still = { x: 0, y: 0, k: 1 };
    const shift = revealCamera(still, at, size, FOCUS_MARGIN);
    if (shift !== still) {
      // `panBy` counts px at the turning depth, the shift at the node's.
      const ratio = this.view.k / at.scale;
      this.view = panBy(this.view, shift.x * ratio, shift.y * ratio);
    }
    this.requestFrame();
  }

  /** Drops a picked-up node; one that never moved stays as it was. */
  private drop(): void {
    const { carry } = this;
    if (carry === null || this.stopped) return;
    if (!carry.moved) {
      this.cancelCarry();
      return;
    }
    this.carry = null;
    this.callbacks.announce(this.texts().dropped(this.labelOf(carry.node)));
    this.pinDropped();
    this.requestFrame();
  }

  private cancelCarry(): void {
    this.carry = null;
    this.engine.cancelDrag();
    this.callbacks.announce(this.texts().moveCancelled);
    this.requestFrame();
  }

  /**
   * Where the menu of a node opens from the keyboard, in window coordinates:
   * the lower right corner of its box, or the middle of the stage when the node
   * is out of the picture.
   */
  private besideNode(id: NodeId): Point {
    const { left, top } = this.host.getBoundingClientRect();
    const { width, height } = this.size ?? { width: 0, height: 0 };
    const middle = { x: left + width / 2, y: top + height / 2 };
    if (this.size === null) return middle;
    const frame = this.frame(this.size);
    const { x, y, z, body } = this.engine.node(id);
    const at = project(new Vector3(x, y, z), this.view, frame);
    const out =
      at.depth - body < nearLimit(frame) ||
      at.x < 0 ||
      at.y < 0 ||
      at.x > width ||
      at.y > height;
    return out
      ? middle
      : {
          x: left + at.x + body * at.scale,
          y: top + at.y + body * at.scale,
        };
  }

  private wheel(event: WheelEvent): void {
    this.callbacks.onUsed();
    event.preventDefault();
    if (this.size === null) return;
    this.following = false;
    const unit =
      event.deltaMode === 1
        ? WHEEL_LINES
        : event.deltaMode === 2
          ? WHEEL_PAGES
          : WHEEL_PIXELS;
    const factor =
      2 ** (-event.deltaY * unit * (event.ctrlKey ? WHEEL_CTRL : 1));
    const { clientX, clientY, buttons } = event;
    this.pointer = { x: clientX, y: clientY, quiet: buttons !== 0 };
    this.view = this.zoomed(
      this.view.k * factor,
      this.stagePoint({ x: clientX, y: clientY }),
    );
    this.reportLimits();
    this.requestFrame();
  }

  /** For what runs from an event or a timer: an exception ends the 3D mode. */
  private guard(run: () => void): void {
    if (this.stopped) return;
    try {
      run();
    } catch (error) {
      this.fail(error);
    }
  }

  private halt(): void {
    this.stopped = true;
    this.fingers?.destroy();
    this.engine.stop();
    if (this.frameRequest !== null) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = null;
    this.press = null;
    this.carry = null;
  }

  private fail(error: unknown): void {
    if (this.stopped) return;
    this.halt();
    this.callbacks.fail(error);
  }
}

function sameInput(a: StageInput, b: StageInput): boolean {
  return (
    a.graph === b.graph &&
    a.state === b.state &&
    a.view === b.view &&
    a.settings === b.settings &&
    a.menuOpen === b.menuOpen
  );
}

/** The graphs whose meshes were told of, so that 3D made again says nothing. */
const reported = new WeakSet<Graph>();

/** Tells once for each graph how many nodes have a mesh that cannot be used. */
function reportMeshes(graph: Graph): void {
  if (reported.has(graph)) return;
  reported.add(graph);
  const { length } = [...graph.nodes.values()].filter(
    ({ form3D, size }) =>
      typeof form3D !== 'string' && solidOf(form3D, size) === null,
  );
  if (length === 0) return;
  const nodes = length === 1 ? '1 node has' : `${length} nodes have`;
  console.warn(`sirdar-force-graph: ${nodes} a shape3D that cannot be used`);
}

/** Room for every node and every filled head of the full graph. */
function roomFor({ nodes, links }: Graph): Room {
  const cones = links.filter(({ open }) => !open).length;
  return { bodies: nodes.size, cones };
}

/** A percentage or a number, as `opacity` has it, from 0 to 1. */
function shareOf(text: string): number {
  const share = parseFloat(text) / (text.endsWith('%') ? 100 : 1);
  return Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : DIMMED;
}

/** True when the spacing or the forces are others than before. */
function otherForces(a: ResolvedSettings, b: ResolvedSettings): boolean {
  return (
    a.spacing.aroundNode !== b.spacing.aroundNode ||
    a.spacing.minLinkLength !== b.spacing.minLinkLength ||
    a.layout.centrePull !== b.layout.centrePull ||
    a.layout.repulsionReach !== b.layout.repulsionReach
  );
}
