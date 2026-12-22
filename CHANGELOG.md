# Changelog

## Unreleased

- `update` on a clone fetches first and only fast-forwards. A clone with its own commits or uncommitted changes, or one cloned from the old `opencode-multi-goal` repository, is left alone, with one command that fixes it for good. `update --to-github` switches any install to the GitHub install, whose updates are a config change and can't get stuck.
- `npx -y github:aldobox/opencode-goals install` now adds the GitHub install (it used to add the npm name, which isn't published yet). `--npm` still adds the npm name.
- Renamed to **opencode-goals** everywhere you see it. The npm package is `opencode-goal-chain`, because `opencode-goals` on npm is someone else's plugin. The plugin's internal ids are unchanged, so queues you already have are kept.
- Install straight from GitHub with OpenCode's own `opencode plugin add github:aldobox/opencode-goals`, without cloning.
- New `update` command (`npx -y github:aldobox/opencode-goals update`, or `npm run plugin:update` in a clone). It works out how the plugin was installed. A GitHub install gets pinned to the newest release (main's newest commit until there are releases), a clone gets `git pull --ff-only` and `npm install`, and an npm install gets `opencode plugin update`. `--dry-run` shows what it would do.
- `install --github` adds the GitHub spec, pinned to the newest version.
- Fixed: the installer took any `opencode-goals` entry for this plugin, so `install` skipped and `uninstall` removed the other plugin of that name. It now only matches this plugin's GitHub spec, its npm names, or a folder whose package is this one.
- The release workflow checks that the tag matches the version in `package.json`. How releases work is in `RELEASING.md`.
- Goal chain window: each goal takes one line, its title cut to fit, instead of its whole objective. The title is the first line of the objective without counters such as `(1 of 5)`, unless you rename it.
- A goal's page: `enter` or a click opens it with the whole objective. `e` renames the goal, `o` edits the objective (a running goal restarts, after asking), `ctrl+d` deletes it. `←` or `ctrl+backspace` goes back. In the list `enter` now opens a goal instead of deleting it; deleting is `ctrl+d`, as in OpenCode's own lists.
- Fixed: the selection and an open page followed a place in the list, not a goal, so when a goal finished they moved to the next one, and a delete could hit the wrong goal. Each goal now keeps one id from queued to running to finished.
- The sidebar shows the whole chain with titles, one line per goal, and clicking a goal opens its page.
- The badge under the prompt follows the built-in goal: `⛓ goals 4/5`, `⛓ goals paused 4/5`, `⛓ goals met 5/5`.
- Fixed: the chain disappeared from the footer when its last goal started, so the goal looked like a plain `/goal`. A chain now stays until you clear it (`s` in the window or `/goals stop`), even after it's met.
- New `edit` RPC to rename a goal or change its objective. Titles are kept with queued, running and finished goals.
- The look is now separate from the logic: symbols, words and colours live in `src/style.ts`, what is shown is worked out in `src/view.ts` (tested in `test/view.test.ts`), and `src/tui.tsx` only draws it. `npm run preview` prints the window with sample goals.

## 0.1.0 (2026-12-22)

Tested end to end in a real session on OpenCode 2.4.6:

- Goal chain window: `/goals`, `ctrl+g`, the palette or `⛓ goals n/m` under the prompt open a window laid out like OpenCode's Goal window, showing finished (✓), running (◎ #1) and queued (○ #2…) goals as a connected chain. It updates live; `a` adds, `enter`/`d` deletes, `p` pauses or resumes all, `s` stops all.
- Several goals in one prompt: `/goals A /goals B /goals C` queues them in order.
- `/goals` is now a TUI command. Replies show as a "Goal queue" notice instead of "Failed to run command", and nothing reaches the model. The server-side `/goals` command was removed so it isn't listed twice; the TUI runs it through a new `command` RPC.
- Fixed: the queue window and sidebar failed (HTTP 500) for a session with no goal, because the RPC reply contained `running: undefined`. Replies are now plain JSON.
- Fixed: the TUI's RPC calls went to the folder the TUI was started in, not the session's. They now go to the session's own location, as OpenCode's built-in goal window does.
- Fixed: every per-folder copy of the server half polled every queue. Only the copy in the session's own folder moves it now, and copies rescan storage so a queue added through another copy is still picked up.
- Finished goals are kept (last 20) for the chain.

Earlier fixes from testing on OpenCode 2.4.4:

- `/goals` replies stopped being added to the session with `ctx.session.synthetic`, which woke the model.
- `/goals` numbers goals like the queue window: the running goal is #1, queued goals follow from #2. `/goals remove 1` deletes the running goal and starts the next; `/goals move` uses the same numbers and refuses to move the running goal. "Queued as #n" matches the list.
- No double start: deleting the running goal from the queue window or with `/goals remove 1` could start two queued goals (the clear's own event and the delete both moved the queue). The plugin now re-reads the built-in goal before every start and takes the goal off the queue before sending `/goal`.
- `/goals add` with nothing running starts the goal straight away, even right after another goal finished (the 30-second guard now applies only when the built-in goal can't be read).
- `ctrl+g` now opens the queue window: OpenCode binds it to "First message" (also on `home`), so the plugin's keymap layer takes priority.
- **Goal queue** now appears in the command palette (its keymap layer is global; the palette doesn't list base-mode commands).
- The built-in goal's RPC shape and status values were checked against OpenCode 2.4.4 and documented in `src/rpc.ts`.

- First version.
- `/goals` command: add, list, remove, move, clear, stop.
- Queue moves on when the native goal is met or deleted; holds while it is paused or blocked.
- TUI "Goal queue" window (`ctrl+g` or command palette) and sidebar list.
- Queue saved per session in plugin storage; removed when the session is deleted.
- Installer: `npm run plugin:install` / `plugin:uninstall` (or `npx opencode-multi-goal install|uninstall`) edits the OpenCode config safely, with backup, dry run, project and remote options.
- README: one-line install from source.
- Limits: 50 queued goals per session, 4,000 characters per objective.
