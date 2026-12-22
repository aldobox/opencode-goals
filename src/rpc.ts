import { Rpc } from "@opencode/plugin/rpc"

const sessionInput = {
  type: "object",
  properties: { sessionID: { type: "string" } },
  required: ["sessionID"],
} as const

const anyObject = { type: "object" } as const

// This plugin's own contract. The TUI part talks only to this.
export const MultiGoal = Rpc.define({
  id: "opencode.multi-goal",
  methods: {
    // Returns { done: DoneItem[], running?: { status, objective, reason?, title? }, items: QueueItem[] }
    list: { input: sessionInput, output: anyObject },
    add: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string" }, objective: { type: "string" } },
        required: ["sessionID", "objective"],
      },
      output: anyObject,
    },
    remove: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string" }, id: { type: "string" } },
        required: ["sessionID", "id"],
      },
      output: anyObject,
    },
    // Runs "/goals <text>" and returns { message, running?, items }.
    command: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string" }, text: { type: "string" } },
        required: ["sessionID", "text"],
      },
      output: anyObject,
    },
    // Rename a goal or change its objective. id is a queued goal's id, or
    // "running" for the native goal (a new objective restarts it). An empty
    // title goes back to the automatic one. Returns the same as list.
    edit: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string" },
          id: { type: "string" },
          objective: { type: "string" },
          title: { type: "string" },
        },
        required: ["sessionID", "id"],
      },
      output: anyObject,
    },
    // action: "pause" | "resume" | "clear" | "stop"
    control: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string" }, action: { type: "string" } },
        required: ["sessionID", "action"],
      },
      output: anyObject,
    },
  },
  events: {
    changed: { schema: anyObject },
  },
})

// OpenCode's built-in goal RPC (id "opencode.goal"). Only the parts we use.
// Checked against OpenCode 2.4.4 (the goal plugin bundled in the binary):
//   get({ sessionID }) -> Goal.State | null
//   event "changed", delivered as "rpc.opencode.goal.changed" with
//   { sessionID, goal: Goal.State | null } (null after /goal clear)
//   Goal.State.status is "active" | "paused" | "complete"; a goal the reviewer
//   marks blocked is stored as "paused" with a reason.
// OpenCode doesn't publish this contract for outside plugins, so a later
// release can change it; the schemas here stay loose on purpose.
export const NativeGoal = Rpc.define({
  id: "opencode.goal",
  methods: {
    get: { input: sessionInput, output: {} },
  },
  events: {
    changed: { schema: anyObject },
  },
})
