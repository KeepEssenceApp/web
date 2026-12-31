// web#551, step 2: how long a name may be, where a key is renamed on "Settings › Devices". The page no longer has a
// field that renames an entry of the list of devices (web#434 took that list away): a key is renamed in "Your keys",
// where the limit goes by where the key comes from, which the list of keys says (`source`): 40 for a key made here,
// 60 for a device listed as a key. What is held:
//   1. a key made here: the field takes 40 characters and no 41st can be typed; what is sent has 40;
//   2. a device connected earlier: 60, and no 61st;
//   3. the ends of what was typed are not sent, and a name of nothing but spaces sends no request;
//   4. the fake core's list of devices says each entry's `name_max` and `key_id` as the contract has them, and holds
//      a longer name with 400.
//
// Every name is made up; nothing here copies, and no key's text is anywhere.
//
// A file of its own with a step in `e2e-install-keys`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const HOUR = 3600e3, DAY = 86400e3;
const LISTED = [
  { name: "iPhone 上的快捷指令", kind: "writer", source: "shortcut", used_ms: 6 * HOUR, by: "快捷指令", action: "save", made_ms: 12 * DAY },
  { name: "给新助手留的", kind: "analyzer", made_ms: 3 * HOUR },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
];
async function keys(request: APIRequestContext) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true }, keys: LISTED } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}
const row = (page: Page, id: string) => page.getByTestId("keys-list").locator(`.key-row[data-key="${id}"]`);
async function open(page: Page) {
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
}
/** The field in which the key of this row is renamed, opened. */
async function field(page: Page, id: string) {
  await row(page, id).locator(".key-row-head").click();
  await row(page, id).getByTestId("key-rename-open").click();
  const f = row(page, id).locator(".key-rename input");
  await expect(f).toBeFocused();
  return f;
}
/** The names the page asked the core to give a key, from here on. */
function renames(page: Page) {
  const sent: string[] = [];
  page.on("request", (r) => void (r.method() === "PATCH" && /^\/v1\/keys\/[^/]+$/.test(new URL(r.url()).pathname) && sent.push(r.postDataJSON().name)));
  return sent;
}
const chars = (s: string) => Array.from(s).length;

test.beforeEach(async ({ request }) => reset(request));

for (const [what, at, max] of [["a save key made here", 2, 40], ["an analyze key made here", 1, 40], ["a device connected earlier", 0, 60]] as const) {
  test(`${what}: the field takes ${max} characters, one more cannot be typed, and the name that is sent and saved has ${max}`, async ({ page, request }) => {
    const ids = await keys(request);
    await open(page);
    const sent = renames(page);
    const f = await field(page, ids[at]);
    await expect(f).toHaveAttribute("maxlength", String(max));
    // Typed, key by key, as a person does: the field stops at its limit.
    await f.press("ControlOrMeta+a");
    await page.keyboard.type("n".repeat(max + 1));
    expect(chars(await f.inputValue())).toBe(max);
    await page.keyboard.type("z");
    expect(await f.inputValue()).toBe("n".repeat(max));
    await row(page, ids[at]).getByTestId("key-rename-save").click();
    await expect(row(page, ids[at]).locator(".key-rename")).toHaveCount(0);
    await expect(row(page, ids[at]).locator(".key-row-name")).toContainText("n".repeat(max));
    expect(sent).toEqual(["n".repeat(max)]);
    expect(await page.getByTestId("said").count()).toBe(0);
  });
}

test("the ends of what was typed are not sent, and a name of nothing but spaces sends no request", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const sent = renames(page);
  const f = await field(page, ids[2]);
  await f.fill("      ");
  await expect(row(page, ids[2]).getByTestId("key-rename-save")).toBeDisabled();
  await f.press("Enter");
  await expect(row(page, ids[2]).locator(".key-rename")).toHaveCount(1);
  expect(sent).toEqual([]);
  await f.fill("  阳台那台的  ");
  await f.press("Enter");
  await expect(row(page, ids[2]).locator(".key-rename")).toHaveCount(0);
  expect(sent).toEqual(["阳台那台的"]);
});

test("the fake core's list of devices says how long each entry's name may be and which key it is, as the contract has it, and refuses a longer name", async ({ page, request }) => {
  const ids = await keys(request);
  await open(page);
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const { devices } = (await (await request.get("/v1/devices", { headers })).json()) as { devices: { id: string; name: string; category: string; key_id: string | null; name_max: number }[] };
  const of = (name: string) => devices.find((d) => d.name === name)!;
  // A device with the save tier, listed as a key: a device's limit, and it is its own key.
  expect(of("iPhone 上的快捷指令")).toMatchObject({ category: "client", key_id: ids[0], name_max: 60 });
  // A save key made here: a key's limit.
  expect(of("只管收集的")).toMatchObject({ category: "client", key_id: ids[2], name_max: 40 });
  // The assistant that stands for an analyze key: a key's limit.
  expect(of("给新助手留的")).toMatchObject({ category: "assistant", key_id: ids[1], name_max: 40 });
  // Every entry says both, and one that is not a key says so with null: a device signed in, an assistant connected the old way.
  for (const d of devices) expect(typeof d.name_max === "number" && d.name_max >= 1 && (d.key_id === null || typeof d.key_id === "string"), JSON.stringify(d)).toBe(true);
  const plain = devices.filter((d) => d.key_id === null);
  expect(plain.some((d) => d.category === "client")).toBe(true);
  for (const d of plain) expect(d.name_max, d.name).toBe(60);
  // One more than an entry says is refused, the number it says is taken.
  for (const d of [of("只管收集的"), of("iPhone 上的快捷指令")]) {
    expect((await request.patch(`/v1/devices/${d.id}`, { headers, data: { name: "长".repeat(d.name_max + 1) } })).status(), d.name).toBe(400);
    expect((await request.patch(`/v1/devices/${d.id}`, { headers, data: { name: "长".repeat(d.name_max) } })).status(), d.name).toBe(200);
  }
});
