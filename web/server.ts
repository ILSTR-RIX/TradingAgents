// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * A browser front end for the CLI: each question runs `tradingagents -p <question> --json --ask` (with
 * `--resume <id>` to go on in a session). A run belongs to the server, not to the request that started
 * it: its messages are kept, so a page that reloads or loses its connection attaches again where it left
 * off, and only Stop ends it. Built with Bun into one executable beside the CLI's (`npm run compile:web`).
 *
 * Signing in (WEB_USER, WEB_PASSWORD) sets a SameSite=Strict cookie; every POST must be JSON and, when the
 * browser says where it comes from, from this origin. Failed sign-ins are limited per address and overall.
 * Runs and sign-ins live in memory: a restart stops the runs and signs everyone out.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Marked } from "marked";
import { homeDir, SESSIONS_DIR } from "../src/config/index.js";
import {
  ASK_TOOL,
  type EventEnvelope,
  numberCitations,
  parseEnvelope,
  type Question,
  type Source,
  sourceLine,
} from "../src/contracts/index.js";
import { SESSION_ID } from "../src/engine/engine.js";
import { readLog } from "../src/store/index.js";
import page from "./index.html" with { type: "text" };

const PORT = Number(process.env.PORT ?? 3000);
const BIN = process.env.TRADINGAGENTS_BIN ?? "tradingagents";
const USER = process.env.WEB_USER ?? "admin";
const PASSWORD = process.env.WEB_PASSWORD ?? "";
const MAX_RUNS = Math.max(1, Number(process.env.WEB_MAX_RUNS ?? 2));
const SIGN_IN_MS = Math.max(1, Number(process.env.WEB_SESSION_DAYS ?? 7)) * 86_400_000;
const MAX_BODY = 64 * 1024;
/** A finished run's messages are kept this long for a page to collect; the session file has them after. */
const KEEP_FINISHED_MS = 15 * 60_000;
/** Proxies end a response that sends nothing for a while (often 60s); a running one says it is alive. */
const HEARTBEAT_MS = 15_000;
/** Failed sign-ins allowed per window, from one address and from all of them. */
const FAILURES = { window: 15 * 60_000, perAddress: 5, overall: 50 };
const COOKIE = "ta_auth";
/** The CLI's exit codes (docs/usage.md), and SIGTERM's when Stop ended the question. */
const STATUS: Record<number, string> = { 0: "completed", 3: "capped", 130: "cancelled", 143: "cancelled" };

if (!PASSWORD) {
  console.error("WEB_PASSWORD is not set: refusing to serve questions that spend this server's keys.");
  process.exit(2);
}

const sessionsDir = join(homeDir(), SESSIONS_DIR);
/**
 * The child's environment: the server's, less its own login, and less variables set empty (Compose sets
 * every one it lists, and the CLI warns on each empty one, on every question).
 */
const childEnv: NodeJS.ProcessEnv = Object.fromEntries(
  Object.entries({ ...process.env, TRADINGAGENTS_NO_UPDATE_CHECK: "1" }).filter(
    ([name, value]) => name !== "WEB_PASSWORD" && value?.trim(),
  ),
);

// --- signing in ---------------------------------------------------------------------------------------

const digest = (text: string) => createHash("sha256").update(text).digest();
/** Signed-in browsers: the hash of each cookie's token, and when it expires. */
const signedIn = new Map<string, number>();
/** Failed sign-ins by address ("*" for all of them): how many, and when the count starts again. */
const failures = new Map<string, { count: number; resets: number }>();

function tokenOf(req: IncomingMessage): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE && value) return digest(value).toString("hex");
  }
  return undefined;
}

function isSignedIn(req: IncomingMessage): boolean {
  const token = tokenOf(req);
  const expires = token ? signedIn.get(token) : undefined;
  if (!token || expires === undefined) return false;
  if (expires > Date.now()) return true;
  signedIn.delete(token);
  return false;
}

/**
 * The client's address. Behind Coolify's proxy the last X-Forwarded-For entry is the one the proxy saw;
 * entries before it are the client's own say.
 */
function addressOf(req: IncomingMessage): string {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "")
    .split(",")
    .at(-1)
    ?.trim();
  return forwarded || req.socket.remoteAddress || "unknown";
}

/** The failure count of `key` now, started again once its window has passed. */
function failuresOf(key: string): { count: number; resets: number } {
  const now = Date.now();
  const current = failures.get(key);
  if (current && current.resets > now) return current;
  const fresh = { count: 0, resets: now + FAILURES.window };
  failures.set(key, fresh);
  return fresh;
}

const isHttps = (req: IncomingMessage) => req.headers["x-forwarded-proto"] === "https";

async function signIn(req: IncomingMessage, res: ServerResponse) {
  const address = failuresOf(addressOf(req));
  const overall = failuresOf("*");
  if (address.count >= FAILURES.perAddress || overall.count >= FAILURES.overall) {
    const wait = Math.ceil((Math.max(address.resets, overall.resets) - Date.now()) / 1000);
    res.setHeader("retry-after", String(wait));
    return json(res, 429, { error: `Too many failed sign-ins; try again in ${Math.ceil(wait / 60)} min.` });
  }
  const body = await readJson(req);
  if (typeof body === "string") return json(res, 400, { error: body });
  const user = "user" in body && typeof body.user === "string" ? body.user : "";
  const password = "password" in body && typeof body.password === "string" ? body.password : "";
  // Both compared in full, in constant time, so neither says which was wrong.
  const userOk = timingSafeEqual(digest(user), digest(USER));
  const passwordOk = timingSafeEqual(digest(password), digest(PASSWORD));
  if (!userOk || !passwordOk) {
    address.count++;
    overall.count++;
    return json(res, 401, { error: "Wrong user or password." });
  }
  const token = randomBytes(32).toString("base64url");
  signedIn.set(digest(token).toString("hex"), Date.now() + SIGN_IN_MS);
  const secure = isHttps(req) ? "; Secure" : "";
  res.setHeader(
    "set-cookie",
    `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SIGN_IN_MS / 1000}${secure}`,
  );
  json(res, 200, { ok: true });
}

function signOut(req: IncomingMessage, res: ServerResponse) {
  const token = tokenOf(req);
  if (token) signedIn.delete(token);
  res.setHeader("set-cookie", `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  json(res, 200, { ok: true });
}

/**
 * Whether a POST may change anything: JSON only (a cross-site form cannot send it without asking first),
 * and from this origin when the browser names one.
 */
function sameOriginJson(req: IncomingMessage): boolean {
  if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return req.headers["sec-fetch-site"] !== "cross-site";
  const host = req.headers["x-forwarded-host"] ?? req.headers.host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// --- what the page is sent ----------------------------------------------------------------------------

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Markdown for the page: raw HTML is shown as text, images as their alt text, and only http(s) links kept. */
const markdown = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text),
    link({ href, tokens }) {
      const text = this.parser.parseInline(tokens);
      if (!/^(https?:|mailto:)/i.test(href)) return text;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

function answerHtml(answer: string, sources: Source[]): string {
  const body = markdown.parse(numberCitations(answer, sources).trim(), { async: false });
  const list = sources.map((source) => `<li>${escapeHtml(sourceLine(source))}</li>`).join("");
  return list ? `${body}<h4>Sources</h4><ul class="sources">${list}</ul>` : body;
}

type ClientMessage =
  | { type: "question"; text: string }
  | { type: "session"; id: string }
  | { type: "activity" | "delta" | "notice" | "error"; text: string }
  | { type: "questions"; questions: Question[] }
  | { type: "answer"; html: string }
  | { type: "done"; status: string };

/**
 * What one CLI event becomes on the page, if anything; sub-agents show only as activity. A turn that asked
 * ends with its questions, which the page shows as a form: its closing text is not shown as an answer.
 */
function toClient({ event, parent, session }: EventEnvelope, asked: boolean): ClientMessage | undefined {
  switch (event.type) {
    case "turn.started":
      return { type: "session", id: session };
    case "agent.started":
      return parent ? { type: "activity", text: `${event.label ?? event.agent} is researching` } : undefined;
    case "tool.called":
      // The questions it asks show as their form.
      return event.name === ASK_TOOL ? undefined : { type: "activity", text: `${event.name} ${event.label}` };
    case "model.text.delta":
      return parent ? undefined : { type: "delta", text: event.text };
    case "notice":
      return parent || event.level === "info" ? undefined : { type: "notice", text: event.text };
    case "question.asked":
      return parent ? undefined : { type: "questions", questions: event.questions };
    case "turn.completed":
      return asked ? undefined : { type: "answer", html: answerHtml(event.answer, event.sources ?? []) };
    case "turn.failed":
      return { type: "error", text: event.error.message };
    default:
      return undefined;
  }
}

// --- runs ---------------------------------------------------------------------------------------------

type Run = {
  id: string;
  session?: string;
  /** Every message so far, as the lines sent; a page attaching at line n is sent the rest. */
  lines: string[];
  readers: Set<ServerResponse>;
  done: boolean;
  stop: () => void;
};

const runs = new Map<string, Run>();
/** The session each running question is in, so a session answers one question at a time. */
const sessionRuns = new Map<string, Run>();

function publish(run: Run, message: ClientMessage) {
  const line = `${JSON.stringify(message)}\n`;
  run.lines.push(line);
  for (const reader of run.readers) reader.write(line);
}

function start(question: string, session: string | undefined): Run {
  const args = ["-p", question, "--json", "--ask", ...(session ? ["--resume", session] : [])];
  const child = spawn(BIN, args, { env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
  const run: Run = {
    id: randomBytes(12).toString("base64url"),
    lines: [],
    readers: new Set(),
    done: false,
    stop: () => {
      if (child.exitCode === null) child.kill("SIGTERM");
    },
  };
  runs.set(run.id, run);
  const claim = (id: string) => {
    run.session = id;
    sessionRuns.set(id, run);
  };
  if (session) claim(session);
  publish(run, { type: "question", text: question });

  let stderr = "";
  let failed = false;
  let asked = false;
  child.stderr.on("data", (chunk: Buffer) => {
    stderr = (stderr + chunk.toString("utf8")).slice(-4000);
  });
  child.on("error", (error) => {
    stderr += error.message;
  });
  createInterface({ input: child.stdout }).on("line", (line) => {
    let input: unknown;
    try {
      input = JSON.parse(line);
    } catch {
      return;
    }
    const parsed = parseEnvelope(input);
    if (!parsed.ok || !parsed.value) return;
    const envelope = parsed.value;
    if (!run.session) claim(envelope.session);
    if (envelope.event.type === "question.asked" && !envelope.parent) asked = true;
    if (envelope.event.type === "turn.failed") failed = true;
    const message = toClient(envelope, asked);
    if (message) publish(run, message);
  });

  // `close` follows `error` too, once the streams are done.
  child.on("close", (exit, signal) => {
    if (run.session && sessionRuns.get(run.session) === run) sessionRuns.delete(run.session);
    const status = STATUS[exit ?? (signal === "SIGTERM" ? 143 : 1)] ?? "failed";
    if (status === "failed" && !failed)
      publish(run, { type: "error", text: stderr.trim() || `exited with ${exit}` });
    publish(run, { type: "done", status });
    run.done = true;
    for (const reader of run.readers) reader.end();
    run.readers.clear();
    setTimeout(() => runs.delete(run.id), KEEP_FINISHED_MS).unref();
  });
  return run;
}

/** Send a run's messages from line `from` on, and the rest as they come until it is done. */
function attach(run: Run, from: number, res: ServerResponse) {
  res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" });
  res.write(run.lines.slice(from).join(""));
  if (run.done) return res.end();
  run.readers.add(res);
  res.on("close", () => run.readers.delete(res));
}

setInterval(() => {
  for (const run of runs.values()) for (const reader of run.readers) reader.write('{"type":"ping"}\n');
}, HEARTBEAT_MS).unref();

// --- a session's history ------------------------------------------------------------------------------

type PastTurn = {
  question: string;
  status: "completed" | "failed" | "cancelled" | "interrupted";
  html?: string;
  error?: string;
  questions?: Question[];
};

/**
 * The turns saved in session `id`, from its file; a turn still running is left to its run, and one that
 * never ended (the server stopped mid-question) is marked interrupted.
 */
async function history(id: string): Promise<PastTurn[] | undefined> {
  let values: unknown[];
  try {
    values = await readLog(join(sessionsDir, `${id}.jsonl`));
  } catch {
    return undefined;
  }
  const turns: (PastTurn & { open?: true })[] = [];
  for (const entry of values) {
    if (!entry || typeof entry !== "object" || !("kind" in entry) || entry.kind !== "event") continue;
    if (!("envelope" in entry)) continue;
    const parsed = parseEnvelope(entry.envelope);
    if (!parsed.ok || !parsed.value || parsed.value.parent) continue;
    const { event } = parsed.value;
    const turn = turns.at(-1);
    if (event.type === "turn.started")
      turns.push({ question: event.question, status: "interrupted", open: true });
    else if (!turn?.open) continue;
    else if (event.type === "question.asked") turn.questions = event.questions;
    else if (event.type === "turn.completed") {
      turn.status = "completed";
      if (!turn.questions) turn.html = answerHtml(event.answer, event.sources ?? []);
      delete turn.open;
    } else if (event.type === "turn.failed") {
      Object.assign(turn, { status: "failed", error: event.error.message });
      delete turn.open;
    } else if (event.type === "turn.cancelled") {
      turn.status = "cancelled";
      delete turn.open;
    }
  }
  if (sessionRuns.has(id) && turns.at(-1)?.open) turns.pop();
  return turns.map(({ open: _open, ...turn }) => turn);
}

// --- HTTP ---------------------------------------------------------------------------------------------

function json(res: ServerResponse, status: number, body: object) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

/** The request's JSON object, or what is wrong with it. */
async function readJson(req: IncomingMessage): Promise<object | string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) return "The request is larger than 64 KiB.";
    chunks.push(chunk);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return body && typeof body === "object" ? body : "The request is not a JSON object.";
  } catch {
    return "The request is not JSON.";
  }
}

async function ask(req: IncomingMessage, res: ServerResponse) {
  const body = await readJson(req);
  if (typeof body === "string") return json(res, 400, { error: body });
  const question = "question" in body && typeof body.question === "string" ? body.question.trim() : "";
  const session = "session" in body && body.session ? body.session : undefined;
  if (!question) return json(res, 400, { error: "The question is empty." });
  if (session !== undefined && (typeof session !== "string" || !SESSION_ID.test(session)))
    return json(res, 400, { error: "That is not a session id." });
  if (session && sessionRuns.has(session))
    return json(res, 409, { error: "This session is still answering a question." });
  const running = [...runs.values()].filter((run) => !run.done).length;
  if (running >= MAX_RUNS)
    return json(res, 429, { error: `${MAX_RUNS} questions are running already; try again soon.` });
  json(res, 200, { run: start(question, session).id });
}

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy":
    "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  if (path === "/healthz") return json(res, 200, { ok: true });
  if (req.method === "GET" && path === "/") {
    res.writeHead(200, HEADERS);
    return res.end(page);
  }
  if (req.method === "POST" && !sameOriginJson(req))
    return json(res, 403, { error: "Requests must be JSON from this site." });
  if (req.method === "POST" && path === "/api/login") return signIn(req, res);
  if (!isSignedIn(req)) return json(res, 401, { error: "Sign in first." });
  if (req.method === "GET" && path === "/api/me") return json(res, 200, { user: USER });
  if (req.method === "POST" && path === "/api/logout") return signOut(req, res);
  if (req.method === "POST" && path === "/api/ask") return ask(req, res);

  const runPath = /^\/api\/runs\/([\w-]+)(\/events|\/stop)$/.exec(path);
  const run = runPath ? runs.get(runPath[1] as string) : undefined;
  if (runPath && !run) return json(res, 404, { error: "That question is no longer kept." });
  if (run && req.method === "GET" && runPath?.[2] === "/events")
    return attach(run, Math.max(0, Number(url.searchParams.get("from")) || 0), res);
  if (run && req.method === "POST" && runPath?.[2] === "/stop") {
    run.stop();
    return json(res, 200, { ok: true });
  }

  const sessionPath = /^\/api\/sessions\/([^/]+)$/.exec(path);
  if (req.method === "GET" && sessionPath) {
    const id = sessionPath[1] as string;
    const turns = SESSION_ID.test(id) ? await history(id) : undefined;
    if (!turns) return json(res, 404, { error: "There is no such session here." });
    return json(res, 200, { turns, running: sessionRuns.get(id)?.id ?? null });
  }
  json(res, 404, { error: "Not found." });
}

const server = createServer((req, res) => {
  route(req, res).catch((error: unknown) => {
    if (res.headersSent) res.end();
    else json(res, 500, { error: String(error) });
  });
});

const stop = () => {
  for (const run of runs.values()) run.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

server.listen(PORT, "0.0.0.0", () => console.log(`TradingAgents web on port ${PORT}`));
