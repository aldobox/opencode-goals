// The look of the goal queue: symbols, words, colours and spacing.
//
// This is the file to edit for aesthetic changes. Nothing here decides what
// the queue does: src/view.ts reads these values to build what is shown, and
// src/tui.tsx only draws it. `npm run preview` prints the window and the
// footer with sample goals, so changes can be checked without OpenCode.

export const SYMBOL = {
  done: "✓",
  running: "◎",
  queued: "○",
  cursor: "›",
  back: "←",
  ellipsis: "…",
  link: "│",
  chain: "⛓",
  separator: " · ",
}

export const WORDS = {
  title: "Goal queue",
  close: "esc",
  empty: "No goals yet. Press a to add one, or use /goals add <objective>.",
  // The chain's state, shown in the footer badge and the sidebar header. It
  // follows the native goal: running, paused (or blocked), met.
  phase: { active: "", paused: "paused ", met: "met " } as Record<"active" | "paused" | "met", string>,
  footer: (phase: string, done: number, total: number) => `${SYMBOL.chain} goals ${phase}${done}/${total}`,
  sidebarCount: (phase: string, done: number, total: number) => `${phase}${done}/${total}`,
  // How native goal statuses are shown.
  status: { active: "running", paused: "paused", complete: "done", queued: "queued", done: "done" } as Record<string, string>,
  keys: {
    select: "↑↓ select",
    open: "enter open",
    add: "a add",
    delete: "ctrl+d delete",
    pause: "p pause all",
    resume: "p resume all",
    stop: "s stop all",
    clear: "s clear",
    back: "← back",
    // The detail page also goes back on backspace and ctrl+backspace.
    close: "esc close",
  },
  // The detail page's actions.
  actions: {
    rename: "e       edit title",
    objective: "o       edit objective",
    delete: "ctrl+d  delete goal",
  },
  renamePrompt: {
    title: "Edit title",
    description: "Leave it empty to use the first line of the objective.",
    placeholder: "title",
  },
  objectivePrompt: {
    title: "Edit objective",
    description: "The whole objective, on one line.",
    placeholder: "objective",
  },
  restartConfirm: {
    title: "Restart the running goal?",
    message: "OpenCode can only replace a running goal, so it starts again from round 0 with the new objective.",
  },
  addPrompt: {
    title: "Add a goal",
    description: "It starts now if nothing is running, otherwise it joins the end of the queue.",
    placeholder: "objective",
  },
  toast: {
    title: "Goal queue",
    paused: "All goals paused.",
    resumed: "Resumed.",
    stopped: "Queue emptied and goal cleared.",
    cleared: "Chain cleared.",
    renamed: "Title updated.",
    edited: "Objective updated.",
    restarted: "Goal restarted with the new objective.",
    deletedRunning: "Goal deleted. The next one starts.",
    deleted: "Goal deleted.",
    noSession: "Open a session first.",
    unreachable: (detail: string) => `Couldn't reach the goal queue: ${detail}`,
  },
}

// Each tone is a list of theme colours, tried in order. The names are paths
// under the OpenCode theme's `text` group.
export type Tone = "title" | "hint" | "body" | "link" | "selected" | "done" | "running" | "paused" | "finished" | "queued"

export const TONE: Record<Tone, string[]> = {
  title: ["base"],
  hint: ["muted"],
  body: ["base"],
  link: ["accent", "base"],
  selected: ["base"],
  done: ["feedback.success.base", "muted"],
  running: ["base"],
  paused: ["feedback.warning.base", "base"],
  finished: ["feedback.success.base", "base"],
  queued: ["muted"],
}

export const LAYOUT = {
  paddingX: 2,
  paddingY: 1,
  dialogSize: "large" as const,
  // How often open views re-read the queue, in milliseconds.
  refreshMs: 3000,
}

// The theme colour for a tone, or undefined to use the terminal's default.
export function paint(theme: any, tone: Tone): unknown {
  for (const path of TONE[tone]) {
    const value = path.split(".").reduce((node, key) => node?.[key], theme?.text)
    if (value !== undefined) return value
  }
  return undefined
}
