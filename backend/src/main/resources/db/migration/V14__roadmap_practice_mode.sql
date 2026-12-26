ALTER TABLE roadmap_project
    ADD COLUMN IF NOT EXISTS mode VARCHAR(20) NOT NULL DEFAULT 'LINEAR';

ALTER TABLE roadmap_step
    ADD COLUMN IF NOT EXISTS target_minutes INTEGER NOT NULL DEFAULT 30;

CREATE INDEX IF NOT EXISTS idx_roadmap_activity_project_step
    ON roadmap_activity_log (project_id, step_id, started_at DESC);
