// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * A session as saved in its file: the turns to show again, whether its last turn left a plan ready to run,
 * and its exports (`/export pdf`, `/export md`), made as the terminal makes them from the same events.
 */
import { join } from "node:path";
import { reportPdf } from "../src/cli/report/pdf.js";
import { lastReport } from "../src/cli/report/report.js";
import { transcriptMarkdown } from "../src/cli/transcript-export.js";
import { emptyTranscript, reduceTranscript, type TranscriptState } from "../src/cli/transcript-state.js";
import {
  type ErrorInfo,
  type EventEnvelope,
  type Mode,
  message,
  parseEnvelope,
  type Question,
  type Source,
  VERSION,
} from "../src/contracts/index.js";
import { readLog } from "../src/store/index.js";

/**
 * What the page sends when a proposed plan is run as it stands. The terminal sends its own English line;
 * the model answers in the language of the latest message, so the page sends this one instead, and it is
 * read back as the terminal's line wherever the terminal's own logic looks for it (the PDF report).
 */
export const RUN_PLAN = "Jalankan rencana ini.";

export type PastTurn = {
  question: string;
  /** The question ran a proposed plan as it stood. */
  ranPlan: boolean;
  mode: Mode;
  status: "completed" | "capped" | "failed" | "cancelled" | "interrupted";
  /** The answer, as Markdown with its citations still by id; the page is sent it rendered. */
  answer?: string;
  sources?: Source[];
  error?: ErrorInfo;
  questions?: Question[];
};

/** The session's saved events, in order; undefined when it has no file here. */
export async function savedEvents(sessionsDir: string, id: string): Promise<EventEnvelope[] | undefined> {
  let values: unknown[];
  try {
    values = await readLog(join(sessionsDir, `${id}.jsonl`));
  } catch {
    return undefined;
  }
  const events: EventEnvelope[] = [];
  for (const entry of values) {
    if (!entry || typeof entry !== "object" || !("kind" in entry) || entry.kind !== "event") continue;
    if (!("envelope" in entry)) continue;
    const parsed = parseEnvelope(entry.envelope);
    if (parsed.ok && parsed.value) events.push(parsed.value);
  }
  return events;
}

/**
 * The main agent's turns: each question, its mode, and how it ended. A turn that never ended (the server
 * stopped while it ran) is interrupted; `running` leaves out the last one, which its run shows.
 */
export function pastTurns(events: readonly EventEnvelope[], running: boolean): PastTurn[] {
  const turns: (PastTurn & { open?: true })[] = [];
  for (const { event, parent } of events) {
    if (parent) continue;
    const turn = turns.at(-1);
    if (event.type === "turn.started") {
      turns.push({
        question: event.question,
        ranPlan: event.question === RUN_PLAN,
        mode: event.mode,
        status: "interrupted",
        open: true,
      });
    } else if (!turn?.open) {
    } else if (event.type === "question.asked") turn.questions = event.questions;
    else if (event.type === "turn.completed") {
      if (!turn.questions) Object.assign(turn, { answer: event.answer, sources: event.sources ?? [] });
      turn.status = "completed";
      delete turn.open;
    } else if (event.type === "turn.failed") {
      Object.assign(turn, { status: "failed", error: event.error });
      delete turn.open;
    } else if (event.type === "turn.cancelled") {
      turn.status = "cancelled";
      delete turn.open;
    } else if (event.type === "notice" && event.code.startsWith("cap_")) turn.status = "capped";
  }
  if (running && turns.at(-1)?.open) turns.pop();
  return turns.map(({ open: _open, ...turn }) => turn);
}

/** The events as the terminal reads them. */
function transcriptOf(events: readonly EventEnvelope[]): TranscriptState {
  return events.reduce(reduceTranscript, emptyTranscript);
}

/** Whether session `id`'s last turn proposed a plan that can run as it stands, by the terminal's own rule. */
export function planReady(events: readonly EventEnvelope[], id: string): boolean {
  return transcriptOf(events).planReady === id;
}

/**
 * The last answer as a PDF report, or undefined when the session has none yet. A plan run from the page
 * reads as the terminal's run, so the report names the question the planning started from.
 */
export async function exportPdf(
  events: readonly EventEnvelope[],
  id: string,
): Promise<Uint8Array | undefined> {
  const runPlan = message("app.runPlan");
  const state = transcriptOf(
    events.map((envelope) =>
      envelope.event.type === "turn.started" && envelope.event.question === RUN_PLAN
        ? { ...envelope, event: { ...envelope.event, question: runPlan } }
        : envelope,
    ),
  );
  const report = lastReport(state.done, { session: id, model: state.status.model ?? "", version: VERSION });
  return report ? reportPdf(report) : undefined;
}

/** The whole session as Markdown, as `/export md` writes it. */
export function exportMarkdown(events: readonly EventEnvelope[]): string {
  return transcriptMarkdown(transcriptOf(events).done);
}
