import { api } from './client';

export type TimelinePriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type TimelineTaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';

export interface DefBreakdown {
  habitsPts: number;
  tasksPts: number;
  roadmapPts: number;
  journalPts: number;
}

export interface TimelineHighlight {
  id: string;
  text: string;
  tag: 'day-highlight';
}

export interface TimelineHabit {
  id: string;
  name: string;
  category: string;
  noExcuse: boolean;
  done: boolean;
}

export interface TimelineTask {
  id: string;
  title: string;
  priority: TimelinePriority;
  status: TimelineTaskStatus;
  done: boolean;
  fromEvent: boolean;
}

export interface TimelineEvent {
  id: string;
  title: string;
  isHoliday: boolean;
  linkedTaskId: string | null;
}

export interface TimelineDay {
  date: string;
  dayOfMonth: number;
  monthShort: string;
  dayOfWeek: string;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  isWeekend: boolean;
  isHoliday: boolean;
  defScore: number;
  defBreakdown: DefBreakdown;
  roadmapMinutes: number;
  journalCount: number;
  highlight: TimelineHighlight | null;
  habits: TimelineHabit[];
  tasks: TimelineTask[];
  events: TimelineEvent[];
}

export interface TimelineRangeResponse {
  from: string;
  to: string;
  today: string;
  timezone: string;
  days: TimelineDay[];
}

export interface UpsertHighlightResponse {
  highlight: TimelineHighlight | null;
}

export interface CreateTimelineEventPayload {
  date: string;
  title: string;
  isHoliday: boolean;
  tz?: string;
}

export interface CreateTimelineEventResponse {
  id: string;
  date: string;
  title: string;
  isHoliday: boolean;
  linkedTaskId: string | null;
}

export interface CreateTimelineTaskPayload {
  date: string;
  title: string;
  priority: TimelinePriority;
  estimatedMinutes?: number;
  tz?: string;
}

export function getLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

export function computeLocalDef(day: TimelineDay): {
  defScore: number;
  defBreakdown: DefBreakdown;
} {
  const hTotal = day.habits.length;
  const hDone = day.habits.filter((h) => h.done).length;
  const habitsPts = hTotal > 0 ? Math.round((hDone / hTotal) * 40) : 0;

  const tTotal = day.tasks.length;
  const tDone = day.tasks.filter((t) => t.done).length;
  const tasksPts = tTotal > 0 ? Math.round((tDone / tTotal) * 30) : 0;

  const roadmapPts = Math.min(15, Math.round((Math.max(0, day.roadmapMinutes) / 30) * 15));
  const hasHighlight = Boolean(day.highlight && day.highlight.text.trim().length > 0);
  const journalPts = day.journalCount > 0 || hasHighlight ? 15 : 0;

  return {
    defScore: Math.min(100, habitsPts + tasksPts + roadmapPts + journalPts),
    defBreakdown: { habitsPts, tasksPts, roadmapPts, journalPts },
  };
}

export interface DayKindMeta {
  kind: 'holiday' | 'today' | 'weekend' | 'weekday' | 'past' | 'past-low';
  label: string;
  color: string;
  bg: string;
  border: string;
}

export function getDayKindMeta(day: TimelineDay): DayKindMeta {
  if (day.isHoliday) {
    return {
      kind: 'holiday',
      label: 'HOLIDAY',
      color: '#A78BFA',
      bg: 'rgba(167,139,250,0.14)',
      border: 'rgba(167,139,250,0.52)',
    };
  }
  if (day.isToday) {
    return {
      kind: 'today',
      label: 'TODAY',
      color: '#FF471A',
      bg: 'rgba(255,71,26,0.16)',
      border: 'rgba(255,71,26,0.58)',
    };
  }
  if (day.isFuture && day.isWeekend) {
    return {
      kind: 'weekend',
      label: 'SAT/SUN',
      color: '#F59E0B',
      bg: 'rgba(245,158,11,0.14)',
      border: 'rgba(245,158,11,0.5)',
    };
  }
  if (day.isFuture) {
    return {
      kind: 'weekday',
      label: 'WEEKDAY',
      color: '#94A3B8',
      bg: 'rgba(148,163,184,0.1)',
      border: 'rgba(148,163,184,0.34)',
    };
  }
  if (day.defScore >= 60) {
    return {
      kind: 'past',
      label: 'HIGH DEF',
      color: '#4ADE80',
      bg: 'rgba(74,222,128,0.12)',
      border: 'rgba(74,222,128,0.48)',
    };
  }
  return {
    kind: 'past-low',
    label: 'LOW DEF',
    color: '#FF471A',
    bg: 'rgba(255,71,26,0.12)',
    border: 'rgba(255,71,26,0.45)',
  };
}

export const timelineApi = {
  getRange: (from: string, to: string, tz: string = getLocalTimezone()) =>
    api
      .get<TimelineRangeResponse>('/timeline', {
        params: { from, to, tz },
      })
      .then((r) => r.data),

  upsertHighlight: (date: string, text: string, tz: string = getLocalTimezone()) =>
    api
      .put<UpsertHighlightResponse>(`/timeline/highlights/${date}`, { text, tz })
      .then((r) => r.data),

  createEvent: (payload: CreateTimelineEventPayload) =>
    api
      .post<CreateTimelineEventResponse>('/timeline/events', {
        ...payload,
        tz: payload.tz ?? getLocalTimezone(),
      })
      .then((r) => r.data),

  deleteEvent: (id: string) =>
    api.delete<void>(`/timeline/events/${id}`).then((r) => r.data),

  createTask: (payload: CreateTimelineTaskPayload) =>
    api
      .post<TimelineTask>('/timeline/tasks', {
        ...payload,
        tz: payload.tz ?? getLocalTimezone(),
      })
      .then((r) => r.data),
};
