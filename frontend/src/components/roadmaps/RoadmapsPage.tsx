import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Compass, Plus } from 'lucide-react';
import {
  roadmapApi,
  type RoadmapMode,
  type RoadmapProject,
  type RoadmapStep,
  type StepBalanceStatus,
} from '../../api/v2Api';
import { clickDetent } from '../../utils/sound';

function ytId(url: string): string | null {
  const m = url ? url.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/) : null;
  return m ? m[1] : null;
}

function ytListId(url: string): string | null {
  const m = url ? url.match(/[?&]list=([A-Za-z0-9_-]+)/) : null;
  return m ? m[1] : null;
}

function ytStartSec(url: string): number {
  if (!url) return 0;
  const hms = url.match(/[?&]t=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?(?=&|$)/i);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return (Number(hms[1] || 0) * 3600) + (Number(hms[2] || 0) * 60) + Number(hms[3] || 0);
  }
  const raw = url.match(/[?&](?:t|start)=(\d+)/i);
  return raw ? Number(raw[1]) : 0;
}

function ytEndSec(url: string): number {
  if (!url) return 0;
  const raw = url.match(/[?&]end=(\d+)/i);
  return raw ? Number(raw[1]) : 0;
}

function fmtMinutes(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const r = mins % 60;
  return r > 0 ? `${h}h ${r}m` : `${h}h`;
}

function balanceBadge(status: StepBalanceStatus): { label: string; cls: string; barColor: string } {
  switch (status) {
    case 'OVER_SPENT':
      return {
        label: 'OVER-SPENT',
        cls: 'bg-[#F59E0B]/15 border-[#F59E0B]/55 text-[#FBBF24]',
        barColor: '#F59E0B',
      };
    case 'BALANCED':
      return {
        label: 'BALANCED',
        cls: 'bg-[#4ADE80]/12 border-[#4ADE80]/45 text-[#4ADE80]',
        barColor: '#4ADE80',
      };
    case 'ACTIVE':
      return {
        label: 'ACTIVE',
        cls: 'bg-[#38BDF8]/12 border-[#38BDF8]/45 text-[#38BDF8]',
        barColor: '#38BDF8',
      };
    default:
      return {
        label: 'NEW',
        cls: 'bg-[#1E232D] border-[#303644] text-[#94A3B8]',
        barColor: '#2E3442',
      };
  }
}

const ROADMAP_GUIDE_TIPS = [
  { title: '1. Linear & Practice Modes', desc: 'Use LINEAR for sequential courses or mode: "PRACTICE" for repeatable drill decks with per-exercise time budgets & over-spend nudges.' },
  { title: '2. Exact Timestamp Playback', desc: 'Paste YouTube links with ?t=364 (or ?t=364&end=435) — Cockpit & Fullscreen Studio cue straight to that exercise.' },
  { title: '3. Timed & Quick Sessions', desc: 'Use Fullscreen Studio to record deep sessions, or tap +15m Quick Log to track practice time without leaving the page.' },
];

export const RoadmapsPage: React.FC = () => {
  const [projects, setProjects] = useState<RoadmapProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedStepId, setSelectedStepId] = useState<string>('');
  const [sprintFilter, setSprintFilter] = useState<number | 'ALL'>('ALL');
  const [balanceFilter, setBalanceFilter] = useState<'ALL' | StepBalanceStatus>('ALL');
  const [logScope, setLogScope] = useState<'step' | 'all'>('all');
  const [quickLogging, setQuickLogging] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; isErr: boolean } | null>(null);

  // Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [blueprintText, setBlueprintText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Guide drawer
  const [showGuide, setShowGuide] = useState(false);

  // Fullscreen Studio & REC state
  const [fsOpen, setFsOpen] = useState(false);
  const [recRunning, setRecRunning] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [recStartedAt, setRecStartedAt] = useState<string | null>(null);
  const [sessionNote, setSessionNote] = useState('');
  const fsRef = useRef<HTMLDivElement>(null);

  const selectedProjectIdRef = useRef(selectedProjectId);
  const selectedStepIdRef = useRef(selectedStepId);
  useEffect(() => {
    selectedProjectIdRef.current = selectedProjectId;
  }, [selectedProjectId]);
  useEffect(() => {
    selectedStepIdRef.current = selectedStepId;
  }, [selectedStepId]);

  const loadProjects = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await roadmapApi.list();
      setProjects(list);
      if (list.length > 0) {
        const currentProjId = selectedProjectIdRef.current;
        const currentStepId = selectedStepIdRef.current;
        const activeOrFirst =
          list.find(p => p.id === currentProjId) ||
          list.find(p => p.status === 'ACTIVE') ||
          list[0];
        setSelectedProjectId(activeOrFirst.id);
        if (
          activeOrFirst.steps.length > 0 &&
          !activeOrFirst.steps.some(s => s.id === currentStepId)
        ) {
          const next = activeOrFirst.steps.find(s => !s.done) || activeOrFirst.steps[0];
          setSelectedStepId(next.id);
        }
      }
    } catch {
      setToast({ text: 'Failed to load roadmaps.', isErr: true });
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!fsOpen || !recRunning) return;
    const id = window.setInterval(() => setRecSec(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [fsOpen, recRunning]);

  const currentProject = useMemo(
    () => projects.find(p => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const isPractice = currentProject?.mode === 'PRACTICE';

  useEffect(() => {
    setLogScope(currentProject?.mode === 'PRACTICE' ? 'step' : 'all');
  }, [currentProject?.id, currentProject?.mode]);

  const sprintNums = useMemo(() => {
    if (!currentProject) return [];
    return Array.from(new Set(currentProject.steps.map(s => s.sprintNum))).sort((a, b) => a - b);
  }, [currentProject]);

  const visibleSteps = useMemo(() => {
    if (!currentProject) return [];
    return currentProject.steps.filter(s => {
      if (sprintFilter !== 'ALL' && s.sprintNum !== sprintFilter) return false;
      if (isPractice && balanceFilter !== 'ALL' && (s.balanceStatus || 'NEW') !== balanceFilter) return false;
      return true;
    });
  }, [currentProject, sprintFilter, isPractice, balanceFilter]);

  const activeStep: RoadmapStep | null = useMemo(() => {
    if (!currentProject || currentProject.steps.length === 0) return null;
    return currentProject.steps.find(s => s.id === selectedStepId) || currentProject.steps[0];
  }, [currentProject, selectedStepId]);

  const nextStep = useMemo(() => currentProject?.steps.find(s => !s.done) || null, [currentProject]);

  const suggestNextUnexplored = () => {
    if (!currentProject || currentProject.steps.length === 0) return;
    const pool = currentProject.steps.filter(s => sprintFilter === 'ALL' || s.sprintNum === sprintFilter);
    const candidates = (pool.length ? pool : currentProject.steps)
      .slice()
      .sort((a, b) => (a.practicedMinutes || 0) - (b.practicedMinutes || 0));
    const pick = candidates[0];
    if (!pick) return;
    clickDetent(980);
    setBalanceFilter('ALL');
    setSelectedStepId(pick.id);
    const mins = pick.practicedMinutes || 0;
    setToast({
      text: mins === 0
        ? `Suggested unexplored: "${pick.title}" (0m practiced).`
        : `All explored in view — picked least practiced: "${pick.title}" (${fmtMinutes(mins)}).`,
      isErr: false,
    });
  };

  const quickLogSession = async (mins: number) => {
    if (!currentProject || !activeStep || quickLogging) return;
    setQuickLogging(true);
    try {
      await roadmapApi.logActivity({
        projectId: currentProject.id,
        stepId: activeStep.id,
        durationMinutes: mins,
        note: `Quick +${mins}m practice session`,
      });
      clickDetent(1060);
      setToast({ text: `Logged +${mins}m on "${activeStep.title}".`, isErr: false });
      await loadProjects(true);
    } catch {
      setToast({ text: 'Failed to log practice minutes.', isErr: true });
    } finally {
      setQuickLogging(false);
    }
  };

  const handleActivate = async (projectId: string) => {
    try {
      const updated = await roadmapApi.activate(projectId);
      clickDetent(1200);
      setToast({ text: `Activated "${updated.title}".`, isErr: false });
      await loadProjects(true);
    } catch (e: unknown) {
      clickDetent(300);
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Focus lock prevented activation.';
      setToast({ text: msg, isErr: true });
    }
  };

  const handleToggleStep = async (stepId: string) => {
    try {
      const updated = await roadmapApi.toggleStep(stepId);
      clickDetent(1080);
      setProjects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
      if (updated.status === 'COMPLETED') {
        setToast({ text: `Completed "${updated.title}" 100%!`, isErr: false });
      }
    } catch (e: unknown) {
      clickDetent(300);
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Cannot update step.';
      setToast({ text: msg, isErr: true });
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (confirmDeleteId !== projectId) {
      clickDetent(800);
      setConfirmDeleteId(projectId);
      return;
    }
    try {
      await roadmapApi.deleteProject(projectId);
      clickDetent(600);
      setConfirmDeleteId(null);
      setSelectedProjectId('');
      setSelectedStepId('');
      setToast({ text: 'Roadmap deleted.', isErr: false });
      await loadProjects(true);
    } catch {
      setToast({ text: 'Failed to delete roadmap.', isErr: true });
    }
  };

  const openStudio = () => {
    clickDetent(1120);
    setRecSec(0);
    setRecStartedAt(new Date().toISOString());
    setRecRunning(true);
    setSessionNote('');
    setFsOpen(true);
  };

  const closeStudio = () => {
    clickDetent(800);
    setRecRunning(false);
    setFsOpen(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const toggleOsFullscreen = () => {
    clickDetent(950);
    if (!document.fullscreenElement && fsRef.current?.requestFullscreen) {
      fsRef.current.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const commitSession = async (markStepDone: boolean) => {
    if (!currentProject) return;
    const mins = Math.max(1, Math.round(recSec / 60) || 1);
    try {
      await roadmapApi.logActivity({
        projectId: currentProject.id,
        stepId: activeStep?.id,
        startedAt: recStartedAt || undefined,
        endedAt: new Date().toISOString(),
        durationMinutes: mins,
        note: sessionNote.trim() || 'Focused studio practice',
      });
      if (markStepDone && activeStep && !activeStep.done && currentProject.status === 'ACTIVE') {
        await roadmapApi.toggleStep(activeStep.id);
      }
      closeStudio();
      setToast({ text: `Recorded ${mins}m studio session.`, isErr: false });
      await loadProjects(true);
    } catch {
      setToast({ text: 'Failed to save studio activity.', isErr: true });
    }
  };

  const openImportModal = () => {
    clickDetent(860);
    setBlueprintText(
      JSON.stringify(
        {
          title: '30-Day Skill Mastery Roadmap',
          steps: [
            {
              sprintNum: 1,
              sprint: 'Sprint 1 · Foundations',
              day: 'Days 1–3',
              title: 'Core Concepts & Mental Models',
              url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
              assign: 'Take 1 page of structured notes and summarize the 3 core ideas in your own words.',
            },
            {
              sprintNum: 2,
              sprint: 'Sprint 2 · Applied Project',
              day: 'Days 4–7',
              title: 'Build a Small Working Example',
              url: 'https://developer.mozilla.org/',
              assign: 'Apply what you learned in a focused 45-minute hands-on exercise and log your takeaways.',
            },
          ],
        },
        null,
        2
      )
    );
    setImportOpen(true);
  };

  const copyPrompt = () => {
    const prompt = [
      'Return strictly valid JSON for an Aabit Learning Roadmap (no markdown fences or commentary):',
      '{',
      '  "title": "30-Day [Topic] Roadmap",',
      '  "mode": "PRACTICE",',
      '  "steps": [',
      '    {',
      '      "sprintNum": 1,',
      '      "sprint": "LVL 1 · Foundations",',
      '      "day": "Ex 01",',
      '      "title": "Clear exercise title",',
      '      "url": "https://youtu.be/...?t=35&end=120 (YouTube video/playlist embeds inline at exact timestamp)",',
      '      "targetMinutes": 30,',
      '      "assign": "Concrete hands-on drill or deliverable for this step"',
      '    }',
      '  ]',
      '}',
      'Guidelines:',
      '- Use mode "PRACTICE" for repeatable drill decks (shows balance stats & over-spent nudges) or "LINEAR" for sequential courses.',
      '- Group steps sequentially using sprintNum (1, 2, 3...) and a short sprint/level label.',
      '- Add ?t=<seconds>&end=<seconds> on YouTube URLs to cue directly inside Cockpit Studio.',
    ].join('\n');
    navigator.clipboard?.writeText(prompt).catch(() => {});
    setToast({ text: 'Copied AI Roadmap JSON prompt.', isErr: false });
  };

  const handleImport = async () => {
    try {
      const parsed = JSON.parse(blueprintText);
      if (!parsed.title || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
        throw new Error('JSON must contain "title" and non-empty "steps" array.');
      }
      const normalizedSteps = parsed.steps.map((s: Record<string, unknown>, i: number) => {
        const primary = s.primaryResource as { url?: string } | undefined;
        const hacks = Array.isArray(s.shortsAndQuickHacks)
          ? (s.shortsAndQuickHacks as Array<{ name?: string; url?: string }>)
              .map(h => `${h.name || 'Quick Hack'}: ${h.url || ''}`)
              .join(' · ')
          : '';
        const dayStr = (s.day as string) || [s.week, s.dayRange].filter(Boolean).join(' · ') || `Step ${i + 1}`;
        const urlStr = (s.url as string) || primary?.url || '';
        const assignParts = [
          (s.assign as string) || (s.assignment as string) || '',
          s.sideQuest ? `Side Quest: ${s.sideQuest}` : '',
          hacks ? `Quick Hacks: ${hacks}` : '',
        ].filter(Boolean);
        return {
          sprintNum: (s.sprintNum as number) || 1,
          sprint: (s.sprint as string) || 'Sprint 1',
          day: dayStr,
          title: String(s.title || `Step ${i + 1}`),
          url: urlStr,
          assign: assignParts.join(' | '),
          targetMinutes: typeof s.targetMinutes === 'number' && s.targetMinutes >= 5 ? s.targetMinutes : undefined,
        };
      });
      const created = await roadmapApi.importProject(
        parsed.title,
        normalizedSteps,
        parsed.mode === 'PRACTICE' || parsed.mode === 'PRACTICE_DECK'
          ? ('PRACTICE' as RoadmapMode)
          : undefined
      );
      setImportOpen(false);
      setSelectedProjectId(created.id);
      if (created.steps[0]) setSelectedStepId(created.steps[0].id);
      setToast({ text: `Imported "${created.title}" as DRAFT.`, isErr: false });
      await loadProjects(true);
    } catch (e: unknown) {
      setToast({ text: (e as Error).message || 'Invalid JSON blueprint.', isErr: true });
    }
  };

  const renderMedia = (step: RoadmapStep) => {
    const vid = ytId(step.url);
    const lid = ytListId(step.url);
    if (vid) {
      const start = ytStartSec(step.url);
      const end = ytEndSec(step.url);
      const embedUrl = `https://www.youtube-nocookie.com/embed/${vid}?rel=0&modestbranding=1&fs=1${start > 0 ? `&start=${start}` : ''}${end > start ? `&end=${end}` : ''}`;
      return (
        <iframe
          key={step.id}
          className="w-full h-full border-0"
          referrerPolicy="strict-origin-when-cross-origin"
          src={embedUrl}
          title={step.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
        />
      );
    }
    if (lid) {
      return (
        <iframe
          className="w-full h-full border-0"
          referrerPolicy="strict-origin-when-cross-origin"
          src={`https://www.youtube-nocookie.com/embed/videoseries?list=${lid}&rel=0`}
          title={step.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
        />
      );
    }
    if (step.url) {
      return (
        <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#0C0E12]">
          <div className="font-mono text-xs text-[#4ADE80] font-bold">EXTERNAL STUDY RESOURCE</div>
          <div className="text-sm font-bold text-[#ECEFF4]">{step.title}</div>
          <a href={step.url} target="_blank" rel="noopener noreferrer" className="pd-pusher-orange px-4 py-2 text-xs font-mono font-bold uppercase">
            Open Resource
          </a>
        </div>
      );
    }
    return (
      <div className="h-full flex items-center justify-center p-6 text-center font-mono text-xs text-[#8B92A0] bg-[#0C0E12]">
        OFFLINE DRILL — OPEN FULLSCREEN STUDIO TO RECORD SESSION.
      </div>
    );
  };

  const fmtClock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const totalMins = currentProject?.totalMinutes || 0;
  const totalStr = totalMins >= 60 ? `${Math.floor(totalMins / 60)}h ${totalMins % 60}m` : `${totalMins}m`;

  return (
    <div className="max-w-7xl mx-auto px-4 py-5 space-y-4">
      {toast && (
        <div className={`pd-pod px-4 py-2.5 flex items-center justify-between text-xs font-mono ${toast.isErr ? 'border-[#FF471A] text-[#FECACA]' : 'border-[#4ADE80]/55 text-[#4ADE80]'}`}>
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} className="underline text-[#8B92A0]">Dismiss</button>
        </div>
      )}

      {loading ? (
        <div className="pd-pod p-8 text-center font-mono text-xs text-[#8B92A0]">Loading your private roadmaps...</div>
      ) : !currentProject ? (
        <div className="pd-pod p-10 text-center space-y-3">
          <div className="font-mono text-xs text-[#4ADE80] font-bold">CLEAN ROADMAP WORKSPACE</div>
          <div className="text-base font-bold text-[#ECEFF4]">No roadmaps imported yet for your account.</div>
          <p className="text-xs text-[#8B92A0] max-w-lg mx-auto">
            Import a structured JSON learning roadmap (or generate one with any AI using Copy AI Prompt). Store DRAFT roadmaps and activate multiple at a time.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <button onClick={openImportModal} className="pd-pusher-orange px-4 py-2 text-xs font-mono font-bold uppercase">+ Import JSON Roadmap</button>
            <button onClick={copyPrompt} className="pd-pusher px-4 py-2 text-xs font-mono font-bold uppercase">Copy AI Prompt</button>
          </div>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Left Column: Projects & Steps */}
          <div className="md:col-span-6 pd-pod p-4 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div className="flex flex-wrap gap-1.5">
                {projects.map(p => (
                  <button
                    key={p.id}
                    onClick={() => {
                      clickDetent(800);
                      setSelectedProjectId(p.id);
                      setSprintFilter('ALL');
                      setBalanceFilter('ALL');
                      if (p.steps[0]) setSelectedStepId((p.steps.find(s => !s.done) || p.steps[0]).id);
                    }}
                    className={`px-2.5 py-1.5 text-xs font-mono font-semibold uppercase ${p.id === currentProject.id ? 'pd-pusher-orange' : 'pd-pusher'}`}
                  >
                    {p.title.split(' ').slice(0, 2).join(' ')} ({p.mode === 'PRACTICE' ? 'DECK' : p.status})
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {currentProject.status === 'DRAFT' && (
                  <button onClick={() => handleActivate(currentProject.id)} className="pd-pusher px-2.5 py-1.5 border-[#FF471A] text-[#FF471A] text-xs font-mono font-semibold uppercase">
                    Activate
                  </button>
                )}
                <button
                  onClick={() => handleDeleteProject(currentProject.id)}
                  onBlur={() => setConfirmDeleteId(null)}
                  className={`pd-pusher px-2.5 py-1.5 text-xs font-mono font-semibold uppercase ${confirmDeleteId === currentProject.id ? 'border-[#FF471A] text-[#FF471A]' : 'text-[#8B92A0]'}`}
                >
                  {confirmDeleteId === currentProject.id ? 'Confirm?' : 'Delete'}
                </button>
                <button onClick={openImportModal} className="pd-pusher px-2.5 py-1.5 text-xs font-mono font-semibold uppercase">+ JSON</button>
              </div>
            </div>

            {/* Practice Balance KPI Strip */}
            {isPractice && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="dial-well p-2.5">
                  <div className="font-mono text-[9px] text-[#8B92A0] uppercase">Explored</div>
                  <div className="font-mono text-sm font-extrabold text-[#38BDF8]">
                    {currentProject.exploredSteps || 0} / {currentProject.steps.length}
                  </div>
                </div>
                <div className="dial-well p-2.5">
                  <div className="font-mono text-[9px] text-[#8B92A0] uppercase">Invested</div>
                  <div className="font-mono text-sm font-extrabold text-[#ECEFF4]">{totalStr}</div>
                </div>
                <div className="dial-well p-2.5">
                  <div className="font-mono text-[9px] text-[#8B92A0] uppercase">Balanced</div>
                  <div className="font-mono text-sm font-extrabold text-[#4ADE80]">{currentProject.balancedSteps || 0}</div>
                </div>
                <div className="dial-well p-2.5">
                  <div className="font-mono text-[9px] text-[#8B92A0] uppercase">Over-Spent</div>
                  <div className="font-mono text-sm font-extrabold text-[#FBBF24]">{currentProject.overSpentSteps || 0}</div>
                </div>
              </div>
            )}

            {isPractice && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { k: 'ALL', label: 'All' },
                    { k: 'NEW', label: 'Unexplored' },
                    { k: 'ACTIVE', label: 'Active' },
                    { k: 'BALANCED', label: 'Balanced' },
                    { k: 'OVER_SPENT', label: 'Over-Spent' },
                  ] as Array<{ k: 'ALL' | StepBalanceStatus; label: string }>).map(ch => (
                    <button
                      key={ch.k}
                      type="button"
                      onClick={() => { clickDetent(740); setBalanceFilter(ch.k); }}
                      className={`px-2 py-1 rounded-full font-mono text-[10px] font-bold border transition-colors cursor-pointer ${
                        balanceFilter === ch.k
                          ? ch.k === 'OVER_SPENT'
                            ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#FBBF24]'
                            : 'bg-[#4ADE80]/12 border-[#4ADE80]/55 text-[#4ADE80]'
                          : 'bg-[#121419] border-[#262B35] text-[#8B92A0] hover:text-[#ECEFF4]'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={suggestNextUnexplored}
                  className="pd-pusher-orange px-2.5 py-1 text-[10px] font-mono font-bold uppercase inline-flex items-center gap-1"
                >
                  <Compass size={12} />
                  Next Unexplored
                </button>
              </div>
            )}

            {sprintNums.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={sprintFilter === 'ALL'}
                  onClick={() => { clickDetent(760); setSprintFilter('ALL'); }}
                  className={`${sprintFilter === 'ALL' ? 'pd-pusher-mint' : 'pd-pusher'} px-2.5 py-1 text-xs font-mono font-semibold uppercase flex flex-col items-start gap-1`}
                >
                  <span>All {currentProject.steps.length}</span>
                  <div className="flex gap-0.5 w-full min-w-[46px]">
                    {currentProject.steps.slice(0, 8).map(st => (
                      <span
                        key={st.id}
                        className={`flex-1 h-1 rounded-sm ${
                          isPractice
                            ? st.balanceStatus === 'OVER_SPENT'
                              ? 'bg-[#F59E0B]'
                              : (st.practicedMinutes || 0) > 0
                              ? 'bg-[#4ADE80]'
                              : 'bg-[#2B313F]'
                            : st.done
                            ? 'bg-[#4ADE80]'
                            : 'bg-[#2B313F]'
                        }`}
                      />
                    ))}
                  </div>
                </button>
                {sprintNums.map(n => {
                  const spSteps = currentProject.steps.filter(s => s.sprintNum === n);
                  const spDone = spSteps.filter(s => (isPractice ? (s.practicedMinutes || 0) > 0 : s.done)).length;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={sprintFilter === n}
                      onClick={() => { clickDetent(760); setSprintFilter(n); }}
                      className={`${sprintFilter === n ? 'pd-pusher-mint' : 'pd-pusher'} px-2.5 py-1 text-xs font-mono font-semibold uppercase flex flex-col items-start gap-1`}
                    >
                      <span>{isPractice ? `LVL ${n}` : `Sprint ${n}`} · {spDone}/{spSteps.length}</span>
                      <div className="flex gap-0.5 w-full min-w-[48px]">
                        {spSteps.slice(0, 8).map(st => (
                          <span
                            key={st.id}
                            className={`flex-1 h-1 rounded-sm ${
                              isPractice
                                ? st.balanceStatus === 'OVER_SPENT'
                                  ? 'bg-[#F59E0B]'
                                  : (st.practicedMinutes || 0) > 0
                                  ? 'bg-[#4ADE80]'
                                  : 'bg-[#2B313F]'
                                : st.done
                                ? 'bg-[#4ADE80]'
                                : 'bg-[#2B313F]'
                            }`}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5 max-h-[620px] overflow-y-auto custom-scrollbar pr-1">
              {visibleSteps.length === 0 ? (
                <div className="dial-well p-6 text-center font-mono text-xs text-[#8B92A0]">
                  No exercises match this filter.
                </div>
              ) : (
                visibleSteps.map((s, idx) => {
                  const isSel = activeStep?.id === s.id;
                  const isNext = !isPractice && nextStep?.id === s.id && currentProject.status === 'ACTIVE';
                  const badge = balanceBadge(s.balanceStatus || 'NEW');
                  const target = s.targetMinutes || 30;
                  const practiced = s.practicedMinutes || 0;
                  const fillPct = Math.min(100, Math.round((practiced / Math.max(1, target)) * 100));
                  return (
                    <div
                      key={s.id}
                      onClick={() => { clickDetent(840); setSelectedStepId(s.id); }}
                      className={`cursor-pointer p-3 rounded-md border flex flex-col gap-2 transition-colors ${isSel ? 'border-[#FF471A] bg-[#1D1A1F]' : 'border-[#262B35] bg-[#14171D] hover:border-[#3A404E]'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            onClick={e => { e.stopPropagation(); handleToggleStep(s.id); }}
                            className={`habit-link ${s.done ? 'on' : ''} w-8 h-6 rounded font-mono text-xs font-bold flex-shrink-0`}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </button>
                          <div className="min-w-0">
                            <div className={`text-xs font-semibold truncate ${s.done && !isPractice ? 'line-through text-[#6B7280]' : 'text-[#ECEFF4]'}`}>{s.title}</div>
                            <div className="font-mono text-[11px] text-[#8B92A0]">{s.day} · {s.sprint}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {isPractice ? (
                            <span className={`px-1.5 py-0.5 rounded-full border font-mono text-[9px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                          ) : (
                            <>
                              {practiced > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#1E232D] border border-[#2E3545] font-mono text-[9px] text-[#94A3B8]">
                                  {fmtMinutes(practiced)}
                                </span>
                              )}
                              {isNext && <span className="font-mono text-[10px] text-[#FF471A] font-bold">UP NEXT</span>}
                            </>
                          )}
                        </div>
                      </div>
                      {isPractice && (
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-1.5 rounded-full bg-[#111318] overflow-hidden border border-[#232833]">
                            <div className="h-full rounded-full transition-all duration-200" style={{ width: `${fillPct}%`, backgroundColor: badge.barColor }} />
                          </div>
                          <span className="font-mono text-[10px] text-[#8B92A0] whitespace-nowrap">
                            {fmtMinutes(practiced)} / {target}m · {s.sessionCount || 0}x
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Studio + Activity Log + Quick Reference */}
          <div className="md:col-span-6 space-y-4">
            {activeStep && (
              <div className="pd-pod p-4 space-y-3">
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div>
                    <div className="font-mono text-xs text-[#FF471A]">COCKPIT STUDIO · {activeStep.day}</div>
                    <div className="text-base font-bold text-[#ECEFF4]">{activeStep.title}</div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      aria-pressed={showGuide}
                      onClick={() => setShowGuide(g => !g)}
                      className={`${showGuide ? 'pd-pusher-mint' : 'pd-pusher'} px-2.5 py-1.5 text-xs font-mono`}
                    >
                      Guide
                    </button>
                    <button onClick={openStudio} className="pd-pusher-orange px-3 py-1.5 text-xs font-mono font-semibold uppercase">Fullscreen Studio</button>
                  </div>
                </div>

                {showGuide && (
                  <div className="dial-well p-3 space-y-2 text-xs">
                    <div className="font-mono text-[11px] font-bold text-[#4ADE80]">HOW TO USE ROADMAPS EFFECTIVELY</div>
                    <div className="grid grid-cols-1 gap-2">
                      {ROADMAP_GUIDE_TIPS.map(tip => (
                        <div key={tip.title} className="p-2 rounded bg-[#161920] border border-[#242933]">
                          <div className="font-mono font-bold text-[#ECEFF4]">{tip.title}</div>
                          <div className="text-[#A0A7B4] mt-0.5">{tip.desc}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeStep.balanceStatus === 'OVER_SPENT' && (
                  <div className="rounded-lg border border-[#F59E0B]/55 bg-[#F59E0B]/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#FDE68A]">
                    <span className="inline-flex items-center gap-2">
                      <AlertTriangle size={14} className="text-[#FBBF24] flex-shrink-0" />
                      <span>
                        Over-spent ({fmtMinutes(activeStep.practicedMinutes)} / {activeStep.targetMinutes}m target). Try an unexplored exercise next.
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={suggestNextUnexplored}
                      className="px-2.5 py-1 rounded bg-[#F59E0B]/20 border border-[#F59E0B]/55 text-[#FBBF24] font-mono text-[10px] font-bold uppercase cursor-pointer"
                    >
                      Switch to Unexplored
                    </button>
                  </div>
                )}

                <div className="aspect-video rounded-md overflow-hidden border border-[#2A2F3A] bg-[#0C0E12]">
                  {renderMedia(activeStep)}
                </div>

                {(isPractice || (activeStep.practicedMinutes || 0) > 0) && (() => {
                  const badge = balanceBadge(activeStep.balanceStatus || 'NEW');
                  const target = activeStep.targetMinutes || 30;
                  const practiced = activeStep.practicedMinutes || 0;
                  const pct = Math.min(100, Math.round((practiced / Math.max(1, target)) * 100));
                  return (
                    <div className="dial-well p-3 space-y-1.5">
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="text-[#8B92A0]">EXERCISE TIME BUDGET</span>
                        <span className="font-bold text-[#ECEFF4]">
                          {fmtMinutes(practiced)} / {target}m · {activeStep.sessionCount || 0} {activeStep.sessionCount === 1 ? 'session' : 'sessions'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#191D26] overflow-hidden border border-[#232833]">
                        <div className="h-full rounded-full transition-all duration-200" style={{ width: `${pct}%`, backgroundColor: badge.barColor }} />
                      </div>
                    </div>
                  );
                })()}

                <div className="dial-well p-3 text-xs text-[#D1D5DB]">
                  <div className="font-mono text-xs text-[#8B92A0] mb-1">ASSIGNMENT</div>
                  {activeStep.assign || 'Complete the practice exercise for this step and log your session.'}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button onClick={openStudio} className="pd-pusher-mint flex-1 py-2 text-xs font-mono font-semibold uppercase">
                    Record Timed Session
                  </button>
                  <button
                    type="button"
                    disabled={quickLogging}
                    onClick={() => quickLogSession(15)}
                    className="pd-pusher px-3 py-2 text-xs font-mono font-semibold uppercase inline-flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Plus size={12} />
                    15m
                  </button>
                  <button onClick={() => handleToggleStep(activeStep.id)} className="pd-pusher-orange flex-1 py-2 text-xs font-mono font-semibold uppercase">
                    {activeStep.done ? 'Step Completed' : 'Complete Target Step'}
                  </button>
                </div>
              </div>
            )}

            {(() => {
              const filteredLogs = logScope === 'step' && activeStep
                ? currentProject.activityLogs.filter(l => l.stepId === activeStep.id)
                : currentProject.activityLogs;
              return (
                <div className="pd-pod p-4 space-y-2.5">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <span className="font-mono text-xs font-bold">STUDIO ACTIVITY LOG</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLogScope('step')}
                        className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border cursor-pointer ${
                          logScope === 'step'
                            ? 'bg-[#4ADE80]/12 border-[#4ADE80]/55 text-[#4ADE80]'
                            : 'bg-[#121419] border-[#262B35] text-[#8B92A0]'
                        }`}
                      >
                        This Step
                      </button>
                      <button
                        type="button"
                        onClick={() => setLogScope('all')}
                        className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border cursor-pointer ${
                          logScope === 'all'
                            ? 'bg-[#4ADE80]/12 border-[#4ADE80]/55 text-[#4ADE80]'
                            : 'bg-[#121419] border-[#262B35] text-[#8B92A0]'
                        }`}
                      >
                        All ({currentProject.activityLogs.length})
                      </button>
                    </div>
                  </div>
                  <div className="font-mono text-[11px] font-bold text-[#4ADE80]">
                    TOTAL INVESTED: {totalStr} · {filteredLogs.length}{' '}
                    {filteredLogs.length === 1 ? 'SESSION' : 'SESSIONS'}
                  </div>
                  <div className="dial-well p-3 space-y-2 max-h-60 overflow-y-auto custom-scrollbar">
                    {filteredLogs.length === 0 ? (
                      <div className="text-xs text-[#8B92A0]">
                        {logScope === 'step'
                          ? 'No sessions recorded yet for this exercise.'
                          : 'No studio sessions recorded yet.'}
                      </div>
                    ) : (
                      filteredLogs.map(l => (
                        <div key={l.id} className="pb-2 border-b border-[#222630] last:border-b-0 last:pb-0 flex justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate text-[#ECEFF4]">{l.stepTitle}</div>
                            <div className="text-xs text-[#8B92A0]">{l.note}</div>
                          </div>
                          <div className="font-mono text-right flex-shrink-0 text-xs">
                            <div className="font-bold text-[#4ADE80]">{l.durationMinutes}m</div>
                            <div className="text-[#7C8494]">{new Date(l.startedAt).toLocaleDateString()}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </section>
      )}

      {/* Fullscreen Distraction-Free Studio */}
      {fsOpen && activeStep && (
        <div ref={fsRef} className="fixed inset-0 z-50 bg-[#0B0D11] flex flex-col">
          <div className="bg-[#161920] border-b border-[#2A2F3A] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-mono text-xs text-[#FF471A]">{activeStep.day} · {activeStep.sprint}</div>
              <div className="text-base font-bold text-[#ECEFF4]">{activeStep.title}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded bg-[#121419] border border-[#2A2F3A] font-mono text-xs font-bold text-[#ECEFF4]">
                REC {fmtClock(recSec)}
              </span>
              <button onClick={() => setRecRunning(r => !r)} className="pd-pusher px-3 py-1.5 text-xs font-mono font-semibold uppercase">
                {recRunning ? 'Pause Rec' : 'Resume Rec'}
              </button>
              <button onClick={toggleOsFullscreen} className="pd-pusher px-3 py-1.5 text-xs font-mono font-semibold uppercase">+ OS Fullscreen</button>
              <button onClick={closeStudio} className="pd-pusher px-3 py-1.5 text-xs font-mono font-semibold uppercase">Exit</button>
            </div>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            <div className="lg:col-span-9 min-h-0 p-4 flex items-center justify-center bg-[#080A0D] overflow-hidden">
              <div className="w-full max-w-4xl max-h-full aspect-video rounded-md overflow-hidden border border-[#2A2F3A]">
                {renderMedia(activeStep)}
              </div>
            </div>
            <div className="lg:col-span-3 min-h-0 bg-[#14171D] border-l border-[#262B35] p-5 flex flex-col justify-between gap-4 overflow-y-auto">
              <div className="space-y-3">
                <div className="dial-well p-3 text-xs text-[#D1D5DB]">
                  <div className="font-mono text-xs text-[#8B92A0] mb-1">ASSIGNMENT</div>
                  {activeStep.assign || 'Focused practice'}
                </div>
                <div className="space-y-1">
                  <label className="font-mono text-xs text-[#8B92A0]">SESSION LOG NOTE</label>
                  <textarea
                    value={sessionNote}
                    onChange={e => setSessionNote(e.target.value)}
                    rows={4}
                    className="w-full bg-[#121419] text-[#ECEFF4] border border-[#2C313D] rounded p-2.5 text-xs"
                    placeholder="What did you build, learn, or practice in this session?"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <button onClick={() => commitSession(true)} className="pd-pusher-orange w-full py-2.5 text-xs font-mono font-bold uppercase">
                  Save Log &amp; Complete Step
                </button>
                <button onClick={() => commitSession(false)} className="pd-pusher-mint w-full py-2 text-xs font-mono font-bold uppercase">
                  Save Activity Only
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Import JSON Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="pd-pod w-full max-w-2xl p-5 space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-mono text-xs font-bold">IMPORT ROADMAP JSON BLUEPRINT (SAVED AS DRAFT)</span>
              <button onClick={() => setImportOpen(false)} className="pd-pusher px-2.5 py-1 text-xs font-mono">Close</button>
            </div>
            <div className="dial-well p-3 space-y-1.5 text-xs text-[#CBD2DF]">
              <div className="font-mono text-[11px] font-bold text-[#4ADE80]">HOW TO USE ROADMAP JSON EFFECTIVELY</div>
              <ul className="list-disc pl-4 space-y-1 text-[#A0A7B4]">
                <li><span className="text-[#ECEFF4] font-mono">title</span>: Name the skill or curriculum (e.g. &quot;30-Day Skill Mastery Roadmap&quot;).</li>
                <li><span className="text-[#ECEFF4] font-mono">steps[]</span>: Group milestones using <span className="font-mono text-[#ECEFF4]">sprintNum</span>, <span className="font-mono text-[#ECEFF4]">sprint</span>, and <span className="font-mono text-[#ECEFF4]">day</span> for clean filtering.</li>
                <li><span className="text-[#ECEFF4] font-mono">url</span>: YouTube videos/playlists embed directly inside Cockpit Studio; other links open as external resources.</li>
                <li><span className="text-[#ECEFF4] font-mono">assign</span>: Write one concrete, hands-on drill per step so sessions stay action-focused.</li>
                <li><strong>Multiple Active:</strong> Store unlimited <strong>DRAFT</strong> roadmaps and activate multiple roadmaps whenever you want.</li>
              </ul>
            </div>
            <textarea
              value={blueprintText}
              onChange={e => setBlueprintText(e.target.value)}
              rows={12}
              className="w-full bg-[#121419] text-[#ECEFF4] border border-[#2C313D] rounded p-3 font-mono text-xs"
            />
            <div className="flex justify-between items-center gap-2">
              <button onClick={copyPrompt} className="pd-pusher px-3 py-1.5 text-xs font-mono">Copy AI Prompt</button>
              <button onClick={handleImport} className="pd-pusher-orange px-4 py-1.5 text-xs font-mono font-bold uppercase">Import as DRAFT</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
