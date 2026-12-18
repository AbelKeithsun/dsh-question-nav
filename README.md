# dsh-question-nav

<p align="center">
  <a href="https://github.com/AbelKeithsun/dsh-question-nav/blob/main/README.md">English</a> |
  <a href="https://github.com/AbelKeithsun/dsh-question-nav/blob/main/README.zh.md">简体中文</a>
</p>

In-session question navigator for the [DeepSeek Harness (DSH) Web GUI][dsh]: a
vertical column of small round dots overlaid on the **left edge** of the
conversation column — one dot per user question. Hover a dot to magnify it
(together with its two neighbors on each side) and reveal a vertical cascade
of crisp question cards with each question's **full text** and **sent time**
(clicking any card jumps to it); click a dot to scroll the chat to that
question.

It is an external plugin bundle with zero runtime dependencies — the browser
half (`lib/client.js`) externalizes everything to the DSH shell, so it adds
only a small bundle to the GUI at load time.

Package: **`@luziyang2026/dsh-question-nav`** ([npm][npm] · [GitHub][github]).

## Preview

![Full DSH Web GUI screenshot with the question-nav dot rail embedded on the left edge of the conversation column](https://raw.githubusercontent.com/AbelKeithsun/dsh-question-nav/main/assets/screenshots/01-main.png)

Plugin settings (rail alignment + dots per page):

![The plugin's settings page: rail alignment and dots-per-page segmented controls](https://raw.githubusercontent.com/AbelKeithsun/dsh-question-nav/main/assets/screenshots/02-settings.png)

## What it does

- **Left-edge dot minimap** (embedded, not reserving any width). The rail's
  anchor edge is configurable — **Settings → Question Nav → Rail
  alignment** switches it between the left and right edge of the conversation
  column.
- **Height-capped and scrollable**: the dot column is vertically centered and
  uses at most **60%** of the conversation height; longer sessions scroll
  inside that band (wheel over the dots or the gaps between them).
- **One dot = one turn that asked a question** (strictly aligned with the
  Trajectory view's turn numbering), with a small count above the dot column.
- **Full history, persisted, no render-window expansion**: the plugin's host
  half registers a `questionIndex` session projection — the projection
  registry folds the whole event log (read-only, the chat's paged window is
  never touched), the official projection cache persists it across restarts,
  and push frames deliver new questions live.
- **Hover (focus)**: the dot and its **two neighbors on each side** magnify
  progressively (selected largest), the rail scrolls the selection into view
  only when clipped by the band's edges, and a
  **vertical cascade of five crisp question cards** (portal-rendered, no
  native-title delay) appears beside the rail — one card per window dot,
  stacked top-to-bottom without overlap and centered on the selected dot. Each
  card shows the turn's **full question text** (all of them, when one turn
  batched several) and the question's **sent time** (`HH:MM` on the same day,
  `MM-DD HH:MM` across days, `YYYY-MM-DD HH:MM` across years). The hierarchy
  is two-tier: the **center card is the focus** — full-contrast text, a brand
  accent bar and a raised shadow — while the four neighbors are clean
  **context cards** (same surface, narrower, fewer lines) that light up on
  hover to show they are clickable too. **Clicking any card jumps to that
  question** exactly like clicking its dot.
- **Click**: jumps to that question. Each dot carries its turn's
  `turn/start` seq, so the jump loads through that anchor in **one request**
  (`loadThrough`) instead of paging blindly; a newer click aborts the older
  jump. If the one-shot load fails, the loop falls back to incremental
  `loadOlder()` paging — never the whole history up front.
- **Virtualized fixed-pitch band**: only the dots inside the 60% viewport
  (plus a small overscan and the hovered magnification window) are mounted, so
  a 500-question session keeps a few dozen buttons in the DOM. The dots sit on
  a fixed 14 px pitch with an exact spacer height, so scroll geometry and the
  ▲/▼ paging stay identical.
- **Reader marker that follows**: the active dot is resolved with one
  `elementsFromPoint` hit test per frame instead of scanning every rendered
  row. When the marker would leave the band, the band — never the transcript —
  scrolls it back into view, and only while the pointer is outside the rail.
- **Viewport-clamped cascade**: the five-card cascade is measured after each
  hover and clamped into the viewport, so a dot near the top or bottom edge
  never pushes its cards off-screen.
- **Loaded-window awareness**: dots whose question is outside the loaded chat
  window are dimmed (clicking them pages history first); dots in the window
  keep full contrast.
- **Keyboard and ARIA**: dots expose `aria-current`/`aria-busy`, and the
  cascade cards are focusable — `Enter`/`Space` jumps exactly like a click.
- **Payload discipline**: the `questionIndex` projection is excluded from
  Session-list summaries (`wire.summary: false`) and each question's text is
  bounded to 4,000 characters, so a pasted document cannot inflate every list
  row, checkpoint, or push frame.
- **Narrow-column policy**: below a 700 px conversation column the rail hides
  instead of covering the transcript and its scrollbar.
- **Transcript-bound**: the dots describe the Chat view, so selecting another
  conversation tab — **Trajectory, Memory, todos, skills, …** — hides the rail
  together with the chat transcript, and it returns the moment Chat is
  selected again. An embedded side-panel Conversation never counts as the
  anchored transcript.
- **Built-in navigator switch**: a third setting hides DSH's own right-edge
  turn navigator — the plugin injects one global, locale-aware `display:none`
  rule and removes it again when you choose Show — so the two rails never
  overlap.
- **Paged overflow**: when many dots don't fit the 60% band, the native
  scrollbar is hidden and two small triangle buttons in the dot style appear —
  **▲ above the dot queue and ▼ below it** — each click revealing the next
  page of hidden dots, which pop in with a short staggered animation as click
  feedback. The page size is configurable — **Settings → Question Nav → Dots
  per page** (3 / 5 / 8 / 10, default 5). The triangles themselves
  are the overflow cue — each appears only while its direction has more dots
  to reveal (wheel and trackpad still scroll too); **hovering never scrolls
  the band**, so the dots stay put while you browse.
- Empty/left areas of the rail pass pointer events through to the conversation
  (it never blocks the chat).

## Requirements

- DeepSeek Harness Web GUI on either the **DSH 0.2.x** line (minimum
  `0.2.2-rc.5`) or the **DSH 0.3.x** line (minimum `0.3.0-rc.3`). The current
  release is built and type-checked against
  the `0.3.0-rc.3` SDK packages.
- Node.js `^22.19.0` or `>= 24.0.0`.

## Latest release

**0.9.5** is the current stable release. It supports DSH `0.3.0-rc.3` and later
`0.3.x` releases while retaining compatibility with the DSH 0.2.x line. It
keeps the rail bound to the selected Chat transcript: switching to Trajectory,
Memory, todos, skills, or another conversation view hides the rail and restores
it when Chat is selected again. Its custom settings page uses DSH's current
`settings.section` API. The client build and type checks use React 19, as
required by current DSH releases.

## Which version to install

The package publishes **two lines** under the same name, so pick the one that
matches the DSH build your GUI runs on:

| npm dist-tag | Version | Targets the DSH | Status |
|---|---|---|---|
| `latest` | `0.9.x` | DSH `0.2.x` (`0.2.2-rc.5`+) and DSH `0.3.x` (`0.3.0-rc.3`+) | **Stable** — current builds |
| `alpha` | `0.8.0-alpha.x` | `0.1.2-alpha.2` SDK line | Legacy Alpha line |
| — (pin) | `0.7.8` | `0.1.1-rc.1` SDK line | Legacy stable line |

- **Most users install `latest`** — it supports current DSH 0.2.x and 0.3.x
  builds, and reads the live chat through the `uiConversation` service, jumping
  with `session.loadThrough(turnSeq)`.
- **Still on DSH `0.1.1-rc.x`?** Pin `0.7.8`; the 0.9.x build targets APIs
  that line does not have.
- **On the `0.1.2-alpha.2` Alpha GUI?** Pin `0.8.0-alpha.1` (the `alpha` tag).
- **Not sure which DSH build you have?** Check the version in your GUI or with
  `dsh --version`.

## Install

Install the prebuilt package from npm and add it to a profile. **Use the
dist-tag that matches your DSH build** (see above):

**Current line (DSH 0.2.x, most users):**

```sh
dsh plugin --profile web add @luziyang2026/dsh-question-nav        # latest → 0.9.x
```

Legacy builds, pin explicitly:

```sh
dsh plugin --profile web add @luziyang2026/dsh-question-nav@0.7.8         # DSH 0.1.1-rc.x
dsh plugin --profile web add @luziyang2026/dsh-question-nav@0.8.0-alpha.1 # DSH 0.1.2-alpha.2
```

Then restart the DSH Web GUI to load the new bundle.

### Build from source / develop locally

This repository is a standalone plugin project — build it, then add the
checkout to a profile as an installable [bundle][bundle]:

```sh
pnpm install       # install devDependencies (DSH SDK peers, tsdown, vitest)
pnpm build         # tsc declarations + tsdown client bundle -> lib/
```

```sh
dsh plugin --profile web add ./dsh-question-nav
```

## Development

```sh
pnpm typecheck     # tsc --noEmit
pnpm test          # vitest run
pnpm build         # build host lib/index.js + client lib/client.js
```

## How it is built

The client half uses the shared DSH client-bundle preset
([`tsdown.client.ts`](tsdown.client.ts), vendored into this repo), which emits
a `window.__ModuleLoader__.load({ id, factory })` closure-factory
artifact with CSS Modules inlined and externals resolved through the loader
module table.

## License

MIT.

[dsh]: https://github.com/deepseek-harness/deepseek-harness
[npm]: https://www.npmjs.com/package/@luziyang2026/dsh-question-nav
[github]: https://github.com/AbelKeithsun/dsh-question-nav
[bundle]: https://github.com/deepseek-harness/deepseek-harness
