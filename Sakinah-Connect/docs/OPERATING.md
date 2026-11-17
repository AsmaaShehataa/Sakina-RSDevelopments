# Operating guide

## Owner (CEO)

1. Sign in at `/login`.
2. **Today** — see Ready for Review / In Review / Needs Changes counts and Needs attention (blockers, overdue).
3. **Reviews** — open a task, use the Stage control to choose **Approved** or **Needs Changes** (In Review is optional). No separate approval form.
4. **Projects** — create projects (Internal software / Automation), milestones and context. Ordinary CRUD does not need a second approval.
5. **Settings → Members** — keep Workspace members, then Account access. Prepare activation / reset links when needed; do not invent emails. You cannot demote yourself or grant Owner to anyone else.
6. **Settings → Deleted items** — restore soft-deleted work. Restoring an Approved task returns it to In Progress for a fresh review.
7. Sample data: load or remove only from Settings (Owner). It is labelled and separate from real work.

## Engineer

1. After activation, sign in with your verified email/password.
2. **My Work** defaults to assigned tasks; **Needs my action** surfaces returned changes and blockers.
3. Implement in **In Progress**, complete all Subtasks, pass acceptance checks, clear blockers, then set **Ready for Review**.
4. You can see Owner-only Stage options but cannot select them — the UI explains why; the server enforces the same rule.
5. Editing Ready for Review / In Review / Approved work is allowed but will reopen the task to In Progress after you confirm — history is kept.
6. Comments: opening a notification reaches the comment (`opened_at`); use **Mark as read** for the receipt the author sees.

## Shared habits

- Prefer the Stage dropdown on the List / side page — same rules everywhere.
- Use Task keys (`HR-005`) in links; they survive renames.
- Attach evidence under Files and tests; Pass checks against the current content revision.
- Language switch (EN / AR) is in the header; preferences sync to the account.
