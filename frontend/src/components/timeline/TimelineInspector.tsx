import { useNavigate } from 'react-router-dom';
import {
  X,
  Check,
  Trash2,
  ArrowUpRight,
  Plus,
  Pencil,
  CalendarPlus,
} from 'lucide-react';
import {
  getDayKindMeta,
  type TimelineDay,
  type TimelineEvent,
  type TimelinePriority,
} from '../../api/timelineApi';

function priorityColor(priority: TimelinePriority): string {
  if (priority === 'HIGH') return '#FF471A';
  if (priority === 'MEDIUM') return '#F59E0B';
  return '#64748B';
}

interface TimelineInspectorProps {
  open: boolean;
  day: TimelineDay | null;
  togglingHabitIds: Set<string>;
  onClose: () => void;
  onToggleHabit: (date: string, habitId: string) => void;
  onOpenAddTask: (day: TimelineDay) => void;
  onOpenHighlight: (day: TimelineDay) => void;
  onOpenAddEvent: (day: TimelineDay) => void;
  onRequestDeleteEvent: (day: TimelineDay, event: TimelineEvent) => void;
}

export const TimelineInspector = ({
  open,
  day,
  togglingHabitIds,
  onClose,
  onToggleHabit,
  onOpenAddTask,
  onOpenHighlight,
  onOpenAddEvent,
  onRequestDeleteEvent,
}: TimelineInspectorProps) => {
  const navigate = useNavigate();

  const meta = day ? getDayKindMeta(day) : null;
  const hDone = day ? day.habits.filter((h) => h.done).length : 0;
  const tDone = day ? day.tasks.filter((t) => t.done).length : 0;
  const year = day ? day.date.slice(0, 4) : '';
  const canScheduleTask = Boolean(day && (day.isToday || day.isFuture));

  return (
    <>
      <div
        className={`tl-drawer-backdrop ${open ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`tl-drawer ${open ? 'open' : ''}`}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? 'true' : undefined}
        aria-hidden={!open}
        aria-label="Day inspector"
      >
        {day && meta && (
          <>
            <div className="tl-dr-head">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="tl-mono text-[10.5px] text-[#8B92A0] tracking-wider">
                    {day.dayOfWeek}, {day.monthShort} {day.dayOfMonth}, {year}
                  </span>
                  <span
                    className="tl-status-pill"
                    style={{
                      color: meta.color,
                      background: meta.bg,
                      border: `1px solid ${meta.border}`,
                    }}
                  >
                    {meta.label}
                  </span>
                </div>
                <h2 className="m-0 mt-1 text-[21px] font-extrabold tracking-tight text-[#ECEFF4] truncate">
                  {day.isToday
                    ? 'Today'
                    : day.isHoliday
                      ? day.events.find((e) => e.isHoliday)?.title || 'Holiday'
                      : `${day.monthShort} ${day.dayOfMonth}`}
                </h2>
              </div>
              <button
                type="button"
                className="tl-icon-close"
                aria-label="Close panel"
                onClick={onClose}
              >
                <X size={14} />
              </button>
            </div>

            <div className="tl-dr-body">
              {/* DEF Readout */}
              <section>
                <div className="tl-sec-label">
                  <span>Daily Effort Frequency</span>
                  <span style={{ color: meta.color }}>{day.roadmapMinutes}m study</span>
                </div>
                <div className="tl-def-readout">
                  <div className="tl-def-hz" style={{ color: meta.color }}>
                    {day.defScore}
                    <small>Hz</small>
                  </div>
                  <span className="tl-mono text-[10px] text-[#8B92A0]">/ 100 MAX</span>
                </div>
                <div className="tl-def-seg-track">
                  <div
                    className="tl-def-seg-piece"
                    style={{
                      flexGrow: Math.max(1, day.defBreakdown.habitsPts),
                      background: day.defBreakdown.habitsPts > 0 ? '#4ADE80' : '#1E2430',
                    }}
                  />
                  <div
                    className="tl-def-seg-piece"
                    style={{
                      flexGrow: Math.max(1, day.defBreakdown.tasksPts),
                      background: day.defBreakdown.tasksPts > 0 ? '#FF471A' : '#1E2430',
                    }}
                  />
                  <div
                    className="tl-def-seg-piece"
                    style={{
                      flexGrow: Math.max(1, day.defBreakdown.roadmapPts),
                      background: day.defBreakdown.roadmapPts > 0 ? '#A78BFA' : '#1E2430',
                    }}
                  />
                  <div
                    className="tl-def-seg-piece"
                    style={{
                      flexGrow: Math.max(1, day.defBreakdown.journalPts),
                      background: day.defBreakdown.journalPts > 0 ? '#38BDF8' : '#1E2430',
                    }}
                  />
                </div>
                <div className="tl-def-legend-row">
                  <span>
                    <i className="tl-dot" style={{ background: '#4ADE80' }} />H{' '}
                    {day.defBreakdown.habitsPts}
                  </span>
                  <span>
                    <i className="tl-dot" style={{ background: '#FF471A' }} />T{' '}
                    {day.defBreakdown.tasksPts}
                  </span>
                  <span>
                    <i className="tl-dot" style={{ background: '#A78BFA' }} />R{' '}
                    {day.defBreakdown.roadmapPts}
                  </span>
                  <span>
                    <i className="tl-dot" style={{ background: '#38BDF8' }} />J{' '}
                    {day.defBreakdown.journalPts}
                  </span>
                </div>
              </section>

              {/* Habits Pill Matrix */}
              <section>
                <div className="tl-sec-label">
                  <span>Habits</span>
                  <span>
                    {hDone} / {day.habits.length}
                  </span>
                </div>
                {day.habits.length > 0 ? (
                  <div className="tl-habit-pills">
                    {day.habits.map((h) => {
                      const busy = togglingHabitIds.has(`${day.date}:${h.id}`);
                      return (
                        <button
                          key={h.id}
                          type="button"
                          aria-pressed={h.done}
                          disabled={busy}
                          onClick={() => onToggleHabit(day.date, h.id)}
                          className={`tl-h-pill ${h.done ? 'on' : ''}`}
                          title={
                            h.noExcuse
                              ? `${h.category} · No-Excuse habit`
                              : h.category
                          }
                        >
                          <span className="tl-h-pill-dot" />
                          <span>{h.name}</span>
                          {h.noExcuse && !h.done && (
                            <span
                              className="tl-mono text-[8px] font-extrabold px-1 rounded"
                              style={{
                                color: '#FF8C70',
                                background: 'rgba(255,71,26,0.14)',
                              }}
                            >
                              NE
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-[12px] text-[#8B92A0]">
                    No active habits configured yet.
                  </div>
                )}
              </section>

              {/* Hairline Tasks Stream */}
              <section>
                <div className="tl-sec-label">
                  <span>Tasks</span>
                  <span>
                    {tDone} / {day.tasks.length}
                  </span>
                </div>
                {day.tasks.length > 0 ? (
                  <div className="tl-task-stream">
                    {day.tasks.map((t) => {
                      const pColor = priorityColor(t.priority);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className="tl-task-line group"
                          onClick={() => {
                            onClose();
                            navigate('/tasks');
                          }}
                          title="Open in Tasks"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`tl-check-ring ${t.done ? 'done' : ''}`}>
                              {t.done && <Check size={10} strokeWidth={3.2} />}
                            </span>
                            <span
                              className={`text-[12.5px] truncate ${
                                t.done ? 'line-through text-[#8B92A0]' : 'text-[#ECEFF4]'
                              }`}
                            >
                              {t.title}
                            </span>
                            {t.fromEvent && (
                              <span
                                className="tl-mono text-[8.5px] font-extrabold px-1.5 py-0.5 rounded flex-shrink-0"
                                style={{
                                  background: 'rgba(167,139,250,0.16)',
                                  border: '1px solid rgba(167,139,250,0.42)',
                                  color: '#DDD6FE',
                                }}
                              >
                                EVENT
                              </span>
                            )}
                          </div>
                          <span className="tl-mono inline-flex items-center gap-1.5 flex-shrink-0">
                            <span
                              className="tl-prio-dot"
                              style={{ background: pColor }}
                            />
                            <span
                              className="text-[9px] font-bold"
                              style={{ color: pColor }}
                            >
                              {t.priority === 'MEDIUM' ? 'MED' : t.priority}
                            </span>
                            <ArrowUpRight
                              size={11}
                              className="text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity"
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-[12px] text-[#8B92A0]">
                    Nothing scheduled for this day.
                  </div>
                )}
              </section>

              {/* Single Editable #day-highlight */}
              <section>
                <div className="tl-sec-label">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Day Highlight</span>
                    <span
                      className="tl-mono text-[9px] px-1.5 py-0.5 rounded-full lowercase tracking-normal font-bold"
                      style={{
                        background: 'rgba(56,189,248,0.12)',
                        border: '1px solid rgba(56,189,248,0.38)',
                        color: '#38BDF8',
                      }}
                    >
                      #day-highlight
                    </span>
                  </span>
                  {day.highlight && (
                    <button
                      type="button"
                      className="tl-pill-btn"
                      style={{ padding: '2px 8px', fontSize: 9.5 }}
                      onClick={() => onOpenHighlight(day)}
                    >
                      <Pencil size={9} />
                      Edit
                    </button>
                  )}
                </div>
                {day.highlight ? (
                  <div className="tl-highlight-quote">
                    &ldquo;{day.highlight.text}&rdquo;
                  </div>
                ) : (
                  <div className="text-[12px] text-[#8B92A0]">
                    No day highlight yet (+15 Hz). Add one short note tagged{' '}
                    <span className="tl-mono" style={{ color: '#38BDF8' }}>
                      #day-highlight
                    </span>
                    .
                  </div>
                )}
              </section>

              {/* Events & Holidays */}
              {day.events.length > 0 && (
                <section>
                  <div className="tl-sec-label">
                    <span>Events</span>
                    <span>{day.events.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {day.events.map((ev) => (
                      <span key={ev.id} className="tl-event-chip">
                        <span
                          className="tl-dot"
                          style={{ background: '#A78BFA', width: 6, height: 6 }}
                        />
                        <span className="truncate max-w-[220px]">{ev.title}</span>
                        {ev.isHoliday && (
                          <span
                            className="text-[8px] px-1 rounded"
                            style={{
                              background: 'rgba(167,139,250,0.2)',
                              color: '#EDE9FE',
                            }}
                          >
                            HOL
                          </span>
                        )}
                        <button
                          type="button"
                          className="tl-event-del"
                          aria-label={`Delete event ${ev.title}`}
                          onClick={() => onRequestDeleteEvent(day, ev)}
                        >
                          <Trash2 size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <div className="tl-dr-foot">
              {canScheduleTask && (
                <button
                  type="button"
                  className="tl-pill-btn tl-pill-btn-orange"
                  onClick={() => onOpenAddTask(day)}
                >
                  <Plus size={12} />
                  Task
                </button>
              )}
              <button
                type="button"
                className="tl-pill-btn tl-pill-btn-sky"
                onClick={() => onOpenHighlight(day)}
              >
                {day.highlight ? <Pencil size={11} /> : <Plus size={12} />}
                {day.highlight ? 'Edit Highlight' : 'Highlight'}
              </button>
              <button
                type="button"
                className="tl-pill-btn tl-pill-btn-violet"
                onClick={() => onOpenAddEvent(day)}
              >
                <CalendarPlus size={12} />
                Event
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
};
