#!/usr/bin/env node
// Installer for opencode-goals (npm package: opencode-goal-chain).
//
//   node scripts/cli.mjs install      add the plugin to your OpenCode config
//   node scripts/cli.mjs update       move it to the newest version
//   node scripts/cli.mjs uninstall    remove it again
//
// Options:
//   --project        use ./opencode.json(c) in the current folder instead of the global config
//   --config <file>  use this config file
//   --remote         also update ~/.config/opencode/cli.json (TUI against a remote server)
//   --github         install from GitHub, pinned to the newest version
//   --to-github      (update) switch any install to the GitHub one
//   --npm            add the npm package name instead of this folder's path
//   --dry-run        show what would change, write nothing
//
// The config is backed up next to itself before any change. Running install
// twice does nothing the second time.
//
// How update works depends on how the plugin was installed:
//   from GitHub (github:aldobox/opencode-goals)   the entry is pinned to the newest
//       release tag (or main's newest commit while there are no tags); OpenCode
//       fetches it at the next start
//   from a folder (a git clone)                   fast-forward to GitHub, then npm install;
//       a clone with its own commits or changes is left alone, and update says
//       how to switch to the GitHub install (--to-github)
//   from npm (opencode-goal-chain)                runs `opencode plugin update`

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"

// The npm name. "opencode-goals" on npm is a different plugin by someone
// else, so a bare "opencode-goals" entry is never taken for this one.
export const PACKAGE = "opencode-goal-chain"
// The name 0.1.0 used. Never published, but configs may carry it as a folder.
export const OLD_PACKAGES = ["opencode-multi-goal"]
// The source checkout folder is named after the GitHub repository.
export const REPO = "opencode-goals"
export const GITHUB = "aldobox/opencode-goals"
export const GITHUB_URL = `https://github.com/${GITHUB}.git`
const MIN_OPENCODE = [2, 2, 1]

// ---------- pure helpers (tested) ----------

// Turn JSONC into JSON: drop comments and trailing commas, keep strings intact.
export function stripJsonc(text) {
  let out = ""
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const next = text[i + 1]
    if (inString) {
      out += c
      if (c === "\\") {
        out += next ?? ""
        i++
      } else if (c === '"') inString = false
      continue
    }
    if (c === '"') {
      inString = true
      out += c
    } else if (c === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++
      out += "\n"
    } else if (c === "/" && next === "*") {
      i += 2
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++
      i++
    } else out += c
  }
  return out.replace(/,(\s*[}\]])/g, "$1")
}

export function hasComments(text) {
  return stripJsonc(text).replace(/\s+/g, "") !== text.replace(/,(\s*[}\]])/g, "$1").replace(/\s+/g, "")
}

export function parseConfig(text) {
  if (!text.trim()) return {}
  const value = JSON.parse(stripJsonc(text))
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("The config is not a JSON object.")
  return value
}

function entryName(entry) {
  if (typeof entry === "string") return entry
  if (entry && typeof entry === "object" && typeof entry.package === "string") return entry.package
  return ""
}

const GITHUB_SPEC = /^(?:github:|git\+https:\/\/github\.com\/|https:\/\/github\.com\/|git\+ssh:\/\/git@github\.com\/|git@github\.com:)aldobox\/opencode-goals(?:\.git)?\/?(?:#(.+))?$/i

// How a config entry installs this plugin, or undefined if it isn't this plugin:
//   { kind: "github", ref? }     github:aldobox/opencode-goals[#ref] (and git URLs)
//   { kind: "npm", name, version? }
//   { kind: "folder", path }     a path ending in the repository or package folder
export function sourceOf(entry) {
  const raw = entryName(entry).trim()
  if (!raw) return undefined
  const github = raw.match(GITHUB_SPEC)
  if (github) return github[1] ? { kind: "github", ref: github[1] } : { kind: "github" }
  for (const name of [PACKAGE, ...OLD_PACKAGES]) {
    if (raw === name) return { kind: "npm", name }
    if (raw.startsWith(`${name}@`)) return { kind: "npm", name, version: raw.slice(name.length + 1) }
  }
  // Only something that is clearly a path counts as a folder, so another
  // plugin's npm name (opencode-goals, @someone/opencode-goals) or GitHub spec
  // (github:someone/opencode-goals, someone/opencode-goals) never matches.
  const file = raw.replace(/^file:(\/\/)?/, "").replace(/[\\/]+$/, "")
  if (!/^(?:[\\/]|~[\\/]|\.{1,2}[\\/]|[a-z]:[\\/])/i.test(file)) return undefined
  const folder = file.split(/[\\/]/).pop()
  if (![PACKAGE, REPO, ...OLD_PACKAGES].includes(folder)) return undefined
  // A clone of the other opencode-goals plugin has the same folder name.
  const own = packageName(file.replace(/^~(?=[\\/])/, os.homedir()))
  if (own !== undefined && ![PACKAGE, ...OLD_PACKAGES].includes(own)) return undefined
  return { kind: "folder", path: file }
}

function packageName(folder) {
  try {
    return JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")).name
  } catch {
    return undefined
  }
}

export const isOurs = (entry) => sourceOf(entry) !== undefined

export const githubSpec = (ref) => (ref ? `github:${GITHUB}#${ref}` : `github:${GITHUB}`)

// The newest release from `git ls-remote --tags --refs` output: the highest
// vX.Y.Z tag. Pre-releases (v1.2.0-beta.1) are skipped.
export function newestTag(lsRemote) {
  const tags = String(lsRemote)
    .split("\n")
    .map((line) => line.split("refs/tags/")[1]?.trim())
    .filter((tag) => tag && /^v\d+\.\d+\.\d+$/.test(tag))
  const parts = (tag) => tag.slice(1).split(".").map(Number)
  tags.sort((a, b) => {
    const [x, y] = [parts(a), parts(b)]
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
  })
  return tags.at(-1)
}

// Put `next` in place of this plugin's entry, keeping its options if it has any.
export function replaceEntry(config, next) {
  let changed = false
  const out = { ...config }
  for (const key of ["plugins", "plugin"]) {
    if (!Array.isArray(out[key])) continue
    out[key] = out[key].map((entry) => {
      if (!isOurs(entry) || entryName(entry) === next) return entry
      changed = true
      return typeof entry === "string" ? next : { ...entry, package: next }
    })
  }
  return { config: out, changed }
}

export function findEntry(config) {
  for (const key of ["plugins", "plugin"]) {
    const found = Array.isArray(config[key]) ? config[key].find(isOurs) : undefined
    if (found) return found
  }
  return undefined
}

export function addEntry(config, entry) {
  const plugins = Array.isArray(config.plugins) ? config.plugins : []
  if (plugins.some(isOurs)) return { config, changed: false }
  return { config: { ...config, plugins: [...plugins, entry] }, changed: true }
}

export function removeEntry(config) {
  let changed = false
  const next = { ...config }
  // Also clean the v1 "plugin" key, which OpenCode 2 still reads.
  for (const key of ["plugins", "plugin"]) {
    if (!Array.isArray(next[key])) continue
    const kept = next[key].filter((entry) => !isOurs(entry))
    if (kept.length !== next[key].length) {
      changed = true
      next[key] = kept
    }
  }
  return { config: next, changed }
}

export function compareVersion(version, min = MIN_OPENCODE) {
  const parts = String(version).match(/\d+/g)?.slice(0, 3).map(Number) ?? []
  for (let i = 0; i < 3; i++) {
    const a = parts[i] ?? 0
    if (a !== min[i]) return a > min[i] ? 1 : -1
  }
  return 0
}

// ---------- file handling ----------

function configHome() {
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config")
}

function findConfig({ project, config }) {
  if (config) return path.resolve(config)
  const dirs = project
    ? [path.join(process.cwd(), ".opencode"), process.cwd()]
    : [path.join(configHome(), "opencode")]
  for (const dir of dirs) {
    for (const name of ["opencode.jsonc", "opencode.json"]) {
      const file = path.join(dir, name)
      if (fs.existsSync(file)) return file
    }
  }
  return path.join(project ? process.cwd() : path.join(configHome(), "opencode"), "opencode.json")
}

function update(file, change, { dryRun, log }) {
  const exists = fs.existsSync(file)
  const text = exists ? fs.readFileSync(file, "utf8") : ""
  let config
  try {
    config = parseConfig(text)
  } catch (error) {
    throw new Error(`Couldn't read ${file}: ${error.message}. Fix the file or use --config.`)
  }
  const result = change(config)
  if (!result.changed) return false
  if (!exists && !result.config.$schema) result.config = { $schema: "https://opencode.ai/config.json", ...result.config }
  const output = `${JSON.stringify(result.config, null, 2)}\n`
  if (dryRun) {
    log(`Would write ${file}:\n${output}`)
    return true
  }
  if (exists) {
    const backup = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`
    fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL)
    log(`Backed up ${file} to ${backup}`)
    if (hasComments(text)) log("Note: comments in that file are not kept. They're still in the backup.")
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true })
  }
  // Write to a fresh temp file and rename, so a crash can't leave a half-written
  // config and a pre-created path can't redirect the write.
  const temp = `${file}.tmp-${process.pid}-${randomBytes(6).toString("hex")}`
  try {
    fs.writeFileSync(temp, output, {
      mode: exists ? fs.statSync(file).mode & 0o777 : 0o644,
      flag: "wx",
    })
    fs.renameSync(temp, file)
  } catch (error) {
    fs.rmSync(temp, { force: true })
    throw error
  }
  return true
}

function git(args, options = {}) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000, ...options }).trim()
}

// The newest version on GitHub: the highest release tag, or main's newest
// commit while there are no tags yet.
function newestRef() {
  const tag = newestTag(git(["ls-remote", "--tags", "--refs", GITHUB_URL]))
  if (tag) return tag
  const head = git(["ls-remote", GITHUB_URL, "HEAD"]).split(/\s+/)[0]
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error(`Couldn't read the newest version from ${GITHUB_URL}.`)
  return head.slice(0, 12)
}

function opencodeVersion() {
  try {
    return execFileSync("opencode", ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 }).trim()
  } catch {
    return undefined
  }
}

// ---------- commands ----------

export function run(argv, { log = console.log, here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..") } = {}) {
  const [command, ...rest] = argv
  const flags = { project: false, remote: false, npm: false, github: false, toGithub: false, dryRun: false, config: undefined }
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]
    if (a === "--project") flags.project = true
    else if (a === "--remote") flags.remote = true
    else if (a === "--npm") flags.npm = true
    else if (a === "--github") flags.github = true
    else if (a === "--to-github") flags.toGithub = true
    else if (a === "--dry-run") flags.dryRun = true
    else if (a === "--config") {
      const value = rest[++i]
      if (!value) throw new Error("--config needs a file path")
      flags.config = value
    } else throw new Error(`Unknown option: ${a}`)
  }

  const file = findConfig(flags)
  const cliFile = path.join(configHome(), "opencode", "cli.json")

  if (command === "install") {
    const version = opencodeVersion()
    if (!version) log("Warning: couldn't run `opencode --version`. Make sure OpenCode 2.2.1 or later is installed.")
    else if (compareVersion(version) < 0) log(`Warning: OpenCode ${version} found. This plugin needs 2.2.1 or later.`)

    if (flags.npm && flags.github) throw new Error("Use --npm or --github, not both.")
    const isPackageFolder = fs.existsSync(path.join(here, "package.json")) && !here.split(path.sep).includes("node_modules")
    // Run from a clone, it adds that folder; run through npx, the GitHub spec
    // pinned to the newest version (npm only with --npm).
    const entry = flags.npm ? PACKAGE : flags.github || !isPackageFolder ? githubSpec(newestRef()) : here
    if (entry === here && !fs.existsSync(path.join(here, "node_modules"))) {
      log("Warning: dependencies aren't installed here yet. Run `npm install` in this folder first.")
    }

    const changed = update(file, (c) => addEntry(c, entry), { ...flags, log })
    log(changed ? `${flags.dryRun ? "Would add" : "Added"} ${entry} to ${file}` : `Already installed in ${file}. Nothing changed.`)
    if (flags.remote) {
      const changedCli = update(cliFile, (c) => addEntry(c, entry), { ...flags, log })
      log(changedCli ? `${flags.dryRun ? "Would add" : "Added"} ${entry} to ${cliFile}` : `Already in ${cliFile}.`)
    }
    if (!flags.dryRun) log("Done. Restart OpenCode, then run /goals help in a session.")
    return 0
  }

  if (command === "update") {
    const files = [file, ...(fs.existsSync(cliFile) ? [cliFile] : [])]
    const found = files.map((f) => ({ file: f, entry: fs.existsSync(f) ? findEntry(parseConfig(fs.readFileSync(f, "utf8"))) : undefined }))
    const main = found.find((f) => f.entry !== undefined)
    if (!main) {
      log(`opencode-goals isn't installed in ${file}. Install it first, or pass the --project or --config you installed with.`)
      return 1
    }
    const source = sourceOf(main.entry)

    const switchCommand = "npx -y github:aldobox/opencode-goals update --to-github"

    // Any install becomes the GitHub install, which updates by changing one
    // line of config and never needs git on this machine.
    if (flags.toGithub) {
      const next = githubSpec(newestRef())
      for (const { file: f, entry } of found) {
        if (entry === undefined) continue
        const changed = update(f, (c) => replaceEntry(c, next), { ...flags, log })
        log(changed ? `${flags.dryRun ? "Would change" : "Changed"} ${entryName(entry)} to ${next} in ${f}` : `Already ${next} in ${f}. Nothing changed.`)
      }
      if (source.kind === "folder") log(`The folder ${source.path} is no longer used. Delete it once OpenCode works with the new install.`)
      if (!flags.dryRun) log("Done. Restart OpenCode: it fetches the new version as it starts.")
      return 0
    }

    if (source.kind === "folder") {
      const dir = source.path.replace(/^~(?=[\\/])/, os.homedir())
      const stuck = (why) => {
        log(`${dir} can't be updated in place: ${why}. Nothing was changed.`)
        log(`Switch to the GitHub install, which updates without git and can't get stuck: ${switchCommand}`)
        log("That leaves the folder as it is, so nothing in it is lost.")
        return 1
      }
      if (!fs.existsSync(path.join(dir, ".git"))) return stuck("it isn't a git clone")
      try {
        git(["-C", dir, "fetch", "--quiet"])
      } catch (error) {
        return stuck(`git fetch failed (${String(error.stderr || error.message).trim().split("\n").pop()})`)
      }
      let upstream
      try {
        upstream = git(["-C", dir, "rev-parse", "--abbrev-ref", "@{u}"])
      } catch {
        return stuck("its branch doesn't follow a branch on GitHub")
      }
      const origin = (() => {
        try {
          return git(["-C", dir, "remote", "get-url", "origin"])
        } catch {
          return ""
        }
      })()
      const behind = Number(git(["-C", dir, "rev-list", "--count", `HEAD..${upstream}`]))
      const ahead = Number(git(["-C", dir, "rev-list", "--count", `${upstream}..HEAD`]))
      const dirty = git(["-C", dir, "status", "--porcelain", "--untracked-files=no"]) !== ""
      const before = git(["-C", dir, "rev-parse", "--short", "HEAD"])
      if (behind === 0) {
        log(`Already up to date (${before}). Nothing changed.`)
        return 0
      }
      // Pull only when it's a plain fast-forward. Anything else means the
      // folder holds commits or changes GitHub doesn't have: never touch those.
      if (ahead > 0) {
        const oldRepo = /opencode-multi-goal/i.test(origin)
        return stuck(
          oldRepo
            ? `it was cloned from the old opencode-multi-goal repository, whose history differs from opencode-goals (${ahead} commit(s) here aren't on GitHub)`
            : `${ahead} commit(s) here aren't on GitHub (your own changes, or the repository's history was rewritten)`,
        )
      }
      if (dirty) return stuck("it has uncommitted changes")
      if (flags.dryRun) {
        log(`${dir} is ${behind} commit(s) behind and can fast-forward. Run update without --dry-run to pull them.`)
        return 0
      }
      log(`Updating ${dir} (${behind} new commit(s), then npm install)…`)
      git(["-C", dir, "merge", "--ff-only", "--quiet", upstream])
      execFileSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: dir, stdio: "inherit", timeout: 300000 })
      log(`Updated ${before} → ${git(["-C", dir, "rev-parse", "--short", "HEAD"])}. Restart OpenCode to use it.`)
      return 0
    }

    if (source.kind === "github") {
      const ref = newestRef()
      if (source.ref === ref) {
        log(`Already on the newest version (${ref}). Nothing changed.`)
        return 0
      }
      const next = githubSpec(ref)
      for (const { file: f, entry } of found) {
        if (entry === undefined) continue
        const changed = update(f, (c) => replaceEntry(c, next), { ...flags, log })
        if (changed) log(`${flags.dryRun ? "Would change" : "Changed"} ${typeof entry === "string" ? entry : entry.package} to ${next} in ${f}`)
      }
      if (!flags.dryRun) log("Done. Restart OpenCode: it fetches the new version as it starts.")
      return 0
    }

    // From npm: OpenCode's own plugin manager updates package plugins.
    const args = ["plugin", flags.dryRun ? "check" : "update", source.name]
    log(`Running opencode ${args.join(" ")}…`)
    execFileSync("opencode", args, { stdio: "inherit", timeout: 300000 })
    if (!flags.dryRun) log("Restart OpenCode to use the new version.")
    return 0
  }

  if (command === "uninstall") {
    const changed = update(file, removeEntry, { ...flags, log })
    log(changed ? `${flags.dryRun ? "Would remove" : "Removed"} ${PACKAGE} from ${file}` : `${PACKAGE} wasn't in ${file}. Nothing changed.`)
    if (fs.existsSync(cliFile)) {
      if (update(cliFile, removeEntry, { ...flags, log })) log(`${flags.dryRun ? "Would remove" : "Removed"} ${PACKAGE} from ${cliFile}`)
    }
    if (!flags.dryRun) log("Done. Restart OpenCode. Queued goals left in sessions are ignored once the plugin is gone.")
    return 0
  }

  log(
    [
      "Usage: opencode-goal-chain <install|update|uninstall> [options]",
      "  install          add the plugin to your OpenCode config",
      "  update           move it to the newest version",
      "  uninstall        remove it from your OpenCode config",
      "",
      "  --project        use ./opencode.json(c) in this folder instead of the global config",
      "  --config <file>  use this config file",
      "  --remote         also update ~/.config/opencode/cli.json",
      "  --github         install from GitHub, pinned to the newest version",
      "  --to-github      (update) switch any install to the GitHub one, pinned to the newest version",
      "  --npm            add the npm package name instead of this folder's path",
      "  --dry-run        show what would change without writing",
    ].join("\n"),
  )
  return command === "help" || command === "--help" || !command ? 0 : 1
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  try {
    process.exitCode = run(process.argv.slice(2))
  } catch (error) {
    console.error(`Error: ${error.message}`)
    process.exitCode = 1
  }
}
