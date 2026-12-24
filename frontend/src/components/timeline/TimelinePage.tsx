import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Info,
  Orbit,
  Eye,
  EyeOff,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  computeLocalDef,
  getDayKindMeta,
  getLocalTimezone,
  timelineApi,
  type TimelineDay,
  type TimelineEvent,
  type TimelinePriority,
} from '../../api/timelineApi';
import { trackerApi } from '../../api/v2Api';
import { TimelineInspector } from './TimelineInspector';
import { TimelineModals, type TimelineModalState } from './TimelineModals';
import './timeline.css';

// ─── Local Date Helpers ──────────────────────────────────────────────────────
function toIsoLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(iso: string, offset: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offset);
  return toIsoLocal(dt);
}

function buildInitialRange(): { from: string; to: string; today: string } {
  const today = toIsoLocal(new Date());
  return {
    from: addDaysIso(today, -14),
    to: addDaysIso(today, 14),
    today,
  };
}

function useStepX(): number {
  const [stepX, setStepX] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 156 : 176
  );
  useEffect(() => {
    const onResize = () => setStepX(window.innerWidth < 640 ? 156 : 176);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return stepX;
}

const CANVAS_H = 540;
const BASE_Y = 330;
const AXIS_Y = 468;
const EDGE_PAD_X = 128;

export const TimelinePage = () => {
  const initialRange = useMemo(() => buildInitialRange(), []);
  const timezone = useMemo(() => getLocalTimezone(), []);
  const stepX = useStepX();

  const [range, setRange] = useState<{ from: string; to: string }>({
    from: initialRange.from,
    to: initialRange.to,
  });
  const [days, setDays] = useState<TimelineDay[]>([]);
  const [todayIso, setTodayIso] = useState<string>(initialRange.today);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [showCards, setShowCards] = useState<boolean>(true);
  const [modal, setModal] = useState<TimelineModalState>(null);
  const [modalSubmitting, setModalSubmitting] = useState<boolean>(false);
  const [togglingHabitIds, setTogglingHabitIds] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<{ msg: string; error?: boolean; id: number } | null>(null);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef<number>(0);
  const hasCenteredInitialRef = useRef<boolean>(false);
  const pendingCenterTodayRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  // Drag-to-scroll refs (zero React re-renders during drag)
  const dragStateRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    scrollLeft: 0,
  });

  const showToast = useCallback((msg: string, isError = false) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ msg, error: isError, id: Date.now() });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadRange = useCallback(
    async (from: string, to: string, opts?: { silent?: boolean }) => {
      const reqId = ++requestIdRef.current;
      const silent = Boolean(opts?.silent);
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await timelineApi.getRange(from, to, timezone);
        if (reqId !== requestIdRef.current) return;
        setDays(res.days);
        setTodayIso(res.today || initialRange.today);
      } catch {
        if (reqId !== requestIdRef.current) return;
        setError('Could not load timeline data. Please check your connection and retry.');
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [timezone, initialRange.today]
  );

  useEffect(() => {
    void loadRange(range.from, range.to, { silent: days.length > 0 && hasCenteredInitialRef.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.from, range.to]);

  const scrollToDate = useCallback(
    (iso: string, behavior: ScrollBehavior = 'smooth') => {
      const el = scrollerRef.current;
      if (!el || days.length === 0) return;
      const idx = days.findIndex((d) => d.date === iso);
      if (idx < 0) return;
      const targetX = EDGE_PAD_X + idx * stepX;
      el.scrollTo({
        left: Math.max(0, targetX - el.clientWidth / 2),
        behavior,
      });
    },
    [days, stepX]
  );

  // Auto-center smoothly on Today on initial load (and after explicit Jump to Today range reset)
  useEffect(() => {
    if (loading || days.length === 0) return;
    if (!hasCenteredInitialRef.current) {
      hasCenteredInitialRef.current = true;
      const raf = requestAnimationFrame(() => scrollToDate(todayIso, 'auto'));
      return () => cancelAnimationFrame(raf);
    }
    if (pendingCenterTodayRef.current) {
      pendingCenterTodayRef.current = false;
      const raf = requestAnimationFrame(() => scrollToDate(todayIso, 'smooth'));
      return () => cancelAnimationFrame(raf);
    }
  }, [loading, days, todayIso, scrollToDate]);

  // Escape priority: modal -> inspector (stopPropagation so MainLayout Focus Mode stays intact)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modal) {
        if (!modalSubmitting) {
          e.preventDefault();
          e.stopPropagation();
          setModal(null);
        }
        return;
      }
      if (inspectorOpen) {
        e.preventDefault();
        e.stopPropagation();
        setInspectorOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [modal, modalSubmitting, inspectorOpen]);

  // Wheel -> horizontal scroll
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('.tl-orb-wrap') || target.closest('.tl-whisper-card')) return;
    const el = scrollerRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
    };
    el.classList.add('dragging');
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const ds = dragStateRef.current;
      const el = scrollerRef.current;
      if (!ds.active || !el) return;
      const x = e.pageX - el.offsetLeft;
      if (Math.abs(x - ds.startX) > 4) {
        ds.moved = true;
      }
      if (ds.moved) {
        e.preventDefault();
        el.scrollLeft = ds.scrollLeft - (x - ds.startX) * 1.2;
      }
    };
    const onMouseUp = () => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      ds.active = false;
      scrollerRef.current?.classList.remove('dragging');
      // Release moved flag on next tick so click handler can ignore drag-releases
      window.setTimeout(() => {
        dragStateRef.current.moved = false;
      }, 0);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const openInspector = (iso: string) => {
    if (dragStateRef.current.moved) return;
    setSelectedDate(iso);
    setInspectorOpen(true);
  };

  const shiftWindow = (offsetDays: number) => {
    setRange((r) => ({
      from: addDaysIso(r.from, offsetDays),
      to: addDaysIso(r.to, offsetDays),
    }));
  };

  const handleJumpToday = () => {
    const inRange = days.some((d) => d.date === todayIso);
    if (inRange) {
      scrollToDate(todayIso, 'smooth');
    } else {
      pendingCenterTodayRef.current = true;
      setRange({ from: addDaysIso(todayIso, -14), to: addDaysIso(todayIso, 14) });
    }
  };

  const updateDayLocally = useCallback(
    (date: string, updater: (day: TimelineDay) => TimelineDay) => {
      setDays((prev) =>
        prev.map((d) => {
          if (d.date !== date) return d;
          const updated = updater(d);
          const { defScore, defBreakdown } = computeLocalDef(updated);
          return { ...updated, defScore, defBreakdown };
        })
      );
    },
    []
  );

  // ─── Mutations (Optimistic + Silent Refresh) ───────────────────────────────
  const handleToggleHabit = async (date: string, habitId: string) => {
    const key = `${date}:${habitId}`;
    const targetDay = days.find((d) => d.date === date);
    const prevHabit = targetDay?.habits.find((h) => h.id === habitId);
    if (!targetDay || !prevHabit || togglingHabitIds.has(key)) return;

    const nextDone = !prevHabit.done;
    setTogglingHabitIds((prev) => new Set(prev).add(key));
    updateDayLocally(date, (d) => ({
      ...d,
      habits: d.habits.map((h) => (h.id === habitId ? { ...h, done: nextDone } : h)),
    }));

    try {
      const res = await trackerApi.toggle(habitId, date);
      updateDayLocally(date, (d) => ({
        ...d,
        habits: d.habits.map((h) =>
          h.id === habitId ? { ...h, done: res.completed } : h
        ),
      }));
      window.dispatchEvent(new CustomEvent('aabit-no-excuse-updated'));
      void loadRange(range.from, range.to, { silent: true });
    } catch {
      updateDayLocally(date, (d) => ({
        ...d,
        habits: d.habits.map((h) =>
          h.id === habitId ? { ...h, done: prevHabit.done } : h
        ),
      }));
      showToast('Failed to toggle habit — reverted.', true);
    } finally {
      setTogglingHabitIds((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const handleSubmitTask = async (payload: {
    date: string;
    title: string;
    priority: TimelinePriority;
    estimatedMinutes: number;
  }) => {
    setModalSubmitting(true);
    try {
      const created = await timelineApi.createTask({
        ...payload,
        tz: timezone,
      });
      updateDayLocally(payload.date, (d) => ({
        ...d,
        tasks: [...d.tasks, created],
      }));
      setModal(null);
      showToast(`Scheduled "${created.title}".`);
      void loadRange(range.from, range.to, { silent: true });
    } catch {
      showToast('Could not schedule task.', true);
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleSubmitHighlight = async (date: string, text: string) => {
    setModalSubmitting(true);
    try {
      const res = await timelineApi.upsertHighlight(date, text, timezone);
      updateDayLocally(date, (d) => ({
        ...d,
        highlight: res.highlight,
      }));
      setModal(null);
      showToast(
        res.highlight ? 'Day highlight saved (#day-highlight).' : 'Day highlight cleared.'
      );
      void loadRange(range.from, range.to, { silent: true });
    } catch {
      showToast('Could not update day highlight.', true);
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleSubmitEvent = async (payload: {
    date: string;
    title: string;
    isHoliday: boolean;
  }) => {
    setModalSubmitting(true);
    try {
      const created = await timelineApi.createEvent({
        ...payload,
        tz: timezone,
      });
      updateDayLocally(payload.date, (d) => ({
        ...d,
        isHoliday: d.isHoliday || created.isHoliday,
        events: [
          ...d.events,
          {
            id: created.id,
            title: created.title,
            isHoliday: created.isHoliday,
            linkedTaskId: created.linkedTaskId,
          },
        ],
      }));
      setModal(null);
      showToast(
        created.isHoliday
          ? 'Holiday added — no task created.'
          : `Event saved & synced to Tasks.`
      );
      void loadRange(range.from, range.to, { silent: true });
    } catch {
      showToast('Could not save event.', true);
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleConfirmDeleteEvent = async (event: TimelineEvent, date: string) => {
    setModalSubmitting(true);
    try {
      await timelineApi.deleteEvent(event.id);
      updateDayLocally(date, (d) => {
        const remaining = d.events.filter((e) => e.id !== event.id);
        return {
          ...d,
          events: remaining,
          isHoliday: remaining.some((e) => e.isHoliday),
          tasks: event.linkedTaskId
            ? d.tasks.filter((t) => !(t.id === event.linkedTaskId && t.status === 'TODO'))
            : d.tasks,
        };
      });
      setModal(null);
      showToast('Event removed.');
      void loadRange(range.from, range.to, { silent: true });
    } catch {
      showToast('Could not delete event.', true);
    } finally {
      setModalSubmitting(false);
    }
  };

  // ─── Waveform Geometry ─────────────────────────────────────────────────────
  const canvasW = Math.max(960, EDGE_PAD_X * 2 + Math.max(0, days.length - 1) * stepX);

  const geometry = useMemo(() => {
    if (days.length === 0) return null;
    const pts = days.map((day, idx) => {
      const size = day.isToday ? 80 : day.isHoliday ? 74 : 68;
      const y = day.isFuture
        ? BASE_Y + (day.isWeekend ? 14 : -8)
        : Math.max(152, BASE_Y - Math.round(day.defScore * 1.64));
      return {
        day,
        x: EDGE_PAD_X + idx * stepX,
        y,
        size,
        meta: getDayKindMeta(day),
      };
    });

    let pathD = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mx = (a.x + b.x) / 2;
      pathD += ` C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
    }
    const areaD = `${pathD} L ${pts[pts.length - 1].x} ${AXIS_Y - 12} L ${pts[0].x} ${AXIS_Y - 12} Z`;

    const todayIdx = days.findIndex((d) => d.isToday);
    const todayPct =
      todayIdx >= 0 && days.length > 1
        ? Math.min(82, Math.max(18, Math.round((todayIdx / (days.length - 1)) * 100)))
        : 50;

    return { pts, pathD, areaD, todayPct };
  }, [days, stepX]);

  const isQuietEmpty =
    !loading &&
    days.length > 0 &&
    days.every(
      (d) =>
        d.habits.length === 0 &&
        d.tasks.length === 0 &&
        d.events.length === 0 &&
        !d.highlight
    );

  const selectedDay = useMemo(
    () => (selectedDate ? days.find((d) => d.date === selectedDate) ?? null : null),
    [days, selectedDate]
  );

  const rangeLabel =
    days.length > 0
      ? `${days[0].monthShort} ${days[0].dayOfMonth} – ${days[days.length - 1].monthShort} ${days[days.length - 1].dayOfMonth}`
      : '';

  return (
    <div className="tl-root">
      {/* Frosted Topbar */}
      <header className="tl-topbar">
        <div className="flex items-center gap-3 min-w-0">
          <div className="tl-brand">
            <Orbit size={15} className="text-[#4ADE80]" />
            <span>AABIT</span>
            <span className="tl-brand-sep" />
            <span className="tl-brand-sub">TIME LINE</span>
          </div>
          {rangeLabel && (
            <span className="tl-mono text-[10px] text-[#64748B] hidden sm:inline">
              {rangeLabel}
            </span>
          )}
          {refreshing && (
            <RefreshCw size={11} className="text-[#4ADE80] animate-spin opacity-80" />
          )}
        </div>

        <div className="tl-legend">
          <span className="tl-leg">
            <span className="tl-dot" style={{ background: '#4ADE80' }} />
            High DEF
          </span>
          <span className="tl-leg">
            <span className="tl-dot" style={{ background: '#FF471A' }} />
            Today / Low
          </span>
          <span className="tl-leg">
            <span
              className="tl-dot"
              style={{ border: '1.5px dashed #64748B', background: 'transparent' }}
            />
            Weekday
          </span>
          <span className="tl-leg">
            <span className="tl-dot" style={{ background: '#F59E0B' }} />
            Sat / Sun
          </span>
          <span className="tl-leg">
            <span className="tl-dot" style={{ background: '#A78BFA' }} />
            Holiday
          </span>
        </div>

        <div className="tl-header-actions">
          <button
            type="button"
            className="tl-pill-btn"
            onClick={() => shiftWindow(-14)}
            title="Previous 2 weeks"
          >
            <ChevronLeft size={13} />
            2W
          </button>
          <button
            type="button"
            className="tl-pill-btn"
            onClick={handleJumpToday}
          >
            <Crosshair size={12} />
            Today
          </button>
          <button
            type="button"
            className="tl-pill-btn"
            onClick={() => shiftWindow(14)}
            title="Next 2 weeks"
          >
            2W
            <ChevronRight size={13} />
          </button>
          <button
            type="button"
            className={`tl-pill-btn ${showCards ? 'tl-pill-btn-sky' : ''}`}
            onClick={() => setShowCards((v) => !v)}
          >
            {showCards ? <Eye size={12} /> : <EyeOff size={12} />}
            Cards: {showCards ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className="tl-pill-btn tl-pill-btn-mint"
            onClick={() => setModal({ type: 'formula' })}
          >
            <Info size={12} />
            DEF Formula
          </button>
        </div>
      </header>

      {/* Main Kinetic Waveform Stage */}
      <main className="tl-stage-wrap">
        <div className="tl-dot-matrix" />

        {error && !loading && (
          <div className="tl-error-banner">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle size={14} className="text-[#FF6B47] flex-shrink-0" />
              {error}
            </span>
            <button
              type="button"
              className="tl-pill-btn tl-pill-btn-orange"
              onClick={() => void loadRange(range.from, range.to, { silent: days.length > 0 })}
            >
              <RefreshCw size={11} />
              Retry
            </button>
          </div>
        )}

        {isQuietEmpty && (
          <div className="tl-empty-chip">
            <span>No timeline activity yet — start with Today.</span>
            <button
              type="button"
              className="tl-pill-btn tl-pill-btn-orange"
              style={{ padding: '4px 10px', fontSize: 10 }}
              onClick={() => openInspector(todayIso)}
            >
              Open Today
            </button>
          </div>
        )}

        <div
          ref={scrollerRef}
          className="tl-h-scroll"
          onMouseDown={handleMouseDown}
        >
          {loading && days.length === 0 ? (
            <div
              className="tl-canvas-inner flex items-center justify-center gap-20"
              style={{ width: 1400, height: CANVAS_H }}
            >
              {Array.from({ length: 7 }).map((_, i) => (
                <div
                  key={i}
                  className="tl-skeleton-orb rounded-full border border-slate-700/60 bg-slate-800/40"
                  style={{
                    width: i === 3 ? 80 : 68,
                    height: i === 3 ? 80 : 68,
                    marginTop: i % 2 === 0 ? -40 : 20,
                    animationDelay: `${i * 120}ms`,
                  }}
                />
              ))}
            </div>
          ) : error && days.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center gap-3 text-center px-6"
              style={{ minHeight: 420 }}
            >
              <AlertTriangle size={28} className="text-[#FF6B47]" />
              <div className="text-[14px] text-[#ECEFF4] font-semibold">
                Unable to load your Time Line
              </div>
              <div className="text-[12px] text-[#8B92A0] max-w-md">{error}</div>
              <button
                type="button"
                className="tl-pill-btn tl-pill-btn-orange mt-1"
                onClick={() => void loadRange(range.from, range.to)}
              >
                <RefreshCw size={12} />
                Retry
              </button>
            </div>
          ) : (
            geometry && (
              <div
                className="tl-canvas-inner"
                style={{ width: canvasW, height: CANVAS_H }}
              >
                <svg
                  width={canvasW}
                  height={CANVAS_H}
                  className="absolute inset-0 pointer-events-none"
                  style={{ zIndex: 2 }}
                >
                  <defs>
                    <linearGradient id="tlWfGrad" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#4ADE80" />
                      <stop offset={`${geometry.todayPct}%`} stopColor="#FF471A" />
                      <stop
                        offset={`${Math.min(92, geometry.todayPct + 14)}%`}
                        stopColor="#A78BFA"
                      />
                      <stop offset="100%" stopColor="#64748B" />
                    </linearGradient>
                    <linearGradient id="tlWfFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(74,222,128,0.16)" />
                      <stop offset="55%" stopColor="rgba(255,71,26,0.06)" />
                      <stop offset="100%" stopColor="rgba(10,12,17,0)" />
                    </linearGradient>
                    <marker
                      id="tlWfArrow"
                      viewBox="0 0 10 10"
                      refX="7"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto"
                    >
                      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#94A3B8" />
                    </marker>
                    <filter id="tlGlowBead" x="-80%" y="-80%" width="260%" height="260%">
                      <feGaussianBlur stdDeviation="3" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  <line
                    x1={40}
                    y1={BASE_Y}
                    x2={canvasW - 40}
                    y2={BASE_Y}
                    stroke="rgba(148,163,184,0.1)"
                    strokeDasharray="3 7"
                  />
                  <line
                    x1={40}
                    y1={AXIS_Y - 6}
                    x2={canvasW - 40}
                    y2={AXIS_Y - 6}
                    stroke="rgba(148,163,184,0.14)"
                  />

                  {geometry.pts.map((p) => (
                    <line
                      key={`hl-${p.day.date}`}
                      x1={p.x}
                      y1={p.y + p.size / 2 + 12}
                      x2={p.x}
                      y2={AXIS_Y - 6}
                      stroke="rgba(148,163,184,0.12)"
                      strokeDasharray="2 5"
                    />
                  ))}

                  <path d={geometry.areaD} fill="url(#tlWfFill)" />
                  <path
                    id="tlMasterWave"
                    d={geometry.pathD}
                    fill="none"
                    stroke="url(#tlWfGrad)"
                    strokeWidth={2.5}
                    opacity={0.62}
                    markerEnd="url(#tlWfArrow)"
                  />
                  <path
                    d={geometry.pathD}
                    fill="none"
                    stroke="#ECEFF4"
                    strokeWidth={1.6}
                    opacity={0.52}
                    className="tl-flow-dash"
                  />

                  <circle r={4} fill="#4ADE80" filter="url(#tlGlowBead)">
                    <animateMotion dur="11s" repeatCount="indefinite">
                      <mpath href="#tlMasterWave" />
                    </animateMotion>
                  </circle>
                  <circle r={3.5} fill="#FF471A" filter="url(#tlGlowBead)">
                    <animateMotion dur="11s" begin="-3.6s" repeatCount="indefinite">
                      <mpath href="#tlMasterWave" />
                    </animateMotion>
                  </circle>
                  <circle r={3.5} fill="#A78BFA" filter="url(#tlGlowBead)">
                    <animateMotion dur="11s" begin="-7.2s" repeatCount="indefinite">
                      <mpath href="#tlMasterWave" />
                    </animateMotion>
                  </circle>
                </svg>

                {geometry.pts.map((p, idx) => {
                  const { day, x, y, size, meta } = p;
                  const satellites: Array<{ color: string; dur: number }> = [];
                  if (day.habits.some((h) => h.done)) {
                    satellites.push({ color: '#4ADE80', dur: 8.5 });
                  }
                  if (day.tasks.length > 0) {
                    satellites.push({ color: '#FF471A', dur: 11.5 });
                  }
                  if (day.highlight && day.highlight.text.trim().length > 0) {
                    satellites.push({ color: '#38BDF8', dur: 14 });
                  }
                  if (day.events.length > 0 || day.isHoliday) {
                    satellites.push({ color: '#A78BFA', dur: 16.5 });
                  }

                  const outerInset =
                    satellites.length > 0 ? 10 + (satellites.length - 1) * 8 : 0;
                  const clearTop = Math.max(outerInset, day.isHoliday ? 16 : 0);
                  const badgeTop = -(clearTop + 30);
                  const badgeText =
                    day.isPast || day.isToday ? `${day.defScore} Hz` : meta.label;

                  const holidayEvent = day.events.find((e) => e.isHoliday);
                  const hasCard =
                    showCards &&
                    (Boolean(day.highlight) || day.isHoliday || day.events.length > 0);
                  const cardText = day.isHoliday
                    ? holidayEvent?.title || day.events[0]?.title || 'Holiday'
                    : day.highlight
                      ? day.highlight.text
                      : day.events[0]?.title || '';
                  const cardAccent = day.isHoliday
                    ? '#A78BFA'
                    : day.highlight
                      ? '#38BDF8'
                      : '#F59E0B';
                  const cardTag = day.isHoliday
                    ? 'HOLIDAY'
                    : day.highlight
                      ? '#day-highlight'
                      : 'EVENT';
                  const placeAbove = y > 265;
                  const cardTop = placeAbove
                    ? Math.max(12, y - size / 2 - clearTop - 108)
                    : Math.min(AXIS_Y - 76, y + size / 2 + clearTop + 18);

                  const isSelected = selectedDate === day.date && inspectorOpen;
                  const subText = day.isHoliday
                    ? holidayEvent?.title || 'Holiday'
                    : day.events[0]?.title ||
                      `${day.tasks.length}T · ${day.highlight ? '1H' : '0H'}`;

                  return (
                    <div key={day.date}>
                      <button
                        type="button"
                        className={`tl-orb-wrap ${isSelected ? 'selected' : ''}`}
                        onClick={() => openInspector(day.date)}
                        aria-label={`${day.dayOfWeek} ${day.monthShort} ${day.dayOfMonth}, ${day.defScore} Hz`}
                        style={
                          {
                            left: x,
                            top: y,
                            '--fdur': `${4.2 + (idx % 3) * 0.65}s`,
                            '--fdel': `${-idx * 0.45}s`,
                          } as React.CSSProperties
                        }
                      >
                        <div
                          className="tl-orb-badge"
                          style={{
                            top: badgeTop,
                            color: meta.color,
                            borderColor: meta.border,
                          }}
                        >
                          {badgeText}
                        </div>
                        <div
                          className={`tl-orb-core tl-core-${meta.kind}`}
                          style={{ width: size, height: size }}
                        >
                          {day.isHoliday && <div className="tl-diamond-halo" />}
                          {satellites.map((sat, sIdx) => {
                            const inset = 10 + sIdx * 8;
                            return (
                              <div
                                key={`${day.date}-sat-${sat.color}`}
                                className="tl-orbit-ring"
                                style={
                                  {
                                    inset: -inset,
                                    '--odur': `${sat.dur}s`,
                                    animationDirection:
                                      sIdx % 2 === 0 ? 'normal' : 'reverse',
                                  } as React.CSSProperties
                                }
                              >
                                <span
                                  className="tl-orbit-sat"
                                  style={{ background: sat.color, color: sat.color }}
                                />
                              </div>
                            );
                          })}
                          <span className="tl-orb-day">{day.dayOfMonth}</span>
                          <span className="tl-orb-dow">{day.dayOfWeek}</span>
                        </div>
                      </button>

                      {hasCard && (
                        <button
                          type="button"
                          className="tl-whisper-card"
                          onClick={() => openInspector(day.date)}
                          style={{
                            left: x,
                            top: cardTop,
                            borderLeft: `2px solid ${cardAccent}`,
                          }}
                        >
                          <div
                            className="tl-mono text-[8.5px] font-extrabold tracking-wider mb-0.5"
                            style={{ color: cardAccent }}
                          >
                            {cardTag}
                          </div>
                          <div className="tl-whisper-text">{cardText}</div>
                        </button>
                      )}

                      <div
                        className="tl-mono absolute text-center pointer-events-none"
                        style={{ left: x - 66, top: AXIS_Y, width: 132 }}
                      >
                        <div
                          className="text-[10.5px] font-extrabold tracking-wider"
                          style={{ color: meta.color }}
                        >
                          {day.monthShort} {day.dayOfMonth}
                        </div>
                        <div
                          className="text-[9.5px] mt-0.5 truncate"
                          style={{ color: day.isHoliday ? '#DDD6FE' : '#64748B' }}
                        >
                          {subText}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>

        <div className="tl-orbit-legend">
          <span className="tl-leg">
            <span
              className="tl-dot"
              style={{ background: '#4ADE80', boxShadow: '0 0 6px #4ADE80' }}
            />
            Habit
          </span>
          <span className="tl-leg">
            <span
              className="tl-dot"
              style={{ background: '#FF471A', boxShadow: '0 0 6px #FF471A' }}
            />
            Task
          </span>
          <span className="tl-leg">
            <span
              className="tl-dot"
              style={{ background: '#38BDF8', boxShadow: '0 0 6px #38BDF8' }}
            />
            #day-highlight
          </span>
          <span className="tl-leg">
            <span
              className="tl-dot"
              style={{ background: '#A78BFA', boxShadow: '0 0 6px #A78BFA' }}
            />
            Event / Holiday
          </span>
        </div>

        <div className="tl-hint-pill">Drag or scroll · Click any orb to inspect</div>
      </main>

      <TimelineInspector
        open={inspectorOpen}
        day={selectedDay}
        togglingHabitIds={togglingHabitIds}
        onClose={() => setInspectorOpen(false)}
        onToggleHabit={(date, habitId) => void handleToggleHabit(date, habitId)}
        onOpenAddTask={(day) => setModal({ type: 'task', day })}
        onOpenHighlight={(day) => setModal({ type: 'highlight', day })}
        onOpenAddEvent={(day) => setModal({ type: 'event', day })}
        onRequestDeleteEvent={(day, event) =>
          setModal({ type: 'delete-event', day, event })
        }
      />

      <TimelineModals
        modal={modal}
        submitting={modalSubmitting}
        onClose={() => setModal(null)}
        onSubmitTask={handleSubmitTask}
        onSubmitHighlight={handleSubmitHighlight}
        onSubmitEvent={handleSubmitEvent}
        onConfirmDeleteEvent={handleConfirmDeleteEvent}
      />

      <div
        role="status"
        aria-live="polite"
        className={`tl-toast ${toast ? 'show' : ''} ${toast?.error ? 'error' : ''}`}
      >
        {toast?.msg ?? ''}
      </div>
    </div>
  );
};
