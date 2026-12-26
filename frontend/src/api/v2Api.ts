import { api } from './client';

export interface HabitInput {
  category: string;
  name: string;
  noExcuse?: boolean;
}

export interface HabitRow {
  id: string;
  category: string;
  name: string;
  sortOrder: number;
  noExcuse: boolean;
  brokenWarning: boolean;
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
  brokenNoExcuseHabits: string[];
}

export interface NoExcuseStatusResponse {
  redWarning: boolean;
  brokenHabits: string[];
}

export interface RuleItem {
  id?: string;
  ruleGroup: string;
  content: string;
  sortOrder?: number;
}

export type RoadmapMode = 'LINEAR' | 'PRACTICE';
export type StepBalanceStatus = 'NEW' | 'ACTIVE' | 'BALANCED' | 'OVER_SPENT';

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
  targetMinutes: number;
  practicedMinutes: number;
  sessionCount: number;
  lastPracticedAt: string | null;
  balanceStatus: StepBalanceStatus;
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
  mode: RoadmapMode;
  createdAt: string;
  completedAt: string | null;
  totalMinutes: number;
  exploredSteps: number;
  balancedSteps: number;
  overSpentSteps: number;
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
  getNoExcuseStatus: () =>
    api.get<NoExcuseStatusResponse>('/tracker/no-excuse-status').then(r => r.data),
  toggleNoExcuse: (habitId: string) =>
    api.patch<{ noExcuse: boolean }>(`/tracker/habits/${habitId}/no-excuse`).then(r => r.data),
  getRules: () => api.get<RuleItem[]>('/tracker/rules').then(r => r.data),
  saveRules: (rules: RuleItem[]) => api.put<RuleItem[]>('/tracker/rules', { rules }).then(r => r.data),
  deleteTemplate: (templateId: string) => api.delete<void>(`/tracker/${templateId}`).then(r => r.data),
};

export const roadmapApi = {
  list: () => api.get<RoadmapProject[]>('/roadmaps').then(r => r.data),
  importProject: (
    title: string,
    steps: Array<{
      sprintNum?: number;
      sprint?: string;
      day?: string;
      title: string;
      url?: string;
      assign?: string;
      targetMinutes?: number;
    }>,
    mode?: RoadmapMode
  ) => api.post<RoadmapProject>('/roadmaps/import', { title, steps, mode }).then(r => r.data),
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

// ─── Tasks Module ─────────────────────────────────────────────────────────────
export type TaskPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type TaskGateType = 'NONE' | 'HIGH_OVERDUE' | 'MEDIUM_DEBT' | 'LOW_DEBT';

export interface TaskCategory {
  id: string;
  name: string;
  color: string;
  totalTasks: number;
  doneTasks: number;
}

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
  sortOrder: number;
}

export interface TaskItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  title: string;
  priority: TaskPriority;
  deadline: string;
  estimatedMinutes: number;
  status: TaskStatus;
  spentSeconds: number;
  extraSeconds: number;
  activeSessionStart: string | null;
  isPaused: boolean;
  pauseStartedAt: string | null;
  pauseReason: string | null;
  note: string;
  completedAt: string | null;
  completedLate: boolean;
  createdAt: string;
  overdue: boolean;
  allowedUnderGate: boolean;
  allowReschedule: boolean;
  subtasks: TaskSubtask[];
}

export interface TaskGateStatus {
  locked: boolean;
  gateType: TaskGateType;
  overdueHighCount: number;
  openHighCount: number;
  pendingMediumCount: number;
  mediumThreshold: number;
  pendingLowCount: number;
  lowThreshold: number;
  requiredCompletions: number;
  completedInGate: number;
  message: string;
}

export interface TasksDashboardResponse {
  categories: TaskCategory[];
  tasks: TaskItem[];
  gate: TaskGateStatus;
  serverNow: string;
}

export const tasksApi = {
  getDashboard: () => api.get<TasksDashboardResponse>('/tasks').then(r => r.data),
  getGateStatus: () => api.get<TaskGateStatus>('/tasks/gate').then(r => r.data),
  createCategory: (payload: { name: string; color?: string }) =>
    api.post<TaskCategory>('/tasks/categories', payload).then(r => r.data),
  deleteCategory: (categoryId: string) =>
    api.delete<void>(`/tasks/categories/${categoryId}`).then(r => r.data),
  createTask: (payload: {
    categoryId: string;
    title: string;
    priority: TaskPriority;
    deadline: string;
    estimatedMinutes: number;
    allowReschedule?: boolean;
  }) => api.post<TaskItem>('/tasks', payload).then(r => r.data),
  startTask: (taskId: string) => api.post<TaskItem>(`/tasks/${taskId}/start`).then(r => r.data),
  pauseTask: (taskId: string, reason?: string) =>
    api.post<TaskItem>(`/tasks/${taskId}/pause`, { reason }).then(r => r.data),
  resumeTask: (taskId: string) => api.post<TaskItem>(`/tasks/${taskId}/resume`).then(r => r.data),
  parkTask: (taskId: string) => api.post<TaskItem>(`/tasks/${taskId}/park`).then(r => r.data),
  completeTask: (taskId: string, note?: string) =>
    api.post<TaskItem>(`/tasks/${taskId}/complete`, { note }).then(r => r.data),
  updateTask: (
    taskId: string,
    payload: {
      categoryId: string;
      title: string;
      priority: TaskPriority;
      deadline: string;
      estimatedMinutes: number;
    }
  ) => api.put<TaskItem>(`/tasks/${taskId}`, payload).then(r => r.data),
  addSubtask: (taskId: string, title: string) =>
    api.post<TaskItem>(`/tasks/${taskId}/subtasks`, { title }).then(r => r.data),
  toggleSubtask: (subtaskId: string) =>
    api.patch<TaskItem>(`/tasks/subtasks/${subtaskId}/toggle`).then(r => r.data),
  deleteSubtask: (subtaskId: string) =>
    api.delete<TaskItem>(`/tasks/subtasks/${subtaskId}`).then(r => r.data),
  deleteTask: (taskId: string) => api.delete<void>(`/tasks/${taskId}`).then(r => r.data),
};
