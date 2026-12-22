// Pure queue logic. No OpenCode imports, so it can be tested on its own.

export type QueueItem = {
  id: string
  objective: string
  addedAt: number
  // Set when the user renames the goal; otherwise the TUI derives a title
  // from the objective (see autoTitle in src/view.ts).
  title?: string
}

export const MAX_TITLE = 200

export type Queue = {
  items: QueueItem[]
}

// What we need to know about the native goal. Native status strings are
// normalised to lower case because the exact casing is not documented.
export type NativeStatus = "none" | "active" | "paused" | "complete"

export type Action =
  | { type: "none" }
  | { type: "start"; item: QueueItem }

export const MAX_OBJECTIVE = 4000
export const MAX_QUEUE = 50

export function emptyQueue(): Queue {
  return { items: [] }
}

export function normaliseStatus(goal: unknown): NativeStatus {
  if (!goal || typeof goal !== "object") return "none"
  // Accept either the goal itself or a wrapper such as { goal: {...} }.
  const inner = (goal as { goal?: unknown }).goal
  if (inner !== undefined && (goal as { status?: unknown }).status === undefined) return normaliseStatus(inner)
  const raw = String((goal as { status?: unknown }).status ?? "").toLowerCase()
  if (raw.includes("complete") || raw === "done" || raw === "met") return "complete"
  if (raw.includes("pause") || raw.includes("block")) return "paused"
  if (raw.includes("active") || raw === "running") return "active"
  return "none"
}

export function add(queue: Queue, objective: string, now = Date.now(), id = makeId(now)): Queue {
  const text = objective.trim()
  if (!text) throw new Error("The objective is empty.")
  if (text.length > MAX_OBJECTIVE) throw new Error(`The objective is longer than ${MAX_OBJECTIVE} characters.`)
  if (queue.items.length >= MAX_QUEUE) throw new Error(`The queue is full (${MAX_QUEUE} goals).`)
  return { items: [...queue.items, { id, objective: text, addedAt: now }] }
}

// Remove by 1-based position in the queued list (not counting the active goal).
export function removeAt(queue: Queue, position: number): { queue: Queue; removed?: QueueItem } {
  const index = position - 1
  if (!Number.isInteger(position) || index < 0 || index >= queue.items.length) return { queue }
  const items = [...queue.items]
  const [removed] = items.splice(index, 1)
  return { queue: { items }, removed }
}

export function removeById(queue: Queue, id: string): { queue: Queue; removed?: QueueItem } {
  const index = queue.items.findIndex((item) => item.id === id)
  if (index < 0) return { queue }
  return removeAt(queue, index + 1)
}

// Move an item from one 1-based position to another.
export function move(queue: Queue, from: number, to: number): Queue {
  const items = [...queue.items]
  if (from < 1 || from > items.length || to < 1 || to > items.length) return queue
  const [item] = items.splice(from - 1, 1)
  items.splice(to - 1, 0, item)
  return { items }
}

// Decide what to do when the native goal changes or a goal is added.
// Only a finished or cleared native goal moves the queue on. Paused and
// blocked goals hold the whole queue, which is what "pause everything" means.
export function nextAction(queue: Queue, status: NativeStatus): { queue: Queue; action: Action } {
  if (status === "active" || status === "paused") return { queue, action: { type: "none" } }
  if (queue.items.length === 0) return { queue, action: { type: "none" } }
  const [item, ...rest] = queue.items
  return { queue: { items: rest }, action: { type: "start", item } }
}

// Change a queued goal's objective or title. An empty title removes it, so
// the goal goes back to its automatic title.
export function edit(queue: Queue, id: string, change: { objective?: string; title?: string }): Queue {
  const index = queue.items.findIndex((item) => item.id === id)
  if (index < 0) throw new Error("That goal is no longer queued.")
  const item = withChange(queue.items[index], change)
  const items = [...queue.items]
  items[index] = item
  return { items }
}

export function withChange<T extends { objective: string; title?: string }>(item: T, change: { objective?: string; title?: string }): T {
  const next = { ...item }
  if (change.objective !== undefined) {
    const text = change.objective.trim()
    if (!text) throw new Error("The objective is empty.")
    if (text.length > MAX_OBJECTIVE) throw new Error(`The objective is longer than ${MAX_OBJECTIVE} characters.`)
    next.objective = text
  }
  if (change.title !== undefined) {
    const title = change.title.trim().replace(/\s+/g, " ").slice(0, MAX_TITLE)
    if (title) next.title = title
    else delete next.title
  }
  return next
}

function makeId(now: number): string {
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

// Several goals in one prompt: "/goals A /goals B /goals C" arrives as
// "A /goals B /goals C". Each part is run on its own, in order, so A starts
// (or queues) first and B and C queue behind it. "/goals" only splits where it
// starts a word, so a path such as src/goals/x stays inside its objective.
export function split(input: string): string[] {
  return input
    .split(/(?:^|\s)\/goals(?=\s|$)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

// Parse the text after "/goals".
export type Parsed =
  | { kind: "list" }
  | { kind: "add"; objective: string }
  | { kind: "remove"; position: number }
  | { kind: "move"; from: number; to: number }
  | { kind: "clear" }
  | { kind: "stop" }
  | { kind: "help" }

export function parse(input: string): Parsed {
  const text = unquote(input.trim())
  if (!text || text === "list" || text === "status") return { kind: "list" }
  const [head, ...restParts] = text.split(/\s+/)
  const rest = text.slice(head.length).trim()
  switch (head.toLowerCase()) {
    case "add":
      return rest ? { kind: "add", objective: unquote(rest) } : { kind: "help" }
    case "remove":
    case "rm":
    case "delete": {
      const position = Number(restParts[0])
      return Number.isInteger(position) ? { kind: "remove", position } : { kind: "help" }
    }
    case "move": {
      const from = Number(restParts[0])
      const to = Number(restParts[1])
      return Number.isInteger(from) && Number.isInteger(to) ? { kind: "move", from, to } : { kind: "help" }
    }
    case "clear":
      return { kind: "clear" }
    case "stop":
      return { kind: "stop" }
    case "help":
      return { kind: "help" }
    default:
      // Anything else is treated as a new goal, so "/goals fix the tests" works too.
      return { kind: "add", objective: text }
  }
}

function unquote(text: string): string {
  const match = /^(["'])([\s\S]*)\1$/.exec(text)
  return match ? match[2] : text
}

export const USAGE = [
  "/goals                        open the goal chain window",
  "/goals <objective>            add a goal (starts now if nothing is running)",
  "/goals A /goals B /goals C    add several goals in one prompt, in order",
  "/goals remove <n>             remove goal n (#1 is the running goal)",
  "/goals move <from> <to>       reorder the queued goals",
  "/goals clear                  empty the queue (the running goal keeps going)",
  "/goals stop                   empty the queue and clear the running goal",
  "/goal pause | resume | clear  still work as usual",
].join("\n")

// Goals are numbered the way /goals shows them: the native goal, if there is
// one, is #1 and queued goals follow from #2. With no native goal the queue
// starts at #1.
export function firstQueued(running?: { status: NativeStatus }): number {
  return running && running.status !== "none" ? 2 : 1
}

export type Target = { kind: "running" } | { kind: "queued"; position: number } | { kind: "missing" }

// Turn a number from /goals into the running goal or a 1-based queue position.
export function resolve(queue: Queue, running: { status: NativeStatus } | undefined, n: number): Target {
  const first = firstQueued(running)
  if (!Number.isInteger(n) || n < 1) return { kind: "missing" }
  if (first === 2 && n === 1) return { kind: "running" }
  const position = n - first + 1
  return position >= 1 && position <= queue.items.length ? { kind: "queued", position } : { kind: "missing" }
}

const LABEL: Record<NativeStatus, string> = { none: "", active: "running", paused: "paused", complete: "done" }

export function describe(queue: Queue, running?: { objective?: string; status: NativeStatus }): string {
  const lines: string[] = []
  const first = firstQueued(running)
  if (running && running.status !== "none") {
    lines.push(`1. ${running.objective ?? "(unknown objective)"} (${LABEL[running.status]})`)
  } else {
    lines.push("No goal is running.")
  }
  if (queue.items.length === 0) {
    lines.push(first === 2 ? "Nothing queued." : "Queue is empty.")
  } else {
    queue.items.forEach((item, i) => lines.push(`${i + first}. ${item.objective} (queued)`))
  }
  return lines.join("\n")
}

// What the RPC returns for a session. RPC output must be plain JSON: OpenCode
// rejects a key whose value is undefined ("Expected JSON value"), so keys are
// left out instead. That used to fail every call for a session with no goal.
export type Snapshot = {
  done: DoneItem[]
  running?: { status: Exclude<NativeStatus, "none">; objective: string; reason?: string; title?: string; id?: string }
  items: QueueItem[]
}

// The goal this queue last started (or the user renamed while it ran), so the
// running goal keeps its title. It applies only while the native goal still
// has the same objective: a goal the user set with /goal gets no title.
export type Current = { objective: string; title?: string; id?: string }

export function titleFor(current: Current | undefined, objective: string | null | undefined): string | undefined {
  return current?.title && objective && current.objective === objective ? current.title : undefined
}

// The queue id of the running goal, so the TUI can follow one goal while the
// chain moves on. None for a goal the user set with /goal.
export function idFor(current: Current | undefined, objective: string | null | undefined): string | undefined {
  return current?.id && objective && current.objective === objective ? current.id : undefined
}

export function snapshot(
  queue: Queue,
  native: { status: NativeStatus; objective?: string | null; reason?: string | null },
  done: DoneItem[] = [],
  current?: Current,
): Snapshot {
  const items = queue.items.map((item) => {
    const copy: QueueItem = { id: item.id, objective: item.objective, addedAt: item.addedAt }
    if (item.title) copy.title = item.title
    return copy
  })
  const history = done.map((item) => {
    const copy: DoneItem = { objective: item.objective, finishedAt: item.finishedAt }
    if (item.title) copy.title = item.title
    if (item.id) copy.id = item.id
    return copy
  })
  if (native.status === "none") return { done: history, items }
  const running: NonNullable<Snapshot["running"]> = { status: native.status, objective: native.objective ?? "" }
  if (native.reason) running.reason = native.reason
  const title = titleFor(current, native.objective)
  if (title) running.title = title
  const id = idFor(current, native.objective)
  if (id) running.id = id
  return { done: history, running, items }
}

// Goals this queue finished, oldest first, shown above the running goal in the
// chain. Only goals the native /goal marked met are kept.
export type DoneItem = { objective: string; finishedAt: number; title?: string; id?: string }
export const MAX_DONE = 20

export function recordDone(done: DoneItem[], objective: string, now = Date.now(), title?: string, id?: string): DoneItem[] {
  const text = objective.trim()
  if (!text) return done
  const item: DoneItem = { objective: text, finishedAt: now }
  if (title) item.title = title
  if (id) item.id = id
  return [...done, item].slice(-MAX_DONE)
}
