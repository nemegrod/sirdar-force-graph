import { buildGraph } from './data/build-graph.js';
import type { Intake } from './data/build-graph.js';
import {
  compareGraphs,
  keepEqual,
  sameContent,
} from './data/compare-graphs.js';
import { NO_FILTER, readFilter, sameFilter } from './data/filter.js';
import type { Filter, Graph, NodeId } from './data/graph.js';
import { ModeSwitch } from './mode.js';
import { searchNodes } from './data/search-nodes.js';
import { DEFAULT_SETTINGS, givenNormals, resolveSettings } from './settings.js';
import type { HoverContent } from './stage/marks.js';
import type { CreateStage3D } from './stage/stage-3d.js';
import type { StageInput } from './stage/stage-input.js';
import type { NodeAction } from './texts.js';
import type {
  GraphNode,
  GraphOptions,
  GraphSettings,
  GraphState,
  HiddenReason,
  Insets,
  NodeState,
  OpenPart,
  ResolvedSettings,
  SearchResult,
} from './types.js';
import { deriveView } from './view/derive-view.js';
import { initialViewState } from './view/initial-view-state.js';
import { planExpansion } from './view/limit.js';
import type {
  DerivedView,
  Point,
  StartingValues,
  ViewAction,
  ViewState,
  ZoomLimits,
} from './view/types.js';
import { viewReducer } from './view/view-reducer.js';

const ALL_ACTIONS: readonly NodeAction[] = [
  'focus',
  'expand',
  'collapse',
  'hide',
  'remove',
];

const NOTHING_RESERVED: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** How long a notice stays. */
const NOTICE_MS = 3000;

/** What the store acts on. */
export interface StoreHost {
  /** `create3D` makes the 3D stage while 3D is in view, else it is null. */
  draw(this: void, input: StageInput, create3D: CreateStage3D | null): void;
  /** Pins a node where it stands in the graph in view. */
  pin(this: void, node: NodeId): void;
  /** The size of the text in px, as the style sheet has it. */
  fontSize(this: void): number;
  /** Ends the graph with an exception. */
  fail(this: void, error: unknown): void;
}

/**
 * Owns what the application gave and what the user chose. A change is reduced
 * at once, told a turn later and drawn a turn after that, all before the page
 * is painted. What the application alters because it was told, its insets
 * included, is therefore there when the change is drawn.
 */
export class GraphStore {
  readonly mode: ModeSwitch;
  private readonly host: StoreHost;
  private options: GraphOptions;
  private resolved: ResolvedSettings;
  /** That of the style sheet, as it was last read. */
  private fontSize = DEFAULT_SETTINGS.sliders.textSize.normal;
  private intake: Intake;
  private graph: Graph;
  private filter: Filter = NO_FILTER;
  private view: ViewState;
  private derived: {
    readonly of: readonly unknown[];
    readonly view: DerivedView;
  } | null = null;

  /** Once there was data to draw, there always is. */
  private ready: boolean;
  private drawn = false;
  private zoom: ZoomLimits = { atMin: false, atMax: false };
  private part: OpenPart | null = null;
  private strips = NOTHING_RESERVED;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  private snapshot: {
    readonly of: readonly unknown[];
    readonly state: GraphState;
  } | null = null;
  private readonly listeners = new Set<() => void>();
  private told: GraphState | null = null;
  private toldSelected: readonly NodeId[] = [];

  private tellPending = false;
  private drawPending = false;
  /** Something changed that the stage has not been given. */
  private dirty = true;
  private drawnGraph: Graph | null = null;
  private drawnCamera = 0;
  private lastSearch: {
    graph: Graph;
    text: string;
    limit: number;
    found: ReturnType<typeof searchNodes>;
  } | null = null;
  private waiting: (() => void)[] = [];
  /** Asked to be pinned and not carried out yet; true: in 3D. */
  private readonly pinning = new Map<NodeId, boolean>();
  private ended = false;

  constructor(options: GraphOptions, host: StoreHost) {
    this.host = host;
    this.options = options;
    this.ready = (options.status ?? 'ready') === 'ready';
    this.resolved = resolveSettings(options.settings);
    this.intake = buildGraph(options.nodes, options.links);
    warnOfFaults(this.intake);
    this.graph = this.intake.graph;
    this.view = initialViewState(this.resolved);
    this.mode = new ModeSwitch({
      load3D: () => this.options.load3D,
      switched: () => {
        this.close('menu');
        this.close('layout');
      },
      changed: () => {
        this.dirty = true;
        this.schedule();
      },
      // The stages have no part in it.
      used: () => this.schedule(),
    });
  }

  /** Asks the application's filter for the first time. */
  begin(): void {
    this.readFontSize();
    this.askFilter();
    // So that the first state is cut already.
    if (this.view.limit !== null) this.dispatch({ type: 'dataChanged' });
    this.schedule();
  }

  /** Takes over the members given, as one change. */
  update(changes: Partial<GraphOptions>): void {
    if (this.ended) return;
    this.readFontSize();
    const before = this.options;
    const {
      nodes = before.nodes,
      links = before.links,
      ...others
    } = changes as {
      [K in keyof GraphOptions]?: GraphOptions[K] | undefined;
    };
    const after: GraphOptions = { ...before, ...others, nodes, links };
    this.options = after;
    this.dirty = true;
    if ((after.status ?? 'ready') === 'ready') this.ready = true;

    const unlimited = this.view.limit === null;
    if (after.settings !== before.settings) this.takeSettings(before.settings);
    const redelivered = nodes !== before.nodes || links !== before.links;
    // Another order of the nodes was passed over while there was no limit.
    if (redelivered || (unlimited && this.view.limit !== null)) this.takeData();
    if (
      redelivered ||
      after.isVisible !== before.isVisible ||
      after.isLinkVisible !== before.isLinkVisible ||
      after.whyHidden !== before.whyHidden
    ) {
      this.askFilter();
    }
    this.dispatch({ type: 'updated' });
    this.schedule();
  }

  /**
   * What 1x of the text size is can come from the style sheet, and nothing tells
   * when that changes. So it is read when something is done that depends on it.
   * True when it is another.
   */
  private readFontSize(): boolean {
    const size = this.host.fontSize();
    if (size === this.fontSize) return false;
    this.fontSize = size;
    this.resolved = resolveSettings(this.options.settings, size);
    this.dirty = true;
    this.schedule();
    return true;
  }

  dispatch(action: ViewAction): void {
    if (this.ended) return;
    if (
      (action.type === 'setTextSize' || action.type === 'resetLayout') &&
      this.readFontSize()
    ) {
      this.dispatch({ type: 'updated' });
    }
    const before = this.view;
    this.view = viewReducer(
      this.graph,
      this.filter,
      this.resolved,
      before,
      action,
    );
    this.dropPins(action, before);
    if (this.view === before) return;
    if (this.view.notice !== before.notice) this.timeNotice();
    // What is open would lie with the question.
    if (this.view.asking !== null && this.view.asking !== before.asking) {
      this.part = null;
    }
    this.dirty = true;
    this.schedule();
  }

  /** The same object until something in it, or in a node's state, is another. */
  state(): GraphState {
    const { view, filter, resolved, options } = this;
    const { textSize, linkDistance, repulsion } = resolved.sliders;
    const {
      reasonRemoved,
      reasonNotInFocus,
      reasonFiltered,
      reasonHidden,
      reasonLimit,
    } = resolved.texts;
    const of = [
      this.status(),
      this.drawn,
      this.graph,
      this.intake.given.nodes,
      filter,
      this.intake.ignored,
      view.highlight,
      view.focus,
      view.hidden,
      view.removed,
      view.limit,
      view.over,
      view.asking,
      view.pins,
      view.pins3D,
      this.mode.mode,
      this.mode.notice,
      this.mode.used3D,
      view.layout,
      view.linkDistance,
      view.repulsion,
      view.textSize,
      textSize.normal,
      linkDistance.normal,
      repulsion.normal,
      view.nodeLabels,
      view.linkLabels,
      view.notice,
      this.zoom,
      this.part,
      options.load3D === undefined,
      options.onReveal === undefined,
      reasonRemoved,
      reasonNotInFocus,
      reasonFiltered,
      reasonHidden,
      reasonLimit,
      // One by one, since a list that has altered and altered back is no news.
      ...view.selected,
    ];
    if (this.snapshot === null || !sameItems(this.snapshot.of, of)) {
      this.snapshot = { of, state: this.describe() };
    }
    return this.snapshot.state;
  }

  node(id: NodeId): NodeState | null {
    const node = this.intake.given.nodes.get(id);
    const model = this.graph.nodes.get(id);
    if (node === undefined || model === undefined) return null;
    const derived = this.derive();
    const kinds = derived.hiddenReasons(id);
    const shown = kinds.length === 0;
    const offers = shown ? derived.offers(id) : null;
    const removed = kinds.includes('removed');
    const filtered = kinds.includes('filtered');
    return {
      node,
      shown,
      reasons: kinds.flatMap((kind) => this.wordsFor(id, kind)),
      canShow:
        !shown &&
        !removed &&
        !(filtered && this.options.onReveal === undefined),
      pinned: this.pins().has(id),
      links: model.linkCount,
      unavailable: {
        focus: removed ? 'removed' : filtered ? 'filtered' : null,
        expand:
          offers === null
            ? 'notShown'
            : offers.expand === 'noNeighbour'
              ? 'noNeighbours'
              : offers.expand === 'allShown'
                ? 'allShown'
                : null,
        collapse:
          offers === null
            ? 'notShown'
            : offers.collapse
              ? null
              : 'nothingToCollapse',
      },
      color: model.color,
      pattern: model.pattern,
    };
  }

  /** Those of the mode in view. */
  private pins(): Pick<ReadonlySet<NodeId>, 'has' | 'size'> {
    return this.mode.mode === '3d' ? this.view.pins3D : this.view.pins;
  }

  /** Nothing can be drawn in 3D before there is data. */
  switchTo(mode: '2d' | '3d'): void {
    if (!this.ended && this.ready) this.mode.switchTo(mode);
  }

  /** The stage alone knows where the node stands. */
  pin(node: NodeId): void {
    this.pinning.set(node, this.mode.mode === '3d');
    this.command(() => {
      const in3D = this.pinning.get(node);
      this.pinning.delete(node);
      // Released meanwhile, or meant for the mode that was in view.
      if (in3D !== (this.mode.mode === '3d')) return;
      if (!this.derive().shownNodes.has(node) || this.pins().has(node)) return;
      this.host.pin(node);
    });
  }

  /** What releases a pin releases one that still waits as well. */
  private dropPins(action: ViewAction, before: ViewState): void {
    const { type } = action;
    const { layout, layoutReset } = this.view;
    const all2D =
      type === 'unpinAll' ||
      layout !== before.layout ||
      layoutReset !== before.layoutReset;
    const one =
      action.type === 'unpinNode' || action.type === 'unpinNode3D'
        ? action.node
        : null;
    for (const [node, in3D] of this.pinning) {
      const all = in3D ? type === 'unpinAll3D' : all2D;
      if (all || (node === one && in3D === (type === 'unpinNode3D'))) {
        this.pinning.delete(node);
      }
    }
  }

  unpin(node: NodeId): void {
    const in3D = this.mode.mode === '3d';
    this.dispatch({ type: in3D ? 'unpinNode3D' : 'unpinNode', node });
  }

  unpinAll(): void {
    const in3D = this.mode.mode === '3d';
    this.dispatch({ type: in3D ? 'unpinAll3D' : 'unpinAll' });
  }

  settings(): ResolvedSettings {
    return this.resolved;
  }

  search(text: string, limit = 50): SearchResult {
    const wanted = typeof text === 'string' ? text : '';
    const most = Math.max(0, limit);
    // Every node is looked at, so the last answer is kept for as long as the
    // text and the data are the same.
    const last = this.lastSearch;
    const found =
      last?.graph === this.graph && last.text === wanted && last.limit === most
        ? last.found
        : searchNodes(this.graph, wanted, most);
    this.lastSearch = { graph: this.graph, text: wanted, limit: most, found };
    return {
      matches: found.matches.flatMap(
        (id) => this.intake.given.nodes.get(id) ?? [],
      ),
      total: found.total,
    };
  }

  /**
   * "Show it". What the application's filter keeps away waits for a filter that
   * lets it in, which the application is asked for in the same call.
   */
  show(id: NodeId, focus: boolean): void {
    if (this.ended) return;
    const node = this.intake.given.nodes.get(id);
    const state = this.node(id);
    if (node === undefined || state === null) return;
    const kinds = state.reasons.map(({ kind }) => kind);
    const filtered = kinds.includes('filtered');
    const { onReveal } = this.options;
    if (kinds.includes('removed')) return;
    if (filtered && onReveal === undefined) return;
    this.dispatch({ type: 'revealNode', node: id, focus });
    if (filtered && onReveal !== undefined) this.call(() => onReveal(node));
  }

  subscribe(listener: () => void): () => void {
    if (this.ended) return () => {};
    // Of its own, so that a listener given twice is told twice.
    const own = () => listener();
    this.listeners.add(own);
    return () => void this.listeners.delete(own);
  }

  /** Carried out on the graph as drawn, after a change that is on its way. */
  command(run: () => void): void {
    if (this.ended) return;
    if (this.dirty || this.waiting.length > 0) {
      this.waiting.push(run);
      this.schedule();
    } else {
      run();
    }
  }

  open(part: OpenPart): void {
    if (this.ended) return;
    if (this.readFontSize()) this.dispatch({ type: 'updated' });
    if (part.kind === 'menu' && !this.graph.nodes.has(part.node)) return;
    if (samePart(this.part, part)) return;
    this.cancelExpansion();
    this.setPart(part);
  }

  close(kind?: OpenPart['kind']): void {
    if (this.ended) return;
    // A question is closed as what is open is, but has no kind.
    if (kind === undefined) this.cancelExpansion();
    if (this.part === null) return;
    if (kind !== undefined && this.part.kind !== kind) return;
    this.setPart(null);
  }

  private cancelExpansion(): void {
    this.dispatch({ type: 'answerExpansion', answer: 'cancel' });
  }

  reserve(strips: Partial<Insets>): void {
    const px = (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) && value > 0
        ? value
        : 0;
    this.strips = {
      top: px(strips.top),
      right: px(strips.right),
      bottom: px(strips.bottom),
      left: px(strips.left),
    };
  }

  reserved(): Insets {
    return this.strips;
  }

  // What the stage tells.

  setDrawn(): void {
    this.drawn = true;
    this.schedule();
  }

  setZoom(limits: ZoomLimits): void {
    const { atMin, atMax } = this.zoom;
    if (atMin === limits.atMin && atMax === limits.atMax) return;
    this.zoom = limits;
    this.schedule();
  }

  askMenu(id: NodeId, at: Point): void {
    const { onNodeMenu } = this.options;
    const node = this.intake.given.nodes.get(id);
    if (onNodeMenu === undefined || node === undefined) return;
    const { selected } = this.view;
    const inSelection = selected.length > 1 && selected.includes(id);
    this.call(() => onNodeMenu(node, at, { inSelection }));
  }

  /** The lines of a tooltip, or what the application says in their place. */
  tooltip(content: HoverContent): readonly string[] | string | Element | null {
    const { nodes, links } = this.intake.given;
    const { texts } = this.resolved;
    if (content.kind === 'node') {
      const { pinned } = content;
      const node = nodes.get(content.node);
      const model = this.graph.nodes.get(content.node);
      if (node === undefined || model === undefined) return null;
      const { nodeTooltip } = this.options;
      const { label, linkCount } = model;
      if (nodeTooltip !== undefined) {
        return (
          this.call(() => nodeTooltip(node, { links: linkCount, pinned })) ??
          null
        );
      }
      return (
        this.call(() => [
          label,
          texts.linkCount(linkCount),
          ...(pinned ? [texts.pinned] : []),
        ]) ?? null
      );
    }
    const { id, name, source, target } = content.link;
    const link = links.get(id);
    const from = nodes.get(source);
    const to = nodes.get(target);
    if (link === undefined || from === undefined || to === undefined) {
      return null;
    }
    const { linkTooltip } = this.options;
    if (linkTooltip !== undefined) {
      return (
        this.call(() => linkTooltip(link, { source: from, target: to })) ?? null
      );
    }
    const labelOf = (end: NodeId) => this.graph.nodes.get(end)?.label ?? end;
    return (
      this.call(() => [
        name ?? texts.linkEnds(labelOf(source), labelOf(target)),
      ]) ?? null
    );
  }

  /** Nothing is told, drawn or changed any more; what is read stays. */
  end(): void {
    this.ended = true;
    this.mode.end();
    this.waiting = [];
    this.listeners.clear();
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.noticeTimer = null;
  }

  /** Calls a function of the application, whose exception ends the graph. */
  private call<T>(run: () => T): T | undefined {
    if (this.ended) return undefined;
    try {
      return run();
    } catch (error) {
      this.host.fail(error);
      return undefined;
    }
  }

  private schedule(): void {
    if (this.tellPending || this.ended) return;
    this.tellPending = true;
    nextTurn(() => this.tell());
  }

  private tell(): void {
    this.tellPending = false;
    if (this.ended) return;
    // Before anything is told, so that a change made meanwhile is drawn with
    // this one and told after it.
    if (!this.drawPending) {
      this.drawPending = true;
      nextTurn(() => this.draw());
    }
    const state = this.state();
    if (state === this.told) return;
    this.told = state;
    const { onSelect, onChange } = this.options;
    const { selected } = this.view;
    if (!sameItems(selected, this.toldSelected)) {
      this.toldSelected = selected;
      if (onSelect !== undefined) {
        this.call(() => onSelect(state.selection, state.selected));
      }
    }
    if (onChange !== undefined) this.call(() => onChange(state));
    for (const listener of [...this.listeners]) {
      if (this.listeners.has(listener)) this.call(listener);
    }
  }

  private draw(): void {
    this.drawPending = false;
    if (this.ended) return;
    if (this.dirty && this.ready) {
      this.dirty = false;
      const { graph, view, resolved, part } = this;
      const diff =
        this.drawnGraph === null || this.drawnGraph === graph
          ? null
          : compareGraphs(this.drawnGraph, graph);
      this.drawnGraph = graph;
      this.drawnCamera = view.camera.seq;
      const input: StageInput = {
        graph,
        diff,
        state: view,
        view: this.derive(),
        settings: resolved,
        textSize: view.textSize ?? givenNormals(this.options.settings).textSize,
        actions: this.actions(),
        hasMenu: this.options.onNodeMenu !== undefined,
        menuOpen:
          part?.kind === 'menu' ||
          part?.kind === 'layout' ||
          view.asking !== null,
      };
      this.host.draw(input, this.mode.create);
    }
    const { waiting } = this;
    this.waiting = [];
    for (const run of waiting) if (!this.ended) run();
  }

  private actions(): readonly NodeAction[] {
    const { menu } = this.options;
    if (menu === false) return [];
    return ALL_ACTIONS.filter((action) => menu?.includes(action) ?? true);
  }

  private status(): GraphState['status'] {
    return this.ready ? 'ready' : (this.options.status ?? 'ready');
  }

  private derive(): DerivedView {
    const { graph, filter } = this;
    const { focus, hidden, removed, over } = this.view;
    const of = [graph, filter, focus, hidden, removed, over];
    if (this.derived === null || !sameItems(this.derived.of, of)) {
      const view = deriveView(graph, {
        focus,
        hidden,
        removed,
        over,
        filter,
      });
      this.derived = { of, view };
    }
    return this.derived.view;
  }

  private describe(): GraphState {
    const { view, graph, intake } = this;
    const { textSize, linkDistance, repulsion } = this.resolved.sliders;
    const { ignored } = intake;
    Object.freeze(ignored.nodes);
    Object.freeze(ignored.links);
    const derived = this.derive();
    const given = (id: NodeId | null): GraphNode | null =>
      id === null ? null : (intake.given.nodes.get(id) ?? null);
    const root = given(view.focus?.root ?? null);
    return Object.freeze<GraphState>({
      status: this.status(),
      drawn: this.drawn,
      selection: given(view.selection),
      selected: Object.freeze(view.selected.flatMap((id) => given(id) ?? [])),
      highlight: given(view.highlight),
      focus:
        root === null
          ? null
          : Object.freeze({
              node: root,
              away: derived.rootAway,
              hasNeighbours: !derived.rootIsolated,
              filteredMembers: derived.filteredMembers,
            }),
      nodes: Object.freeze({
        shown: derived.shownNodes.size,
        all: graph.nodes.size,
      }),
      links: Object.freeze({
        shown: derived.shownLinks.length,
        all: graph.links.length,
      }),
      hidden: derived.hiddenCount,
      removed: derived.removedCount,
      limit:
        view.limit === null
          ? null
          : Object.freeze({ nodes: view.limit, over: view.over.size }),
      expansion: this.expansion(),
      message: derived.message,
      anyPinned: this.pins().size > 0,
      layout: view.layout,
      linkDistance: view.linkDistance,
      repulsion: view.repulsion,
      textSize: view.textSize ?? textSize.normal,
      normal: Object.freeze({
        textSize: textSize.normal,
        linkDistance: linkDistance.normal,
        repulsion: repulsion.normal,
      }),
      nodeLabels: view.nodeLabels,
      linkLabels: view.linkLabels,
      zoom: Object.freeze({ ...this.zoom }),
      mode: this.mode.mode,
      notice3D: this.mode.notice,
      can3D: this.options.load3D !== undefined,
      used3D: this.mode.used3D,
      notice: Object.freeze(view.notice),
      open: this.part,
      ignored: Object.freeze(ignored),
    });
  }

  /** The question that waits, in numbers. */
  private expansion(): GraphState['expansion'] {
    const { asking } = this.view;
    const node =
      asking === null ? undefined : this.intake.given.nodes.get(asking);
    const plan =
      asking === null
        ? null
        : planExpansion(this.graph, this.view, this.filter, asking);
    if (node === undefined || plan === null) return null;
    const { comes, fits, hides } = plan;
    return Object.freeze({
      node,
      adds: comes.length,
      fits,
      hides: hides.length,
    });
  }

  private wordsFor(
    id: NodeId,
    kind: HiddenReason['kind'],
  ): readonly HiddenReason[] {
    const { texts } = this.resolved;
    const own = kind === 'filtered' ? this.filter.nodes.get(id) : undefined;
    if (own !== undefined && own.length > 0) {
      return own.map((text) => ({ kind, text }));
    }
    const text = {
      removed: texts.reasonRemoved,
      notInFocus: texts.reasonNotInFocus,
      filtered: texts.reasonFiltered,
      hidden: texts.reasonHidden,
      limit: texts.reasonLimit,
    }[kind];
    return [{ kind, text }];
  }

  /** What the application starts with anew replaces the choice of the user. */
  private takeSettings(given: GraphSettings | undefined): void {
    const before = {
      ...startingValues(this.resolved),
      ...givenNormals(given),
    };
    const { settings } = this.options;
    this.resolved = resolveSettings(settings, this.fontSize);
    const now = startingValues(this.resolved);
    // Not by the values in force, which may only have moved with a range.
    const after = { ...now, ...givenNormals(settings) };
    const changed = Object.fromEntries(
      Object.entries(now).filter(
        ([key]) =>
          before[key as keyof typeof now] !== after[key as keyof typeof now],
      ),
    ) as StartingValues;
    if (Object.keys(changed).length > 0) {
      this.dispatch({ type: 'settingsChanged', changed });
    }
  }

  private takeData(): void {
    const intake = buildGraph(
      this.options.nodes,
      this.options.links,
      this.graph,
    );
    const { given, ignored, unusable } = this.intake;
    // The same faults again are no reason for another warning.
    if (
      !sameIgnored(ignored, intake.ignored) ||
      !sameItems(unusable, intake.unusable)
    ) {
      warnOfFaults(intake);
    }
    // Equal objects stay, so that equal data is no news. One that differs only
    // in members of the application's own is told, and nothing is drawn.
    this.intake = {
      ...intake,
      given: {
        nodes: keepEqual(given.nodes, intake.given.nodes),
        links: keepEqual(given.links, intake.given.links),
      },
      ignored: sameContent(ignored, intake.ignored) ? ignored : intake.ignored,
    };
    if (
      compareGraphs(this.graph, intake.graph) === null &&
      // The order decides whom a limit leaves out.
      (this.view.limit === null ||
        sameItems([...this.graph.nodes.keys()], [...intake.graph.nodes.keys()]))
    ) {
      return;
    }
    this.graph = intake.graph;
    if (this.part?.kind === 'menu' && !this.graph.nodes.has(this.part.node)) {
      this.part = null;
    }
    this.dispatch({ type: 'dataChanged' });
  }

  private askFilter(): void {
    const filter = this.call(() => readFilter(this.intake.given, this.options));
    if (filter === undefined || sameFilter(this.filter, filter)) return;
    this.filter = filter;
    this.dispatch({ type: 'filterChanged', committedSeq: this.drawnCamera });
  }

  private setPart(part: OpenPart | null): void {
    this.part =
      part?.kind === 'menu'
        ? Object.freeze({ ...part, at: Object.freeze({ ...part.at }) })
        : part && Object.freeze({ ...part });
    this.dirty = true;
    this.schedule();
  }

  /** The number starts again after a notice has gone, so its timer goes too. */
  private timeNotice(): void {
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.noticeTimer = null;
    const { notice } = this.view;
    if (notice === null) return;
    this.noticeTimer = setTimeout(() => {
      this.noticeTimer = null;
      this.dispatch({ type: 'dismissNotice', seq: notice.seq });
    }, NOTICE_MS);
  }
}

/**
 * Runs when the page has had its turn: what it does because of the present
 * microtasks, rendering included, happens in the one between.
 */
function nextTurn(run: () => void): void {
  queueMicrotask(() => queueMicrotask(run));
}

function startingValues({
  layout,
  labels,
  sliders,
}: ResolvedSettings): Required<StartingValues> {
  return {
    layout: layout.kind,
    linkDistance: sliders.linkDistance.normal,
    repulsion: sliders.repulsion.normal,
    // The choice of the user goes; what is given is in force without it.
    textSize: null,
    nodeLabels: labels.nodes,
    linkLabels: labels.links,
    limit: sliders.limit.normal,
  };
}

function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, i) => Object.is(item, b[i]));
}

function samePart(a: OpenPart | null, b: OpenPart): boolean {
  if (a?.kind === 'menu' && b.kind === 'menu') {
    return a.node === b.node && a.at.x === b.at.x && a.at.y === b.at.y;
  }
  return a?.kind === b.kind;
}

function sameIgnored(
  a: GraphState['ignored'],
  b: GraphState['ignored'],
): boolean {
  const names = ({ nodes, links }: GraphState['ignored']) => [
    nodes.length,
    ...nodes.map((node) => node?.id),
    ...links.flatMap((link) => [
      link?.id,
      link?.source,
      link?.target,
      link?.label,
    ]),
  ];
  return sameItems(names(a), names(b));
}

/** One warning for each delivery, with counts only: the data may be private. */
function warnOfFaults({ ignored, unusable }: Intake): void {
  const count = (many: number, name: string) =>
    many === 0 ? [] : [`${many} ${name}${many === 1 ? '' : 's'}`];
  const { nodes, links } = ignored;
  const left = [...count(nodes.length, 'node'), ...count(links.length, 'link')];
  const verb = nodes.length + links.length === 1 ? 'was' : 'were';
  const parts = [
    ...(left.length === 0
      ? []
      : [`${left.join(' and ')} ${verb} ignored; see state().ignored`]),
    ...count(unusable.length, 'node').map(
      (some) =>
        `${some} ${unusable.length === 1 ? 'has' : 'have'} a shape, shape3D or image that cannot be used`,
    ),
  ];
  if (parts.length === 0) return;
  console.warn(`sirdar-force-graph: ${parts.join('. ')}`);
}
