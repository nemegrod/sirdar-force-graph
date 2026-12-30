import type { Graph, ModelNode, NodeId } from '../data/graph.js';

interface Load {
  /** Held, so that the browser has the picture for the elements that show it. */
  readonly image: HTMLImageElement;
  ready: boolean;
}

/** The images of one graph: each address is loaded once, and tried once. */
export class Images {
  private readonly arrived: () => void;
  private readonly loads = new Map<string, Load>();
  private readonly failed = new Set<string>();
  /** The addresses that have come since the nodes were last asked for. */
  private readonly fresh = new Set<string>();
  private frame: number | null = null;

  /** Told at most once a frame that one or more images have come. */
  constructor(arrived: () => void) {
    this.arrived = arrived;
  }

  /** Whether the image can be drawn. The first question for it loads it. */
  ready(src: string): boolean {
    const known = this.loads.get(src);
    if (known !== undefined) return known.ready;
    if (this.failed.has(src)) return false;
    const load: Load = { image: new Image(), ready: false };
    this.loads.set(src, load);
    load.image.onload = () => {
      load.ready = true;
      this.fresh.add(src);
      this.frame ??= requestAnimationFrame(() => {
        this.frame = null;
        this.arrived();
      });
    };
    load.image.onerror = () => {
      this.forget(src, load);
      this.failed.add(src);
    };
    load.image.src = src;
    return false;
  }

  /** Those of the nodes whose image has come since the last call. */
  taken(nodes: Iterable<ModelNode>): ReadonlySet<NodeId> {
    const ids = new Set<NodeId>();
    for (const { id, image } of nodes) {
      if (image !== null && this.fresh.has(image.src)) ids.add(id);
    }
    this.fresh.clear();
    return ids;
  }

  /**
   * Forgets what no node of the graph has. An address that has failed stays
   * known, but for `data:`, which can be long and asks no server again.
   */
  keep(graph: Graph): void {
    if (this.loads.size + this.failed.size === 0) return;
    const wanted = new Set<string>();
    for (const { image } of graph.nodes.values()) {
      if (image !== null) wanted.add(image.src);
    }
    for (const [src, load] of this.loads) {
      if (!wanted.has(src)) this.forget(src, load);
    }
    for (const src of this.failed) {
      if (src.startsWith('data:') && !wanted.has(src)) this.failed.delete(src);
    }
  }

  /** What comes later does nothing. */
  destroy(): void {
    for (const [src, load] of this.loads) this.forget(src, load);
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private forget(src: string, { image }: Load): void {
    image.onload = null;
    image.onerror = null;
    this.loads.delete(src);
    this.fresh.delete(src);
  }
}
