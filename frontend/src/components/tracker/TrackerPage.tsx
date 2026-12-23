import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { trackerApi, type HabitInput, type HabitRow, type RuleItem, type WeekViewResponse } from '../../api/v2Api';
import { ConsistencyMeterSvg, HabitsMeterSvg, TimerMeterSvg } from './ChronoDials';
import { clickDetent } from '../../utils/sound';

const DOW = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getMonday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export const TrackerPage: React.FC = () => {
  const navigate = useNavigate();
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => getMonday(new Date()));
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | undefined>(undefined);
  const [weekData, setWeekData] = useState<WeekViewResponse | null>(null);
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isErr: boolean } | null>(null);

  // Hover highlight state (simultaneously highlights date header + habit name + row)
  const [hoverCell, setHoverCell] = useState<{ colIdx: number; rowId: string; habitName: string; dow: string; label: string } | null>(null);

  // Panels & Modals
  const [showRules, setShowRules] = useState(false);
  const [editingRules, setEditingRules] = useState(false);
  const [rulesDraft, setRulesDraft] = useState<RuleItem[]>([]);
  const [addHabitOpen, setAddHabitOpen] = useState(false);
  const [newHabitCat, setNewHabitCat] = useState('MORNING');
  const [newHabitName, setNewHabitName] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<'fresh' | 'fork'>('fresh');
  const [blueprintText, setBlueprintText] = useState('');
  const [confirmDeleteTpl, setConfirmDeleteTpl] = useState(false);

  // 25-min Focus Timer
  const [timerSec, setTimerSec] = useState(1500);
  const [timerRunning, setTimerRunning] = useState(false);

  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }).map((_, i) => {
      const dt = new Date(weekAnchor.getFullYear(), weekAnchor.getMonth(), weekAnchor.getDate() + i);
      const iso = toIsoDate(dt);
      return {
        iso,
        dow: DOW[i],
        label: `${MONTHS[dt.getMonth()]} ${String(dt.getDate()).padStart(2, '0')}`,
        isToday: iso === todayIso,
        isFuture: iso > todayIso,
      };
    });
  }, [weekAnchor, todayIso]);

  const isCurrentWeek = useMemo(() => toIsoDate(weekAnchor) === toIsoDate(getMonday(new Date())), [weekAnchor]);

  const loadWeek = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const w = await trackerApi.getWeek(toIsoDate(weekAnchor), selectedTemplateId);
      setWeekData(w);
    } catch {
      setStatusMsg({ text: 'Failed to load tracker data.', isErr: true });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [weekAnchor, selectedTemplateId]);

  const loadRules = useCallback(async () => {
    try {
      const r = await trackerApi.getRules();
      setRules(r);
      setRulesDraft(r);
    } catch {
      // Keep existing rules visible on silent refresh failure
    }
  }, []);

  const hasLoadedOnce = useRef(false);
  useEffect(() => {
    const isInitial = !hasLoadedOnce.current;
    hasLoadedOnce.current = true;
    loadWeek(!isInitial);
  }, [loadWeek]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSec(prev => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const shiftWeek = (delta: number) => {
    clickDetent(860);
    setWeekAnchor(prev => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7));
  };

  const goCurrentWeek = () => {
    clickDetent(920);
    setWeekAnchor(getMonday(new Date()));
  };

  const handleToggle = async (habitId: string, iso: string) => {
    if (!weekData?.activeTemplate?.isActive) {
      clickDetent(340);
      setStatusMsg({ text: 'LOCKED: Archived tracker version is read-only. Switch to active version.', isErr: true });
      return;
    }
    clickDetent(980);
    const snapshot = weekData;
    // Optimistically flip only the clicked habit cell (no full-page reload)
    setWeekData(prev => {
      if (!prev) return prev;
      const updatedRows = prev.rows.map(r => {
        if (r.id !== habitId) return r;
        const nextChecked = !r.checks[iso];
        const nextChecks = { ...r.checks, [iso]: nextChecked };
        const doneDays = r.doneDays + (nextChecked ? 1 : -1);
        const pct = r.totalDays > 0 ? Math.round((Math.max(0, doneDays) / r.totalDays) * 100) : 0;
        const clearedToday = iso === todayIso && nextChecked;
        return {
          ...r,
          checks: nextChecks,
          doneDays: Math.max(0, doneDays),
          pct,
          brokenWarning: clearedToday ? false : r.brokenWarning,
        };
      });
      const todayDone = updatedRows.filter(r => Boolean(r.checks[todayIso])).length;
      const totalDone = updatedRows.reduce((acc, r) => acc + r.doneDays, 0);
      const totalPossible = updatedRows.reduce((acc, r) => acc + r.totalDays, 0);
      const overallPct = totalPossible > 0 ? Math.round((totalDone / totalPossible) * 100) : 0;
      return { ...prev, rows: updatedRows, todayDone, overallPct };
    });
    try {
      await trackerApi.toggle(habitId, iso);
      window.dispatchEvent(new CustomEvent('aabit-no-excuse-updated'));
      await loadWeek(true);
    } catch (e: unknown) {
      setWeekData(snapshot);
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not update habit.';
      setStatusMsg({ text: msg, isErr: true });
    }
  };

  const handleToggleNoExcuse = async (habitId: string) => {
    if (!weekData?.activeTemplate?.isActive) {
      setStatusMsg({ text: 'LOCKED: Archived tracker version is read-only.', isErr: true });
      return;
    }
    clickDetent(900);
    const snapshot = weekData;
    // Optimistically flip only this habit's no-excuse badge
    setWeekData(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: prev.rows.map(r => (r.id === habitId ? { ...r, noExcuse: !r.noExcuse } : r)),
      };
    });
    try {
      await trackerApi.toggleNoExcuse(habitId);
      window.dispatchEvent(new CustomEvent('aabit-no-excuse-updated'));
      await loadWeek(true);
    } catch {
      setWeekData(snapshot);
      setStatusMsg({ text: 'Could not update No-Excuse flag.', isErr: true });
    }
  };

  const handleAddHabit = async () => {
    const trimmed = newHabitName.trim();
    if (!trimmed) {
      setStatusMsg({ text: 'Enter a habit name first.', isErr: true });
      return;
    }
    clickDetent(1120);
    const existingHabits: HabitInput[] = (weekData?.rows || []).map(r => ({
      category: r.category,
      name: r.name,
      noExcuse: r.noExcuse,
    }));
    const nextHabits: HabitInput[] = [...existingHabits, { category: newHabitCat.trim() || 'GENERAL', name: trimmed }];
    const title = weekData?.activeTemplate?.title || 'Personal Arc Tracker';
    try {
      const created = weekData?.activeTemplate
        ? await trackerApi.forkActive(title, nextHabits)
        : await trackerApi.createFresh(title, nextHabits);
      setSelectedTemplateId(created.id);
      setNewHabitName('');
      setAddHabitOpen(false);
      setStatusMsg({ text: `Saved Tracker v${created.version} with "${trimmed}".`, isErr: false });
      await loadWeek(true);
    } catch {
      setStatusMsg({ text: 'Failed to save new habit version.', isErr: true });
    }
  };

  const openBlueprintModal = (mode: 'fresh' | 'fork') => {
    clickDetent(880);
    setImportMode(mode);
    const sample = {
      title: 'Q1 Consistency Plan',
      habits: [
        { category: 'MORNING', name: '30-Min Deep Work Block', noExcuse: true },
        { category: 'HEALTH', name: '20-Min Walk or Workout', noExcuse: false },
        { category: 'LEARNING', name: 'Read 15 Pages or Study Notes', noExcuse: false },
        { category: 'EVENING', name: "Plan Tomorrow's Top 3 Tasks", noExcuse: true },
      ],
      rules: [
        { ruleGroup: 'FOCUS', content: 'No social media during the first 60 minutes after waking up.' },
        { ruleGroup: 'SYSTEM', content: 'Never miss a No-Excuse habit two days in a row.' },
      ],
    };
    setBlueprintText(JSON.stringify(sample, null, 2));
    setImportOpen(true);
  };

  const copyAiPrompt = () => {
    const prompt = [
      'Return strictly valid JSON for an Aabit Habit Tracker blueprint (no markdown fences or commentary):',
      '{',
      '  "title": "Short name for this phase or goal (e.g. Q1 Consistency Plan)",',
      '  "habits": [',
      '    { "category": "MORNING", "name": "Specific daily habit", "noExcuse": true },',
      '    { "category": "HEALTH", "name": "Another daily habit", "noExcuse": false }',
      '  ],',
      '  "rules": [',
      '    { "ruleGroup": "FOCUS", "content": "Short personal rule to recall anytime" }',
      '  ]',
      '}',
      'Guidelines:',
      '- Include 4–7 concrete, daily-checkable habits grouped by uppercase category (MORNING, HEALTH, LEARNING, EVENING).',
      '- Set "noExcuse": true on 1–2 non-negotiable habits (missing one turns the app warning theme red until completed the next day).',
      '- rules[] is optional; keep each rule to one crisp sentence.',
    ].join('\n');
    navigator.clipboard?.writeText(prompt).catch(() => {});
    setStatusMsg({ text: 'Copied AI Tracker JSON prompt.', isErr: false });
  };

  const handleImportBlueprint = async () => {
    try {
      const parsed = JSON.parse(blueprintText);
      if (!parsed.title || !Array.isArray(parsed.habits) || parsed.habits.length === 0) {
        throw new Error('JSON must contain "title" and non-empty "habits" array.');
      }
      const created = importMode === 'fork' && weekData?.activeTemplate
        ? await trackerApi.forkActive(parsed.title, parsed.habits)
        : await trackerApi.createFresh(parsed.title, parsed.habits);
      if (Array.isArray(parsed.rules) && parsed.rules.length > 0) {
        await trackerApi.saveRules(parsed.rules);
      }
      setSelectedTemplateId(created.id);
      setImportOpen(false);
      setStatusMsg({ text: `Imported "${created.title}" as v${created.version}.`, isErr: false });
      await Promise.all([loadWeek(true), loadRules()]);
    } catch (e: unknown) {
      setStatusMsg({ text: (e as Error).message || 'Invalid JSON blueprint.', isErr: true });
    }
  };

  const handleDeleteTemplate = async () => {
    const tplId = weekData?.activeTemplate?.id;
    if (!tplId) return;
    if (!confirmDeleteTpl) {
      clickDetent(800);
      setConfirmDeleteTpl(true);
      return;
    }
    try {
      await trackerApi.deleteTemplate(tplId);
      clickDetent(600);
      setConfirmDeleteTpl(false);
      setSelectedTemplateId(undefined);
      setStatusMsg({ text: 'Tracker version deleted.', isErr: false });
      await loadWeek(true);
    } catch {
      setStatusMsg({ text: 'Failed to delete tracker version.', isErr: true });
    }
  };

  const handleSaveRules = async () => {
    clickDetent(1020);
    try {
      const cleaned = rulesDraft.filter(r => r.content.trim().length > 0);
      await trackerApi.saveRules(cleaned);
      setEditingRules(false);
      setStatusMsg({ text: 'Saved your personal rules.', isErr: false });
      await loadRules();
    } catch {
      setStatusMsg({ text: 'Failed to save rules.', isErr: true });
    }
  };

  const rows = weekData?.rows || [];
  const strong = useMemo(() => [...rows].filter(r => r.pct >= 75).sort((a, b) => b.pct - a.pct), [rows]);
  const weak = useMemo(() => [...rows].filter(r => r.pct < 75).sort((a, b) => a.pct - b.pct), [rows]);
  const todayDone = weekData?.todayDone || 0;
  const totalHabits = weekData?.totalHabits || 0;
  const overallPct = weekData?.overallPct || 0;
  const rem = Math.max(0, totalHabits - todayDone);

  const groupedRules = useMemo(() => {
    const map: Record<string, RuleItem[]> = {};
    for (const r of rules) {
      const key = r.ruleGroup || 'GENERAL';
      if (!map[key]) map[key] = [];
      map[key].push(r);
    }
    return map;
  }, [rules]);

  const fmtClock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="max-w-7xl mx-auto px-4 py-5 space-y-4">
      {statusMsg && (
        <div className={`pd-pod px-4 py-2.5 flex items-center justify-between text-xs font-mono ${statusMsg.isErr ? 'border-[#FF471A] text-[#FECACA]' : 'border-[#4ADE80]/55 text-[#4ADE80]'}`}>
          <span>{statusMsg.text}</span>
          <button onClick={() => setStatusMsg(null)} className="underline text-[#8B92A0]">Dismiss</button>
        </div>
      )}

      {/* Arc Banner + Rule Recall */}
      <section className="pd-pod px-4 py-3 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex flex-wrap gap-2 font-mono text-xs">
            <span className="px-2.5 py-1 rounded border border-[#4ADE80]/45 text-[#ECFDF5] bg-[#4ADE80]/10 font-bold uppercase">
              {weekData?.activeTemplate?.title || 'DAILY HABIT TRACKER'}
            </span>
            <span className="px-2.5 py-1 rounded border border-[#262B35] bg-[#121419] text-[#8B92A0]">
              {weekData?.activeTemplate
                ? `v${weekData.activeTemplate.version} · ${weekData.activeTemplate.isActive ? 'ACTIVE' : 'ARCHIVE'}`
                : 'FRESH WORKSPACE'}
            </span>
            <span className="px-2.5 py-1 rounded border border-[#262B35] bg-[#121419] text-[#8B92A0]">
              GOAL: 75%+ WEEKLY
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => { clickDetent(840); setShowRules(v => !v); }}
              className={`${showRules ? 'pd-pusher-mint' : 'pd-pusher'} px-3 py-1.5 text-xs font-mono font-semibold uppercase`}
            >
              {showRules ? 'Hide Rules' : `Rule Recall (${rules.length})`}
            </button>
            <button onClick={() => { clickDetent(900); navigate('/roadmaps'); }} className="pd-pusher-orange px-3 py-1.5 text-xs font-mono font-semibold uppercase">
              Open Roadmaps Studio
            </button>
          </div>
        </div>

        {showRules && (
          <div className="pt-3 border-t border-[#262B35] space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-mono text-xs text-[#8B92A0]">YOUR PRIVATE ACCOUNT RULES</span>
              <div className="flex gap-2">
                {editingRules ? (
                  <>
                    <button onClick={() => setRulesDraft([...rulesDraft, { ruleGroup: 'FOCUS', content: '' }])} className="pd-pusher px-2.5 py-1 text-xs font-mono">+ Add Rule</button>
                    <button onClick={handleSaveRules} className="pd-pusher-orange px-2.5 py-1 text-xs font-mono">Save Rules</button>
                    <button onClick={() => { setEditingRules(false); setRulesDraft(rules); }} className="pd-pusher px-2.5 py-1 text-xs font-mono">Cancel</button>
                  </>
                ) : (
                  <button onClick={() => { setRulesDraft(rules.length ? rules : [{ ruleGroup: 'FOCUS', content: '' }]); setEditingRules(true); }} className="pd-pusher px-2.5 py-1 text-xs font-mono">
                    Edit Rules
                  </button>
                )}
              </div>
            </div>

            {editingRules ? (
              <div className="space-y-2">
                {rulesDraft.map((r, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input
                      value={r.ruleGroup}
                      onChange={e => setRulesDraft(prev => prev.map((x, i) => i === idx ? { ...x, ruleGroup: e.target.value } : x))}
                      className="w-32 bg-[#121419] border border-[#2C313D] rounded px-2.5 py-1.5 text-xs font-mono text-[#ECEFF4]"
                      placeholder="GROUP"
                    />
                    <input
                      value={r.content}
                      onChange={e => setRulesDraft(prev => prev.map((x, i) => i === idx ? { ...x, content: e.target.value } : x))}
                      className="flex-1 bg-[#121419] border border-[#2C313D] rounded px-2.5 py-1.5 text-xs text-[#ECEFF4]"
                      placeholder="Rule description..."
                    />
                    <button onClick={() => setRulesDraft(prev => prev.filter((_, i) => i !== idx))} className="pd-pusher px-2.5 py-1.5 text-xs font-mono text-[#FF471A]">Del</button>
                  </div>
                ))}
              </div>
            ) : rules.length === 0 ? (
              <div className="dial-well p-3 text-xs text-[#8B92A0]">No personal rules saved yet. Click "Edit Rules" or import via JSON.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Object.entries(groupedRules).map(([grp, list]) => (
                  <div key={grp} className="dial-well p-3 space-y-1">
                    <div className="font-mono text-xs font-bold text-[#4ADE80] mb-1">{grp}</div>
                    {list.map((r, i) => <div key={r.id || i} className="text-xs text-[#D1D5DB]">{r.content}</div>)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3 Chronograph Meters */}
      <section className="pd-pod p-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="dial-well p-3.5 flex items-center gap-4">
            <HabitsMeterSvg done={todayDone} total={totalHabits} />
            <div>
              <div className="font-mono text-xs font-bold text-[#A0A7B4]">TODAY'S HABITS</div>
              <div className="font-mono text-2xl font-extrabold text-[#4ADE80]">{todayDone} / {totalHabits}</div>
              <div className="text-xs text-[#8B92A0]">{totalHabits === 0 ? 'Import or add habits' : rem === 0 ? 'All locked in today' : `${rem} habit${rem > 1 ? 's' : ''} left tonight`}</div>
            </div>
          </div>

          <div className="dial-well p-3.5 flex items-center gap-4">
            <ConsistencyMeterSvg pct={overallPct} />
            <div>
              <div className="font-mono text-xs font-bold text-[#A0A7B4]">HABIT CONSISTENCY</div>
              <div className={`font-mono text-2xl font-extrabold ${overallPct >= 75 ? 'text-[#4ADE80]' : 'text-[#FF471A]'}`}>{overallPct}%</div>
              <div className="text-xs text-[#8B92A0]">Goal: 75%+ · {strong.length} strong, {weak.length} slipping</div>
            </div>
          </div>

          <div className="dial-well p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <TimerMeterSvg secRem={timerSec} />
              <div>
                <div className="font-mono text-xs font-bold text-[#A0A7B4]">25-MIN FOCUS TIMER</div>
                <div className="font-mono text-2xl font-extrabold text-[#FF471A]">{fmtClock(timerSec)}</div>
                <div className="text-xs text-[#8B92A0]">{timerRunning ? 'RUNNING · Deep focus' : timerSec < 1500 ? 'PAUSED' : 'READY · 25m Pomodoro'}</div>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <button onClick={() => { clickDetent(1050); setTimerRunning(r => !r); }} className="pd-pusher-orange px-3 py-1.5 text-xs font-mono font-semibold uppercase">
                {timerRunning ? 'PAUSE' : timerSec < 1500 ? 'RESUME' : 'START'}
              </button>
              <button onClick={() => { clickDetent(760); setTimerRunning(false); setTimerSec(1500); }} className="pd-pusher px-3 py-1.5 text-xs font-mono font-semibold uppercase">
                RESET
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Matrix or Clean Empty State */}
      <section className="pd-pod p-4 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <div className="font-mono text-xs font-bold">
              DAILY ANALOG HABIT MATRIX {weekData?.activeTemplate ? `· ${weekData.activeTemplate.title.toUpperCase()} (v${weekData.activeTemplate.version})` : '· NO TRACKER YET'} · MON–SUN
            </div>
            <div className="text-xs text-[#8B92A0]">Private to your logged-in account. Edits fork a new version so history never corrupts.</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-[#121419] border border-[#262B35] rounded-md p-0.5">
              <button onClick={() => shiftWeek(-1)} className="pd-pusher px-2.5 py-1 text-xs font-mono font-bold">&lt;</button>
              <button onClick={goCurrentWeek} className={`px-2.5 py-1 font-mono text-xs font-bold ${isCurrentWeek ? 'text-[#ECEFF4]' : 'text-[#FF471A]'}`}>
                {weekDays[0].label.toUpperCase()} – {weekDays[6].label.toUpperCase()}{isCurrentWeek ? ' · THIS WEEK' : ''}
              </button>
              <button onClick={() => shiftWeek(1)} className="pd-pusher px-2.5 py-1 text-xs font-mono font-bold">&gt;</button>
            </div>

            {weekData && weekData.versions.length > 1 && (
              <select
                value={weekData.activeTemplate?.id || ''}
                onChange={e => setSelectedTemplateId(e.target.value)}
                className="bg-[#121419] border border-[#2C313D] rounded px-2.5 py-1.5 font-mono text-xs text-[#ECEFF4]"
              >
                {weekData.versions.map(v => (
                  <option key={v.id} value={v.id}>
                    v{v.version} {v.isActive ? '(ACTIVE)' : '(ARCHIVE)'} — {v.title}
                  </option>
                ))}
              </select>
            )}

            <button onClick={() => { clickDetent(860); setAddHabitOpen(v => !v); }} className={`px-3 py-1.5 text-xs font-mono font-semibold uppercase ${addHabitOpen ? 'pd-pusher-orange' : 'pd-pusher'}`}>
              + Add Habit
            </button>
            <button onClick={() => openBlueprintModal(weekData?.activeTemplate ? 'fork' : 'fresh')} className="pd-pusher px-3 py-1.5 text-xs font-mono font-semibold uppercase">
              + Import JSON
            </button>
            <button onClick={() => openBlueprintModal('fresh')} className="pd-pusher-mint px-3 py-1.5 text-xs font-mono font-semibold uppercase">
              + Fresh
            </button>
            {weekData?.activeTemplate && (
              <button
                onClick={handleDeleteTemplate}
                onBlur={() => setConfirmDeleteTpl(false)}
                className={`pd-pusher px-3 py-1.5 text-xs font-mono font-semibold uppercase ${confirmDeleteTpl ? 'border-[#FF471A] text-[#FF471A]' : 'text-[#8B92A0]'}`}
              >
                {confirmDeleteTpl ? 'Confirm?' : 'Delete'}
              </button>
            )}
          </div>
        </div>

        {addHabitOpen && (
          <div className="dial-well p-3 flex flex-wrap items-center gap-2 text-xs">
            <input
              value={newHabitCat}
              onChange={e => setNewHabitCat(e.target.value)}
              className="w-40 bg-[#121419] text-[#ECEFF4] border border-[#2C313D] rounded px-2.5 py-1.5 text-xs font-mono uppercase"
              placeholder="CATEGORY"
            />
            <input
              value={newHabitName}
              onChange={e => setNewHabitName(e.target.value)}
              className="flex-1 min-w-[200px] bg-[#121419] text-[#ECEFF4] border border-[#2C313D] rounded px-2.5 py-1.5 text-xs"
              placeholder="Habit name..."
            />
            <button onClick={handleAddHabit} className="pd-pusher-orange px-3 py-1.5 text-xs font-mono font-semibold uppercase">
              Save {weekData?.activeTemplate ? '(New Version)' : '(v1)'}
            </button>
          </div>
        )}

        {loading ? (
          <div className="dial-well p-6 text-center font-mono text-xs text-[#8B92A0]">Loading your private tracker...</div>
        ) : rows.length === 0 ? (
          <div className="dial-well p-8 text-center space-y-3">
            <div className="font-mono text-xs text-[#4ADE80] font-bold">CLEAN ACCOUNT SLATE</div>
            <div className="text-sm font-semibold text-[#ECEFF4]">No habits configured yet for your account.</div>
            <p className="text-xs text-[#8B92A0] max-w-lg mx-auto">
              Import a JSON blueprint (or generate one with any AI using Copy AI Prompt), or click &quot;+ Add Habit&quot; to build your tracker from scratch.
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <button onClick={() => openBlueprintModal('fresh')} className="pd-pusher-orange px-4 py-2 text-xs font-mono font-semibold uppercase">
                + Import JSON Blueprint
              </button>
              <button onClick={copyAiPrompt} className="pd-pusher px-4 py-2 text-xs font-mono font-semibold uppercase">
                Copy AI Prompt
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full border-collapse text-xs min-w-[700px]" onMouseLeave={() => setHoverCell(null)}>
                <thead>
                  <tr className="font-mono text-[#8B92A0] border-b border-[#262B35]">
                    <th className="text-left p-2">HABIT ({totalHabits})</th>
                    {weekDays.map((d, di) => (
                      <th key={d.iso} className={`text-center p-2 transition-colors ${hoverCell?.colIdx === di ? 'col-hi' : ''}`}>
                        <div className={`font-bold ${d.isToday ? 'text-[#FF471A]' : 'text-[#A0A7B4]'}`}>{d.dow}</div>
                        <div className={`text-xs font-normal ${d.isToday ? 'text-[#ECEFF4]' : 'text-[#6E7685]'}`}>{d.label}</div>
                      </th>
                    ))}
                    <th className="text-right p-2">RATE</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let lastCat = '';
                    return rows.map((r: HabitRow) => {
                      const showCat = r.category && r.category !== lastCat;
                      lastCat = r.category;
                      const isRowHi = hoverCell?.rowId === r.id;
                      return (
                        <React.Fragment key={r.id}>
                          {showCat && (
                            <tr className="bg-[#13161C] border-b border-[#262B35]">
                              <td colSpan={9} className="px-2.5 py-1.5 font-mono text-xs font-bold text-[#9BA3B2]">{r.category}</td>
                            </tr>
                          )}
                          <tr className={`border-b border-[#242832] ${isRowHi ? 'row-hi' : ''}`}>
                            <td className="p-2.5 font-medium transition-colors">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate">{r.name}</span>
                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                  {r.brokenWarning && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#FF471A]/20 border border-[#FF471A]/60 font-mono text-[9px] font-bold text-[#FF6B47]">
                                      BROKEN
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleToggleNoExcuse(r.id)}
                                    title={r.noExcuse ? 'No-Excuse active (click to turn off)' : 'Mark as No-Excuse habit'}
                                    className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold border transition-colors ${
                                      r.noExcuse
                                        ? 'bg-[#FF471A]/15 border-[#FF471A]/50 text-[#FF6B47]'
                                        : 'border-transparent text-[#5B6272] hover:text-[#8B92A0] hover:border-[#2A2F3A]'
                                    }`}
                                  >
                                    {r.noExcuse ? '⚡ NO EXCUSE' : '⚡'}
                                  </button>
                                </div>
                              </div>
                            </td>
                            {weekDays.map((d, di) => {
                              const checked = Boolean(r.checks[d.iso]);
                              const isColHi = hoverCell?.colIdx === di;
                              return (
                                <td key={d.iso} className={`text-center p-1.5 transition-colors ${isColHi ? 'col-hi' : ''}`}>
                                  <button
                                    title={`${r.name} · ${d.dow} ${d.label}`}
                                    onMouseEnter={() => setHoverCell({ colIdx: di, rowId: r.id, habitName: r.name, dow: d.dow, label: d.label })}
                                    onClick={() => handleToggle(r.id, d.iso)}
                                    className={`habit-link ${checked ? 'on' : ''} ${d.isFuture && !checked ? 'opacity-45' : ''} w-9 h-7 rounded font-mono text-xs font-bold`}
                                  >
                                    {checked ? 'ON' : '—'}
                                  </button>
                                </td>
                              );
                            })}
                            <td className={`text-right p-2.5 font-mono font-bold ${r.pct >= 75 ? 'text-[#4ADE80]' : 'text-[#FF471A]'}`}>{r.pct}%</td>
                          </tr>
                        </React.Fragment>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>

            <div className="dial-well px-3 py-2 flex items-center justify-between gap-2 font-mono text-xs text-[#8B92A0]">
              <span>
                {hoverCell ? (
                  <>
                    <span className="text-[#FF471A] font-bold">{hoverCell.dow} · {hoverCell.label}</span> &mdash;{' '}
                    <span className="text-[#ECEFF4]">{hoverCell.habitName}</span>
                  </>
                ) : (
                  'Hover any cell to highlight its date column & habit name.'
                )}
              </span>
              <span className="text-[#6E7685]">v{weekData?.activeTemplate?.version || 1} · {totalHabits} TRACKS</span>
            </div>

            {/* Doing Well vs Needs Focus Vertical Ledger */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#262B35] text-xs">
              <div className="dial-well p-3">
                <div className="flex items-center justify-between gap-2 pb-2 mb-1 border-b border-[#222731]">
                  <span className="font-mono font-bold text-[#4ADE80]">DOING WELL (75%+)</span>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#1A1E26] border border-[#2A303D] text-[#9BA3B2]">
                    {strong.length} / {totalHabits}
                  </span>
                </div>
                {strong.length > 0 ? (
                  <div className="divide-y divide-[#1C2029]">
                    {strong.map(r => (
                      <div key={r.id} className="flex items-center justify-between gap-3 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80] flex-shrink-0" />
                          <span className="text-xs font-medium text-[#E2E6EE] truncate">{r.name}</span>
                        </div>
                        <div className="flex items-center gap-2.5 flex-shrink-0 font-mono tabular-nums">
                          <div className="w-14 h-1 rounded-full bg-[#232833] overflow-hidden">
                            <div className="h-full rounded-full bg-[#4ADE80]" style={{ width: `${r.pct}%` }} />
                          </div>
                          <span className="text-xs text-[#7E8594] min-w-[28px] text-right">{r.doneDays}/{r.totalDays}</span>
                          <span className="text-xs font-bold text-[#4ADE80] min-w-[38px] text-right">{r.pct}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-2.5 pb-1 text-xs text-[#8B92A0]">
                    <span>No habits at 75%+ yet</span>
                    <span className="font-mono font-bold">BUILDING</span>
                  </div>
                )}
              </div>

              <div className="dial-well p-3">
                <div className="flex items-center justify-between gap-2 pb-2 mb-1 border-b border-[#222731]">
                  <span className="font-mono font-bold text-[#FF471A]">NEEDS FOCUS (&lt;75%)</span>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#1A1E26] border border-[#2A303D] text-[#9BA3B2]">
                    {weak.length} / {totalHabits}
                  </span>
                </div>
                {weak.length > 0 ? (
                  <div className="divide-y divide-[#1C2029]">
                    {weak.map(r => (
                      <div key={r.id} className="flex items-center justify-between gap-3 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#FF471A] flex-shrink-0" />
                          <span className="text-xs font-medium text-[#E2E6EE] truncate">{r.name}</span>
                        </div>
                        <div className="flex items-center gap-2.5 flex-shrink-0 font-mono tabular-nums">
                          <div className="w-14 h-1 rounded-full bg-[#232833] overflow-hidden">
                            <div className="h-full rounded-full bg-[#FF471A]" style={{ width: `${r.pct}%` }} />
                          </div>
                          <span className="text-xs text-[#7E8594] min-w-[28px] text-right">{r.doneDays}/{r.totalDays}</span>
                          <span className="text-xs font-bold text-[#FF471A] min-w-[38px] text-right">{r.pct}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-2.5 pb-1 text-xs text-[#8B92A0]">
                    <span>No habits below 75%</span>
                    <span className="font-mono font-bold text-[#4ADE80]">ALL ON TRACK</span>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      {/* JSON Blueprint Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="pd-pod w-full max-w-2xl p-5 space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-mono text-xs font-bold">
                IMPORT TRACKER JSON BLUEPRINT ({importMode === 'fork' ? 'NEW VERSION' : 'FRESH v1'})
              </span>
              <button onClick={() => setImportOpen(false)} className="pd-pusher px-2.5 py-1 text-xs font-mono">Close</button>
            </div>
            <div className="dial-well p-3 space-y-1.5 text-xs text-[#CBD2DF]">
              <div className="font-mono text-[11px] font-bold text-[#4ADE80]">HOW TO USE TRACKER JSON EFFECTIVELY</div>
              <ul className="list-disc pl-4 space-y-1 text-[#A0A7B4]">
                <li><span className="text-[#ECEFF4] font-mono">title</span>: Name your current phase or goal (e.g. &quot;Q1 Consistency Plan&quot;).</li>
                <li><span className="text-[#ECEFF4] font-mono">habits[]</span>: Start with 4–7 concrete daily habits grouped by <span className="font-mono text-[#ECEFF4]">category</span>. Set <span className="font-mono text-[#ECEFF4]">&quot;noExcuse&quot;: true</span> on 1–2 non-negotiables (missing one turns the app theme red until completed the next day).</li>
                <li><span className="text-[#ECEFF4] font-mono">rules[]</span> <em>(optional)</em>: Short personal principles grouped by <span className="font-mono text-[#ECEFF4]">ruleGroup</span>, viewable anytime in <strong>Rule Recall</strong>.</li>
                <li><strong>Versioning:</strong> Importing as <strong>New Version</strong> preserves past checkmarks for matching habit names while archiving old versions.</li>
              </ul>
            </div>
            <textarea
              value={blueprintText}
              onChange={e => setBlueprintText(e.target.value)}
              rows={11}
              className="w-full bg-[#121419] text-[#ECEFF4] border border-[#2C313D] rounded p-3 font-mono text-xs"
            />
            <div className="flex justify-between items-center gap-2">
              <button onClick={copyAiPrompt} className="pd-pusher px-3 py-1.5 text-xs font-mono">Copy AI Prompt</button>
              <button onClick={handleImportBlueprint} className="pd-pusher-orange px-4 py-1.5 text-xs font-mono font-bold uppercase">
                Upload to Account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
