# Integrated browser profiles

## Resolved decisions

- Users can create and switch between named profiles in the integrated desktop browser. The existing browser becomes the Main profile and keeps its existing tabs and site data.
- A new profile starts clean. Its tabs share cookies and site storage with each other, and profiles keep that data separate from one another across app restarts.
- A link opened from a Skynex chat into the integrated browser goes to the active profile.
- After a restart, each profile restores its own list of open tabs. A restored page loads when its tab is selected.
- In the local desktop browser, users can delete a profile they created after confirming the permanent removal of its tabs, cookies, and site data. Main stays available and cannot be deleted. If the selected profile is deleted, the browser returns to Main.
- The first version lets the agent list profiles, create a named profile, and open a background tab in an explicitly chosen profile through the Skynex Browser tools. This includes profiles that already exist, such as Main. The tab uses the chosen profile's existing sign-ins and site data. These actions leave the visible profile and tab selection unchanged.
- Skynex Settings has a Browser page for saved profiles. The picker in the browser toolbar remains available for quick switching.
- Each profile, including Main, has separate camera and microphone preferences. Both devices are blocked by default. Enabling a device lets an eligible foreground site ask for human consent on its first request. Skynex remembers the decision for that site origin and device in that profile only. Turning off a device blocks new requests in that profile even if the site has a saved approval. The agent cannot grant access.
- Only the user can start profile deletion, from the desktop interface. Browser tools cannot request or confirm it.

## Out of scope

- Profile deletion without explicit human confirmation, or device access granted by an agent.
- Separate instances of the Skynex app and per-tab isolation within a profile.
- Profile support in the external web client's iframe, and changes to existing isolated-space previews.

## Ready for planning

Yes. No open product decisions block planning.
