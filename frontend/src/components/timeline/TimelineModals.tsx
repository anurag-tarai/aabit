import { useState } from 'react';
import { X, AlertTriangle, Clock, Loader2 } from 'lucide-react';
import type {
  TimelineDay,
  TimelineEvent,
  TimelinePriority,
} from '../../api/timelineApi';

export type TimelineModalState =
  | null
  | { type: 'task'; day: TimelineDay }
  | { type: 'highlight'; day: TimelineDay }
  | { type: 'event'; day: TimelineDay }
  | { type: 'delete-event'; day: TimelineDay; event: TimelineEvent }
  | { type: 'formula' };

interface TimelineModalsProps {
  modal: TimelineModalState;
  submitting: boolean;
  onClose: () => void;
  onSubmitTask: (payload: {
    date: string;
    title: string;
    priority: TimelinePriority;
    estimatedMinutes: number;
  }) => Promise<void>;
  onSubmitHighlight: (date: string, text: string) => Promise<void>;
  onSubmitEvent: (payload: { date: string; title: string; isHoliday: boolean }) => Promise<void>;
  onConfirmDeleteEvent: (event: TimelineEvent, date: string) => Promise<void>;
}

const PRIORITIES: Array<{ value: TimelinePriority; label: string; color: string }> = [
  { value: 'HIGH', label: 'HIGH', color: '#FF471A' },
  { value: 'MEDIUM', label: 'MEDIUM', color: '#F59E0B' },
  { value: 'LOW', label: 'LOW', color: '#64748B' },
];

const TaskModalForm = ({
  day,
  dayTag,
  submitting,
  onClose,
  onSubmitTask,
}: {
  day: TimelineDay;
  dayTag: string;
  submitting: boolean;
  onClose: () => void;
  onSubmitTask: TimelineModalsProps['onSubmitTask'];
}) => {
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<TimelinePriority>('MEDIUM');
  const [taskMinutes, setTaskMinutes] = useState('30');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = taskTitle.trim();
    if (!trimmed) return;
    const mins = Number.parseInt(taskMinutes, 10);
    await onSubmitTask({
      date: day.date,
      title: trimmed,
      priority: taskPriority,
      estimatedMinutes: Number.isFinite(mins) && mins >= 5 ? Math.min(480, mins) : 30,
    });
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex items-center justify-between gap-2 mb-4">
        <span
          className="tl-mono text-[11px] font-extrabold tracking-wider"
          style={{ color: '#FF471A' }}
        >
          SCHEDULE TASK · {dayTag}
        </span>
        <button
          type="button"
          className="tl-icon-close"
          aria-label="Close modal"
          onClick={onClose}
          disabled={submitting}
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex flex-col gap-3.5">
        <div>
          <label className="tl-mono block text-[10px] text-[#8B92A0] mb-1.5 tracking-wider uppercase">
            Title
          </label>
          <input
            type="text"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            className="tl-field-input"
            placeholder="What needs to get done?"
            maxLength={140}
            autoFocus
            required
          />
        </div>

        <div>
          <span className="tl-mono block text-[10px] text-[#8B92A0] mb-1.5 tracking-wider uppercase">
            Priority
          </span>
          <div className="flex items-center gap-2">
            {PRIORITIES.map((p) => {
              const active = taskPriority === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setTaskPriority(p.value)}
                  className="tl-pill-btn flex-1"
                  style={
                    active
                      ? {
                          background: `${p.color}22`,
                          borderColor: p.color,
                          color: '#ECEFF4',
                        }
                      : undefined
                  }
                >
                  <span
                    className="tl-dot"
                    style={{ background: p.color, width: 6, height: 6 }}
                  />
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="tl-mono flex items-center gap-1.5 text-[10px] text-[#8B92A0] mb-1.5 tracking-wider uppercase">
            <Clock size={11} />
            Estimated Minutes
          </label>
          <input
            type="number"
            min={5}
            max={480}
            step={5}
            value={taskMinutes}
            onChange={(e) => setTaskMinutes(e.target.value)}
            className="tl-field-input tl-mono"
          />
        </div>

        <div className="flex items-center justify-end gap-2 mt-1">
          <button
            type="button"
            className="tl-pill-btn"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="tl-pill-btn tl-pill-btn-orange"
            disabled={submitting || !taskTitle.trim()}
          >
            {submitting && <Loader2 size={12} className="animate-spin" />}
            Add to Day
          </button>
        </div>
      </div>
    </form>
  );
};

const HighlightModalForm = ({
  day,
  dayTag,
  submitting,
  onClose,
  onSubmitHighlight,
}: {
  day: TimelineDay;
  dayTag: string;
  submitting: boolean;
  onClose: () => void;
  onSubmitHighlight: TimelineModalsProps['onSubmitHighlight'];
}) => {
  const [highlightText, setHighlightText] = useState(day.highlight?.text ?? '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmitHighlight(day.date, highlightText.trim());
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex items-center justify-between gap-2 mb-4">
        <span
          className="tl-mono text-[11px] font-extrabold tracking-wider"
          style={{ color: '#38BDF8' }}
        >
          {day.highlight ? 'EDIT' : 'ADD'} DAY HIGHLIGHT · {dayTag}
        </span>
        <button
          type="button"
          className="tl-icon-close"
          aria-label="Close modal"
          onClick={onClose}
          disabled={submitting}
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <span className="tl-mono text-[10px] text-[#8B92A0]">TAG (LOCKED):</span>
          <span
            className="tl-mono text-[10.5px] font-bold px-2.5 py-0.5 rounded-full"
            style={{
              background: 'rgba(56,189,248,0.12)',
              border: '1px solid rgba(56,189,248,0.42)',
              color: '#38BDF8',
            }}
          >
            #day-highlight
          </span>
        </div>

        <textarea
          value={highlightText}
          onChange={(e) => setHighlightText(e.target.value)}
          rows={4}
          maxLength={500}
          className="tl-field-textarea"
          placeholder="Capture this day's single highlight..."
          autoFocus
        />

        <p className="text-[11px] text-[#8B92A0] m-0">
          One editable highlight per day (+15 Hz). Leave blank and save to clear.
        </p>

        <div className="flex items-center justify-between gap-2 mt-1">
          {day.highlight ? (
            <button
              type="button"
              className="tl-pill-btn tl-pill-btn-danger"
              disabled={submitting}
              onClick={() => onSubmitHighlight(day.date, '')}
            >
              Clear
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="tl-pill-btn"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="tl-pill-btn tl-pill-btn-sky"
              disabled={submitting}
            >
              {submitting && <Loader2 size={12} className="animate-spin" />}
              {day.highlight ? 'Update Highlight' : 'Save Highlight'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
};

const EventModalForm = ({
  day,
  dayTag,
  submitting,
  onClose,
  onSubmitEvent,
}: {
  day: TimelineDay;
  dayTag: string;
  submitting: boolean;
  onClose: () => void;
  onSubmitEvent: TimelineModalsProps['onSubmitEvent'];
}) => {
  const [eventTitle, setEventTitle] = useState('');
  const [eventIsHoliday, setEventIsHoliday] = useState(day.isHoliday);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = eventTitle.trim();
    if (!trimmed) return;
    await onSubmitEvent({
      date: day.date,
      title: trimmed,
      isHoliday: eventIsHoliday,
    });
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="flex items-center justify-between gap-2 mb-4">
        <span
          className="tl-mono text-[11px] font-extrabold tracking-wider"
          style={{ color: '#A78BFA' }}
        >
          ADD EVENT / HOLIDAY · {dayTag}
        </span>
        <button
          type="button"
          className="tl-icon-close"
          aria-label="Close modal"
          onClick={onClose}
          disabled={submitting}
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex flex-col gap-3">
        <input
          type="text"
          value={eventTitle}
          onChange={(e) => setEventTitle(e.target.value)}
          className="tl-field-input"
          placeholder="e.g. New Year's Day, Team Offsite"
          maxLength={120}
          autoFocus
          required
        />

        <button
          type="button"
          role="switch"
          aria-checked={eventIsHoliday}
          onClick={() => setEventIsHoliday((v) => !v)}
          className={`tl-h-pill self-start ${eventIsHoliday ? 'violet-on' : ''}`}
        >
          <span className="tl-h-pill-dot" />
          <span>Mark as Holiday</span>
        </button>

        <div
          className="tl-mono text-[10.5px] px-2.5 py-2 rounded-lg"
          style={{
            background: 'rgba(255,255,255,0.03)',
            border: `1px solid ${
              eventIsHoliday ? 'rgba(167,139,250,0.4)' : 'rgba(255,71,26,0.35)'
            }`,
            color: eventIsHoliday ? '#A78BFA' : '#FF8C70',
          }}
        >
          {eventIsHoliday
            ? 'Holiday only — will not create a task.'
            : 'Syncs automatically to Tasks (linked event task).'}
        </div>

        <div className="flex items-center justify-end gap-2 mt-1">
          <button
            type="button"
            className="tl-pill-btn"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="tl-pill-btn tl-pill-btn-violet"
            disabled={submitting || !eventTitle.trim()}
          >
            {submitting && <Loader2 size={12} className="animate-spin" />}
            Save Event
          </button>
        </div>
      </div>
    </form>
  );
};

export const TimelineModals = ({
  modal,
  submitting,
  onClose,
  onSubmitTask,
  onSubmitHighlight,
  onSubmitEvent,
  onConfirmDeleteEvent,
}: TimelineModalsProps) => {
  if (!modal) return null;

  const dayTag =
    modal.type !== 'formula' ? `${modal.day.monthShort} ${modal.day.dayOfMonth}` : '';

  return (
    <div
      className="tl-modal-backdrop"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="tl-modal-glass"
        onClick={(e) => e.stopPropagation()}
      >
        {modal.type === 'task' && (
          <TaskModalForm
            key={`task-${modal.day.date}`}
            day={modal.day}
            dayTag={dayTag}
            submitting={submitting}
            onClose={onClose}
            onSubmitTask={onSubmitTask}
          />
        )}

        {modal.type === 'highlight' && (
          <HighlightModalForm
            key={`hl-${modal.day.date}-${modal.day.highlight?.id ?? 'none'}`}
            day={modal.day}
            dayTag={dayTag}
            submitting={submitting}
            onClose={onClose}
            onSubmitHighlight={onSubmitHighlight}
          />
        )}

        {modal.type === 'event' && (
          <EventModalForm
            key={`ev-${modal.day.date}-${modal.day.isHoliday ? 'h' : 'e'}`}
            day={modal.day}
            dayTag={dayTag}
            submitting={submitting}
            onClose={onClose}
            onSubmitEvent={onSubmitEvent}
          />
        )}

        {modal.type === 'delete-event' && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span
                className="tl-mono inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider"
                style={{ color: '#FF6B47' }}
              >
                <AlertTriangle size={13} />
                DELETE EVENT · {dayTag}
              </span>
              <button
                type="button"
                className="tl-icon-close"
                aria-label="Close modal"
                onClick={onClose}
                disabled={submitting}
              >
                <X size={14} />
              </button>
            </div>

            <p className="text-[13px] text-[#ECEFF4] m-0 mb-2">
              Remove <span className="font-semibold">&ldquo;{modal.event.title}&rdquo;</span> from{' '}
              {dayTag}?
            </p>
            <p className="text-[12px] text-[#8B92A0] m-0 mb-5 leading-relaxed">
              {modal.event.isHoliday
                ? 'This is a holiday marker and has no linked task.'
                : modal.event.linkedTaskId
                  ? 'Its linked task will also be deleted if it is still TODO. In-progress or completed tasks are preserved.'
                  : 'This removes the event from this day.'}
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="tl-pill-btn"
                onClick={onClose}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tl-pill-btn tl-pill-btn-danger"
                disabled={submitting}
                onClick={() => onConfirmDeleteEvent(modal.event, modal.day.date)}
              >
                {submitting && <Loader2 size={12} className="animate-spin" />}
                Delete Event
              </button>
            </div>
          </div>
        )}

        {modal.type === 'formula' && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <span
                className="tl-mono text-[11px] font-extrabold tracking-wider"
                style={{ color: '#4ADE80' }}
              >
                DEF · DAILY EFFORT FREQUENCY
              </span>
              <button
                type="button"
                className="tl-icon-close"
                aria-label="Close modal"
                onClick={onClose}
              >
                <X size={14} />
              </button>
            </div>

            <p className="text-[12.5px] text-[#C8CFDC] m-0 mb-3.5">
              Each orb&apos;s vertical height, frequency readout (Hz), and glow react live to your
              daily effort:
            </p>

            <div className="flex flex-col mb-4">
              <div className="flex items-center justify-between py-2 border-b border-white/10 text-[12.5px]">
                <span>Habits completed</span>
                <span className="tl-mono font-extrabold" style={{ color: '#4ADE80' }}>
                  40 Hz
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-white/10 text-[12.5px]">
                <span>Tasks completed</span>
                <span className="tl-mono font-extrabold" style={{ color: '#FF471A' }}>
                  30 Hz
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-white/10 text-[12.5px]">
                <span>Roadmap study (30m = full)</span>
                <span className="tl-mono font-extrabold" style={{ color: '#A78BFA' }}>
                  15 Hz
                </span>
              </div>
              <div className="flex items-center justify-between py-2 text-[12.5px]">
                <span>Day highlight / Journal (1+ entry)</span>
                <span className="tl-mono font-extrabold" style={{ color: '#38BDF8' }}>
                  15 Hz
                </span>
              </div>
            </div>

            <div className="text-[11px] text-[#8B92A0] leading-relaxed">
              Borderless satellites orbit active days automatically: Mint = Habit, Orange = Task,
              Sky = #day-highlight, Violet = Event / Holiday.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
