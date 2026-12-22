import { test } from "node:test"
import assert from "node:assert/strict"
import { add, describe, emptyQueue, firstQueued, MAX_QUEUE, move, nextAction, normaliseStatus, parse, removeAt, resolve, snapshot, recordDone, idFor, MAX_DONE, split } from "../src/queue.ts"

test("adding keeps order", () => {
  let q = add(emptyQueue(), "one", 1, "a")
  q = add(q, "two", 2, "b")
  assert.deepEqual(q.items.map((i) => i.objective), ["one", "two"])
})

test("paused or active native goal holds the queue", () => {
  const q = add(emptyQueue(), "one", 1, "a")
  assert.equal(nextAction(q, "active").action.type, "none")
  assert.equal(nextAction(q, "paused").action.type, "none")
})

test("complete or cleared native goal starts the next one", () => {
  let q = add(emptyQueue(), "one", 1, "a")
  q = add(q, "two", 2, "b")
  const r1 = nextAction(q, "complete")
  assert.equal(r1.action.type, "start")
  assert.equal(r1.action.type === "start" && r1.action.item.objective, "one")
  const r2 = nextAction(r1.queue, "none")
  assert.equal(r2.action.type === "start" && r2.action.item.objective, "two")
  assert.equal(nextAction(r2.queue, "none").action.type, "none")
})

test("remove and move by position", () => {
  let q = add(add(add(emptyQueue(), "a", 1, "1"), "b", 2, "2"), "c", 3, "3")
  q = move(q, 3, 1)
  assert.deepEqual(q.items.map((i) => i.objective), ["c", "a", "b"])
  const r = removeAt(q, 2)
  assert.equal(r.removed?.objective, "a")
  assert.deepEqual(r.queue.items.map((i) => i.objective), ["c", "b"])
  assert.equal(removeAt(q, 9).removed, undefined)
})

test("status normalisation", () => {
  assert.equal(normaliseStatus(undefined), "none")
  assert.equal(normaliseStatus({ status: "Active" }), "active")
  assert.equal(normaliseStatus({ status: "Paused" }), "paused")
  assert.equal(normaliseStatus({ status: "complete" }), "complete")
  assert.equal(normaliseStatus({ goal: { status: "Active" } }), "active")
  assert.equal(normaliseStatus({ goal: undefined }), "none")
})

test("parsing", () => {
  assert.deepEqual(parse(""), { kind: "list" })
  assert.deepEqual(parse("add fix the tests"), { kind: "add", objective: "fix the tests" })
  assert.deepEqual(parse('"write docs"'), { kind: "add", objective: "write docs" })
  assert.deepEqual(parse("remove 2"), { kind: "remove", position: 2 })
  assert.deepEqual(parse("move 3 1"), { kind: "move", from: 3, to: 1 })
  assert.deepEqual(parse("stop"), { kind: "stop" })
  assert.deepEqual(parse("remove x"), { kind: "help" })
})

test("queue size and objective length are capped", () => {
  let q = emptyQueue()
  for (let i = 0; i < MAX_QUEUE; i++) q = add(q, `goal ${i}`, i, String(i))
  assert.throws(() => add(q, "one more"))
  assert.throws(() => add(emptyQueue(), "x".repeat(4001)))
  assert.throws(() => add(emptyQueue(), "   "))
})

test("status normalisation matches OpenCode's Goal.State", () => {
  // opencode.goal get() returns the goal or null; status is active | paused | complete.
  // A goal the reviewer marks blocked is stored as paused with a reason.
  assert.equal(normaliseStatus(null), "none")
  assert.equal(normaliseStatus({ id: "g", objective: "x", status: "active", rounds: 0 }), "active")
  assert.equal(normaliseStatus({ id: "g", objective: "x", status: "paused", reason: "blocked: needs a key" }), "paused")
  assert.equal(normaliseStatus({ id: "g", objective: "x", status: "complete" }), "complete")
  // The "changed" event carries { sessionID, goal: Goal.State | null }.
  assert.equal(normaliseStatus({ sessionID: "s", goal: null }), "none")
  assert.equal(normaliseStatus({ sessionID: "s", goal: { status: "complete" } }), "complete")
})

test("numbers follow /goals: running goal is #1, queue from #2", () => {
  const q = add(add(emptyQueue(), "a", 1, "1"), "b", 2, "2")
  const running = { status: "active" as const, objective: "r" }
  assert.equal(firstQueued(running), 2)
  assert.equal(firstQueued(undefined), 1)
  assert.equal(firstQueued({ status: "none" }), 1)
  assert.deepEqual(resolve(q, running, 1), { kind: "running" })
  assert.deepEqual(resolve(q, running, 2), { kind: "queued", position: 1 })
  assert.deepEqual(resolve(q, running, 3), { kind: "queued", position: 2 })
  assert.deepEqual(resolve(q, running, 4), { kind: "missing" })
  assert.deepEqual(resolve(q, running, 0), { kind: "missing" })
  // With nothing running, the queue starts at #1.
  assert.deepEqual(resolve(q, undefined, 1), { kind: "queued", position: 1 })
  assert.deepEqual(resolve(q, undefined, 3), { kind: "missing" })
})

test("describe numbers goals the same way", () => {
  const q = add(emptyQueue(), "create b.txt", 1, "1")
  assert.equal(describe(q, { status: "active", objective: "create a.txt" }), "1. create a.txt (running)\n2. create b.txt (queued)")
  assert.equal(describe(q, { status: "paused", objective: "x" }).split("\n")[0], "1. x (paused)")
  assert.equal(describe(q, undefined), "No goal is running.\n1. create b.txt (queued)")
  assert.equal(describe(emptyQueue(), undefined), "No goal is running.\nQueue is empty.")
})

test("snapshot is plain JSON with no undefined values", () => {
  const q = add(emptyQueue(), "b", 1, "1")
  const none = snapshot(q, { status: "none" })
  assert.equal("running" in none, false)
  assert.deepEqual(none.done, [])
  assert.deepEqual(JSON.parse(JSON.stringify(none)), none)
  const noObjective = snapshot(emptyQueue(), { status: "active", objective: undefined })
  assert.deepEqual(noObjective, { done: [], running: { status: "active", objective: "" }, items: [] })
  const hasUndefined = (value: unknown): boolean =>
    value === undefined || (typeof value === "object" && value !== null && Object.values(value).some(hasUndefined))
  assert.equal(hasUndefined(none), false)
  assert.equal(hasUndefined(snapshot(q, { status: "paused", objective: "a" })), false)
})

test("finished goals are kept for the chain, capped", () => {
  let done = recordDone([], "a", 1)
  done = recordDone(done, "  ", 2)
  assert.deepEqual(done, [{ objective: "a", finishedAt: 1 }])
  for (let i = 0; i < MAX_DONE + 5; i++) done = recordDone(done, `g${i}`, i)
  assert.equal(done.length, MAX_DONE)
  assert.equal(done[done.length - 1].objective, `g${MAX_DONE + 4}`)
  const snap = snapshot(emptyQueue(), { status: "complete", objective: "x", reason: "met" }, done.slice(-1))
  assert.deepEqual(snap.running, { status: "complete", objective: "x", reason: "met" })
  assert.equal(snap.done.length, 1)
})

test("several goals in one prompt", () => {
  assert.deepEqual(split("first goal /goals second goal /goals third goal"), ["first goal", "second goal", "third goal"])
  assert.deepEqual(split("/goals a /goals add b"), ["a", "add b"])
  assert.deepEqual(split("fix src/goals/x.ts"), ["fix src/goals/x.ts"])
  assert.deepEqual(split("one /goals   /goals two"), ["one", "two"])
  assert.deepEqual(split(""), [])
  assert.deepEqual(split("add one"), ["add one"])
})

test("edit renames or rewrites a queued goal", async () => {
  const { edit, MAX_TITLE } = await import("../src/queue.ts")
  let q = add(add(emptyQueue(), "one", 1, "a"), "two", 2, "b")
  q = edit(q, "b", { title: "  Second   goal " })
  assert.equal(q.items[1].title, "Second goal")
  q = edit(q, "b", { objective: " new text " })
  assert.equal(q.items[1].objective, "new text")
  assert.equal(q.items[1].title, "Second goal")
  q = edit(q, "b", { title: "" })
  assert.equal("title" in q.items[1], false)
  assert.equal(edit(q, "a", { title: "x".repeat(500) }).items[0].title?.length, MAX_TITLE)
  assert.throws(() => edit(q, "b", { objective: "  " }), /empty/)
  assert.throws(() => edit(q, "missing", { title: "x" }), /no longer queued/)
})

test("the running goal keeps its title only while its objective is unchanged", async () => {
  const { titleFor } = await import("../src/queue.ts")
  assert.equal(titleFor({ objective: "x", title: "T" }, "x"), "T")
  assert.equal(titleFor({ objective: "x", title: "T" }, "y"), undefined)
  assert.equal(titleFor(undefined, "x"), undefined)
  assert.equal(titleFor({ objective: "x" }, "x"), undefined)
})

test("snapshot carries titles as plain JSON", () => {
  const q = { items: [{ id: "a", objective: "one", addedAt: 1, title: "One" }, { id: "b", objective: "two", addedAt: 2 }] }
  const s = snapshot(q, { status: "active", objective: "run" }, [{ objective: "old", finishedAt: 0, title: "Old" }], {
    objective: "run",
    title: "Run",
  })
  assert.equal(s.running?.title, "Run")
  assert.equal(s.items[0].title, "One")
  assert.equal("title" in s.items[1], false)
  assert.equal(s.done[0].title, "Old")
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s)
  assert.equal("title" in snapshot(q, { status: "active", objective: "other" }, [], { objective: "run", title: "Run" }).running!, false)
})

test("recordDone keeps the title", () => {
  assert.equal(recordDone([], "x", 1, "T")[0].title, "T")
  assert.equal("title" in recordDone([], "x", 1)[0], false)
})

test("a goal keeps its id from queued to running to done", () => {
  const current = { id: "g7", objective: "run" }
  assert.equal(idFor(current, "run"), "g7")
  // A goal the user replaced with plain /goal is not the one the queue started.
  assert.equal(idFor(current, "other"), undefined)
  assert.equal(idFor({ objective: "run" }, "run"), undefined)
  const s = snapshot(emptyQueue(), { status: "active", objective: "run" }, [{ objective: "old", finishedAt: 0, id: "g6" }], current)
  assert.equal(s.running?.id, "g7")
  assert.equal(s.done[0].id, "g6")
  assert.equal("id" in snapshot(emptyQueue(), { status: "active", objective: "x" }, [], current).running!, false)
  assert.equal(recordDone([], "x", 1, undefined, "g7")[0].id, "g7")
  assert.equal("id" in recordDone([], "x", 1)[0], false)
})
