// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * One turn's engine events as the page shows them: the question, the main agent's thinking, each tool call
 * with what it returned, each agent with how it ended, the plan, the answer and what the turn took. A run
 * sends these as they come; a session opened again is sent the same, made from its saved events, so a turn
 * looks the same either way. Times are taken from the events, so they read the same both ways too.
 */
import { shortDuration } from "../src/cli/rows.js";
import {
  AGENT_TOOL,
  ASK_TOOL,
  type EventEnvelope,
  type Mode,
  message,
  type Question,
} from "../src/contracts/index.js";
import { RUN_PLAN } from "./history.js";
import { errorText, toolActivity } from "./i18n.js";
import { answerHtml } from "./render.js";

/** The rows of a result's preview the page shows; the rest are counted. */
const PREVIEW_ROWS = 3;
const SEPARATOR = " | ";

type Status = "completed" | "capped" | "failed" | "cancelled" | "interrupted";

export type ClientMessage =
  /** `at`: when the question started, so a page attaching later shows how long it has run. */
  | { type: "question"; text: string; mode: Mode; ranPlan: boolean; at: number }
  | { type: "session"; id: string }
  | { type: "thinking"; text: string }
  /** The thinking has ended: how long it took, said in words. */
  | { type: "thought"; text: string }
  /** A tool call; `agent` is the run of the agent that made it, when not the main agent. */
  | { type: "tool"; call: string; agent?: string; name: string; about?: string; label: string }
  | {
      type: "toolDone";
      call: string;
      summary?: string;
      preview?: { rows: string[][]; right: number[]; more: number };
    }
  | { type: "toolFailed"; call: string; text: string }
  | { type: "agent"; run: string; label: string; model: string }
  /** An agent ended: `meta` is what it did, "7 tool | 41s". */
  | { type: "agentDone"; run: string; status: "done" | "failed" | "capped"; meta: string; text?: string }
  | { type: "plan"; steps: { text: string; status: string }[] }
  | { type: "delta" | "notice" | "error"; text: string }
  | { type: "questions"; questions: Question[] }
  | { type: "answer"; html: string }
  /** What the turn took: "Bekerja selama 41s | 20.6k masuk | 120 keluar". */
  | { type: "stats"; text: string }
  | { type: "planReady" }
  | { type: "done"; status: string };

/** The calls the page shows otherwise: an agent as its own block, the questions as their form, the plan as its checklist. */
const SHOWN_ELSEWHERE = new Set([AGENT_TOOL, ASK_TOOL, "update_plan"]);

/** One turn being turned into page messages; feed it the turn's events in order. */
export class TurnView {
  /** Whether the main agent asked the user: the turn then ends with its questions, not an answer. */
  asked = false;
  status: Status = "interrupted";
  private thinkingSince: number | undefined;
  private steps: { status: string }[] = [];
  private readonly calls = new Set<string>();
  private readonly agents = new Map<string, { since: number; calls: number }>();

  /**
   * `replay`: the turn is read from a session's file, so its question comes from its own event and the
   * answer is sent whole, without the text it streamed.
   */
  constructor(private readonly replay = false) {}

  take({ event, parent, run, ts }: EventEnvelope): ClientMessage[] {
    const at = Date.parse(ts);
    const out: ClientMessage[] = [];
    // The main agent's thinking ends with whatever it does next.
    if (!parent && this.thinkingSince !== undefined && event.type !== "model.reasoning.delta") {
      out.push({ type: "thought", text: message("app.thoughtFor", { durationMs: at - this.thinkingSince }) });
      this.thinkingSince = undefined;
    }
    switch (event.type) {
      case "turn.started":
        if (this.replay)
          out.push({
            type: "question",
            text: event.question,
            mode: event.mode,
            ranPlan: event.question === RUN_PLAN,
            at,
          });
        break;
      case "model.reasoning.delta":
        if (parent) break;
        this.thinkingSince ??= at;
        out.push({ type: "thinking", text: event.text });
        break;
      case "model.text.delta":
        if (!parent && !this.replay) out.push({ type: "delta", text: event.text });
        break;
      case "agent.started":
        if (parent && run) {
          this.agents.set(run, { since: at, calls: 0 });
          out.push({ type: "agent", run, label: event.label ?? event.agent, model: event.model });
        }
        break;
      case "agent.completed":
      case "agent.failed":
      case "agent.capped": {
        const agent = run ? this.agents.get(run) : undefined;
        if (!parent || !run || !agent) break;
        const meta = [message("app.toolCount", { count: agent.calls }), shortDuration(at - agent.since)].join(
          SEPARATOR,
        );
        out.push(
          event.type === "agent.completed"
            ? { type: "agentDone", run, status: "done", meta }
            : event.type === "agent.failed"
              ? { type: "agentDone", run, status: "failed", meta, text: errorText(event.error) }
              : {
                  type: "agentDone",
                  run,
                  status: "capped",
                  meta,
                  text: message("app.stoppedAtLimit", { cap: event.cap }),
                },
        );
        break;
      }
      case "tool.called": {
        if (event.name === ASK_TOOL && !parent) this.asked = true;
        if (SHOWN_ELSEWHERE.has(event.name)) break;
        const agent = parent && run ? this.agents.get(run) : undefined;
        if (agent) agent.calls++;
        this.calls.add(event.call);
        out.push({
          type: "tool",
          call: event.call,
          ...(parent && run ? { agent: run } : {}),
          ...toolActivity(event.name, event.label),
        });
        break;
      }
      case "tool.completed": {
        if (!this.calls.has(event.call)) break;
        const { preview } = event;
        out.push({
          type: "toolDone",
          call: event.call,
          ...(preview?.replacesSummary ? {} : { summary: event.summary }),
          ...(preview
            ? {
                preview: {
                  rows: preview.rows.slice(0, PREVIEW_ROWS),
                  right: preview.right ?? [],
                  more: (preview.more ?? 0) + Math.max(0, preview.rows.length - PREVIEW_ROWS),
                },
              }
            : {}),
        });
        break;
      }
      case "tool.failed":
        if (this.calls.has(event.call))
          out.push({ type: "toolFailed", call: event.call, text: errorText(event.error) });
        break;
      case "plan.updated":
        if (parent) break;
        this.steps = event.steps;
        out.push({ type: "plan", steps: event.steps });
        break;
      case "notice":
        if (parent) break;
        if (event.code.startsWith("cap_")) this.status = "capped";
        if (event.level !== "info") out.push({ type: "notice", text: event.text });
        break;
      case "question.asked":
        if (!parent) out.push({ type: "questions", questions: event.questions });
        break;
      case "turn.completed": {
        if (parent) break;
        if (this.status !== "capped") this.status = "completed";
        // A turn that asked ends with its questions, shown as their form, not as an answer.
        if (!this.asked) out.push({ type: "answer", html: answerHtml(event.answer, event.sources ?? []) });
        const done = this.steps.filter((step) => step.status === "done").length;
        out.push({
          type: "stats",
          text: [
            message("app.worked", { durationMs: event.durationMs }),
            message("app.tokensIn", { count: event.usage.inputTokens }),
            message("app.tokensOut", { count: event.usage.outputTokens }),
            ...(done ? [message("app.planCount", { done, total: this.steps.length })] : []),
          ].join(SEPARATOR),
        });
        break;
      }
      case "turn.failed":
        if (parent) break;
        this.status = "failed";
        out.push({ type: "error", text: errorText(event.error) });
        break;
      case "turn.cancelled":
        if (!parent) this.status = "cancelled";
        break;
      default:
        break;
    }
    return out;
  }
}

/**
 * A session's saved turns of the main agent, each as the page messages a run would have sent, ending with
 * how it ended. `running` leaves out the last turn, which its run shows.
 */
export function savedTurns(events: readonly EventEnvelope[], running: boolean): ClientMessage[][] {
  const turns: { view: TurnView; messages: ClientMessage[] }[] = [];
  for (const envelope of events) {
    if (!envelope.parent && envelope.event.type === "turn.started")
      turns.push({ view: new TurnView(true), messages: [] });
    const turn = turns.at(-1);
    if (turn) turn.messages.push(...turn.view.take(envelope));
  }
  if (running) turns.pop();
  return turns.map(({ view, messages }) => [
    ...joinStreamed(messages),
    { type: "done", status: view.status } as const,
  ]);
}

/** Streamed thinking as one message, so a session opened again is sent it whole. */
function joinStreamed(messages: ClientMessage[]): ClientMessage[] {
  const out: ClientMessage[] = [];
  for (const item of messages) {
    const last = out.at(-1);
    if (item.type === "thinking" && last?.type === "thinking") last.text += item.text;
    else out.push(item.type === "thinking" ? { ...item } : item);
  }
  return out;
}
