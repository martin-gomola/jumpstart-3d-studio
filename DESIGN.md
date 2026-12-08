# Design

Our own design, for the Builders (`/rack`, later `/bins`) and the editor's Maker workspace. It is
minimal and Apple-like: quiet grey pages, white cards, soft shadows, one blue, pills and segmented
controls. The source is [design/minirack-mockup.html](design/minirack-mockup.html); when this file
and the mockup disagree, the mockup wins and this file is updated.

The editor's own JumpStart styles (its theme, `mcp/tokens/ai-status.json`, the older rules in
`templates.css`) are not a fallback. New and reworked screens follow this file, not them.

Where it lives:

- `mcp/browser/ui/rack-builder.css`: the Rack builder page, the mockup's CSS as it is.
- `mcp/browser/ui/templates.css`, the "Maker workspace in the Rack builder's look" layer at its end:
  remaps the editor's variables inside `.ai-setup-panel` and reshapes its controls, so every
  Maker panel follows. High contrast keeps the editor's styles: it relies on their borders.

## Colour

Light and dark through `color-scheme` and `light-dark()`; nothing else switches.

| Role | Light | Dark |
| --- | --- | --- |
| Page | `#f5f5f7` | `#000` |
| Card, surface | `#fff` | `#1c1c1e` |
| Ink | `#1d1d1f` | `#f5f5f7` |
| Secondary ink | `#5e5e63` | `#a1a1a6` |
| Tertiary ink (notes, counts, captions) | `#636368` | `#98989d` |
| Hairline | `rgba(0,0,0,.08)` | `rgba(255,255,255,.1)` |
| Fill (controls, fields) | `rgba(118,118,128,.12)` | `rgba(118,118,128,.24)` |
| Blue (selected, focus, links) | `#0071e3` | `#0a84ff` |
| Primary button / its hover | `#0071e3` / `#0062c4` | `#0071e3` / `#0062c4` |
| Green (on, fits) | `#34c759` | `#30d158` |
| Green chip text, on `rgba(52,199,89,.14)` | `#1b6e31` | `#30d158` |
| Orange (power, warnings) | `#ff9f0a` | `#ff9f0a` |
| Warning text (`--warn-ink`: amber chip, warning notes) | `#a82b00` | `#ff9f0a` |
| Blue text on the stage (`--blue-ink`: selected shelf label) | `#005bb5` | `#409cff` |

Blue is the one action colour. All text, notes and captions included, reaches 4.5:1 on cards and
the page in both themes and in hover (`mcp/tests/rack-builder-ui.test.mjs` checks the inks). That
is why the secondary and tertiary inks are darker than the mockup's, and why the primary button keeps
`#0071e3` in dark mode (white on `#0a84ff` is 3.6:1). A state is never colour alone: selected things also carry
`aria-pressed` styling, and counts carry text. Nothing is dimmed to say "unused": a 0 count says it.
Drawings use their own variables (`--print`,
`--strip`, `--pattern`, `--cavity`, `--metal`, `--device`), set from the user's filament picks.

## Type

The system font: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif`,
antialiased. Nothing downloads.

| Role | Size / weight |
| --- | --- |
| Page title | 22 / 600, letter-spacing -0.02em (20 on a phone) |
| Card title | 15 / 600, letter-spacing -0.01em |
| Body, row name, button | 13 / 500 for names and buttons, 400 for body |
| Note, annotation | 12 / 400, line-height 1.45, tertiary ink |
| Group label | 11 / 600, uppercase, letter-spacing 0.06em, tertiary ink |
| Stat value | 17 / 600 |

Numbers people compare use tabular figures. Ids and anything copied use a monospace font.

## Shape and elevation

| Element | Radius |
| --- | --- |
| Stage | 20 px |
| Card | 14 px |
| Option card, swatch tile | 10 px |
| Segmented group / its buttons | 11 px / 8 px |
| Field | 8 px |
| Checkbox | 5 px |
| Button, chip, stepper, pictogram button | full pill or circle |

Cards and the stage lift with one soft shadow:
`0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.06)` (dark: `rgba(0,0,0,.5)`). Nothing else
casts one. No borders on cards; a hairline separates rows inside a card.

## Controls

- **Buttons**: pills, 30 px high, 0 14 px padding, 13 / 500, on the fill. The primary one is solid
  blue with white text; one per area. Hover deepens the fill (or darkens the blue) and never changes
  the text colour.
- **Segmented control**: an inset track (`#e3e3e8`, dark `#0b0b0c`, a 1 px inner shadow), 3 px
  padding and 2 px gaps; the chosen segment is raised in `#0071e3` with white 600 text in both
  themes. Use it for 2 to 5 exclusive choices, never a native `<select>`.
- **Option cards** (cable count, vent pattern): a hairline outline; chosen gets a 2 px blue inset
  and a faint blue tint.
- **Switch** for on and off, **stepper** (− count +) for counts.
- **Checkbox**: 18 px, 5 px radius, a 1.5 px tertiary-ink outline; checked fills blue with a white
  tick. For several independent options in a list; one on/off setting is a switch.
- **Fields**: filled, no border, 8 px radius.
- **Pictogram buttons**: 36 px circles on the fill, for row actions (move, remove, add, view in 3D).
  Their name is the tooltip and the accessible label; text labels only where an icon is unclear.
- Focus is a 2 px blue outline, 2 px out, on everything that takes focus.

## Layout

- A page is a sticky glass top bar (blurred page colour, hairline under it), then a stage beside a
  column of cards, 24 px apart, max width 1440 px.
- The stage is the drawing or the 3D view on a soft radial gradient. It stays in view while the
  cards scroll. On a desktop the drawing scales to the stage's height, so the title, the drawing,
  its caption and the hint never overlap.
- The column of cards starts with what is live: the selection, then the overview (fit chip, stats,
  a bullet graph for the 5 V load with marks at 80 % and 100 % of the supply). Under them a
  segmented tab switcher shows one task card at a time (Devices, Build, Parts). On a desktop the
  column is the window's height and only the open task card scrolls.
- The fit chip names the worst problem: does not fit, over the supply, power tight, little
  headroom, other notes; it is green only when none apply. Setup advice (the supply's trimmer note)
  is a plain note, not a warning.
- One primary button per page, in the top bar.
- Under 1080 px the cards go under the stage; under 640 px the top bar wraps its view switcher to a
  full-width second row and labels shorten. Undo and Redo stay; controls grow to touch size
  (segments 34 px high, steppers 36 × 34 px, colour swatches 32 px).
- Lists people act on are rows: name, one line of notes, then the facts or actions at the end.

## Writing

Sentence case, short labels, plain verbs. A note says what to do or what it means, in one or two
sentences, and is left out when the control already says it. No emoji, no em dashes, en dashes or
double dashes, no one-sided coloured borders.
