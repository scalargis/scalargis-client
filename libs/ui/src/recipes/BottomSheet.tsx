/** Phone bottom sheet with the peek, half, and full stops, shared by MapPanel and Dialog. */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Box,
  CloseButton,
  Group,
  Paper,
  Portal,
  UnstyledButton,
} from '@mantine/core';
import { useWindowEvent } from '@mantine/hooks';

import { uiText } from './i18n';

/** A named height stop of the sheet. */
export type SheetStop = 'peek' | 'half' | 'full';

export const SHEET_TOPBAR = 50;
const STOP_GAP = 48;
const SHORT_SCREEN = 500;
const HALF_SHARE = 0.5;
const FULL_SHARE = 0.9;
const TAP_SLOP = 5;
const FLICK_SPEED = 0.5;
const SAMPLE_MS = 100;
const DRAG_SELECTOR = '[data-sheet-drag]';
const FIELD_SELECTOR = 'input, textarea, select';
const FIELD_GAP = 8;

interface SheetMemory {
  stop: SheetStop;
  moved: boolean;
}

const keptStops = new Map<string, SheetMemory>();

interface StopPx {
  name: SheetStop;
  px: number;
}

/** Reads the visible height, the layout height, and the keyboard inset, with the page zoom taken out. */
function readViewport() {
  if (typeof window === 'undefined') return { visible: 0, layout: 0, inset: 0 };
  const vv = window.visualViewport;
  const layout = Math.max(
    window.innerHeight,
    document.documentElement.clientHeight,
  );
  if (!vv) return { visible: layout, layout, inset: 0 };
  const visible = Math.min(layout, Math.round(vv.height * vv.scale));
  return {
    visible,
    layout,
    inset: Math.max(0, Math.round(layout - visible - vv.offsetTop)),
  };
}

/** Builds the stops in px from the visible height, drops half on a short screen, and drops a stop too close to the one below. */
function buildStops(
  visible: number,
  offsetBottom: number,
  peek: number,
  short: boolean,
): StopPx[] {
  const max = Math.max(0, visible - SHEET_TOPBAR - offsetBottom);
  const full = Math.min(FULL_SHARE * visible, max);
  const half = Math.min(HALF_SHARE * visible, full);
  const raw: StopPx[] = [
    { name: 'peek', px: Math.min(peek, full) },
    { name: 'half', px: half },
    { name: 'full', px: full },
  ];
  const kept: StopPx[] = [raw[0]];
  for (const s of raw.slice(1)) {
    if (short && s.name === 'half') continue;
    if (s.px - kept[kept.length - 1].px >= STOP_GAP) kept.push(s);
  }
  return kept;
}

/** Index of the available stop that matches the named stop, or the nearest one by height. */
function stopIndex(
  stops: StopPx[],
  name: SheetStop,
  all: Record<SheetStop, number>,
): number {
  const exact = stops.findIndex((s) => s.name === name);
  if (exact >= 0) return exact;
  const want = all[name];
  let best = 0;
  stops.forEach((s, i) => {
    if (Math.abs(s.px - want) < Math.abs(stops[best].px - want)) best = i;
  });
  return best;
}

export interface BottomSheetProps {
  title?: React.ReactNode;
  /** Header background (a Mantine colour like `"warning.5"`). */
  headerColor?: string;
  /** Controls rendered before the close button. */
  headerActions?: React.ReactNode;
  onClose: () => void;
  /** Space kept free under the sheet, to clear the app footer. */
  offsetBottom: number;
  /** Action bar pinned below the scrolling body. */
  footer?: React.ReactNode;
  zIndex: number;
  /** The stop at the first open. */
  initialStop?: SheetStop;
  /** Keeps the user's stop for the page session, across close, reopen, and remount. */
  sheetKey?: string;
  /** Opens at the smallest stop that fits the content, and lifts from peek to half when the content grows, until the user moves the sheet. */
  autoGrow?: boolean;
  /** Close on the Escape key. */
  closeOnEscape?: boolean;
  /** Hides the sheet and keeps its body mounted. */
  hidden?: boolean;
  children?: React.ReactNode;
}

/** A sheet on the bottom edge: drag the header or a `data-sheet-drag` area, or tap the grip, to move between the stops. */
export function BottomSheet({
  title,
  headerColor,
  headerActions,
  onClose,
  offsetBottom,
  footer,
  zIndex,
  initialStop = 'peek',
  sheetKey,
  autoGrow = false,
  closeOnEscape = false,
  hidden = false,
  children,
}: BottomSheetProps) {
  const memory = sheetKey ? keptStops.get(sheetKey) : undefined;
  const [stop, setStop] = useState<SheetStop>(memory?.stop ?? initialStop);
  const [viewport, setViewport] = useState(readViewport);
  const [peekPx, setPeekPx] = useState(0);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [sheetNode, setSheetNode] = useState<HTMLDivElement | null>(null);
  const attachSheet = useCallback((node: HTMLDivElement | null) => {
    sheetRef.current = node;
    setSheetNode(node);
  }, []);
  const headRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const userMoved = useRef(memory?.moved ?? false);
  const dragging = useRef(false);
  const fitPending = useRef(true);
  const lastContentH = useRef(0);

  const stops = buildStops(
    viewport.visible,
    Math.max(0, offsetBottom - viewport.inset),
    peekPx,
    viewport.layout <= SHORT_SCREEN,
  );
  const named: Record<SheetStop, number> = {
    peek: Math.min(peekPx, stops[stops.length - 1].px),
    half: HALF_SHARE * viewport.visible,
    full: stops[stops.length - 1].px,
  };
  const index = stopIndex(stops, stop, named);
  const current = stops[index];
  const stopsRef = useRef(stops);
  stopsRef.current = stops;
  const indexRef = useRef(index);
  indexRef.current = index;

  useWindowEvent('keydown', (e) => {
    if (closeOnEscape && !hidden && e.key === 'Escape') onClose();
  });

  useEffect(() => {
    const vv = window.visualViewport;
    const update = () =>
      setViewport((prev) => {
        const next = readViewport();
        return prev.visible === next.visible &&
          prev.layout === next.layout &&
          prev.inset === next.inset
          ? prev
          : next;
      });
    update();
    window.addEventListener('resize', update);
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
    };
  }, []);

  const measurePeek = useCallback(() => {
    const head = headRef.current;
    const body = bodyRef.current;
    if (!head || !body || hidden || body.scrollTop > 0) return;
    const bodyTop = body.getBoundingClientRect().top;
    let dragBottom = 0;
    body.querySelectorAll<HTMLElement>(DRAG_SELECTOR).forEach((el) => {
      dragBottom = Math.max(
        dragBottom,
        el.getBoundingClientRect().bottom - bodyTop,
      );
    });
    const next = Math.round(head.offsetHeight + Math.max(0, dragBottom));
    setPeekPx((prev) => (prev === next ? prev : next));
  }, [hidden]);

  useLayoutEffect(() => {
    measurePeek();
  });

  useEffect(() => {
    const head = headRef.current;
    const body = bodyRef.current;
    if (hidden || !head || !body) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measurePeek);
    };
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(schedule)
        : null;
    const watch = () => {
      ro?.disconnect();
      ro?.observe(head);
      body
        .querySelectorAll<HTMLElement>(DRAG_SELECTOR)
        .forEach((el) => ro?.observe(el));
    };
    watch();
    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            watch();
            schedule();
          })
        : null;
    mo?.observe(body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [hidden, measurePeek, sheetNode]);

  const settle = useCallback(
    (next: SheetStop, byUser: boolean) => {
      if (byUser) {
        userMoved.current = true;
        if (sheetKey) keptStops.set(sheetKey, { stop: next, moved: true });
      }
      setStop(next);
    },
    [sheetKey],
  );

  useEffect(() => {
    if (hidden) return;
    fitPending.current = true;
    lastContentH.current = 0;
  }, [hidden]);

  useEffect(() => {
    const sheet = sheetRef.current;
    const body = bodyRef.current;
    const content = contentRef.current;
    if (
      !autoGrow ||
      hidden ||
      !sheet ||
      !body ||
      !content ||
      typeof ResizeObserver === 'undefined'
    )
      return;
    const grow = () => {
      const contentH = content.offsetHeight;
      const grew = contentH > lastContentH.current;
      lastContentH.current = Math.max(lastContentH.current, contentH);
      if (userMoved.current || dragging.current) return;
      const cs = getComputedStyle(body);
      const need =
        sheet.offsetHeight -
        body.clientHeight +
        contentH +
        parseFloat(cs.paddingTop) +
        parseFloat(cs.paddingBottom);
      const list = stopsRef.current;
      if (fitPending.current) {
        if (contentH === 0) return;
        fitPending.current = false;
        const fit = list.find((s) => s.px >= need) ?? list[list.length - 1];
        setStop(fit.name);
        return;
      }
      const at = list[indexRef.current];
      const half = list.find((s) => s.name === 'half');
      if (grew && at?.name === 'peek' && half && need > at.px) setStop('half');
    };
    const ro = new ResizeObserver(grow);
    ro.observe(content);
    return () => ro.disconnect();
  }, [autoGrow, hidden, sheetNode]);

  const revealField = useCallback(() => {
    const body = bodyRef.current;
    const field = document.activeElement;
    if (!body || !field?.matches('input, textarea') || !body.contains(field))
      return;
    if (field.closest(DRAG_SELECTOR)) return;
    const box = body.getBoundingClientRect();
    let top = box.top;
    body.querySelectorAll<HTMLElement>(DRAG_SELECTOR).forEach((el) => {
      const area = el.getBoundingClientRect();
      if (area.top < box.top + area.height) top = Math.max(top, area.bottom);
    });
    const rect = field.getBoundingClientRect();
    if (rect.top < top + FIELD_GAP) body.scrollTop += rect.top - top - FIELD_GAP;
    else if (rect.bottom > box.bottom - FIELD_GAP)
      body.scrollTop += Math.min(
        rect.bottom - box.bottom + FIELD_GAP,
        rect.top - top - FIELD_GAP,
      );
  }, []);

  useEffect(() => {
    revealField();
  }, [viewport.inset, viewport.visible, revealField]);

  const onFocusIn = () => {
    requestAnimationFrame(revealField);
  };

  const onHeightEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target === sheetRef.current && e.propertyName === 'height')
      revealField();
  };

  const step = useCallback(() => {
    const list = stopsRef.current;
    const i = indexRef.current;
    const next = i >= list.length - 1 ? Math.max(0, i - 1) : i + 1;
    settle(list[next].name, true);
  }, [settle]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const target = e.target as HTMLElement;
    if (target.closest(FIELD_SELECTOR)) return;
    if (
      !target.closest('.ads-mappanel-sheet-head') &&
      !target.closest(DRAG_SELECTOR)
    )
      return;
    const node = sheetRef.current;
    if (!node) return;
    const sheet: HTMLDivElement = node;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const startH = sheet.getBoundingClientRect().height;
    const onGrip = !!target.closest('[data-sheet-grip]');
    const samples: { t: number; y: number }[] = [{ t: e.timeStamp, y: startY }];
    let moved = false;
    let h = startH;

    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (sheet.hasPointerCapture?.(pointerId))
        sheet.releasePointerCapture(pointerId);
      dragging.current = false;
      delete sheet.dataset.dragging;
    };

    const snap = (speed: number) => {
      const list = stopsRef.current;
      let target = 0;
      if (Math.abs(speed) > FLICK_SPEED) {
        if (speed > 0) {
          const above = list.findIndex((s) => s.px > h + 1);
          target = above >= 0 ? above : list.length - 1;
        } else {
          let below = -1;
          list.forEach((s, i) => {
            if (s.px < h - 1) below = i;
          });
          target = below >= 0 ? below : 0;
        }
      } else {
        list.forEach((s, i) => {
          if (Math.abs(s.px - h) < Math.abs(list[target].px - h)) target = i;
        });
      }
      sheet.style.height = `${Math.round(list[target].px)}px`;
      settle(list[target].name, true);
    };

    function onMove(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = startY - ev.clientY;
      if (!moved) {
        if (Math.abs(dx) > TAP_SLOP && Math.abs(dx) > Math.abs(dy)) {
          finish();
          return;
        }
        if (Math.abs(dy) <= TAP_SLOP) return;
        moved = true;
        dragging.current = true;
        sheet.dataset.dragging = '';
        sheet.setPointerCapture?.(pointerId);
      }
      const list = stopsRef.current;
      h = Math.max(list[0].px, Math.min(startH + dy, list[list.length - 1].px));
      sheet.style.height = `${Math.round(h)}px`;
      samples.push({ t: ev.timeStamp, y: ev.clientY });
      while (samples.length > 2 && ev.timeStamp - samples[0].t > SAMPLE_MS)
        samples.shift();
    }

    function onUp(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      finish();
      if (!moved) {
        if (onGrip) step();
        return;
      }
      const first = samples[0];
      const dt = ev.timeStamp - first.t;
      const speed =
        dt > 0 && ev.timeStamp - samples[samples.length - 1].t <= SAMPLE_MS
          ? (first.y - ev.clientY) / dt
          : 0;
      snap(speed);
    }

    function onCancel(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      finish();
      if (moved) snap(0);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const onGripClick = (e: React.MouseEvent) => {
    if (e.detail === 0) step();
  };

  const onGripKey = (e: React.KeyboardEvent) => {
    const list = stopsRef.current;
    const i = indexRef.current;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      settle(list[Math.min(i + 1, list.length - 1)].name, true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      settle(list[Math.max(i - 1, 0)].name, true);
    }
  };

  return (
    <Portal>
      <Paper
        ref={attachSheet}
        className="ads-mappanel-sheet"
        shadow="md"
        withBorder
        role="region"
        aria-label={typeof title === 'string' ? title : undefined}
        data-stop={current.name}
        aria-hidden={hidden || undefined}
        onPointerDown={onPointerDown}
        onFocus={onFocusIn}
        onTransitionEnd={onHeightEnd}
        style={{
          display: hidden ? 'none' : undefined,
          bottom: Math.max(offsetBottom, viewport.inset),
          height: `${Math.round(current.px)}px`,
          boxShadow:
            viewport.inset > 0
              ? `0 ${Math.round(Math.min(viewport.inset, current.px))}px 0 var(--mantine-color-body)`
              : undefined,
          maxWidth: 'none',
          zIndex,
        }}
      >
        <Box ref={headRef} bg={headerColor} className="ads-mappanel-sheet-head">
          <UnstyledButton
            data-sheet-grip
            className="ads-mappanel-sheet-grip"
            aria-label={uiText('mappanel.resize', 'Resize panel')}
            onClick={onGripClick}
            onKeyDown={onGripKey}
          />
          <Group justify="space-between" wrap="nowrap" gap={4} px="xs" pb={4}>
            <Box fw={600} fz="sm" className="ads-mappanel-sheet-title">
              {title}
            </Box>
            <Group gap={4} wrap="nowrap">
              {headerActions}
              <CloseButton
                onClick={onClose}
                aria-label={uiText('mappanel.close', 'Close')}
              />
            </Group>
          </Group>
        </Box>
        <Box ref={bodyRef} p="sm" className="ads-mappanel-sheet-body">
          {autoGrow ? (
            <div ref={contentRef} className="ads-mappanel-sheet-content">
              {children}
            </div>
          ) : (
            children
          )}
        </Box>
        {footer && <Box className="ads-dialog__footer">{footer}</Box>}
      </Paper>
    </Portal>
  );
}
