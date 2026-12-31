import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode, Ref } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createForceGraph } from '../core/index.js';
import { resolveTexts } from '../core/texts.js';
import type { NodeAction } from '../core/texts.js';
import type {
  ForceGraphHandle,
  GraphLink,
  GraphNode,
  GraphOptions,
  LinkTooltip,
  NodeTooltip,
} from '../core/types.js';
import { ControlCard } from './parts/ControlCard.js';
import type { Control } from './parts/ControlCard.js';
import { ExpansionQuestion } from './parts/ExpansionQuestion.js';
import { GestureHint } from './parts/GestureHint.js';
import { MessageCard } from './parts/MessageCard.js';
import { NodeMenu } from './parts/NodeMenu.js';
import { SearchCard } from './parts/SearchCard.js';
import { StatusRow } from './parts/StatusRow.js';
import { ViewNotice } from './parts/ViewNotice.js';
import type { NotLoadedAction } from './parts/ViewNotice.js';
import { useGraphState } from './use-graph-state.js';

export interface ForceGraphProps extends Omit<
  GraphOptions,
  'nodeTooltip' | 'linkTooltip' | 'onFail'
> {
  readonly className?: string | undefined;
  /** The controls of the card at the bottom right; all when omitted. */
  readonly controls?: readonly Control[] | false | undefined;
  /** False: no search card. `onChoose` is 'highlight' when omitted. */
  readonly search?:
    | { readonly onChoose?: 'highlight' | 'focus' | undefined }
    | false
    | undefined;
  /** False: no built-in node menu; the actions of `menu` stay. */
  readonly nodeMenu?: boolean | undefined;
  readonly statusRow?: boolean | undefined;
  /**
   * False: no built-in question when an expansion would pass the node limit;
   * the application answers `state().expansion`.
   */
  readonly limitQuestion?: boolean | undefined;
  /** False: no hint over the 3D graph; the tooltip of "3D view" keeps it. */
  readonly gestureHint?: boolean | undefined;
  /** Omitted: built in; null or false: none; else in its place. */
  readonly message?: ReactNode;
  /** Until the graph is drawn, while 'waiting' or 'ready'. */
  readonly placeholder?: ReactNode;
  /** A button in the notice that 3D could not be loaded; none when omitted. */
  readonly notLoadedAction?: NotLoadedAction | undefined;
  readonly nodeTooltip?: NodeTooltip<ReactNode> | undefined;
  readonly linkTooltip?: LinkTooltip<ReactNode> | undefined;
  /** Over the graph, under menus and tooltips. */
  readonly children?: ReactNode;
  /** Null until the graph is made. */
  readonly ref?: Ref<ForceGraphHandle> | undefined;
}

const ALL_CONTROLS: readonly Control[] = [
  'zoom',
  'fit',
  'pin',
  '3d',
  'settings',
  'layout',
];

const ALL_ACTIONS: readonly NodeAction[] = [
  'focus',
  'expand',
  'collapse',
  'hide',
  'remove',
];

/** The room the parts take above the graph and below it. */
const GAP = 12;
const CARD_ROOM = 66;
const SEARCH_ROOM = 88;

type At = { readonly x: number; readonly y: number };

/** The graph with its built-in parts. It fills the element around it. */
export function ForceGraph(props: ForceGraphProps): ReactElement {
  const {
    className,
    controls = ALL_CONTROLS,
    nodeMenu = true,
    search,
    statusRow = true,
    limitQuestion = true,
    gestureHint = true,
    message,
    placeholder,
    children,
    ref,
  } = props;

  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const toggle3D = useRef<HTMLButtonElement>(null);
  const made = useRef<ForceGraphHandle | null>(null);
  const [graph, setGraph] = useState<ReturnType<
    typeof createForceGraph
  > | null>(null);
  const state = useGraphState(graph);
  const [, setFailure] = useState<null>(null);
  // Renders the parts again when settings that they read have changed.
  const [, setRead] = useState('');
  const [tooltip, setTooltip] = useState<ReactNode>(null);

  const texts = resolveTexts(props.settings?.texts);
  const { menu: listed } = props;
  const actions =
    listed === false
      ? []
      : ALL_ACTIONS.filter((action) => listed?.includes(action) ?? true);
  const builtInMenu = nodeMenu && actions.length > 0;

  // The functions that the core is given are made once, and call those of the
  // render that was last.
  const latest = useRef({ props, builtInMenu });
  useLayoutEffect(() => {
    latest.current = { props, builtInMenu };
  });
  const [own] = useState(() => {
    let box: HTMLDivElement | null = null;
    // One lasting element, into which React renders the application's content.
    const show = (content: ReactNode): Element | null => {
      if (content === null || content === undefined) return null;
      if (content === false || content === '') return null;
      box ??= document.createElement('div');
      // At once: the core measures the tooltip right after.
      flushSync(() => setTooltip(content));
      return box;
    };
    return {
      box: () => box,
      onNodeMenu: (
        node: GraphNode,
        at: At,
        info: { readonly inSelection: boolean },
      ) => {
        latest.current.props.onNodeMenu?.(node, at, info);
        if (latest.current.builtInMenu) {
          made.current?.open({ kind: 'menu', node: node.id, at });
        }
      },
      nodeTooltip: (
        node: GraphNode,
        info: Parameters<NodeTooltip<unknown>>[1],
      ) => show(latest.current.props.nodeTooltip?.(node, info)),
      linkTooltip: (
        link: GraphLink,
        ends: Parameters<LinkTooltip<unknown>>[1],
      ) => show(latest.current.props.linkTooltip?.(link, ends)),
    };
  });

  const options = (): GraphOptions => ({
    nodes: props.nodes,
    links: props.links,
    settings: props.settings,
    status: props.status,
    menu: props.menu,
    load3D: props.load3D,
    isVisible: props.isVisible,
    isLinkVisible: props.isLinkVisible,
    whyHidden: props.whyHidden,
    onSelect: props.onSelect,
    onReveal: props.onReveal,
    onChange: props.onChange,
    onNodeMenu:
      props.onNodeMenu !== undefined || builtInMenu
        ? own.onNodeMenu
        : undefined,
    nodeTooltip: props.nodeTooltip === undefined ? undefined : own.nodeTooltip,
    linkTooltip: props.linkTooltip === undefined ? undefined : own.linkTooltip,
  });

  // The graph is made with the props of the first render.
  useLayoutEffect(() => {
    const element = host.current;
    if (element === null) return;
    const next = createForceGraph(element, {
      ...options(),
      // Thrown inside a state update, so that the error boundary gets it.
      onFail: (error) =>
        setFailure(() => {
          throw error;
        }),
    });
    made.current = next;
    setGraph(next);
    return () => {
      made.current = null;
      next.destroy();
      setGraph(null);
    };
    // Later props are handed over below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => graph as ForceGraphHandle, [graph]);

  // The popover and the results are no higher than the element allows.
  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) return;
    const observer = new ResizeObserver((entries) => {
      const height = entries.at(-1)?.contentRect.height;
      if (height) element.style.setProperty('--sfgi-height', `${height}px`);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Where the parts stand, and the room they take from the graph. Without
  // `load3D` the 3D button is none, so it alone makes no card.
  const card3D =
    controls !== false &&
    controls.some((each) => each !== '3d' || props.load3D !== undefined);
  const roomBelow = search !== false ? SEARCH_ROOM : card3D ? CARD_ROOM : 0;
  // Of the application or of the graph; null and false show nothing.
  const messageShown =
    (state !== null && state.message !== null) ||
    (message !== undefined && message !== null && message !== false);
  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) return;
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const value = props.settings?.insets?.[side];
      const px = typeof value === 'number' && value > 0 ? value : 0;
      element.style.setProperty(`--sfgi-inset-${side}`, `${px}px`);
    }
    graph?.reserve({
      top: card.current === null ? 0 : card.current.offsetHeight + GAP,
      bottom: roomBelow,
    });
  });

  // Without a list on purpose: `update` compares what it gets.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (graph === null) return;
    graph.update(options());
    const { sliders, labels } = graph.settings();
    // The same text again renders nothing, so this ends by itself.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRead(JSON.stringify([sliders, labels.maxLength]));
  });

  const maxLength = graph?.settings().labels.maxLength ?? 24;
  const status = state?.status ?? props.status ?? 'ready';
  const menu = state?.open?.kind === 'menu' ? state.open : null;
  const node = menu === null ? null : (graph?.node(menu.node) ?? null);
  const box = own.box();
  const { expansion = null, limit = null } = state ?? {};

  return (
    <div ref={root} className={className ? `sfg ${className}` : 'sfg'}>
      {statusRow && (
        <StatusRow
          graph={graph}
          state={state}
          texts={texts}
          maxLength={maxLength}
          cardRef={card}
        />
      )}
      {children !== undefined && <div className="sfg-content">{children}</div>}
      <div className="sfg-host" ref={host} />
      {state?.drawn !== true &&
        state?.mode !== '3d' &&
        status !== 'unavailable' &&
        placeholder !== undefined && (
          <div className="sfg-centre sfg-centre-own">{placeholder}</div>
        )}
      {gestureHint &&
        state?.mode === '3d' &&
        !state.used3D &&
        !messageShown && (
          <GestureHint
            texts={texts}
            insets={graph?.settings().insets}
            roomBelow={roomBelow}
          />
        )}
      <MessageCard
        graph={graph}
        state={state}
        texts={texts}
        message={message}
      />
      {search !== false && (
        <SearchCard
          graph={graph}
          state={state}
          onChoose={search?.onChoose ?? 'highlight'}
          texts={texts}
          maxLength={maxLength}
        />
      )}
      {card3D && (
        <>
          <ControlCard
            graph={graph}
            state={state}
            controls={controls}
            can3D={state?.can3D ?? props.load3D !== undefined}
            texts={texts}
            stageArea={host}
            toggleRef={toggle3D}
          />
          <ViewNotice
            notice={
              state === null
                ? null
                : state.mode === 'loading'
                  ? 'loading'
                  : state.mode === '2d'
                    ? state.notice3D
                    : null
            }
            texts={texts}
            notLoadedAction={props.notLoadedAction}
            onDismiss={() => {
              graph?.dismissNotice3D();
              toggle3D.current?.focus();
            }}
          />
        </>
      )}
      {builtInMenu && menu !== null && node !== null && graph !== null && (
        <NodeMenu
          key={`${menu.at.x} ${menu.at.y} ${menu.node}`}
          graph={graph}
          node={node}
          actions={actions}
          at={menu.at}
          texts={texts}
          maxLength={maxLength}
          stageArea={host}
        />
      )}
      {limitQuestion &&
        expansion !== null &&
        limit !== null &&
        graph !== null && (
          <ExpansionQuestion
            graph={graph}
            expansion={expansion}
            limit={limit.nodes}
            canFocus={actions.includes('focus')}
            texts={texts}
            maxLength={maxLength}
            stageArea={host}
          />
        )}
      {box !== null && createPortal(tooltip, box)}
    </div>
  );
}
