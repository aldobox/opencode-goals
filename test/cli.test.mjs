import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { addEntry, compareVersion, isOurs, parseConfig, removeEntry, run, stripJsonc } from "../scripts/cli.mjs"

test("JSONC comments and trailing commas are handled, strings untouched", () => {
  const text = `{
    // comment
    "a": "http://x // not a comment", /* block */
    "b": [1, 2,],
  }`
  assert.deepEqual(parseConfig(text), { a: "http://x // not a comment", b: [1, 2] })
  assert.equal(stripJsonc('"a\\"//b"'), '"a\\"//b"')
})

test("recognises our entries", () => {
  assert.ok(isOurs("opencode-multi-goal"))
  assert.ok(isOurs("opencode-multi-goal@0.1.0"))
  assert.ok(isOurs("/home/x/Development/opencode-multi-goal/"))
  assert.ok(isOurs("/home/x/Development/opencode-goals/"))
  assert.ok(isOurs({ package: "opencode-multi-goal", options: {} }))
  assert.ok(!isOurs("opencode-goal-plugin"))
  assert.ok(!isOurs("/home/x/opencode-multi-goal-old"))
})

test("add is idempotent and keeps other plugins", () => {
  const first = addEntry({ plugins: ["other"], model: "m" }, "/p/opencode-multi-goal")
  assert.ok(first.changed)
  assert.deepEqual(first.config, { plugins: ["other", "/p/opencode-multi-goal"], model: "m" })
  assert.equal(addEntry(first.config, "opencode-multi-goal").changed, false)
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
  assert.deepEqual(config.plugins, ["opencode-multi-goal"])
  fs.rmSync(dir, { recursive: true, force: true })
})

test("--config without a path is rejected before touching any file", () => {
  assert.throws(() => run(["install", "--config"], { log: () => {}, here: process.cwd() }), /--config needs a file path/)
})
