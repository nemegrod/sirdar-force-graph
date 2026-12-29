import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Ref, RefObject } from 'react';
import type { GraphTexts } from '../../core/texts.js';
import type { ForceGraphHandle, GraphState } from '../../core/types.js';
import { Card } from '../ui/Card.js';
import { IconButton } from '../ui/IconButton.js';
import { LayoutMenu, layoutName } from './LayoutMenu.js';
import { SettingsPopover } from './SettingsPopover.js';

/** A button, or pair of buttons, of the control card. */
export type Control = 'zoom' | 'fit' | 'pin' | '3d' | 'settings' | 'layout';

interface ControlCardProps {
  /** Null until the graph is made. */
  graph: ForceGraphHandle | null;
  state: GraphState | null;
  controls: readonly Control[];
  /** Whether there is a 3D graph to switch to. */
  can3D: boolean;
  texts: GraphTexts;
  /** The element of the graph, which handles its own presses. */
  stageArea: RefObject<Element | null>;
  /** Receives the button of the 3D view. */
  toggleRef?: Ref<HTMLButtonElement>;
}

/**
 * The card at the bottom right: one row of icon buttons that move the view,
 * release the pins and open the settings and the layout menu.
 */
export function ControlCard({
  graph,
  state,
  controls,
  can3D,
  texts,
  stageArea,
  toggleRef,
}: ControlCardProps) {
  // Unavailable until there is data; why is said only once it is there.
  const ready = state !== null && state.status === 'ready' ? state : null;
  const loading = ready === null;
  const because = (reason: string) => (loading ? undefined : reason);
  const noneShown = loading || ready.nodes.shown === 0;
  const mode = ready?.mode ?? '2d';
  const in3D = mode === '3d';
  const has = (control: Control) => controls.includes(control);

  const settingsButton = useRef<HTMLButtonElement>(null);
  const layoutButton = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  // Where the button is when the menu opens.
  const [box, setBox] = useState<DOMRect | null>(null);
  const settingsOpen = ready?.open?.kind === 'settings';
  const menuOpen = ready?.open?.kind === 'layout';
  // Measured here, so that `open` shows the menu as the button does.
  useLayoutEffect(() => {
    setBox(
      menuOpen ? (layoutButton.current?.getBoundingClientRect() ?? null) : null,
    );
  }, [menuOpen]);

  return (
    <section
      // Over the other cards while the popover is out.
      className={
        settingsOpen ? 'sfg-view-card sfg-view-card-open' : 'sfg-view-card'
      }
      aria-label={texts.controlsName}
    >
      <Card className="sfg-floating">
        <div
          className="sfg-view-controls"
          role="group"
          aria-label={texts.viewControls}
        >
          {has('zoom') && (
            <>
              <IconButton
                icon="zoom-in"
                name={texts.zoomIn}
                unavailable={loading || ready.zoom.atMax}
                reason={because(texts.atMaxZoom)}
                onClick={() => graph?.zoomIn()}
              />
              <IconButton
                icon="zoom-out"
                name={texts.zoomOut}
                unavailable={loading || ready.zoom.atMin}
                reason={because(texts.atMinZoom)}
                onClick={() => graph?.zoomOut()}
              />
            </>
          )}
          {has('fit') && (
            <>
              <IconButton
                icon="fullscreen"
                name={texts.fit}
                unavailable={noneShown}
                reason={because(texts.noneShown)}
                onClick={() => graph?.fit()}
              />
              <IconButton
                icon="bullseye"
                name={texts.centreView}
                unavailable={noneShown}
                reason={because(texts.noneShown)}
                onClick={() => graph?.centreView()}
              />
            </>
          )}
          {has('pin') && (
            <IconButton
              icon="pin-angle"
              name={texts.unpinAll}
              unavailable={loading || !ready.anyPinned}
              reason={because(texts.nonePinned)}
              onClick={() => graph?.unpinAll()}
            />
          )}
          {has('3d') && can3D && (
            <IconButton
              ref={toggleRef ?? null}
              icon="badge-3d"
              name={texts.view3D}
              unavailable={loading}
              pressed={in3D}
              tips={in3D ? texts.gestures : undefined}
              note={mode === 'loading' ? texts.loading3DNote : undefined}
              onClick={() => graph?.switchTo(mode === '2d' ? '3d' : '2d')}
            />
          )}
          {has('settings') && (
            <IconButton
              ref={settingsButton}
              icon="sliders"
              name={texts.settings}
              unavailable={loading}
              popup="dialog"
              open={settingsOpen}
              controls={settingsOpen ? popoverId : undefined}
              onClick={() =>
                settingsOpen
                  ? graph?.close('settings')
                  : graph?.open({ kind: 'settings' })
              }
            />
          )}
          {/* Right after its button, so that Tab goes into it. */}
          {has('settings') && settingsOpen && graph !== null && (
            <SettingsPopover
              id={popoverId}
              graph={graph}
              state={ready!}
              texts={texts}
              button={settingsButton}
            />
          )}
          {has('layout') && (
            <IconButton
              ref={layoutButton}
              icon="three-dots"
              name={texts.layoutButton(
                layoutName(state?.layout ?? 'force', texts),
              )}
              unavailable={loading || in3D}
              reason={because(texts.only2D)}
              popup="menu"
              open={menuOpen}
              onClick={() =>
                menuOpen
                  ? graph?.close('layout')
                  : graph?.open({ kind: 'layout' })
              }
            />
          )}
        </div>
      </Card>
      {menuOpen && graph !== null && box !== null && (
        <LayoutMenu
          graph={graph}
          layout={ready!.layout}
          texts={texts}
          box={box}
          notOutside={[stageArea, layoutButton]}
        />
      )}
    </section>
  );
}
