import type { HoverContent } from '../stage/marks.js';
import type { HoverInfo } from '../stage/stage-controller.js';

/** Lines of the package's own, or what the application gives; null for none. */
export type TooltipContent = readonly string[] | string | Element | null;

/** Room between the pointer and the tooltip. */
const OFFSET = 12;

/** The tooltip of the graph, in the page only while there is something to say. */
export class Tooltip {
  private readonly parent: HTMLElement;
  private readonly ask: (content: HoverContent) => TooltipContent;
  private readonly element = document.createElement('div');
  /** What the content was last asked for. */
  private asked: string | null = null;

  constructor(
    parent: HTMLElement,
    ask: (content: HoverContent) => TooltipContent,
  ) {
    this.parent = parent;
    this.ask = ask;
    this.element.className = 'sfg-tooltip';
    this.element.setAttribute('role', 'tooltip');
  }

  /** Asks for the content only when the pointer is at another thing. */
  show(info: HoverInfo | null): void {
    if (info === null) {
      this.asked = null;
      this.element.remove();
      return;
    }
    const key = keyOf(info.content);
    if (key !== this.asked) {
      this.asked = key;
      this.fill(this.ask(info.content));
    }
    if (this.element.isConnected) this.place(info.at);
  }

  /** New data: the next movement of the pointer asks anew. */
  forget(): void {
    this.asked = null;
  }

  private fill(content: TooltipContent): void {
    if (content === null || content === '') {
      this.element.remove();
      return;
    }
    // Text is set as text, never read as markup.
    this.element.replaceChildren(
      ...(typeof content === 'string' || content instanceof Element
        ? [content]
        : content.map((text) => {
            const line = document.createElement('div');
            line.textContent = text;
            return line;
          })),
    );
    if (!this.element.isConnected) this.parent.append(this.element);
  }

  /** Beside the pointer, on the other side where it would leave the graph. */
  private place({ x, y }: HoverInfo['at']): void {
    const beside = (at: number, size: number, room: number) =>
      at + OFFSET + size > room ? Math.max(0, at - OFFSET - size) : at + OFFSET;
    const { element, parent } = this;
    const width = parent.clientWidth || Infinity;
    const height = parent.clientHeight || Infinity;
    element.style.left = `${beside(x, element.offsetWidth, width)}px`;
    element.style.top = `${beside(y, element.offsetHeight, height)}px`;
  }
}

function keyOf(content: HoverContent): string {
  return content.kind === 'node'
    ? `node ${content.pinned} ${content.node}`
    : `link ${content.link.id}`;
}
