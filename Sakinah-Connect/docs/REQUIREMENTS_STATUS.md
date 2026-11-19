# Requirements completion report

Generated: 2026-11-19T05:48:08.770Z

- [x] **23.1 department membership alone does not expose projects** (P1, done) — visibleProjectsSql / project_members gate
- [x] **23.2 Project A cannot discover Project B** (P1, done) — list/search/get gated by membership
- [x] **23.3 project assignment creates sprint membership** (P1, done) — addProjectMember → ensureSprintMembership
- [x] **23.4 owner picker only sprint members not on project** (P1, done) — GET /sprints/:id/member-picker
- [x] **23.5 members view project tasks; update only assigned** (P1, done) — changeStage assignee vs adminOnly
- [x] **23.6 ownership does not grant sprint edit/close** (P1, done) — requireSupervisingAdmin for sprint mutate/close
- [x] **23.7 participating departments no auto admin** (P1, done) — participating table only; no admin insert
- [x] **23.8 project requests inactive until approved** (P2, done) — project_requests + review flow
- [x] **23.9 requester cannot approve own request** (P2, done) — self_approval guard
- [x] **23.10 no self-approval of performed work** (P1, done) — successfully_done blocks assignees
- [x] **23.11 unfinished subtasks block Successfully Done** (P1, done) — changeStage check
- [ ] **23.12 views synchronized** (P1, partial) — same listTasks API; DnD still uses stage API
- [x] **23.13 invalid status rejected by backend** (P1, done) — TRANSITIONS matrix
- [x] **23.14 removal revokes access** (P1, done) — delete project_members
- [x] **23.15 cross-project rollover authority** (P2, done) — canMoveAcross both sprints
- [x] **23.16 rollover preserves one active task** (P2, done) — update in place + rollover_events
- [x] **23.17 unfinished/requests/events block closure** (P2, done) — closeSprint validations
- [x] **23.18 failed rollover leaves sprint open** (P2, done) — single tx rollback
- [x] **23.19 closed sprints reject mutations** (P1, done) — assertSprintOpen / assertProjectSprintOpen
- [x] **23.20 dashboard totals after changes** (P3, done) — GET /admin/dashboard scoped counts
- [x] **Drive link attachments** (P1, done) — POST /tasks/:id/drive-links (no Drive ACL sync)
- [ ] **Calendar events UI polish** (P3, partial) — API exists; full calendar UI integration deferred polish
- [ ] **Advanced reminder infrastructure** (P3, deferred) — notification kinds present; no external scheduler
- [ ] **Reopen closed sprints** (P3, deferred) — out of scope per plan

Summary: 20 done, 2 partial, 2 deferred.
