# Security

Please report security problems privately through GitHub's "Report a vulnerability" button on the Security tab of this repository, not in a public issue.

## What this plugin can do

- Store each session's goal queue in OpenCode's plugin storage.
- Run the built-in `/goal` command in a session (start, pause, resume, clear).
- Show messages in the session and draw the queue window and sidebar in the TUI.

The plugin makes no network requests, runs no shell commands, and reads or writes no files of its own.

The installer (`scripts/cli.mjs`) edits only the OpenCode config file you point it at, backing it up first. It runs these commands:

- `install` runs `opencode --version` to check your OpenCode version.
- `update` works out how the plugin was installed:
  - From GitHub, it runs `git ls-remote` against `https://github.com/aldobox/opencode-goals.git` to find the newest release, then rewrites the config entry.
  - From a clone, it runs `git pull --ff-only` and `npm install` in that folder.
  - From npm, it runs `opencode plugin update opencode-goal-chain`.

The npm package is `opencode-goal-chain`. `opencode-goals` on npm is an unrelated plugin by someone else.
