import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { addEntry, compareVersion, findEntry, githubSpec, isOurs, newestTag, parseConfig, removeEntry, replaceEntry, run, sourceOf, stripJsonc } from "../scripts/cli.mjs"

test("JSONC comments and trailing commas are handled, strings untouched", () => {
  const text = `{
    // comment
    "a": "http://x // not a comment", /* block */
    "b": [1, 2,],
  }`
  assert.deepEqual(parseConfig(text), { a: "http://x // not a comment", b: [1, 2] })
  assert.equal(stripJsonc('"a\\"//b"'), '"a\\"//b"')
})

test("recognises our entries, and how each was installed", () => {
  assert.deepEqual(sourceOf("opencode-goal-chain"), { kind: "npm", name: "opencode-goal-chain" })
  assert.deepEqual(sourceOf("opencode-goal-chain@0.2.0"), { kind: "npm", name: "opencode-goal-chain", version: "0.2.0" })
  assert.deepEqual(sourceOf("github:aldobox/opencode-goals"), { kind: "github" })
  assert.deepEqual(sourceOf("github:aldobox/opencode-goals#v0.2.0"), { kind: "github", ref: "v0.2.0" })
  assert.deepEqual(sourceOf("git+https://github.com/aldobox/opencode-goals.git#abc123"), { kind: "github", ref: "abc123" })
  assert.deepEqual(sourceOf("/home/x/Development/opencode-goals/"), { kind: "folder", path: "/home/x/Development/opencode-goals" })
  assert.deepEqual(sourceOf("file:///home/x/opencode-goals"), { kind: "folder", path: "/home/x/opencode-goals" })
  assert.ok(isOurs("C:\\src\\opencode-goals"))
  // 0.1.0's name still counts, so update and uninstall find old installs.
  assert.ok(isOurs("opencode-multi-goal"))
  assert.ok(isOurs("/home/x/Development/opencode-multi-goal/"))
  assert.ok(isOurs({ package: "opencode-goal-chain", options: {} }))
  assert.ok(!isOurs("opencode-goal-plugin"))
  assert.ok(!isOurs("/home/x/opencode-multi-goal-old"))
})

test("never mistakes the other opencode-goals plugin for this one", () => {
  // "opencode-goals" on npm is someone else's plugin.
  for (const entry of [
    "opencode-goals",
    "opencode-goals@1.0.3",
    "@someone/opencode-goals",
    "someone/opencode-goals",
    "github:mweinbach/opencode-goals",
    "git+https://github.com/mweinbach/opencode-goals.git",
  ])
    assert.equal(sourceOf(entry), undefined, entry)
  // A clone of it has our folder name but its own package name.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omg-"))
  const theirs = path.join(dir, "opencode-goals")
  fs.mkdirSync(theirs)
  fs.writeFileSync(path.join(theirs, "package.json"), JSON.stringify({ name: "opencode-goals" }))
  assert.equal(sourceOf(theirs), undefined)
  fs.writeFileSync(path.join(theirs, "package.json"), JSON.stringify({ name: "opencode-goal-chain" }))
  assert.deepEqual(sourceOf(theirs), { kind: "folder", path: theirs })
  // Installing next to it adds ours; uninstalling leaves theirs alone.
  const config = { plugins: ["opencode-goals"] }
  assert.deepEqual(addEntry(config, "opencode-goal-chain").config.plugins, ["opencode-goals", "opencode-goal-chain"])
  assert.equal(removeEntry(config).changed, false)
  fs.rmSync(dir, { recursive: true, force: true })
})

test("update helpers: newest tag, pinned spec, entry swap", () => {
  const ls = ["a\trefs/tags/v0.2.0", "b\trefs/tags/v0.10.0", "c\trefs/tags/v0.9.1", "d\trefs/tags/v1.0.0-beta.1", "e\trefs/tags/latest"].join("\n")
  assert.equal(newestTag(ls), "v0.10.0")
  assert.equal(newestTag(""), undefined)
  assert.equal(githubSpec("v0.2.0"), "github:aldobox/opencode-goals#v0.2.0")
  const config = { plugins: ["other", "github:aldobox/opencode-goals"], plugin: [{ package: "github:aldobox/opencode-goals#v0.1.0", options: { a: 1 } }] }
  assert.equal(findEntry(config), "github:aldobox/opencode-goals")
  const swapped = replaceEntry(config, githubSpec("v0.2.0"))
  assert.ok(swapped.changed)
  assert.deepEqual(swapped.config, {
    plugins: ["other", "github:aldobox/opencode-goals#v0.2.0"],
    plugin: [{ package: "github:aldobox/opencode-goals#v0.2.0", options: { a: 1 } }],
  })
  assert.equal(replaceEntry(swapped.config, githubSpec("v0.2.0")).changed, false)
  assert.equal(findEntry({ plugins: ["other"] }), undefined)
})

test("update says so when the plugin isn't installed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omg-"))
  const file = path.join(dir, "opencode.json")
  fs.writeFileSync(file, JSON.stringify({ plugins: ["opencode-goals"] }))
  const logs = []
  assert.equal(run(["update", "--config", file], { log: (m) => logs.push(m), here: dir }), 1)
  assert.match(logs.join("\n"), /isn't installed/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test("add is idempotent and keeps other plugins", () => {
  const first = addEntry({ plugins: ["other"], model: "m" }, "/p/opencode-goals")
  assert.ok(first.changed)
  assert.deepEqual(first.config, { plugins: ["other", "/p/opencode-goals"], model: "m" })
  assert.equal(addEntry(first.config, "opencode-goal-chain").changed, false)
})

test("remove cleans plugins and v1 plugin keys only", () => {
  const r = removeEntry({ plugins: ["other", "opencode-multi-goal"], plugin: ["/a/opencode-multi-goal"], x: 1 })
  assert.ok(r.changed)
  assert.deepEqual(r.config, { plugins: ["other"], plugin: [], x: 1 })
  assert.equal(removeEntry({ plugins: ["other"] }).changed, false)
})

test("version check", () => {
  assert.equal(compareVersion("2.2.1"), 0)
  assert.equal(compareVersion("opencode 2.6.6"), 1)
  assert.equal(compareVersion("1.18.25"), -1)
})

test("install and uninstall round trip on a real file, with backup", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omg-"))
  const file = path.join(dir, "opencode.jsonc")
  fs.writeFileSync(file, '{\n  // mine\n  "plugins": ["other"],\n}\n')
  const logs = []
  const log = (m) => logs.push(m)
  const here = path.join(dir, "opencode-multi-goal")
  fs.mkdirSync(path.join(here, "node_modules"), { recursive: true })
  fs.writeFileSync(path.join(here, "package.json"), "{}")

  run(["install", "--config", file], { log, here })
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).plugins, ["other", here])
  assert.ok(fs.readdirSync(dir).some((n) => n.startsWith("opencode.jsonc.bak-")))

  run(["install", "--config", file], { log, here })
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).plugins, ["other", here])

  run(["uninstall", "--config", file], { log, here })
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).plugins, ["other"])
  fs.rmSync(dir, { recursive: true, force: true })
})

test("dry run writes nothing; new file gets a schema", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omg-"))
  const file = path.join(dir, "sub", "opencode.json")
  const logs = []
  run(["install", "--config", file, "--npm", "--dry-run"], { log: (m) => logs.push(m), here: dir })
  assert.ok(!fs.existsSync(file))
  assert.ok(logs.some((m) => m.startsWith("Would add")))
  assert.ok(!logs.some((m) => m.startsWith("Added")))
  run(["install", "--config", file, "--npm"], { log: () => {}, here: dir })
  const config = JSON.parse(fs.readFileSync(file, "utf8"))
  assert.equal(config.$schema, "https://opencode.ai/config.json")
  assert.deepEqual(config.plugins, ["opencode-goal-chain"])
  fs.rmSync(dir, { recursive: true, force: true })
})

test("--config without a path is rejected before touching any file", () => {
  assert.throws(() => run(["install", "--config"], { log: () => {}, here: process.cwd() }), /--config needs a file path/)
})

test("updating a clone fast-forwards only, and never touches local work", async () => {
  const { execFileSync } = await import("node:child_process")
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omg-"))
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_NOSYSTEM: "1", HOME: dir }
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
  // A stand-in for GitHub: a bare repository with two commits.
  const work = path.join(dir, "work")
  fs.mkdirSync(work)
  git(work, "init", "-q", "-b", "main")
  fs.writeFileSync(path.join(work, "package.json"), JSON.stringify({ name: "opencode-goal-chain" }))
  git(work, "add", ".")
  git(work, "commit", "-q", "-m", "one")
  const bare = path.join(dir, "upstream.git")
  git(dir, "clone", "-q", "--bare", work, bare)
  // The user's clone, installed from that upstream.
  const clone = path.join(dir, "opencode-goals")
  git(dir, "clone", "-q", bare, clone)
  const file = path.join(dir, "opencode.json")
  fs.writeFileSync(file, JSON.stringify({ plugins: [clone] }))
  const update = (...extra) => {
    const logs = []
    const code = run(["update", "--config", file, ...extra], { log: (m) => logs.push(m), here: dir })
    return { code, text: logs.join("\n") }
  }
  const prev = process.env.HOME
  process.env.HOME = dir
  try {
    assert.match(update().text, /Already up to date/)

    // A new commit upstream: it can fast-forward.
    fs.writeFileSync(path.join(work, "a.txt"), "a")
    git(work, "add", ".")
    git(work, "commit", "-q", "-m", "two")
    git(work, "push", "-q", bare, "main")
    const dry = update("--dry-run")
    assert.equal(dry.code, 0)
    assert.match(dry.text, /1 commit\(s\) behind and can fast-forward/)

    // Uncommitted changes in the clone: left alone.
    fs.writeFileSync(path.join(clone, "package.json"), JSON.stringify({ name: "opencode-goal-chain", x: 1 }))
    const dirty = update()
    assert.equal(dirty.code, 1)
    assert.match(dirty.text, /uncommitted changes\. Nothing was changed/)
    assert.match(dirty.text, /update --to-github/)
    git(clone, "checkout", "-q", "--", "package.json")

    // Diverged, as after a history rewrite: left alone, with the way out.
    fs.writeFileSync(path.join(clone, "b.txt"), "b")
    git(clone, "add", ".")
    git(clone, "commit", "-q", "-m", "local")
    const head = git(clone, "rev-parse", "HEAD")
    const stuck = update()
    assert.equal(stuck.code, 1)
    assert.match(stuck.text, /1 commit\(s\) here aren't on GitHub/)
    assert.match(stuck.text, /npx -y github:aldobox\/opencode-goals update --to-github/)
    assert.equal(git(clone, "rev-parse", "HEAD"), head)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).plugins, [clone])
  } finally {
    process.env.HOME = prev
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
