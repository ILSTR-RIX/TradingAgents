// Copyright 2026 ILSTR-RIX
// SPDX-License-Identifier: Apache-2.0
/**
 * The web server as a browser meets it: the real server, started on a free port with its own data folder,
 * asked over HTTP. No model is asked: everything here is answered before a question would reach one.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const PASSWORD = "correct horse";

/** A port nothing listens on now. */
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

type Server = { url: string; stop(): Promise<void>; exited: Promise<number> };

/** The server on `home`, with `env` over a setup that names a model but never reaches one. */
async function start(home: string, env: Record<string, string | undefined> = {}): Promise<Server> {
  const port = await freePort();
  const base: Record<string, string> = {};
  // Only what the server needs, so nothing in this machine's environment (a key, a model) is read.
  for (const name of ["PATH", "SystemRoot", "TEMP", "TMP"]) {
    const value = process.env[name];
    if (value) base[name] = value;
  }
  const merged = {
    ...base,
    HOME: home,
    USERPROFILE: home,
    TRADINGAGENTS_HOME: join(home, "data"),
    TRADINGAGENTS_BASE_URL: "http://127.0.0.1:9/v1",
    TRADINGAGENTS_MODEL: "test-model",
    TRADINGAGENTS_SYNC: "off",
    PORT: String(port),
    WEB_PASSWORD: PASSWORD,
    ...env,
  };
  const child = Bun.spawn([process.execPath, "web/server.ts"], {
    cwd: ROOT,
    env: Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined)) as Record<
      string,
      string
    >,
    stdout: "pipe",
    stderr: "ignore",
  });
  const url = `http://127.0.0.1:${port}`;
  const stop = async () => {
    child.kill();
    await child.exited;
  };
  // Ready once it says it listens; a server that exits first never says it, and its output ends.
  let said = "";
  for await (const chunk of child.stdout.pipeThrough(new TextDecoderStream())) {
    said += chunk;
    if (said.includes("TradingAgents web on port")) break;
  }
  return { url, stop, exited: child.exited };
}

const json = { "content-type": "application/json" };

/** Sign in from `address`; the cookie to send after, or the refusal. */
async function signIn(server: Server, password = PASSWORD, address = "10.0.0.1") {
  const res = await fetch(`${server.url}/api/login`, {
    method: "POST",
    headers: { ...json, "x-forwarded-for": address },
    body: JSON.stringify({ user: "admin", password }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  return { res, cookie };
}

/** A signed-in request. */
const call = (server: Server, cookie: string, path: string, body?: object) =>
  fetch(`${server.url}${path}`, {
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
    headers: { ...json, cookie },
  });

let home: string;

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "ta-web-test-"));
});

afterAll(async () => {
  await rm(home, { recursive: true, force: true });
});

// The first start compiles the server, which can take longer than the default 5s.
test("refuses to start without WEB_PASSWORD", async () => {
  const server = await start(home, { WEB_PASSWORD: undefined });
  expect(await server.exited).toBe(2);
}, 30_000);

describe("signed out", () => {
  let server: Server;
  beforeAll(async () => {
    server = await start(home);
  });
  afterAll(() => server.stop());

  test("serves the page and the health check to anyone", async () => {
    expect((await fetch(`${server.url}/healthz`)).status).toBe(200);
    const page = await fetch(server.url);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  test("serves the logo and the tab's icon to anyone", async () => {
    for (const path of ["/logo.svg", "/logo-dark.svg", "/favicon.svg"]) {
      const res = await fetch(`${server.url}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/svg+xml");
    }
    // The icon is the dot mark alone: square, without the name's outline.
    const icon = await (await fetch(`${server.url}/favicon.svg`)).text();
    expect(icon).toContain('viewBox="0 0 112.4 112.4"');
    expect(icon).toContain("<rect");
    expect(icon).not.toContain("<path");
  });

  test("answers nothing else before signing in", async () => {
    for (const path of ["/api/me", "/api/sessions", "/api/history", "/api/limits", "/api/status"])
      expect((await fetch(`${server.url}${path}`)).status).toBe(401);
  });

  test("takes a change only as JSON from this site", async () => {
    const form = await fetch(`${server.url}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "user=admin&password=x",
    });
    expect(form.status).toBe(403);
    const elsewhere = await fetch(`${server.url}/api/login`, {
      method: "POST",
      headers: { ...json, origin: "https://evil.example" },
      body: JSON.stringify({ user: "admin", password: PASSWORD }),
    });
    expect(elsewhere.status).toBe(403);
  });

  test("refuses a wrong password, then stops trying from that address", async () => {
    for (let attempt = 0; attempt < 5; attempt++)
      expect((await signIn(server, "wrong", "10.0.0.66")).res.status).toBe(401);
    const blocked = await signIn(server, PASSWORD, "10.0.0.66");
    expect(blocked.res.status).toBe(429);
    expect(Number(blocked.res.headers.get("retry-after"))).toBeGreaterThan(0);
    // Another address may still sign in.
    expect((await signIn(server, PASSWORD, "10.0.0.67")).res.status).toBe(200);
  });

  test("signs in with a cookie scripts cannot read", async () => {
    const { res } = await signIn(server);
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
  });
});

describe("signed in", () => {
  let server: Server;
  let cookie: string;
  beforeAll(async () => {
    server = await start(home);
    cookie = (await signIn(server)).cookie ?? "";
  });
  afterAll(() => server.stop());

  test("lists what there is", async () => {
    expect(await (await call(server, cookie, "/api/me")).json()).toEqual({ user: "admin" });
    expect(await (await call(server, cookie, "/api/sessions")).json()).toEqual({ sessions: [] });
    expect(await (await call(server, cookie, "/api/history")).json()).toEqual({ entries: [] });
    const notes = (await (await call(server, cookie, "/api/changelog")).json()) as { version: string };
    expect(notes.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  test("refuses questions and ids it cannot use", async () => {
    expect((await call(server, cookie, "/api/ask", { question: "  " })).status).toBe(400);
    expect((await call(server, cookie, "/api/ask", { question: "hi", session: "../x" })).status).toBe(400);
    expect((await call(server, cookie, "/api/status?session=../x")).status).toBe(400);
    expect((await call(server, cookie, "/api/sessions/00000000-0000-7000-8000-000000000000")).status).toBe(
      404,
    );
    expect((await call(server, cookie, "/api/model", { provider: "nobody", model: "m" })).status).toBe(400);
  });

  test("sets limits key by key, refuses ones that are not, and resets them", async () => {
    const set = await call(server, cookie, "/api/limits", {
      set: ["question.time=20m", "question.steps=40"],
    });
    expect(set.status).toBe(200);
    const after = (await set.json()) as { rows: { name: string; text: string }[]; set: string[] };
    expect(after.rows).toContainEqual({ name: "question.time", text: "20m" });
    expect(after.rows).toContainEqual({ name: "question.steps", text: "40" });
    // A later value for a key replaces the earlier one.
    const again = (await (
      await call(server, cookie, "/api/limits", { set: ["question.steps=12"] })
    ).json()) as typeof after;
    expect(again.set).toEqual(["question.time=20m", "question.steps=12"]);
    const wrong = await call(server, cookie, "/api/limits", { set: ["question.foo=3"] });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { error: string }).error).toContain("question.foo");
    // Nothing changed by the refusal.
    expect(((await (await call(server, cookie, "/api/limits")).json()) as typeof after).set).toEqual(
      again.set,
    );
    const reset = (await (await call(server, cookie, "/api/limits", { reset: true })).json()) as typeof after;
    expect(reset.set).toEqual([]);
  });

  test("signs out", async () => {
    const own = (await signIn(server)).cookie ?? "";
    expect((await call(server, own, "/api/logout", {})).status).toBe(200);
    expect((await call(server, own, "/api/me")).status).toBe(401);
    // Other browsers stay signed in.
    expect((await call(server, cookie, "/api/me")).status).toBe(200);
  });
});

describe("in Indonesian", () => {
  test("describes each built-in agent and skill in Indonesian", async () => {
    const server = await start(home, { TRADINGAGENTS_LANG: "id" });
    try {
      const cookie = (await signIn(server)).cookie ?? "";
      const builtIn = async (kind: "agents" | "skills") => {
        const { items } = (await (await call(server, cookie, `/api/${kind}`)).json()) as {
          items: { name: string; description: string; builtIn: boolean }[];
        };
        return items.filter((item) => item.builtIn);
      };
      const agents = await builtIn("agents");
      const skills = await builtIn("skills");
      expect(agents.map((item) => item.name).sort()).toEqual(["equity", "macro", "quant", "risk"]);
      expect(skills.length).toBeGreaterThan(0);
      // Each is the translation, not the file's English, which the model still reads.
      for (const item of [...agents, ...skills]) expect(item.description).toMatch(/ dan /);
      expect(agents.find((item) => item.name === "equity")?.description).toStartWith("Bisnis dan kinerja");
      expect(skills.find((item) => item.name === "dcf-valuation")?.description).toStartWith(
        "Nilai intrinsik",
      );
    } finally {
      await server.stop();
    }
  });
});

describe("across a restart", () => {
  test("keeps sign-ins and limits, and a new password signs everyone out", async () => {
    let server = await start(home);
    const kept = (await signIn(server)).cookie ?? "";
    const gone = (await signIn(server)).cookie ?? "";
    await call(server, gone, "/api/logout", {});
    await call(server, kept, "/api/limits", { set: ["question.time=15m"] });
    await server.stop();

    server = await start(home);
    expect((await call(server, kept, "/api/me")).status).toBe(200);
    expect((await call(server, gone, "/api/me")).status).toBe(401);
    expect(((await (await call(server, kept, "/api/limits")).json()) as { set: string[] }).set).toEqual([
      "question.time=15m",
    ]);
    await server.stop();

    server = await start(home, { WEB_PASSWORD: "a new password" });
    expect((await call(server, kept, "/api/me")).status).toBe(401);
    await server.stop();
  }, 30_000);
});
