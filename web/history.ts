// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * A session as saved in its file: its events (view.ts shows its turns from them), whether its last turn left
 * a plan ready to run, and its exports (`/export pdf`, `/export md`), made as the terminal makes them.
 */
import { join } from "node:path";
import { reportPdf } from "../src/cli/report/pdf.js";
import { lastReport } from "../src/cli/report/report.js";
import { transcriptMarkdown } from "../src/cli/transcript-export.js";
import { emptyTranscript, reduceTranscript, type TranscriptState } from "../src/cli/transcript-state.js";
import { type EventEnvelope, message, parseEnvelope, VERSION } from "../src/contracts/index.js";
import { readLog } from "../src/store/index.js";

/**
 * What the page sends when a proposed plan is run as it stands. The terminal sends its own English line;
 * the model answers in the language of the latest message, so the page sends this one instead, and it is
 * read back as the terminal's line wherever the terminal's own logic looks for it (the PDF report).
 */
export const RUN_PLAN = "Jalankan rencana ini.";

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
