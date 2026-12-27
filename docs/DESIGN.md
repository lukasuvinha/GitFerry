---
version: alpha
name: GitFerry
description: >-
  Design rules for the GitFerry Obsidian plugin. Obsidian's own look and CSS
  variables come first; Material 3 supplies structure; Apple's Human Interface
  Guidelines supply behavior and accessibility checks.
---

# DESIGN.md: GitFerry

**English** · [Português (Brasil)](pt-BR/DESIGN.md)

[README](../README.md) · [Contributing](../CONTRIBUTING.md)

**Tags:** [Obsidian] Obsidian rule or variable · [M3] Material 3 · [Apple] HIG · [Common] Google and Apple agree · [Decision] decision already recorded in the project.

## Overview

GitFerry must look and feel **native to Obsidian**: anyone who installs it should not be able to tell where Obsidian ends and the plugin begins. The user's theme, light or dark mode, and accent color always win. [Obsidian]

Order of authority for this project:

1. Accessibility minimums (the stricter of Google and Apple). [Common]
2. Obsidian's plugin guidelines and CSS variables. [Obsidian]
3. Material 3 for structure and hierarchy, never for appearance. [M3]
4. Apple HIG as the behavior and review checklist. [Apple]

Obsidian's guidelines: "hardcoding the styling in the plugin code makes it impossible to modify with themes and snippets"; use CSS classes in `styles.css` and "use the CSS variables provided by Obsidian"; create a custom variable only when none fits. [Obsidian]

## Colors

Never write hex, rgb or hsl values. Map every Material 3 role to its Obsidian variable: [Obsidian replaces M3 colors]

| Purpose (M3 role) | Obsidian variable |
|---|---|
| Page background (`surface`) | `--background-primary` |
| Secondary area, panels (`surface-container`) | `--background-secondary` |
| Alternate rows, subtle fill | `--background-primary-alt` |
| Main text (`on-surface`) | `--text-normal` |
| Secondary text (`on-surface-variant`) | `--text-muted` |
| Hints, disabled text | `--text-faint` |
| Primary action fill (`primary`) | `--interactive-accent` (hover: `--interactive-accent-hover`) |
| Text on primary (`on-primary`) | `--text-on-accent` |
| Neutral control fill | `--interactive-normal` (hover: `--interactive-hover`) |
| Accent text and links | `--text-accent` |
| Dividers and borders (`outline-variant`) | `--background-modifier-border` |
| Hover/pressed state layer | `--background-modifier-hover` |
| Error | `--text-error`, `--background-modifier-error` |
| Success | `--text-success`, `--background-modifier-success` |
| Warning | `--text-warning` |
| Extra status colors, if ever needed | `--color-red`, `--color-orange`, `--color-yellow`, `--color-green`, `--color-cyan`, `--color-blue`, `--color-purple`, `--color-pink` (tint with `color-mix()`, the `-rgb` variants are deprecated) |

Rules:

- **Status is never color alone.** Synced, pending, error, paused and "no encryption" always show an icon and a word next to the color. [Common]
- **One color, one meaning.** Accent color means "you can act here". Do not use it for decoration or for read-only text. [Apple: "Avoid using the same color to mean different things"]
- The "shared folder without encryption" warning uses `--text-warning` with an icon and plain text, never color alone. [Decision 14/12; Common]

## Typography

- **Do not set `font-family`.** Inherit Obsidian's interface font so the user's choice and theme apply. [Obsidian]
- Sizes: `--font-ui-smaller` (12px default), `--font-ui-small` (13px), `--font-ui-medium` (15px), `--font-ui-large` (20px). Note text inside previews follows `--font-text-size`. [Obsidian]
- Weights: `--font-normal`, `--font-medium`, `--font-semibold`, `--font-bold`. No thin or light weights. [Obsidian; Apple: avoid light weights in small text]
- Line height: `--line-height-normal` for text, `--line-height-tight` only for single-line labels. [Obsidian]
- Hierarchy comes from size and weight, not from new colors. [Apple]
- **Sentence case everywhere:** "Template folder location", not "Template Folder Location". [Obsidian; Common]
- Nothing smaller than `--font-ui-smaller`. [Apple: minimum readable size]

## Layout

- **Spacing:** Obsidian's 4px grid variables only: `--size-4-1` (4px), `--size-4-2` (8px), `--size-4-3` (12px), `--size-4-4` (16px), `--size-4-6` (24px), `--size-4-8` (32px), `--size-4-12` (48px). Use `--size-2-*` for fine 2px steps. [Obsidian; same grid as M3]
- **Settings tab:** built with Obsidian's `Setting` API. Section titles with `setHeading()`, never raw `<h1>`/`<h2>`. No top-level heading named "General", "Settings" or the plugin name; no word "settings" inside headings ("Advanced", not "Advanced settings"). [Obsidian]
- **One primary action per view** (for example "Sync now" in the Central). [Common]
- **Touch targets on mobile:** at least 48 × 48px of tappable area for every control in the Central, device list and pause menu. [Common: stricter of 48dp and 44pt]
- **Desktop:** keep Obsidian's native control sizes; do not enlarge them. [Obsidian; Apple: macOS controls are smaller by design]
- **Spacing between targets:** at least `--size-4-2` (8px); `--size-4-3` (12px) between bordered buttons. [Common]
- **Safe areas on mobile:** panels and windows respect the device safe area (bottom gesture bar, notch). [Apple; Decision PR #34]

## Elevation & Depth

- Use Obsidian's own `Modal`, `Menu` and `Notice`. They bring their own shadows and backgrounds; do not add shadows. [Obsidian]
- Depth inside a view comes from `--background-primary` vs `--background-secondary`, not from shadows. [M3 tonal idea, painted with Obsidian variables]
- No glass, no blur, no gradients. [Common]

## Shapes

- Corners: `--radius-s` (4px), `--radius-m` (8px), `--radius-l` (12px), `--radius-xl` (16px). [Obsidian]
- No Material pill shapes on buttons or chips; buttons use Obsidian's native look. [Obsidian replaces M3 shapes]
- Nested corners are concentric: the inner radius is the outer radius minus the gap (for example a `--radius-l` card with 4px padding holds `--radius-m` items). [Apple concentric corners; M3 inner smaller than outer]

## Motion & Micro-interaction

- Obsidian itself uses very little motion. Keep it that way: short transitions only (up to 200ms), for opening/closing the Central, the drawer and menus. No springs, no bounce. [Obsidian look; Apple: brevity and precision]
- **The user can interrupt everything.** No animation blocks a click. [Apple: "Let people cancel motion"]
- **Drag to close follows the finger** and closes in the same direction it was dragged. [Apple: motion follows the gesture; Decision PR #35]
- **Every gesture has a button.** The drawer that closes by dragging also has a visible close or back control. [Apple: "Offer alternatives to gestures"]
- Respect `prefers-reduced-motion`: replace movement with an instant change or a fade of up to 150ms. [Common]
- Progress (sync running) uses Obsidian's spinner or a static "Syncing…" label, never a looping decorative animation. [Common]

## Voice & Content Strategy

- English UI text in the plugin, with the pt-BR documentation alongside it. [Decision 19/12]
- Sentence case. Buttons say the result with a verb: "Sync now", "Resolve divergence", "Pause until 8:00". [Common]
- Errors appear next to what failed, say what happened and what to do, without blaming. Example: "GitHub refused the token. Check that it has access to this repository." [Apple: writing]
- Short notices: "Click **button**" style, no links inside notices. [Decision PR #31]
- Settings labels describe what the option does when turned on. [Apple: settings labels]

## Components

- **Buttons:** native `<button>`. Primary action: class `mod-cta` (uses `--interactive-accent`). Destructive action: class `mod-warning`. Everything else: default button. [Obsidian]
- **Icons:** Obsidian's built-in icon set via `setIcon()`. Icon-only buttons have an `aria-label`. [Obsidian; Common]
- **Device list:** keep the Material 3 list anatomy (leading icon, device name as headline, status and last sync as supporting text, trailing action), painted with the Obsidian variables above. 2-line items at least 48px tall on mobile. [M3 structure; Obsidian colors; Decision 23/12 and 26/12]
- **Central:** opens as a window by default, with the option to use a side panel and choose the side. [Decision PR #32, #34]
- **Pause menu:** options as a native `Menu`; custom time uses a date picker and wheels with 1-minute steps. [Decision 23/12]
- **Confirmations:** only for actions that lose data and cannot be undone (for example a "Resolve divergence" choice that discards one side). Reversible actions run at once and offer "Undo" in the notice. [Apple: feedback and alerts; Common]
  - **Exception, "Join with…":** joining two devices keeps its confirmation even though "Separate" reverses it, because the join applies on every device that uses the vault. [Decision 26/12]
- **Notices that carry an action** (like Undo) must also be reachable another way after they disappear, for example from the Central history. [Apple: "Minimize use of time-boxed interface elements"]

## Avoiding the AI look

Rules where Google and Apple agree, applied to the plugin. None of them changes Obsidian's look. [Common unless noted]

- **Spacing by proximity:** smaller gaps inside a group (device name and its status) than between groups (one device and the next), always with `--size-*` variables.
- **Cut extra text:** a setting gets a description only when its name is not enough. No greetings, slogans or text that repeats a label. [Apple; Obsidian]
- **Badges are for exceptions:** the normal state of a device ("Synced") is plain muted text; only exceptions get color and an icon (error, pending, paused, no encryption). If every row has a colored badge, none stands out.
- **Wrap before truncating:** device names and file paths wrap by default. Truncate only where a row must keep a fixed height, and then show the full text on hover (`title`), in the accessible name and in a copy action. Nothing disappears at 200% text size.
- **No gradients.** [Common; Obsidian]
- **One modal at a time:** a modal never opens another modal. If the Central opens as a window, "History" and "Resolve divergence" replace the window content or open a separate leaf, never a second modal on top. (To check in the current code.)
  - **Exception, serious confirmations:** a confirmation for an action that loses data or applies on every device may open on top of the Central. Everything else follows the rule. [Decision 26/12]
- **Whole row tappable:** if a device row opens details, the whole row is the target, at least 48px tall on mobile.
- **Nothing jumps:** the Central reserves space for the status line and the last-sync time before the data arrives, so buttons don't move.
- **Loading:** a sync with known progress shows Obsidian's progress bar; unknown duration shows the spinner. Lists with a known layout (history, devices) may use one skeleton shaped like the final rows, only for a few seconds, with shimmer only when reduced motion is off and `aria-busy` on the container. "No history yet" shows only after the data has loaded. [Chrome skeleton guide; IBM Carbon]
- **Follow familiar apps:** sync status and actions follow what people know from Obsidian Sync and common sync tools (status, last sync time, "Sync now"). [Apple: "Build on what people know"]

## Accessibility

- All colors from Obsidian variables, so community themes and high-contrast themes keep working. [Obsidian]
- Check contrast of every plugin-specific pair (for example warning text on `--background-secondary`) in the default light and dark themes: 4.5:1 for normal text, 3:1 for large or bold. [Common]
- Visible keyboard focus on every control (Obsidian's default focus style; do not remove `outline`). [Common]
- 48px touch targets on mobile. [Common]
- Status never by color alone; every gesture has a button; reduced motion respected. [Common]

## Do's and Don'ts

- Do use Obsidian CSS variables and native components for everything visible.
- Do keep M3 structure (hierarchy, list anatomy, 4px grid, one primary action).
- Do test with the default theme in light and dark, plus one popular community theme.
- Do test on Android (S25), Linux Mint 22.3 and Windows.
- Don't set colors, fonts or shadows by hand, and don't use `el.style` for styling.
- Don't import Material Web components, Roboto, or the M3 color scheme.
- Don't add pill-shaped buttons, ripples or FABs.
- Don't use glass, blur or gradients.
- Don't animate for decoration.
- Don't truncate names or paths without a way to read them in full.
- Don't stack modals, except a serious confirmation on top of the Central (see "One modal at a time").

## Sources

- Obsidian plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- Obsidian styling and CSS variables: https://docs.obsidian.md/Reference/CSS+variables/About+styling, https://docs.obsidian.md/Reference/CSS+variables/CSS+variables (Colors, Spacing, Radiuses, Typography)
- Material 3: https://m3.material.io/
- Apple Human Interface Guidelines: https://developer.apple.com/design/human-interface-guidelines

## Decision

**Decided 26/12/2026: Obsidian look, Material structure.** The device list keeps the Material 3 structure, painted 100% with Obsidian's colors, corners and buttons, so the plugin looks native and works with any theme. No visibly Material look (pill chips, Material colors).
