#!/usr/bin/env node
// Installer for opencode-multi-goal.
//
//   node scripts/cli.mjs install      add the plugin to your OpenCode config
//   node scripts/cli.mjs uninstall    remove it again
//
// Options:
//   --project        use ./opencode.json(c) in the current folder instead of the global config
//   --config <file>  use this config file
//   --remote         also update ~/.config/opencode/cli.json (TUI against a remote server)
//   --npm            add the npm package name instead of this folder's path
//   --dry-run        show what would change, write nothing
//
// The config is backed up next to itself before any change. Running install
// twice does nothing the second time.

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"

export const PACKAGE = "opencode-multi-goal"
// The source checkout folder is named after the GitHub repository.
export const REPO = "opencode-goals"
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

// Matches the npm name (with or without @version) or a path ending in the package or repository folder.
export function isOurs(entry) {
  const name = entryName(entry).replace(/[\\/]+$/, "")
  if (!name) return false
  if (name === PACKAGE || name.startsWith(`${PACKAGE}@`)) return true
  const folder = path.basename(name)
  return folder === PACKAGE || folder === REPO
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
  const flags = { project: false, remote: false, npm: false, dryRun: false, config: undefined }
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]
    if (a === "--project") flags.project = true
    else if (a === "--remote") flags.remote = true
    else if (a === "--npm") flags.npm = true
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

    const isPackageFolder = fs.existsSync(path.join(here, "package.json")) && !here.split(path.sep).includes("node_modules")
    const entry = flags.npm || !isPackageFolder ? PACKAGE : here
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
      "Usage: opencode-multi-goal <install|uninstall> [options]",
      "  --project        use ./opencode.json(c) in this folder instead of the global config",
      "  --config <file>  use this config file",
      "  --remote         also update ~/.config/opencode/cli.json",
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
