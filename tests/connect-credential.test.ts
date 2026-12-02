// core#43: the fallback way to connect, a connect credential for an agent the user runs themselves
// that can only be given a fixed request header. This is the static half: the words, the one request,
// and where the credential may be. The browser half is e2e/connect-credential.spec.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import { read, walk } from "./helpers";

const FORM = "src/pages/ConnectCredential.tsx";
const files = walk("src", [".ts", ".tsx"]);
const mine = (d: Record<string, string>) => Object.entries(d).filter(([k]) => k === "connect.fixed" || k.startsWith("connect.header") || k === "assistant.sent.fixed");

describe("connect credential: words", () => {
  it("uses the term table's words for the thing and for the button", () => {
    const table = read("design/terms.md");
    for (const [a, b] of [["接入凭据", "Connect credential"], ["创建接入凭据", "Create a connect credential"]] as const) expect(table).toContain(`| ${a} | ${b} |`);
    expect([zh["connect.fixed"], en["connect.fixed"]]).toEqual(["接入凭据", "Connect credential"]);
    expect([zh["connect.header.create"], en["connect.header.create"]]).toEqual(["创建接入凭据", "Create a connect credential"]);
    // The glossary has the term, and says it is the fallback.
    expect(read("design/glossary.md")).toMatch(/\| 接入凭据 \| connect credential \| [^|]*只作备选/);
  });

  it("names the choice as the spec's connect page does, in both languages", () => {
    expect(zh["connect.header"]).toBe("自己部署的 agent（只能粘贴请求头）");
    expect(en["connect.header"]).toBe("An agent you run yourself (fixed header only)");
    // It is the default choice's name with what sets it apart, so the two read as one pair.
    expect(zh["connect.header"].startsWith(zh["connect.self"])).toBe(true);
    expect(en["connect.header"].startsWith(en["connect.self"])).toBe(true);
  });

  it("says the four sentences of the spec's page, with the product's name", () => {
    expect(zh["connect.header.ask"]).toBe("你的 agent 能自己发起连接吗？能，就回去选「{self}」：点几下就接好，不用复制粘贴，凭据由它自己管。只有它只能粘贴一行固定的请求头时，才用这里。");
    expect(zh["connect.header.sent"]).toBe("拿着这条接入凭据的程序，能按你勾的步骤读你的内容、交回结果。内容会被送到它运行的地方；KeepEssence 不知道那是哪里。");
    expect(zh["connect.header.once"]).toBe("这条接入凭据只显示这一次。离开这一页就再也看不到，KeepEssence 也查不回来。现在复制，放进你的助手的配置里。");
    expect(zh["connect.header.lost"]).toBe("丢了，或者不想让它再用：撤销这只助手，再创建一条新的。");
    expect(en["connect.header.ask"]).toBe("Can your agent start the connection itself? If it can, go back and pick “{self}”: a few clicks, nothing to copy or paste, and it keeps its own credential. Use this only when it can only be given one fixed request header.");
    expect(en["connect.header.sent"]).toBe("Whatever program holds this connect credential can read your content and hand results back, within the steps you tick. Your content is sent to wherever it runs; KeepEssence does not know where that is.");
    expect(en["connect.header.once"]).toBe("This connect credential is shown only this once. Once you leave this page it cannot be seen again, and KeepEssence cannot look it up. Copy it now and put it in your assistant's configuration.");
    expect(en["connect.header.lost"]).toBe("Lost it, or want it to stop working: revoke this assistant and create a new one.");
  });

  it("says for every step what it reads and what it changes, and never calls the credential read-only", () => {
    for (const step of ["analysis", "digest", "deep_read", "deep_dive"]) {
      expect(zh[`connect.header.can.${step}` as keyof typeof zh], step).toMatch(/^能读到：.+。能改动：.+。$/);
      expect(en[`connect.header.can.${step}` as keyof typeof en], step).toMatch(/^Reads: .+\. Changes: .+\.$/);
    }
    // Deep dive is the step of the first production check: it also registers a deep dive and saves notes, and says so.
    expect(zh["connect.header.can.deep_dive"]).toContain("把笔记存回来");
    expect(en["connect.header.can.deep_dive"]).toContain("saves notes back");
    for (const [key, value] of [...mine(zh), ...mine(en)]) {
      expect(value, key).not.toMatch(/只读/);
      expect(value, key).not.toMatch(/read[- ]only/i);
    }
    expect(mine(zh).length).toBe(mine(en).length);
    expect(mine(zh).length).toBeGreaterThanOrEqual(20);
  });
});

describe("connect credential: the request", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is one POST to the contract's address, with the device's credential as the bearer and no key of its own", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const store = new Map<string, string>([["ke.credential", "kd_device"], ["ke.lang", "en"]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    const made = ["ke", "_", "x".repeat(43)].join("");
    const answer = { credential: made, assistant: { id: "as_1", name: "Desk bot", kind: "chat", steps: ["deep_dive"], built_in: false, connected_at: "2026-12-02T00:00:00.000Z", last_seen_at: null, runs_at: null, fixed_credential: true } };
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(answer), { status: 201, headers: { "content-type": "application/json" } });
    });
    const { api } = await import("../src/api");
    const got = await api.createConnectCredential({ name: "Desk bot", kind: "chat", steps: ["deep_dive"] });
    expect(got).toEqual(answer);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/v1/assistants/credentials");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ name: "Desk bot", kind: "chat", steps: ["deep_dive"] });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer kd_device");
    expect(headers["Idempotency-Key"]).toBeUndefined();
    // Nothing of the answer went into the browser's storage.
    expect([...store.values()].join(" ")).not.toContain(made);
  });
});

describe("connect credential: where it may be", () => {
  const form = read(FORM);

  it("is asked for in one place and shown by one component", () => {
    expect(files.filter((f) => read(f).includes("createConnectCredential")).sort()).toEqual(["src/api.ts", FORM]);
    expect(files.filter((f) => read(f).includes("ConnectCredentialGrant")).sort()).toEqual(["src/api.ts", "src/types.ts"]);
    // The answer's credential is read once, into the state of the component.
    expect(form.match(/\.credential\b/g)).toHaveLength(1);
    expect(form).toContain("onMade({ name: answer.assistant.name, secret: answer.credential })");
    expect(form).toContain("const [made, setMade] = useState<Made | null>(null);");
  });

  it("is kept nowhere: no storage, no cache, no address, no shared store, no log", () => {
    const code = form.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const kept of [/localStorage/, /sessionStorage/, /indexedDB/, /\bcaches\b/, /document\.cookie/, /\bhistory\b/, /\blocation\b/, /console\./, /useStore/, /from "\.\.\/session"/, /from "\.\.\/store"/, /from "\.\.\/router"/, /postMessage/, /navigator\.serviceWorker/]) {
      expect(code, String(kept)).not.toMatch(kept);
    }
    // It leaves the component only towards the clipboard, when the user presses Copy.
    expect(code.match(/copyText\(/g)).toHaveLength(3);
    // The service worker caches no answer of the API.
    const sw = read("public/sw.js");
    expect(sw).toContain("No API response is ever cached.");
    expect(sw).not.toContain("/v1/");
  });

  it("is not typed or pasted into any field of the app", () => {
    expect(form).not.toMatch(/type="password"/);
    expect(form.match(/<input/g)).toHaveLength(3); // the name, the kind, the steps
  });
});
