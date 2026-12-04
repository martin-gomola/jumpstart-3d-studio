# Design

How Maker workspace screens are built. It sets rules and tokens, not layouts: a
workspace may change shape whenever its task changes, as long as it keeps to
these rules.

Tokens live in [`mcp/tokens/ai-status.json`](mcp/tokens/ai-status.json) and
reach CSS as `--ai-status-<name>`. CSS never writes a raw length, colour or
shadow; add a token instead.

## Spacing

One scale, used for stack, inline and inset:

| Token | Value | Use |
| --- | ---: | --- |
| `spaceXs` | 4 px | icon to annotation, tightly related items |
| `spaceSm` | 8 px | inline icon and text, rows in a list, button padding block |
| `spaceMd` | 16 px | default stack gap, card and sidebar inset |
| `spaceLg` | 32 px | between groups of components |
| `spaceXl` | 64 px | sparse major separation only |

Older tokens (`gap`, `panelGap`, `sectionGap`, `toolSize*`) stay for screens not
yet moved; new and touched work uses the `space*` scale.

## Type

Four type roles on the system UI font stack (`--f-ui`); nothing downloads.

| Role | Token | Size / line | Weight |
| --- | --- | --- | --- |
| Section heading | `typeHeadingLarge` / `lineBody` | 16 / 24 | 500 |
| Item name, button | `typeInteraction` / `lineTight` | 14 / 16 | 500 |
| Body | `typeBodyMedium` / `lineBody` | 14 / 24 | 400 |
| Annotation, notes, counts | `typeAnnotation` / `lineTight` | 12 / 16 | 400 |

Numbers that are compared (counts, sizes, watts) use tabular figures. Ids and
anything a person copies use `--f-mono`.

## Shape and elevation

- Controls and rows: `controlRadius` (8 px). Cards keep `workspaceRadius`.
  Icon-only buttons are circular. Badges use `controlRadius`, never a pill
  hack.
- Button heights: `controlSm` 32 px for dense rows, `controlHeight` 40 px
  default, `toolTarget` 44 px on touch. Text buttons use `spaceMd` inline
  padding and `spaceSm` between icon and label.
- Flat content has no shadow. A hovered row or picker lifts to elevation 1
  (`--shadow`); menus and popovers go higher. Do not add shadows to cards.

## Colour roles

Colours are the app's semantic theme variables (`--ink`, `--ink-2`, `--panel`,
`--line`, `--accent`, `--accent-soft`, `--on-accent`, `--focus`), so the light,
dark and high-contrast themes keep working. `--accent` is the one primary
action colour and the selected state; everything else is neutral. A state is
never shown by colour alone: selected rows also get a border or `aria-pressed`
style, and counts carry text.

The accent stays the app's own blue. Changing the accent is one decision for
the whole app and all three themes, never a per-screen choice.

## Workspace layout

- A workspace is a stage plus a sidebar. The sidebar sits beside the stage
  from 52 rem up, between `sidebarMin` and `sidebarShare` of the width, and
  scrolls on its own.
- The sidebar collapses to a rail of its section pictograms, never to nothing.
  Each rail button opens the sidebar at that section. Below 52 rem the
  sidebar stacks under a sticky stage instead.
- Every sidebar section is a card with a pictogram heading. The heading's
  pictogram is the one the rail shows.
- Lists of things a person acts on are rows, not loose buttons: the name, a
  one-line annotation, then the facts (how many, an id) aligned on one line.
  Rows share one width; nothing in a row is a separate floating box.

## Writing

Sentence case, short labels, plain verbs. A note says what to do or what it
means, in one or two sentences. No em dashes, en dashes or double dashes.
