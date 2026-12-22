# Security

Please report security problems privately through GitHub's "Report a vulnerability" button on the Security tab of this repository, not in a public issue.

## What this plugin can do

- Store each session's goal queue in OpenCode's plugin storage.
- Run the built-in `/goal` command in a session (start, pause, resume, clear).
- Show messages in the session and draw the queue window and sidebar in the TUI.

The plugin makes no network requests, runs no shell commands, and reads or writes no files of its own.

The installer (`scripts/cli.mjs`) only edits the OpenCode config file you point it at (backing it up first) and runs `opencode --version` to check your OpenCode version.
