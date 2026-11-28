// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, test } from "bun:test";
import type { EventEnvelope } from "../src/contracts/index.js";
import { type ClientMessage, savedTurns, TurnView } from "./view.js";

const START = Date.parse("2026-11-28T08:00:00Z");
let seq = 0;
/** An event `seconds` into the turn, from the main agent unless `run` and `parent` say otherwise. */
const at = (seconds: number, event: object, own: { run?: string; parent?: string } = {}) =>
  ({
    v: 1,
    seq: seq++,
    ts: new Date(START + seconds * 1_000).toISOString(),
    session: "s1",
    turn: "t1",
    run: "t1.main",
    event,
    ...own,
  }) as EventEnvelope;
const agent = { run: "t1.equity.1", parent: "t1.main" };

/** A turn that thinks, plans, hands work to an agent whose call fails, is capped, and answers. */
const turn = [
  at(0, { type: "turn.started", question: "How is NVDA valued?", mode: "auto" }),
  at(1, { type: "model.reasoning.delta", text: "Let me " }),
  at(2, { type: "model.reasoning.delta", text: "think." }),
  at(5, {
    type: "plan.updated",
    steps: [
      { text: "a", status: "done" },
      { text: "b", status: "pending" },
    ],
  }),
  at(5, { type: "tool.called", call: "c1", name: "run_agent", args: {}, label: "equity", kind: "agent" }),
  at(
    6,
    { type: "agent.started", agent: "equity", label: "Equity Research", tier: "deep", model: "m" },
    agent,
  ),
  at(7, { type: "tool.called", call: "c2", name: "statements", args: {}, label: "NVDA income" }, agent),
  at(
    8,
    { type: "tool.failed", call: "c2", error: { kind: "data_not_configured", message: "needs a key" } },
    agent,
  ),
  at(47, { type: "agent.completed", report: "r" }, agent),
  at(48, { type: "tool.called", call: "c3", name: "quote", args: {}, label: "NVDA" }),
  at(49, {
    type: "tool.completed",
    call: "c3",
    summary: "NVDA 150.49",
    chars: 10,
    preview: { rows: [["a"], ["b"], ["c"], ["d"]], more: 2 },
  }),
  at(49, { type: "notice", level: "warn", code: "cap_steps", text: "The step limit was reached." }),
  at(50, { type: "model.text.delta", text: "A" }),
  at(50, {
    type: "turn.completed",
    answer: "A",
    usage: { inputTokens: 20_600, outputTokens: 120 },
    durationMs: 50_000,
  }),
];

const live = () => {
  const view = new TurnView();
  return turn.flatMap((envelope) => view.take(envelope));
};
const ofType = <T extends ClientMessage["type"]>(messages: ClientMessage[], type: T) =>
  messages.filter((message): message is Extract<ClientMessage, { type: T }> => message.type === type);

describe("a turn as the page shows it", () => {
  test("thinking ends with how long it took", () => {
    const messages = live();
    expect(ofType(messages, "thinking").map((m) => m.text)).toEqual(["Let me ", "think."]);
    expect(ofType(messages, "thought")[0]?.text).toContain("4s");
  });

  test("an agent's calls are its own, and it ends with what it did", () => {
    const messages = live();
    // The agent's own call to run it is its block, not a tool row.
    expect(ofType(messages, "tool").map((m) => [m.call, m.agent])).toEqual([
      ["c2", "t1.equity.1"],
      ["c3", undefined],
    ]);
    expect(ofType(messages, "toolFailed")[0]).toMatchObject({ call: "c2", text: "needs a key" });
    const done = ofType(messages, "agentDone")[0];
    expect(done).toMatchObject({ run: "t1.equity.1", status: "done" });
    expect(done?.meta).toContain("41s");
  });

  test("a preview shows its first rows and counts the rest", () => {
    expect(ofType(live(), "toolDone")[0]?.preview).toEqual({
      rows: [["a"], ["b"], ["c"]],
      right: [],
      more: 3,
    });
  });

  test("the answer is followed by what the turn took, plan progress included", () => {
    const stats = ofType(live(), "stats")[0]?.text ?? "";
    expect(stats).toContain("50s");
    expect(stats).toContain("20.6k");
    expect(stats).toContain("1/2");
  });
});

describe("a saved session", () => {
  test("shows a turn as it ran, without its streamed text, ending capped", () => {
    const [saved] = savedTurns(turn, false);
    const shown = live().filter((message) => message.type !== "delta");
    const thinking = shown.filter((message) => message.type === "thinking");
    expect(saved?.[0]).toMatchObject({ type: "question", text: "How is NVDA valued?", mode: "auto" });
    // The streamed thinking comes whole, everything else as it was sent.
    expect(saved?.slice(1, -1)).toEqual([
      { type: "thinking", text: thinking.map((m) => (m as { text: string }).text).join("") },
      ...shown.filter((message) => message.type !== "thinking"),
    ]);
    expect(saved?.at(-1)).toEqual({ type: "done", status: "capped" });
  });

  test("a turn that never ended was interrupted; one still running is left to its run", () => {
    const started = turn.slice(0, 3);
    expect(savedTurns(started, false)[0]?.at(-1)).toEqual({ type: "done", status: "interrupted" });
    expect(savedTurns(started, true)).toEqual([]);
  });
});
