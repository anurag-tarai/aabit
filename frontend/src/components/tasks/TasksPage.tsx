import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import {
  tasksApi,
  type TaskCategory,
  type TaskGateStatus,
  type TaskItem,
  type TaskPriority,
  type TasksDashboardResponse,
} from '../../api/v2Api';
import { showErrorToast } from '../../utils/toast';
import { CustomDatePicker } from '../common/CustomDatePicker';
import { CircularClockPicker } from '../sprints/CircularClockPicker';

const CAT_COLORS = ['#4ADE80', '#60A5FA', '#C084FC', '#F472B6', '#FB923C', '#2DD4BF'];
const PAUSE_REASONS = ['Break', 'Interrupted', 'Blocked', 'Context switch'];

const PRI_META: Record<TaskPriority, { label: string; stripe: string; chip: string }> = {
  HIGH: {
    label: 'HIGH',
    stripe: '#FF471A',
    chip: 'bg-[#FF471A]/15 border border-[#FF471A]/50 text-[#FF6B47]',
  },
  MEDIUM: {
    label: 'MEDIUM',
    stripe: '#FACC15',
    chip: 'bg-[#FACC15]/12 border border-[#FACC15]/45 text-[#FACC15]',
  },
  LOW: {
    label: 'LOW',
    stripe: '#94A3B8',
    chip: 'bg-[#94A3B8]/12 border border-[#94A3B8]/35 text-[#94A3B8]',
  },
};

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) return `${m}:${String(r).padStart(2, '0')}`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

function fmtDurationMs(ms: number): string {
  const a = Math.abs(ms);
  const h = Math.floor(a / 3600000);
  const m = Math.floor((a % 3600000) / 60000);
  if (h >= 48) return `${Math.round(h / 24)}d`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function toLocalDateAndTime(ms: number): { date: string; time: string } {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function fmt12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '12:00').split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

function liveFocusSeconds(t: TaskItem, nowMs: number): number {
  let base = t.spentSeconds || 0;
  if (t.status === 'IN_PROGRESS' && !t.isPaused && t.activeSessionStart) {
    base += Math.max(0, Math.floor((nowMs - new Date(t.activeSessionStart).getTime()) / 1000));
  }
  return base;
}

function liveExtraSeconds(t: TaskItem, nowMs: number): number {
  let base = t.extraSeconds || 0;
  if (t.status === 'IN_PROGRESS' && t.isPaused && t.pauseStartedAt) {
    base += Math.max(0, Math.floor((nowMs - new Date(t.pauseStartedAt).getTime()) / 1000));
  }
  return base;
}

export const TasksPage = () => {
  const [data, setData] = useState<TasksDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [tab, setTab] = useState<'queue' | 'log'>('queue');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);

  // Modals
  const [showAdd, setShowAdd] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [showCat, setShowCat] = useState(false);
  const [showComplete, setShowComplete] = useState(false);
  const [busy, setBusy] = useState(false);

  // New Task form
  const [tTitle, setTTitle] = useState('');
  const [tCat, setTCat] = useState('');
  const [tEst, setTEst] = useState(45);
  const [tPri, setTPri] = useState<TaskPriority>('MEDIUM');
  const [tDueDate, setTDueDate] = useState(() => toLocalDateAndTime(Date.now() + 24 * 3600000).date);
  const [tDueTime, setTDueTime] = useState(() => toLocalDateAndTime(Date.now() + 24 * 3600000).time);
  const [tAllowReschedule, setTAllowReschedule] = useState(false);
  const [showClockPicker, setShowClockPicker] = useState(false);

  // New Category form
  const [cName, setCName] = useState('');
  const [cColor, setCColor] = useState(CAT_COLORS[0]);

  // Complete modal note
  const [doneNote, setDoneNote] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await tasksApi.getDashboard();
      setData(res);
      if (res.serverNow) {
        setClockOffsetMs(new Date(res.serverNow).getTime() - Date.now());
      }
      window.dispatchEvent(new CustomEvent('aabit-gate-updated', { detail: res.gate }));
    } catch {
      // global interceptor handles toast
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 1-second live timer tick
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now() + clockOffsetMs);
    }, 1000);
    return () => clearInterval(id);
  }, [clockOffsetMs]);

  // Periodic refresh every 30s to catch newly crossed deadlines
  useEffect(() => {
    const id = setInterval(() => {
      load();
    }, 30000);
    return () => clearInterval(id);
  }, [load]);

  const categories: TaskCategory[] = data?.categories ?? [];
  const tasks: TaskItem[] = data?.tasks ?? [];
  const gate: TaskGateStatus | null = data?.gate ?? null;

  const runningTask = useMemo(
    () => tasks.find((t) => t.status === 'IN_PROGRESS') ?? null,
    [tasks]
  );

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'DONE'),
    [tasks]
  );

  const filteredTasks = useMemo(
    () => tasks.filter((t) => selectedCat === 'all' || t.categoryId === selectedCat),
    [tasks, selectedCat]
  );

  const openTasks = useMemo(
    () => filteredTasks.filter((t) => t.status !== 'DONE'),
    [filteredTasks]
  );

  const doneTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => t.status === 'DONE')
        .sort((a, b) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime()),
    [filteredTasks]
  );

  const openGroups = useMemo(() => {
    const groups: Array<{ label: string; isOverdue: boolean; items: TaskItem[] }> = [];
    const overdue: TaskItem[] = [];
    const due24: TaskItem[] = [];
    const upcoming: TaskItem[] = [];
    for (const t of openTasks) {
      const dueMs = new Date(t.deadline).getTime();
      if (dueMs < nowMs) overdue.push(t);
      else if (dueMs - nowMs < 24 * 3600000) due24.push(t);
      else upcoming.push(t);
    }
    if (overdue.length) groups.push({ label: 'OVERDUE', isOverdue: true, items: overdue });
    if (due24.length) groups.push({ label: 'DUE WITHIN 24H', isOverdue: false, items: due24 });
    if (upcoming.length) groups.push({ label: 'UPCOMING', isOverdue: false, items: upcoming });
    return groups;
  }, [openTasks, nowMs]);

  const openNewTaskModal = () => {
    if (!categories.length) {
      showErrorToast('Create a category first.');
      setShowCat(true);
      return;
    }
    setEditingTask(null);
    setTTitle('');
    setTCat(selectedCat !== 'all' ? selectedCat : categories[0].id);
    setTEst(45);
    setTPri('MEDIUM');
    const nextDue = toLocalDateAndTime(Date.now() + 24 * 3600000);
    setTDueDate(nextDue.date);
    setTDueTime(nextDue.time);
    setTAllowReschedule(false);
    setShowAdd(true);
  };

  const openEditTaskModal = (task: TaskItem) => {
    setEditingTask(task);
    setTTitle(task.title);
    setTCat(task.categoryId);
    setTEst(task.estimatedMinutes);
    setTPri(task.priority);
    const due = toLocalDateAndTime(new Date(task.deadline).getTime());
    setTDueDate(due.date);
    setTDueTime(due.time);
    setTAllowReschedule(task.allowReschedule);
    setShowAdd(true);
  };

  const handleCreateCategory = async () => {
    if (!cName.trim() || busy) return;
    setBusy(true);
    try {
      const created = await tasksApi.createCategory({ name: cName.trim(), color: cColor });
      setShowCat(false);
      setCName('');
      setSelectedCat(created.id);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await tasksApi.deleteCategory(catId);
      if (selectedCat === catId) setSelectedCat('all');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTask = async () => {
    if (!tTitle.trim() || !tCat || !tDueDate || !tDueTime || busy) return;
    setBusy(true);
    try {
      const payload = {
        categoryId: tCat,
        title: tTitle.trim(),
        priority: tPri,
        deadline: new Date(`${tDueDate}T${tDueTime}:00`).toISOString(),
        estimatedMinutes: Math.max(1, Number(tEst) || 30),
      };
      if (editingTask) {
        await tasksApi.updateTask(editingTask.id, payload);
      } else {
        await tasksApi.createTask({ ...payload, allowReschedule: tAllowReschedule });
      }
      setShowAdd(false);
      setEditingTask(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleAddSubtask = async (taskId: string, title: string) => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      await tasksApi.addSubtask(taskId, title.trim());
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSubtask = async (subtaskId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await tasksApi.toggleSubtask(subtaskId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await tasksApi.deleteSubtask(subtaskId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async (taskId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await tasksApi.startTask(taskId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handlePause = async (reason?: string) => {
    if (!runningTask || busy) return;
    setBusy(true);
    try {
      await tasksApi.pauseTask(runningTask.id, reason);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleResume = async () => {
    if (!runningTask || busy) return;
    setBusy(true);
    try {
      await tasksApi.resumeTask(runningTask.id);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handlePark = async () => {
    if (!runningTask || busy) return;
    setBusy(true);
    try {
      await tasksApi.parkTask(runningTask.id);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmComplete = async () => {
    if (!runningTask || busy) return;
    setBusy(true);
    try {
      await tasksApi.completeTask(runningTask.id, doneNote);
      setShowComplete(false);
      setDoneNote('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await tasksApi.deleteTask(taskId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const pendingMedCount = pendingTasks.filter((t) => t.priority === 'MEDIUM').length;
  const pendingLowCount = pendingTasks.filter((t) => t.priority === 'LOW').length;
  const openHighCount = pendingTasks.filter((t) => t.priority === 'HIGH').length;
  const overdueHighCount = pendingTasks.filter(
    (t) => t.priority === 'HIGH' && new Date(t.deadline).getTime() < nowMs
  ).length;

  const addWarning = useMemo(() => {
    if (tPri === 'HIGH') return 'Miss this deadline and Aabit locks until every overdue HIGH task is finished.';
    if (tPri === 'MEDIUM' && pendingMedCount + 1 > 5) {
      return `This makes ${pendingMedCount + 1} medium pending (> 5) — you will owe 2 medium completions.`;
    }
    if (tPri === 'LOW' && pendingLowCount + 1 > 10) {
      return `This makes ${pendingLowCount + 1} low pending (> 10) — you will owe 2 low completions.`;
    }
    return null;
  }, [tPri, pendingMedCount, pendingLowCount]);

  if (loading && !data) {
    return (
      <div className="pd-pod p-8 text-center font-mono text-xs text-[#8B92A0]">
        Loading Tasks module...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Gate Banner */}
      <GateBanner gate={gate} />

      <div className="grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)_320px] gap-4 items-start">
        {/* Left Sidebar: Gate Meters + Categories */}
        <aside className="space-y-4 lg:sticky lg:top-6">
          <div className="pd-pod p-3.5 space-y-3">
            <div className="font-mono text-[10px] font-bold tracking-widest text-[#8B92A0]">
              GATE METERS
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="px-1.5 rounded font-mono text-[10px] font-bold bg-[#FF471A]/15 border border-[#FF471A]/50 text-[#FF6B47]">
                  HIGH
                </span>
                <span className={`font-mono ${overdueHighCount ? 'text-[#FF6B47] font-bold' : 'text-[#8B92A0]'}`}>
                  {overdueHighCount} overdue / {openHighCount} open
                </span>
              </div>
              <div className="text-[10px] text-[#5B6272] mt-1">Any overdue → full lock</div>
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="px-1.5 rounded font-mono text-[10px] font-bold bg-[#FACC15]/12 border border-[#FACC15]/45 text-[#FACC15]">
                  MED
                </span>
                <span className={`font-mono ${pendingMedCount > 5 ? 'text-[#FF6B47] font-bold' : 'text-[#8B92A0]'}`}>
                  {pendingMedCount} / 5
                </span>
              </div>
              <div className="flex gap-[3px] mt-1.5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <span
                    key={i}
                    className="h-2 rounded-[2px] flex-1"
                    style={{
                      background:
                        i < Math.min(pendingMedCount, 6)
                          ? pendingMedCount > 5
                            ? '#FF471A'
                            : '#FACC15'
                          : '#2A2F3A',
                    }}
                  />
                ))}
              </div>
              <div className="text-[10px] text-[#5B6272] mt-1">Over 5 → finish 2</div>
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="px-1.5 rounded font-mono text-[10px] font-bold bg-[#94A3B8]/12 border border-[#94A3B8]/35 text-[#94A3B8]">
                  LOW
                </span>
                <span className={`font-mono ${pendingLowCount > 10 ? 'text-[#FF6B47] font-bold' : 'text-[#8B92A0]'}`}>
                  {pendingLowCount} / 10
                </span>
              </div>
              <div className="flex gap-[2px] mt-1.5">
                {Array.from({ length: 11 }).map((_, i) => (
                  <span
                    key={i}
                    className="h-2 rounded-[2px] flex-1"
                    style={{
                      background:
                        i < Math.min(pendingLowCount, 11)
                          ? pendingLowCount > 10
                            ? '#FF471A'
                            : '#94A3B8'
                          : '#2A2F3A',
                    }}
                  />
                ))}
              </div>
              <div className="text-[10px] text-[#5B6272] mt-1">Over 10 → finish 2</div>
            </div>
          </div>

          {/* Categories */}
          <div className="pd-pod p-3 space-y-1">
            <div className="flex justify-between items-center px-1 pb-1">
              <span className="font-mono text-[10px] font-bold tracking-widest text-[#8B92A0]">
                CATEGORIES
              </span>
              <button
                onClick={() => setShowCat(true)}
                className="pd-pusher px-2 py-0.5 rounded text-[10px] font-mono"
              >
                + New
              </button>
            </div>

            <CategoryRow
              active={selectedCat === 'all'}
              name="All tasks"
              color="#ECEFF4"
              done={tasks.filter((t) => t.status === 'DONE').length}
              total={tasks.length}
              onClick={() => setSelectedCat('all')}
            />

            {categories.map((c) => (
              <CategoryRow
                key={c.id}
                active={selectedCat === c.id}
                name={c.name}
                color={c.color}
                done={c.doneTasks}
                total={c.totalTasks}
                onClick={() => setSelectedCat(c.id)}
                onDelete={gate?.locked || c.totalTasks > 0 ? undefined : () => handleDeleteCategory(c.id)}
              />
            ))}
          </div>
        </aside>

        {/* Center: Queue & Done Log */}
        <section className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 bg-[#111318] p-1 rounded-md border border-[#252A34]">
              <button
                onClick={() => setTab('queue')}
                className={`nav-tab ${tab === 'queue' ? 'active' : ''} px-3 py-1.5 rounded text-xs font-mono font-bold uppercase`}
              >
                Queue · {openTasks.length}
              </button>
              <button
                onClick={() => setTab('log')}
                className={`nav-tab ${tab === 'log' ? 'active' : ''} px-3 py-1.5 rounded text-xs font-mono font-bold uppercase`}
              >
                Done log · {doneTasks.length}
              </button>
            </div>
            <button
              onClick={openNewTaskModal}
              className="pd-pusher-orange px-3.5 py-1.5 rounded text-xs font-mono font-bold uppercase"
            >
              + New task
            </button>
          </div>

          {tab === 'queue' ? (
            openGroups.length === 0 ? (
              <div className="pd-pod p-10 text-center text-sm text-[#8B92A0]">
                {categories.length === 0
                  ? 'Create a category on the left, then add your first task.'
                  : 'Nothing pending here. Add a task or pick another category.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {openGroups.map((g) => (
                  <div key={g.label} className="space-y-2">
                    <div
                      className={`font-mono text-[10px] font-bold tracking-widest pt-1 ${
                        g.isOverdue ? 'text-[#FF6B47]' : 'text-[#8B92A0]'
                      }`}
                    >
                      {g.label}
                    </div>
                    {g.items.map((t) => (
                      <TaskTicket
                        key={t.id}
                        task={t}
                        gate={gate}
                        nowMs={nowMs}
                        hasOtherRunning={Boolean(runningTask && runningTask.id !== t.id)}
                        onStart={() => handleStart(t.id)}
                        onEdit={() => openEditTaskModal(t)}
                        onDelete={() => handleDeleteTask(t.id)}
                        onAddSubtask={(title) => handleAddSubtask(t.id, title)}
                        onToggleSubtask={handleToggleSubtask}
                        onDeleteSubtask={handleDeleteSubtask}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )
          ) : (
            <DoneLog tasks={doneTasks} />
          )}
        </section>

        {/* Right: Focus Timer */}
        <aside className="lg:sticky lg:top-6">
          <FocusTimerPanel
            task={runningTask}
            gate={gate}
            nowMs={nowMs}
            busy={busy}
            onPause={handlePause}
            onResume={handleResume}
            onPark={handlePark}
            onToggleSubtask={handleToggleSubtask}
            onSubmitClick={() => {
              setDoneNote('');
              setShowComplete(true);
            }}
          />
        </aside>
      </div>

      {/* Add / Edit Task Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="pd-pod w-full max-w-lg p-5 space-y-3">
            <div className="flex justify-between items-center">
              <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#FF471A]">
                {editingTask ? 'Edit Task' : 'New Task'}
              </div>
              <button
                onClick={() => {
                  setShowAdd(false);
                  setEditingTask(null);
                }}
                className="pd-pusher px-2.5 py-1 rounded text-xs font-mono"
              >
                Close
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-mono text-[#8B92A0] mb-1">TITLE</label>
              <input
                autoFocus
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
                className="w-full dial-well px-3 py-2 text-sm text-[#ECEFF4] outline-none"
                placeholder="e.g. Learn Saga orchestration basics"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-[#8B92A0] mb-1">CATEGORY</label>
                <select
                  value={tCat}
                  onChange={(e) => setTCat(e.target.value)}
                  className="w-full dial-well px-3 py-2 text-sm text-[#ECEFF4] outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-[#8B92A0] mb-1">ESTIMATE (MIN)</label>
                <input
                  type="number"
                  min={1}
                  value={tEst}
                  onChange={(e) => setTEst(Number(e.target.value))}
                  className="w-full dial-well px-3 py-2 text-sm text-[#ECEFF4] outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-mono text-[#8B92A0] mb-1">PRIORITY</label>
              <div className="flex gap-2">
                {(['HIGH', 'MEDIUM', 'LOW'] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setTPri(p)}
                    className={`flex-1 px-3 py-2 rounded text-xs font-mono font-bold ${
                      tPri === p ? PRI_META[p].chip : 'pd-pusher'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-mono text-[#8B92A0] mb-1">DEADLINE</label>
              {(() => {
                const canEditDeadline = !editingTask || (editingTask.allowReschedule && !editingTask.overdue && !gate?.locked);
                return (
                  <>
                    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${!canEditDeadline ? 'opacity-50 pointer-events-none' : ''}`}>
                      <CustomDatePicker
                        value={tDueDate}
                        onChange={setTDueDate}
                        required
                      />
                      <button
                        type="button"
                        disabled={!canEditDeadline}
                        onClick={() => setShowClockPicker(true)}
                        className="flex items-center justify-between w-full p-2 bg-neutral-900 border border-neutral-800 rounded hover:border-[#FF471A]/60 transition-colors"
                      >
                        <span className="text-xs font-mono text-neutral-200">{fmt12h(tDueTime)}</span>
                        <Clock size={14} className="text-[#FF471A]" />
                      </button>
                    </div>
                    {canEditDeadline ? (
                      <div className="flex gap-1.5 mt-1.5 text-[10px] font-mono">
                        {[
                          ['+2h', 2],
                          ['Tomorrow', 24],
                          ['+3d', 72],
                          ['+1w', 168],
                        ].map(([lbl, hrs]) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() => {
                              const d = toLocalDateAndTime(Date.now() + Number(hrs) * 3600000);
                              setTDueDate(d.date);
                              setTDueTime(d.time);
                            }}
                            className="pd-pusher px-2 py-0.5 rounded"
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] font-mono text-[#FF6B47] mt-1">
                        🔒 Deadline locked ({!editingTask?.allowReschedule ? 'reschedule disabled for this task' : 'past deadline or system locked'}).
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
            {!editingTask && (
              <label className="flex items-center gap-2 text-xs font-mono text-[#C4C9D4] cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={tAllowReschedule}
                  onChange={(e) => setTAllowReschedule(e.target.checked)}
                  className="accent-[#4ADE80]"
                />
                Allow reschedule (before deadline &amp; before lock)
              </label>
            )}
            {addWarning && <div className="text-[11px] text-[#FACC15]">⚠ {addWarning}</div>}
            <div className="flex justify-end pt-1">
              <button
                disabled={busy}
                onClick={handleSaveTask}
                className="pd-pusher-orange px-4 py-1.5 rounded text-xs font-mono font-bold uppercase disabled:opacity-50"
              >
                {editingTask ? 'Save Changes' : 'Add Task'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Circular Clock Picker Modal */}
      {showClockPicker && (
        <CircularClockPicker
          initialTime={tDueTime}
          title="Select Deadline Time"
          onSave={(timeStr) => {
            setTDueTime(timeStr);
            setShowClockPicker(false);
          }}
          onClose={() => setShowClockPicker(false)}
        />
      )}

      {/* New Category Modal */}
      {showCat && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="pd-pod w-full max-w-sm p-5 space-y-3">
            <div className="flex justify-between items-center">
              <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#4ADE80]">
                New Category
              </div>
              <button onClick={() => setShowCat(false)} className="pd-pusher px-2.5 py-1 rounded text-xs font-mono">
                Close
              </button>
            </div>
            <input
              autoFocus
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              className="w-full dial-well px-3 py-2 text-sm text-[#ECEFF4] outline-none"
              placeholder="e.g. Interview Prep"
            />
            <div className="flex gap-2">
              {CAT_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setCColor(col)}
                  className="w-7 h-7 rounded border-2"
                  style={{
                    background: col,
                    borderColor: cColor === col ? '#FFFFFF' : 'transparent',
                  }}
                />
              ))}
            </div>
            <div className="flex justify-end">
              <button
                disabled={busy}
                onClick={handleCreateCategory}
                className="pd-pusher-orange px-4 py-1.5 rounded text-xs font-mono font-bold uppercase disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complete Task Modal */}
      {showComplete && runningTask && (
        <CompleteModal
          task={runningTask}
          nowMs={nowMs}
          note={doneNote}
          busy={busy}
          onChangeNote={setDoneNote}
          onCancel={() => setShowComplete(false)}
          onConfirm={handleConfirmComplete}
        />
      )}
    </div>
  );
};

/* ─── Subcomponents ────────────────────────────────────────────────────────── */

const GateBanner = ({ gate }: { gate: TaskGateStatus | null }) => {
  if (!gate || !gate.locked) {
    return (
      <div className="pd-pod px-4 py-2.5 flex items-center gap-3 text-xs">
        <span className="w-2 h-2 rounded-full bg-[#4ADE80]" />
        <span className="font-mono text-[#4ADE80] font-bold">ALL CLEAR</span>
        <span className="text-[#8B92A0]">
          No overdue high tasks · Medium ≤ 5 · Low ≤ 10. Aabit is fully unlocked.
        </span>
      </div>
    );
  }

  if (gate.gateType === 'HIGH_OVERDUE') {
    return (
      <div
        className="rounded-lg border border-[#FF471A]/60 bg-[#1B1E25] px-4 py-3 flex flex-wrap items-center gap-3"
        style={{
          backgroundImage:
            'repeating-linear-gradient(135deg, rgba(255,71,26,0.10) 0 8px, transparent 8px 16px)',
        }}
      >
        <div className="text-xl">🔒</div>
        <div className="flex-1 min-w-[220px]">
          <div className="font-mono text-xs font-extrabold tracking-widest text-[#FF6B47]">
            AABIT LOCKED · {gate.overdueHighCount} HIGH TASK{gate.overdueHighCount > 1 ? 'S' : ''} PAST DEADLINE
          </div>
          <div className="text-xs text-[#C4C9D4] mt-0.5">
            Tracker, Roadmaps &amp; Journal are locked. Finish every overdue high-priority task to unlock.
          </div>
        </div>
        <div className="font-mono text-xs text-[#FF6B47] font-bold">
          {gate.overdueHighCount} left
        </div>
      </div>
    );
  }

  const isMed = gate.gateType === 'MEDIUM_DEBT';
  const col = isMed ? '#FACC15' : '#94A3B8';
  const label = isMed ? 'MEDIUM' : 'LOW';
  const pend = isMed ? gate.pendingMediumCount : gate.pendingLowCount;
  const lim = isMed ? gate.mediumThreshold : gate.lowThreshold;

  return (
    <div
      className="rounded-lg border bg-[#1B1E25] px-4 py-3 flex flex-wrap items-center gap-3"
      style={{ borderColor: `${col}88` }}
    >
      <div className="text-xl">⛓</div>
      <div className="flex-1 min-w-[220px]">
        <div className="font-mono text-xs font-extrabold tracking-widest" style={{ color: col }}>
          {label} DEBT · {pend} PENDING (limit {lim})
        </div>
        <div className="text-xs text-[#C4C9D4] mt-0.5">
          Complete <b>{gate.requiredCompletions}</b> {label.toLowerCase()} tasks to unlock the rest of Aabit.
        </div>
      </div>
      <div className="flex gap-1.5">
        {Array.from({ length: gate.requiredCompletions }).map((_, i) => (
          <span
            key={i}
            className="w-7 h-2 rounded-sm"
            style={{ background: i < gate.completedInGate ? col : '#2A2F3A' }}
          />
        ))}
      </div>
      <div className="font-mono text-xs font-bold" style={{ color: col }}>
        {gate.completedInGate}/{gate.requiredCompletions}
      </div>
    </div>
  );
};

const CategoryRow = ({
  active,
  name,
  color,
  done,
  total,
  onClick,
  onDelete,
}: {
  active: boolean;
  name: string;
  color: string;
  done: number;
  total: number;
  onClick: () => void;
  onDelete?: () => void;
}) => (
  <div
    className={`group w-full px-2.5 py-2 rounded border transition-colors ${
      active ? 'bg-[#252933] border-[#3B4252]' : 'border-transparent hover:bg-[#1F232C]'
    }`}
  >
    <div className="flex items-center justify-between text-xs gap-2">
      <button onClick={onClick} className="flex items-center gap-2 truncate flex-1 text-left">
        <span className="w-2 h-2 rounded-sm flex-shrink-0" style={{ background: color }} />
        <span className="truncate">{name}</span>
      </button>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <span className="font-mono text-[10px] text-[#8B92A0]">
          {done}/{total}
        </span>
        {onDelete && (
          <button
            onClick={onDelete}
            title="Delete category"
            className="opacity-0 group-hover:opacity-100 text-[10px] font-mono text-[#5B6272] hover:text-[#FF6B47]"
          >
            ×
          </button>
        )}
      </div>
    </div>
    <div className="h-[3px] rounded bg-[#2A2F3A] mt-1.5 overflow-hidden">
      <div
        className="h-full transition-all"
        style={{ width: `${total ? (done / total) * 100 : 0}%`, background: color }}
      />
    </div>
  </div>
);

const TaskTicket = ({
  task,
  gate,
  nowMs,
  hasOtherRunning,
  onStart,
  onEdit,
  onDelete,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
}: {
  task: TaskItem;
  gate: TaskGateStatus | null;
  nowMs: number;
  hasOtherRunning: boolean;
  onStart: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddSubtask: (title: string) => void;
  onToggleSubtask: (subtaskId: string) => void;
  onDeleteSubtask: (subtaskId: string) => void;
}) => {
  const [subOpen, setSubOpen] = useState(false);
  const [subInput, setSubInput] = useState('');
  const dueMs = new Date(task.deadline).getTime();
  const leftMs = dueMs - nowMs;
  const overdue = leftMs < 0;
  const running = task.status === 'IN_PROGRESS';
  const allowed = task.allowedUnderGate && !hasOtherRunning;
  const mustDo = Boolean(gate?.locked && task.allowedUnderGate);
  const pri = PRI_META[task.priority];
  const focusSec = liveFocusSeconds(task, nowMs);
  const subs = task.subtasks || [];
  const subDone = subs.filter((s) => s.done).length;

  return (
    <div
      className={`relative bg-[#1B1E25] border rounded-lg flex items-stretch overflow-hidden transition-all ${
        gate?.locked && !task.allowedUnderGate ? 'opacity-40 grayscale-[60%]' : ''
      } ${
        overdue && task.priority === 'HIGH'
          ? 'border-[#FF471A]/65 shadow-[0_0_24px_rgba(255,71,26,0.12)]'
          : mustDo
          ? 'border-[#FACC15]/55 shadow-[0_0_22px_rgba(250,204,21,0.08)]'
          : 'border-[#2A2F3A]'
      }`}
    >
      <div className="w-1.5 flex-shrink-0" style={{ background: pri.stripe }} />
      <div className="flex-1 min-w-0 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <span className={`px-1.5 rounded font-mono text-[10px] font-bold ${pri.chip}`}>
            {pri.label}
          </span>
          <span className="flex items-center gap-1.5 text-[10px] font-mono text-[#8B92A0]">
            <span className="w-1.5 h-1.5 rounded-sm" style={{ background: task.categoryColor }} />
            {task.categoryName}
          </span>
          {mustDo && (
            <span className="text-[10px] font-mono font-bold text-[#FACC15]">
              ◆ COUNTS TOWARD UNLOCK
            </span>
          )}
        </div>
        <div className="text-sm font-semibold truncate">{task.title}</div>
        <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1 text-[11px] font-mono">
          {overdue ? (
            <span className="text-[#FF6B47] font-bold">overdue {fmtDurationMs(leftMs)}</span>
          ) : (
            <span className="text-[#8B92A0]">due in {fmtDurationMs(leftMs)}</span>
          )}
          <span className="text-[#8B92A0]">⏱ est {task.estimatedMinutes}m</span>
          {focusSec > 0 && <span className="text-[#60A5FA]">focused {fmtClock(focusSec)}</span>}
          <button
            type="button"
            onClick={() => setSubOpen((v) => !v)}
            className="text-[#8B92A0] hover:text-[#ECEFF4]"
          >
            {subs.length ? `☑ ${subDone}/${subs.length} subtasks` : '+ subtask'}
          </button>
        </div>

        {subOpen && (
          <div className="mt-2.5 pt-2 border-t border-[#262B35] space-y-1.5">
            {subs.map((s) => (
              <div key={s.id} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={s.done}
                  onChange={() => onToggleSubtask(s.id)}
                  className="accent-[#4ADE80] cursor-pointer"
                />
                <span className={`flex-1 truncate ${s.done ? 'line-through text-[#6E7685]' : 'text-[#ECEFF4]'}`}>
                  {s.title}
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteSubtask(s.id)}
                  className="text-[10px] font-mono text-[#5B6272] hover:text-[#FF6B47]"
                >
                  ×
                </button>
              </div>
            ))}
            <div className="flex gap-1.5 pt-0.5">
              <input
                value={subInput}
                onChange={(e) => setSubInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && subInput.trim()) {
                    onAddSubtask(subInput);
                    setSubInput('');
                  }
                }}
                placeholder="Add subtask..."
                className="flex-1 dial-well px-2 py-1 text-xs text-[#ECEFF4] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (subInput.trim()) {
                    onAddSubtask(subInput);
                    setSubInput('');
                  }
                }}
                className="pd-pusher px-2.5 py-1 rounded text-[10px] font-mono font-bold"
              >
                Add
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="w-[112px] border-l border-dashed border-[#323744] flex flex-col items-center justify-center gap-1.5 p-2 flex-shrink-0">
        {running ? (
          <span className="font-mono text-[10px] text-[#4ADE80] font-bold">● RUNNING</span>
        ) : (
          <button
            disabled={!allowed}
            onClick={onStart}
            className="pd-pusher-mint px-3 py-1.5 rounded text-[11px] font-mono font-bold uppercase w-full disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ▶ Start
          </button>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEdit}
            className="text-[10px] font-mono text-[#8B92A0] hover:text-[#ECEFF4]"
          >
            edit
          </button>
          {!running && !gate?.locked && (
            <button
              type="button"
              onClick={onDelete}
              className="text-[10px] font-mono text-[#5B6272] hover:text-[#FF6B47]"
            >
              delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const DoneLog = ({ tasks }: { tasks: TaskItem[] }) => {
  if (!tasks.length) {
    return (
      <div className="pd-pod p-10 text-center text-sm text-[#8B92A0]">
        No completed tasks yet.
      </div>
    );
  }
  const totalFocus = tasks.reduce((a, t) => a + (t.spentSeconds || 0), 0);
  const totalExtra = tasks.reduce((a, t) => a + (t.extraSeconds || 0), 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        {[
          ['COMPLETED', String(tasks.length), '#4ADE80'],
          ['FOCUS TIME', fmtClock(totalFocus), '#60A5FA'],
          ['EXTRA TIME', fmtClock(totalExtra), '#FB923C'],
        ].map(([lbl, val, col]) => (
          <div key={lbl} className="pd-pod p-3">
            <div className="font-mono text-[10px] text-[#8B92A0]">{lbl}</div>
            <div className="font-mono text-xl font-bold" style={{ color: col }}>
              {val}
            </div>
          </div>
        ))}
      </div>

      {tasks.map((t) => {
        const diff = (t.spentSeconds || 0) - t.estimatedMinutes * 60;
        const pri = PRI_META[t.priority];
        return (
          <div key={t.id} className="pd-pod px-4 py-3 flex items-center gap-3">
            <span className="w-1 self-stretch rounded" style={{ background: pri.stripe }} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate line-through decoration-[#5B6272]">
                {t.title}
              </div>
              <div className="text-[11px] font-mono text-[#8B92A0] mt-0.5 flex gap-3 flex-wrap">
                <span>{t.categoryName}</span>
                <span>est {t.estimatedMinutes}m</span>
                <span className="text-[#60A5FA]">focus {fmtClock(t.spentSeconds)}</span>
                <span className="text-[#FB923C]">extra {fmtClock(t.extraSeconds)}</span>
              </div>
              {t.note && (
                <div className="text-xs text-[#C4C9D4] mt-1 font-mono whitespace-pre-wrap">
                  {t.note}
                </div>
              )}
            </div>
            <div className="flex flex-col items-end gap-1 flex-shrink-0">
              <span
                className={`font-mono text-xs font-bold ${
                  diff > 0 ? 'text-[#FF6B47]' : 'text-[#4ADE80]'
                }`}
              >
                {diff > 0
                  ? `+${fmtClock(diff)} over est`
                  : `${fmtClock(Math.abs(diff))} under est`}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                  t.completedLate
                    ? 'bg-[#FF471A]/15 border border-[#FF471A]/45 text-[#FF6B47]'
                    : 'bg-[#4ADE80]/10 border border-[#4ADE80]/40 text-[#4ADE80]'
                }`}
              >
                {t.completedLate ? '⚠ LATE' : '✓ ON TIME'}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const FocusTimerPanel = ({
  task,
  gate,
  nowMs,
  busy,
  onPause,
  onResume,
  onPark,
  onToggleSubtask,
  onSubmitClick,
}: {
  task: TaskItem | null;
  gate: TaskGateStatus | null;
  nowMs: number;
  busy: boolean;
  onPause: (reason?: string) => void;
  onResume: () => void;
  onPark: () => void;
  onToggleSubtask: (subtaskId: string) => void;
  onSubmitClick: () => void;
}) => {
  if (!task) {
    return (
      <div className="pd-pod p-5 text-center space-y-2">
        <div className="font-mono text-[10px] font-bold tracking-widest text-[#8B92A0]">
          FOCUS TIMER
        </div>
        <div className="mx-auto w-28 h-28 rounded-full dial-well flex items-center justify-center font-mono text-2xl text-[#3B4252]">
          0:00
        </div>
        <div className="text-xs text-[#8B92A0]">
          Press ▶ Start on a task. Estimate runs as the ring; overtime and pauses are tracked separately.
        </div>
      </div>
    );
  }

  const estSec = task.estimatedMinutes * 60;
  const focusSec = liveFocusSeconds(task, nowMs);
  const extraSec = liveExtraSeconds(task, nowMs);
  const progress = Math.min(focusSec / estSec, 1);
  const otSec = Math.max(0, focusSec - estSec);
  const otProgress = Math.min(otSec / estSec, 1);
  const over = focusSec > estSec;
  const mustFinishTimer = Boolean(gate?.locked && focusSec < estSec);

  const r1 = 54;
  const c1 = 2 * Math.PI * r1;
  const r2 = 43;
  const c2 = 2 * Math.PI * r2;

  return (
    <div className="pd-pod p-4 space-y-3">
      <div className="flex justify-between items-center">
        <div
          className={`font-mono text-[10px] font-bold tracking-widest ${
            task.isPaused ? 'text-[#FB923C]' : 'text-[#4ADE80]'
          }`}
        >
          {task.isPaused ? '⏸ PAUSED — EXTRA TIME' : '● FOCUSING'}
        </div>
        <span className={`px-1.5 rounded font-mono text-[10px] font-bold ${PRI_META[task.priority].chip}`}>
          {task.priority}
        </span>
      </div>

      <div className="text-sm font-semibold leading-snug">{task.title}</div>

      <div className="relative mx-auto w-40 h-40">
        <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
          <circle cx="64" cy="64" r={r1} fill="none" stroke="#242933" strokeWidth="10" />
          <circle
            cx="64"
            cy="64"
            r={r1}
            fill="none"
            stroke="#4ADE80"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={c1}
            strokeDashoffset={c1 * (1 - progress)}
          />
          <circle
            cx="64"
            cy="64"
            r={r2}
            fill="none"
            stroke="#FF471A"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={c2}
            strokeDashoffset={c2 * (1 - otProgress)}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className={`font-mono text-3xl font-bold ${over ? 'text-[#FF6B47]' : ''}`}>
            {fmtClock(focusSec)}
          </div>
          <div className="font-mono text-[10px] text-[#8B92A0]">of {task.estimatedMinutes}m est</div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="dial-well p-2">
          <div className="font-mono text-[9px] text-[#8B92A0]">REMAINING</div>
          <div className="font-mono text-xs font-bold text-[#4ADE80]">
            {over ? '—' : fmtClock(estSec - focusSec)}
          </div>
        </div>
        <div className="dial-well p-2">
          <div className="font-mono text-[9px] text-[#8B92A0]">OVERTIME</div>
          <div className={`font-mono text-xs font-bold ${otSec ? 'text-[#FF6B47]' : 'text-[#5B6272]'}`}>
            {fmtClock(otSec)}
          </div>
        </div>
        <div className="dial-well p-2">
          <div className="font-mono text-[9px] text-[#8B92A0]">EXTRA</div>
          <div className="font-mono text-xs font-bold text-[#FB923C]">{fmtClock(extraSec)}</div>
        </div>
      </div>

      {!task.isPaused && (
        <div className="flex flex-wrap gap-1.5">
          {PAUSE_REASONS.map((r) => (
            <button
              key={r}
              disabled={busy}
              onClick={() => onPause(r)}
              className="px-2 py-0.5 rounded text-[10px] font-mono border border-[#323744] text-[#8B92A0] hover:border-[#FB923C] hover:text-[#FB923C]"
            >
              ⏸ {r}
            </button>
          ))}
        </div>
      )}

      {task.isPaused && task.pauseReason && (
        <div className="text-[11px] font-mono text-[#FB923C]">Reason: {task.pauseReason}</div>
      )}

      {(task.subtasks?.length ?? 0) > 0 && (
        <div className="dial-well p-2.5 space-y-1.5">
          <div className="font-mono text-[9px] text-[#8B92A0] uppercase">Subtasks</div>
          {task.subtasks.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={s.done}
                onChange={() => onToggleSubtask(s.id)}
                className="accent-[#4ADE80]"
              />
              <span className={s.done ? 'line-through text-[#6E7685]' : 'text-[#ECEFF4]'}>{s.title}</span>
            </label>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          disabled={busy}
          onClick={() => (task.isPaused ? onResume() : onPause())}
          className="pd-pusher px-3 py-2 rounded text-xs font-mono font-bold uppercase disabled:opacity-50"
        >
          {task.isPaused ? '▶ Resume' : '⏸ Pause'}
        </button>
        <button
          disabled={busy}
          onClick={onPark}
          className="pd-pusher px-3 py-2 rounded text-xs font-mono font-bold uppercase disabled:opacity-50"
        >
          ⏏ Park
        </button>
      </div>

      <button
        disabled={busy || mustFinishTimer}
        onClick={onSubmitClick}
        className={`w-full px-3 py-2.5 rounded text-xs font-mono font-bold uppercase disabled:opacity-50 disabled:cursor-not-allowed ${
          mustFinishTimer
            ? 'bg-[#22262F] border border-[#FF471A]/50 text-[#FF6B47]'
            : 'pd-pusher-mint'
        }`}
      >
        {mustFinishTimer
          ? `🔒 Finish ${fmtClock(estSec - focusSec)} to submit`
          : '✓ Submit as completed'}
      </button>
    </div>
  );
};

const CompleteModal = ({
  task,
  nowMs,
  note,
  busy,
  onChangeNote,
  onCancel,
  onConfirm,
}: {
  task: TaskItem;
  nowMs: number;
  note: string;
  busy: boolean;
  onChangeNote: (v: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const focusSec = liveFocusSeconds(task, nowMs);
  const extraSec = liveExtraSeconds(task, nowMs);
  const estSec = task.estimatedMinutes * 60;
  const diff = focusSec - estSec;
  const late = nowMs > new Date(task.deadline).getTime();

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="pd-pod w-full max-w-md p-5 space-y-4">
        <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#4ADE80]">
          Submit completion
        </div>
        <div className="text-sm font-semibold">{task.title}</div>
        <div className="grid grid-cols-2 gap-2 text-center">
          {[
            ['ESTIMATE', `${task.estimatedMinutes}m`, '#8B92A0'],
            ['FOCUS', fmtClock(focusSec), '#60A5FA'],
            ['OVERTIME', fmtClock(Math.max(0, diff)), '#FF6B47'],
            ['EXTRA (PAUSES)', fmtClock(extraSec), '#FB923C'],
          ].map(([lbl, val, col]) => (
            <div key={lbl} className="dial-well p-2.5">
              <div className="font-mono text-[9px] text-[#8B92A0]">{lbl}</div>
              <div className="font-mono text-lg font-bold" style={{ color: col }}>
                {val}
              </div>
            </div>
          ))}
        </div>
        <div className="dial-well p-2.5 text-xs font-mono flex justify-between">
          <span>Total wall time</span>
          <span className="font-bold">{fmtClock(focusSec + extraSec)}</span>
        </div>
        <div className={`text-[11px] font-mono ${late ? 'text-[#FF6B47]' : 'text-[#4ADE80]'}`}>
          {late ? '⚠ Submitted after deadline' : '✓ Submitted before deadline'} · estimate{' '}
          {diff > 0 ? 'under' : 'over'}-shot by {fmtClock(Math.abs(diff))}
        </div>
        <textarea
          rows={2}
          value={note}
          onChange={(e) => onChangeNote(e.target.value)}
          className="w-full dial-well p-2 text-xs font-mono text-[#ECEFF4] outline-none"
          placeholder="Optional note → saved in the task log"
        />
        <div className="flex justify-end gap-2">
          <button onClick={onCancel} className="pd-pusher px-3 py-1.5 rounded text-xs font-mono">
            Keep working
          </button>
          <button
            disabled={busy}
            onClick={onConfirm}
            className="pd-pusher-mint px-4 py-1.5 rounded text-xs font-mono font-bold uppercase disabled:opacity-50"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
};
