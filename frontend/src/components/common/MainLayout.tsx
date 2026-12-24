import { useState, useEffect, useRef, useCallback } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Activity,
  Settings,
  Menu,
  X,
  CheckSquare,
  Compass,
  ListTodo,
  Orbit,
  Maximize2,
  Minimize2,
  AlertTriangle,
  ArrowUpRight,
} from 'lucide-react';
import {
  tasksApi,
  trackerApi,
  type NoExcuseStatusResponse,
  type TaskGateStatus,
} from '../../api/v2Api';

// ─── Types & Constants ────────────────────────────────────────────────────────
interface Position {
  x: number;
  y: number;
}

const STORAGE_KEY = 'aabit_dock_position';
const BTN_SIZE = 48;
const EDGE_GAP = 16;
const DRAG_THRESHOLD = 6;

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function snapXToEdge(x: number): number {
  const w = window.innerWidth;
  return x + BTN_SIZE / 2 < w / 2 ? EDGE_GAP : Math.max(EDGE_GAP, w - BTN_SIZE - EDGE_GAP);
}

function loadPosition(): Position {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const h = typeof window !== 'undefined' ? window.innerHeight : 768;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Position;
      return {
        x: clamp(snapXToEdge(p.x), EDGE_GAP, Math.max(EDGE_GAP, w - BTN_SIZE - EDGE_GAP)),
        y: clamp(p.y, EDGE_GAP, Math.max(EDGE_GAP, h - BTN_SIZE - EDGE_GAP)),
      };
    }
  } catch {}
  return {
    x: Math.max(EDGE_GAP, w - BTN_SIZE - EDGE_GAP),
    y: Math.round(h / 2 - BTN_SIZE / 2),
  };
}

// ─── Floating Dock ────────────────────────────────────────────────────────────
const FloatingDock = ({
  gate,
  redAlert,
  isLegacyOrUnverified,
  userName,
  focusMode,
  onToggleFocusMode,
  onExpandedChange,
}: {
  gate: TaskGateStatus | null;
  redAlert: boolean;
  isLegacyOrUnverified: boolean;
  userName: string;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onExpandedChange: (open: boolean) => void;
}) => {
  const [pos, setPos] = useState<Position>(loadPosition);
  const [expanded, setExpanded] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // GPU-friendly drag state (zero React re-renders during drag)
  const dragging = useRef(false);
  const hasMoved = useRef(false);
  const startPointer = useRef<Position>({ x: 0, y: 0 });
  const startPos = useRef<Position>({ x: 0, y: 0 });
  const currentPos = useRef<Position>(pos);
  const dockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    currentPos.current = pos;
  }, [pos]);

  useEffect(() => {
    onExpandedChange(expanded);
  }, [expanded, onExpandedChange]);

  // Close panel on outside click/tap or Escape
  useEffect(() => {
    if (!expanded) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e instanceof TouchEvent ? e.touches[0]?.target : e.target;
      if (dockRef.current && !dockRef.current.contains(target as Node)) {
        setExpanded(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setExpanded(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

  // Re-snap & clamp on window resize
  useEffect(() => {
    const handleResize = () => {
      setPos((p) => {
        const nextPos = {
          x: clamp(snapXToEdge(p.x), EDGE_GAP, Math.max(EDGE_GAP, window.innerWidth - BTN_SIZE - EDGE_GAP)),
          y: clamp(p.y, EDGE_GAP, Math.max(EDGE_GAP, window.innerHeight - BTN_SIZE - EDGE_GAP)),
        };
        currentPos.current = nextPos;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPos));
        return nextPos;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // ── Smooth GPU pointer drag handlers ───────────────────────────────────────
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    hasMoved.current = false;
    startPointer.current = { x: e.clientX, y: e.clientY };
    startPos.current = currentPos.current;
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging.current) return;
    const dx = e.clientX - startPointer.current.x;
    const dy = e.clientY - startPointer.current.y;

    if (!hasMoved.current && Math.hypot(dx, dy) < DRAG_THRESHOLD) {
      return;
    }

    if (!hasMoved.current) {
      hasMoved.current = true;
      setIsDragging(true);
      setExpanded(false);
    }

    const nextX = clamp(startPos.current.x + dx, EDGE_GAP, Math.max(EDGE_GAP, window.innerWidth - BTN_SIZE - EDGE_GAP));
    const nextY = clamp(startPos.current.y + dy, EDGE_GAP, Math.max(EDGE_GAP, window.innerHeight - BTN_SIZE - EDGE_GAP));
    currentPos.current = { x: nextX, y: nextY };

    if (dockRef.current) {
      dockRef.current.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;
    }
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!hasMoved.current) {
      setExpanded((v) => !v);
      return;
    }

    setIsDragging(false);
    const snapped: Position = {
      x: clamp(snapXToEdge(currentPos.current.x), EDGE_GAP, Math.max(EDGE_GAP, window.innerWidth - BTN_SIZE - EDGE_GAP)),
      y: clamp(currentPos.current.y, EDGE_GAP, Math.max(EDGE_GAP, window.innerHeight - BTN_SIZE - EDGE_GAP)),
    };
    currentPos.current = snapped;
    setPos(snapped);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapped));
  }, []);

  const onPointerCancel = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    setIsDragging(false);
    const snapped: Position = {
      x: snapXToEdge(currentPos.current.x),
      y: clamp(currentPos.current.y, EDGE_GAP, Math.max(EDGE_GAP, window.innerHeight - BTN_SIZE - EDGE_GAP)),
    };
    currentPos.current = snapped;
    setPos(snapped);
  }, []);

  const isActive = (path: string) =>
    path === '/'
      ? location.pathname === '/' || location.pathname === '/tracker'
      : location.pathname === path;

  const navItems = [
    { path: '/', icon: CheckSquare, label: 'Tracker' },
    { path: '/tasks', icon: ListTodo, label: 'Tasks' },
    { path: '/roadmaps', icon: Compass, label: 'Roadmaps' },
    { path: '/timeline', icon: Orbit, label: 'Time Line' },
    { path: '/journal', icon: Activity, label: 'Journal' },
    { path: '/settings', icon: Settings, label: 'Settings' },
  ];

  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const openLeft = pos.x + BTN_SIZE / 2 > (typeof window !== 'undefined' ? window.innerWidth / 2 : 512);
  const nearTop = pos.y < 160;
  const nearBottom = pos.y > vh - 210;

  const verticalPosClass = nearTop
    ? 'top-0'
    : nearBottom
    ? 'bottom-0'
    : 'top-1/2 -translate-y-1/2';

  const originClass = openLeft
    ? nearTop
      ? 'origin-top-right'
      : nearBottom
      ? 'origin-bottom-right'
      : 'origin-right'
    : nearTop
    ? 'origin-top-left'
    : nearBottom
    ? 'origin-bottom-left'
    : 'origin-left';

  const showCollapsedDot = !expanded && (redAlert || isLegacyOrUnverified);

  return (
    <div
      ref={dockRef}
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        zIndex: 9999,
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        transition: isDragging ? 'none' : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
        willChange: 'transform',
      }}
    >
      {/* ── Expanded glass nav panel (kept mounted for silky open/close) ───── */}
      <div
        role="menu"
        aria-hidden={!expanded}
        style={{
          [openLeft ? 'right' : 'left']: BTN_SIZE + 12,
          transition:
            'opacity 180ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`
          absolute ${verticalPosClass} ${originClass}
          w-48 max-w-[calc(100vw-88px)]
          rounded-2xl border border-[var(--border)] bg-[var(--surface)]/92
          backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.45)]
          py-2
          ${
            expanded
              ? 'opacity-100 scale-100 translate-x-0 pointer-events-auto'
              : `opacity-0 scale-95 pointer-events-none ${
                  openLeft ? 'translate-x-2' : '-translate-x-2'
                }`
          }
        `}
      >
        {/* User chip */}
        <div className="px-3.5 pt-1.5 pb-2.5 border-b border-[var(--border)]/80 mb-1.5">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-[#4ADE80] border border-emerald-500/30 flex items-center justify-center text-[10px] font-mono font-bold flex-shrink-0">
              {userName[0]}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono font-bold text-[var(--text)] tracking-wider truncate">
                {userName}
              </div>
              <div className="text-[9px] font-mono text-[var(--muted)] tracking-widest uppercase">
                Aabit
              </div>
            </div>
          </div>
        </div>

        {/* Nav items */}
        <div className="px-2 flex flex-col gap-0.5">
          {navItems.map(({ path, icon: Icon, label }) => {
            const active = isActive(path);
            const showTaskDot = Boolean(gate?.locked && path === '/tasks');
            const showSecDot = Boolean(isLegacyOrUnverified && path === '/settings');
            return (
              <button
                key={path}
                type="button"
                role="menuitem"
                tabIndex={expanded ? 0 : -1}
                onClick={() => {
                  navigate(path);
                  setExpanded(false);
                }}
                className={`group w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-mono transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-[var(--well)] text-[var(--text)] font-bold border border-[var(--border)] shadow-sm'
                    : 'text-[var(--muted)] border border-transparent hover:text-[var(--text)] hover:bg-[var(--well)]/60 hover:translate-x-0.5'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    size={14}
                    className={`flex-shrink-0 transition-transform duration-150 ${
                      active ? 'text-[#4ADE80]' : 'group-hover:scale-110'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </span>
                {(showTaskDot || showSecDot) && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                      showTaskDot ? 'bg-[#FF471A] animate-pulse' : 'bg-[#FACC15]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Global Focus Fullscreen toggle */}
        <div className="mt-1.5 pt-1.5 px-2 border-t border-[var(--border)]/80">
          <button
            type="button"
            role="menuitem"
            tabIndex={expanded ? 0 : -1}
            aria-pressed={focusMode}
            aria-label={focusMode ? 'Exit focus fullscreen mode' : 'Enter focus fullscreen mode'}
            onClick={() => {
              onToggleFocusMode();
              setExpanded(false);
            }}
            className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-mono transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80]/60 ${
              focusMode
                ? 'bg-[var(--well)] text-[#4ADE80] font-bold border border-[var(--border)] shadow-sm'
                : 'text-[var(--muted)] border border-transparent hover:text-[var(--text)] hover:bg-[var(--well)]/60'
            }`}
          >
            {focusMode ? (
              <Minimize2 size={14} className="flex-shrink-0" />
            ) : (
              <Maximize2 size={14} className="flex-shrink-0 transition-transform duration-150 group-hover:scale-110" />
            )}
            <span className="truncate">{focusMode ? 'Exit Focus' : 'Focus Mode'}</span>
          </button>
        </div>
      </div>

      {/* ── Draggable glass toggle button with icon morph ──────────────────── */}
      <button
        type="button"
        aria-label={expanded ? 'Close menu' : 'Open menu'}
        aria-expanded={expanded}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        style={{
          touchAction: 'none',
          width: BTN_SIZE,
          height: BTN_SIZE,
          cursor: isDragging ? 'grabbing' : 'grab',
        }}
        className={`
          relative rounded-full flex items-center justify-center
          border backdrop-blur-xl select-none
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80]/60
          transition-all duration-200
          ${
            isDragging
              ? 'scale-110 shadow-[0_14px_32px_rgba(0,0,0,0.55)] bg-[var(--well)] border-[var(--muted)] text-[var(--text)] opacity-100'
              : expanded
              ? 'scale-100 shadow-[0_12px_28px_rgba(0,0,0,0.45)] bg-[var(--well)] border-[var(--border)] text-[var(--text)] opacity-100'
              : 'scale-100 shadow-[0_8px_24px_rgba(0,0,0,0.38)] bg-[var(--surface)]/85 border-[var(--border)] text-[var(--muted)] opacity-85 hover:opacity-100 hover:scale-105 hover:text-[var(--text)] hover:border-[var(--muted)]'
          }
          ${redAlert && !expanded ? 'ring-1 ring-[#FF471A]/70' : ''}
        `}
        title="Menu (drag to move, snaps to edge)"
      >
        <Menu
          size={17}
          className={`absolute transition-all duration-200 ${
            expanded ? 'opacity-0 rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100'
          }`}
        />
        <X
          size={17}
          className={`absolute transition-all duration-200 ${
            expanded ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-50'
          }`}
        />
        {showCollapsedDot && (
          <span
            className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[var(--surface)] ${
              redAlert ? 'bg-[#FF471A] animate-pulse' : 'bg-[#FACC15]'
            }`}
          />
        )}
      </button>
    </div>
  );
};

// ─── Layout ───────────────────────────────────────────────────────────────────
export const MainLayout = () => {
  const [gate, setGate] = useState<TaskGateStatus | null>(null);
  const [noExcuse, setNoExcuse] = useState<NoExcuseStatusResponse | null>(null);
  const [userName, setUserName] = useState('USER');
  const [isLegacyOrUnverified, setIsLegacyOrUnverified] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const dockExpandedRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleDockExpandedChange = useCallback((open: boolean) => {
    dockExpandedRef.current = open;
  }, []);

  const toggleFocusMode = useCallback(() => {
    setFocusMode((prev) => !prev);
  }, []);

  // Exit Focus Mode on Escape only when no modal/drawer/dock menu handles it first
  useEffect(() => {
    if (!focusMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
      if (dockExpandedRef.current) return;
      setFocusMode(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode]);

  useEffect(() => {
    const syncProfile = () => {
      const cached = localStorage.getItem('aabit_user_profile');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed?.name) setUserName(parsed.name.split(' ')[0].toUpperCase());
          setIsLegacyOrUnverified(
            parsed?.loginMethod === 'LEGACY_PASSWORD' || parsed?.emailVerified === false
          );
        } catch {}
      }
    };
    syncProfile();
    window.addEventListener('aabit-profile-updated', syncProfile);
    return () => window.removeEventListener('aabit-profile-updated', syncProfile);
  }, []);

  useEffect(() => {
    let active = true;
    const checkGate = () => {
      tasksApi
        .getGateStatus()
        .then((g) => {
          if (active) setGate(g);
        })
        .catch(() => {});
    };
    const checkNoExcuse = () => {
      trackerApi
        .getNoExcuseStatus()
        .then((res) => {
          if (active) setNoExcuse(res);
        })
        .catch(() => {});
    };

    checkGate();
    checkNoExcuse();

    const onGateUpdate = (e: Event) => {
      const custom = e as CustomEvent<TaskGateStatus>;
      if (custom.detail) setGate(custom.detail);
    };
    const onNoExcuseUpdate = () => checkNoExcuse();
    window.addEventListener('aabit-gate-updated', onGateUpdate);
    window.addEventListener('aabit-no-excuse-updated', onNoExcuseUpdate);
    const interval = setInterval(() => {
      checkGate();
      checkNoExcuse();
    }, 30000);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('aabit-gate-updated', onGateUpdate);
      window.removeEventListener('aabit-no-excuse-updated', onNoExcuseUpdate);
    };
  }, [location.pathname]);

  const taskWarn = Boolean(gate?.locked);
  const habitWarn = Boolean(noExcuse?.redWarning);
  const redAlert = taskWarn || habitWarn;
  const showRedAlert = redAlert && !focusMode;
  const isTimelineRoute = location.pathname === '/timeline';

  const containerClass = isTimelineRoute
    ? 'w-full max-w-none px-0 py-0'
    : focusMode
    ? 'w-full max-w-none px-4 py-4'
    : 'w-full max-w-7xl mx-auto px-2 sm:px-4 md:px-6 py-4 md:py-6';

  return (
    <div
      className={`min-h-screen font-sans selection:bg-[#252933] selection:text-white transition-colors duration-300 ${
        showRedAlert ? 'aabit-red-alert' : ''
      } ${focusMode ? 'aabit-focus-mode' : ''}`}
    >
      <FloatingDock
        gate={gate}
        redAlert={showRedAlert}
        isLegacyOrUnverified={isLegacyOrUnverified}
        userName={userName}
        focusMode={focusMode}
        onToggleFocusMode={toggleFocusMode}
        onExpandedChange={handleDockExpandedChange}
      />

      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          aria-label="Exit focus fullscreen mode (Escape)"
          className="fixed top-3 right-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 px-3.5 py-1.5 font-mono text-[10px] font-bold tracking-wider uppercase text-[var(--text)] backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.45)] hover:bg-[var(--well)] hover:border-[var(--muted)] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80]/60"
        >
          <Minimize2 size={12} className="text-[#4ADE80]" />
          <span>EXIT FOCUS (ESC)</span>
        </button>
      )}

      <div className={containerClass}>
        {showRedAlert && (
          <div
            className={`${
              isTimelineRoute ? 'mx-2 sm:mx-4 md:mx-6 mt-4 mb-2' : 'mb-4'
            } rounded-lg border border-[#FF471A]/70 bg-[#2A0D10]/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_0_24px_rgba(255,71,26,0.2)]`}
          >
            <div className="flex items-start sm:items-center gap-2.5 text-xs">
              <AlertTriangle size={15} className="text-[#FF6B47] flex-shrink-0 mt-0.5 sm:mt-0" />
              <div className="space-y-0.5">
                {taskWarn && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-[#FF6B47] tracking-wider uppercase">
                      Red Warning
                    </span>
                    <span className="text-[#FFD4CC]">{gate?.message}</span>
                  </div>
                )}
                {habitWarn && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-[#FF6B47] tracking-wider uppercase">
                      No-Excuse Streak Broken
                    </span>
                    <span className="text-[#FFD4CC]">
                      {noExcuse?.brokenHabits.join(', ')} — Complete today on Tracker to restore normal theme.
                    </span>
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {taskWarn && location.pathname !== '/tasks' && (
                <button
                  onClick={() => navigate('/tasks')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#FF471A] text-white font-mono text-[10px] font-bold uppercase cursor-pointer"
                >
                  Tasks <ArrowUpRight size={12} />
                </button>
              )}
              {habitWarn && location.pathname !== '/' && location.pathname !== '/tracker' && (
                <button
                  onClick={() => navigate('/')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#FF471A] text-white font-mono text-[10px] font-bold uppercase cursor-pointer"
                >
                  Tracker <ArrowUpRight size={12} />
                </button>
              )}
            </div>
          </div>
        )}
        <main className="w-full animate-in fade-in slide-in-from-bottom-2 duration-300">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
