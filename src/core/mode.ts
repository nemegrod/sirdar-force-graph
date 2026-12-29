import type { CreateStage3D } from './stage/stage-3d.js';
import type { Graph3DModule, GraphState, Load3D } from './types.js';

type GraphMode =
  | { readonly mode: '2d'; readonly notice: GraphState['notice3D'] }
  /** The 2D graph is in view. */
  | { readonly mode: 'loading' }
  | { readonly mode: '3d'; readonly create: CreateStage3D };

const PLAIN_2D: GraphMode = { mode: '2d', notice: null };

/** What the switch needs of the graph around it. */
export interface ModeHost {
  load3D(this: void): Load3D | undefined;
  /** One graph takes the place of the other. */
  switched(this: void): void;
  /** The mode or its notice is another. */
  changed(this: void): void;
  /** The 3D graph is used for the first time. */
  used(this: void): void;
}

/**
 * The mode of the graph with its notice, and the loading of the 3D code. The
 * stages follow it when the change is drawn.
 */
export class ModeSwitch {
  private readonly host: ModeHost;
  private value: GraphMode = PLAIN_2D;
  /** Beside the mode: it lasts over every switch. */
  private used = false;
  /** The code that is loaded or on its way. */
  private loaded: Promise<CreateStage3D> | null = null;
  /** An answer to another load than the latest changes nothing. */
  private loadNumber = 0;
  /** True while a button of the pointer is held. */
  private held = false;
  /** The switch that waits for that button to be released. */
  private waiting: (() => void) | null = null;
  private readonly listeners: Record<string, (event: Event) => void>;

  constructor(host: ModeHost) {
    this.host = host;
    const release = () => {
      this.held = false;
      // After the click that the release causes.
      if (this.waiting !== null) setTimeout(() => this.waiting?.());
    };
    this.listeners = {
      pointerdown: () => (this.held = true),
      pointerup: release,
      pointercancel: release,
      // The capture phase also sees the blur of every element.
      blur: ({ target }: Event) => {
        if (target === window) release();
      },
    };
    for (const [type, listener] of Object.entries(this.listeners)) {
      window.addEventListener(type, listener, true);
    }
  }

  get mode(): GraphState['mode'] {
    return this.value.mode;
  }

  get notice(): GraphState['notice3D'] {
    return this.value.mode === '2d' ? this.value.notice : null;
  }

  /** The user has used the 3D graph. */
  get used3D(): boolean {
    return this.used;
  }

  /** Makes the 3D stage; null while the 2D graph is in view. */
  get create(): CreateStage3D | null {
    return this.value.mode === '3d' ? this.value.create : null;
  }

  switchTo(mode: '2d' | '3d'): void {
    const now = this.value.mode;
    if (mode === '2d') {
      if (now === '2d') return;
      this.loadNumber += 1;
      this.waiting = null;
      // While the code is loading this gives up.
      if (now === '3d') this.host.switched();
      this.set(PLAIN_2D);
      return;
    }
    const load3D = this.host.load3D();
    if (now !== '2d' || load3D === undefined) return;
    this.loadNumber += 1;
    if (!hasWebGL2()) {
      this.set({ mode: '2d', notice: 'noWebGL' });
      return;
    }
    this.set({ mode: 'loading' });
    const number = this.loadNumber;
    this.load(load3D).then(
      (create) => {
        const enter = () => {
          if (number !== this.loadNumber || this.held) return;
          this.waiting = null;
          this.host.switched();
          this.set({ mode: '3d', create });
        };
        if (number !== this.loadNumber) return;
        if (this.held) this.waiting = enter;
        else enter();
      },
      (error: unknown) => {
        if (number !== this.loadNumber) return;
        console.error(error);
        this.set({ mode: '2d', notice: 'notLoaded' });
      },
    );
  }

  /** The 3D stage could not be made, or has failed in view. */
  failed(kind: 'notLoaded' | 'lost', error: unknown): void {
    // Once for one stay in 3D.
    if (this.value.mode !== '3d') return;
    console.error(error);
    this.host.switched();
    this.set({ mode: '2d', notice: kind });
  }

  dismiss(): void {
    if (this.notice !== null) this.set(PLAIN_2D);
  }

  markUsed(): void {
    if (this.used) return;
    this.used = true;
    this.host.used();
  }

  end(): void {
    for (const [type, listener] of Object.entries(this.listeners)) {
      window.removeEventListener(type, listener, true);
    }
    this.loadNumber += 1;
    this.waiting = null;
  }

  private set(value: GraphMode): void {
    this.value = value;
    this.host.changed();
  }

  /** Kept, so that the code is asked for once. */
  private load(load3D: Load3D): Promise<CreateStage3D> {
    this.loaded ??= new Promise<Graph3DModule>((resolve) => resolve(load3D()))
      .then((module) => {
        if (typeof module?.createStage3D !== 'function') {
          throw new Error('load3D gave no 3D graph');
        }
        // Its type is not a part of the package's interface.
        return module.createStage3D as CreateStage3D;
      })
      .catch((error: unknown) => {
        // Dropped, so that a later press tries again.
        this.loaded = null;
        throw error;
      });
    return this.loaded;
  }
}

/** Asked each time, because graphics can be switched off meanwhile. */
function hasWebGL2(): boolean {
  // A canvas that is never put into the page.
  const context = document.createElement('canvas').getContext('webgl2');
  if (!context) return false;
  context.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}
