import React from 'react';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon/Icon';
import { AnimatePresence } from 'motion/react';
import { ComposerFloatingPanel } from '@/components/chat/composer/ui/ComposerFloatingPanel';
import { BrowserAgentWaves } from './BrowserAgentWaves';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { BROWSER_OVERLAY_PILL } from './browserOverlayStyles';
import { endAgentTurn, getAgentControlSnapshot, getAgentTabControl, returnAgentTab, stopAgentTab, subscribeAgentTabControl, takeOverAgentTab } from '@/lib/browser/agentControl';
import { useSessionTurnActivity } from '@/sync/global-session-status';

const useTabControl = (tabId: string) => React.useSyncExternalStore(subscribeAgentTabControl, () => getAgentTabControl(tabId), () => null);

const TurnWatcher: React.FC<{ sessionId: string; revision: number }> = ({ sessionId, revision }) => {
  const activity = useSessionTurnActivity(sessionId);
  const wasActive = React.useRef(false);
  const ended = React.useRef(false);
  React.useEffect(() => {
    if (activity) { wasActive.current = true; ended.current = false; }
    else if (wasActive.current || ended.current) {
      wasActive.current = false;
      ended.current = true;
      endAgentTurn(sessionId);
    }
  }, [activity, sessionId, revision]);
  return null;
};

export const BrowserAgentTurnWatcher: React.FC = () => {
  const { revision, sessions } = React.useSyncExternalStore(subscribeAgentTabControl, getAgentControlSnapshot, getAgentControlSnapshot);
  return <>{sessions.map((sessionId) => <TurnWatcher key={sessionId} sessionId={sessionId} revision={revision} />)}</>;
};

/**
 * Skynex's browser request, docked above the composer like a permission or a
 * question: the help reason with Take over, or, while the user holds the tab,
 * the handback. Help takes priority over a tab the user already holds.
 */
const BrowserAgentDockView: React.FC<{ sessionId: string | null; hidden: boolean }> = ({ sessionId, hidden }) => {
  const { t } = useI18n();
  const { tabs } = React.useSyncExternalStore(subscribeAgentTabControl, getAgentControlSnapshot, getAgentControlSnapshot);
  const selected = sessionId === null ? undefined
    : tabs.find(([, state]) => state.sessionId === sessionId && state.mode === 'help')
      ?? tabs.find(([, state]) => state.sessionId === sessionId && state.mode === 'human');
  const help = selected?.[1].mode === 'help';
  const title = t(help ? 'browser.agent.waiting' : 'browser.agent.human');
  return <AnimatePresence>
    {hidden || !selected ? null : <ComposerFloatingPanel
      key="browser-agent"
      role="dialog"
      ariaLabel={title}
      header={<>
        <Icon name="global" className="size-3.5 shrink-0 text-[var(--status-warning)]" />
        <span className="typography-ui-label min-w-0 flex-1 truncate text-foreground">{title}</span>
      </>}
    >
      <p dir="auto" className="oc-ui-start-align max-h-40 overflow-y-auto overscroll-contain whitespace-pre-wrap break-words px-3 pb-1 typography-ui-label text-foreground">
        {help ? selected[1].reason : t('browser.agent.humanNote')}
      </p>
      <div className="flex items-center justify-end gap-1.5 px-3 pb-2 pt-1">
        <Button size="xs" onClick={() => help ? takeOverAgentTab(selected[0]) : returnAgentTab(selected[0])}>
          {t(help ? 'browser.agent.takeOver' : 'browser.agent.return')}
        </Button>
      </div>
    </ComposerFloatingPanel>}
  </AnimatePresence>;
};

/** Memoized: the composer re-renders on every keystroke, and nothing here depends on the draft text. */
export const BrowserAgentDock = React.memo(BrowserAgentDockView);

type Point = { x: number; y: number } | null;
type Offset = { x: number; y: number };

const EDGE_GAP = 8;

/**
 * Lets the user drag the control bar off a part of the page they need to
 * reach. The bar moves only by its background; its buttons keep their clicks.
 * Offsets are physical pixels from pointer measurement, kept inside the pane.
 */
const useDraggableBar = (enabled: boolean) => {
  const [offset, setOffset] = React.useState<Offset>({ x: 0, y: 0 });
  const drag = React.useRef<{ pointerId: number; startX: number; startY: number; from: Offset; bounds: { minX: number; maxX: number; minY: number; maxY: number } } | null>(null);
  React.useEffect(() => { if (!enabled) setOffset({ x: 0, y: 0 }); }, [enabled]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('button'))) return;
    const bar = event.currentTarget;
    const pane = bar.parentElement?.parentElement;
    if (!pane) return;
    const barRect = bar.getBoundingClientRect();
    const paneRect = pane.getBoundingClientRect();
    const baseLeft = barRect.left - offset.x;
    const baseTop = barRect.top - offset.y;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      from: offset,
      bounds: {
        minX: paneRect.left + EDGE_GAP - baseLeft,
        maxX: Math.max(paneRect.left + EDGE_GAP - baseLeft, paneRect.right - EDGE_GAP - (baseLeft + barRect.width)),
        minY: paneRect.top + EDGE_GAP - baseTop,
        maxY: Math.max(paneRect.top + EDGE_GAP - baseTop, paneRect.bottom - EDGE_GAP - (baseTop + barRect.height)),
      },
    };
    bar.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const { bounds } = current;
    setOffset({
      x: Math.min(bounds.maxX, Math.max(bounds.minX, current.from.x + event.clientX - current.startX)),
      y: Math.min(bounds.maxY, Math.max(bounds.minY, current.from.y + event.clientY - current.startY)),
    });
  };
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return {
    style: offset.x || offset.y ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined,
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd },
  };
};

export const BrowserAgentOverlay: React.FC<{ tabId: string; title: string; visible: boolean; point: Point }> = ({ tabId, title, visible, point }) => {
  const { t } = useI18n();
  const state = useTabControl(tabId);
  const controlled = state?.mode === 'agent' || state?.mode === 'help';
  const help = state?.mode === 'help';
  const bar = useDraggableBar(state !== null);
  const stopButton = <Button size="icon" variant="destructive" className="size-8 shrink-0 rounded-full" aria-label={t('browser.agent.stop')} title={t('browser.agent.stop')} onClick={() => stopAgentTab(tabId)}><Icon name="stop" className="size-4" /></Button>;
  return <>
    <div className={`absolute inset-0 z-20 transition-opacity duration-500 motion-reduce:transition-none ${controlled ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
      {controlled && visible ? <BrowserAgentWaves active warning={help} /> : null}
      <div aria-hidden="true" className="pointer-events-none absolute transition-transform duration-[1300ms] ease-in-out motion-reduce:transition-none" style={point ? { left: 0, top: 0, transform: `translate(${point.x}px, ${point.y}px)` } : { left: '50%', top: '50%' }}>
        <svg width="22" height="27" viewBox="0 0 22 27"><path d="M2 1v20l5-5 4 9 4-2-4-9h8z" fill="white" stroke="black" strokeWidth="2" strokeLinejoin="round" /></svg>
      </div>
    </div>
    {state ? <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-4">
      <div data-slot="browser-agent-control" title={title} style={bar.style} {...bar.handlers} className={cn(BROWSER_OVERLAY_PILL, 'pointer-events-auto flex min-w-0 max-w-full cursor-grab touch-none select-none items-center gap-2 ps-4 active:cursor-grabbing [&_button]:cursor-pointer', help && 'max-w-[min(100%,32rem)] flex-wrap gap-y-1 border-[var(--status-warning)]')}>
        {controlled ? <>
          <div className={cn('flex min-w-0 gap-2', help ? 'basis-full items-start pe-2' : 'items-center')}>
            <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${help ? 'mt-[13px] bg-[var(--status-warning)]' : 'bg-[var(--primary-base)]'}`} />
            <span role="status" className={`min-w-0 py-1.5 text-[13px]/5 ${help ? 'break-words text-[var(--status-warning-text)]' : 'truncate text-foreground'}`} dir="auto">
              {help ? <span title={state.reason ?? undefined} className="line-clamp-3">{state.reason}</span> : t('browser.agent.control')}
              <span className="sr-only">{title}</span>
            </span>
          </div>
          <Button className={cn('shrink-0 rounded-full', help && 'ms-auto')} onClick={() => takeOverAgentTab(tabId)}>{t('browser.agent.takeOver')}</Button>
          {stopButton}
        </> : <>
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--muted-foreground)]" />
            <span role="status" className="min-w-0 truncate py-1.5 text-[13px]/5 text-foreground" dir="auto">
              {t('browser.agent.human')}
              <span className="sr-only">{title}</span>
            </span>
          </div>
          <Button className="shrink-0 rounded-full" onClick={() => returnAgentTab(tabId)}>{t('browser.agent.return')}</Button>
          {state.sessionId ? stopButton : null}
        </>}
      </div>
    </div> : null}
  </>;
};
