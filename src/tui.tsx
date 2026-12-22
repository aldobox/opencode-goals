/** @jsxImportSource @opentui/solid */
// TUI part: "/goals" and a "Goal queue" window (command palette, or ctrl+g),
// the chain in the sidebar and a badge under the prompt.
//
// This file only draws and wires keys. What is shown comes from src/view.ts;
// how it looks (symbols, words, colours, spacing) is in src/style.ts.

import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show, untrack } from "solid-js"
import { MultiGoal } from "./rpc.ts"
import { split } from "./queue.ts"
import { LAYOUT, paint, WORDS, type Tone } from "./style.ts"
import * as View from "./view.ts"

type State = View.State
type Row = View.Row

// Which goal the window opens on, and whether on its detail page.
type Focus = { id: string; detail?: boolean }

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

// The queue of one session, kept fresh. Native goal changes are not sent to
// this plugin's channel, so it also re-reads now and then.
function useQueue(context: any, sessionID: () => string | undefined) {
  const rpc = context.client.rpc(MultiGoal)
  const [state, { refetch }] = createResource(sessionID, async (id): Promise<State | undefined> => {
    try {
      return await rpc.list({ sessionID: id }, at(context, id))
    } catch {
      return undefined
    }
  })
  const off = rpc.events.on("changed", () => refetch())
  const timer = setInterval(() => refetch(), LAYOUT.refreshMs)
  onCleanup(() => {
    off?.()
    clearInterval(timer)
  })
  return [state, refetch] as const
}

// The width a box was laid out at, in columns (0 until the first layout).
function useWidth() {
  const [width, setWidth] = createSignal(0)
  let box: any
  const ref = (el: any) => (box = el)
  const onSizeChange = () => setWidth(Math.max(0, Math.floor(box?.width ?? 0)))
  return { width, ref, onSizeChange }
}

function Sidebar(props: { sessionID?: string; open: (focus?: Focus) => void }) {
  const context = usePlugin() as any
  const color = (tone: Tone) => paint(context.theme, tone) as any
  const [state] = useQueue(context, () => props.sessionID ?? currentSession(context))
  const view = () => View.sidebar(state())
  const size = useWidth()
  return (
    <Show when={view()}>
      <box flexDirection="column" ref={size.ref} onSizeChange={size.onSizeChange}>
        <box flexDirection="row" justifyContent="space-between" onMouseUp={() => props.open()}>
          <text fg={color("title")} wrapMode="none">
            {view()!.title}
          </text>
          <Show when={view()!.count}>
            <text fg={color(view()!.count!.tone)} wrapMode="none">
              {view()!.count!.text}
            </text>
          </Show>
        </box>
        <For each={view()!.lines}>
          {(line) => (
            <box onMouseUp={() => props.open({ id: line.id, detail: true })}>
              <text fg={color(line.tone)} wrapMode="none">
                {line.mark}
                {View.fit(line.text, size.width() - line.mark.length)}
              </text>
            </box>
          )}
        </For>
      </box>
    </Show>
  )
}

// The queue as a chain, laid out like OpenCode's own Goal window, one line per
// goal (View.outline prints the same layout as text):
//   ✓ finished goal                    done
//   │
//   ◎ 1. running goal               running
//   │
//   ○ 2. queued goal                 queued
// enter (or a click) opens a goal's detail page: the whole objective and what
// can be done to it. ← or ctrl+backspace goes back to the list.
function ChainDialog(props: {
  sessionID: string
  focus?: Focus
  onAdd: () => void
  onControl: (action: "pause" | "resume" | "stop" | "clear") => void
  onDelete: (row: Row) => void
  onRename: (row: Row) => void
  onObjective: (row: Row) => void
}) {
  const context = usePlugin() as any
  const color = (tone: Tone) => paint(context.theme, tone) as any
  const [state, refetch] = useQueue(context, () => props.sessionID)

  const rows = createMemo(() => View.chain(state()))
  const [cursor, setCursorIndex] = createSignal(0)
  // The id of the goal under the cursor, so the cursor stays on that goal
  // when the chain moves on (a goal finishes, one is deleted or added).
  let cursorId: string | undefined
  const setCursor = (index: number) => {
    setCursorIndex(index)
    cursorId = rows()[index]?.id
  }
  // The id of the goal whose detail page is open.
  const [page, setPage] = createSignal<string | undefined>()
  const current = () => View.selected(rows(), cursor())
  const opened = () => rows().find((row) => row.id === page())
  const move = (by: number) => setCursor(View.moveCursor(cursor(), by, rows().length))
  const available = () => View.keys(state(), current())
  const can = () => View.actions(opened())

  // Place the cursor once the goals arrive: on the goal asked for, or the
  // running one. After that it follows its goal.
  let placed = false
  createEffect(() => {
    const list = rows()
    if (list.length === 0) return
    if (placed) return setCursor(View.follow(list, cursorId, untrack(cursor)))
    placed = true
    const wanted = props.focus ? list.findIndex((row) => row.id === props.focus!.id) : -1
    setCursor(wanted >= 0 ? wanted : View.startCursor(list))
    if (wanted >= 0 && props.focus!.detail) setPage(list[wanted].id)
  })
  // A goal that disappears (deleted, or started) closes its page.
  createEffect(() => {
    if (page() !== undefined && rows().length > 0 && !opened()) setPage(undefined)
  })

  const open = (row: Row | undefined) => row && setPage(row.id)
  const back = () => setPage(undefined)
  const onList = () => page() === undefined

  context.keymap.layer(() => ({
    mode: "modal",
    priority: 1,
    commands: [
      ...["up", "k"].map((bind) => ({ bind, title: "Previous goal", group: WORDS.title, enabled: onList(), run: () => move(-1) })),
      ...["down", "j"].map((bind) => ({ bind, title: "Next goal", group: WORDS.title, enabled: onList(), run: () => move(1) })),
      { bind: "return", title: "Open goal", group: WORDS.title, enabled: onList() && available().open, run: () => open(current()) },
      // Terminals send ctrl+backspace in different ways (often as ctrl+h or a
      // plain backspace), so all of them go back.
      ...["left", "backspace", "ctrl+backspace", "ctrl+h"].map((bind) => ({
        bind,
        title: "Back to the list",
        group: WORDS.title,
        enabled: !onList(),
        run: back,
      })),
      {
        bind: "ctrl+d",
        title: "Delete goal",
        group: WORDS.title,
        enabled: onList() ? available().delete : can().delete,
        run: () => {
          const row = onList() ? current() : opened()
          if (!row) return
          props.onDelete(row)
          back()
          void refetch()
        },
      },
      {
        bind: "e",
        title: "Edit title",
        group: WORDS.title,
        enabled: !onList() && can().rename,
        run: () => props.onRename(opened()!),
      },
      {
        bind: "o",
        title: "Edit objective",
        group: WORDS.title,
        enabled: !onList() && can().objective,
        run: () => props.onObjective(opened()!),
      },
      { bind: "a", title: "Add goal", group: WORDS.title, enabled: onList(), run: () => props.onAdd() },
      {
        bind: "p",
        title: "Pause or resume all",
        group: WORDS.title,
        enabled: onList() && available().pause !== undefined,
        run: () => props.onControl(available().pause ?? "pause"),
      },
      {
        bind: "s",
        title: "Stop all",
        group: WORDS.title,
        enabled: onList() && available().stop !== undefined,
        run: () => props.onControl(available().stop ?? "stop"),
      },
    ],
  }))

  const size = useWidth()

  return (
    <box
      flexDirection="column"
      paddingLeft={LAYOUT.paddingX}
      paddingRight={LAYOUT.paddingX}
      paddingTop={LAYOUT.paddingY}
      paddingBottom={LAYOUT.paddingY}
    >
      <box flexDirection="column" ref={size.ref} onSizeChange={size.onSizeChange}>
        <Show
          when={opened()}
          fallback={
            <>
              <box flexDirection="row" justifyContent="space-between">
                <text fg={color("title")}>{WORDS.title}</text>
                <text fg={color("hint")}>{WORDS.close}</text>
              </box>
              <box height={1} />
              <Show when={rows().length > 0} fallback={<text fg={color("hint")}>{WORDS.empty}</text>}>
                <For each={rows()}>
                  {(row, i) => {
                    const isSelected = () => current()?.id === row.id
                    const left = () => View.marker(row, isSelected())
                    const right = () => View.status(row)
                    return (
                      <box flexDirection="column">
                        <box
                          flexDirection="row"
                          onMouseUp={() => {
                            setCursor(i())
                            open(row)
                          }}
                        >
                          <text fg={color(View.tone(row, isSelected()))} flexShrink={0} wrapMode="none">
                            {left()}
                          </text>
                          <box flexGrow={1} flexShrink={1}>
                            <text fg={color(View.tone(row, isSelected()))} wrapMode="none">
                              {View.fit(View.numbered(row), size.width() - left().length - right().length)}
                            </text>
                          </box>
                          <text fg={color(View.tone(row, false))} flexShrink={0} wrapMode="none">
                            {right()}
                          </text>
                        </box>
                        <Show when={i() < rows().length - 1}>
                          <text fg={color("hint")}>{View.connector()}</text>
                        </Show>
                      </box>
                    )
                  }}
                </For>
              </Show>
              <box height={1} />
              <text fg={color("hint")} wrapMode="none">
                {View.hints(available())}
              </text>
            </>
          }
        >
          {(row: () => Row) => {
            const view = () => View.detail(row())
            return (
              <>
                <box flexDirection="row">
                  <box flexShrink={0} onMouseUp={back}>
                    <text fg={color("link")} wrapMode="none">
                      {view().back}{" "}
                    </text>
                  </box>
                  <box flexGrow={1} flexShrink={1}>
                    <text fg={color("title")} wrapMode="none">
                      {View.fit(view().heading, size.width() - view().status.length - 4)}
                    </text>
                  </box>
                  <text fg={color(View.tone(row(), false))} flexShrink={0} wrapMode="none">
                    {"  "}
                    {view().status}
                  </text>
                </box>
                <box height={1} />
                <text fg={color("body")}>{view().body}</text>
                <Show when={view().reason}>
                  <box height={1} />
                  <text fg={color("hint")}>{view().reason}</text>
                </Show>
                <Show when={view().menu.length > 0}>
                  <box height={1} />
                  <For each={view().menu}>
                    {(item) => (
                      <text fg={color("body")} wrapMode="none">
                        {"  "}
                        {item}
                      </text>
                    )}
                  </For>
                </Show>
                <box height={1} />
                <text fg={color("hint")} wrapMode="none">
                  {view().hints}
                </text>
              </>
            )
          }}
        </Show>
      </box>
    </box>
  )
}

// Beside OpenCode's "◎ goal" under the prompt: how far along the chain is, and
// whether it is running, paused or met. Clicking it opens the queue window.
function FooterStatus(props: { sessionID?: string; open: () => void }) {
  const context = usePlugin() as any
  const [state] = useQueue(context, () => props.sessionID)
  const badge = () => View.badge(state())
  return (
    <Show when={badge()}>
      <box flexShrink={0} onMouseUp={() => props.open()}>
        <text fg={paint(context.theme, badge()!.tone) as any} wrapMode="none">
          {badge()!.text}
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
      context.ui.toast.show({ title: WORDS.toast.title, message, variant })
    }

    function failed(error: unknown) {
      toast(WORDS.toast.unreachable(String(error instanceof Error ? error.message : error)), "error")
    }

    async function control(sessionID: string, action: "pause" | "resume" | "stop" | "clear") {
      context.ui.dialog.clear?.()
      try {
        // "clear" (a finished chain) and "stop" are the same call on the server.
        await rpc.control({ sessionID, action: action === "clear" ? "stop" : action }, at(context, sessionID))
        toast(View.controlMessage(action), "success")
      } catch (error) {
        failed(error)
      }
    }

    async function addFromWindow(sessionID: string) {
      context.ui.dialog.clear?.()
      const objective = await context.ui.dialog.prompt({ ...WORDS.addPrompt })
      if (objective?.trim()) await runCommand(sessionID, `add ${objective}`)
      openWindow()
    }

    async function rename(sessionID: string, row: Row) {
      context.ui.dialog.clear?.()
      const title = await context.ui.dialog.prompt({ ...WORDS.renamePrompt, value: row.title })
      if (title !== undefined && title.trim() !== row.title) {
        try {
          await rpc.edit({ sessionID, id: row.id, title }, at(context, sessionID))
          toast(WORDS.toast.renamed, "success")
        } catch (error) {
          failed(error)
        }
      }
      openWindow({ id: row.id, detail: true })
    }

    async function editObjective(sessionID: string, row: Row) {
      context.ui.dialog.clear?.()
      const objective = await context.ui.dialog.prompt({ ...WORDS.objectivePrompt, value: row.objective })
      const changed = objective !== undefined && objective.trim() !== "" && objective.trim() !== row.objective
      const restart = row.kind === "running"
      if (changed && (!restart || (await context.ui.dialog.confirm({ ...WORDS.restartConfirm })))) {
        try {
          await rpc.edit({ sessionID, id: row.id, objective }, at(context, sessionID))
          toast(restart ? WORDS.toast.restarted : WORDS.toast.edited, "success")
        } catch (error) {
          failed(error)
        }
      }
      openWindow({ id: row.id, detail: true })
    }

    function openWindow(focus?: Focus) {
      const sessionID = currentSession(context)
      if (!sessionID) return toast(WORDS.toast.noSession, "warning")
      context.ui.dialog.show(() => (
        <ChainDialog
          sessionID={sessionID}
          focus={focus}
          onAdd={() => void addFromWindow(sessionID)}
          onControl={(action) => void control(sessionID, action)}
          onDelete={(row) => void remove(sessionID, row)}
          onRename={(row) => void rename(sessionID, row)}
          onObjective={(row) => void editObjective(sessionID, row)}
        />
      ))
      context.ui.dialog.set?.({ size: LAYOUT.dialogSize })
    }

    async function remove(sessionID: string, row: Row) {
      try {
        if (row.kind === "running") await rpc.control({ sessionID, action: "clear" }, at(context, sessionID))
        else if (row.kind === "queued") await rpc.remove({ sessionID, id: row.id }, at(context, sessionID))
        else return
        toast(View.deleteMessage(row), "success")
      } catch (error) {
        failed(error)
      }
    }

    // "/goals ..." typed in the prompt. With no arguments it opens the window;
    // anything else runs on the server and the reply shows as a notice. Nothing
    // is sent to the model.
    async function runCommand(sessionID: string, text: string) {
      const parts = split(text)
      if (View.opensWindow(parts)) return openWindow()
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
          title: WORDS.title,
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
            if (!sessionID) return void toast(WORDS.toast.noSession, "warning")
            return runCommand(sessionID, input ?? "")
          },
        },
      ],
    }))

    const removeSlot = context.ui.slot({
      append: "sidebar.content",
      render: (input: { sessionID: string }) => <Sidebar sessionID={input?.sessionID} open={(focus) => openWindow(focus)} />,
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
