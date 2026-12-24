-- V13: Time Line Module (Events, Holidays, Single Day Highlights linked to Experience Entries)

CREATE TABLE IF NOT EXISTS timeline_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    event_date DATE NOT NULL,
    title VARCHAR(200) NOT NULL,
    is_holiday BOOLEAN NOT NULL DEFAULT FALSE,
    linked_task_id UUID REFERENCES task_item(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timeline_event_user_date
    ON timeline_event(user_id, event_date);

CREATE INDEX IF NOT EXISTS idx_timeline_event_linked_task
    ON timeline_event(linked_task_id)
    WHERE linked_task_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS timeline_highlight (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    highlight_date DATE NOT NULL,
    text TEXT NOT NULL,
    tag VARCHAR(40) NOT NULL DEFAULT 'day-highlight',
    experience_entry_id UUID REFERENCES experience_entry(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_timeline_highlight_user_date UNIQUE (user_id, highlight_date)
);

CREATE INDEX IF NOT EXISTS idx_timeline_highlight_user_date
    ON timeline_highlight(user_id, highlight_date);
