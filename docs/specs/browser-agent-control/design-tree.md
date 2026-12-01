# Agent control of integrated browser tabs

## Resolved decisions

- D1: A controlled desktop browser tab shows broad, feathered waves travelling continuously along the edges in the theme accent, with the strongest light on the sides. The center stays clear. Reduced motion keeps a static contour. The agent's cursor and the small marker in the tab strip still identify its work. A tab the agent does not control stays unchanged.
- D1b: The bottom control uses the same glass capsule as the browser annotation composer. It holds a status dot, short status, **Take over** and a square Stop icon. The tab title remains in its tooltip and accessible text. The composer and the control share their appearance but expose separate actions.
- D1e: A help request or a tab the user holds shows above the chat composer like a question, and the session moves to Waiting for you in the open-session list, with a browser marker on its row.
- D1d: The user can drag the bottom control by its background, within the pane, when it covers something they need to press. It returns to the bottom center when control ends.
- D1c: Stop is a light red square in every state. While the user has control, the bar shows "You have control", **Return to Skynex** and Stop; Stop there ends the turn and releases the tab.
- D1a: While the user has control, the pill offers **Return to Skynex**. Once control is released, by turn end or Stop, the pill disappears; nothing stays behind after a normal turn. Control the user took stays with the user until they return it, even after the turn ends; returning it then only releases the tab and never starts or resumes a turn.
- D2: While the agent is in control, the page does not accept the user's pointer or keyboard input. The floating bar stays usable.
- D3: The effect starts with the agent's first action on that tab and lasts until the chat turn that issued it ends, the user takes over, or the user presses Stop. It does not switch off between actions.
- D4: **Take over** pauses only browser control for that tab. The chat keeps running. Further agent actions on that tab fail with a clear message that the user has control, and an action already running on that tab is cancelled. The chat shows a note with **Return to Skynex**, which lifts the pause.
- D5: **Stop** behaves like the chat's stop button: it ends the running turn, and any action still running in the browser is cancelled.
- D6: The agent can ask the user to take control, with a short reason such as signing in or entering a verification code. The tab and the chat show the request in an attention color with **Take over**. The agent's request waits until the user returns control, Stop is pressed, or a time limit passes, and the agent then continues.
- D7: The agent should ask for control before sign-ins, verification codes, payments, publishing, deletions and authorizing third-party apps.

## Scope

- Local Electron desktop with the integrated browser. Web, VS Code, hosted mobile and Capacitor show pages in a display-only frame that the agent does not control, so they are unchanged. Extension browser providers keep their own control path.

## Out of scope

- Separate agent workspaces like ego(lite) Spaces; agent tabs keep opening in the background as today.

## Ready for planning

Yes.
