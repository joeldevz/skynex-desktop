# Integrated browser

## Profiles

The desktop context panel shows the selected profile's tabs in its browser strip.
The profile picker selects a saved tab or opens an empty one for that profile.
The UI store owns the profile list and tab metadata. Electron owns the site data.

Main uses the existing persistent partition. Named profiles use opaque UUID v4
partition names so that editable display labels cannot identify a session.
Isolated-space previews keep their space-specific partitions, and the web iframe
has no profile picker. A popup follows the profile of its originating tab even
if the user is looking at another profile. Agent profile opens leave the panel
selection alone.

Agent opens can use a named profile only on the local desktop runtime. A
remote runtime's implicit open uses Main; an explicit named-profile open fails
without creating a tab. Remote desktop actions check the resolved tab against
the saved directory and tab ID before waking, driving, or closing it. Snapshot
tab lists omit local named-profile tabs on remote desktop runtimes.
Only the desktop interface can start deletion of a named profile; browser tools
cannot open the confirmation. Once the user confirms, Electron clears the
profile's site data before the picker removes its saved tabs. A failure keeps
the profile available for retry. Main cannot be deleted.

### Why local bindings are saved on tabs

An explicit local desktop profile open records the binding, including Main.
That tab keeps its local directory while a Space draft is preparing or ready.
Unbound tabs of the shown project still follow the draft. Tabs owned by a
Space always use that Space. The selected profile and tab ID carry no binding
authority. An incomplete explicit binding is discarded during restoration; only
legacy unbound tabs can default to Main. Navigation in a borrowed Space preview
does not overwrite the host tab's address, and new tabs from that view belong
to the Space itself.

### Why guest commands use the attachment

Electron main records each guarded webview's host and session on attachment.
Only the owning host's main frame can use native appearance, focus, input
or capture commands on that guest. Main checks the current guest
against the recorded attachment before acting.

Window adoption installs these guards explicitly. The splash creates the first
window before main registers its `web-contents-created` listener, so that listener
alone cannot protect the adopted window's guests. Guard installation is idempotent.

### Why media access uses live native context

The local desktop host reports tab visibility and agent control with a monotonic
revision for each guest. Agent actions await their native control update before
executing page code. A missing state, a hidden tab or agent control blocks media.
Electron also requires the owning window to be visible, focused and not minimized.
Native agent input and focus emulation mark the guest as agent-controlled before
dispatch. Keyboard focus inside an embedded guest cannot establish the active tab;
Electron can report another guest as its globally focused WebContents.

Electron binds a media request to the attached profile, canonical origin and a
main-owned document generation. A main-frame reload advances the generation
even when its URL stays the same. Eligibility and the independent profile
switches are checked after the native prompt and again inside queued settings
writes. A saved allow or deny applies only to that profile, origin and device.
Permission checks return false for media so requests always pass through this
live validation. Web, VS Code, hosted mobile and Capacitor keep their existing
browser behavior and do not receive this desktop permission capability.

### Why browser tabs use a generic icon

Desktop tabs and the panel header use the built-in browser icon. The desktop
shell has no command to download site icons for the tab strip. Web, VS Code,
hosted mobile and Capacitor keep their existing generic icons wherever the
browser tab is shown.

## Annotations

The desktop browser pane owns the annotation composer and the active annotation run. The annotated page owns the selection, regions, and drawing marks. The existing chat attachment flow owns the resulting screenshot and comment after submission.

### Why the editor lives outside the page

The microphone and editable transcript use the same dictation service and settings as chat. The desktop pane requests the current mark's rectangle and viewport using a fixed script while annotation mode is open. The editor validates those numbers and uses them only to position the bubble within the webview's on-screen bounds. The page never receives audio or comment text. The pane accepts an annotation only after an explicit attach action for the current run and adds the renderer's comment to the validated result. Closing the panel, navigating, or switching chats discards that run. The existing iframe annotation flow retains its in-page text editor.
# Profile deletion confirmation

The profile picker and agent-requested deletion share the translated confirmation
dialog. The agent request carries the named profile id, and the desktop adapter
checks that id again when the person confirms. Closing the dialog changes nothing.

## Agent control

Agent navigation checks cancellation after resolving a tunnel target before applying it to the webview. A cancelled resolution also cannot surface a stale tunnel error.

### Why control checks the saved tab and the captured runtime

The saved tab owns profile assignment. Request parameters select a target,
and controller registration supplies a view, so neither grants profile access.
Each action captures its runtime before claiming the request. Switching away
aborts pending work and cancels hover or selector capture before native dispatch
if selector preparation is still pending. Checking only the result would leave
the native action already sent. Full-page capture asks Electron for layout first,
then checks cancellation before separately requesting pixels. Electron validates
guest ownership for both requests. Tab registrations and manual locks share a
directory-qualified identity because a persisted tab ID can recur in other projects.
Explicit tab lookup stays in the caller's project, or the shown project when no
caller project is available. A miss never selects a tab from another project.

The renderer owns per-tab agent, help and human control state in `lib/browser/agentControl.ts`. Help aborts active actions on that tab and blocks every session's actions until timeout, cancellation, turn end, or human takeover followed by handback. A duplicate request cannot replace the first help request. Takeover aborts active actions and refuses further agent actions until handback, even if help times out or is cancelled. Broker cancellation reaches the renderer through the shared event stream.

Browser tabs show a shared-clock activity dot while agent control or a help request is active. The dot uses the warning color for help and stops blinking under reduced motion.

The desktop webview stage owns the control overlay, pointer marker and focus guard. Agent and help modes intercept page input while leaving the floating controls usable; human mode restores page interaction. The shield leaves the center of the page clear. Broad bands of light travel along the edges, with the strongest glow on the sides. The light uses the theme accent during work and the warning color during help.

The bottom control and the annotation composer share the same glass capsule. The user can drag the control by its background to uncover what it hides; it stays inside the pane, its buttons keep their clicks, and it returns to the bottom center the next time control starts. The control shows a status dot, a short status, **Take over** and an icon-only Stop with a localized label. Stop is a light red square button. During help the bar shows the full reason. During human control it shows a short status, **Return to Skynex** and Stop; Stop then ends the turn and releases the tab, since nothing is left to hand back. The tab title stays in the tooltip and accessible text. The pill disappears when control is released. Above the chat composer, `BrowserAgentDock` shows the same per-tab state in the floating panel used by permissions and questions: the help reason with **Take over**, or the handback while the user holds the tab. Help takes priority over a held tab, and a pending permission or form keeps the dock out of the way.

### Why the edge moves at the display cadence

The shared indicator clock advances four times a second. That is enough for the tab marker, but a travelling crest visibly jumps between positions. The browser interpolates the edge transforms continuously without React updates per frame. Only a visible, controlled pane needs this motion. A paused pane or a reduced-motion preference leaves a static edge; hidden and released panes do not animate.

### Why Stop lives in `lib/browser/agentControl.ts`

`stopBrowserAgentTurn` aborts the session's turn and releases its tabs. It sits beside the control state rather than in the component file so that file exports only components and keeps fast refresh working.

### Why turn cleanup watches live activity

The single browser surface watcher ends control after a session's observed turn activity settles. It waits for an active observation first, since an absent live status during startup is not proof that the turn ended. Human takeover survives turn cleanup until the person returns control.
