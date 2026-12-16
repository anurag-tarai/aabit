import { api } from './client';

export interface HabitInput {
  category: string;
  name: string;
}

export interface HabitRow {
  id: string;
  category: string;
  name: string;
  sortOrder: number;
  checks: Record<string, boolean>;
  doneDays: number;
  totalDays: number;
  pct: number;
}

export interface TemplateSummary {
  id: string;
  lineageId: string;
  version: number;
  title: string;
  isActive: boolean;
  createdAt: string;
}

export interface WeekViewResponse {
  activeTemplate: TemplateSummary | null;
  versions: TemplateSummary[];
  weekStart: string;
  weekEnd: string;
  rows: HabitRow[];
  overallPct: number;
  todayDone: number;
  totalHabits: number;
}

export interface RuleItem {
  id?: string;
  ruleGroup: string;
  content: string;
  sortOrder?: number;
}

export interface RoadmapStep {
  id: string;
  sprintNum: number;
  sprint: string;
  day: string;
  title: string;
  url: string;
  assign: string;
  done: boolean;
  sortOrder: number;
}

export interface RoadmapActivityLog {
  id: string;
  projectId: string;
  stepId: string | null;
  stepTitle: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  note: string;
}

export interface RoadmapProject {
  id: string;
  title: string;
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED';
  createdAt: string;
  completedAt: string | null;
  totalMinutes: number;
  steps: RoadmapStep[];
  activityLogs: RoadmapActivityLog[];
}

export interface BackupConfig {
  githubRepo: string;
  githubBranch: string;
  hasToken: boolean;
  enabled: boolean;
  lastBackupAt: string | null;
  lastStatus: string;
}

export const trackerApi = {
  getWeek: (date?: string, templateId?: string) =>
    api.get<WeekViewResponse>('/tracker/week', { params: { date, templateId } }).then(r => r.data),
  createFresh: (title: string, habits: HabitInput[]) =>
    api.post<TemplateSummary>('/tracker/fresh', { title, habits }).then(r => r.data),
  forkActive: (title: string, habits: HabitInput[]) =>
    api.post<TemplateSummary>('/tracker/fork', { title, habits }).then(r => r.data),
  toggle: (habitId: string, logDate: string) =>
    api.put<{ completed: boolean }>('/tracker/toggle', { habitId, logDate }).then(r => r.data),
  getRules: () => api.get<RuleItem[]>('/tracker/rules').then(r => r.data),
  saveRules: (rules: RuleItem[]) => api.put<RuleItem[]>('/tracker/rules', { rules }).then(r => r.data),
  deleteTemplate: (templateId: string) => api.delete<void>(`/tracker/${templateId}`).then(r => r.data),
};

export const roadmapApi = {
  list: () => api.get<RoadmapProject[]>('/roadmaps').then(r => r.data),
  importProject: (title: string, steps: Array<{ sprintNum?: number; sprint?: string; day?: string; title: string; url?: string; assign?: string }>) =>
    api.post<RoadmapProject>('/roadmaps/import', { title, steps }).then(r => r.data),
  activate: (projectId: string) =>
    api.post<RoadmapProject>(`/roadmaps/${projectId}/activate`).then(r => r.data),
  toggleStep: (stepId: string) =>
    api.patch<RoadmapProject>(`/roadmaps/steps/${stepId}/toggle`).then(r => r.data),
  logActivity: (payload: { projectId: string; stepId?: string; startedAt?: string; endedAt?: string; durationMinutes: number; note: string }) =>
    api.post<RoadmapActivityLog>('/roadmaps/activity', payload).then(r => r.data),
  deleteProject: (projectId: string) =>
    api.delete<void>(`/roadmaps/${projectId}`).then(r => r.data),
};

export const backupApi = {
  getConfig: () => api.get<BackupConfig>('/backups/config').then(r => r.data),
  saveConfig: (payload: { githubRepo: string; githubBranch: string; githubToken: string; enabled: boolean }) =>
    api.put<BackupConfig>('/backups/config', payload).then(r => r.data),
  backupNow: () => api.post<{ status: string }>('/backups/now').then(r => r.data),
  exportJson: () => api.get<string>('/backups/export', { responseType: 'text' }).then(r => r.data),
};
