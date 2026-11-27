// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * A browser front end for the CLI: each question runs `tradingagents -p <question> --json` (with
 * `--resume <id>` to go on in a session) and its events stream to the page as JSON lines. Built with Bun
 * into one executable beside the CLI's (`npm run compile:web`).
 *
 * Every route but /healthz needs HTTP Basic auth (WEB_USER, WEB_PASSWORD): a question spends the
 * server's model and data keys, so the server refuses to start without a password.
 */
import { spawn } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createInterface } from "node:readline";
import { Marked } from "marked";
import { type EventEnvelope, numberCitations, parseEnvelope, sourceLine } from "../src/contracts/index.js";
import page from "./index.html" with { type: "text" };

const PORT = Number(process.env.PORT ?? 3000);
const BIN = process.env.TRADINGAGENTS_BIN ?? "tradingagents";
const USER = process.env.WEB_USER ?? "admin";
const PASSWORD = process.env.WEB_PASSWORD ?? "";
const MAX_RUNS = Math.max(1, Number(process.env.WEB_MAX_RUNS ?? 2));
const MAX_BODY = 64 * 1024;
const SESSION_ID = /^[A-Za-z0-9_-]{1,100}$/;
/** The CLI's exit codes (docs/usage.md), and SIGTERM's when the reader stopped the question. */
const STATUS: Record<number, string> = { 0: "completed", 3: "capped", 130: "cancelled", 143: "cancelled" };

if (!PASSWORD) {
  console.error("WEB_PASSWORD is not set: refusing to serve questions that spend this server's keys.");
  process.exit(2);
}

/** Questions running, by their child's pid; sessions answering one, so a session runs one at a time. */
const runs = new Map<number, () => void>();
const busySessions = new Set<string>();

const digest = (text: string) => createHash("sha256").update(text).digest();
const expected = digest(`${USER}:${PASSWORD}`);
/** The child's environment: the server's, less its own login. */
const childEnv: NodeJS.ProcessEnv = { ...process.env, TRADINGAGENTS_NO_UPDATE_CHECK: "1" };
delete childEnv.WEB_PASSWORD;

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

/** What one CLI event becomes on the page, if anything; sub-agents show only as activity. */
function toClient({ event, parent, session }: EventEnvelope): object | undefined {
  switch (event.type) {
    case "turn.started":
      return { type: "session", id: session };
    case "agent.started":
      return parent ? { type: "activity", text: `${event.label ?? event.agent} is researching` } : undefined;
    case "tool.called":
      return { type: "activity", text: `${event.name} ${event.label}` };
    case "model.text.delta":
      return parent ? undefined : { type: "delta", text: event.text };
    case "notice":
      return parent || event.level === "info" ? undefined : { type: "notice", text: event.text };
    case "turn.completed": {
      const sources = event.sources ?? [];
      const body = markdown.parse(numberCitations(event.answer, sources).trim(), { async: false });
      const list = sources.map((source) => `<li>${escapeHtml(sourceLine(source))}</li>`).join("");
      return {
        type: "answer",
        html: list ? `${body}<h4>Sources</h4><ul class="sources">${list}</ul>` : body,
      };
    }
    case "turn.failed":
      return { type: "error", text: event.error.message };
    default:
      return undefined;
  }
}

function json(res: ServerResponse, status: number, body: object) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

/** The question and session asked for, or what is wrong with the request. */
async function readAsk(req: IncomingMessage): Promise<{ question: string; session?: string } | string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) return "The request is larger than 64 KiB.";
    chunks.push(chunk);
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return "The request is not JSON.";
  }
  if (!body || typeof body !== "object") return "The request is not a JSON object.";
  const question = "question" in body && typeof body.question === "string" ? body.question.trim() : "";
  if (!question) return "The question is empty.";
  if (!("session" in body) || body.session === undefined || body.session === "") return { question };
  if (typeof body.session !== "string" || !SESSION_ID.test(body.session)) return "That is not a session id.";
  return { question, session: body.session };
}

async function ask(req: IncomingMessage, res: ServerResponse) {
  const asked = await readAsk(req);
  if (typeof asked === "string") return json(res, 400, { error: asked });
  const { question, session } = asked;
  if (session && busySessions.has(session))
    return json(res, 409, { error: "This session is still answering a question." });
  if (runs.size >= MAX_RUNS)
    return json(res, 429, { error: `${MAX_RUNS} questions are running already; try again soon.` });

  const args = ["-p", question, "--json", ...(session ? ["--resume", session] : [])];
  const child = spawn(BIN, args, { env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
  const stopChild = () => {
    if (child.exitCode === null) child.kill("SIGTERM");
  };
  if (child.pid !== undefined) runs.set(child.pid, stopChild);
  let started = session;
  if (started) busySessions.add(started);

  res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" });
  const send = (message: object) => res.write(`${JSON.stringify(message)}\n`);
  // The reader left (Stop, or the page closed): stop the question rather than answer nobody.
  res.on("close", stopChild);

  let stderr = "";
  let failed = false;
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
    if (!started) {
      started = parsed.value.session;
      busySessions.add(started);
    }
    const message = toClient(parsed.value);
    if (!message) return;
    if (parsed.value.event.type === "turn.failed") failed = true;
    send(message);
  });

  // `close` follows `error` too, once the streams are done.
  const [exit, signal] = (await once(child, "close")) as [number | null, NodeJS.Signals | null];
  if (child.pid !== undefined) runs.delete(child.pid);
  if (started) busySessions.delete(started);
  const status = STATUS[exit ?? (signal === "SIGTERM" ? 143 : 1)] ?? "failed";
  if (status === "failed" && !failed) send({ type: "error", text: stderr.trim() || `exited with ${exit}` });
  send({ type: "done", status });
  res.end();
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/healthz") return json(res, 200, { ok: true });
  const header = req.headers.authorization ?? "";
  const given = header.startsWith("Basic ") ? Buffer.from(header.slice(6), "base64").toString("utf8") : "";
  if (!timingSafeEqual(digest(given), expected)) {
    res.writeHead(401, { "www-authenticate": 'Basic realm="TradingAgents", charset="UTF-8"' });
    return res.end();
  }
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'",
    });
    return res.end(page);
  }
  if (req.method === "POST" && url.pathname === "/api/ask") {
    ask(req, res).catch((error: unknown) => {
      if (res.headersSent) res.end();
      else json(res, 500, { error: String(error) });
    });
    return;
  }
  json(res, 404, { error: "Not found." });
});

const stop = () => {
  for (const stopChild of runs.values()) stopChild();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

server.listen(PORT, "0.0.0.0", () => console.log(`TradingAgents web on port ${PORT}`));
