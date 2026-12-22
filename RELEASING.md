# Releasing

How a new version gets from `main` to people's OpenCode.

## Where users get it

| Channel | What users have in their config | How they update |
|---|---|---|
| GitHub | `github:aldobox/opencode-goals#v0.2.0` | `npx -y github:aldobox/opencode-goals update`: pins the newest `v*` tag |
| npm | `opencode-goal-chain` | `opencode plugin update opencode-goal-chain` (OpenCode's own) |
| Clone | `/path/to/opencode-goals` | `npm run plugin:update`: `git pull --ff-only` + `npm install` |

A tag is the release. The GitHub install and the npm package come from the same tag, so they always hold the same code. Until the first tag exists, `update` pins a GitHub install to main's newest commit.

## Versions

[Semantic versioning](https://semver.org), `MAJOR.MINOR.PATCH`:

- **PATCH** (0.2.1): bug fixes only.
- **MINOR** (0.3.0): new features, and while we're on 0.x, also changes in behaviour.
- **MAJOR** (1.0.0): the first stable version, then any change that breaks existing queues, commands or keys.

Never rewrite `main`'s history (no force-push, no rebase of merged commits). Clones update by fast-forwarding, so a rewrite strands every clone, as happened once when the repository was renamed. GitHub installs aren't affected: they only follow tags.

Never change the plugin ids (`opencode.multi-goal`, `opencode.multi-goal.tui`) or the storage keys. Queues are stored under them, and changing them would lose every user's queues.

## Steps

1. Merge everything for the release into `main`. CI must be green.
2. On a branch, move the `## Unreleased` entries in `CHANGELOG.md` under `## X.Y.Z (date)`, and set `"version": "X.Y.Z"` in `package.json`. Run `npm install` to update the lockfile, then `npm run check`. Merge the PR.
3. Tag the merge commit on `main` and push the tag:

   ```sh
   git checkout main && git pull --ff-only
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```

4. The **Release** workflow (`.github/workflows/release.yml`) does the rest:
   1. It checks that the tag matches `package.json`.
   2. It runs `npm audit` and `npm run check`.
   3. It publishes `opencode-goal-chain` to npm with provenance.
5. Create a GitHub release for the tag, with that version's CHANGELOG section as its notes:

   ```sh
   gh release create vX.Y.Z --notes-file <(sed -n '/^## X.Y.Z/,/^## /p' CHANGELOG.md | sed '1d;$d')
   ```

GitHub users get the release the next time they run `update`. npm users get it from `opencode plugin update`, or when OpenCode checks for plugin updates.

## One-time setup before the first npm release

- An npm account that owns `opencode-goal-chain`, the first time it is published.
- An `NPM_TOKEN` secret in the repository settings: an npm automation token with publish rights to that package.
