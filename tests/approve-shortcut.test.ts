// The approval page, reached from the iPhone shortcut (internal-qa#132): it asks "was that you?" and
// shows no short code and no tier to pick, but only when the address AND the core's answer both say it
// is the shortcut's own save-only request. Everything else gets the full page.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import type { ClientKind, Tier } from "../src/types";
import { read } from "./helpers";

let way: typeof import("../src/shortcut-return");

beforeAll(async () => {
  // The dictionaries set the page's language when they load: there is no page here, so one stands in.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  way = await import("../src/shortcut-return");
});
afterAll(() => vi.unstubAllGlobals());

const CLIENTS: ClientKind[] = ["web", "phone", "extension", "shortcut", "share", "menubar", "eink"];
const TIERS: Tier[] = ["save", "read", "manage"];
const page = () => read("src/pages/Approve.tsx");
/** The part of the page drawn when it is the short one. */
const shortPart = () => {
  const src = page();
  const from = src.indexOf(") : simple ? (");
  const to = src.indexOf(") : (", from + 1);
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThan(from);
  return src.slice(from, to);
};

describe("the approval page: when it is the short one", () => {
  it("all three hold (opened by the shortcut, the core says the shortcut asks, the core says save-only): the short page", () => {
    expect(way.simpleApproval(true, { client: "shortcut", requested_tier: "save" })).toBe(true);
  });

  it("any one of the three missing: the full page", () => {
    // Not opened by the shortcut: the same request, typed by hand or opened from the devices page.
    expect(way.simpleApproval(false, { client: "shortcut", requested_tier: "save" })).toBe(false);
    // Opened with from=shortcut, but the core says someone else asks.
    for (const client of CLIENTS.filter((c) => c !== "shortcut")) expect(way.simpleApproval(true, { client, requested_tier: "save" }), client).toBe(false);
    // Opened with from=shortcut, the core says the shortcut asks, but for more than save-only.
    for (const tier of TIERS.filter((x) => x !== "save")) expect(way.simpleApproval(true, { client: "shortcut", requested_tier: tier }), tier).toBe(false);
    // The core has not answered, or has no such request.
    expect(way.simpleApproval(true, null)).toBe(false);
    expect(way.simpleApproval(true, undefined)).toBe(false);
    // Every combination: the short page for exactly one of them.
    const short: string[] = [];
    for (const from of [true, false]) for (const client of CLIENTS) for (const tier of TIERS) if (way.simpleApproval(from, { client, requested_tier: tier })) short.push(`${from} ${client} ${tier}`);
    expect(short).toEqual(["true shortcut save"]);
  });

  it("the page goes by the address and the core's answer together, and runs the shortcut back only from the short page", () => {
    expect(page()).toContain("const simple = simpleApproval(shortcut !== null, r);");
    expect(page()).toContain("const back = simple && shortcut ? shortcutReturnUrl(shortcut, code) : null;");
    // The address gives `shortcut` only with from=shortcut.
    expect(read("src/App.tsx")).toContain('shortcut={query.get("from") === "shortcut" ? shortcutName(query.get("name")) : null}');
  });

  it("\"Allow\" on the short page gives save-only, whatever the page holds", () => {
    expect(way.SIMPLE_TIER).toBe("save");
    expect(page()).toContain("api.approveCode(code, simple ? SIMPLE_TIER : tier ?? r!.requested_tier)");
    // Nothing on the short page can pick another tier.
    expect(shortPart()).not.toContain("setTier");
    expect(shortPart()).not.toContain('type="radio"');
  });

  it("the short page shows no short code, asks nobody to compare one, and does not show the name the one asking gave itself", () => {
    const part = shortPart();
    for (const absent of ["{code}", "short-code", "approve.check", "device_name", "approve.wants", "r.client", "approve.requested"]) expect(part, absent).not.toContain(absent);
    // The name is drawn in one place only, on the full page.
    expect(page().split("r.device_name").length - 1).toBe(1);
    // After "Allow" on the short page the words carry the shortcut's own name (one of ours), not the device's.
    expect(page()).toContain('if (!back || !shortcut) return t("approve.allowed", { name: d.name });');
    expect(page()).toContain('return shortcutText("allowed", { name: shortcut });');
  });

  it("the short page asks the question, says the permission is save-only and sees nothing, says what Allow does, and has both buttons", () => {
    const part = shortPart();
    for (const used of ['t("approve.shortcut_ask")', 't("approve.give")', "t(`tier.${SIMPLE_TIER}`)", "t(`tier.${SIMPLE_TIER}.desc`)", 't("install.approve_note")', "{buttons}"]) expect(part, used).toContain(used);
    // One pair of buttons for both pages: allow, and the one that says no.
    const buttons = page().slice(page().indexOf("const buttons = ("), page().indexOf("return (", page().indexOf("const buttons = (")));
    expect(buttons).toContain('t("approve.allow")');
    expect(buttons).toContain('t("approve.refuse")');
    expect(buttons).toContain("api.denyCode(code)");
    expect(zh["approve.shortcut_ask"]).toBe("是你刚在这部 iPhone 上点的分享吗？是就点「允许」。");
    expect(en["approve.shortcut_ask"]).toBe("Did you just share something from this iPhone? If so, tap Allow.");
    expect(zh["tier.save"]).toBe("只存入");
    expect(zh["tier.save.desc"]).toBe("只能存入，看不到任何内容");
    expect(zh["approve.allow"]).toBe("允许");
    expect(zh["approve.refuse"]).toBe("拒绝");
    // The question names no short code.
    for (const text of [zh["approve.shortcut_ask"], en["approve.shortcut_ask"]]) expect(text).not.toMatch(/短码|核对|code/i);
  });

  it("the full page is as it was: who asks, the short code to compare, the tier to pick", () => {
    const src = page();
    const full = src.slice(src.indexOf(") : (", src.indexOf(") : simple ? (") + 1));
    for (const kept of ['t("approve.wants", { name: r.device_name })', "t(`client.${r.client}`)", 't("approve.check")', 'data-testid="short-code">{code}</code>', 'type="radio"', "ORDER.slice(0, ORDER.indexOf(r.requested_tier) + 1)", "{buttons}"]) expect(full, kept).toContain(kept);
    expect(full).not.toContain("approve.shortcut_ask");
    expect(zh["approve.check"]).toBe("核对这个短码和那台设备上显示的一样");
  });
});
