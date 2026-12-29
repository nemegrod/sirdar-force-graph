import type { GraphTexts } from '../../core/texts.js';
import { Card } from '../ui/Card.js';
import { Button } from '../ui/Button.js';
import { IconButton } from '../ui/IconButton.js';

export type ViewNoticeKind = 'loading' | 'noWebGL' | 'notLoaded' | 'lost';

/** The application's own button in the notice that 3D could not be loaded. */
export interface NotLoadedAction {
  readonly label: string;
  readonly onPress: () => void;
}

interface ViewNoticeProps {
  notice: ViewNoticeKind | null;
  texts: GraphTexts;
  notLoadedAction?: NotLoadedAction | undefined;
  onDismiss: () => void;
}

/**
 * What the graph says about the switch to 3D, in a card above the view controls.
 * No error text is shown.
 */
export function ViewNotice({
  notice,
  texts,
  notLoadedAction,
  onDismiss,
}: ViewNoticeProps) {
  const words = {
    loading: texts.loading3D,
    noWebGL: texts.noWebGL,
    notLoaded: texts.notLoaded,
    lost: texts.lost,
  };
  return (
    <div className="sfg-view-notice" role="status">
      {notice !== null && (
        <Card className="sfg-floating">
          <div className="sfg-view-notice-body">
            <div className="sfg-view-notice-line">
              <p>{words[notice]}</p>
              {notice !== 'loading' && (
                <IconButton
                  icon="x-lg"
                  name={texts.dismiss}
                  onClick={onDismiss}
                />
              )}
            </div>
            {notice === 'notLoaded' && notLoadedAction !== undefined && (
              <Button variant="secondary" onClick={notLoadedAction.onPress}>
                {notLoadedAction.label}
              </Button>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
