// Copyright 2026 ILSTR-RIX
// SPDX-License-Identifier: Apache-2.0
/**
 * The engine, run in this process as the terminal runs it: one Session per conversation, on the model the
 * settings choose (a resumed session on its own model while it can still be used). A session is opened on
 * its first question and closed once idle, so the terminal (`docker exec`) can take it up again.
 *
 * Each question is a Run: its messages are kept so a page that reloads or reconnects attaches where it left
 * off, and only Stop (or the server stopping) ends it.
 *
 * `/model` on the page chooses the model the open session runs on from its next question, and the one new
 * sessions start on. That choice is kept in web.json: the environment names the server's model for the
 * terminal too, and the page's choice is put over it only here.
 */
import { mkdir, readFile } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { resolveStartup, type StartupDeps } from "../src/cli/startup.js";
import {
  addToHistory,
  limitFlags,
  loadHistory,
  loadSettings,
  resolveLimits,
  resolvePaths,
  SESSIONS_DIR,
} from "../src/config/index.js";
import {
  APP_NAME,
  carriesOut,
  errorText as engineErrorText,
  type Mode,
  type ModelRoute,
  message,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  type ProviderId,
  REASONING_LEVELS,
  type ReasoningLevel,
  type RouteName,
  VERSION,
} from "../src/contracts/index.js";
import { REQUEST_MS } from "../src/contracts/limits.js";
import {
  agentLimitProblems,
  BUILT_IN,
  type Catalog,
  chatgptAuth,
  createEngine,
  dataToolNames,
  deleteSession,
  type EngineBuilder,
  listSessions,
  loadCatalog,
  modelReplayKey,
  modelsOf,
  offeredLevels,
  resolveContextWindow,
  routeOf,
  Session,
  SessionError,
  type SyncSetup,
  savedRoute,
  sendPendingDeletions,
  tauricSessions,
} from "../src/engine/index.js";
import { writeAtomic } from "../src/store/index.js";
import { RUN_PLAN } from "./history.js";
import { type ClientMessage, TurnView } from "./view.js";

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

// --- what the page chose: the model new sessions start on, and limits ------------------------------------

const STATE_FILE = join(paths.home, "web.json");
/**
 * What the page chose, kept in web.json: the model new sessions start on (/model; the settings' own when
 * none), and limits over config.json's, written as `--limit` flags are (/limit).
 */
let state: { model?: RouteName; limits?: string[] } = {};

/** The page's limits as a settings layer, over config.json's as the command line's would be. */
const limitLayer = () => limitFlags(state.limits ?? []).layer;

const saveState = () => writeHome("web.json", `${JSON.stringify(state, null, 2)}\n`);

/** Replace file `name` in the data folder, made first when nothing has been kept there yet; owner-only. */
export async function writeHome(name: string, text: string): Promise<void> {
  await mkdir(paths.home, { recursive: true, mode: 0o700 });
  await writeAtomic(join(paths.home, name), text, { mode: 0o600 });
}

/** A route as the page or web.json gives it, or undefined when it is not one. */
export function routeFrom(value: unknown): RouteName | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { provider, model, reasoning } = value as Record<string, unknown>;
  if (!PROVIDER_IDS.includes(provider as ProviderId)) return undefined;
  if (typeof model !== "string" || !model.trim() || model.length > 200) return undefined;
  if (
    reasoning !== undefined &&
    reasoning !== "provider-default" &&
    !(REASONING_LEVELS as readonly unknown[]).includes(reasoning)
  )
    return undefined;
  return {
    provider: provider as ProviderId,
    model: model.trim(),
    ...(reasoning ? { reasoning: reasoning as ReasoningLevel } : {}),
  };
}

/** Read what the page chose before the server last stopped; what cannot be used is said and left out. */
export async function loadState(): Promise<string[]> {
  let text: string;
  try {
    text = await readFile(STATE_FILE, "utf8");
  } catch {
    return [];
  }
  let saved: { model?: unknown; limits?: unknown };
  try {
    saved = JSON.parse(text);
  } catch {
    return [`${STATE_FILE}: bukan JSON; memakai model dan batas dari pengaturan.`];
  }
  const problems: string[] = [];
  const model = saved.model === undefined ? undefined : routeFrom(saved.model);
  if (saved.model !== undefined && !model)
    problems.push(`${STATE_FILE}: model tidak dikenali; memakai model dari pengaturan.`);
  const limits = Array.isArray(saved.limits)
    ? saved.limits.filter((flag): flag is string => typeof flag === "string")
    : [];
  const refused = limitProblems(limits);
  if (refused.length) problems.push(`${STATE_FILE}: batas tidak dipakai: ${refused.join("; ")}`);
  state = { ...(model ? { model } : {}), ...(limits.length && !refused.length ? { limits } : {}) };
  return problems;
}

/** What is wrong with limits written as `--limit` flags, as the terminal says it; none when they can be used. */
function limitProblems(flags: readonly string[]): string[] {
  const { layer, problems } = limitFlags(flags);
  const resolved = resolveLimits(layer);
  return [...problems, ...resolved.problems, ...agentLimitProblems(resolved.limits, catalog)];
}

/** A route as startup flags, as `--model` and `--reasoning` would give it. */
const flagsOf = (route: RouteName) => ({
  model: `${route.provider}/${route.model}`,
  ...(route.reasoning ? { reasoning: route.reasoning } : {}),
});

// --- sessions -------------------------------------------------------------------------------------------

type Open = {
  session: Session;
  run?: Run;
  idle?: NodeJS.Timeout;
  notices: string[];
  /** The model it runs on now, and that model's context window. */
  model: ModelRoute;
  window: number;
};

export type Run = {
  id: string;
  session: string;
  /** Every message so far, as the lines sent; a page attaching at line n is sent the rest. */
  lines: string[];
  readers: Set<ServerResponse>;
  done: boolean;
  stop: () => void;
};

const open = new Map<string, Open>();
/** Sessions being opened, so two requests for one do not both try to take it. */
const opening = new Map<string, Promise<Open>>();
export const runs = new Map<string, Run>();

const startupDeps = (resumeId: string | undefined): StartupDeps => ({
  load: (flags) => loadSettings(process.env, { flags, paths, limits: limitLayer() }),
  signedIn: () =>
    chatgptAuth(paths.chatgptAuth)
      .canUsePlan()
      .catch(() => false),
  savedRoute: async () => (resumeId ? savedRoute(paths.home, resumeId) : undefined),
});

/**
 * The settings a session runs with: on `route` when one is given (/model), else a resumed session on its
 * own route, else a new one on the page's choice or the settings'. Refused (SessionError) with why when
 * that model cannot be used now.
 */
async function settingsFor(resumeId: string | undefined, route?: RouteName) {
  const flags = route ? flagsOf(route) : !resumeId && state.model ? flagsOf(state.model) : {};
  const startup = await resolveStartup(flags, startupDeps(route ? undefined : resumeId), {
    interactive: false,
  });
  if (startup.kind !== "ready" || !startup.settings.model)
    throw new SessionError(startup.kind === "stop" ? startup.reason.trim() : message("app.noModelNow"));
  return { settings: startup.settings, model: startup.settings.model, notices: startup.notices };
}

/** What a session runs with (see settingsFor): its engine, its context window, and where it is copied. */
async function runsOn(resumeId: string | undefined, route?: RouteName) {
  const { settings, model, notices } = await settingsFor(resumeId, route);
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
  return { model, window: context.window, build, sync, notices: [...notices, ...assumed] };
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
    entry = { session, notices: on.notices, model: on.model, window: on.window };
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

/** Session `id` opened here for a request that needs it, a refusal the page can say when it cannot be. */
async function taken(id: string | undefined): Promise<Open> {
  try {
    return await take(id);
  } catch (error) {
    if (error instanceof SessionError) throw new Refused(409, error.message);
    throw error;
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

/** Why a request cannot be done now, said to the page; anything else is a failure of the server. */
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
  const entry = await taken(id);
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
  publish(run, { type: "question", text: question, mode, ranPlan: question === RUN_PLAN, at: Date.now() });
  publish(run, { type: "session", id: run.session });
  for (const notice of entry.notices.splice(0)) publish(run, { type: "notice", text: notice });
  void answer(entry, run, question, mode, controller.signal);
  return run;
}

async function answer(entry: Open, run: Run, question: string, mode: Mode, signal: AbortSignal) {
  const view = new TurnView();
  let worked = false;
  let failed = false;
  let status = "failed";
  try {
    const turn = entry.session.ask(question, { mode, signal });
    signal.addEventListener("abort", () => turn.cancel(), { once: true });
    for await (const envelope of turn.events) {
      const { event, parent } = envelope;
      if (!parent && event.type === "tool.called" && carriesOut(event)) worked = true;
      if (event.type === "turn.failed") failed = true;
      for (const message of view.take(envelope)) publish(run, message);
    }
    status = (await turn.outcome).status;
    // The terminal's rule: asked in plan mode, ended, without asking the user or carrying research out.
    if (mode === "plan" && status === "completed" && !view.asked && !worked)
      publish(run, { type: "planReady" });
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

// --- /model, /status, /agents, /skills ------------------------------------------------------------------

/** The model session `id` runs on (its own when it is not open here), or new sessions start on. */
async function routeNow(id: string | undefined): Promise<RouteName | undefined> {
  const entry = id ? open.get(id) : undefined;
  if (entry) return routeOf(entry.model);
  if (id) return savedRoute(paths.home, id).catch(() => undefined);
  if (state.model) return state.model;
  const settings = await loadSettings(process.env, { paths });
  return settings.model ? routeOf(settings.model) : settings.choice;
}

type ModelChoice = { id: string; name: string; group?: string; context?: number; levels: string[] };

/** The models an OpenAI-compatible server lists, with their context windows; none when it cannot be asked. */
async function serverModels(server: { baseURL: string; apiKey?: string }): Promise<ModelChoice[]> {
  try {
    const response = await fetch(`${server.baseURL.replace(/\/+$/, "")}/models`, {
      headers: server.apiKey ? { Authorization: `Bearer ${server.apiKey}` } : {},
      signal: AbortSignal.timeout(REQUEST_MS.modelProbe * 2),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as {
      data?: { id?: unknown; context_length?: unknown; max_model_len?: unknown }[];
    };
    return (body.data ?? []).flatMap((entry) => {
      if (typeof entry.id !== "string") return [];
      const context = entry.context_length ?? entry.max_model_len;
      const slash = entry.id.indexOf("/");
      return [
        {
          id: entry.id,
          name: entry.id,
          ...(slash > 0 ? { group: entry.id.slice(0, slash) } : {}),
          ...(typeof context === "number" && context > 0 ? { context } : {}),
          levels: [],
        },
      ];
    });
  } catch {
    return [];
  }
}

/**
 * What `/model` offers: each provider that can be used here and its models (a server's as it lists them),
 * with the levels each can reason at, and the model session `id` (or a new session) runs on now.
 */
export async function modelChoices(id: string | undefined) {
  const settings = await loadSettings(process.env, { paths });
  const signedIn = await chatgptAuth(paths.chatgptAuth)
    .canUsePlan()
    .catch(() => false);
  // The server's address and key, as a model on it would be reached.
  const server = (await loadSettings(process.env, { paths, flags: { model: "openai-compatible/-" } })).model;
  const providers = PROVIDER_IDS.filter((provider) =>
    provider === "chatgpt"
      ? signedIn
      : provider === "openai-compatible"
        ? server?.provider === "openai-compatible"
        : settings.connected.includes(provider),
  );
  const listed = await Promise.all(
    providers.map(async (provider) => ({
      id: provider,
      label: PROVIDER_LABELS[provider],
      models:
        provider === "openai-compatible"
          ? server?.provider === "openai-compatible"
            ? await serverModels(server)
            : []
          : modelsOf(provider).map(
              ({ id: model, name, family, context }): ModelChoice => ({
                id: model,
                name,
                ...(family ? { group: family } : {}),
                ...(context ? { context } : {}),
                levels: offeredLevels(provider, model),
              }),
            ),
    })),
  );
  return { current: (await routeNow(id)) ?? null, providers: listed };
}

/**
 * Run session `id` (when given) on `route` from its next question, and start new sessions on it; refused
 * with why when it cannot be used now. What the switch has to say (an assumed context window) is returned.
 */
export async function chooseModel(route: RouteName, id: string | undefined): Promise<string[]> {
  if (id && isRunning(id)) throw new Refused(409, "/model bisa dipakai setelah jawaban ini selesai.");
  let on: Awaited<ReturnType<typeof runsOn>>;
  try {
    on = await runsOn(undefined, route);
  } catch (error) {
    if (error instanceof SessionError) throw new Refused(400, error.message);
    throw error;
  }
  const named = routeOf(on.model);
  if (id) {
    const entry = await taken(id);
    entry.session.switchTo({
      build: on.build,
      route: named,
      replayKey: modelReplayKey(on.model),
      ...(on.sync ? { sync: on.sync } : {}),
    });
    entry.model = on.model;
    entry.window = on.window;
    idleLater(entry);
  }
  state = { ...state, model: named };
  await saveState();
  return on.notices;
}

/** What `/status` says of session `id`, or of a new one: as the terminal's rows. */
export async function statusOf(id: string | undefined) {
  const settings = await loadSettings(process.env, { paths });
  const route = await routeNow(id);
  const window = id ? open.get(id)?.window : undefined;
  const rows: [string, string | undefined][] = [
    ["model", route ? `${route.model} (${PROVIDER_LABELS[route.provider]})` : message("app.noModelNow")],
    ["reasoning", route?.reasoning],
    ["context", window ? message("app.tokens", { count: window }) : undefined],
    ["data", message(settings.tauricKey ? "app.dataTauric" : "app.dataYahoo")],
    [
      "sync",
      message("app.syncState", {
        state: !settings.syncAsked
          ? "unset"
          : !settings.sync
            ? "off"
            : settings.tauricKey
              ? "on"
              : "onWithoutKey",
      }),
    ],
    ["session", id ?? "baru"],
    ["versi", VERSION],
  ];
  return rows.flatMap(([name, text]) => (text === undefined ? [] : [{ name, text }]));
}

/** A count or a duration of a limit as it is written: 30, 20m, 90s. */
function limitText(value: number | undefined, duration = false): string {
  if (value === undefined) return "tanpa batas";
  if (!duration) return String(value);
  for (const [unit, ms] of [
    ["h", 3_600_000],
    ["m", 60_000],
  ] as const)
    if (value % ms === 0) return `${value / ms}${unit}`;
  return `${Math.round(value / 1_000)}s`;
}

/** What `/limit` shows: the limits a question runs under now, and those the page set over config.json's. */
export async function limitsNow() {
  const { limits } = await loadSettings(process.env, { paths, limits: limitLayer() });
  const rows: [string, string][] = [
    ["question.steps", limitText(limits.question.steps)],
    ["question.tokens", limitText(limits.question.tokens)],
    ["question.time", limitText(limits.question.timeMs, true)],
    ["subagentsPerQuestion", limitText(limits.subagentsPerQuestion)],
    ...Object.entries(limits.agents).flatMap(([name, own]) => [
      ...(own.steps !== undefined
        ? [[`agents.${name}.steps`, limitText(own.steps)] as [string, string]]
        : []),
      ...(own.tokens !== undefined
        ? [[`agents.${name}.tokens`, limitText(own.tokens)] as [string, string]]
        : []),
      ...(own.timeMs !== undefined
        ? [[`agents.${name}.time`, limitText(own.timeMs, true)] as [string, string]]
        : []),
    ]),
  ];
  return { rows: rows.map(([name, text]) => ({ name, text })), set: state.limits ?? [] };
}

/**
 * `/limit key=value …` (over what the page set before, key by key) or `/limit reset`: the limits new
 * questions run under, in session `id` from its next question and in new sessions. Refused with what is
 * wrong, as the terminal says it of `--limit`, and nothing changes.
 */
export async function setLimits(change: { set: string[] } | { reset: true }, id: string | undefined) {
  if (id && isRunning(id)) throw new Refused(409, "/limit bisa dipakai setelah jawaban ini selesai.");
  const keyOf = (flag: string) => flag.slice(0, flag.indexOf("=")).trim();
  const given = "set" in change ? change.set.map((flag) => flag.trim()).filter(Boolean) : [];
  const limits =
    "reset" in change
      ? []
      : [
          ...(state.limits ?? []).filter((flag) => !given.some((one) => keyOf(one) === keyOf(flag))),
          ...given,
        ];
  const refused = limitProblems(limits);
  if (refused.length) throw new Refused(400, refused.join("\n"));
  const { limits: _, ...rest } = state;
  state = { ...rest, ...(limits.length ? { limits } : {}) };
  await saveState();
  // The open session goes on, on its own model, under the new limits from its next question.
  const entry = id ? open.get(id) : undefined;
  if (entry) {
    const on = await runsOn(undefined, routeOf(entry.model));
    entry.session.switchTo({
      build: on.build,
      route: routeOf(on.model),
      replayKey: modelReplayKey(on.model),
      ...(on.sync ? { sync: on.sync } : {}),
    });
    entry.window = on.window;
  }
  return limitsNow();
}

/** Earlier questions for Up/Down and Ctrl+R, oldest first: the terminal's own, shared with it. */
export const pastQuestions = () => loadHistory(paths);

let remembering: Promise<unknown> = Promise.resolve();
/** Keep `question` among the earlier questions, one write at a time; a list that cannot be kept is said. */
export function remember(question: string) {
  remembering = remembering
    .then(() => addToHistory(question, paths))
    .catch((error: unknown) =>
      console.warn(message("app.historyUnsaved", { reason: engineErrorText(error) })),
    );
}

/**
 * The agents or skills there are, built-in first, each marked with whether the main agent may use it in
 * session `id` (or a new one): an agent needs every data source it names, which a Tauric key adds.
 */
export async function catalogOf(kind: "agents" | "skills", id: string | undefined) {
  const items = catalog?.[kind] ?? [];
  const entry = id ? open.get(id) : undefined;
  let offered: string[];
  if (entry) offered = entry.session.engine.offered()[kind];
  else {
    // What a session would offer, from an engine made only to ask: nothing is sent or written.
    const { settings, model } = await settingsFor(id);
    offered = createEngine({
      model,
      ...(settings.tauricKey ? { tauricKey: settings.tauricKey } : {}),
      version: VERSION,
      dataDir: paths.home,
      ...(catalog ? { catalog } : {}),
    }).offered()[kind];
  }
  return items.map(({ name, description, source }) => ({
    name,
    // A built-in one's description in the catalog's language; the model reads the file's own.
    description:
      source === BUILT_IN
        ? message("app.catalogDescription", {
            kind: kind === "agents" ? "agent" : "skill",
            name,
            description,
          }).trim()
        : description.trim(),
    builtIn: source === BUILT_IN,
    available: offered.includes(name),
  }));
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
