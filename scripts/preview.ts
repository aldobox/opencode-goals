// npm run preview: prints the goal chain window, a detail page, the footer
// badge and the sidebar for a few sample queues, using src/style.ts. A quick
// check of a restyle without opening OpenCode. Colours are not shown.

import { badge, chain, detailOutline, fit, outline, sidebar, type State } from "../src/view.ts"

const WIDTH = 60
const SIDEBAR = 30

const samples: Record<string, State> = {
  "running with a queue": {
    done: [{ objective: "Set up the login page with email and password" }],
    running: { status: "active", objective: "Fix failing auth tests (2 of 4)\nRun the whole suite.", reason: "reviewer: tests still failing" },
    items: [
      {
        id: "1",
        objective:
          "Refactor the session store so tokens are kept in one place, move expiry checks into middleware, and add tests for refresh, logout and expired tokens. Keep the public API the same.",
      },
      { id: "2", objective: "Write the API docs", title: "API docs" },
    ],
  },
  "last goal running": {
    done: [{ objective: "GOAL V (1 of 3): nightly labels" }, { objective: "GOAL W (2 of 3): forecasts reach the signal file" }],
    running: { status: "active", objective: "GOAL X (3 of 3): proposal messages stay few and useful" },
    items: [],
  },
  paused: { done: [{ objective: "write the parser" }], running: { status: "paused", objective: "refactor the parser" }, items: [{ id: "1", objective: "write docs" }] },
  "chain met": { done: [{ objective: "one" }, { objective: "two" }], running: { status: "complete", objective: "three" }, items: [] },
  empty: { items: [] },
}

for (const [name, state] of Object.entries(samples)) {
  console.log(`── ${name} ${"─".repeat(Math.max(0, WIDTH - name.length - 4))}`)
  for (const line of outline(state, undefined, WIDTH)) console.log(`  ${line}`)
  console.log(`\n  footer:  ${badge(state)?.text ?? "(hidden)"}`)
  const side = sidebar(state)
  if (!side) console.log("  sidebar: (hidden)")
  else {
    console.log(`  sidebar: ${side.title}  ${side.count?.text ?? ""}`)
    for (const line of side.lines) console.log(`           ${line.mark}${fit(line.text, SIDEBAR - line.mark.length)}`)
  }
  console.log()
}

const sample = chain(samples["running with a queue"])[2]
console.log(`── detail page ${"─".repeat(WIDTH - 14)}`)
for (const line of detailOutline(sample, WIDTH)) console.log(`  ${line}`)
