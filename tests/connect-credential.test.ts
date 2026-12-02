// core#43: the fallback way to connect, a connect credential for an agent the user runs themselves
// that can only be given a fixed request header. This is the static half: the words, the one request,
// and where the credential may be. The browser half is e2e/connect-credential.spec.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import { fill } from "../src/i18n/fill";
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

describe("connect credential: the default way beside it", () => {
  it("says the allow page is for a chat agent too, which ticks only deep dive and needs no timetable", () => {
    expect(zh["connect.self.for"]).toBe("你自己运行的 agent，定时型、对话型都走这条路：支持 MCP 的 Streamable HTTP 和 OAuth，并且能在它的 MCP 配置里加远程服务器。对话型的在允许页只勾「深挖」。凭据由它自己接收、保存、续用，你不用复制粘贴。");
    expect(zh["connect.self.3"]).toBe("定时型：给它设一个定时任务，每次来先问有什么活，认领，做完交回。对话型不用设：你和它聊的时候，它直接调用。");
    expect(en["connect.self.for"]).toBe("An agent you run yourself, scheduled or chat: it supports MCP over Streamable HTTP and OAuth, and its MCP configuration can take a remote server. For a chat agent, tick only Deep dive on the allow page. It receives, keeps and renews its own credential; you copy and paste nothing.");
    expect(en["connect.self.3"]).toBe("Scheduled: give it a timetable; on every visit it asks for work, claims it, and hands the results back. A chat agent needs none: it calls directly while you talk to it.");
    // The step it names on the allow page is the dictionary's own word for it.
    expect(zh["connect.self.for"]).toContain(`「${zh["step.deep_dive"]}」`);
    expect(en["connect.self.for"]).toContain(en["step.deep_dive"]);
  });

  it("speaks of both kinds wherever the page of an agent you run yourself says the kind: the line at the top, the list, what comes next", () => {
    const page = read("src/pages/AssistantsPage.tsx");
    // Whichever kind is picked on the allow page; the three chat products are chat and nothing else.
    expect(page).toContain('{ id: "self", name: null, kinds: ["scheduled", "chat"], steps: 3, notes: 0 },');
    expect(page.match(/kinds: \["chat"\], steps: \d, notes: \d \}/g)).toHaveLength(3);
    expect(page).not.toMatch(/\bp\.kind\b/);
    // The list: the kind chosen on the allow page, one or the other, in the words the list shows.
    expect(zh["connect.after.in_list.text.self"]).toBe("出现你起的名字，写着你在允许页选的「{scheduled}」或「{chat}」和它能干的步骤，状态是「{never}」。名字出现，只说明你点过「允许」；它第一次连上来，状态才变成「某某时间来过」，这只说明它连上过，不说明某一次调用成功。");
    expect(en["connect.after.in_list.text.self"]).toBe("A row appears with the name you gave it, marked “{scheduled}” or “{chat}” as you chose on the allow page, with the steps it may do, and its status reads “{never}”. The name appearing only means you pressed Allow; once it has connected for the first time, the status changes to when it came, which only says it connected, not that a call worked.");
    for (const d of [zh, en]) {
      const said = fill(d["connect.after.in_list.text.self"], { scheduled: d["assistant.scheduled"], chat: d["assistant.chat"], never: d["status.never"] });
      expect(said).not.toMatch(/[{}]/);
      for (const word of [d["assistant.scheduled"], d["assistant.chat"], d["status.never"]]) expect(said).toContain(word);
    }
    // Apart from the kind it is the sentence the other products have: what a name in the list does and does not say.
    const tail = (s: string, from: string) => s.slice(s.indexOf(from));
    expect(tail(zh["connect.after.in_list.text.self"], "和它能干的步骤")).toBe(tail(zh["connect.after.in_list.text"], "和它能干的步骤"));
    expect(tail(en["connect.after.in_list.text.self"], "its status reads")).toBe(tail(en["connect.after.in_list.text"], "its status reads"));
    // What comes next: the two sentences as they were, each led by the kind it is for.
    expect(zh["connect.after.next.scheduled"]).toBe("在「{roles}」里把它选作解读、每日摘要或精读的助手，才会有活分给它。");
    expect(zh["connect.after.next.chat"]).toBe("要让「深挖」缺省找它：在「{roles}」里把「{role}」选成它。不选也行，点「深挖」时可以现选。");
    expect(en["connect.after.next.scheduled"]).toBe("Under “{roles}”, choose it for the analysis, the daily digest or the deep read; only then is work given to it.");
    expect(en["connect.after.next.chat"]).toBe("To make Deep dive look for it by default, choose it as “{role}” under “{roles}”. You can also leave that and choose it when you press Deep dive.");
    expect([zh["connect.after.next.of_kind"], en["connect.after.next.of_kind"]]).toEqual(["{kind}：{text}", "{kind}: {text}"]);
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
    // It leaves the component only towards the clipboard, when the user presses Copy: one call, behind three buttons,
    // and what the call answers decides what is said beside the button.
    expect(code.match(/copyText\(/g)).toHaveLength(1);
    expect(code).toContain("const copy = async (what: Copied, text: string) => setMissed((await copyText(text)) ? null : what);");
    for (const what of ["secret", "address", "line"]) expect(code.match(new RegExp(`onClick=\\{\\(\\) => copy\\("${what}",`, "g")), what).toHaveLength(1);
    // The service worker caches no answer of the API.
    const sw = read("public/sw.js");
    expect(sw).toContain("No API response is ever cached.");
    expect(sw).not.toContain("/v1/");
  });

  it("is taken off the page when the document is left, and an answer that comes after a leave is not shown", () => {
    // Left: the browser may keep the whole document and bring it back as it was (its back-forward cache).
    expect(form).toContain('window.addEventListener("pagehide", drop);');
    expect(form).toContain('window.addEventListener("pageshow", shown);');
    expect(form).toContain("if (ev.persisted) drop();");
    expect(form).toContain('root.current?.querySelectorAll("[data-once]").forEach((el) => (el.textContent = ""));');
    // The two things that hold the credential are the two that are wiped: the credential itself and the header line.
    expect(form.match(/data-once/g)).toHaveLength(3);
    expect(form).toContain('<code class="address whole" data-once data-testid="header-secret">');
    expect(form).toContain('<code class="address whole" data-once data-testid="header-line">');
    // A request that was on its way across a leave shows a sentence, not the credential.
    expect(form).toContain("if (asked !== leaves.current) {");
    expect(form.indexOf("if (asked !== leaves.current) {")).toBeLessThan(form.indexOf("onMade({ name: answer.assistant.name, secret: answer.credential })"));
    expect(zh["connect.header.left"]).toBe("这条接入凭据已经创建，但你中途离开过这一页，所以不再显示。到「{list}」里撤销「{name}」，再创建一条新的。");
    expect(en["connect.header.left"]).toBe("The connect credential was created, but you left this page before it arrived, so it is not shown. Revoke “{name}” in “{list}” and create a new one.");
    // It is filled where it is said: with the list's own name, and with the name the core gave back, not what is in the box.
    expect(form).toContain('setFail(t("connect.header.left", { list: t("set.assistants"), name: answer.assistant.name }));');
    // What the user reads has no placeholder left in it, and names the list and the assistant (a made-up one here).
    const said = (d: typeof zh, name: string) => fill(d["connect.header.left"], { list: d["set.assistants"], name });
    expect(said(zh, "编出来的助手")).toBe("这条接入凭据已经创建，但你中途离开过这一页，所以不再显示。到「助手」里撤销「编出来的助手」，再创建一条新的。");
    expect(said(en, "Made-up Helper")).toBe("The connect credential was created, but you left this page before it arrived, so it is not shown. Revoke “Made-up Helper” in “Assistants” and create a new one.");
    for (const text of [said(zh, "编出来的助手"), said(en, "Made-up Helper")]) expect(text).not.toMatch(/[{}]/);
    // In that branch the assistant's name is all that is taken from the answer: not the credential.
    const branch = form.slice(form.indexOf("if (asked !== leaves.current) {"), form.indexOf("onMade({ name: answer.assistant.name, secret: answer.credential })"));
    expect(branch.match(/\banswer\.[\w.]+/g)).toEqual(["answer.assistant.name"]);
  });

  it("keeps the address it once read, and reads it again on its own without creating anything", () => {
    expect(form).toContain("if (address) known.current = address;");
    expect(form).toContain("<Shown made={made} address={known.current ?? recovered} onAddress={setRecovered} />");
    // The only requests of this file: one that creates, in the form, and one that reads the list, in the result.
    expect(form.match(/\bapi\.\w+\(/g)).toEqual(["api.createConnectCredential(", "api.assistants("]);
    expect(zh["connect.header.address_unread"]).toBe("接入地址没读到。按「再试一次」只重新读地址，不会再创建接入凭据。");
    expect(en["connect.header.address_unread"]).toBe("The connect address could not be read. “Try again” only reads it again; it does not create another connect credential.");
    // The button it names is the one under it, by the dictionary's own word for it.
    expect(form).toContain('{t("today.unknown_retry")}');
    expect(zh["connect.header.address_unread"]).toContain(`「${zh["today.unknown_retry"]}」`);
    expect(en["connect.header.address_unread"]).toContain(`“${en["today.unknown_retry"]}”`);
  });

  it("ends, before and after creating, with the way back to Assistants and to the built-in assistant", () => {
    expect(form.match(/data-testid="connect-back"/g)).toHaveLength(1);
    expect(form.match(/data-testid="connect-keep"/g)).toHaveLength(1);
    // Both are outside the form and the result, so they are there in either state.
    expect(form.indexOf('data-testid="connect-keep"')).toBeLessThan(form.indexOf("function Form("));
    expect(form).toContain('<a class="btn quiet small" href="/" data-testid="connect-keep">');
    expect(form).toContain('<a class="btn quiet small" href="/assistants" data-testid="connect-back">');
  });

  it("is not typed or pasted into any field of the app", () => {
    expect(form).not.toMatch(/type="password"/);
    expect(form.match(/<input/g)).toHaveLength(3); // the name, the kind, the steps
  });
});
