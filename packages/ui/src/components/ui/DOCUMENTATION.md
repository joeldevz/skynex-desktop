# Shared UI primitives

## Ownership

This folder owns runtime-independent controls and their Base UI integration, including dropdown focus and dismissal. Feature-specific model filtering belongs to `components/model-picker`.

## Invariants

- A root dropdown opened by keyboard or controlled state stays open when the pointer leaves its popup. Hover dismissal applies only to a dropdown opened by trigger hover.
- Escape, outside presses, item selection, and window blur retain their normal dismissal behavior. Submenu hover behavior stays with Base UI.
- Each opening has its own hover-dismissal eligibility; closing clears it.
- `Textarea` offers emoji on `:` in both modes (`components/emoji/`, placed by `components/inline-picker/`); its forwarded ref is the textarea element itself.
- About links and fallback release links point to `joeldevz/skynex-desktop`. The About footer preserves OpenChamber attribution. Upstream community accounts are not Skynex support channels.
- The About dialog reads the installed Skynex CLI version from `/api/system/info`; missing or invalid values render as unknown, and every opening refreshes the value. Older servers and runtimes without the field remain supported.
- `OpenChamberLogo` uses the generated filled Skynex path. The finite ribbon animation is rendered only for the animated splash variant; reduced-motion users see the static mark.
- The browser tab strip uses the `accent` variant to mark the active tab with a rounded contour, label, and icon in the theme accent. The contour does not affect tab dimensions, and the active tab keeps the header background and exposes `aria-selected`.

## Decisions

### Why hover dismissal follows the opening reason

Base UI 1.4 has no opening DOM event when a caller changes the controlled `open` prop, so it treats that popup as hover-dismissible. Filtering can shrink it away from a stationary pointer and close it during typing. The shared dropdown root cancels that hover close unless a trigger-hover event opened the menu, preserving explicit hover menus without caller-specific workarounds.
