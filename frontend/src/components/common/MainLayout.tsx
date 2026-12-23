import { useState, useEffect, useRef, useCallback } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Activity,
  Settings,
  Menu,
  CheckSquare,
  Compass,
  ListTodo,
  AlertTriangle,
  ArrowUpRight,
} from 'lucide-react';
import {
  tasksApi,
  trackerApi,
  type NoExcuseStatusResponse,
  type TaskGateStatus,
} from '../../api/v2Api';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Position {
  x: number;
  y: number;
}

const STORAGE_KEY = 'aabit_dock_position';
const DEFAULT_POS: Position = {
  x: typeof window !== 'undefined' ? window.innerWidth - 64 : 300,
  y: typeof window !== 'undefined' ? window.innerHeight / 2 : 300,
};

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function loadPosition(): Position {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Position;
      return {
        x: clamp(p.x, 0, window.innerWidth - 48),
        y: clamp(p.y, 0, window.innerHeight - 48),
      };
    }
  } catch {}
  return DEFAULT_POS;
}

// ─── Floating Dock ────────────────────────────────────────────────────────────
const FloatingDock = ({
  gate,
  isLegacyOrUnverified,
  userName,
}: {
  gate: TaskGateStatus | null;
  isLegacyOrUnverified: boolean;
  userName: string;
}) => {
  const [pos, setPos] = useState<Position>(loadPosition);
  const [expanded, setExpanded] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Drag state — stored in refs so pointer handlers don't need re-creation
  const dragging = useRef(false);
  const dragOffset = useRef<Position>({ x: 0, y: 0 });
  const hasMoved = useRef(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close panel on outside click/tap
  useEffect(() => {
    const handler = (e: MouseEvent | TouchEvent) => {
      const target = e instanceof TouchEvent ? e.touches[0]?.target : e.target;
      if (dockRef.current && !dockRef.current.contains(target as Node)) {
        setExpanded(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, []);

  // Re-clamp position on window resize
  useEffect(() => {
    const handleResize = () => {
      setPos((p) => {
        const nextPos = {
          x: clamp(p.x, 0, window.innerWidth - 48),
          y: clamp(p.y, 0, window.innerHeight - 48),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPos));
        return nextPos;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // ── Pointer drag handlers ──────────────────────────────────────────────────
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button > 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragging.current = true;
      hasMoved.current = false;
      dragOffset.current = {
        x: e.clientX - pos.x,
        y: e.clientY - pos.y,
      };
    },
    [pos]
  );

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging.current) return;
    hasMoved.current = true;
    const nextX = clamp(e.clientX - dragOffset.current.x, 0, window.innerWidth - 48);
    const nextY = clamp(e.clientY - dragOffset.current.y, 0, window.innerHeight - 48);
    setPos({ x: nextX, y: nextY });
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    const nextPos: Position = {
      x: clamp(e.clientX - dragOffset.current.x, 0, window.innerWidth - 48),
      y: clamp(e.clientY - dragOffset.current.y, 0, window.innerHeight - 48),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPos));

    if (!hasMoved.current) {
      setExpanded((v) => !v);
    }
  }, []);

  const isActive = (path: string) =>
    path === '/'
      ? location.pathname === '/' || location.pathname === '/tracker'
      : location.pathname === path;

  const navItems = [
    { path: '/', icon: CheckSquare, label: 'Tracker' },
    { path: '/tasks', icon: ListTodo, label: 'Tasks' },
    { path: '/roadmaps', icon: Compass, label: 'Roadmaps' },
    { path: '/journal', icon: Activity, label: 'Journal' },
    { path: '/settings', icon: Settings, label: 'Settings' },
  ];

  const openLeft = pos.x > window.innerWidth / 2;

  return (
    <div ref={dockRef} style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 9999 }}>
      {/* ── Expanded nav panel ─────────────────────────────────────────────── */}
      {expanded && (
        <div
          ref={panelRef}
          style={{ [openLeft ? 'right' : 'left']: 52 }}
          className="
            absolute top-1/2 -translate-y-1/2
            flex flex-col gap-0.5
            bg-neutral-950 border border-neutral-800
            rounded-xl shadow-2xl shadow-black/60 backdrop-blur-md
            py-2 w-44 animate-in fade-in zoom-in-95 duration-150 origin-left max-w-[calc(100vw-64px)]
          "
        >
          {/* User chip */}
          <div className="px-4 pt-2 pb-2 border-b border-neutral-800 mb-1">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-emerald-600 flex items-center justify-center text-[10px] font-bold text-black flex-shrink-0">
                {userName[0]}
              </div>
              <span className="text-xs font-semibold text-neutral-300 tracking-wide truncate">
                {userName}
              </span>
            </div>
          </div>

          {/* Nav items */}
          <div className="px-2">
            {navItems.map(({ path, icon: Icon, label }) => {
              const showTaskDot = Boolean(gate?.locked && path === '/tasks');
              const showSecDot = Boolean(isLegacyOrUnverified && path === '/settings');
              return (
                <button
                  key={path}
                  type="button"
                  onClick={() => {
                    navigate(path);
                    setExpanded(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors mb-0.5 cursor-pointer ${
                    isActive(path)
                      ? 'bg-neutral-800 text-white font-semibold'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon size={13} className="flex-shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  {(showTaskDot || showSecDot) && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                        showTaskDot ? 'bg-[#FF471A]' : 'bg-[#FACC15]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Draggable toggle button ─────────────────────────────────────────── */}
      <button
        type="button"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{ touchAction: 'none', cursor: dragging.current ? 'grabbing' : 'grab' }}
        className={`
          w-12 h-12 rounded-full flex items-center justify-center
          border shadow-lg shadow-black/50 transition-colors duration-150 select-none
          ${
            expanded
              ? 'bg-neutral-800 border-neutral-600 text-white'
              : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-600'
          }
        `}
        title="Menu (drag to move)"
      >
        <Menu size={16} />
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
  const navigate = useNavigate();
  const location = useLocation();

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

  return (
    <div
      className={`min-h-screen font-sans selection:bg-[#252933] selection:text-white transition-colors duration-300 ${
        redAlert ? 'aabit-red-alert' : ''
      }`}
    >
      <FloatingDock
        gate={gate}
        isLegacyOrUnverified={isLegacyOrUnverified}
        userName={userName}
      />
      <div className="w-full max-w-7xl mx-auto px-2 sm:px-4 md:px-6 py-4 md:py-6">
        {redAlert && (
          <div className="mb-4 rounded-lg border border-[#FF471A]/70 bg-[#2A0D10]/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_0_24px_rgba(255,71,26,0.2)]">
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
