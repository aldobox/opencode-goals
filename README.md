# opencode-multi-goal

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
| You delete the running goal (`/goal clear`, `/goals remove 1`, or the queue window) | The next queued goal starts |
| `/goal pause` | Everything holds: the running goal pauses and the queue doesn't move |
| `/goal resume` | Carries on where it stopped |
| The reviewer marks the goal blocked | OpenCode pauses it, and the queue holds until you resume or delete it |

## Requirements

- OpenCode 2.2.1 or later (the version with the built-in `/goal`). Tested end to end on OpenCode 2.4.6.
- The terminal app (TUI). The Desktop app isn't supported yet.

## Install

The installer adds the plugin to your OpenCode config for you. It backs the config up first, keeps your other settings and plugins, and does nothing if the plugin is already there.

### One line (available now)

On a system with OpenCode 2.2.1+, git and Node already installed:

```sh
git clone https://github.com/aldobox/opencode-goals.git ~/.local/share/opencode-goals && cd ~/.local/share/opencode-goals && npm install && npm run plugin:install
```

This clones into `~/.local/share/opencode-goals` and adds that folder to your OpenCode config.

### From source, step by step

```sh
git clone https://github.com/aldobox/opencode-goals.git
cd opencode-goals
npm install
npm run plugin:install
```

Then restart OpenCode and run `/goals help` in a session, or press `ctrl+g`.

Keep the folder where it is: OpenCode loads the plugin from it.

### From npm (once published)

```sh
npx opencode-multi-goal install
```

### Installer options

Add these after `npm run plugin:install --` or `npx opencode-multi-goal install`:

| Option | What it does |
|---|---|
| `--project` | Install for the project in the current folder only (`opencode.json` there), not for every project |
| `--remote` | Also add it to `~/.config/opencode/cli.json`, needed only if your TUI connects to a remote OpenCode server |
| `--config <file>` | Edit a specific config file |
| `--dry-run` | Show what would change without writing anything |

By default it edits the global config, `~/.config/opencode/opencode.jsonc` or `opencode.json`, whichever exists, and creates `opencode.json` if neither does.

The backup sits next to the config as `opencode.json.bak-<date>`. If your config has comments, they aren't kept in the rewritten file but are still in the backup.

### Manual install

Add the plugin folder's absolute path, or `opencode-multi-goal` once it's on npm, to the `plugins` array in `~/.config/opencode/opencode.json`, then restart OpenCode:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-goals"]
}
```

The path must be the folder, not a file inside it.

## Uninstall

```sh
cd ~/.local/share/opencode-goals   # or wherever you cloned it
npm run plugin:uninstall
```

or, for an npm install, `npx opencode-multi-goal uninstall`. Use the same `--project` or `--config` option you installed with.

This removes the plugin from your config (and from `cli.json` if it's there), backing the config up first. Then:

1. Restart OpenCode.
2. If you installed from source, you can delete the folder (`~/.local/share/opencode-goals` for the one-line install).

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

Open it with `/goals`, `ctrl+g`, **Goal queue** in the command palette (`ctrl+p`), or by clicking `⛓ goals n/m` under the prompt.

```
Goal queue                                              esc

✓ make the test suite pass                             done
│
◎ 1. update the README for the new API              running
│
○ 2. bump the version and write the changelog        queued

↑↓ select · enter delete · a add · p pause all · s stop all
```

- `✓` finished, `◎` running (#1), `○` queued (#2 onwards). The window updates live.
- `↑`/`↓` (or `k`/`j`) select a goal. `enter` (or `d`) deletes it. Deleting the running goal starts the next one.
- `a` adds a goal. `p` pauses or resumes everything. `s` stops everything. `esc` closes.

The sidebar shows the running and queued goals, and `⛓ goals 2/3` under the prompt shows how far along the chain is (goals done out of all goals).

OpenCode's own `ctrl+g` jumps to the first message of the session. The plugin takes `ctrl+g` over for the window; **First message** is still on `home`.

## How it works

- `/goals`, the window, the sidebar and the footer are the TUI half (`src/tui.tsx`). It talks to the server half (`src/index.ts`) through the plugin's RPC (`src/rpc.ts`): `list`, `command`, `add`, `remove` and `control`. Calls go to the session's own project folder, as OpenCode's built-in goal window does.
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
npm run check   # type-check and all tests
```

Tests cover the queue logic in `src/queue.ts` and the installer in `scripts/cli.mjs`. Releases are published to npm by the release workflow when a `v*` tag is pushed.

## Credits

This plugin builds on the work and ideas of:

- **OpenCode** by Anomaly. Its built-in `/goal` does the actual goal work: <https://github.com/anomalyco/opencode>
- **@prevalentware/opencode-goal-plugin** by prevalentWare, for its approach to saving state and showing goal status in the sidebar: <https://github.com/prevalentWare/opencode-goal-plugin>
- **opencode-goal-plugin** by William Ricchiuti, whose `/goal add`, `list`, `focus` and `sequence` commands showed how a numbered goal list can work: <https://github.com/william-ricchiuti/OpenCode-goal-plugin>

All three are MIT-licensed and no code was copied from them.

## License

MIT. See [LICENSE](LICENSE).
