/** @jsxImportSource @opentui/solid */
// TUI part: "/goals" and a "Goal queue" window (command palette, or ctrl+g),
// and a short list in the sidebar.

import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { createMemo, createResource, createSignal, For, onCleanup, Show } from "solid-js"
import { MultiGoal } from "./rpc.ts"
import { split } from "./queue.ts"

type Item = { id: string; objective: string }
type State = {
  done?: { objective: string }[]
  running?: { status: string; objective?: string; reason?: string }
  items: Item[]
}

// One link of the chain: finished goals (no number), then the running goal
// (#1) and the queued ones, numbered the way /goals numbers them.
type Row = {
  kind: "done" | "running" | "queued"
  id: string
  number?: number
  objective: string
  status: string
  reason?: string
}

function chain(state: State | undefined): Row[] {
  if (!state) return []
  const rows: Row[] = (state.done ?? []).map((item, i) => ({ kind: "done", id: `done-${i}`, objective: item.objective, status: "done" }))
  const offset = state.running ? 2 : 1
  if (state.running)
    rows.push({
      kind: "running",
      id: "running",
      number: 1,
      objective: state.running.objective ?? "",
      status: state.running.status,
      reason: state.running.reason,
    })
  state.items.forEach((item, i) =>
    rows.push({ kind: "queued", id: item.id, number: i + offset, objective: item.objective, status: "queued" }),
  )
  return rows
}

const REFRESH_MS = 3000

const LABEL: Record<string, string> = { active: "running", paused: "paused", complete: "done" }
const label = (status: string) => LABEL[status] ?? status

// A session route is { type: "session", sessionID }.
function currentSession(context: any): string | undefined {
  const route = context.ui.router.current()
  return route?.type === "session" ? route.sessionID : undefined
}

// The plugin's server half runs once per location (project folder). Calls go
// to the session's own location, like OpenCode's built-in goal window does;
// without it they reach the location the TUI was started in.
function at(context: any, sessionID: string) {
  const directory = context.data?.session?.get(sessionID)?.location?.directory
  return directory ? { location: { directory } } : undefined
}

function Sidebar(props: { sessionID?: string }) {
  const context = usePlugin() as any
  const rpc = context.client.rpc(MultiGoal)
  const sessionID = () => props.sessionID ?? currentSession(context)
  const [state, { refetch }] = createResource(sessionID, async (id): Promise<State | undefined> => {
    try {
      return await rpc.list({ sessionID: id }, at(context, id))
    } catch {
      return undefined
    }
  })
  const off = rpc.events.on("changed", () => refetch())
  // Native goal changes are not sent to this plugin's channel, so refresh now and then.
  const timer = setInterval(() => refetch(), REFRESH_MS)
  onCleanup(() => {
    off?.()
    clearInterval(timer)
  })

  const visible = () => {
    const s = state()
    return !!s && (!!s.running || s.items.length > 0)
  }

  return (
    <Show when={visible()}>
      <box flexDirection="column">
        <text>Goal queue</text>
        <Show when={state()?.running}>
          <text>
            1. ◎ {state()!.running!.objective} ({label(state()!.running!.status)})
          </text>
        </Show>
        <For each={state()?.items ?? []}>
          {(item, i) => (
            <text>
              {i() + (state()?.running ? 2 : 1)}. {item.objective}
            </text>
          )}
        </For>
      </box>
    </Show>
  )
}

const MARK: Record<Row["kind"], string> = { done: "✓", running: "◎", queued: "○" }

function rowColor(theme: any, row: Row, selected: boolean) {
  if (selected) return theme?.text?.base
  if (row.kind === "done") return theme?.text?.feedback?.success?.base ?? theme?.text?.muted
  if (row.kind === "running" && row.status === "paused") return theme?.text?.feedback?.warning?.base ?? theme?.text?.base
  if (row.kind === "running" && row.status === "complete") return theme?.text?.feedback?.success?.base ?? theme?.text?.base
  if (row.kind === "running") return theme?.text?.base
  return theme?.text?.muted
}

// The queue as a chain, laid out like OpenCode's own Goal window:
//   ✓ finished goal                    done
//   │
//   ◎ 1. running goal               running
//   │   reviewer's reason
//   │
//   ○ 2. queued goal                 queued
function ChainDialog(props: {
  sessionID: string
  onAdd: () => void
  onControl: (action: "pause" | "resume" | "stop") => void
  onDelete: (row: Row) => void
}) {
  const context = usePlugin() as any
  const theme = context.theme
  const rpc = context.client.rpc(MultiGoal)
  const [state, { refetch }] = createResource(async (): Promise<State | undefined> => {
    try {
      return await rpc.list({ sessionID: props.sessionID }, at(context, props.sessionID))
    } catch {
      return undefined
    }
  })
  const off = rpc.events.on("changed", () => refetch())
  const timer = setInterval(() => refetch(), REFRESH_MS)
  onCleanup(() => {
    off?.()
    clearInterval(timer)
  })

  const rows = createMemo(() => chain(state()))
  const choices = createMemo(() => rows().filter((row) => row.kind !== "done"))
  const [cursor, setCursor] = createSignal(0)
  const current = () => {
    const list = choices()
    return list.length ? list[Math.min(cursor(), list.length - 1)] : undefined
  }
  const move = (by: number) => setCursor((i) => Math.max(0, Math.min(choices().length - 1, Math.min(i, choices().length - 1) + by)))
  const running = () => state()?.running
  const paused = () => running()?.status === "paused"

  context.keymap.layer(() => ({
    mode: "modal",
    priority: 1,
    commands: [
      ...["up", "k"].map((bind) => ({ bind, title: "Previous goal", group: "Goal queue", run: () => move(-1) })),
      ...["down", "j"].map((bind) => ({ bind, title: "Next goal", group: "Goal queue", run: () => move(1) })),
      ...["return", "d"].map((bind) => ({
        bind,
        title: "Delete goal",
        group: "Goal queue",
        enabled: current() !== undefined,
        run: () => {
          const row = current()
          if (row) props.onDelete(row)
          void refetch()
        },
      })),
      { bind: "a", title: "Add goal", group: "Goal queue", run: () => props.onAdd() },
      {
        bind: "p",
        title: "Pause or resume all",
        group: "Goal queue",
        enabled: running() !== undefined && running()!.status !== "complete",
        run: () => props.onControl(paused() ? "resume" : "pause"),
      },
      {
        bind: "s",
        title: "Stop all",
        group: "Goal queue",
        enabled: running() !== undefined || choices().length > 0,
        run: () => props.onControl("stop"),
      },
    ],
  }))

  const status = (row: Row) => (row.kind === "running" ? label(row.status) : row.status)

  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme?.text?.base}>Goal queue</text>
        <text fg={theme?.text?.muted}>esc</text>
      </box>
      <box height={1} />
      <Show
        when={rows().length > 0}
        fallback={<text fg={theme?.text?.muted}>No goals yet. Press a to add one, or use /goals add &lt;objective&gt;.</text>}
      >
        <For each={rows()}>
          {(row, i) => {
            const selected = () => current()?.id === row.id
            return (
              <box flexDirection="column">
                <box flexDirection="row">
                  <text fg={rowColor(theme, row, selected())} flexShrink={0} wrapMode="none">
                    {selected() ? "› " : "  "}
                    {MARK[row.kind]}{" "}
                  </text>
                  <box flexGrow={1} flexShrink={1}>
                    <text fg={rowColor(theme, row, selected())}>
                      {row.number ? `${row.number}. ` : ""}
                      {row.objective}
                    </text>
                  </box>
                  <text fg={rowColor(theme, row, false)} flexShrink={0} wrapMode="none">
                    {"  "}
                    {status(row)}
                  </text>
                </box>
                <Show when={row.kind === "running" && row.reason}>
                  <box flexDirection="row">
                    <text fg={theme?.text?.muted} flexShrink={0} wrapMode="none">
                      {"  │ "}
                    </text>
                    <box flexGrow={1} flexShrink={1}>
                      <text fg={theme?.text?.muted}>{row.reason}</text>
                    </box>
                  </box>
                </Show>
                <Show when={i() < rows().length - 1}>
                  <text fg={theme?.text?.muted}>{"  │"}</text>
                </Show>
              </box>
            )
          }}
        </For>
      </Show>
      <box height={1} />
      <text fg={theme?.text?.muted} wrapMode="none">
        ↑↓ select · enter delete · a add{running() && running()!.status !== "complete" ? (paused() ? " · p resume all" : " · p pause all") : ""}
        {running() || choices().length ? " · s stop all" : ""}
      </text>
    </box>
  )
}

// Beside OpenCode's "◎ goal" under the prompt: how far along the chain is.
// Clicking it opens the queue window.
function FooterStatus(props: { sessionID?: string; open: () => void }) {
  const context = usePlugin() as any
  const rpc = context.client.rpc(MultiGoal)
  const [state, { refetch }] = createResource(
    () => props.sessionID,
    async (id): Promise<State | undefined> => {
      try {
        return await rpc.list({ sessionID: id }, at(context, id))
      } catch {
        return undefined
      }
    },
  )
  const off = rpc.events.on("changed", () => refetch())
  const timer = setInterval(() => refetch(), REFRESH_MS)
  onCleanup(() => {
    off?.()
    clearInterval(timer)
  })
  const text = () => {
    const s = state()
    if (!s || s.items.length === 0) return undefined
    const done = (s.done?.length ?? 0) + (s.running?.status === "complete" ? 1 : 0)
    const total = (s.done?.length ?? 0) + (s.running ? 1 : 0) + s.items.length
    return `⛓ goals ${done}/${total}`
  }
  return (
    <Show when={text()}>
      <box flexShrink={0} onMouseUp={() => props.open()}>
        <text fg={context.theme?.text?.muted} wrapMode="none">
          {text()}
        </text>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: "opencode.multi-goal.tui",
  setup(context: any) {
    const rpc = context.client.rpc(MultiGoal)

    function toast(message: string, variant: "info" | "success" | "warning" | "error" = "info") {
      context.ui.toast.show({ title: "Goal queue", message, variant })
    }

    function failed(error: unknown) {
      toast(`Couldn't reach the goal queue: ${error instanceof Error ? error.message : error}`, "error")
    }

    async function control(sessionID: string, action: "pause" | "resume" | "stop") {
      context.ui.dialog.clear?.()
      try {
        await rpc.control({ sessionID, action }, at(context, sessionID))
        toast(action === "stop" ? "Queue emptied and goal cleared." : action === "pause" ? "All goals paused." : "Resumed.", "success")
      } catch (error) {
        failed(error)
      }
    }

    async function addFromWindow(sessionID: string) {
      context.ui.dialog.clear?.()
      const objective = await context.ui.dialog.prompt({
        title: "Add a goal",
        description: "It starts now if nothing is running, otherwise it joins the end of the queue.",
        placeholder: "objective",
      })
      if (objective?.trim()) await runCommand(sessionID, `add ${objective}`)
      openWindow()
    }

    function openWindow() {
      const sessionID = currentSession(context)
      if (!sessionID) return toast("Open a session first.", "warning")
      context.ui.dialog.show(() => (
        <ChainDialog
          sessionID={sessionID}
          onAdd={() => void addFromWindow(sessionID)}
          onControl={(action) => void control(sessionID, action)}
          onDelete={(row) => void remove(sessionID, row)}
        />
      ))
      context.ui.dialog.set?.({ size: "large" })
    }

    async function remove(sessionID: string, row: Row) {
      try {
        if (row.kind === "running") await rpc.control({ sessionID, action: "clear" }, at(context, sessionID))
        else if (row.kind === "queued") await rpc.remove({ sessionID, id: row.id }, at(context, sessionID))
        toast(row.kind === "running" ? "Goal deleted. The next one starts." : "Goal deleted.", "success")
      } catch (error) {
        failed(error)
      }
    }

    // "/goals ..." typed in the prompt. With no arguments it opens the window;
    // anything else runs on the server and the reply shows as a notice. Nothing
    // is sent to the model.
    async function runCommand(sessionID: string, text: string) {
      const parts = split(text)
      if (parts.length === 0 || (parts.length === 1 && (parts[0] === "list" || parts[0] === "status")))
        return openWindow()
      // "/goals A /goals B /goals C": one after another, so they keep their order.
      const messages: string[] = []
      try {
        for (const part of parts) {
          const result = await rpc.command({ sessionID, text: part }, at(context, sessionID))
          messages.push(String(result?.message ?? ""))
        }
      } catch (error) {
        return failed(error)
      }
      toast(messages.join("\n"))
    }

    // "global": the command palette only lists commands reachable from its own
    // (modal) mode, so a base-mode layer never shows up there.
    // priority: OpenCode binds ctrl+g to "First message" (also on home); the
    // higher priority lets this layer win ctrl+g, otherwise the key does nothing.
    context.keymap.layer(() => ({
      mode: "global",
      priority: 1,
      commands: [
        {
          id: "multi-goal.open",
          title: "Goal queue",
          group: "Goal",
          bind: "ctrl+g",
          palette: true,
          run: () => openWindow(),
        },
        {
          id: "multi-goal.command",
          title: "Goal queue command",
          description: "queue goals for the native /goal [add|remove|move|clear|stop|help]",
          group: "Goal",
          slash: { name: "goals", arguments: true },
          run: (input?: string) => {
            const sessionID = currentSession(context)
            if (!sessionID) return void toast("Open a session first.", "warning")
            return runCommand(sessionID, input ?? "")
          },
        },
      ],
    }))

    const removeSlot = context.ui.slot({
      append: "sidebar.content",
      render: (input: { sessionID: string }) => <Sidebar sessionID={input?.sessionID} />,
    })
    const removeFooter = context.ui.slot({
      append: "prompt.footer.status",
      render: (input: { sessionID?: string }) => <FooterStatus sessionID={input?.sessionID} open={() => openWindow()} />,
    })
    return () => {
      removeSlot?.()
      removeFooter?.()
    }
  },
})
