-- Three task stages: To Do (todo) · In Progress (in_progress) · Completed (completed).
-- The review workflow (Ready for Review / In Review / Needs Changes / approval) is removed.
--
--   todo                                  -> todo
--   in_progress                           -> in_progress
--   ready_for_review / in_review /
--   needs_changes                         -> in_progress   (work was not accepted yet)
--   successfully_done / approved          -> completed
--
-- Kept on purpose (no data loss): tasks.approved_at / approved_by now simply record who completed a task
-- and when; review_snapshots, tasks.ready_at / ready_by / returned_at / reviewer_id / review_version stay as
-- inert historical columns that the application no longer reads or writes (safe to drop in a later migration).

-- 1. Relax the constraints so rows can be remapped.
alter table tasks          drop constraint if exists tasks_stage_check;
alter table personal_tasks drop constraint if exists personal_tasks_stage_check;

-- 2. Remap tasks (work in review goes back to In Progress; review markers are cleared).
update tasks
   set stage = 'in_progress',
       ready_at = null, ready_by = null, returned_at = null, reviewer_id = null,
       work_started_at = coalesce(work_started_at, now()),
       version = version + 1, updated_at = now()
 where stage in ('ready_for_review', 'in_review', 'needs_changes');

update tasks
   set stage = 'completed', approved_at = coalesce(approved_at, now()),
       version = version + 1, updated_at = now()
 where stage in ('successfully_done', 'approved');

update personal_tasks set stage = 'in_progress' where stage in ('ready_for_review', 'in_review', 'needs_changes');
update personal_tasks set stage = 'completed'   where stage in ('successfully_done', 'approved');

-- 3. Stage history: same mapping; drop transitions that became no-ops (e.g. in_progress -> in_progress).
update task_status_history set from_status = case
    when from_status in ('ready_for_review', 'in_review', 'needs_changes') then 'in_progress'
    when from_status in ('successfully_done', 'approved') then 'completed'
    else from_status end
 where from_status in ('ready_for_review', 'in_review', 'needs_changes', 'successfully_done', 'approved');
update task_status_history set to_status = case
    when to_status in ('ready_for_review', 'in_review', 'needs_changes') then 'in_progress'
    when to_status in ('successfully_done', 'approved') then 'completed'
    else to_status end
 where to_status in ('ready_for_review', 'in_review', 'needs_changes', 'successfully_done', 'approved');
delete from task_status_history where from_status is not null and from_status = to_status;

-- 4. Notifications: review-only kinds are removed; the "done" kind is renamed.
delete from notifications where kind in ('ready_for_review', 'needs_changes', 'review_invalidated');
update notifications set kind = 'completed' where kind in ('successfully_done', 'approved');

-- 5. Exactly three stages from now on.
alter table tasks add constraint tasks_stage_check
  check (stage in ('todo', 'in_progress', 'completed'));
alter table personal_tasks add constraint personal_tasks_stage_check
  check (stage in ('todo', 'in_progress', 'completed'));
