// What the TUI shows, worked out from the queue, without drawing anything.
//
// src/tui.tsx draws these values; src/style.ts decides symbols, words and
// colours. Everything here is plain data, so test/view.test.ts can pin the
// behaviour down and a restyle can't quietly change it.

import { SYMBOL, WORDS, type Tone } from "./style.ts"

// What the server's `list` RPC returns (see Snapshot in src/queue.ts).
export type State = {
  done?: { objective: string; title?: string; id?: string }[]
  running?: { status: string; objective?: string; reason?: string; title?: string; id?: string }
  items: { id: string; objective: string; title?: string }[]
}

// One link of the chain: finished goals (no number), then the running goal
// (#1) and the queued ones, numbered the way /goals numbers them. A goal keeps
// its id from queued to running to done, so the cursor and an open page stay
// on it while the chain moves on. Only a goal set with plain /goal has none,
// and gets one from its place instead.
export type Row = {
  kind: "done" | "running" | "queued"
  id: string
  number?: number
  title: string
  objective: string
  status: string
  reason?: string
}

// ---- Titles ---------------------------------------------------------------

// Counters people write into objectives, such as "(1 of 5)" or "[2/5]". The
// chain already shows the order, so titles leave them out.
const COUNTER = /\s*[([]\s*\d+\s*(?:of|\/)\s*\d+\s*[)\]]/gi

// A goal's automatic title: the first line of its objective, without counters.
export function autoTitle(objective: string): string {
  const line = objective.split("\n").find((l) => l.trim()) ?? ""
  return line.replace(COUNTER, "").replace(/\s+/g, " ").replace(/\s+([:.,;])/g, "$1").trim()
}

export const titleOf = (goal: { objective?: string; title?: string }) => goal.title?.trim() || autoTitle(goal.objective ?? "")

// Fit text on one line of `width` columns, cut at a whole word when one is
// near the end, with an ellipsis. width <= 0 means unknown: no cut.
export function fit(text: string, width: number): string {
  const chars = [...text]
  if (width <= 0 || chars.length <= width) return text
  if (width === 1) return SYMBOL.ellipsis
  const cut = chars.slice(0, width - 1).join("")
  const space = cut.lastIndexOf(" ")
  const head = space >= Math.floor(width * 0.6) ? cut.slice(0, space) : cut
  return `${head.trimEnd()}${SYMBOL.ellipsis}`
}

// ---- The chain ------------------------------------------------------------

export function chain(state: State | undefined): Row[] {
  if (!state) return []
  const rows: Row[] = (state.done ?? []).map((item, i) => ({
    kind: "done",
    id: item.id ?? `done-${i}`,
    title: titleOf(item),
    objective: item.objective,
    status: "done",
  }))
  const offset = state.running ? 2 : 1
  if (state.running) {
    const objective = state.running.objective ?? ""
    const row: Row = { kind: "running", id: state.running.id ?? "running", number: 1, title: titleOf(state.running), objective, status: state.running.status }
    if (state.running.reason) row.reason = state.running.reason
    rows.push(row)
  }
  state.items.forEach((item, i) =>
    rows.push({ kind: "queued", id: item.id, number: i + offset, title: titleOf(item), objective: item.objective, status: "queued" }),
  )
  return rows
}

// Where the cursor goes when the chain changes: it stays on the goal it was on
// (found by id), so a key never lands on the goal that slid into its place.
// If that goal is gone (deleted), it stays at the same place in the list.
export function follow(rows: Row[], id: string | undefined, index: number) {
  const found = id === undefined ? -1 : rows.findIndex((row) => row.id === id)
  if (found >= 0) return found
  return Math.max(0, Math.min(index, rows.length - 1))
}

// Every row can be selected, finished goals too (to read them).
export function moveCursor(index: number, by: number, length: number) {
  return Math.max(0, Math.min(length - 1, Math.min(index, length - 1) + by))
}

export function selected(rows: Row[], cursor: number): Row | undefined {
  return rows.length ? rows[Math.max(0, Math.min(cursor, rows.length - 1))] : undefined
}

// Where the cursor starts: the running goal, else the first queued, else the last.
export function startCursor(rows: Row[]): number {
  const running = rows.findIndex((row) => row.kind === "running")
  if (running >= 0) return running
  const queued = rows.findIndex((row) => row.kind === "queued")
  return queued >= 0 ? queued : Math.max(0, rows.length - 1)
}

// What can be done to a goal. Finished goals are read only.
export function actions(row: Row | undefined) {
  const met = row?.kind === "running" && row.status === "complete"
  return {
    rename: !!row && row.kind !== "done",
    objective: !!row && (row.kind === "queued" || (row.kind === "running" && !met)),
    delete: !!row && row.kind !== "done",
  }
}

export const label = (status: string) => WORDS.status[status] ?? status

export function tone(row: Row, isSelected: boolean): Tone {
  if (isSelected) return "selected"
  if (row.kind === "done") return "done"
  if (row.kind === "running" && row.status === "paused") return "paused"
  if (row.kind === "running" && row.status === "complete") return "finished"
  if (row.kind === "running") return "running"
  return "queued"
}

// The three columns of a row: marker, numbered title, status.
// A met goal reads as done even before the next one replaces it.
export const symbol = (row: Row) => (row.kind === "running" && row.status === "complete" ? SYMBOL.done : SYMBOL[row.kind])
export const marker = (row: Row, isSelected: boolean) => `${isSelected ? `${SYMBOL.cursor} ` : "  "}${symbol(row)} `
export const numbered = (row: Row) => `${row.number ? `${row.number}. ` : ""}${row.title}`
export const status = (row: Row) => `  ${label(row.status)}`
export const connector = () => `  ${SYMBOL.link}`

// ---- Chain state: footer badge and sidebar header ---------------------------

export type Phase = "active" | "paused" | "met"

// A chain exists once goals were queued or finished through it. It stays,
// met or not, until the user clears it.
export const inChain = (state: State | undefined) => !!state && (state.done?.length ?? 0) + state.items.length > 0

export function phase(state: State): Phase {
  const running = state.running
  if (running?.status === "paused") return "paused"
  if (running?.status === "active") return "active"
  return state.items.length > 0 ? "active" : "met"
}

export function counts(state: State) {
  const finished = state.done?.length ?? 0
  const done = finished + (state.running?.status === "complete" ? 1 : 0)
  const total = finished + (state.running ? 1 : 0) + state.items.length
  return { done, total }
}

const PHASE_TONE: Record<Phase, Tone> = { active: "hint", paused: "paused", met: "done" }

// Under the prompt, beside OpenCode's own "◎ goal".
export function badge(state: State | undefined): { text: string; tone: Tone } | undefined {
  if (!state || !inChain(state)) return undefined
  const { done, total } = counts(state)
  const p = phase(state)
  return { text: WORDS.footer(WORDS.phase[p], done, total), tone: PHASE_TONE[p] }
}

// Kept for the old name used by the tests and the preview.
export const progress = (state: State | undefined) => badge(state)?.text

// The sidebar: the chain in one line per goal. Hidden with nothing to show.
export type SidebarView = { title: string; count?: { text: string; tone: Tone }; lines: { id: string; mark: string; text: string; tone: Tone }[] }

export function sidebar(state: State | undefined): SidebarView | undefined {
  const rows = chain(state)
  if (!state || rows.length === 0) return undefined
  let count: SidebarView["count"]
  if (inChain(state)) {
    const { done, total } = counts(state)
    const p = phase(state)
    count = { text: WORDS.sidebarCount(WORDS.phase[p], done, total), tone: PHASE_TONE[p] }
  }
  return { title: WORDS.title, count, lines: rows.map((row) => ({ id: row.id, mark: `${symbol(row)} `, text: row.title, tone: tone(row, false) })) }
}

// ---- Keys -----------------------------------------------------------------

export type Keys = { open: boolean; delete: boolean; pause: "pause" | "resume" | undefined; stop: "stop" | "clear" | undefined }

export function keys(state: State | undefined, row: Row | undefined): Keys {
  const running = state?.running
  const active = running !== undefined && running.status !== "complete"
  const queued = (state?.items.length ?? 0) > 0
  return {
    open: row !== undefined,
    delete: actions(row).delete,
    pause: active ? (running!.status === "paused" ? "resume" : "pause") : undefined,
    // A met chain has nothing left to stop, only to clear.
    stop: active || queued ? "stop" : running !== undefined || (state?.done?.length ?? 0) > 0 ? "clear" : undefined,
  }
}

export function hints(available: Keys) {
  const parts = [WORDS.keys.select]
  if (available.open) parts.push(WORDS.keys.open)
  parts.push(WORDS.keys.add)
  if (available.delete) parts.push(WORDS.keys.delete)
  if (available.pause) parts.push(WORDS.keys[available.pause])
  if (available.stop) parts.push(WORDS.keys[available.stop])
  return parts.join(SYMBOL.separator)
}

// ---- Detail page ----------------------------------------------------------

export function detail(row: Row) {
  const can = actions(row)
  const menu: string[] = []
  if (can.rename) menu.push(WORDS.actions.rename)
  if (can.objective) menu.push(WORDS.actions.objective)
  if (can.delete) menu.push(WORDS.actions.delete)
  return {
    back: SYMBOL.back,
    heading: numbered(row),
    status: label(row.status),
    body: row.objective,
    reason: row.kind === "running" ? row.reason : undefined,
    menu,
    hints: [WORDS.keys.back, WORDS.keys.close].join(SYMBOL.separator),
  }
}

// ---- Notices ----------------------------------------------------------------

export const controlMessage = (action: "pause" | "resume" | "stop" | "clear") =>
  action === "stop"
    ? WORDS.toast.stopped
    : action === "clear"
      ? WORDS.toast.cleared
      : action === "pause"
        ? WORDS.toast.paused
        : WORDS.toast.resumed

export const deleteMessage = (row: Row) => (row.kind === "running" ? WORDS.toast.deletedRunning : WORDS.toast.deleted)

// "/goals" alone, or "/goals list", opens the window instead of running anything.
export const opensWindow = (parts: string[]) =>
  parts.length === 0 || (parts.length === 1 && (parts[0] === "list" || parts[0] === "status"))

// ---- Plain-text previews ----------------------------------------------------

// The window as plain text, the way tui.tsx lays it out, `width` columns wide.
// Used by the tests and by `npm run preview`; it is not what OpenCode draws.
export function outline(state: State | undefined, cursor?: number, width = 60): string[] {
  const rows = chain(state)
  const at = cursor ?? startCursor(rows)
  const current = selected(rows, at)
  const lines = [pad(WORDS.title, WORDS.close, width), ""]
  if (rows.length === 0) lines.push(WORDS.empty)
  rows.forEach((row, i) => {
    const left = marker(row, current?.id === row.id)
    const right = status(row)
    lines.push(pad(`${left}${fit(numbered(row), width - left.length - right.length)}`, right.trimStart(), width))
    if (i < rows.length - 1) lines.push(connector())
  })
  lines.push("", hints(keys(state, current)))
  return lines
}

export function detailOutline(row: Row, width = 60): string[] {
  const view = detail(row)
  const lines = [pad(`${view.back} ${fit(view.heading, width - view.status.length - 4)}`, view.status, width), ""]
  lines.push(...wrap(view.body, width))
  if (view.reason) lines.push("", ...wrap(view.reason, width))
  if (view.menu.length) lines.push("", ...view.menu.map((item) => `  ${item}`))
  lines.push("", view.hints)
  return lines
}

function pad(left: string, right: string, width: number) {
  return `${left}${" ".repeat(Math.max(2, width - [...left].length - [...right].length))}${right}`
}

function wrap(text: string, width: number): string[] {
  const out: string[] = []
  for (const paragraph of text.split("\n")) {
    let line = ""
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && line.length + 1 + word.length > width) {
        out.push(line)
        line = word
      } else line = line ? `${line} ${word}` : word
    }
    out.push(line)
  }
  return out
}
