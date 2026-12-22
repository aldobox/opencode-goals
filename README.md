# opencode-goals

A numbered goal queue for OpenCode's built-in `/goal`.

OpenCode 2.2.1 and later keep one goal per session, and a new `/goal` replaces the one that's running. This plugin lets you line goals up instead. OpenCode's own goal still does the work (continuing, reviewing, pausing). The plugin only holds the waiting list and starts the next goal when the current one is met or deleted.

[![CI](https://github.com/aldobox/opencode-goals/actions/workflows/ci.yml/badge.svg)](https://github.com/aldobox/opencode-goals/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## How it behaves

| You do | What happens |
|---|---|
| `/goals <objective>` (or `/goals add`) while a goal is running | It joins the queue as #2, #3 and so on. The running goal is untouched |
| `/goals <objective>` with nothing running | It starts straight away |
| The running goal is met | The next queued goal starts |
| You delete the running goal (`/goal clear`, `/goals remove 1`, or `ctrl+d` in the queue window) | The next queued goal starts |
| `/goal pause` | Everything holds: the running goal pauses and the queue doesn't move |
| `/goal resume` | Carries on where it stopped |
| The reviewer marks the goal blocked | OpenCode pauses it, and the queue holds until you resume or delete it |

## Requirements

- OpenCode 2.2.1 or later (the version with the built-in `/goal`). Tested end to end on OpenCode 2.4.6.
- The terminal app (TUI). The Desktop app isn't supported yet.

## Install

Pick one way. They all do the same once OpenCode restarts.

| Way | Install | Update | Needs |
|---|---|---|---|
| **From GitHub** (recommended) | `opencode plugin add github:aldobox/opencode-goals` | `npx -y github:aldobox/opencode-goals update` | OpenCode, git, Node |
| **From a clone** (to work on the plugin) | `npm run plugin:install` in the clone | `npm run plugin:update` in the clone | OpenCode, git, Node |
| **From npm** (once published) | `opencode plugin add opencode-goal-chain` | `opencode plugin update opencode-goal-chain` | OpenCode |

After installing or updating, restart OpenCode and run `/goals help` in a session, or press `ctrl+g`.

The npm package is called **opencode-goal-chain**, because `opencode-goals` on npm is a different plugin by someone else. Don't install `opencode-goals` from npm expecting this one.

### From GitHub

```sh
opencode plugin add github:aldobox/opencode-goals
```

OpenCode fetches the plugin and adds it to your global config. It stays on the version it fetched: OpenCode's own `opencode plugin update` only covers npm plugins. To move to the newest version:

```sh
npx -y github:aldobox/opencode-goals update
```

This pins the entry in your config to the newest release, for example `github:aldobox/opencode-goals#v0.2.0`, or to main's newest commit while there are no releases yet. It backs the config up first. OpenCode fetches the new version as it starts.

To stay on one release, add it with its tag instead: `opencode plugin add github:aldobox/opencode-goals#v0.2.0`.

### From a clone

```sh
git clone https://github.com/aldobox/opencode-goals.git ~/.local/share/opencode-goals
cd ~/.local/share/opencode-goals
npm install
npm run plugin:install
```

This adds the folder to your OpenCode config. Keep the folder where it is: OpenCode loads the plugin from it.

To update, run this in the folder:

```sh
npm run plugin:update
```

It only fast-forwards to what's on GitHub, then runs `npm install`. If the folder has commits or uncommitted changes that GitHub doesn't have, it changes nothing and says so. Those are your own work, or left over from before the repository's history was rewritten. A clone is meant for working on the plugin. If you only use it, switch to the GitHub install, which never needs git to update:

```sh
npx -y github:aldobox/opencode-goals update --to-github
```

That points your config at the GitHub install and leaves the folder as it is. Delete the folder once OpenCode works.

### Updating from 0.1.0

0.1.0 was installed as a clone of `opencode-multi-goal`, usually in `~/.local/share/opencode-multi-goal`. That repository's history differs from opencode-goals, so `update` can't fast-forward it. Switch once, and every later update is a config change:

```sh
npx -y github:aldobox/opencode-goals update --to-github
```

Then restart OpenCode, and delete `~/.local/share/opencode-multi-goal` once it works. Your queues are kept.

### From npm (once published)

```sh
opencode plugin add opencode-goal-chain
```

Update with `opencode plugin update opencode-goal-chain`, or check for one with `opencode plugin check`. `npx opencode-goal-chain update` does the same.

### Not sure how you installed it?

`update` works it out from your config. Run it the same way for any install:

```sh
npx -y github:aldobox/opencode-goals update --dry-run
```

`--dry-run` shows what it would do and changes nothing. It finds the plugin by its GitHub spec, by the npm name `opencode-goal-chain`, or by a folder path ending in `opencode-goals`. Entries from 0.1.0, which was called `opencode-multi-goal`, count too.

### Installer options

Add these after `npm run plugin:install --`, `npm run plugin:update --` or `npx -y github:aldobox/opencode-goals install|update`:

| Option | What it does |
|---|---|
| `--project` | Use the project in the current folder only (`opencode.json` there), not every project |
| `--remote` | Also add it to `~/.config/opencode/cli.json`, needed only if your TUI connects to a remote OpenCode server |
| `--config <file>` | Edit a specific config file |
| `--github` | (install) Add the GitHub spec pinned to the newest version, instead of this folder's path. Through `npx` this is the default |
| `--to-github` | (update) Switch any install (clone, npm) to the GitHub install, pinned to the newest version |
| `--npm` | (install) Add the npm name instead of this folder's path |
| `--dry-run` | Show what would change without writing anything |

By default it edits the global config, `~/.config/opencode/opencode.jsonc` or `opencode.json`, whichever exists, and creates `opencode.json` if neither does.

The backup sits next to the config as `opencode.json.bak-<date>`. If your config has comments, they aren't kept in the rewritten file but are still in the backup.

### Manual install

Add one of these to the `plugins` array in `~/.config/opencode/opencode.json`, then restart OpenCode:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:aldobox/opencode-goals#v0.2.0"]
  // or the folder of a clone: "/absolute/path/to/opencode-goals"
  // or, once published: "opencode-goal-chain"
}
```

A folder path must be the folder, not a file inside it.

## Uninstall

| Installed | Uninstall |
|---|---|
| From GitHub | `opencode plugin remove github:aldobox/opencode-goals` (with the `#ref` your config shows), or `npx -y github:aldobox/opencode-goals uninstall` |
| From a clone | `npm run plugin:uninstall` in the folder |
| From npm | `opencode plugin remove opencode-goal-chain` |

Use the same `--project` or `--config` option you installed with. The installer's `uninstall` removes the plugin from your config (and from `cli.json` if it's there), backing the config up first. Then:

1. Restart OpenCode.
2. If you installed from a clone, you can delete the folder (`~/.local/share/opencode-goals` above).

Optional: before uninstalling, run `/goals stop` in sessions that have queued goals. Otherwise the running goal carries on under the plain built-in `/goal`, and the waiting goals are simply ignored.

## Usage

### Commands

```
/goals                         open the goal chain window
/goals <objective>             add a goal: it starts now if nothing is running, otherwise it queues
/goals add <objective>         same as above
/goals A /goals B /goals C     add several goals in one prompt, in that order
/goals remove <n>              remove goal number n (#1 is the running goal; the next one starts)
/goals move <from> <to>        reorder the queued goals
/goals clear                   empty the queue (the running goal keeps going)
/goals stop                    empty the queue and clear the running goal
/goals help                    show this list
```

Numbers are the ones the chain window shows: the running goal is #1 and queued goals follow from #2 (with nothing running, the queue starts at #1). Finished goals stay at the top of the chain without a number. The running goal can't be moved.

Replies to `/goals` show as a "Goal queue" notice. Nothing you type after `/goals` is sent to the model.

The built-in `/goal pause`, `/goal resume` and `/goal clear` work as usual. Plain `/goal <objective>` still replaces the running goal, as it does without this plugin, so use `/goals` to queue.

### Several goals in one prompt

```
/goals make the test suite pass /goals update the README for the new API /goals bump the version and write the changelog
```

Each `/goals` starts a new goal. The first one starts (or queues behind the running goal), and the rest queue behind it in the order you wrote them. `/goals` only splits where it stands on its own, so a path like `src/goals/index.ts` stays inside its goal.

### Goal chain window

Open it with `/goals`, `ctrl+g`, **Goal queue** in the command palette (`ctrl+p`), by clicking `⛓ goals n/m` under the prompt, or by clicking a goal in the sidebar.

```
Goal queue                                               esc

  ✓ Make the test suite pass                            done
  │
› ◎ 1. Update the README for the new API             running
  │
  ○ 2. Refactor the session store so tokens are…      queued

↑↓ select · enter open · a add · ctrl+d delete · p pause all · s stop all
```

- `✓` finished, `◎` running (#1), `○` queued (#2 onwards). The window updates live.
- Each goal takes one line: its **title**, cut to fit. The title is the first line of the objective, without counters such as `(1 of 5)` or `[2/5]`, unless you renamed the goal.
- `↑`/`↓` (or `k`/`j`) select a goal. `enter` or a click opens it. `ctrl+d` deletes the selected goal, as in OpenCode's own lists; deleting the running goal starts the next one.
- The selection stays on its goal while the chain moves on, so when a goal finishes a key never lands on the goal that slid into its place. An open page stays on its goal too, which turns read only once it's done.
- `a` adds a goal. `p` pauses or resumes everything. `s` stops everything: it empties the queue and clears the running goal. Once the chain is met, `s` reads `s clear` and clears it. `esc` closes.

#### A goal's page

```
← 2. Refactor the session store so tokens are…     queued

Refactor the session store so tokens are kept in one place, move
expiry checks into middleware, and add tests for refresh, logout
and expired tokens. Keep the public API the same.

  e       edit title
  o       edit objective
  ctrl+d  delete goal

← back · esc close
```

- It shows the whole objective, and the reviewer's reason for the running goal.
- `e` renames the goal. Leave the title empty to go back to the automatic one.
- `o` edits the objective, on one line. For a queued goal it only changes the saved text. OpenCode can only replace a running goal, so a new objective restarts it from round 0; the plugin asks first.
- `ctrl+d` deletes the goal. Finished goals are read only.
- `←`, `ctrl+backspace` or a click on `←` goes back to the list.

#### Sidebar and badge

The sidebar shows the whole chain, one title per line, with the same marks and colours as the window.

Under the prompt, beside OpenCode's own goal, the badge shows the chain's progress and follows the built-in goal:

| Built-in goal | Badge |
|---|---|
| running | `⛓ goals 4/5` |
| paused or blocked | `⛓ goals paused 4/5` |
| met | `⛓ goals met 5/5` |

The chain, its sidebar list and the badge stay until you clear them (`s` in the window, or `/goals stop`), even after its last goal is met. A goal you add after that continues the same chain. A single `/goal` that isn't part of a chain shows no badge.

OpenCode's own `ctrl+g` jumps to the first message of the session. The plugin takes `ctrl+g` over for the window; **First message** is still on `home`.

## How it works

- `/goals`, the window, the sidebar and the footer are the TUI half (`src/tui.tsx`). It talks to the server half (`src/index.ts`) through the plugin's RPC (`src/rpc.ts`): `list`, `command`, `add`, `remove`, `edit` and `control`. A queue item can carry a `title` the user set; the running goal's title is kept under a `current:` key while its objective is unchanged. Calls go to the session's own project folder, as OpenCode's built-in goal window does.
- Each session's queue, and the goals it finished, are saved in the plugin's storage, so they survive restarts.
- The server half follows the built-in goal's `changed` event. When the goal is met or cleared, it sends `/goal <next objective>` through `ctx.session.command`. As a backup, it checks sessions that have a waiting queue every 5 seconds.
- OpenCode runs one copy of the server half per project folder, and they share storage. Only the copy in the session's own folder moves its queue.
- Before starting a goal it always reads the built-in goal again, and takes the goal off the queue before sending `/goal`, so a late event or a second check can't start the same goal twice. If the built-in goal can't be read, it starts at most one goal per session every 30 seconds, so a misread state can't start goals in a loop.
- A paused or blocked goal never moves the queue. That's why pausing holds everything.
- Limits: 50 queued goals per session and 4,000 characters per objective, the same as the built-in `/goal`. The chain keeps the last 20 finished goals.

## Troubleshooting

- **The next goal doesn't start after one is met.** Run `/goals` to check the queue, then `/goal clear`; deleting the running goal always moves the queue on. If that works but completion doesn't, please open an issue with your OpenCode version. OpenCode doesn't publish its goal interface for outside plugins (see `src/rpc.ts`), so a new OpenCode release can change it.
- **`ctrl+g` does nothing.** Another plugin or your own keymap may already use it with a higher priority. Open **Goal queue** from the command palette instead.
- **The window shows an old list, or the plugin acts like an older version.** OpenCode loads the TUI half when the TUI starts: after updating the plugin (`git pull` in its folder), quit and reopen OpenCode.
- **`/goals` isn't recognised.** The plugin didn't load. Run `npm run plugin:install -- --dry-run` to see which config file the installer uses, check the path's capitalisation, and restart OpenCode. OpenCode's log shows a warning if it skipped the plugin.

## Development

```sh
npm install
npm run check     # type-check and all tests
npm run preview   # print the window, footer and sidebar with sample goals
```

The code is split so the look can change without touching what the plugin does:

| File | What it holds | Change it for |
| --- | --- | --- |
| `src/style.ts` | Symbols, words, colours (theme tones), spacing, refresh rate | Any aesthetic change |
| `src/view.ts` | What is shown: chain rows, numbering, cursor, which keys are offered, footer and sidebar text | A change in what is shown |
| `src/tui.tsx` | Draws `view.ts` with OpenTUI and wires keys, slots and `/goals` | Layout (boxes, columns) |
| `src/queue.ts` | The queue itself: add, remove, move, parse, next goal | Queue behaviour |
| `src/index.ts`, `src/rpc.ts` | Server half and the RPC contract between the halves | Starting goals, storage |

To restyle: edit `src/style.ts`, run `npm run preview` to see it, then `npm run check`. `test/view.test.ts` prints the whole window as text (`outline` in `src/view.ts`), so a change of look shows up there as an expected-text diff: update the expected text when the change is on purpose. Any other failing test means behaviour changed. Keep `src/view.ts` and `src/style.ts` free of OpenTUI and Solid imports so they stay testable with plain Node. After a change, restart OpenCode to load the TUI half again.

Tests cover the queue logic in `src/queue.ts`, what the TUI shows in `src/view.ts` and the installer in `scripts/cli.mjs`. How a version is released (tags, GitHub install, npm) is in [RELEASING.md](RELEASING.md).

## Credits

This plugin builds on the work and ideas of:

- **OpenCode** by Anomaly. Its built-in `/goal` does the actual goal work: <https://github.com/anomalyco/opencode>
- **@prevalentware/opencode-goal-plugin** by prevalentWare, for its approach to saving state and showing goal status in the sidebar: <https://github.com/prevalentWare/opencode-goal-plugin>
- **opencode-goal-plugin** by William Ricchiuti, whose `/goal add`, `list`, `focus` and `sequence` commands showed how a numbered goal list can work: <https://github.com/william-ricchiuti/OpenCode-goal-plugin>

All three are MIT-licensed and no code was copied from them.

## License

MIT. See [LICENSE](LICENSE).
