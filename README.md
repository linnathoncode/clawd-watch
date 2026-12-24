# clawd-watch

<p align="center">
  <img src="docs/previews/banner.svg" width="480" alt="Clawd asleep while Claude waits on npm test">
</p>

A Claude Code plugin made for the Claude desktop app; the terminal is only partly supported. When Claude is idle but background work is still running (a background
command, a background agent or a Monitor listener), Clawd appears above the prompt and shows what
Claude is waiting on, for example `Waiting on command: npm test… (+1 more)`. It disappears when the
work finishes and Claude picks the conversation back up. clawd-watch also outlines each turn's
[final answer](#final-answer-mark) in the transcript.

What Clawd does depends on the work and on how long the wait has run. Where a row has more than one
animation, Clawd picks one at random when the wait starts and keeps it until that part of the wait ends:

| When | Clawd | |
| --- | --- | --- |
| Claude goes quiet | waves three times | <img src="docs/previews/wave.svg" width="96" alt="Clawd waving"> |
| a command or Monitor is running | listens to music on headphones, blows bubble gum, or yawns | <img src="docs/previews/listening.svg" width="96" alt="Clawd listening on headphones"> <img src="docs/previews/bubblegum.svg" width="96" alt="Clawd blowing bubble gum"> <img src="docs/previews/yawn.svg" width="96" alt="Clawd yawning"> |
| the newest task is a command that tests, builds, installs or deploys | thinks | <img src="docs/previews/thinking.svg" width="96" alt="Clawd thinking"> |
| the newest task is a search (`rg`, `grep`, `find`, "search…") | peers through a magnifier | <img src="docs/previews/searching.svg" width="96" alt="Clawd searching with a magnifier"> |
| a background agent is writing or fixing code | types on a laptop, or writes on a chalkboard | <img src="docs/previews/writing.svg" width="96" alt="Clawd typing on a laptop"> <img src="docs/previews/chalkboard.svg" width="96" alt="Clawd writing on a chalkboard"> |
| a background agent is doing anything else | thinks | <img src="docs/previews/thinking.svg" width="96" alt="Clawd thinking"> |
| only servers or watchers are running (`npm run dev`, `vite`, `docker compose up`, `tail -f`, or any command past 10 minutes) | idles or checks a pocket watch, and the text says `Running in background` instead of `Waiting on` | <img src="docs/previews/idle.svg" width="96" alt="Clawd idling"> <img src="docs/previews/pocketwatch.svg" width="96" alt="Clawd checking a pocket watch through a monocle"> |
| every 30 seconds, while writing | takes a break and stretches at the laptop | <img src="docs/previews/stretch.svg" width="96" alt="Clawd stretching at the laptop"> |
| after 90 seconds | gets bored and doom-scrolls on a phone | <img src="docs/previews/scrolling.svg" width="96" alt="Clawd scrolling on a phone"> |
| after 3 minutes | falls asleep, in a nightcap, or nodding off | <img src="docs/previews/sleeping.svg" width="96" alt="Clawd asleep"> <img src="docs/previews/nightcap.svg" width="96" alt="Clawd asleep in a nightcap"> <img src="docs/previews/nodding.svg" width="96" alt="Clawd nodding off"> |

When several background agents are most of what Claude waits on (at least two started, and more than
half of the waiting tasks), the card becomes one dark strip across the whole row, with no text: Clawd
and a square per agent. A working agent's square breathes; a finished one turns green and stays
still. An agent that failed or was stopped leaves. The strip shows while the newest task is an agent,
and `‹` steps back to the older tasks and their text. The squares get smaller and take more rows as
agents are added or the window narrows; when they no longer fit, one bar shows the share that is done.

In the desktop app, hovering the band shows a few more controls:

- **︾ / ︽** at the right end of the band shrinks the card to a slim line, or opens it again.
  The slim line swaps Clawd for three clay dots circling: quick while work runs, slower and dimmer
  when only servers are left or after 3 minutes, when Clawd would be asleep. The choice is kept for
  new sessions.
- **‹ ›** step through the tasks when there is more than one. A `1/3` counter beside the text says
  which one is shown, and Clawd follows the task shown. When a task starts or ends,
  the band goes back to the newest one.

## Final answer mark

Claude often writes short progress notes between tool calls, so the real answer can be hard to
find. When a turn ends, clawd-watch draws its final answer inside a rounded clay-coloured border, on every surface (terminal, desktop, VS Code, mobile). The mark appears once the
turn has ended, since only then is the answer known, and earlier turns keep theirs as you scroll back. A session you reopen gets its marks back from its transcript.

## Install

In the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace**
with `linnathoncode/clawd-watch`, then **Add plugin**. (`/plugin` does not work in the app's
prompt box: it opens a terminal dialog the app cannot show.)

From a shell:

```bash
claude plugin install clawd-watch --marketplace linnathoncode/clawd-watch
```

If your Claude Code does not know `--marketplace`, add the marketplace first:

```bash
claude plugin marketplace add linnathoncode/clawd-watch
```

```bash
claude plugin install clawd-watch@clawd-watch
```

Start a new session afterwards; Clawd needs a recent Claude Code.

To update:

```bash
claude plugin update clawd-watch@clawd-watch
```

A session keeps the version it started with, so an update shows up in new sessions only.

## If Clawd stays up after the work is done

Clawd drops a task when its end notice arrives, when Claude stops it, or after two hours.
If one still gets stuck, run `/clawd-reset` to clear everything Clawd is waiting on.

## Development

To see what Clawd tracks, create an empty `.clawd-trace` file in the session's working
directory. From the next time Claude goes quiet, each change in what Clawd waits on and
which frame it shows is written to `.clawd-trace.log` beside it.

```bash
claude --plugin-dir .
```

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

The hooks module is `hooks/register.tsx`. It keeps the atoms, engine hooks and UI; the rules live beside it in `hooks/choreography.ts` (which animation plays, and when), `hooks/drawing.ts` (frame to SVG, and exits), `hooks/tasks.ts` (task labels and end notices), `hooks/crew.ts` (the agents of a wait, and when the strip shows), `hooks/strip.ts` (drawing the strip) and `hooks/answers.ts` (final answers). The animations are drawn in `sheet/clawd-animations.html`
(open it in a browser to see them all, alternatives included); `hooks/sprites.ts` is built from it, with
the animations `PLAN` in `hooks/choreography.ts` picks from:

```bash
node scripts/build-sprites.mjs
```

The slim band's two marks are drawn in `sheet/minis.js`; `hooks/minis.ts` is built from it:

```bash
node scripts/build-minis.mjs
```

`sheet/states.html` is a planner for which animations each state picks from: a table of the
states, a library of every drawing, and a simulated wait that plays the plan in both the full card
and the slim line. It is built from `sheet/states.src.html` and the animation sheet:

```bash
node scripts/build-states.mjs
```

`sheet/subagents.html` shows the strip at every size, drawn by `hooks/strip.ts` itself, with the ideas
it was picked from. It is built from `sheet/subagents.src.html`:

```bash
node scripts/build-subagents.mjs
```

`build-sprites.mjs` also writes this README's previews (`docs/previews`) and `sheet/frames.js` for
`sheet/transitions.html`. That page plays every
switch the plugin makes between animations, using the built frames and the plugin's one-second
tick. It has slow motion, pause and step, and a picker for any pair of animations. Open it
straight from disk in a browser, and rebuild and reload it after each change.

## License

MIT
