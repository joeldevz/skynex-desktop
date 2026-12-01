# Visual reference: agent in control of a browser tab

Approved by the maintainer from an interactive mockup. Implementation follows the
app's theme tokens; the mockup used the Skynex dark values shown here.

## Effect on the controlled tab's page area

- The page is dimmed with a black layer at about 30% opacity.
- A glow breathes in from all four edges. Its intensity varies along each edge
  with a few slow overlapping sine waves (about 0.9, 1.4 and 2.1 radians per
  second at increasing spatial frequency), so it moves unevenly like a tide.
  Side edges reach about 11% of the width, top and bottom edges about 8% of the
  height at roughly half strength. It is drawn on a low-resolution buffer
  (about 72 by 44 cells) scaled up with a 14px blur.
- A fine dot grid (6px pitch, square dots 0.7 to 1.6px) covers the page. Dots are
  faint in the middle (about 5 to 19% opacity with a slow diagonal shimmer) and
  brighter and larger where the glow is strong.
- Color: the theme accent (`--primary-base`) while the agent works; the warning
  color (`--status-warning`) while the agent asks for help.
- The agent's cursor (white arrow with a dark outline) glides between targets with
  ease-in-out over about 1.3s. In the product it follows the real target of each
  click, hover or type action and stays at the last point.
- A small label at the top start corner: "Browsing the web", or "Waiting for you"
  while asking for help.
- The effect fades in and out over about half a second. With reduced motion the
  glow and dots are drawn once, still, and the cursor jumps.
- The page does not receive pointer or keyboard input while the effect is on.

## Floating bar

- Centered at the bottom of the page area, opaque elevated surface with a hairline
  and shadow. A spinner, the tab title, a status line in the accent ("The AI is in
  control") or warning color ("Needs you to sign in" from the agent's reason),
  then **Take over** and **Stop**. While asking for help, **Take over** uses the
  warning fill and the bar gets a warning hairline.
- After Take over: no spinner, status "You have control", single **Return to Skynex**.

## Tab strip

- A tab the agent controls shows a small pulsing dot before its title, accent or
  warning by state. It shows while the user looks at another tab.

## Chat

- While a tab of the session asks for help, a note above the composer: the
  agent's reason, with **Take over**.
- After Take over, a note: "You took control of the browser. The AI waits without
  touching this tab." with **Return to Skynex**.
