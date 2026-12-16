-- Aabit v2 Core Schema (Zero pre-loaded user data; all records user-scoped)

CREATE TABLE IF NOT EXISTS tracker_template (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    lineage_id UUID NOT NULL,
    version INT NOT NULL DEFAULT 1,
    title VARCHAR(180) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tracker_lineage_version UNIQUE (user_id, lineage_id, version)
);

CREATE INDEX IF NOT EXISTS idx_tracker_template_user_active
    ON tracker_template(user_id, is_active, created_at DESC);

CREATE TABLE IF NOT EXISTS tracker_habit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID NOT NULL REFERENCES tracker_template(id) ON DELETE CASCADE,
    category VARCHAR(80) NOT NULL DEFAULT 'GENERAL',
    name VARCHAR(255) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_tracker_habit_template
    ON tracker_habit(template_id, sort_order);

CREATE TABLE IF NOT EXISTS tracker_daily_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    habit_id UUID NOT NULL REFERENCES tracker_habit(id) ON DELETE CASCADE,
    template_version INT NOT NULL,
    log_date DATE NOT NULL,
    completed BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_tracker_daily_log UNIQUE (user_id, habit_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_tracker_daily_log_user_date
    ON tracker_daily_log(user_id, log_date);

CREATE TABLE IF NOT EXISTS arc_rule (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    rule_group VARCHAR(40) NOT NULL,
    content TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_arc_rule_user_group
    ON arc_rule(user_id, rule_group, sort_order);

CREATE TABLE IF NOT EXISTS roadmap_project (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_roadmap_project_user_status
    ON roadmap_project(user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS roadmap_step (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES roadmap_project(id) ON DELETE CASCADE,
    sprint_num INT NOT NULL DEFAULT 1,
    sprint_label VARCHAR(120) NOT NULL DEFAULT 'Sprint 1',
    day_range VARCHAR(60) NOT NULL DEFAULT 'Step 1',
    title VARCHAR(255) NOT NULL,
    resource_url TEXT DEFAULT '',
    assignment TEXT DEFAULT '',
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_roadmap_step_project
    ON roadmap_step(project_id, sort_order);

CREATE TABLE IF NOT EXISTS roadmap_activity_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES roadmap_project(id) ON DELETE CASCADE,
    step_id UUID REFERENCES roadmap_step(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    started_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ NOT NULL,
    duration_minutes INT NOT NULL DEFAULT 1,
    note TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_roadmap_activity_project
    ON roadmap_activity_log(project_id, started_at DESC);

CREATE TABLE IF NOT EXISTS backup_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES user_account(id) ON DELETE CASCADE,
    github_repo VARCHAR(255) NOT NULL DEFAULT '',
    github_branch VARCHAR(80) NOT NULL DEFAULT 'main',
    github_token TEXT NOT NULL DEFAULT '',
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    last_backup_at TIMESTAMPTZ,
    last_status VARCHAR(255) DEFAULT 'Not configured'
);
