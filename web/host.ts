// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * The engine, run in this process as the terminal runs it: one Session per conversation, on the model the
 * settings choose (a resumed session on its own model while it can still be used). A session is opened on
 * its first question and closed once idle, so the terminal (`docker exec`) can take it up again.
 *
 * Each question is a Run: its messages are kept so a page that reloads or reconnects attaches where it left
 * off, and only Stop (or the server stopping) ends it.
 */
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { resolveStartup, type StartupDeps } from "../src/cli/startup.js";
import { loadSettings, resolvePaths, SESSIONS_DIR } from "../src/config/index.js";
import {
  AGENT_TOOL,
  APP_NAME,
  ASK_TOOL,
  carriesOut,
  type EventEnvelope,
  errorText as engineErrorText,
  type Mode,
  message,
  type Question,
  VERSION,
} from "../src/contracts/index.js";
import {
  type Catalog,
  chatgptAuth,
  createEngine,
  dataToolNames,
  deleteSession,
  type EngineBuilder,
  listSessions,
  loadCatalog,
  modelReplayKey,
  resolveContextWindow,
  Session,
  SessionError,
  type SyncSetup,
  savedRoute,
  sendPendingDeletions,
  tauricSessions,
} from "../src/engine/index.js";
import { RUN_PLAN } from "./history.js";
import { errorText, noticeText, toolActivity } from "./i18n.js";
import { answerHtml } from "./render.js";

/** A session with nothing running is closed after this long, which frees it for the terminal. */
const IDLE_MS = 10 * 60_000;
/** A finished run's messages are kept this long for a page to collect; the session file has them after. */
const KEEP_FINISHED_MS = 15 * 60_000;

export const paths = resolvePaths();
export const sessionsDir = join(paths.home, SESSIONS_DIR);

/** The user's own agents and skills beside the built-in ones, read once at start. */
let catalog: Catalog | undefined;
export async function loadUserCatalog(): Promise<string[]> {
  try {
    catalog = await loadCatalog(
      { agents: paths.agents, skills: paths.skills, shared: paths.sharedSkills },
      dataToolNames(),
    );
    return catalog.notices;
  } catch (error) {
    return [engineErrorText(error)];
  }
}

export type ClientMessage =
  | { type: "question"; text: string; mode: Mode; ranPlan: boolean }
  | { type: "session"; id: string }
  | { type: "agent"; label: string }
  | { type: "tool"; name: string; about?: string; label: string }
  | { type: "plan"; steps: { text: string; status: string }[] }
  | { type: "delta" | "notice" | "error"; text: string }
  | { type: "questions"; questions: Question[] }
  | { type: "answer"; html: string }
  | { type: "planReady" }
  | { type: "done"; status: string };

export type Run = {
  id: string;
  session: string;
  /** Every message so far, as the lines sent; a page attaching at line n is sent the rest. */
  lines: string[];
  readers: Set<ServerResponse>;
  done: boolean;
  stop: () => void;
};

type Open = { session: Session; run?: Run; idle?: NodeJS.Timeout; notices: string[] };

const open = new Map<string, Open>();
/** Sessions being opened, so two requests for one do not both try to take it. */
const opening = new Map<string, Promise<Open>>();
export const runs = new Map<string, Run>();

/** What a session on the model the settings choose runs with: its engine, and where it is copied. */
async function runsOn(resumeId: string | undefined) {
  const deps: StartupDeps = {
    load: (flags) => loadSettings(process.env, { flags, paths }),
    signedIn: () =>
      chatgptAuth(paths.chatgptAuth)
        .canUsePlan()
        .catch(() => false),
    savedRoute: async () => (resumeId ? savedRoute(paths.home, resumeId) : undefined),
  };
  const startup = await resolveStartup({}, deps, { interactive: false });
  if (startup.kind !== "ready" || !startup.settings.model)
    throw new SessionError(startup.kind === "stop" ? startup.reason.trim() : message("app.noModelNow"));
  const { settings } = startup;
  const model = startup.settings.model;
  const context = await resolveContextWindow(model, { chatgptAuthPath: paths.chatgptAuth });
  const build: EngineBuilder = (init) =>
    createEngine({
      model,
      limits: settings.limits,
      ...(settings.tauricKey ? { tauricKey: settings.tauricKey } : {}),
      version: VERSION,
      contextWindow: context.window,
      modelLimits: {
        ...(context.input ? { input: context.input } : {}),
        ...(context.output ? { output: context.output } : {}),
      },
      dataDir: paths.home,
      chatgptAuthPath: paths.chatgptAuth,
      secrets: [...settings.keys],
      // The page shows the agent's questions as a form and sends the reply as the next question.
      asks: true,
      ...(catalog ? { catalog } : {}),
      ...init,
    });
  const sync: SyncSetup | undefined =
    settings.sync && settings.tauricKey
      ? {
          remote: tauricSessions(settings.tauricKey),
          metadata: { client: APP_NAME, version: VERSION, model: model.model },
          stillOn: async () => (await loadSettings(process.env, { paths })).sync,
        }
      : undefined;
  // A session is told once that its context window is assumed: when it starts, not each time it resumes.
  const assumed = context.notice && !resumeId ? [context.notice] : [];
  return { model, build, sync, notices: [...startup.notices, ...assumed] };
}

/** Session `id` (a new one when none), opened here if it is not yet. */
async function take(id: string | undefined): Promise<Open> {
  const known = id ? open.get(id) : undefined;
  if (known) {
    clearTimeout(known.idle);
    return known;
  }
  const pending = id ? opening.get(id) : undefined;
  if (pending) return pending;
  const opened = (async () => {
    const on = await runsOn(id);
    let entry: Open | undefined;
    // Problems found while the session runs (a file that could not be written) go to its question.
    const report = (problem: string) => {
      console.warn(`session ${entry?.session.id ?? id ?? "new"}: ${problem}`);
      if (entry?.run && !entry.run.done) publish(entry.run, { type: "notice", text: problem });
      else entry?.notices.push(problem);
    };
    const session = id
      ? await Session.resume(paths.home, id, modelReplayKey(on.model), on.build, report, on.sync)
      : await Session.start(paths.home, on.build, report, on.sync);
    if (on.sync) void sendPendingDeletions(paths.home, on.sync.remote).catch(() => {});
    entry = { session, notices: on.notices };
    open.set(session.id, entry);
    return entry;
  })();
  if (id) opening.set(id, opened);
  try {
    return await opened;
  } finally {
    if (id) opening.delete(id);
  }
}

/** Close session `id` once nothing has run in it for a while. */
function idleLater(entry: Open) {
  clearTimeout(entry.idle);
  entry.idle = setTimeout(() => {
    if (entry.run && !entry.run.done) return;
    open.delete(entry.session.id);
    void entry.session.close().catch(() => {});
  }, IDLE_MS);
  entry.idle.unref?.();
}

function publish(run: Run, message: ClientMessage) {
  const line = `${JSON.stringify(message)}\n`;
  run.lines.push(line);
  for (const reader of run.readers) reader.write(line);
}

/** What one engine event becomes on the page, if anything; sub-agents show only as activity. */
function toClient({ event, parent }: EventEnvelope, asked: boolean): ClientMessage | undefined {
  switch (event.type) {
    case "agent.started":
      return parent ? { type: "agent", label: event.label ?? event.agent } : undefined;
    case "tool.called":
      // An agent shows as its own row, the questions as their form, the plan as its checklist.
      if (event.name === AGENT_TOOL || event.name === ASK_TOOL || event.name === "update_plan")
        return undefined;
      return { type: "tool", ...toolActivity(event.name, event.label) };
    case "plan.updated":
      return parent ? undefined : { type: "plan", steps: event.steps };
    case "model.text.delta":
      return parent ? undefined : { type: "delta", text: event.text };
    case "notice":
      return parent || event.level === "info"
        ? undefined
        : { type: "notice", text: noticeText(event.code, event.text, event.retry) };
    case "question.asked":
      return parent ? undefined : { type: "questions", questions: event.questions };
    case "turn.completed":
      // A turn that asked ends with its questions, shown as their form, not as an answer.
      return asked ? undefined : { type: "answer", html: answerHtml(event.answer, event.sources ?? []) };
    case "turn.failed":
      return { type: "error", text: errorText(event.error) };
    default:
      return undefined;
  }
}

/** Why a question cannot start now, said to the page; anything else is a failure of the server. */
export class Refused extends Error {
  constructor(
    readonly status: number,
    text: string,
  ) {
    super(text);
  }
}

export function runningCount(): number {
  return [...runs.values()].filter((run) => !run.done).length;
}

/** Whether session `id` is answering a question now. */
export function isRunning(id: string): boolean {
  const run = open.get(id)?.run;
  return run !== undefined && !run.done;
}

export function runningIn(id: string): string | undefined {
  const run = open.get(id)?.run;
  return run && !run.done ? run.id : undefined;
}

/** Ask `question` in session `id` (a new session when none) in `mode`; the run that answers it. */
export async function ask(question: string, id: string | undefined, mode: Mode): Promise<Run> {
  if (id && isRunning(id)) throw new Refused(409, "Session ini masih menjawab pertanyaan sebelumnya.");
  let entry: Open;
  try {
    entry = await take(id);
  } catch (error) {
    if (error instanceof SessionError) throw new Refused(409, error.message);
    throw error;
  }
  clearTimeout(entry.idle);
  const controller = new AbortController();
  const run: Run = {
    id: crypto.randomUUID(),
    session: entry.session.id,
    lines: [],
    readers: new Set(),
    done: false,
    stop: () => controller.abort(),
  };
  runs.set(run.id, run);
  entry.run = run;
  publish(run, { type: "question", text: question, mode, ranPlan: question === RUN_PLAN });
  publish(run, { type: "session", id: run.session });
  for (const notice of entry.notices.splice(0)) publish(run, { type: "notice", text: notice });
  void answer(entry, run, question, mode, controller.signal);
  return run;
}

async function answer(entry: Open, run: Run, question: string, mode: Mode, signal: AbortSignal) {
  let asked = false;
  let worked = false;
  let failed = false;
  let status = "failed";
  try {
    const turn = entry.session.ask(question, { mode, signal });
    signal.addEventListener("abort", () => turn.cancel(), { once: true });
    for await (const envelope of turn.events) {
      const { event, parent } = envelope;
      if (!parent && event.type === "question.asked") asked = true;
      if (!parent && event.type === "tool.called" && carriesOut(event)) worked = true;
      if (event.type === "turn.failed") failed = true;
      const message = toClient(envelope, asked);
      if (message) publish(run, message);
    }
    status = (await turn.outcome).status;
    // The terminal's rule: asked in plan mode, ended, without asking the user or carrying research out.
    if (mode === "plan" && status === "completed" && !asked && !worked) publish(run, { type: "planReady" });
  } catch (error) {
    if (!failed) publish(run, { type: "error", text: engineErrorText(error) });
    status = signal.aborted ? "cancelled" : "failed";
  } finally {
    publish(run, { type: "done", status });
    run.done = true;
    for (const reader of run.readers) reader.end();
    run.readers.clear();
    setTimeout(() => runs.delete(run.id), KEEP_FINISHED_MS).unref?.();
    idleLater(entry);
  }
}

/** Send a run's messages from line `from` on, and the rest as they come until it is done. */
export function attach(run: Run, from: number, res: ServerResponse) {
  res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" });
  res.write(run.lines.slice(from).join(""));
  if (run.done) return res.end();
  run.readers.add(res);
  res.on("close", () => run.readers.delete(res));
}

/** The sessions here, newest first, as `/resume` lists them. */
export async function sessionList() {
  const listed = await listSessions(paths.home);
  return listed.map((summary) => ({
    id: summary.id,
    title: summary.title,
    updated: summary.updated.toISOString(),
    turns: summary.turns,
    running: isRunning(summary.id),
  }));
}

/** Delete session `id`, here and from the Tauric account when sync copies it there. */
export async function removeSession(id: string): Promise<void> {
  const entry = open.get(id);
  if (entry?.run && !entry.run.done) throw new Refused(409, "Session ini masih menjawab; hentikan dulu.");
  if (entry) {
    clearTimeout(entry.idle);
    open.delete(id);
    await entry.session.close();
  }
  const settings = await loadSettings(process.env, { paths });
  const remote = settings.sync && settings.tauricKey ? tauricSessions(settings.tauricKey) : undefined;
  try {
    await deleteSession(paths.home, id, remote);
  } catch (error) {
    if (error instanceof SessionError) throw new Refused(409, error.message);
    throw error;
  }
}

/** Stop every run and close every session, so each turn ends saved and each lock is let go. */
export async function closeAll(): Promise<void> {
  for (const run of runs.values()) run.stop();
  await Promise.allSettled(
    [...open.values()].map(async (entry) => {
      clearTimeout(entry.idle);
      await entry.session.close();
    }),
  );
  open.clear();
}
