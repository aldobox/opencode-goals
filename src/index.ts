// opencode-goals: a numbered goal queue on top of OpenCode's native /goal.
// The ids below keep the old name on purpose: queues are stored under them.
//
// The native goal still does all the work (continuing, reviewing, pausing).
// This plugin only keeps a list of goals waiting their turn and, when the
// running goal is met or cleared, sends "/goal <next objective>" for you.

import { Plugin } from "@opencode/plugin"
import { MultiGoal, NativeGoal } from "./rpc.ts"
import * as Q from "./queue.ts"

const PREFIX = "queue:"
const KEY = (sessionID: string) => `${PREFIX}${sessionID}`
// Finished goals, kept apart so an empty queue (whose key is removed) keeps them.
const DONE_KEY = (sessionID: string) => `done:${sessionID}`
// The goal this queue last started, so the running goal keeps its title.
const CURRENT_KEY = (sessionID: string) => `current:${sessionID}`
// Backup check for sessions with a waiting queue, in case the native
// "changed" event doesn't reach this plugin.
const POLL_MS = 5000
const COOLDOWN_MS = 30_000

type Native = { status: Q.NativeStatus; objective?: string; reason?: string }

export default Plugin.define({
  id: "opencode.multi-goal",
  async setup(ctx: any) {
    const abort = new AbortController()
    const busy = new Set<string>() // one start at a time per session
    const waiting = new Set<string>() // sessions with a non-empty queue
    const seen = new Map<string, Native>() // last native state from events
    const lastStart = new Map<string, number>()
    const owners = new Map<string, boolean>() // sessionID -> belongs to this plugin instance

    // OpenCode runs one copy of this plugin per location (project folder), but
    // plugin storage is shared, so every copy sees every queue. Only the copy
    // in the session's own location moves its queue, so two copies can never
    // both start the next goal.
    async function mine(sessionID: string): Promise<boolean> {
      const known = owners.get(sessionID)
      if (known !== undefined) return known
      try {
        const session = (await ctx.session.get({ sessionID })) as { location?: { directory?: string } } | undefined
        const directory = session?.location?.directory
        const here = ctx.location?.directory
        const yes = !directory || !here || directory === here
        owners.set(sessionID, yes)
        return yes
      } catch {
        return false
      }
    }

    // Find every session with a waiting queue, including ones another copy of
    // the plugin (or a previous run) saved.
    async function scan() {
      const found = new Set<string>()
      let after: string | undefined
      do {
        const page = await ctx.storage.scan({ prefix: PREFIX, after, limit: 100 })
        for (const entry of page?.entries ?? []) {
          const key = String(entry?.key ?? "")
          if (key.startsWith(PREFIX)) found.add(key.slice(PREFIX.length))
        }
        after = page?.next
      } while (after)
      waiting.clear()
      for (const id of found) waiting.add(id)
    }

    async function load(sessionID: string): Promise<Q.Queue> {
      const stored = (await ctx.storage.get(KEY(sessionID))) as Q.Queue | undefined
      return stored && Array.isArray(stored.items) ? stored : Q.emptyQueue()
    }

    async function save(sessionID: string, queue: Q.Queue) {
      if (queue.items.length === 0) {
        waiting.delete(sessionID)
        await ctx.storage.remove(KEY(sessionID))
      } else {
        waiting.add(sessionID)
        await ctx.storage.set(KEY(sessionID), queue)
      }
      await registration?.events.emit("changed", { sessionID, count: queue.items.length })
    }

    // fresh: false when the RPC couldn't be reached and the answer is a guess.
    async function nativeGoal(sessionID: string): Promise<Native & { fresh: boolean }> {
      try {
        const goal = (await ctx.rpc(NativeGoal).get({ sessionID })) as { objective?: string; reason?: string } | null | undefined
        const native = { status: Q.normaliseStatus(goal), objective: goal?.objective ?? undefined, reason: goal?.reason ?? undefined }
        seen.set(sessionID, native)
        return { ...native, fresh: true }
      } catch {
        // Not reachable: fall back to the last event we saw.
        return { ...(seen.get(sessionID) ?? { status: "none" }), fresh: false }
      }
    }

    function goal(sessionID: string, text: string) {
      return ctx.session.command({ sessionID, name: "goal", text })
    }

    // Start the next queued goal if the native goal is finished or gone.
    // The native state is always read again here, so a stale hint (an old
    // event, or a clear that another path already acted on) can't start a
    // second goal. `hint` is used only when the native goal can't be read.
    async function advance(sessionID: string, hint?: Q.NativeStatus) {
      if (busy.has(sessionID)) return
      if (!(await mine(sessionID))) return
      busy.add(sessionID)
      try {
        const native = await nativeGoal(sessionID)
        const status = native.fresh ? native.status : (hint ?? native.status)
        // Guessing: never start two goals within 30 seconds, so a misread state
        // can't start goals in a loop.
        if (!native.fresh && Date.now() - (lastStart.get(sessionID) ?? 0) < COOLDOWN_MS) return
        const current = await load(sessionID)
        const { queue, action } = Q.nextAction(current, status)
        if (action.type !== "start") return
        // Take the item off the queue first: if anything below fails, the worst
        // case is a goal that didn't start, never one that starts twice.
        await save(sessionID, queue)
        // The goal being replaced was met: keep it at the top of the chain.
        if (status === "complete" && native.objective) {
          const finished = await loadCurrent(sessionID)
          const title = Q.titleFor(finished, native.objective)
          const id = Q.idFor(finished, native.objective)
          await saveDone(sessionID, Q.recordDone(await loadDone(sessionID), native.objective, Date.now(), title, id)).catch(() => {})
        }
        try {
          await saveCurrent(sessionID, { id: action.item.id, objective: action.item.objective, title: action.item.title })
          // A completed native goal can be replaced directly by a new /goal.
          await goal(sessionID, action.item.objective)
          seen.set(sessionID, { status: "active", objective: action.item.objective })
          lastStart.set(sessionID, Date.now())
        } catch {
          // The goal didn't start: put it back at the front for the next check.
          const latest = await load(sessionID)
          await save(sessionID, { items: [action.item, ...latest.items.filter((item) => item.id !== action.item.id)] })
        }
      } finally {
        busy.delete(sessionID)
      }
    }

    async function loadDone(sessionID: string): Promise<Q.DoneItem[]> {
      const stored = (await ctx.storage.get(DONE_KEY(sessionID))) as Q.DoneItem[] | undefined
      return Array.isArray(stored) ? stored : []
    }

    async function saveDone(sessionID: string, done: Q.DoneItem[]) {
      if (done.length === 0) await ctx.storage.remove(DONE_KEY(sessionID))
      else await ctx.storage.set(DONE_KEY(sessionID), done as any)
    }

    async function loadCurrent(sessionID: string): Promise<Q.Current | undefined> {
      const stored = (await ctx.storage.get(CURRENT_KEY(sessionID))) as Q.Current | undefined
      return stored && typeof stored.objective === "string" ? stored : undefined
    }

    async function saveCurrent(sessionID: string, current: Q.Current | undefined) {
      if (!current) return ctx.storage.remove(CURRENT_KEY(sessionID))
      const value: Q.Current = { objective: current.objective }
      if (current.title) value.title = current.title
      if (current.id) value.id = current.id
      await ctx.storage.set(CURRENT_KEY(sessionID), value as any)
    }

    async function list(sessionID: string) {
      const [queue, native, done, current] = await Promise.all([
        load(sessionID),
        nativeGoal(sessionID),
        loadDone(sessionID),
        loadCurrent(sessionID),
      ])
      return Q.snapshot(queue, native, done, current)
    }

    // Rename a goal or change its objective. id "running" is the native goal:
    // a new objective replaces it with /goal, which restarts it.
    async function editGoal(sessionID: string, id: string, change: { objective?: string; title?: string }) {
      const queue = await load(sessionID)
      const before = await loadCurrent(sessionID)
      // A queued goal that started while its page was open is now the running goal.
      const started = id !== "running" && !queue.items.some((item) => item.id === id) && before?.id === id
      if (id !== "running" && !started) {
        await save(sessionID, Q.edit(queue, id, change))
        return list(sessionID)
      }
      const native = await nativeGoal(sessionID)
      if (native.status === "none" || !native.objective) throw new Error("No goal is running.")
      if (started && native.objective !== before?.objective) throw new Error("That goal is no longer queued.")
      // Changing its objective now would restart it without the confirmation
      // the TUI asks for a running goal.
      if (started && change.objective !== undefined && change.objective.trim() !== native.objective)
        throw new Error("That goal has just started. Open it again to change its objective.")
      const next = Q.withChange({ objective: native.objective, title: Q.titleFor(before, native.objective) }, change)
      await saveCurrent(sessionID, { ...next, id: before?.id })
      if (next.objective !== native.objective) {
        await goal(sessionID, next.objective)
        seen.set(sessionID, { status: "active", objective: next.objective })
      }
      await registration?.events.emit("changed", { sessionID })
      return list(sessionID)
    }

    async function addGoal(sessionID: string, objective: string) {
      await save(sessionID, Q.add(await load(sessionID), objective))
      await advance(sessionID)
      return list(sessionID)
    }

    async function control(sessionID: string, action: string) {
      switch (action) {
        case "pause":
        case "resume":
          // A paused native goal never moves the queue, so this holds everything.
          await goal(sessionID, action)
          break
        case "clear":
          // Delete the running goal; the next queued one starts. The goal's
          // "changed" event usually gets there first; advance() re-reads the
          // native goal, so this second call never starts another one.
          await goal(sessionID, "clear")
          await advance(sessionID, "none")
          break
        case "stop": {
          // Also clears a finished chain: with no native goal left there is
          // nothing to send to /goal.
          await save(sessionID, Q.emptyQueue())
          await saveDone(sessionID, [])
          await saveCurrent(sessionID, undefined)
          const native = await nativeGoal(sessionID)
          if (native.status !== "none") await goal(sessionID, "clear")
          await registration?.events.emit("changed", { sessionID })
          break
        }
        default:
          throw new Error(`Unknown action: ${action}`)
      }
      return list(sessionID)
    }

    const registration = await ctx.rpc.register(MultiGoal, {
      list: ({ sessionID }: any) => list(sessionID),
      add: ({ sessionID, objective }: any) => addGoal(sessionID, objective),
      remove: async ({ sessionID, id }: any) => {
        await save(sessionID, Q.removeById(await load(sessionID), id).queue)
        return list(sessionID)
      },
      control: ({ sessionID, action }: any) => control(sessionID, action),
      edit: ({ sessionID, id, objective, title }: any) =>
        editGoal(sessionID, String(id), {
          ...(typeof objective === "string" ? { objective } : {}),
          ...(typeof title === "string" ? { title } : {}),
        }),
      command: async ({ sessionID, text }: any) => {
        const message = await reply(sessionID, String(text ?? ""))
        return { message, ...(await list(sessionID)) }
      },
    })

    async function reply(sessionID: string, text: string): Promise<string> {
      try {
        return await run(sessionID, Q.parse(text))
      } catch (error) {
        return error instanceof Error ? error.message : String(error)
      }
    }

    // "/goals" itself is a TUI command (see tui.tsx): it shows the queue
    // window and notices, and calls the "command" RPC above. There is no
    // server-side "/goals" command, so it isn't listed twice.

    async function run(sessionID: string, parsed: Q.Parsed): Promise<string> {
      switch (parsed.kind) {
        case "add": {
          const before = await load(sessionID)
          const queue = Q.add(before, parsed.objective)
          const id = queue.items[queue.items.length - 1].id
          await save(sessionID, queue)
          await advance(sessionID)
          const state = await list(sessionID)
          const index = state.items.findIndex((item) => item.id === id)
          return index >= 0
            ? `Queued as #${index + Q.firstQueued(state.running)}: ${parsed.objective.trim()}`
            : `Started: ${parsed.objective.trim()}`
        }
        case "remove": {
          const state = await list(sessionID)
          const target = Q.resolve({ items: state.items }, state.running, parsed.position)
          if (target.kind === "missing") return `There is no goal #${parsed.position}. Use /goals to see the numbers.`
          if (target.kind === "running") {
            // Same as deleting it in the queue window: the next goal starts.
            await control(sessionID, "clear")
            return `Removed the running goal: ${state.running?.objective ?? ""}`.trim()
          }
          const { queue, removed } = Q.removeAt(await load(sessionID), target.position)
          await save(sessionID, queue)
          return `Removed: ${removed?.objective ?? ""}`
        }
        case "move": {
          const state = await list(sessionID)
          const from = Q.resolve({ items: state.items }, state.running, parsed.from)
          const to = Q.resolve({ items: state.items }, state.running, parsed.to)
          if (from.kind === "running" || to.kind === "running")
            return "The running goal (#1) can't be moved. Use /goals remove 1 or /goal clear to move on to the next one."
          if (from.kind === "missing" || to.kind === "missing")
            return "Both numbers must be queued goals. Use /goals to see the numbers."
          await save(sessionID, Q.move(await load(sessionID), from.position, to.position))
          return Q.describe(await load(sessionID), state.running)
        }
        case "clear":
          await save(sessionID, Q.emptyQueue())
          return "Queue emptied. The running goal keeps going."
        case "stop":
          await control(sessionID, "stop")
          return "Queue emptied and the running goal cleared."
        case "help":
          return Q.USAGE
        default:
          return Q.describe(await load(sessionID), await nativeGoal(sessionID))
      }
    }

    // Pick up queues left by a previous run.
    await scan().catch(() => {})

    // Follow the native goal. RPC events arrive prefixed with "rpc.<id>.".
    ;(async () => {
      for await (const event of ctx.event.subscribe({ signal: abort.signal })) {
        const e = event as any
        const data = e?.data ?? e?.properties
        if (e?.type === "rpc.opencode.goal.changed" && data?.sessionID) {
          const status = Q.normaliseStatus(data.goal)
          seen.set(data.sessionID, { status, objective: data.goal?.objective })
          if (status === "complete" || status === "none") void advance(data.sessionID, status)
        }
        if (e?.type === "session.deleted") {
          const id = data?.sessionID ?? data?.info?.id
          if (id) {
            waiting.delete(id)
            seen.delete(id)
            owners.delete(id)
            await ctx.storage.remove(KEY(id))
            await ctx.storage.remove(DONE_KEY(id))
            await ctx.storage.remove(CURRENT_KEY(id))
          }
        }
      }
    })().catch(() => {})

    const timer = setInterval(() => {
      void scan()
        .catch(() => {})
        .then(() => {
          for (const sessionID of waiting) void advance(sessionID)
        })
    }, POLL_MS)

    return () => {
      clearInterval(timer)
      abort.abort()
    }
  },
})
