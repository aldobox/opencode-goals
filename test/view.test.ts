// Pins down what the TUI shows. A restyle in src/style.ts that changes the
// look on purpose updates the expected text here; anything else failing means
// behaviour changed.

import { test } from "node:test"
import assert from "node:assert/strict"
import { paint, SYMBOL, TONE, WORDS } from "../src/style.ts"
import {
  actions,
  autoTitle,
  badge,
  chain,
  controlMessage,
  deleteMessage,
  detail,
  detailOutline,
  fit,
  follow,
  hints,
  keys,
  label,
  marker,
  moveCursor,
  numbered,
  opensWindow,
  outline,
  phase,
  sidebar,
  selected,
  startCursor,
  status,
  titleOf,
  tone,
  type State,
} from "../src/view.ts"

const running: State = {
  done: [{ objective: "create a.txt" }],
  running: { status: "active", objective: "create b.txt", reason: "waiting for tests" },
  items: [
    { id: "q1", objective: "create c.txt" },
    { id: "q2", objective: "create d.txt", title: "Docs" },
  ],
}

// The chain from the bug report: four goals met, the last one running, nothing queued.
const lastGoal: State = {
  done: [
    { objective: "GOAL V (1 of 5): every weekday night live news gets final impact labels\nFirst run: git fetch" },
    { objective: "GOAL W (2 of 5): every live forecast carries its real family" },
    { objective: "GOAL X (3 of 5): proposal messages stay few and useful" },
    { objective: "GOAL Y (4 of 5): the digest lists the scores" },
  ],
  running: { status: "active", objective: "GOAL Z (5 of 5): nightly backups are verified\nDone when restored." },
  items: [],
}

test("titles: first line, without counters", () => {
  assert.equal(autoTitle("GOAL V (1 of 5): every weekday night\nFirst run: x"), "GOAL V: every weekday night")
  assert.equal(autoTitle("Fix tests [2/5]"), "Fix tests")
  assert.equal(autoTitle("\n\n  second line first  "), "second line first")
  assert.equal(autoTitle("Step (3 OF 10) then more"), "Step then more")
  assert.equal(titleOf({ objective: "long objective", title: "Short" }), "Short")
  assert.equal(titleOf({ objective: "long objective", title: "  " }), "long objective")
})

test("fit cuts at a whole word with an ellipsis", () => {
  assert.equal(fit("Refactor the session store", 40), "Refactor the session store")
  assert.equal(fit("Refactor the session store", 20), "Refactor the…")
  assert.equal(fit("Refactor the session store", 22), "Refactor the session…")
  assert.equal(fit("Refactor the session store", 12), "Refactor…")
  assert.equal(fit("Supercalifragilistic", 8), "Superca…")
  assert.equal(fit("anything", 0), "anything")
  assert.equal(fit("anything", 1), "…")
})

test("the chain lists done, then #1 running, then queued from #2", () => {
  const rows = chain(running)
  assert.deepEqual(
    rows.map((r) => [r.kind, r.number, r.title]),
    [
      ["done", undefined, "create a.txt"],
      ["running", 1, "create b.txt"],
      ["queued", 2, "create c.txt"],
      ["queued", 3, "Docs"],
    ],
  )
  assert.equal(rows[1].reason, "waiting for tests")
  assert.equal(rows[3].objective, "create d.txt")
})

test("with nothing running, queued goals start at #1", () => {
  assert.deepEqual(chain({ items: [{ id: "q1", objective: "x" }] }).map((r) => r.number), [1])
  assert.deepEqual(chain(undefined), [])
})

test("the cursor reaches every goal and starts on the running one", () => {
  const rows = chain(running)
  assert.equal(startCursor(rows), 1)
  assert.equal(selected(rows, 0)?.id, "done-0")
  assert.equal(selected(rows, 99)?.id, "q2")
  assert.equal(startCursor(chain({ items: [{ id: "q", objective: "x" }], done: [{ objective: "a" }] })), 1)
  assert.equal(startCursor(chain({ items: [], done: [{ objective: "a" }, { objective: "b" }] })), 1)
  assert.equal(moveCursor(0, -1, 3), 0)
  assert.equal(moveCursor(2, 1, 3), 2)
  assert.equal(moveCursor(5, -1, 3), 1)
  assert.equal(moveCursor(0, 1, 0), 0)
  assert.equal(selected([], 0), undefined)
})

test("finished goals are read only; a met goal can't take a new objective", () => {
  const [done, run, queued] = chain(running)
  assert.deepEqual(actions(done), { rename: false, objective: false, delete: false })
  assert.deepEqual(actions(run), { rename: true, objective: true, delete: true })
  assert.deepEqual(actions(queued), { rename: true, objective: true, delete: true })
  const met = chain({ running: { status: "complete", objective: "m" }, items: [] })[0]
  assert.deepEqual(actions(met), { rename: true, objective: false, delete: true })
  assert.deepEqual(actions(undefined), { rename: false, objective: false, delete: false })
})

test("tones follow the goal's state", () => {
  const [done, run, queued] = chain(running)
  assert.equal(tone(done, false), "done")
  assert.equal(tone(run, false), "running")
  assert.equal(tone(queued, false), "queued")
  assert.equal(tone(queued, true), "selected")
  assert.equal(tone(chain({ running: { status: "paused", objective: "p" }, items: [] })[0], false), "paused")
  assert.equal(tone(chain({ running: { status: "complete", objective: "c" }, items: [] })[0], false), "finished")
})

test("tones resolve to theme colours, with fallbacks", () => {
  const theme = { text: { base: "B", muted: "M", feedback: { success: { base: "S" }, warning: { base: "W" } } } }
  assert.equal(paint(theme, "done"), "S")
  assert.equal(paint(theme, "paused"), "W")
  assert.equal(paint(theme, "queued"), "M")
  assert.equal(paint(theme, "link"), "B")
  const plain = { text: { base: "B", muted: "M" } }
  assert.equal(paint(plain, "done"), "M")
  assert.equal(paint(plain, "paused"), "B")
  assert.equal(paint(plain, "finished"), "B")
  assert.equal(paint(undefined, "title"), undefined)
  for (const list of Object.values(TONE)) assert.ok(list.length > 0)
})

test("row columns", () => {
  const [done, run] = chain(running)
  assert.equal(marker(done, false), `  ${SYMBOL.done} `)
  assert.equal(marker(run, true), `${SYMBOL.cursor} ${SYMBOL.running} `)
  assert.equal(numbered(done), "create a.txt")
  assert.equal(numbered(run), "1. create b.txt")
  assert.equal(status(run), "  running")
  assert.equal(label("complete"), "done")
  assert.equal(label("something new"), "something new")
})

test("keys offered depend on the state and the selected goal", () => {
  const rows = chain(running)
  assert.deepEqual(keys(running, rows[1]), { open: true, delete: true, pause: "pause", stop: "stop" })
  assert.equal(keys(running, rows[0]).delete, false)
  const paused: State = { running: { status: "paused", objective: "p" }, items: [] }
  assert.equal(keys(paused, chain(paused)[0]).pause, "resume")
  const met: State = { done: [{ objective: "a" }], running: { status: "complete", objective: "c" }, items: [] }
  assert.equal(keys(met, chain(met)[1]).pause, undefined)
  assert.equal(keys(met, chain(met)[1]).stop, "clear")
  assert.equal(marker(chain(met)[1], false), `  ${SYMBOL.done} `)
  assert.equal(sidebar(met)!.lines[1].mark, `${SYMBOL.done} `)
  const cleared: State = { done: [{ objective: "a" }], items: [] }
  assert.deepEqual(keys(cleared, chain(cleared)[0]), { open: true, delete: false, pause: undefined, stop: "clear" })
  assert.equal(hints(keys(cleared, chain(cleared)[0])), "↑↓ select · enter open · a add · s clear")
  assert.equal(hints(keys({ items: [] }, undefined)), "↑↓ select · a add")
})

test("the list, as text: one line per goal", () => {
  assert.deepEqual(outline(lastGoal, undefined, 50), [
    "Goal queue                                     esc",
    "",
    "  ✓ GOAL V: every weekday night live news…    done",
    "  │",
    "  ✓ GOAL W: every live forecast carries…      done",
    "  │",
    "  ✓ GOAL X: proposal messages stay few and…   done",
    "  │",
    "  ✓ GOAL Y: the digest lists the scores       done",
    "  │",
    "› ◎ 1. GOAL Z: nightly backups are…        running",
    "",
    "↑↓ select · enter open · a add · ctrl+d delete · p pause all · s stop all",
  ])
  assert.deepEqual(outline({ items: [] }), ["Goal queue                                               esc", "", WORDS.empty, "", "↑↓ select · a add"])
})

test("the detail page shows the whole objective and what can be done", () => {
  const row = chain(running)[2]
  assert.deepEqual(detail(row).menu, [WORDS.actions.rename, WORDS.actions.objective, WORDS.actions.delete])
  assert.deepEqual(detail(chain(running)[0]).menu, [])
  assert.equal(detail(chain(running)[1]).reason, "waiting for tests")
  assert.equal(detail(row).reason, undefined)
  assert.deepEqual(detailOutline(chain(lastGoal)[4], 40), [
    "← 1. GOAL Z: nightly backups…    running",
    "",
    "GOAL Z (5 of 5): nightly backups are",
    "verified",
    "Done when restored.",
    "",
    "  e       edit title",
    "  o       edit objective",
    "  ctrl+d  delete goal",
    "",
    "← back · esc close",
  ])
})

test("badge: shown while a chain exists, mirroring the native goal", () => {
  assert.deepEqual(badge(running), { text: "⛓ goals 1/4", tone: "hint" })
  // The bug: the last goal running with nothing queued used to hide the chain.
  assert.deepEqual(badge(lastGoal), { text: "⛓ goals 4/5", tone: "hint" })
  const paused = { ...lastGoal, running: { status: "paused", objective: "z" } }
  assert.deepEqual(badge(paused), { text: "⛓ goals paused 4/5", tone: "paused" })
  const met = { ...lastGoal, running: { status: "complete", objective: "z" } }
  assert.deepEqual(badge(met), { text: "⛓ goals met 5/5", tone: "done" })
  // Met and the native goal cleared: stays until the user clears the chain.
  assert.deepEqual(badge({ done: lastGoal.done, items: [] }), { text: "⛓ goals met 4/4", tone: "done" })
  // Waiting for the next goal to start.
  assert.equal(phase({ done: [{ objective: "a" }], items: [{ id: "q", objective: "b" }] }), "active")
  // A lone /goal, not part of a chain: OpenCode's own badge is enough.
  assert.equal(badge({ running: { status: "active", objective: "x" }, items: [] }), undefined)
  assert.equal(badge(undefined), undefined)
})

test("sidebar: the chain with titles, one line each", () => {
  const view = sidebar(lastGoal)!
  assert.equal(view.title, "Goal queue")
  assert.deepEqual(view.count, { text: "4/5", tone: "hint" })
  assert.deepEqual(
    view.lines.map((l) => `${l.mark}${l.text}`),
    [
      "✓ GOAL V: every weekday night live news gets final impact labels",
      "✓ GOAL W: every live forecast carries its real family",
      "✓ GOAL X: proposal messages stay few and useful",
      "✓ GOAL Y: the digest lists the scores",
      "◎ GOAL Z: nightly backups are verified",
    ],
  )
  assert.equal(view.lines[4].tone, "running")
  assert.equal(sidebar({ running: { status: "paused", objective: "x" }, items: [] })!.count, undefined)
  assert.equal(sidebar({ items: [] }), undefined)
  assert.deepEqual(sidebar({ done: [{ objective: "a" }], items: [] })!.count, { text: "met 1/1", tone: "done" })
})

test("notices", () => {
  assert.equal(controlMessage("stop"), "Queue emptied and goal cleared.")
  assert.equal(controlMessage("clear"), "Chain cleared.")
  assert.equal(controlMessage("pause"), "All goals paused.")
  assert.equal(controlMessage("resume"), "Resumed.")
  assert.equal(deleteMessage(chain(running)[1]), "Goal deleted. The next one starts.")
  assert.equal(deleteMessage(chain(running)[2]), "Goal deleted.")
})

test("/goals alone or /goals list opens the window", () => {
  assert.equal(opensWindow([]), true)
  assert.equal(opensWindow(["list"]), true)
  assert.equal(opensWindow(["status"]), true)
  assert.equal(opensWindow(["add x"]), false)
  assert.equal(opensWindow(["list", "list"]), false)
})

test("the cursor stays on its goal when the chain moves on", () => {
  // B runs, C and D wait; the cursor is on C.
  const before = chain({ done: [{ objective: "A", id: "a" }], running: { status: "active", objective: "B", id: "b" }, items: [{ id: "c", objective: "C" }, { id: "d", objective: "D" }] })
  assert.equal(selected(before, 2)?.id, "c")
  // B finishes and C starts: C is still the same row id, now running.
  const after = chain({ done: [{ objective: "A", id: "a" }, { objective: "B", id: "b" }], running: { status: "active", objective: "C", id: "c" }, items: [{ id: "d", objective: "D" }] })
  assert.equal(follow(after, "c", 2), 2)
  assert.equal(after[2].kind, "running")
  // Without ids the cursor would have stayed at place 3 and landed on D.
  assert.equal(follow(after, "b", 1), 1)
  assert.equal(after[1].kind, "done")
  // A deleted goal: the cursor stays at its place, inside the list.
  assert.equal(follow(after, "gone", 3), 3)
  assert.equal(follow(after, "gone", 9), 3)
  assert.equal(follow([], "gone", 2), 0)
  // A goal set with plain /goal has no id and is found by its place.
  assert.equal(chain({ running: { status: "active", objective: "x" }, items: [] })[0].id, "running")
})
