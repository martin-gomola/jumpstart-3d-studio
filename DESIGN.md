# Design

JumpStart has two product surfaces. AI connection and Notes use Studio components
defined in [studio.css](mcp/browser/ui/studio.css). Builders and Maker Create use the
existing builder system described below, with [Mini rack](design/minirack-mockup.html)
as its reference.

## AI connection and Notes

The model and drawing are the workspace. Notes docks beside the editor on desktop
and below the model on a narrow screen. Opening it preserves access to the model.
Keep drawing tools at the edge of the canvas and put annotation text and saved
marks in their own panel. Use the same placement rules for 2D and 3D controls.
A dialog is for a short decision, such as confirming a destructive action.

Studio CSS owns the semantic palette for page, surface, ink, supporting text,
borders, focus, selection, primary action and danger. Light, dark and high contrast
define those roles explicitly. Add new UI colors to those roles in CSS. Typography
uses system UI with a 24 px workspace title, 14 px reading text and 13 px control text.
Use tabular figures for dimensions and preserve the unit next to its value.

Use a 36 px control baseline and an 8 px control radius. Keep tab selection, tool
selection, and primary actions visually distinct. Reserve a filled button for the
next action in context. The empty Notes screen guides creation. Once a mark exists,
the handoff can be copied. Copy actions say what goes to the clipboard. A mark records
where to look and its text describes the requested change.

Build new AI and Notes surfaces from Studio roles. Keep editor theme classes and
Builder selectors out of new components. The published styles are the source for
token values and state variants. Check 2D, 3D, empty and selected states at wide and
narrow widths, plus dark mode, high contrast, and keyboard focus before shipping.

## Builder and Maker Create styling

In the Maker workspace, Create and AI connection are the top-level tabs. Create
owns a collapsible workflow sidebar. The collapsed rail keeps shortcuts to each
workflow. The top-level selection uses an underline and workflows use a filled state.

The builder system uses quiet grey pages, white cards, soft shadows and blue
actions. Its styles live in [rack-builder.css](mcp/browser/ui/rack-builder.css) and
the Maker styling in [templates.css](mcp/browser/ui/templates.css). The rules below
apply to those existing surfaces.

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
| Card | 16 px |
| Panel, segmented group | 12 px |
| Control, option card, field | 8 px |
| Small detail, checkbox | 4 px |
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
