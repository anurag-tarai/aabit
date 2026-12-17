-- Aabit Tasks Module (Categories, Tasks with Deadlines & Focus/Extra Timers, Gate State)

CREATE TABLE IF NOT EXISTS task_category (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    color VARCHAR(24) NOT NULL DEFAULT '#4ADE80',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_task_category_user_name UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_task_category_user
    ON task_category(user_id, created_at ASC);

CREATE TABLE IF NOT EXISTS task_item (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES task_category(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    priority VARCHAR(12) NOT NULL DEFAULT 'MEDIUM',
    deadline TIMESTAMPTZ NOT NULL,
    estimated_minutes INT NOT NULL DEFAULT 30,
    status VARCHAR(20) NOT NULL DEFAULT 'TODO',
    spent_seconds BIGINT NOT NULL DEFAULT 0,
    extra_seconds BIGINT NOT NULL DEFAULT 0,
    active_session_start TIMESTAMPTZ,
    is_paused BOOLEAN NOT NULL DEFAULT FALSE,
    pause_started_at TIMESTAMPTZ,
    pause_reason VARCHAR(80),
    note TEXT DEFAULT '',
    completed_at TIMESTAMPTZ,
    completed_late BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_task_item_user_status
    ON task_item(user_id, status, priority, deadline);

CREATE INDEX IF NOT EXISTS idx_task_item_category
    ON task_item(category_id, status);

CREATE TABLE IF NOT EXISTS task_gate_state (
    user_id UUID PRIMARY KEY REFERENCES user_account(id) ON DELETE CASCADE,
    medium_cleared BOOLEAN NOT NULL DEFAULT FALSE,
    medium_progress INT NOT NULL DEFAULT 0,
    low_cleared BOOLEAN NOT NULL DEFAULT FALSE,
    low_progress INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
