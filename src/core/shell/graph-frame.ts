import type { NodeId } from '../data/graph.js';
import { DEFAULT_SETTINGS } from '../settings.js';
import type { Size } from '../stage/camera.js';
import type { HoverContent } from '../stage/marks.js';
import { StageController } from '../stage/stage-controller.js';
import type { StageCallbacks } from '../stage/stage-controller.js';
import type { CreateStage3D, Stage3D } from '../stage/stage-3d.js';
import type { StageInput } from '../stage/stage-input.js';
import type { ZoomLimits } from '../view/types.js';
import { Announcer } from './announcer.js';
import { Tooltip } from './tooltip.js';
import type { TooltipContent } from './tooltip.js';

const SVG = 'http://www.w3.org/2000/svg';

let made = 0;

/** Ids are global in a page: no two graphs may begin theirs alike. */
function newPrefix(): string {
  made += 1;
  // By chance as well, since a page may load two copies of the package.
  const chance = Math.random().toString(36).slice(2, 10);
  return `sfg-${made}-${chance}`;
}

/** What the frame needs of the graph around it. */
export interface FrameCallbacks extends Omit<
  StageCallbacks,
  'hover' | 'announce'
> {
  /** What the tooltip of a node or link says. */
  tooltip(this: void, content: HoverContent): TooltipContent;
  /** The user has used the 3D graph; may be called at every use. */
  onUsed3D(this: void): void;
  /** The 3D graph could not be made, or has failed in view. */
  onFailed3D(this: void, kind: 'notLoaded' | 'lost', error: unknown): void;
}

/** The 3D stage in its element. */
interface Shown3D {
  readonly host: HTMLDivElement;
  readonly keys: HTMLParagraphElement;
  readonly stage: Stage3D;
}

/** What acts on the graph as it is drawn. */
export type StageCommand =
  'zoomIn' | 'zoomOut' | 'fit' | 'centreView' | 'takeFocus';

/**
 * The elements of the graph in the page. It puts one element into the
 * application's, gives the stage its size, and takes everything away again.
 */
export class GraphFrame {
  private readonly prefix = newPrefix();
  private readonly root = document.createElement('div');
  private readonly container = document.createElement('div');
  private readonly svg = document.createElementNS(SVG, 'svg');
  private readonly keys = document.createElement('p');
  private readonly announcer = new Announcer();
  private readonly tooltip: Tooltip;
  private readonly callbacks: FrameCallbacks;
  private readonly observer: ResizeObserver;
  private controller: StageController | null = null;
  /** While the 3D graph is in view, in place of the 2D graph. */
  private shown3D: Shown3D | null = null;
  /** The last that the 2D stage has said, for the return from 3D. */
  private limits2D: ZoomLimits = { atMin: false, atMax: false };
  private size: Size | null = null;
  /** An expansion waits for an answer. */
  private asking = false;

  constructor(element: HTMLElement, callbacks: FrameCallbacks) {
    this.callbacks = callbacks;
    this.root.className = 'sfg-graph';
    this.container.className = 'sfg-stage';
    this.svg.setAttribute('class', 'sfg-svg');
    this.svg.setAttribute('role', 'application');
    this.keys.id = `${this.prefix}-keys`;
    this.keys.hidden = true;
    this.svg.setAttribute('aria-describedby', this.keys.id);
    this.root.append(this.container, this.keys, this.announcer.element);
    this.tooltip = new Tooltip(this.root, callbacks.tooltip);
    element.append(this.root);
    // A press the stages answer for themselves, as they do under a menu.
    this.container.addEventListener(
      'wheel',
      (event) => {
        if (!this.asking) return;
        event.preventDefault();
        event.stopPropagation();
        callbacks.onCloseMenu();
      },
      { capture: true, passive: false },
    );

    // Reports the size once on observing and again after every change.
    this.observer = new ResizeObserver((entries) => {
      const size = entries.at(-1)?.contentRect;
      if (size === undefined) return;
      this.size = { width: size.width, height: size.height };
      this.guard(() => this.controller?.resize(size.width, size.height));
      // Guards itself.
      this.shown3D?.stage.resize(size.width, size.height);
    });
    this.observer.observe(this.container);
  }

  /** Gives the stage what it draws, as soon as there is a size. */
  draw(input: StageInput, create3D: CreateStage3D | null): void {
    this.guard(() => {
      const { settings, actions, hasMenu, diff } = input;
      this.asking = input.state.asking !== null;
      setText(this.keys, settings.texts.keys(actions, hasMenu));
      this.svg.setAttribute('aria-label', settings.texts.graphName);
      if (diff !== null) this.tooltip.forget();
      this.controller ??= this.makeStage();
      if (create3D === null) this.leave3D(this.controller, input);
      this.controller.update(input);
      if (create3D === null) return;
      if (this.shown3D === null) this.enter3D(create3D, this.controller, input);
      else this.update3D(this.shown3D, input);
    });
  }

  /**
   * That of the labels in px, as the style sheet has it. No size is set on this
   * element, so it tells the same while another one is in force.
   */
  fontSize(): number {
    const size = parseFloat(getComputedStyle(this.container).fontSize);
    return size > 0 ? size : DEFAULT_SETTINGS.sliders.textSize.normal;
  }

  command(command: StageCommand): void {
    const { controller } = this;
    if (controller === null) return;
    const { shown3D } = this;
    if (command === 'takeFocus') {
      if (shown3D === null) controller.takeFocus();
      else shown3D.host.focus({ preventScroll: true });
    } else {
      (shown3D?.stage ?? controller).handle[command]();
    }
  }

  pin(node: NodeId): void {
    (this.shown3D?.stage ?? this.controller)?.pin(node);
  }

  destroy(): void {
    this.observer.disconnect();
    this.shown3D?.stage.destroy();
    this.shown3D = null;
    this.controller?.destroy();
    this.controller = null;
    this.root.remove();
  }

  /**
   * Not before there is something to draw: until then an assistive technology
   * would find a graph without a name, and Tab would stop at nothing.
   */
  private makeStage(): StageController {
    this.container.prepend(this.svg);
    const controller = new StageController(this.svg, this.prefix, {
      ...this.callbacks,
      hover: (info) => this.tooltip.show(info),
      announce: (text) => this.announcer.say(text),
      onZoomLimits: (limits) => {
        this.limits2D = limits;
        this.callbacks.onZoomLimits(limits);
      },
    });
    if (this.size !== null) {
      controller.resize(this.size.width, this.size.height);
    }
    return controller;
  }

  /**
   * Puts the 3D stage in the place of the 2D graph. An exception of the making
   * is told, never thrown, and leaves the 2D graph as it was.
   */
  private enter3D(
    create: CreateStage3D,
    controller: StageController,
    input: StageInput,
  ): void {
    const { callbacks } = this;
    // Read before the graph is hidden.
    const hadFocus = this.svg.contains(document.activeElement);
    const host = document.createElement('div');
    host.className = 'sfg-3d';
    const keys = document.createElement('p');
    keys.id = `${this.prefix}-keys-3d`;
    keys.hidden = true;
    host.setAttribute('aria-describedby', keys.id);
    this.container.append(host);
    this.keys.after(keys);
    let stage: Stage3D | null = null;
    try {
      controller.setAway(true);
      this.tooltip.show(null);
      stage = create(host, input, controller.places(), {
        dispatch: callbacks.dispatch,
        onNodeMenu: callbacks.onNodeMenu,
        onCloseMenu: callbacks.onCloseMenu,
        onZoomLimits: callbacks.onZoomLimits,
        hover: (info) => this.tooltip.show(info),
        announce: (text) => this.announcer.say(text),
        reserved: callbacks.reserved,
        onUsed: callbacks.onUsed3D,
        fail: (error) => callbacks.onFailed3D('lost', error),
      });
      const { size } = this;
      if (size !== null) stage.resize(size.width, size.height);
      stage.update(input);
    } catch (error) {
      stage?.destroy();
      host.remove();
      keys.remove();
      controller.setAway(false);
      callbacks.onZoomLimits(this.limits2D);
      callbacks.onFailed3D('notLoaded', error);
      return;
    }
    this.shown3D = { host, keys, stage };
    describe3D(keys, input);
    host.classList.add('is-shown');
    if (hadFocus) host.focus({ preventScroll: true });
    this.announcer.say(input.settings.texts.shown3D);
  }

  private update3D({ keys, stage }: Shown3D, input: StageInput): void {
    describe3D(keys, input);
    try {
      stage.update(input);
    } catch (error) {
      // It guards itself, but for the time before its first picture.
      this.callbacks.onFailed3D('lost', error);
    }
  }

  private leave3D(controller: StageController, input: StageInput): void {
    if (this.shown3D === null) return;
    const { host, keys, stage } = this.shown3D;
    const focused = document.activeElement === host;
    this.shown3D = null;
    stage.destroy();
    this.tooltip.show(null);
    controller.setAway(false);
    this.callbacks.onZoomLimits(this.limits2D);
    if (focused) controller.takeFocus();
    // Not before the focus has gone from it.
    host.remove();
    keys.remove();
    this.announcer.say(input.settings.texts.shown2D);
  }

  private guard(run: () => void): void {
    try {
      run();
    } catch (error) {
      this.callbacks.fail(error);
    }
  }
}

function describe3D(
  keys: Element,
  { settings, actions, hasMenu }: StageInput,
): void {
  setText(keys, settings.texts.keys3D(actions, hasMenu));
}

function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
