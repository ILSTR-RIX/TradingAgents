// Copyright 2026 ILSTR-RIX
// SPDX-License-Identifier: Apache-2.0
/**
 * The web front end: TradingAgents' engine run in this process (host.ts), behind a sign-in, with a page in
 * Indonesian. Built with Bun into one executable beside the CLI's (`npm run compile:web`).
 *
 * Signing in (WEB_USER, WEB_PASSWORD) sets a SameSite=Strict cookie; every POST must be JSON and, when the
 * browser says where it comes from, from this origin. Failed sign-ins are limited per address and overall.
 * Runs and sign-ins live in memory: a restart stops the runs (each saved as it ended) and signs everyone out.
 */
import "./env.js";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import logo from "../assets/tauric-logo.svg" with { type: "text" };
import logoDark from "../assets/tauric-logo-dark.svg" with { type: "text" };
import { CHANGELOG } from "../src/cli/changelog.generated.js";
import { type Mode, VERSION } from "../src/contracts/index.js";
import { SESSION_ID } from "../src/engine/engine.js";
import { SessionError } from "../src/engine/index.js";
import { exportMarkdown, exportPdf, planReady, RUN_PLAN, savedEvents } from "./history.js";
import {
  ask,
  attach,
  catalogOf,
  chooseModel,
  closeAll,
  limitsNow,
  loadState,
  loadUserCatalog,
  modelChoices,
  pastQuestions,
  paths,
  Refused,
  remember,
  removeSession,
  routeFrom,
  runningCount,
  runningIn,
  runs,
  sessionList,
  sessionsDir,
  setLimits,
  statusOf,
  writeHome,
} from "./host.js";
import page from "./index.html" with { type: "text" };
import { savedTurns } from "./view.js";

/**
 * The page's images, served to anyone (the sign-in shows them): Tauric Research's wordmark in its light and
 * dark files, and its dot mark (the wordmark's first 112 units, without the name) as the tab's icon, whose
 * rings take the dark file's colour when the browser is dark.
 */
const IMAGES: Record<string, string> = {
  "/logo.svg": logo,
  "/logo-dark.svg": logoDark,
  "/favicon.svg": logo
    .replace(/<path [^>]*\/>\s*/, "")
    .replace('width="993" height="115" viewBox="0 0 993 115"', 'viewBox="0 0 112.4 112.4"')
    .replace(
      /(<svg[^>]*>)/,
      "$1<style>@media (prefers-color-scheme: dark) { rect[stroke] { stroke: #4B4F58 } }</style>",
    ),
};
const IMAGE_HEADERS = {
  "content-type": "image/svg+xml",
  "cache-control": "public, max-age=86400",
  "x-content-type-options": "nosniff",
};

const PORT = Number(process.env.PORT ?? 3000);
const USER = process.env.WEB_USER ?? "admin";
const PASSWORD = process.env.WEB_PASSWORD ?? "";
const MAX_RUNS = Math.max(1, Number(process.env.WEB_MAX_RUNS ?? 2));
const SIGN_IN_MS = Math.max(1, Number(process.env.WEB_SESSION_DAYS ?? 7)) * 86_400_000;
const MAX_BODY = 64 * 1024;
/** Proxies end a response that sends nothing for a while (often 60s); a running one says it is alive. */
const HEARTBEAT_MS = 15_000;
/** Failed sign-ins allowed per window, from one address and from all of them. */
const FAILURES = { window: 15 * 60_000, perAddress: 5, overall: 50 };
const COOKIE = "ta_auth";

if (!PASSWORD) {
  console.error("WEB_PASSWORD is not set: refusing to serve questions that spend this server's keys.");
  process.exit(2);
}
delete process.env.WEB_PASSWORD;

// --- signing in ---------------------------------------------------------------------------------------

const digest = (text: string) => createHash("sha256").update(text).digest();
/**
 * What a cookie's token is kept as: keyed by the user and password, so only its holder can be signed in
 * with it, a new password signs every browser out, and the file it is kept in cannot be used to sign in.
 */
const tokenKey = (token: string) => createHmac("sha256", `${USER}\0${PASSWORD}`).update(token).digest("hex");
/** Signed-in browsers: each cookie's token as kept, and when it expires. Kept in the data folder, so a redeploy signs no one out. */
const signedIn = new Map<string, number>();
const SIGN_INS_FILE = "web-signins.json";
/** Failed sign-ins by address ("*" for all of them): how many, and when the count starts again. */
const failures = new Map<string, { count: number; resets: number }>();

/** The sign-ins kept before the server last stopped, those not yet expired. */
async function loadSignIns() {
  let saved: unknown;
  try {
    saved = JSON.parse(await readFile(join(paths.home, SIGN_INS_FILE), "utf8"));
  } catch {
    return;
  }
  if (!saved || typeof saved !== "object") return;
  for (const [key, expires] of Object.entries(saved))
    if (/^[0-9a-f]{64}$/.test(key) && typeof expires === "number" && expires > Date.now())
      signedIn.set(key, expires);
}

let keeping: Promise<unknown> = Promise.resolve();
/** Keep the sign-ins as they are now, expired ones left out, one write at a time; done before the answer is sent. */
function keepSignIns(): Promise<unknown> {
  const now = Date.now();
  for (const [key, expires] of signedIn) if (expires <= now) signedIn.delete(key);
  const text = `${JSON.stringify(Object.fromEntries(signedIn))}\n`;
  keeping = keeping
    .then(() => writeHome(SIGN_INS_FILE, text))
    .catch((error: unknown) =>
      console.warn(`${SIGN_INS_FILE}: sign-ins could not be kept: ${String(error)}`),
    );
  return keeping;
}

function tokenOf(req: IncomingMessage): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE && value) return tokenKey(value);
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

async function signIn(req: IncomingMessage, res: ServerResponse) {
  const address = failuresOf(addressOf(req));
  const overall = failuresOf("*");
  if (address.count >= FAILURES.perAddress || overall.count >= FAILURES.overall) {
    const wait = Math.ceil((Math.max(address.resets, overall.resets) - Date.now()) / 1000);
    res.setHeader("retry-after", String(wait));
    return json(res, 429, {
      error: `Terlalu banyak percobaan gagal; coba lagi dalam ${Math.ceil(wait / 60)} menit.`,
    });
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
    return json(res, 401, { error: "User atau password salah." });
  }
  const token = randomBytes(32).toString("base64url");
  signedIn.set(tokenKey(token), Date.now() + SIGN_IN_MS);
  await keepSignIns();
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  res.setHeader(
    "set-cookie",
    `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SIGN_IN_MS / 1000}${secure}`,
  );
  json(res, 200, { ok: true });
}

async function signOut(req: IncomingMessage, res: ServerResponse) {
  const token = tokenOf(req);
  if (token && signedIn.delete(token)) await keepSignIns();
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
    if (size > MAX_BODY) return "Permintaan lebih besar dari 64 KiB.";
    chunks.push(chunk);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return body && typeof body === "object" ? body : "Permintaan bukan objek JSON.";
  } catch {
    return "Permintaan bukan JSON.";
  }
}

async function askRoute(req: IncomingMessage, res: ServerResponse) {
  const body = await readJson(req);
  if (typeof body === "string") return json(res, 400, { error: body });
  // Running a proposed plan: the page's own line, asked in auto mode as the terminal does.
  const runPlan = "runPlan" in body && body.runPlan === true;
  const typed = "question" in body && typeof body.question === "string" ? body.question.trim() : "";
  const question = runPlan ? RUN_PLAN : typed;
  const session = "session" in body && body.session ? body.session : undefined;
  const mode: Mode = !runPlan && "mode" in body && body.mode === "plan" ? "plan" : "auto";
  if (!question) return json(res, 400, { error: "Pertanyaannya kosong." });
  if (session !== undefined && (typeof session !== "string" || !SESSION_ID.test(session)))
    return json(res, 400, { error: "Itu bukan id session." });
  if (runningCount() >= MAX_RUNS)
    return json(res, 429, { error: `Sudah ${MAX_RUNS} pertanyaan berjalan; coba lagi sebentar lagi.` });
  const run = await ask(question, session, mode);
  // What was typed in the input is kept for Up and Ctrl+R once the engine took it, as the terminal keeps it.
  if (!runPlan && "history" in body && body.history === true) remember(question);
  json(res, 200, { run: run.id, session: run.session });
}

/** Session `id` as the page shows it again: its turns, the question running in it, its mode, a ready plan. */
async function sessionRoute(res: ServerResponse, id: string) {
  const events = await savedEvents(sessionsDir, id);
  if (!events) return json(res, 404, { error: "Session itu tidak ada di sini." });
  const running = runningIn(id);
  const turns = savedTurns(events, running !== undefined);
  const last = turns.at(-1)?.[0];
  const mode = last?.type === "question" ? last.mode : "auto";
  const ready = !running && planReady(events, id);
  json(res, 200, { turns, running: running ?? null, mode, planReady: ready });
}

/** `/model`: the model chosen for session `session` (when given) and for new sessions. */
async function modelRoute(req: IncomingMessage, res: ServerResponse) {
  const body = await readJson(req);
  if (typeof body === "string") return json(res, 400, { error: body });
  const route = routeFrom(body);
  if (!route) return json(res, 400, { error: "Itu bukan pilihan model." });
  const session = "session" in body && body.session ? body.session : undefined;
  if (session !== undefined && (typeof session !== "string" || !SESSION_ID.test(session)))
    return json(res, 400, { error: "Itu bukan id session." });
  const notices = await chooseModel(route, session);
  json(res, 200, { model: route, notices });
}

/** `/limit key=value …` or `/limit reset`: the limits new questions run under (see setLimits). */
async function limitsRoute(req: IncomingMessage, res: ServerResponse) {
  const body = await readJson(req);
  if (typeof body === "string") return json(res, 400, { error: body });
  const reset = "reset" in body && body.reset === true;
  const set = "set" in body && Array.isArray(body.set) ? body.set : undefined;
  if (!reset && (!set?.length || set.some((flag) => typeof flag !== "string" || flag.length > 200)))
    return json(res, 400, { error: "Tulis batas sebagai key=value, misalnya /limit question.time=20m." });
  const session = "session" in body && body.session ? body.session : undefined;
  if (session !== undefined && (typeof session !== "string" || !SESSION_ID.test(session)))
    return json(res, 400, { error: "Itu bukan id session." });
  json(res, 200, await setLimits(reset ? { reset: true } : { set: set as string[] }, session));
}

/** `/export pdf` (the last answer as a report) or `/export md` (the session's transcript), as a download. */
async function exportRoute(res: ServerResponse, id: string, format: string | null) {
  const events = await savedEvents(sessionsDir, id);
  if (!events) return json(res, 404, { error: "Session itu tidak ada di sini." });
  const name = `tradingagents-${id}`;
  if (format === "md") {
    res.writeHead(200, {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${name}.md"`,
      "cache-control": "no-store",
    });
    return res.end(exportMarkdown(events));
  }
  const pdf = await exportPdf(events, id);
  if (!pdf) return json(res, 404, { error: "Belum ada jawaban untuk dijadikan laporan PDF." });
  res.writeHead(200, {
    "content-type": "application/pdf",
    "content-disposition": `attachment; filename="${name}.pdf"`,
    "cache-control": "no-store",
  });
  res.end(pdf);
}

const PAGE_HEADERS = {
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
    res.writeHead(200, PAGE_HEADERS);
    return res.end(page);
  }
  const image = req.method === "GET" ? IMAGES[path] : undefined;
  if (image) {
    res.writeHead(200, IMAGE_HEADERS);
    return res.end(image);
  }
  if (req.method === "POST" && !sameOriginJson(req))
    return json(res, 403, { error: "Permintaan harus berupa JSON dari situs ini." });
  if (req.method === "POST" && path === "/api/login") return signIn(req, res);
  if (!isSignedIn(req)) return json(res, 401, { error: "Silakan masuk dulu." });
  if (req.method === "GET" && path === "/api/me") return json(res, 200, { user: USER });
  if (req.method === "POST" && path === "/api/logout") return signOut(req, res);
  if (req.method === "POST" && path === "/api/ask") return askRoute(req, res);
  if (req.method === "GET" && path === "/api/sessions")
    return json(res, 200, { sessions: await sessionList() });
  if (req.method === "POST" && path === "/api/model") return modelRoute(req, res);
  if (req.method === "POST" && path === "/api/limits") return limitsRoute(req, res);
  if (req.method === "GET" && path === "/api/limits") return json(res, 200, await limitsNow());
  if (req.method === "GET" && path === "/api/history")
    return json(res, 200, { entries: await pastQuestions() });
  if (req.method === "GET" && path === "/api/changelog")
    return json(res, 200, {
      version: VERSION,
      sections: CHANGELOG.find((entry) => entry.version === VERSION)?.sections ?? [],
    });

  // What the page asks of a session (or of a new one, without `session`).
  const asked = url.searchParams.get("session") || undefined;
  if (asked !== undefined && !SESSION_ID.test(asked))
    return json(res, 400, { error: "Itu bukan id session." });
  if (req.method === "GET" && path === "/api/model") return json(res, 200, await modelChoices(asked));
  if (req.method === "GET" && path === "/api/status") return json(res, 200, { rows: await statusOf(asked) });
  if (req.method === "GET" && (path === "/api/agents" || path === "/api/skills"))
    return json(res, 200, { items: await catalogOf(path === "/api/agents" ? "agents" : "skills", asked) });

  const runPath = /^\/api\/runs\/([\w-]+)\/(events|stop)$/.exec(path);
  if (runPath) {
    const run = runs.get(runPath[1] as string);
    if (!run) return json(res, 404, { error: "Pertanyaan itu sudah tidak disimpan di sini." });
    if (req.method === "GET" && runPath[2] === "events")
      return attach(run, Math.max(0, Number(url.searchParams.get("from")) || 0), res);
    if (req.method === "POST" && runPath[2] === "stop") {
      run.stop();
      return json(res, 200, { ok: true });
    }
  }

  const sessionPath = /^\/api\/sessions\/([^/]+)(\/export|\/delete)?$/.exec(path);
  const id = sessionPath?.[1];
  if (id && SESSION_ID.test(id)) {
    if (req.method === "GET" && !sessionPath?.[2]) return sessionRoute(res, id);
    if (req.method === "GET" && sessionPath?.[2] === "/export")
      return exportRoute(res, id, url.searchParams.get("format"));
    if (req.method === "POST" && sessionPath?.[2] === "/delete") {
      await removeSession(id);
      return json(res, 200, { ok: true });
    }
  }
  json(res, 404, { error: "Tidak ditemukan." });
}

const server = createServer((req, res) => {
  route(req, res).catch((error: unknown) => {
    if (res.headersSent) return res.end();
    if (error instanceof Refused) return json(res, error.status, { error: error.message });
    // A session or a model that cannot be used now, said as the engine says why.
    if (error instanceof SessionError) return json(res, 409, { error: error.message });
    console.error(error);
    json(res, 500, { error: `Kesalahan server: ${String(error)}` });
  });
});

setInterval(() => {
  for (const run of runs.values()) for (const reader of run.readers) reader.write('{"type":"ping"}\n');
}, HEARTBEAT_MS).unref();

let stopping = false;
const stop = () => {
  if (stopping) process.exit(0);
  stopping = true;
  server.close();
  // Each turn stopped ends saved; then every session's lock is let go.
  void closeAll().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 10_000).unref();
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

for (const notice of await loadUserCatalog()) console.warn(`catalog: ${notice}`);
for (const problem of await loadState()) console.warn(problem);
await loadSignIns();
server.listen(PORT, "0.0.0.0", () => console.log(`TradingAgents web on port ${PORT}`));
