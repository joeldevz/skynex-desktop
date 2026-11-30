# Workspace overview

## Ownership

The overview edits one workspace through callback props. The parent owns folder picking, persistence, session creation and navigation. Model and agent options come from the parent. This component makes no runtime requests.

`WorkspaceNavigation` binds catalog selection and explicit membership. Its header holds the sidebar page toggles. `WorkspaceSurface` connects the editor to acknowledged catalog writes and `openWorkspaceDraft`. Add folders opens the same directory explorer that adds projects (path field with completion, folder list, checkboxes, hidden toggle, keyboard). Checked folders stay checked while browsing other directories; they show as removable chips in the footer next to the one Add button, which also takes a typed path when nothing is checked. Rows have no per-row add button, in its folder-pick mode: folders already in the workspace show as added, the clone action and the existing-repository identity step are gone, and a path that does not exist cannot be submitted. Each picked path is read through the runtime files API before it is linked, and no project, clone or directory is created. VS Code offers existing editor roots only, through the plain root list. Catalog reads address only the overview's primary folder; creation validates defaults against its selected primary folder.

`WorkspaceCreateDialog` owns the shared new-workspace form used by `WorkspaceNavigation` and Settings → Workspaces. It writes an empty workspace through `useWorkspacesStore.create` and reports the acknowledged workspace ID through `onCreated`. `WorkspaceNavigation` selects that workspace for the main session surface; Settings switches only its own target. The Settings workspace detail reuses `WorkspaceOverview` and supplies the same acknowledged update, folder-picker, unlink and delete behavior as `WorkspaceSurface`; session-creation behavior remains wired to the shared workspace draft flow.

`WorkspaceNavigation` owns the view shell and its pinned footer slot. The parent supplies the sidebar footer and its controller once, outside the overview scroller. Hosts without page buttons omit the navigation row.

The workspace rows and global open-session rows use separate bounded scrollers inside the navigation shell. Their section headings remain visible while each list scrolls. Visibility controls filter the session list in component-local state; they never mutate open-session membership or persist across a remount. A workspace eye filters sessions by captured scope or workspace assignment ID and appears only on workspaces that have open sessions. The global eye shows all sessions or hides them all, and appears only while there are open sessions.

`WorkspaceNavigationSplit` owns their horizontal resize separator. Pointer movement previews the height split on the container without rerendering the lists or writing settings; release, cancellation, or lost capture saves the displayed ratio once. Arrow Up/Down adjust the split by two percentage points and Home/End reach its limits. Both sections retain at least 10% of the available height. The default is 50/50; `workspaceSidebarSplitRatio` in the device-local UI store remembers the choice across remounts and restarts without syncing it to other devices. Header and footer slots stay outside the resized area.

The sidebar's page toggles are Overview and Issues and PRs (desktop only), Archive, the integrations catalog (not in enterprise mode) and Scheduled tasks, each pressed while its page is open. On desktop and web they live in `SidebarTopBar` on the titlebar row; on `mobileVariant` hosts without their own chrome, `SessionSidebar` supplies them as `pageButtons` above the workspace list.

The scheduled-task view uses workspace and folder rows as virtual scopes over
the Chat task store. Selecting a workspace includes its folders; selecting a
folder narrows the target. The task's storage owner remains Chat for these
scopes, while legacy project-owned tasks remain in their separate compatibility
group.

The scheduler keeps the scope tree in wide layouts and uses the same scope
picker on mobile and in narrow panes. The create action and selected scope
share the list header. A foreground load failure offers a retry for that
scope; a background refresh failure retains the last successful list.

## Invariants

- The editor has Home, Folders, Sessions and Scheduled tasks tabs. Home edits only the name and description; saving never sends `defaults`, so defaults saved by earlier builds keep applying to new sessions without a control to change them. Folders are tiles in a grid, each with its description, New session and Unlink, followed by a dashed Add folders tile. Sessions has a title search, folder chips when there is more than one folder, and rows with live activity, folder, archived mark and last update, newest first. Only the active editor panel occupies space. Panels stay mounted so tab changes retain unsaved fields. Switching editor tabs performs no writes. Sessions lists root conversations associated with the workspace folders, including archived sessions, and filters by folder. Listing does not open sessions or alter membership; opening a legacy unscoped root session persists its workspace assignment before navigation. Global Session history access remains removed. Selecting Scheduled tasks opens the shared scheduler with the current workspace preselected; the mobile app routes through its app-surface action so the inline workspace dialog cannot cover the scheduler. Closing the scheduler returns the editor to Home. Errors and deletion confirmation remain outside the panels.
- Name, description, roles and defaults remain in a draft until Save. Folder unlinking writes immediately through the acknowledged catalog operation; a retained write keeps the folder visible and exposes an error. An acknowledged unlink removes only that folder and preserves unrelated unsaved draft fields.
- The workspace header action opens a general-chat draft with a neutral configuration directory and all saved folders in its immutable version 2 scope. A folder-row action keeps the version 1 folder session path. The parent validates access and directory-specific defaults before opening either draft.
- Creation uses saved workspace defaults. Saving the draft updates the defaults used by later sessions when the parent supplies the acknowledged workspace.
- Parent workspace updates replace the local draft. Existing session snapshots remain the parent's responsibility.
- Workspace deletion requires a modal confirmation naming the saved workspace and explaining that only its grouping and configuration are removed. Cancel and dismissal perform no mutation. Pending actions are disabled, and a failed deletion keeps the confirmation and error visible.
- The overview has no filesystem creation or terminal actions. Its optional deletion callback supports independent rendering; the production surface always wires it to acknowledged catalog removal.
- Before opening a composer draft, selected paths pass the existing runtime scope policy. Unsupported isolated-space targets and unavailable folders retain the editor and show a localized error. Folder selection grants no permission.
- When general chat is unavailable, the overview keeps the reason visible and offers a separate chat action for each linked folder. It never chooses a folder automatically.
- Workspace overview selection is restored from device/runtime-local storage. Explicit session or draft navigation clears that selection without changing open membership.

## Decisions

### Why disclosure is separate from scope selection

The wide scheduler rail shows folders under their workspace. By default, only
the selected workspace's folders are open. The chevron changes visibility
without selecting a scope or loading a task list. Its override lasts only while
the scheduler is open. The narrow picker always offers every folder.

### Why Base UI owns tab interaction

Base UI Tabs provides linked tabs and panels, roving keyboard focus and locale-aware arrow navigation. The controls reuse the shared recessed pill track and raised selection styling. Kept-mounted panels preserve unsaved editor fields across tab changes.

### Why Scheduled tasks is a tab-triggered page transition

Scheduled tasks is a shared page, not an editor panel. Its real tab opens the existing page, whose initial scope comes from the workspace already selected by the editor. The tab remains selected while that page is open; closing it returns the editor to Home and leaves its unsaved draft untouched.

### Why callbacks own persistence and creation

The overview can be rendered independently of application stores and runtime initialization. Callback rejection leaves the editable data intact; only acknowledged parent props change the saved basis.

### Why unlinking writes immediately

Unlinking is an independent catalog action with its own serialized, acknowledged store operation. The overview waits for the updated workspace props before removing the folder, preserving unrelated edits in its draft when the acknowledged catalog snapshot arrives.

### Why workspace history uses one global projection

The surface derives unique session rows and their matching folder paths in one pass over global entities and their captured scopes. A local filter reuses that projection. Global loading joins the store's existing request; per-folder reads would start unnecessary OpenCode locations and miss archived conversations. Only initial idle state and explicit Retry request loading, so a failed request never creates a retry loop.

### Why pagination follows the folder filter

Local pages slice the filtered global projection into 10 rows, preserving matching, deduplication and ordering. Server pagination would add requests and split discovery ownership away from the global sessions store.

### Why the footer belongs to the navigation shell

The workspace overview and open-session list share one sidebar shell, so their actions stay mounted in one shared footer outside either scrolling view.
