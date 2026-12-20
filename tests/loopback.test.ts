// web#523: a loopback address the core hands out is said in a sentence, not shown. What counts as loopback is decided
// in one place (src/loopback.ts), strictly: when in doubt it is not, and the host is shown as before. The sentences are
// the user-experience review's (web#523), word for word.
import { describe, expect, it } from "vitest";
import { isLoopback } from "../src/loopback";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read, walk } from "./helpers";

const taken = (hosts: unknown[]) => hosts.filter((h) => isLoopback(h));
const refused = (hosts: unknown[]) => hosts.filter((h) => !isLoopback(h));

describe("web#523: which host is this machine's loopback address", () => {
  it("takes the three hosts with a port, written as the core writes them", () => {
    const hosts = ["localhost:50250", "127.0.0.1:50250", "[::1]:50250"];
    expect(taken(hosts)).toEqual(hosts);
  });

  it("takes them without a port: the core leaves out the port that is the scheme's own", () => {
    const hosts = ["localhost", "127.0.0.1", "[::1]"];
    expect(taken(hosts)).toEqual(hosts);
  });

  it("takes every port from 1 to 65535", () => {
    const hosts = ["localhost:1", "localhost:9", "localhost:80", "localhost:443", "localhost:8443", "localhost:10000", "localhost:65535", "127.0.0.1:1", "127.0.0.1:65535", "[::1]:1", "[::1]:65535"];
    expect(taken(hosts)).toEqual(hosts);
  });

  it("does not take a port that is not 1 to 65535 in digits with no zero in front", () => {
    const hosts = [
      "localhost:0", "127.0.0.1:0", "[::1]:0",
      "localhost:05", "localhost:00080", "localhost:080",
      "localhost:65536", "127.0.0.1:65536", "[::1]:65536", "localhost:70000", "localhost:99999", "localhost:100000", "localhost:655350",
      "localhost:", "127.0.0.1:", "[::1]:",
      "localhost:abc", "localhost:80a", "localhost:a80", "localhost:8 0", "localhost:-1", "localhost:+80", "localhost:1e3", "localhost:0x50", "localhost:80.0",
      "localhost:80:80", "localhost::80", "localhost:８０",
    ];
    expect(refused(hosts)).toEqual(hosts);
  });

  it("does not take a name that only starts or ends like one of the three", () => {
    const hosts = [
      "localhost.evil.com", "localhost.evil.com:50250", "127.0.0.1.evil.com", "127.0.0.1.evil.com:8443", "[::1].evil.com", "[::1]evil.com:5",
      "localhost-evil.com", "localhostevil.com", "localhost.com", "localhost.localdomain", "127.0.0.1evil.com", "127.0.0.10", "127.0.0.11:5",
      "evil.com.localhost", "app.localhost", "app.localhost:3000", "notlocalhost", "xlocalhost:5", "1127.0.0.1", "0127.0.0.1", "x[::1]:5",
      "localhost.", "localhost.:5", "127.0.0.1.", "127.0.0.1.:5", ".localhost",
      "127x0x0x1", "127x0.0.1:5", "127,0,0,1", "127-0-0-1", "[::1x]", "[:::1]", "[::1:]",
    ];
    expect(refused(hosts)).toEqual(hosts);
  });

  it("does not take another writing of the same address: the core gives only the one", () => {
    const hosts = [
      "LOCALHOST", "Localhost", "LocalHost:5", "localHost:50250",
      "127.1", "127.1:5", "127.0.1", "2130706433", "0x7f.0.0.1", "0177.0.0.1", "127.000.000.001", "127.0.0.01",
      "::1", "::1:5", "[::1", "::1]", "[::1]]", "[[::1]]", "[::1]:5]", "[0:0:0:0:0:0:0:1]", "[0:0:0:0:0:0:0:1]:5", "[::0001]:5", "[::01]", "[::ffff:127.0.0.1]:5", "[::ffff:7f00:1]", "[::1%lo0]:5", "[::1 ]",
    ];
    expect(refused(hosts)).toEqual(hosts);
  });

  it("does not take the rest of 127.0.0.0/8, nor any other address of the machine or its network", () => {
    const hosts = ["127.0.0.2", "127.0.0.2:5", "127.0.1.1", "127.1.2.3:5", "127.255.255.255", "127.0.0.0", "0.0.0.0", "0.0.0.0:5", "[::]", "[::]:5", "192.168.1.5:5", "10.0.0.1", "[fe80::1]:5", "169.254.1.1"];
    expect(refused(hosts)).toEqual(hosts);
  });

  it("does not take more than a host: no scheme, no path, no user, nothing around it", () => {
    const hosts = [
      "http://localhost", "http://localhost:5", "https://127.0.0.1:5", "//localhost:5", "localhost:5/", "localhost:5/cb", "localhost/", "localhost:5?x=1", "localhost:5#x", "localhost?",
      "user@localhost", "user@localhost:5", "localhost:5@evil.com", "localhost@evil.com", "localhost\\evil.com", "localhost,evil.com", "localhost evil.com",
      " localhost", "localhost ", " localhost:5", "localhost:5 ", "\tlocalhost", "localhost\t", "\nlocalhost", "localhost\n", "localhost:5\n", "localhost:5\r\n", "localhost\r", "local host", "localhost\u0000", "localhost:5\u0000", "\ufefflocalhost", "localhost\u200b",
      "",
    ];
    expect(refused(hosts)).toEqual(hosts);
  });

  it("does not take what is not text", () => {
    const hosts = [null, undefined, 127, 0, true, {}, [], ["localhost"], ["localhost:5"], { toString: () => "localhost" }];
    expect(refused(hosts)).toEqual(hosts);
  });
});

describe("web#523: the sentences", () => {
  // The four as the user-experience review wrote them (web#523): put here by a program from that comment, not typed.
  const FINAL = {
    "authorize.sent_to.loopback": { zh: "这个助手运行在这台电脑上，内容会被送到这里。", en: "This assistant runs on this computer. Your content will be sent here." },
    "assistant.runs_at.loopback": { zh: "内容送到你的电脑上", en: "Content is sent to your computer" },
  } as const;

  it("are the final wording, character for character, in both languages", () => {
    for (const key of ["authorize.sent_to.loopback", "assistant.runs_at.loopback"] as const) {
      expect(zh[key], `zh ${key}`).toBe(FINAL[key].zh);
      expect(en[key], `en ${key}`).toBe(FINAL[key].en);
    }
  });

  it("end as ruled: the allow page's sentence with a full stop in both languages, the list's sentence with none", () => {
    expect(zh["authorize.sent_to.loopback"].endsWith("。")).toBe(true);
    expect(en["authorize.sent_to.loopback"].endsWith(".")).toBe(true);
    expect(zh["assistant.runs_at.loopback"]).toMatch(/[一-鿿]$/);
    expect(en["assistant.runs_at.loopback"]).toMatch(/[a-z]$/);
  });

  it("are whole sentences of their own: nothing is filled in, and no address is in them", () => {
    for (const text of [zh["authorize.sent_to.loopback"], en["authorize.sent_to.loopback"], zh["assistant.runs_at.loopback"], en["assistant.runs_at.loopback"]]) {
      expect(text).not.toMatch(/[{}]/);
      expect(text).not.toMatch(/localhost|127\.|::1|\d/i);
    }
  });

  it("leave the sentences for every other host as they were, with the host filled in", () => {
    expect(zh["authorize.sent_to"]).toBe("内容会被送到这个助手运行的地方：{host}");
    expect(en["authorize.sent_to"]).toBe("Your content will be sent to where this assistant runs: {host}");
    expect(zh["assistant.runs_at"]).toBe("内容送到 {where}");
    expect(en["assistant.runs_at"]).toBe("Content is sent to {where}");
  });
});

describe("web#523: one function, asked wherever the core's host is shown", () => {
  const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("every place that fills a host into a sentence asks isLoopback on the same line", () => {
    const pages = walk("src", [".tsx", ".ts"]).filter((f) => !f.includes("i18n"));
    const lines = pages.flatMap((f) => code(f).split("\n").filter((l) => /t\("(assistant\.runs_at|authorize\.sent_to)"/.test(l)).map((l) => ({ f, l })));
    // The allow page once; the list once, in the function of the row's own line.
    expect(lines.map((x) => x.f.replace(/\\/g, "/")).sort()).toEqual(["src/pages/AssistantsPage.tsx", "src/pages/Authorize.tsx"]);
    // The allow page hands its sentence to what keeps the last clause whole (web#529); the list says its own as it is.
    const asks: Record<string, RegExp> = {
      "src/pages/Authorize.tsx": /isLoopback\(r\.redirect_host\) \? <LastClauseWhole sentence=\{t\("authorize\.sent_to\.loopback"\)\} \/> : t\("authorize\.sent_to", /,
      "src/pages/AssistantsPage.tsx": /isLoopback\(runsAt\) \? t\("assistant\.runs_at\.loopback"\) : t\("assistant\.runs_at", /,
    };
    for (const { f, l } of lines) expect(l, f).toMatch(asks[f.replace(/\\/g, "/")]);
    // The list's two places go through a function each, and nowhere reads runs_at past them: the row's own line
    // through `sentTo` (the whole sentence), what the row opens to through `sentWhere` (web#529: the place alone,
    // beside a label that has said the rest). `sentWhere` asks isLoopback the same way and shows the host as it is.
    // (The words between quotes are taken out first: the dictionary's keys have the field's name in them.)
    const list = code("src/pages/AssistantsPage.tsx").replace(/"[^"\n]*"/g, '""');
    expect(list.match(/(\w+)\.runs_at \? sentTo\(\1\.runs_at\)/g)).toHaveLength(1);
    expect(list.match(/(\w+)\.runs_at \? sentWhere\(\1\.runs_at\)/g)).toHaveLength(1);
    expect(list.match(/\bruns_at\b/g)).toHaveLength(4);
    expect(list).toMatch(/\[[^\n]*, (\w+)\.runs_at \? sentTo\(\1\.runs_at\) : null\]\.filter\(Boolean\)\.join\(""\)/);
    expect(list).toMatch(/<dd>\{(\w+)\.runs_at \? sentWhere\(\1\.runs_at\) : /);
    expect(code("src/pages/AssistantsPage.tsx")).toContain('const sentWhere = (runsAt: string) => (isLoopback(runsAt) ? t("assistant.sent.loopback") : runsAt);');
    expect(code("src/pages/Authorize.tsx").match(/\bredirect_host\b/g)).toHaveLength(2);
  });

  it("the rule is written once: no other file of the app names a loopback host", () => {
    const others = walk("src", [".tsx", ".ts"]).filter((f) => f.replace(/\\/g, "/") !== "src/loopback.ts");
    expect(others.filter((f) => /localhost|127\\?\.0\\?\.0\\?\.1|::1/i.test(code(f)))).toEqual([]);
    for (const f of ["src/pages/Authorize.tsx", "src/pages/AssistantsPage.tsx"]) expect(code(f), f).toContain('import { isLoopback } from "../loopback";');
  });
});

describe("web#529: what a row opens to says the place once", () => {
  // The two values as the user-experience review wrote them (web#529): put here by a program from that comment, not typed.
  const VALUE = { zh: "你的电脑上", en: "Your computer" } as const;

  it("the value for a program on the person's own machine is the final wording, character for character", () => {
    expect(zh["assistant.sent.loopback"]).toBe(VALUE.zh);
    expect(en["assistant.sent.loopback"]).toBe(VALUE.en);
  });

  it("is a place and not a sentence: no full stop, nothing filled in, no address, and none of the label's words again", () => {
    for (const text of [zh["assistant.sent.loopback"], en["assistant.sent.loopback"]]) {
      expect(text).not.toMatch(/[{}\u3002.]/);
      expect(text).not.toMatch(/localhost|127\.|::1|\d/i);
    }
    expect(zh["assistant.runs_at.loopback"]).toBe("内容送到" + zh["assistant.sent.loopback"]);
    expect(zh["assistant.sent.loopback"]).not.toContain("内容送到");
    expect(en["assistant.sent.loopback"]).not.toMatch(/content|sent/i);
  });

  it("leaves the label, the row's own sentences and the two sentences that have no address as they were", () => {
    expect(zh["assistant.sent"]).toBe("内容送到哪里");
    expect(en["assistant.sent"]).toBe("Where content is sent");
    expect(zh["assistant.sent.built_in"]).toBe("它在这个服务上运行。");
    expect(en["assistant.sent.built_in"]).toBe("It runs on this service.");
    expect(zh["assistant.sent.unknown"]).toBe("它没有说自己在哪里运行。");
    expect(en["assistant.sent.unknown"]).toBe("It did not say where it runs.");
    expect(zh["assistant.runs_at.loopback"]).toBe("内容送到你的电脑上");
    expect(en["assistant.runs_at.loopback"]).toBe("Content is sent to your computer");
    expect(zh["assistant.runs_at"]).toBe("内容送到 {where}");
    expect(en["assistant.runs_at"]).toBe("Content is sent to {where}");
  });
});
