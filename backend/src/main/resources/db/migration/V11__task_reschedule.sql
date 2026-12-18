-- V11: Task allow_reschedule flag + ON DELETE RESTRICT on task_item.category_id to prevent accidental cascade loss

ALTER TABLE task_item
    ADD COLUMN IF NOT EXISTS allow_reschedule BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE task_item
    DROP CONSTRAINT IF EXISTS task_item_category_id_fkey;

ALTER TABLE task_item
    ADD CONSTRAINT task_item_category_id_fkey
        FOREIGN KEY (category_id) REFERENCES task_category(id) ON DELETE RESTRICT;
