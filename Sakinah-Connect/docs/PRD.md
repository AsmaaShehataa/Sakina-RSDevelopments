تمام. ده الـPRD النهائي بصيغة One-shot Prompt بالإنجليزي، شامل التعديلات اللي اتفقنا عليها. البرومبت بيطلب مراجعة الصور المرفقة من غير تحديد عددها، وملف Word فيه نفس النص الكامل الموجود هنا.

تحميل ملف Word: Sakinah_Build_One_Shot_Prompt.docx⁠￼

راعيت كمان الفصل بين صلاحيات المهندسة داخل التطبيق وصلاحية تعديل كوده على Sites، واستخدام تسجيل دخول وتخزين فعليين تدعمهم المنصة. 

انسخ البرومبت التالي في Sites، وارفق معه صور التصميم:

⸻

Sakinah Build One Shot Implementation Prompt

Build the complete application

Build and deploy Sakinah Build, a complete, functioning, private internal application for Sakinah Developments, using the currently supported ChatGPT Sites workflow. Implement the interface, real authentication, server authorization, durable database, private attachments, collaboration, validation, testing, and deployment. Continue until the authorized application works; do not stop at a plan, static mockup, decorative dashboard, or browser-only demonstration.

Review the attached images. Inspect every attached image before designing the interface. Use their relevant layouts, proportions, components, icons, and interaction examples together with this specification. The written requirements below take precedence wherever an image shows an older style, obsolete field, different workflow, inconsistent sample count, or unrelated product content. Apply one coherent design system across the entire application. Do not require access to a previous conversation to understand or implement anything here.

The application supports Muhammad Nasr, the protected Owner and CEO, and the company Software Engineer. They collaborate on two workstreams: continuing or building internal software, and organizing the development of internal automations. Both organize the work; the Engineer implements and tests; the CEO reviews through the Task’s Stage. Keep everyday use comfortable for this small team.

Make routine implementation decisions autonomously, reuse the supported Sites starter and native integration, and complete all work that available identity and configuration permit. If a genuine missing identity, access grant, credential, or provider capability blocks a specific function, complete the independent work and report the exact remaining requirement. Never invent accounts, credentials, working integrations, successful tests, or backend behavior. Preserve private access and use the native publication workflow. This instruction authorizes building this application; it does not authorize sending invitations or messages, changing another system, or activating an external automation.

Product structure and permissions

Use exactly this hierarchy: Project → Milestone → Task → Subtask. A Milestone belongs to one Project, a Task belongs to one Milestone, and a Subtask belongs to one Task. Subtasks cannot have children. A feature is represented by a Task or Subtask; there is no separate Feature entity, menu, workflow, or progress count.

Projects have the type Internal software or Automation. Optional Task classification is Task, Bug, Improvement, Setup, or Documentation. Use stable internal IDs and readable Task keys such as HR-005; keys and links remain valid after renaming or moving work. Require a valid Project and Milestone when creating a Task, preselecting them from context. Do not create an orphan backlog implicitly.

There are two application roles: Owner and Engineer. Both can read the shared operational workspace and perform ordinary CRUD on Projects, Milestones, Tasks, Subtasks, files, comments, context, checks, and blockers. Both may assign work, change priority or dates, reorder and move scope, pause or archive Projects, restore deleted work, change ordinary settings, and manage ordinary Engineer memberships. Do not impose Owner approval on these operational actions.

Only the Owner may choose the Task destinations In Review, Needs Changes, and Approved. The Engineer cannot alter the protected Owner identity, credentials, privileges, or membership; grant herself Owner authority; delete or demote the Owner; edit or publish Sakinah Build’s source; delete this application; or transfer its ownership. Protect these rules on every server route, including generic edits, imports, cloning, restoration, and bulk operations. There is no custom role editor or separately grantable CEO role.

Keep platform and application permissions separate. The Engineer is an application Engineer with broad operational CRUD and a Sites viewer, not a code editor of Sakinah Build. This restriction does not affect her separately authorized engineering work on other company applications. Do not silently broaden Site access to resolve setup problems.

Do not render a permissions matrix or Role permissions section anywhere in the product. Member role badges and concise explanations attached to specific unavailable actions are appropriate. In Members settings, show Workspace members, then Account access directly, without a comparison card, explanatory permissions footer, relocated permissions guide, or empty placeholder.

Comment authorship is immutable. Either role may edit its own comments and recoverably delete ordinary comments, preserving the author and deletion actor. Neither may rewrite someone else’s authored text. Activity and historical review events are immutable records, not editable comments.

Task Stages and completion

Use these canonical Stage names consistently throughout the application:

Stage	Meaning	Permitted destination
To Do	Captured and planned	Either role through a valid transition
In Progress	Implementation or corrections underway	Either role through a valid transition
Ready for Review	Implementation and checks ready for the CEO	Either role after readiness validation
In Review	CEO explicitly started reviewing	Owner only
Needs Changes	CEO returned work for corrections	Owner only
Approved	CEO accepted the reviewed work; Task closed	Owner only

Create and duplicate Tasks in To Do, without copied approval or read receipts. The standard flow is To Do → In Progress → Ready for Review. From Ready for Review the CEO may choose Approved or Needs Changes directly, or use In Review first. In Review is optional. The correction loop is Needs Changes → In Progress → Ready for Review → another CEO decision.

Permit In Progress → To Do and Ready for Review or In Review → In Progress for either role, preserving history and invalidating pending review where applicable. Permit Approved → Needs Changes only for the Owner. Do not allow direct To Do/In Progress → Approved or Needs Changes → Approved. Material edits may reopen reviewed work automatically under the revision rules below.

Changing Stage is one operation shared by the side-page selector, List-table dropdown, and Kanban movement. Enforce identical role, transition, readiness, revision, and concurrency rules from every entry point. Show unavailable CEO destinations to the Engineer with concise contextual explanations. A valid permitted transition, including an Owner review decision, must complete directly from the table without requiring the side page to open or the Task to be marked read first.

Opening a Task, reading a comment, or visiting a review notification never changes Stage. Needs Changes does not require a comment, although suggesting an explanation is useful. Requested edits are ordinary Task comments. Do not add separate Approve buttons, approval forms, change-request objects, release procedures, or a Delivered Stage. Approved immediately completes the Task; it does not itself publish code or activate another system.

Subtasks have only three visible editable fields: Title | Assignee | Status. Status is To Do, In Progress, or Done. Display each in one compact inline row, editable in the Task side page and beneath an expanded Task in List view. Provide ordinary reorder/delete controls compactly. There is no Subtask description, note, due date, expanded detail form, separate page, redundant completion checkbox, or CEO approval cycle. Parent IDs, order, versions, deletion state, and completion metadata remain internal fields.

Before Ready for Review, require valid parents, title, meaningful expected result, assignee, at least one acceptance condition, all existing Subtasks Done, no unresolved blocker, and all applicable required checks passed. A due date is optional. For a small Task, the expected-result text can serve directly as its single acceptance condition: one Passed/Verify action records the tester and time without requiring duplicate text or a mandatory result note. Explain failed gates beside the Stage control and link to the unfinished item.

Progress lifecycle and revisions

Calculate progress from nondeleted records. Task execution progress is Done Subtasks divided by total Subtasks; show the actual fraction, or No subtasks when empty. Completing every Subtask makes a Task eligible for review, not Approved.

Milestone progress is Approved Tasks divided by all its Tasks. A Milestone completes automatically only when it contains at least one Task and every Task is Approved. Subtasks never inflate its denominator. Project Task progress is the summed Approved Task count divided by the summed Task count across its Milestones, not an average of percentages. A Project completes only when it has at least one Milestone and all Milestones are complete. An empty planned Milestone prevents Project completion even if existing Tasks are all Approved. Show empty states honestly rather than 0/0 or misleading 100% completion.

Record completion events and recalculate parents immediately when work is added, reopened, moved, deleted, or restored. Preserve earlier completion history. Percentages measure accepted Task count, not effort, elapsed time, or operational health. Use exact counts internally and consistent whole-number display rounding.

Projects have Planned, Active, and Paused planning states, derived Completed presentation, and a separate Archived flag. Starting work activates a Planned Project. Pausing preserves Tasks and review states. Archived operational content is read-only until either user restores it; personal notification opening and explicit reading confirmations remain available. Archive/restore preserves unchanged approvals. Exclude archived work from default active counts and expose an archive filter.

Moving a Task between Milestones in the same Project preserves unchanged review validity. Moving a Task or Milestone to another Project changes review context and invalidates affected pending or approved reviews. Validate descendants, update parent counts, preserve IDs/history, and maintain the current-Milestone pointer atomically.

Delete ordinary records through recoverable soft deletion, with a clear descendant-impact confirmation for parents. Provide Deleted items and restore actions. Restoring a deleted Approved Task returns it to In Progress for fresh review; restoring a Subtask into reviewed work is material. Restore other unfinished Tasks to a safe former Engineer-controlled state or In Progress. Restore necessary parent chains explicitly rather than creating orphans. Do not implement automatic irreversible purging or deletable audit/review history.

Maintain three Task versions: content revision for requested behavior, criteria, substantive Subtask work, and tested build; review integrity version for the complete review inputs, including readiness, checks, and evidence; and record version for optimistic concurrency. Actual implementation/criteria changes or reopening a Done Subtask for new work advance content revision and invalidate affected tests. Forward child completion, recording a test result, or adding evidence updates review integrity without advancing the implementation revision being tested.

Every result binds to tested_content_revision and its tested build reference. Saving Passed must never instantly make that result stale. At Ready for Review, capture both current content and review integrity versions, checks, file versions, actor, and time. Approval must verify that exact current snapshot.

Either user’s material edits to Ready for Review, In Review, or Approved work save normally but atomically return the Task to In Progress, invalidate current review, preserve history, notify the other user, and reopen affected parents. Explain that consequence before saving; do not freeze the Engineer’s CRUD. Ordinary comments, assignment, priority, dates, and display order do not invalidate acceptance. Evidence/result changes invalidate reviewed snapshots but do not necessarily invalidate tests against unchanged implementation. Reject stale approvals and edits with recoverable conflicts while preserving unsaved text.

Visual system

Match the attached images’ useful proportions while applying these final shared design rules. Sidebar, header, and section panels must use exactly the same white, with a slightly darker neutral workspace. Keep the interface calm, compact, precise, and consistent.

Element	Required treatment
Sidebar, header, section panels	#FFFFFF
Workspace canvas	#F5F6F7
Table headers	#FAFAFA
Fine borders/separators	#E8EAED
Primary black	#111310
Main and secondary text	#202124 and #747A82
Lime	#99F044, only tiny sparing accents
Semantic chips	Desaturated pastel backgrounds with darker readable text

The active sidebar item has solid black fill with white label and icon, retaining compact dimensions and restrained corners. This does not make the sidebar background dark. Avoid sage-tinted surfaces, haze, glowing outlines, saturated avatars, broad colorful fills, heavy shadows, and oversized black capsules. Keep black primary actions and small lime identity details; do not import another product’s teal or purple branding.

Use approximately 10–12 px panel corners, 6–8 px control corners, little or no shadow, 12–13 px body text, 11–12 px metadata, 14 px section labels, 14–16 px outline icons, and 24 px avatars. Compact top-header titles are about 14–16 px with an 11–12 px context line; standalone titles may be 18–22 px where useful. Avoid making the entire interface bold. Use a coherent rounded outline icon family and Inter/Manrope-like English typography, with Cairo or a suitable equivalent for Arabic.

Use one sidebar, the Sakinah Build identity, and the main destinations Today, Projects, My Work, Reviews, with Settings as a utility. Keep global search, language selection, notification bell, and account controls compact. Show a Milestone’s Approved Task fraction in its compact header; an optional approximately 3 px progress line is sufficient. Do not require a large hero header or giant full-width progress bar.

The Task-view selector contains Kanban, Board, List, Calendar, in that order. Use small icon-and-label segments on an extremely light neutral strip, a white active segment with a fine border and dark text, and muted inactive content. Use this same quiet component in every view, not an old two-view black toggle or a bright underlined control. Place search/Filter at the left and the selector/New task at the right; keep additional assignee/Stage filters inside Filter where space is limited.

Navigation and core screens

Today: Provide compact counts for Ready for Review, In Review, In Progress, and Needs Changes, each opening the matching filtered Tasks. Show review work, current Milestones, Needs attention for blockers/overdue work, and Recent comments. Use the appropriate Owner or Engineer emphasis over the same data. The Reviews badge counts Ready for Review in active, nondeleted, nonarchived work; In Review remains a separate count. Never restore a Recent activity dashboard panel.

Projects: Provide a responsive card grid and List alternative, project-type/status filters, search, sorting, creation, and ordinary menus. Cards show title, type, status, short purpose, Approved Task fraction/percentage, thin progress, current Milestone, Milestone count, and members. Empty Planned Projects show Not started and No tasks yet.

Project workspace: Provide Milestones, Tasks, and Context tabs. Milestones show ordered outcomes, target dates, calculated state, and Approved Task fractions. Selecting one opens its Tasks in context. Either user can choose the current Milestone without limiting work in other Milestones. Context stores business purpose, existing implementation, known issues, operating links, repository/workflow references, access instructions without secrets, and attributed decisions. External systems remain references; do not assume access to previous ChatGPT conversations, repositories, or automation accounts. Context edits do not silently rewrite Task criteria; review snapshots retain the relevant context revision.

My Work: Provide Assigned to me, Needs my action, and All Tasks using the shared views. Default the Engineer to assigned work and the Owner to review/action work. Returned changes and addressed blockers must be easy to find.

Reviews: Filter the same Tasks to Ready for Review and In Review, with project context, assignee, and ready time. Offer historical approved/returned filtering. Use the ordinary Stage selector and standard Task side page; do not create another approval interface.

Settings: Include Workspace, Members and access, Personal preferences, and Deleted items. Support ordinary workspace defaults, language/timezone/date settings, member identity/role/account state and supported access actions, preferred view, notification preferences, and recoverable records. Workspace members is followed directly by Account access. Hide unsupported provider actions rather than displaying nonfunctional reset or invitation forms.

Task views and inline interaction

All views use the same authorized Tasks, filters, sorting, hierarchy, and server rules. View switching changes presentation only. Persist the preferred view and encode view/filter context in deep links. Returning from a Task preserves valid selection, scroll position, group folds, and child expansion. Include accessible keyboard alternatives for every drag or icon-only interaction.

List

Default to grouping by the six canonical Stages, especially within a Milestone. Retain grouping by Milestone and an ungrouped option when useful. Keep every Stage header reachable in order. Empty groups show zero and start collapsed; nonempty unfinished groups start open; Approved starts collapsed. Saved user fold states may override initial defaults. Group counts mean Tasks, not Subtasks.

Use compact white group panels with 10–12 px corners, fine neutral borders, and approximately 14–16 px insets/gaps. Each group header has a small Stage pill with a thin colored leading marker, a numeric Task-count badge, and its collapse chevron. Repeat aligned table headers around 30–34 px high and Task rows around 40–44 px high, with subtle separators.

Use consistent column widths across groups: Task ID, Task, Assignee, Stage, Subtasks, Due date, Priority, Actions where the viewport permits. In a Milestone omit redundant Project columns; cross-Project views show Project/Milestone context. Subtasks displays the real Done/total fraction. Keep the Stage dropdown even though the group names its Stage.

The Stage cell is an obvious compact dropdown. Apply permitted changes in place, show local saving/errors, and restore the committed server value after rejection. A successful change moves the Task to the correct group and updates counts/empty states. Preserve child expansion and focus if visible; give clear confirmation and sensible focus if a filter or folded destination hides it. Do not open details when the Stage control is used.

All child Subtasks are collapsed on first opening List. A Task with children has a small right-pointing chevron before its title, pointing down when expanded; omit it for zero children. Expanding shows one level of indented, inline-editable Title | Assignee | Status rows. It does not open details, select the Task, or change data. Use aria-expanded, aria-controls, distinct focus, and Enter/Space operation. A saved explicit expansion can restore in the same context.

Task titles or explicit detail actions open the side page; clicking controls or arbitrary row areas must not accidentally navigate. Group folding and child expansion are independent. Children stay with their parent in stored order and never consume Task pagination slots, become separate Tasks, or inflate progress/counts. Inline edits share normal permissions, concurrency, and review-invalidation behavior.

Use one bounded outer List container, pinned view toolbar, and one minimal scrolling body containing all groups and children. Expansion pushes later rows within that body without enlarging the outer card. No tiny scrollbar per group or child section. Group column headers may stick locally, yielding to the next group rather than stacking. Preserve valid expansion state across return navigation and reconcile it when context, filters, parents, or pages change.

Kanban and Board

Kanban groups Tasks into all six canonical Stage columns. Use approximately 275 px column/card widths and 18 px gaps; horizontally scroll the board when all columns do not fit instead of squeezing them. Each column has a separate approximately 40 px white header with a small status ring, label, count badge, and restrained corners. Show a create plus only in To Do because new Tasks start there.

Cards are approximately 275 × 250 px at the design baseline, with 10–12 px corners, fine borders, 18–20 px padding, and aligned content slots. Show relevant classification/priority/context, a title and optional Task-description preview limited to two visible lines each, useful due/attention metadata, Subtask progress, assignee, and real attachment/comment counts. Keep full values accessible. Use neutral cards and small semantic accents.

Progress is a thin segmented 3–4 px line with the exact Done/total Subtask fraction. Up to twelve children, use one segment per child. Above that, cap at twelve normalized segments, using partial fill where needed and an exact accessible count; do not imply that segment count equals child count. With no children, show No subtasks and omit the bar. Full child progress is not CEO approval.

Each Kanban column scrolls vertically under its fixed header. Dragging and keyboard Move use the common transition service, reject forbidden destinations, and restore position after failure. Board is a distinct ungrouped responsive grid of the same Task cards, with an explicit Stage label, not a second name for Kanban.

Calendar

Calendar places Tasks on their own due dates, with month navigation, Today, the shared filters, and a visible No due date list. Subtasks have no dates and never appear as separate entries. Selecting a Task opens its side page without changing Stage. Use bounded lists for crowded days. Date editing remains in ordinary Task controls; drag-to-reschedule is unnecessary.

Task details forms and testing

Use a shared Task side page, normally 640–760 px wide on desktop where space permits, opening right in English and left in Arabic, and full-screen on mobile. Keep Task ID/title, Stage selector, and close/expand controls accessible. Provide Overview, Comments, Files and tests, Activity. Overview contains description, expected result, parents, assignment, priority, dates, blocker, acceptance criteria, and the compact Subtask rows. Activity is secondary to human discussion.

Use the same Subtask component and records in the table and side page; saved changes immediately update both and parent progress. Support direct Task/comment links, browser back/forward, and full-page fallback when no originating list exists. Closing restores context. Preserve drafts and never bulk-mark comments read on load.

Creation requires Project name/type/purpose; Milestone parent/title/outcome; Task parents/title; and Subtask parent/title. Defaults reduce typing: Task priority Normal and Stage To Do; new Subtasks To Do and, when present, the parent assignee. Allow unassigned capture, but require Task assignment before review. Priorities are Low, Normal, High, Urgent. Parent selectors reject impossible combinations. Use compact dialogs for Projects/Milestones and progressive Task sections; keep Subtasks inline.

Validate consistently on client/server: names/titles up to 160 characters, short purpose 500, acceptance conditions 2,000, comments 10,000, and Task/Project context 50,000. Trim accidental whitespace; reject empty rich-text markup, invalid enums/URLs, inaccessible parents, and inactive assignees. Preserve input after errors and show consequences before deleting descendants or saving a material change.

Checks use Not run, Passed, Failed, or Not applicable; the latter needs a reason and cannot silently waive required criteria. Record expected/actual result, tester/time, tested revision/build, and optional evidence. For software, support module, existing/expected behavior, intended users, permissions, review URL/access instructions, and build reference. For automations, support trigger, inputs, systems, outputs, workflow reference, duplicate handling, failure/retry/recovery, and operating owner. Test applicable end-to-end, failure, and replay cases. Documentation/setup Tasks can use inspection evidence instead of a deployment URL.

Sakinah Build records evidence and references; it does not automatically execute external tests or workflows. If deployment/activation belongs to a Task’s outcome, verify it before review or define another Task. Never claim an inactive workflow is operating. Record the actual Local, Test, or Production environment; a deployment URL is not proof of an isolated staging environment.

Comments reading receipts and notifications

Comments belong to a Task, optionally referencing a Subtask or reply. Support sanitized paragraphs, lists, links, attachments, and mentions of existing members. Requested edits stay here alongside Needs Changes; do not create separate change-request records.

Recent comments is the incoming new-comment queue, newest first, showing author, Task, preview, time, and an N new count. Exclude the viewer’s own comments. Maintain server state per comment revision and recipient: opened_at means the exact comment was reached; read_at means the recipient explicitly selected Mark as read. Queue eligibility requires both timestamps to be absent.

Clicking an incoming item opens the Task’s Comments tab, navigates to the exact comment, and highlights it. Only after successful loading and visibility record opened_at and remove the queue item. Failed navigation leaves it queued. Opening a Task or loading comments never bulk-opens or confirms them.

Inside the Task, an unconfirmed incoming comment exposes Mark as read. Selecting it records read_at, clears any remaining notification for that revision, and shows Read. The author sees Read by [name] with time. Merely opening the item never creates that receipt. Keep this behavior symmetric, recipient-specific, persistent across devices, and idempotent. Reading has no effect on Stage, approval, blockers, or completion.

Editing a comment creates a new revision, displays Edited, and makes the changed wording new to recipients again. Preserve previous revision receipts without presenting them as confirmation of new text. Deletion leaves a tombstone and removes incoming notifications; stale links explain removal. No receipt, reply, or comment-resolution action is a general approval prerequisite.

The bell drawer includes assignments, Ready for Review, Needs Changes, Approved, material review invalidation, comments/mentions, and addressed blockers. Notify the relevant other user, exclude the actor, and deduplicate events. Comment notifications share opened state with Recent comments; dismissing general notifications never manufactures comment read receipts. No email, Slack, WhatsApp, or external-calendar messaging is required.

Blockers have a reason, accountable member, timestamps, and optional resolution note. Both users can manage them. They do not add another Stage and prevent readiness/approval while unresolved. A substantive blocker added to Approved work reopens it through material-change rules. Keep an immutable activity history of meaningful edits, transitions, scope changes, deletion/restoration, account changes, and review invalidation with actor, time, IDs, and relevant old/new values.

Authentication and private access

Implement a Sakinah-branded login page using real supported Sites authentication. Inspect the current native identity helpers and preserve their integration; do not scaffold an unrelated OAuth or custom password/session stack. Use an existing configured company email/password provider only if it is genuinely supported and available. Otherwise provide a working native Sign in with ChatGPT action on the branded page. Do not show fake credential inputs, demo passwords, client-only role switches, or unsupported recovery forms.

Keep Sites audience access separate from application membership. A platform-authenticated visitor must still have an active authorized app membership. Bind membership to the verified stable provider subject when available, not an unverified email alone. Preserve private audience boundaries and explain any genuine additional provider/platform sign-in requirement. Bootstrap the Owner from verified creator authority or a trusted server binding, never the first visitor, display name, typed email, or client role field. Do not provide public self-registration or turn every successful login into membership.

Allow the actual Engineer identity to be entered later through the Members setup form, initially Pending and becoming Active only after the intended verified identity matches. A missing email must not block the independent application build or be replaced by an invented address. Any supported activation link must expire, be single-use, and activate application membership bound to its intended identity only, not a ChatGPT password. A Sites viewer grant is a separate authorized platform action and must not be hidden inside an ordinary membership form.

Use the supported provider/session lifecycle for logout, expiry, revocation, and account recovery. Provide Pending activation, Active, and Inactive membership states where applicable. Expose activation/reset actions only when the provider genuinely supports them; never claim an invitation or recovery email was sent without delivery. Prepare supported access links without sending them automatically. Inactivation must revoke application access. Owner recovery remains tied to verified Owner authority, inaccessible to Engineer administration.

Authorize every record query, search, mutation, and file operation on the server. Validate workspace and parent ownership, not just login. Keep provider secrets and platform/source credentials out of browser code, business fields, examples, and logs. Preserve supported session security and request protections. Do not expose Site ownership or platform access mutations through ordinary app settings.

Data files and server contract

Use durable server storage and private file storage supported by the current Sites starter. Inspect its actual bindings and migrations; use supported D1/R2 facilities where applicable. Local storage may hold harmless presentation preferences, never the shared business database or authorization truth.

Implement these logical records, adapting physical names without changing meaning:

Record	Essential contents
Workspace / Member	Defaults, protected Owner binding; trusted identity, role, membership state, preferences, supported provider references
Project / Milestone	Project type, purpose, planning/archive/deletion state, context, current Milestone; parent, outcome, date, order, completion history
Task	Parents, readable key, title/description, expected result, classification, assignee, priority/date, Stage, content/review/record versions, deletion state
Subtask	Task, title, assignee, status, order, completion metadata, version, deletion state; no description/date
Acceptance check / Review snapshot	Conditions/results, tested content/build, tester/time/evidence; captured content/integrity versions and validity
Comment / Revision / Recipient state	Task, optional child/reply, immutable author; versioned body; recipient-specific opened/read timestamps
Attachment	Opaque storage ID, type/size/name, uploader/time, parent, checksum/version, deletion state
Blocker / Notification / Activity	Reason/accountability/resolution; recipient/event/target/deduplication; immutable actor/action/time/old-new values

Scope all records to the workspace, use stable IDs/server timestamps, and index parent, Stage, assignee, date, deletion, and recipient queries. Enforce uniqueness for Task keys, recipient-revision state, notification events, review sequence, and idempotency keys. Reject unsupported Subtask description/date fields, forged actor/role/approval values, and another recipient’s read state.

Provide shared services for membership, hierarchy CRUD, transitions, checks, comments/receipts, files, notifications, recovery, and consistent read models. Each mutation uses an expected record version where applicable; retry-sensitive operations use idempotency keys. Prevalidate ordinary bulk assignment, priority, moves, and deletion atomically: one invalid/stale item fails the batch without losing input. Do not implement bulk approval.

Commit material edits, revision invalidation, history, notifications, and parent calculations atomically. Approval atomically verifies current snapshots and readiness, records actor/time, closes the Task, updates parents, and notifies the Engineer. Return actionable unauthenticated, forbidden, missing-record, validation, conflict, and temporary-failure errors without leaking unauthorized content.

Store attachment bytes privately with metadata in the database. Support useful images, PDFs, office documents, CSV, text, Markdown, JSON, ZIP, and supported short audio/video formats such as MP3, WAV, MP4, and WebM. Validate MIME type, actual file size, and authorization. Target multiple selection and 25 MiB per file, subject to verified runtime limits; display the real limit and offer reference links if lower. Show actual upload progress, successful files, and retryable failures. Provide private image/PDF/audio/video previews where supported, with authorized downloads otherwise. Do not execute uploaded content or treat an obscure public URL as authorization.

Version reviewed evidence; replacement/deletion of relevant evidence invalidates review, while unrelated draft-file removal need not. External URLs are mutable: record an explicit build/commit/workflow version or dated evidence where available, without claiming a URL freezes its content. Offer a deterministic Copy task brief containing the current outcome, criteria, Subtasks, relevant context, references, and revision label.

Scrolling synchronization and accessibility

Compact dashboard/list panels retain bounded heights with fixed headers and independent scrolling bodies. Recent comments initially shows roughly three rows while scrolling reaches all matching items; counts include offscreen records. Additional items never expand the container or shift neighboring cards. Use minimal neutral-gray 3–4 px rounded scrollbars only for actual overflow, stable gutters, and usable mouse, touch, trackpad, and keyboard behavior. The grouped Task List uses its single shared body; Kanban uses its horizontal region and independent column bodies.

Immediately reconcile committed changes across loaded views. Use supported live updates or refresh relevant active views about every ten seconds, after writes, and on focus, targeting another active session seeing changes within fifteen seconds. Preserve drafts, focus, and scroll position. Show unsaved state during connection loss; offline writes are unnecessary. Use bounded queries/cursors, initially about fifty parent records, and debounce search around 300 ms. Avoid fetching all comments/files/history upfront. Check realistic scale without claiming unmeasured performance.

English is the primary/default language; provide complete Arabic localization and RTL behavior, preserving sensible direction for IDs, URLs, and mixed content. Keep user-entered text unchanged. Store timestamps in UTC, display in Africa/Cairo, use dd/mm/yyyy for date-only values and 12-hour AM/PM times. Date-only values must not shift with timezone/language. An unfinished, nondeleted Task is overdue when its due date precedes today’s Cairo date.

Provide semantic labels, visible focus, keyboard tabs/selectors, drag alternatives, focus-managed dialogs, accessible expanded state, sufficient text contrast, and adequate hit areas. Respect reduced motion. Test desktop, laptop, tablet, and narrow mobile layouts; side pages become full-screen, normal pages avoid horizontal overflow, and compact controls remain usable. Include loading, empty/filtered-empty, no access, expired session, removed content, failed saves/uploads, conflicts, and connection-loss states with useful retry and preserved input.

Sample data and acceptance

Use optional removable records explicitly labeled Sample workspace data, separate from real production data. A useful fixture includes People / HR with Attendance import at four of eight Approved, Collections at three of six, and Lead intake automation at one of five. Add empty Planned examples if needed. Across these active examples, eight of nineteen Tasks are Approved; the remaining counts are three Ready for Review, one In Review, five In Progress, and two Needs Changes. Include a ready Task with all children Done, an unfinished partial-child Task, an overdue Task, a blocker, and incoming comments exceeding one panel viewport. Never invent real accounts, emails, credentials, or company progress, and never reset live records with fixtures on deployment.

Verify the following integration outcomes with meaningful server tests and focused UI checks. Record actual results rather than assertions of completion:

1. Real Owner and Engineer sessions share persistent records; unauthenticated, unknown, inactive, and unauthorized identities cannot query, mutate, search, or download protected data.
2. Verified ownership cannot be acquired by first visit, a client role, forged identity, account administration, restoration, or cloning; the Engineer retains ordinary CRUD but cannot gain code/Owner privileges.
3. Hierarchy validation rejects invalid parents and nested Subtasks. Creation starts Tasks in To Do, and child fields remain limited to title, assignee, and status.
4. Engineer CEO-destination attempts fail from dropdowns, Kanban, generic writes, and bulk requests; valid Owner review transitions complete inline without a new reading/opening gate.
5. Readiness requires existing children/checks complete and blockers resolved. Needs Changes works without a mandatory comment and supports the correction/resubmission loop.
6. Approved closes the Task immediately. Opening details, reading comments, changing views, or collapsing groups never changes workflow state.
7. Progress fractions agree across screens, exclude children from parent Task denominators, handle empty scopes honestly, and reopen parents when unfinished scope returns.
8. Same-Project moves preserve unchanged review; cross-Project moves invalidate context. Delete/restore and archive/restore follow their distinct approval rules with valid parent chains.
9. Material edits reopen reviewed work with preserved history; harmless planning/comment changes do not. Stale CEO approval is rejected without losing an unsaved comment.
10. Recording Passed against the current content revision does not invalidate its own test; later implementation or reviewed-evidence changes invalidate the appropriate results/snapshot.
11. Recent comments excludes own messages, counts all eligible revisions, and removes an incoming item only after successful navigation to that exact visible comment.
12. Opening is distinct from confirmed reading. Mark as read creates only the current recipient/revision receipt, survives sessions, and is not produced by generic notification dismissal.
13. Edited comments requeue new wording without reusing an old receipt; deleted comments leave tombstones and clean up incoming queues.
14. Fixed panels scroll internally without growing. Headers remain accessible, overflow counts are correct, and scrollbars appear only when needed.
15. The four views are distinct and functional over identical data; Calendar uses Task dates and retains undated Tasks, while Kanban keeps reference-sized columns and true child progress.
16. List groups use canonical Stage order, correct defaults/counts, aligned columns, and one shared scrolling body; inline Stage changes move Tasks and reconcile focus/counts correctly.
17. Children initially collapse, remain editable when expanded, and do not alter Task pagination/counts. Chevrons, Stage controls, and title links have separate keyboard/navigation behavior.
18. White sidebar/header/panels match, canvas is slightly darker, active navigation is black with white text/icon, and compact neutral styling replaces old glow, sage fills, giant headers, and bright view controls.
19. Members shows Workspace members followed by Account access, with no Role permissions UI; server protections still work and unsupported provider controls are absent.
20. Private uploads, previews, downloads, evidence versioning, partial failure, and retry work without false success, duplicated files, or unauthorized access.
21. Concurrent writes conflict safely, retry-sensitive operations are idempotent, ordinary bulk operations are atomic, and other active sessions receive saved changes without overwritten drafts.
22. English/Arabic, Cairo dates, keyboard focus, mobile, long text, empty results, expired sessions, and network failures remain usable and consistent.
23. Both workstreams support appropriate acceptance evidence, and no external deployment, automation, or message is falsely claimed or triggered by approval.
24. The built, pushed, saved, and deployed source agree; private audience is preserved; the live application is verified; data/files survive reload and a code deployment.

Implementation and handover

Inspect the current Sites skill and supported starter, authentication, storage bindings, upload limits, routing, migrations, and publishing contracts before choosing implementation details. Build reusable components and shared server services, wiring real persistence and permissions from the beginning. Complete hierarchy CRUD, transitions/review integrity, testing, views, comments/receipts, private files, settings/recovery, localization, and failure states as one integrated application.

Reuse an existing explicitly identified Site rather than creating duplicates, and retain its identity, repository, and audience. If none is explicitly identified, create a new private Site by default. Build and validate the intended source, push the exact commit, package matching output, save the corresponding version, and publish through the current native workflow. Follow deployment to a terminal result and verify the returned live URL. Do not alter access or send invitations merely to make verification easier.

Treat deployed URLs as production, use non-destructive migrations, and keep code version history distinct from data/file recovery. Do not overwrite live work with sample data. If a provider or identity setup remains genuinely unavailable, identify the specific incomplete behavior after finishing independent work; never present mocked login, storage, file access, or permissions as a completed application.

Finish with the verified URL, implemented scope, concise Owner/Engineer operating instructions, actual authentication/access setup, source and saved-version references, meaningful test results, real platform limits, and any unresolved blocker. Include a practical data/file recovery procedure and explain that a code rollback does not itself restore business records. Deliver the working application, not another proposed plan.

Current platform references

Verify the current supported implementation against these official references and the installed Sites guidance:

* Sites data and connections⁠￼
* Sites publishing and sharing⁠￼
* Creating a Site⁠￼