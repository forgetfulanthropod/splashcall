# Maze difficulty slider width

## Problem

On a desktop browser, the Maze settings difficulty slider (the "easy … difficult" control) collapses to a sliver about 1–2 pixels wide. The handle still renders, but there is no usable track to drag along. On a phone-sized viewport the same slider is already wide enough.

Charlie reported this on Dec 6, 2026 at 2:15 PM ET: "There's a desktop bug where maze slider width is like 1 pixel."

## Solution

Give the settings-drawer slider a minimum width so the track stays usable (at least 120px) on desktop and on mobile. The slider may still grow to fill leftover space when the drawer is full width. Do not move the play bar onto the right side of the screen, where the card switcher lives, and do not restyle the drawer beyond this width restore.

## User stories

- As someone playing Maze on a desktop (for example 1280×800 or 1920×1080), I can open Settings and drag the difficulty slider along a visible track.
- As someone playing Maze on a phone, I can still use the same slider; it stays at least as wide as 120px.
- As someone using the card switcher, I still find it on the lower right, and the Mic / Sound / Reload play bar is not moved onto that right-edge gutter.

## Implementation decisions

- The collapse comes from a shrink-to-fit desktop drawer (`Controls` sets `left: initial` when the drawer is open on viewports wider than 600px; `DrawerContents` is `inline-block`) plus a flex-row slider with `flex-grow: 1` and no `min-width`. `@reach/slider` horizontal inputs have a height but no width, so their used width becomes ~0 and the 1px track border is all you see (~2px content box).
- Restore width by setting `minWidth` on the existing slider style in `SettingInput` (both `Slider` and `SpeedSlider`, which share the same flex row). Do not change the play-bar or card-switcher layout.

## Testing decisions

- A headless browser layout check opens Maze settings at desktop 1280×800 and 1920×1080 and at a phone viewport (390×844).
- It asserts the `[data-reach-slider-input]` bounding box is at least 120px wide on each viewport.
- It also asserts `#DrawerButton` (the card switcher) stays on the right side of the viewport.
- Public seam: the live or built web app in a real Chromium layout engine. jsdom cannot reproduce this flex shrink-to-fit width.

## Out of scope

- Redesigning the settings drawer or labels.
- Changing difficulty values or maze generation.
- Relocating Mic / Sound / Reload.
