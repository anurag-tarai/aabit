import { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Activity,
  Settings,
  Menu,
  X,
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

// ─── Layout ───────────────────────────────────────────────────────────────────
export const MainLayout = () => {
  const [gate, setGate] = useState<TaskGateStatus | null>(null);
  const [noExcuse, setNoExcuse] = useState<NoExcuseStatusResponse | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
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

  const navItems = [
    { path: '/', icon: CheckSquare, label: 'Tracker' },
    { path: '/tasks', icon: ListTodo, label: 'Tasks' },
    { path: '/roadmaps', icon: Compass, label: 'Roadmaps' },
    { path: '/journal', icon: Activity, label: 'Journal' },
    { path: '/settings', icon: Settings, label: 'Settings' },
  ];

  const isActive = (path: string) =>
    path === '/'
      ? location.pathname === '/' || location.pathname === '/tracker'
      : location.pathname === path;

  const taskWarn = Boolean(gate?.locked);
  const habitWarn = Boolean(noExcuse?.redWarning);
  const redAlert = taskWarn || habitWarn;

  return (
    <div
      className={`min-h-screen font-sans selection:bg-[#252933] selection:text-white transition-colors duration-300 ${
        redAlert ? 'aabit-red-alert' : ''
      }`}
    >
      {/* Top Navigation Bar (non-overlapping across all viewports) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/90 backdrop-blur-md">
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-5 h-13 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-2.5 py-1 rounded dial-well font-mono font-extrabold text-xs tracking-widest flex items-center gap-2 cursor-pointer"
            >
              <span>AABIT</span>
              {redAlert && <span className="w-1.5 h-1.5 rounded-full bg-[#FF471A]" />}
            </button>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map(({ path, icon: Icon, label }) => {
                const active = isActive(path);
                const showTaskDot = taskWarn && path === '/tasks';
                const showSecDot = isLegacyOrUnverified && path === '/settings';
                return (
                  <button
                    key={path}
                    type="button"
                    onClick={() => navigate(path)}
                    className={`nav-tab px-3 py-1.5 rounded-md text-xs font-mono font-bold uppercase inline-flex items-center gap-1.5 cursor-pointer ${
                      active ? 'active' : ''
                    }`}
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                    {(showTaskDot || showSecDot) && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          showTaskDot ? 'bg-[#FF471A]' : 'bg-[#FACC15]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-md dial-well text-xs font-mono cursor-pointer hover:border-[var(--muted)]"
            >
              <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-[#4ADE80] flex items-center justify-center text-[10px] font-bold">
                {userName[0]}
              </span>
              <span className="text-[var(--muted)] max-w-[100px] truncate">{userName}</span>
            </button>

            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden pd-pusher p-2"
            >
              {mobileOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2 flex flex-col gap-1">
            {navItems.map(({ path, icon: Icon, label }) => (
              <button
                key={path}
                type="button"
                onClick={() => {
                  navigate(path);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-mono font-bold uppercase ${
                  isActive(path)
                    ? 'bg-[var(--well)] text-[var(--text)] border border-[var(--border)]'
                    : 'text-[var(--muted)]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon size={13} />
                  <span>{label}</span>
                </span>
                {taskWarn && path === '/tasks' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF471A]" />
                )}
              </button>
            ))}
          </div>
        )}
      </header>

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
