// An in-memory fake of the client side of contract/openapi.yaml, for developing and testing
// the web app before the real core runs. One user (and a second who is only someone else, see `SECOND_EMAIL`),
// made-up content, nothing persisted.
//   node dev/fake-core.mjs            (port 8803, PORT overrides)
// It also serves ../dist with single-page-application fallback, as production does.
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const PORT = Number(process.env.PORT ?? 8803);
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const LOGIN_CODE = "246810";
const TZ_OFFSET_MS = 8 * 3600e3; // the seeded user lives in Asia/Shanghai
const DAY = 86400e3, HOUR = 3600e3;

// ---------------------------------------------------------------- contract constants
const LIMITS = {
  item_expiry_default_days: 30, item_expiry_max_days: 365, expiry_options_default: [7, 30, 90, 365],
  claim_minutes: 30, claim_max_items: 10, device_code_minutes: 10, login_code_minutes: 10,
  login_code_max_attempts: 5, device_idle_days: 90, asset_max_bytes: 3145728, image_long_edge_px: 1600,
  storage_quota_bytes: 1073741824, triage_per_user_per_day: 200, triage_default_after_minutes: 10,
  page_fetch_timeout_seconds: 8, queue_idle_days: 7, analysis_summary_max_chars: 60, analysis_points_max: 3,
  notify_wait_seconds: 120, notify_max_wait_seconds: 600, text_max_chars: 200000, video_max_minutes: 15, video_wait_minutes: 60,
  clip_text_max_chars: 200000, attach_window_minutes: 10, item_attachments_max: 9,
  ask_per_user_per_day: 50, ask_question_max_chars: 2000, thread_history_max_turns: 10,
  keys_created_per_user_per_day: 20, keys_per_user_max: 100, key_name_max_chars: 40, key_copies_per_user_per_hour: 30, key_activity_days: 30, key_activity_clients_per_day: 10, device_stale_days: 30,
};
const SHARED_RULES = {
  secret_like: {
    description: "Content that looks like a password or a credential. A client must ask the user before saving it, and must not silently drop it. A match on any pattern counts.",
    max_length_checked: 200,
    patterns: [
      { name: "private_key_block", regex: "-----BEGIN [A-Z ]*PRIVATE KEY-----" },
      { name: "known_credential_prefix", regex: "\\b(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})\\b" },
      { name: "bearer_or_basic_header", regex: "\\b(authorization|bearer|basic)[:= ]+[A-Za-z0-9._~+/=-]{16,}", flags: "i" },
      { name: "assignment_of_secret", regex: "\\b(pass(word|wd)?|secret|api[_-]?key|access[_-]?key|private[_-]?key)\\s*[:=]\\s*\\S{6,}", flags: "i" },
      { name: "single_dense_string", description: "One line, no spaces, 12 to 64 characters, with a lower-case letter, an upper-case letter, a digit and a symbol, and not a URL.", regex: "^(?!https?://)(?=\\S*[a-z])(?=\\S*[A-Z])(?=\\S*\\d)(?=\\S*[^A-Za-z0-9])\\S{12,64}$" },
      { name: "short_digits_only", description: "Nothing but 4 to 6 digits, with at most one space or hyphen between them (482913, 482 913, 482-913). Seven digits and more do not count.", regex: "^(?=(?:[ -]?[0-9]){4,6}$)[0-9]+[ -]?[0-9]+$" },
      { name: "labelled_secret_zh", description: "A Chinese label (密码, 口令, 验证码), a word that gives a value (是, 为, a colon of either width, =) and four or more visible ASCII characters.", regex: "(?:密码|口令|验证码)\\s*(?:是|为|：|:|=)\\s*[\\x21-\\x7e]{4,}" },
      { name: "verification_code_zh", description: "验证码 followed by 4 to 8 digits, as a text message writes it.", regex: "验证码\\s*[0-9]{4,8}" },
    ],
  },
  clip_key: {
    description: "The fingerprint a client sends in place of a copied text (`SaveRequest.clip_key`): SHA-256 of the UTF-8 bytes of the very string the client would send as `clip_text`, written as 64 lower-case hexadecimal characters.",
    algorithm: "sha256", input: "utf-8", output: "hex-lower",
    // Worked out here, not written out: four long hexadecimal strings in a source file look like keys to a
    // scanner for secrets. tests/save-several.test.ts holds them against the contract's own samples.
    samples: ["明天上午十点开会", "好的👍", "第一行\n第二行", "  hello  "].map((text) => ({ text, clip_key: crypto.createHash("sha256").update(text, "utf8").digest("hex") })),
  },
  save_messages: {
    description: "The one sentence a saving client shows. The core returns the key and the text.",
    saved: { zh: "已存入。", en: "Saved." },
    duplicate: { zh: "之前存过了，没有重复存。", en: "Already saved. Nothing was added." },
    saved_image_skipped_quota: { zh: "已存入。图片没存入：超出存储配额。", en: "Saved. The image was not stored: storage quota exceeded." },
    saved_file_skipped_quota: { zh: "已存入。文件没存入：超出存储配额。", en: "Saved. The file was not stored: storage quota exceeded." },
    queued_offline: { zh: "还没存入，排着队，联网后自动存入。", en: "Not saved yet. Queued, and it will be saved when you are back online." },
    failed: { zh: "没存入：{reason}", en: "Not saved: {reason}" },
    queued_not_connected: { zh: "还没存入，排着队，接入后自动存入。", en: "Not saved yet. Queued, and it will be saved once this device is connected." },
    declined: { zh: "没存入。", en: "Not saved." },
    secret_like_question: { zh: "这段内容看起来像密码或凭据，还要存入吗？", en: "This looks like a password or a credential. Save it anyway?" },
  },
  verdicts: {
    worth_deep_dive: { zh: "值得深挖", en: "Worth a deep dive" },
    good_to_know: { zh: "知道就行", en: "Good to know" },
    skippable: { zh: "可以略过", en: "Skippable" },
  },
  content_unavailable: { zh: "没取到内容", en: "Content could not be fetched" },
  video: {
    reading: { zh: "正在读视频里的话，读好了会接着解读。", en: "Reading what is said in the video. The analysis follows when it is done." },
    no_speech: { zh: "视频里没有识别出话语。", en: "No speech was recognized in the video." },
    too_long: { zh: "视频太长（超过 {minutes} 分钟），没读。", en: "The video is too long (over {minutes} minutes) and was not read." },
    unavailable: { zh: "视频里的话没取到。", en: "What is said in the video could not be fetched." },
    recognized_text_label: { zh: "识别出来的文字", en: "Recognized text" },
    recognized_text_note: { zh: "从视频的声音识别出来的，可能有错字。", en: "Recognized from the video's sound. It may contain mistakes." },
  },
  auto_lookup: {
    label: { zh: "自动查找，不是视频内容", en: "Found automatically, not from the video" },
    note: { zh: "根据这条帖子上的文字、作者和话题自动找到的。不是视频里说的，也不是帖子里写的，可能找错。", en: "Found automatically from this post's caption, author and topics. Not what the video says, and not written in the post. It may be wrong." },
    point_prefix: { zh: "自动查找（不是视频内容）：", en: "Found automatically (not from the video): " },
  },
  notifications: {
    one_analysis: { zh: "「{title}」的解读好了，可以看判定。", en: "The analysis of “{title}” is ready. You can see the verdict." },
    one_deep_read: { zh: "「{title}」的精读好了，可以去深挖队列看精读。", en: "The deep read of “{title}” is ready. See it in the deep-dive queue." },
    many_analysis: { zh: "{n} 条的解读好了，可以去看。", en: "{n} analyses are ready." },
    many_deep_read: { zh: "{n} 条的精读好了，可以去看。", en: "{n} deep reads are ready." },
    many_mixed: { zh: "{n} 条处理好了，可以去看。", en: "{n} items are ready." },
    // What an item without a title of its own is called (core#120); Today's cards use the same words (web#245).
    one_untitled_link: { zh: "你存的网页", en: "A page you saved" },
    one_untitled_text: { zh: "你存的文字", en: "Text you saved" },
    one_untitled_image: { zh: "你存的图片", en: "An image you saved" },
    one_untitled_file: { zh: "你存的文件", en: "A file you saved" },
    one_untitled_other: { zh: "你存的内容", en: "An item you saved" },
  },
  opening_line: {
    description: "What a user sends to a chat assistant to start a deep dive. It carries no content; the assistant fetches it.",
    zh: "深挖这一条：{first_line}", en: "Deep dive into this item: {first_line}",
  },
};
// The sentence of a code when the handler gave none of its own: the core's `DEFAULT_TEXTS` (core `src/errors.ts`),
// word for word and with every code the core has (web#608). When the core changes one, it changes here; the case
// "the sentence of a code alone" in e2e/real-core.spec.ts asks this fake and a real core for three of them
// (`unauthorized`, `not_found`, `idempotency_key_required`) and is red when they differ. The others no request
// reaches on both: `node dev/fake-core-sentences.mjs <a checkout of the core>` compares this whole table, and
// `KEY_ERRORS` below, with the core's: the night's step against a real core runs it (web#617). One code a line.
const ERRORS = {
  bad_request: ["请求格式不对，或有字段超出范围。", "The request is malformed or a field is out of range."],
  unauthorized: ["没有凭据，或凭据无效、已撤销、已过期。", "No credential, or it is unknown, revoked or expired."],
  key_revoked: ["这把钥匙已经被它的主人在 KeepEssence 里撤掉了。请向对方要一把新的。", "This key was revoked by its owner in KeepEssence. Ask them for a new key."],
  forbidden: ["这个凭据的权限不允许这样做。", "This credential's permission does not allow this."],
  not_found: ["没有这个东西。", "There is no such thing."],
  conflict: ["这个请求和当前状态冲突。", "The request conflicts with the current state."],
  gone: ["它已经不在了。", "It is no longer available."],
  too_large: ["这个文件太大了，最大能存 3 MB。", "This file is too large. Files can be up to 3 MB."],
  unsupported_type: ["文件头和允许的类型不符。", "The file header does not match an allowed type."],
  rate_limited: ["请求太多，请稍后再试。", "Too many requests. Try again later."],
  not_invited: ["这个邮箱不在邀请名单里。", "This email is not on the invitation list."],
  last_manager: ["最后一台管理档的设备不能降档，也不能撤销。", "The last device with the manage tier cannot be lowered or revoked."],
  claim_lost: ["认领已过期，这份活已被别的助手认领。", "The claim expired and the work was claimed by someone else."],
  invalid_result: ["交回的结果不符合要求的字段。", "A submitted result does not follow the required fields."],
  idempotency_key_required: ["缺少 Idempotency-Key 请求头。", "The Idempotency-Key header is missing."],
  server_error: ["核心出了问题。", "Something went wrong in the core."],
};
const TIERS = ["save", "read", "manage"];
const STEPS = ["triage", "analysis", "digest", "deep_read", "deep_dive"];
const ASSET_TYPES = ["image/webp", "image/png", "image/jpeg", "image/gif", "application/pdf", "text/plain", "text/markdown"];
const IMAGE_TYPES = ["image/webp", "image/png", "image/jpeg", "image/gif"];
const CLIENTS = ["web", "phone", "extension", "shortcut", "share", "menubar", "eink"];

// What a device is told when its tier is below what the operation asks for, on any path (core `DEVICE_MAY_NOT` in
// `src/app.ts`, core#220), word for word. The core says it to a device only: every other 403 that has no sentence
// of its own keeps the one of the code (`ERRORS.forbidden`, `KEY_ERRORS.forbidden`).
const DEVICE_MAY_NOT = ["这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。", "This device isn’t allowed to do that. Try again on a device with Manage permission."];
class HttpError extends Error {
  constructor(status, code, message) { super(code); this.status = status; this.code = code; this.text = message; }
}
const fail = (status, code, message) => { throw new HttpError(status, code, message); };

// ---------------------------------------------------------------- helpers
const iso = (ms) => new Date(ms).toISOString();
// What time it is for the account: the real clock, or the one `/__test/reset` was given (`now`, an ISO time; it
// runs on from there). The day, the hour the daily digest is due at (21:00 where the user lives), how long ago
// things were saved and when the assistants last came all read this one, so a case can stand at a named minute
// (web#353: a case was red from 21:00 to 24:00 in Shanghai, whatever the tree). The ten-minute and download
// clocks are not moved by it.
let SHIFT = 0;
const clock = () => Date.now() + SHIFT;
const ago = (ms) => iso(clock() - ms);
const dayOf = (ms) => new Date(ms + TZ_OFFSET_MS).toISOString().slice(0, 10);
const today = () => dayOf(clock());
const dayN = (n) => dayOf(clock() - n * DAY); // n days ago
const rid = (p, n = 8) => `${p}_${crypto.randomBytes(n).toString("hex")}`;
const rank = (t) => TIERS.indexOf(t);
const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return null; } };
// As the core does for a title made from the first sentence: cut at a word or clause, end with "…".
function shorten(text, max) {
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = chars.slice(0, max - 1);
  let cut = head.length;
  for (let i = head.length - 1; i >= Math.floor(head.length * 0.6); i--) if (/[\s,;:，；：、。.!?！？]/.test(head[i])) { cut = i; break; }
  return head.slice(0, cut).join("").replace(/[\s,;:，；：、]+$/, "") + "…";
}
const normCode = (c) => decodeURIComponent(c).toUpperCase().replace(/[^A-Z0-9]/g, "");

// ---------------------------------------------------------------- state and seed
let S;
// The account a user deleted themselves (DELETE /v1/account), for the tests to see. A reset forgets it.
let DELETED = null;

function analysis(a, summary, key_fact, points, verdict, related_hint = null, created = 30 * 60e3) {
  return { unavailable: false, summary, key_fact, points, verdict, related_hint, assistant: { id: a.id, name: a.name }, created_at: ago(created) };
}

// How many requests have come, and how many times the fake was put to its seed: a request held by `/__test/delay`
// is told by them from the ones of the case that runs when it wakes.
let ARRIVED = 0, SEEDS = 0;
function seed(opts = {}) {
  SEEDS++;
  const builtin = { id: "as_builtin", name: "内置助手", kind: "scheduled", steps: ["analysis", "digest"], built_in: true, connected_at: null, last_seen_at: ago(4 * 60e3), runs_at: null };
  const adu = { id: "as_adu", name: "阿读", kind: "scheduled", steps: ["analysis", "digest", "deep_read", "deep_dive"], built_in: false, connected_at: ago(20 * DAY), last_seen_at: ago(50 * 60e3), runs_at: "agent.example.com" };
  const ashen = { id: "as_ashen", name: "阿深", kind: "chat", steps: ["deep_dive"], built_in: false, connected_at: ago(12 * DAY), last_seen_at: ago(3 * DAY), runs_at: "chat.example.com" };
  S = {
    user: { id: "u_reader", timezone: "Asia/Shanghai", lang: "zh" }, email: "reader@example.com",
    devices: new Map(), creds: new Map(), assistants: [builtin, adu, ashen],
    settings: {
      rules: "讲工程实践的长文交给阿读，保留 90 天。\n新闻和版本发布保留 7 天。",
      expiry_options: [7, 30, 90, 365], notify: true, always_my_language: false,
      roles: { analysis: "as_builtin", digest: "as_builtin", deep_read: "as_adu", deep_dive: "as_ashen" },
      calendar_enabled: false, calendar_secret: crypto.randomBytes(16).toString("hex"),
    },
    items: new Map(), digests: new Map(), queue: new Map(), notes: [], assets: new Map(),
    saved: new Map(), noteDays: new Set(), idem: new Map(), codes: new Map(), oauth: new Map(),
    storage: { used_bytes: 320 * 1048576 + 4096, quota_bytes: 1073741824 },
    pushes: [], decisions: [], lastSaved: null, goneCleared: !!opts.gone_cleared, goneInRest: !!opts.gone_in_rest, noDigestReason: opts.no_digest_reason, overQuota: !!opts.over_quota,
    delay: 0, delayOnly: null, failNext: null, digestListRequests: [], itemListRequests: [],
    // spec#44: the fingerprint of a copied text → the item that holds the text; how many times a copied text was sent;
    // a content type `POST /v1/assets` refuses for the test; the test's clock (`/__test/clock`).
    clipSeen: new Map(), clipTexts: 0, refusedType: null, skew: 0,
    // The conversation about an item (`…/thread`, project#8): the turns per item, how many questions a day (`ask_per_day` of
    // `/__test/reset`; 0 is the operator's "off": `can_chat` false), whether there is a model to ask, how many were asked
    // today, and what `/__test/thread` arranged. Every question that reached here is in `threadRequests`.
    // `no_can_chat` of `/__test/reset` is a core from before the conversation: an item's detail has no `can_chat` field at all.
    threads: new Map(), askPerDay: Number.isInteger(opts.ask_per_day) ? opts.ask_per_day : LIMITS.ask_per_user_per_day, noModel: !!opts.no_model, asked: 0, noCanChat: !!opts.no_can_chat, noItemFilter: !!opts.no_item_filter, noQuestion: !!opts.no_question,
    threadMs: 0, threadLoadMs: 0, threadNoAnswer: false, threadConflictNext: false, threadGoneAtQuestion: false, threadCut: null, threadDropped: null, threadReadsFail: 0, threadRequests: [],
    // Fixed keys (spec#66, techspec §12): the keys made with `POST /v1/keys`, newest first, and the three switches of
    // the deployment. The fake stands as the service is to go live (Cheney, 2026-12-20): the copy of a key on, an
    // analyzer key deleting an item off. `/__test/keys` sets the switches and puts keys there. Every key's text here
    // is made up and says so.
    keys: [], switches: { key_copy: true, analyzer_key_delete: false, key_delete_keeps_title: false }, keysMade: 0,
    // The devices connected earlier that were revoked while they were listed as keys: the core still knows their ids
    // (revoking one again changes nothing, renaming one is refused). What was counted against a limit, per window
    // (`countHit`).
    keysGone: new Set(), hits: new Map(),
    // Of those, what the list of keys still shows of each while a line of its record is left (core `listedKeys`): the
    // row as it was when it was revoked, with when that was. And the deployment's numbers a case put in place of the
    // usual ones (`limits` of `/__test/keys`).
    revokedDevices: new Map(), limits: {},
    // The record of each key's use (`listKeyActivity`): the key's id, or the device's for one connected earlier, to its
    // lines, the newest first.
    keyActivity: new Map(), keyLines: 0,
    pushKey: (() => { const e = crypto.createECDH("prime256v1"); e.generateKeys(); return e.getPublicKey().toString("base64url"); })(),
  };
  // An account that exists already, in this language: signing in does not change it.
  if (opts.account_lang) { S.user.lang = opts.account_lang; S.signedInOnce = true; }
  S.devices.set("dev_ext", { id: "dev_ext", name: "Chrome 扩展 · Mac", category: "client", client: "extension", tier: "save", created_at: ago(9 * DAY), last_used_at: ago(3 * 3600e3), notifications: false });
  S.oauth.set("req_demo", { client_name: "Example Chat", client_uri: "https://chat.example.com", redirect_host: "chat.example.com", steps_requested: ["deep_dive"], state: "xyz" });
  S.oauth.set("req_agent", { client_name: "My Agent", client_uri: null, redirect_host: "agent.example.com", steps_requested: ["analysis", "digest", "deep_read", "deep_dive"], state: "xyz" });
  // A new service: no assistant has come yet (what a real new account shows).
  if (opts.never_came) for (const a of [builtin, adu, ashen]) a.last_seen_at = null;
  // The assistants are in trouble (web#282): every one of them last came more than a day ago, and the seed has items
  // waiting; nothing else of the seed changes (`no_assistants`, below, also takes the analyses away and sets why
  // there is no digest). `none_connected`: no assistant is on the list at all, not even a built-in one, and nobody
  // holds a role. `analysis_role`: who holds the analysis role (an assistant's id, or null for nobody).
  if (opts.all_quiet) for (const a of [builtin, adu, ashen]) a.last_seen_at = ago(2 * DAY);
  if (opts.none_connected) { S.assistants = []; for (const role of Object.keys(S.settings.roles)) S.settings.roles[role] = null; }
  if (opts.analysis_role !== undefined) S.settings.roles.analysis = opts.analysis_role;
  // An empty account is a new one: this is its first month, as the core would say.
  if (opts.empty) { S.firstMonth = true; return; }

  const put = (it) => S.items.set(it.id, { kind: "link", site: null, url: null, stage: "analysed", content_unavailable: false, dispatch_to: { id: builtin.id, name: builtin.name }, expiry_days: 30, pinned: false, signal: null, analysis: null, body: null, asset_id: null, digest_day: null, source: "web", clip_text: null, attachment_ids: [], ...it });
  const H = 3600e3;
  // Today: not yet in a daily digest.
  put({ id: "it_saved", title: "写给自己的发布检查单", site: "notes.example.net", url: "https://notes.example.net/release-checklist", created_at: ago(2 * 60e3), stage: "saved", dispatch_to: null });
  put({ id: "it_triaged", kind: "text", title: "读书会备忘：下周讨论第三章", created_at: ago(20 * 60e3), stage: "triaged", dispatch_to: { id: adu.id, name: adu.name }, body: "读书会备忘：下周讨论第三章\n每人带一个自己工作里的例子，说明「先定接口再写实现」哪里行得通，哪里行不通。" });
  put({ id: "it_worth", title: "租约与认领：一份活怎么只归一个人", site: "blog.example.dev", url: "https://blog.example.dev/leases", created_at: ago(1 * H), body: "任务队列里，一份活同时只该有一个人在做。常见的做法是认领加租约……",
    analysis: analysis(builtin, "用租约解决任务队列里「一份活两个人做」的问题，给出了三条可照做的规则。", "文章 · 约 3200 字", ["认领必须带期限，过期自动放回。", "交回要能重放：同一份交两遍只留一份。", "续期只能由持有者做。"], "worth_deep_dive", "和上周存的《持久化执行的三件事》讲的是同一个问题。", 40 * 60e3) });
  put({ id: "it_queued", title: "durable-harness：可重放的工具调用", site: "code.example.com", url: "https://code.example.com/example/durable-harness", created_at: ago(2 * H), dispatch_to: { id: adu.id, name: adu.name },
    analysis: analysis(adu, "一个把工具调用记成「意图、效果、结果」三段的小库，崩溃后可以接着跑。", "代码仓库 · TypeScript · 1.2k 星", ["每次调用先落一条意图。", "重放时跳过已有结果的调用。"], "worth_deep_dive", null, 90 * 60e3) });
  put({ id: "it_know", title: "十分钟看懂向量检索", site: "video.example.com", url: "https://video.example.com/watch/vec-10min", created_at: ago(3 * H),
    analysis: analysis(builtin, "用动画讲了向量检索的基本思路：把文字变成坐标，再找最近的点。", "视频 · 10 分 24 秒", ["近似最近邻是用精度换速度。", "索引要随数据重建。"], "good_to_know", null, 2 * H) });
  put({ id: "it_skip", title: "某构建工具发布 2.4 版", site: "news.example.org", url: "https://news.example.org/build-tool-2-4", created_at: ago(4 * H), expiry_days: 7,
    analysis: analysis(builtin, "例行版本更新：启动快了一些，修了几个缺陷，没有破坏性改动。", "新闻 · 约 400 字", ["冷启动快了约一成。"], "skippable", null, 3 * H) });
  put({ id: "it_unavail", title: "example.org 上的一个页面", site: "example.org", url: "https://example.org/members/only", created_at: ago(5 * H), content_unavailable: true,
    analysis: { unavailable: true, summary: "没取到内容", assistant: { id: builtin.id, name: builtin.name }, created_at: ago(4 * H) } });
  S.queue.set("it_queued", { item_id: "it_queued", added_at: ago(90 * 60e3), deep_read: "waiting", report: null, went_at: null, fetched_at: null, entry: null });

  // Daily digests for the previous five days; yesterday's is unread.
  const worthPool = [
    ["把评审意见写成可以执行的句子", "评审意见要写成对方能直接照做的一句话，文中给了六个改写的例子。"],
    ["为什么小团队不该先上微服务", "拆服务的成本先于收益到来，作者用三个团队的经历说明什么时候才值得拆。"],
    ["一次线上事故的完整复盘", "事故的根因不是那一行代码，而是没人知道那个开关还连着线上。"],
    ["提示词不是咒语：怎么系统地改它", "把提示词当成代码来改：有样例、有对照、一次只动一处。"],
    ["本地优先的软件是什么意思", "数据先在自己的设备上，联网只是同步；文章列了七条判断标准。"],
    ["读论文的三遍法", "第一遍只看标题、摘要和图，决定值不值得读第二遍。"],
    ["给接口起名字的十条经验", "名字要说明它做什么，不说明它怎么做；十条里有四条讲的是别起什么名字。"],
    ["缓存失效为什么难", "难的不是失效本身，而是失效和写入之间的那一小段时间。"],
    ["写好一份设计文档的开头", "开头只回答三个问题：要解决什么、不解决什么、怎么算做完。"],
    ["长期主义者的周计划", "周计划只列三件事，其余的都算机动；作者坚持了两年的记录。"],
  ];
  const restPool = ["某数据库发布了新的小版本", "一张讲清楚时区的图", "键盘布局的简短历史", "周末做的一个小工具", "关于会议纪要的一条短帖", "一个字体的更新说明", "终端配色方案合集", "某播客的一期节目单", "读者来信：关于上一篇的补充", "一份开源许可证的对比表", "路由器固件的更新日志", "如何给照片批量改名", "一个命令行小技巧", "某大会的日程表", "排版里的避头尾规则", "旧文重读：关于专注", "一份咖啡冲煮参数表", "一个日历应用的评测", "文件同步工具的三种思路", "关于写作节奏的一段话"];
  for (let n = 1; n <= 5; n++) {
    const day = dayN(n), ids = [], at = (h) => ago(n * DAY + h * H);
    const add = (suffix, title, extra) => {
      const id = `d${n}_${suffix}`; ids.push(id);
      put({ id, title, site: "read.example.com", url: `https://read.example.com/${id}`, created_at: at(ids.length), digest_day: day, ...extra });
    };
    const w = (i) => worthPool[(n - 1) * 2 + i];
    add("w1", w(0)[0], { line: w(0)[1], analysis: analysis(builtin, w(0)[1].slice(0, 58), "文章 · 约 2800 字", ["结论在第二节。"], "worth_deep_dive", null, n * DAY) });
    add("w2", w(1)[0], { line: w(1)[1], analysis: analysis(builtin, w(1)[1].slice(0, 58), "文章 · 约 1900 字", ["有三个例子。"], "worth_deep_dive", null, n * DAY) });
    const r = (i) => restPool[(n - 1) * 4 + i];
    add("r1", r(0), { analysis: analysis(builtin, "一条简短的更新，没有需要跟进的地方。", "新闻 · 约 300 字", [], "good_to_know", null, n * DAY) });
    add("r2", r(1), { analysis: analysis(builtin, "内容很短，看标题就够了。", "帖子 · read.example.com", [], "skippable", null, n * DAY) });
    add("r3", r(2), { signal: "not_interested", analysis: analysis(builtin, "一篇背景介绍，写得清楚。", "文章 · 约 1500 字", ["适合当参考。"], "worth_deep_dive", null, n * DAY) });
    add("r4", r(3), { signal: "seen", analysis: analysis(builtin, "一个小工具的介绍。", "文章 · 约 700 字", [], "good_to_know", null, n * DAY) });
    if (n === 2) { add("q1", "认领过期之后：重放安全的三种做法", { analysis: analysis(adu, "比较了三种让交回可以重放的做法。", "文章 · 约 4100 字", ["按内容去重最省事。"], "worth_deep_dive", null, n * DAY) }); }
    if (n === 3) { add("q1", "从零写一个定时任务调度器", { analysis: analysis(adu, "一步步写出一个能错过补跑的调度器。", "文章 · 约 5200 字", ["补跑要有上限。"], "worth_deep_dive", null, n * DAY) }); }
    S.digests.set(day, {
      day, read: n > 1, item_ids: ids, saved: ids.length + 2,
      summary: `这一天存入了 ${ids.length + 2} 条。两条讲的是怎么把事情做得可重复、可检查，值得坐下来细看；其余的多是版本更新和短帖，知道有这回事就行。`,
      question: ["如果只能留下今天读到的一句话，会是哪一句？", "手上哪件事，其实缺的只是一个期限？", "上一次改变主意，是因为读到了什么？", "哪一条规则是你自己定的，却最常自己破？", "明天最想弄明白的一个问题是什么？"][n - 1],
      assistant: { id: builtin.id, name: builtin.name },
    });
    S.saved.set(day, ids.length + 2);
  }
  S.queue.set("d2_q1", { item_id: "d2_q1", added_at: ago(2 * DAY), deep_read: "ready", went_at: ago(20 * H), fetched_at: ago(19 * H), entry: "https://agent.example.com/dive/abc",
    report: { read: "文章比较了三种做法：按请求键去重、按内容去重、按版本号拒绝旧的交回。作者的结论是按内容去重最省事，但要求结果是确定的。", found: "另外查了两篇相关的文章：一篇讲租约的时钟漂移，一篇讲幂等键该存多久。两篇都同意「期限要比最慢的一次处理长」。", questions: ["结果不确定（比如带时间戳）时，按内容去重还成立吗？", "幂等键存 7 天的依据是什么？", "续期失败时该放弃还是做完再交？"], assistant: { id: adu.id, name: adu.name } } });
  S.queue.set("d3_q1", { item_id: "d3_q1", added_at: ago(5 * H), deep_read: "reading", report: null, went_at: null, fetched_at: null, entry: null });

  // Notes.
  const note = (id, daysAgo, title, body, sources, itemId) => {
    const it = S.items.get(itemId);
    S.notes.push({ id, title, body, created_at: ago(daysAgo * DAY + 2 * H), assistant: { id: ashen.id, name: ashen.name, submitted_by_user: id === "n3" },
      origin: it ? { item_id: it.id, item_title: it.title, item_url: it.url, digest_day: it.digest_day } : null, sources, asset_ids: [] });
    S.noteDays.add(dayN(daysAgo));
  };
  note("n1", 1, "一份活只归一个人：认领、租约、重放", "一份活同时只归一个助手，靠的是**认领**；认领会过期，靠的是**租约**；过期之后别人接着做不出乱子，靠的是**重放安全**。三件事缺一件，另外两件都白做。\n\n## 结论\n\n1. 租约定 30 分钟，比最慢的一次处理长。\n2. 交回按内容去重，同一份交两遍只留后一次。\n3. 不能重放的工具，不在取活的路上调用。\n\n## 还没想清楚的\n\n- 时钟不准时租约怎么算。\n- 详见 [Leases in job queues](https://blog.example.dev/leases)。", [{ title: "Leases in job queues", url: "https://blog.example.dev/leases" }, { title: "Durable harness: intent, effect, result", url: "https://code.example.com/example/durable-harness" }], "d2_w1");
  note("n2", 4, "评审意见的写法", "评审意见写给要改的人看，不是写给自己看。\n\n## 三条\n\n- 说**哪里**，引用原句。\n- 说**为什么**，一句话。\n- 说**怎么改**，给一个可以直接用的版本。\n\n> 一条意见如果对方看完不知道下一步做什么，就等于没写。", [{ title: "把评审意见写成可以执行的句子", url: "https://read.example.com/d4_w1" }], "d4_w1");
  note("n3", 12, "向量检索的边界", "向量检索擅长「意思相近」，不擅长「一字不差」。\n\n## 什么时候不用它\n\n- 找编号、人名、报错原文：用关键词。\n- 数据不到一万条：直接全扫，`cosine` 算一遍也很快。\n\n## 什么时候用\n\n问题和答案的用词不一样的时候。", [{ title: "十分钟看懂向量检索", url: "https://video.example.com/watch/vec-10min" }], null);
  note("n4", 31, "设计文档的开头只回答三个问题", "开头不写背景，写这三句：\n\n1. 要解决什么。\n2. **不**解决什么。\n3. 怎么算做完。\n\n背景放到后面，给需要的人看。", [{ title: "写好一份设计文档的开头", url: null }], null);
  // `no_notes`: an account that has kept no note yet (the queue and everything else as seeded).
  if (opts.no_notes) S.notes = [];

  // Days further back: some saved, some empty.
  for (let n = 6; n <= 75; n++) { const k = (n * 7) % 5; if (k) S.saved.set(dayN(n), k + 2); }
  S.saved.set(today(), 7);

  if (opts.no_deep) {
    // Nobody can deep read or deep dive: only the built-in assistant is left.
    S.assistants = [builtin];
    S.settings.roles = { ...S.settings.roles, deep_read: null, deep_dive: null };
    for (const it of S.items.values()) if (it.dispatch_to?.id !== builtin.id) it.dispatch_to = { id: builtin.id, name: builtin.name };
  }
  if (opts.no_assistants) {
    // Every assistant has come before and none lately. One that has never come counts as
    // expected soon, and the status bar is then not red.
    builtin.last_seen_at = ago(4 * DAY); adu.last_seen_at = ago(5 * DAY); ashen.last_seen_at = ago(6 * DAY);
    for (const it of S.items.values()) if (!it.digest_day) { it.analysis = null; it.stage = it.stage === "saved" ? "saved" : "triaged"; it.content_unavailable = false; }
    S.items.get("it_unavail").created_at = ago(27 * DAY);
    S.queue.delete("it_queued");
    S.noDigestReason = "no_assistant";
  }
}

// ---------------------------------------------------------------- views
const inQueue = (id) => S.queue.has(id);
const assistantById = (id) => S.assistants.find((a) => a.id === id);
// The term counts from when the item was saved, or from when a kept item got an end date again.
const termStart = (it) => it.term_from ?? Date.parse(it.created_at);
function daysLeft(it) {
  if (it.pinned) return null;
  return Math.max(0, it.expiry_days - Math.floor((clock() - termStart(it)) / DAY));
}
function itemOut(it, detail = false) {
  const o = { id: it.id, kind: it.kind, title: it.title, site: it.site, url: it.url, created_at: it.created_at, stage: it.stage, content_unavailable: it.content_unavailable, video_state: it.video_state ?? null,
    dispatch_to: it.stage === "saved" && !it.user_assistant ? null : it.dispatch_to, days_left: daysLeft(it), pinned: it.pinned, signal: it.signal, in_queue: inQueue(it.id), analysis: it.analysis, attachment_ids: [...(it.attachment_ids ?? [])],
    // An assistant holds the item at this moment (core#129): never once it has an analysis.
    working: !!it.working && !it.analysis };
  // Why nothing was had (core#167): the key is there only on an item a test gave one (`/__test/today-items`), with the
  // value as given, so that a value no client knows and an explicit null can be sent too. The core sends the key only
  // with `content_unavailable` true and one of the contract's values.
  if ("unavailable_reason" in it) o.unavailable_reason = it.unavailable_reason;
  if (!detail) return o;
  const tags = [];
  if ((it.stage !== "saved" || it.user_assistant) && it.dispatch_to) tags.push(`assistant:${it.dispatch_to.name}`);
  // A kept item has no end date, so no expiry tag is listed for it.
  if ((it.stage !== "saved" || it.user_set) && !it.pinned) tags.push(`expiry:${it.expiry_days}`);
  tags.push(`source:${it.source}`);
  // What an automatic lookup found: only in the detail, and absent when there is none (the contract's `AutoLookup`).
  return { ...o, body: it.body, recognized_text: it.recognized_text ?? null, asset_id: it.asset_id, clip_text: it.clip_text ?? null, ...(it.auto_lookup ? { auto_lookup: it.auto_lookup } : {}), tags, expiry_days: it.pinned ? null : it.expiry_days,
    expires_at: it.pinned ? null : iso(termStart(it) + it.expiry_days * DAY),
    // Whether the conversation is on in this core, and nothing about this very item (that is `unavailable` of its conversation).
    ...(S.noCanChat ? {} : { can_chat: S.askPerDay > 0 }) };
}
// What a conversation needs of the item: a usable analysis, or something to read.
const readable = (it) => !it.content_unavailable && it.video_state !== "reading" && !!(it.body || it.recognized_text || it.asset_id);
const usableAnalysis = (it) => !!it.analysis && !it.analysis.unavailable && !!(it.analysis.summary ?? "").trim();
/** A device's name may have this many characters, as it always could (contract `Device.name_max`). */
const DEVICE_NAME_MAX = 60;
function deviceOut(d, me) {
  return { id: d.id, name: d.name, category: "client", client: d.client, tier: d.tier, created_at: d.created_at, last_used_at: d.last_used_at, notifications: !!d.notifications, this_device: d.id === me?.id, last_save: d.last_save ?? null, last_failed: d.last_failed ?? null, name_max: DEVICE_NAME_MAX };
}
// A device with the save tier is listed as a key too (`listKeys`): its entry says so with its own id.
// Each entry says how long its name may be and which key it is, or that it is none (contract `Device.name_max`,
// `Device.key_id`; web#551): a device 60, also one listed as a key; a key made with `createKey` and the assistant
// that stands for one, a key's limit; an assistant that is not a key 60.
const deviceEntry = (d, me) => ({ ...deviceOut(d, me), key_id: d.tier === "save" ? d.id : null });
const assistantDevice = (a) => ({ id: a.id, name: a.name, category: "assistant", steps: a.steps, created_at: a.connected_at ?? ago(0), last_used_at: a.last_seen_at, notifications: false, this_device: false, key_id: a.key_id ?? null, name_max: a.key_id ? LIMITS.key_name_max_chars : DEVICE_NAME_MAX });
function settingsOut(origin, tier) {
  const s = S.settings;
  return { rules: s.rules, preference: null, expiry_options: s.expiry_options, notify: s.notify, timezone: S.user.timezone, lang: S.user.lang, always_my_language: !!s.always_my_language,
    // The account's email, for the manage tier only.
    ...(tier === "manage" ? { email: S.email } : {}), roles: s.roles,
    calendar_image: { enabled: s.calendar_enabled, url: s.calendar_enabled && tier === "manage" ? `${origin}/c/${s.calendar_secret}.svg` : null },
    // core#97: both tiers get it. `/__test/storage` sets the numbers, or takes the field away (a core older than it).
    ...(S.storage ? { storage: S.storage } : {}) };
}
// A row of the deep-read queue and a line of a daily digest say when their item could not be read (spec#42), as the item
// is now. The core's one definition: nothing of it was fetched, or its analysis says only that it could not be read. A line
// whose item is gone does not carry the field. `/__test/unreadable-field` takes the field away (a core older than it).
const unreadableOf = (it) => !!(it?.content_unavailable || it?.analysis?.unavailable);
const unreadableField = (it) => (S.noUnreadableField ? {} : { unreadable: unreadableOf(it) });
function digestOut(d) {
  const days = [...S.digests.keys()].sort(), i = days.indexOf(d.day), worth = [], rest = [];
  for (const id of d.item_ids) {
    const it = S.items.get(id), q = inQueue(id);
    if (!it) {
      // A line whose item is gone, as the core gives it (core src/handlers/reading.ts): it keeps the part it was in
      // when the item went. A line worth a deep dive that nobody had dealt with stays there, with the title and the
      // sentence the digest had; any other is among the rest. `gone_cleared` of `/__test/reset` is the core after
      // core ticket 149: the title and the sentence are empty strings and there is no verdict (web ticket 997).
      // `gone_in_rest` is the core after core ticket 148: a line whose item is gone is among the rest whatever part
      // it was in, and the day's count of those worth a deep dive is smaller by it (web ticket 999). A line that had
      // a mark when its item went still says the mark, as the core does from the archived row.
      const g = d.gone?.[id] ?? { title: "" }, title = S.goneCleared ? "" : g.title;
      if (g.worth && !S.goneInRest) worth.push({ item_id: id, title, site: null, line: S.goneCleared ? "" : g.line, ...(S.goneCleared ? {} : { verdict: "worth_deep_dive" }), available: false, in_queue: false });
      else rest.push({ item_id: id, title, site: null, signal: g.signal ?? null, in_queue: false, available: false, can_restore: false });
      continue;
    }
    if (it.analysis?.verdict === "worth_deep_dive" && !it.signal && !q) worth.push({ item_id: id, title: it.title, site: it.site ?? null, line: it.line ?? it.analysis.summary, verdict: "worth_deep_dive", available: true, in_queue: false, ...unreadableField(it) });
    else rest.push({ item_id: id, title: it.title, site: it.site ?? null, signal: it.signal, in_queue: q, available: true, can_restore: !!it.signal || q, ...unreadableField(it) });
  }
  return { day: d.day, read: d.read, counts: { saved: d.saved, worth: worth.length }, summary: d.summary, worth, rest, question: d.question, assistant: d.assistant,
    previous_day: i > 0 ? days[i - 1] : null, next_day: i < days.length - 1 ? days[i + 1] : null };
}
function queueOut(e) {
  return { item_id: e.item_id, title: S.items.get(e.item_id)?.title ?? "", added_at: e.added_at, deep_read: e.deep_read, report: e.report, went_at: e.went_at, fetched_at: e.fetched_at, entry: e.entry,
    ...unreadableField(S.items.get(e.item_id)) };
}
function markOf(day) {
  if (day > today()) return "future";
  if (S.noteDays.has(day)) return "note";
  const d = S.digests.get(day);
  if (d) return d.read ? "digest_read" : "digest_unread";
  return S.saved.get(day) ? "saved" : "empty";
}
function calendarOut(month) {
  const cur = today().slice(0, 7); month ??= cur;
  const [y, m] = month.split("-").map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = [], counts = { saved: 0, digests: 0, read: 0, notes: 0 };
  for (let d = 1; d <= n; d++) {
    const day = `${month}-${String(d).padStart(2, "0")}`, dg = S.digests.get(day);
    days.push({ day, mark: markOf(day), has_digest: !!dg });
    counts.saved += S.saved.get(day) ?? 0; if (dg) { counts.digests++; if (dg.read) counts.read++; }
  }
  counts.notes = S.notes.filter((x) => dayOf(Date.parse(x.created_at)).startsWith(month)).length;
  const shift = (k) => new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7);
  const floor = new Date(clock() + TZ_OFFSET_MS); floor.setUTCMonth(floor.getUTCMonth() - 12);
  return { month, today: today(), days, counts, previous_month: !S.firstMonth && shift(-1) >= floor.toISOString().slice(0, 7) ? shift(-1) : null, next_month: month < cur ? shift(1) : null };
}
function statusOut() {
  const waiting = [...S.items.values()].filter((i) => i.stage !== "analysed");
  const oldest = waiting.sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  let reason = S.noDigestReason;
  if (reason === undefined) {
    if (S.digests.has(today())) reason = null;
    else if (new Date(clock() + TZ_OFFSET_MS).getUTCHours() < 21) reason = "not_yet_time";
    else reason = [...S.items.values()].some((i) => !i.digest_day && i.analysis) ? "waiting_for_assistant" : "nothing_analysed";
  }
  return {
    assistants: S.assistants.map((a) => ({ id: a.id, name: a.name, last_seen_at: a.last_seen_at,
      state: a.working ? "working" : !a.last_seen_at ? "never" : clock() - Date.parse(a.last_seen_at) < DAY ? "recent" : "quiet" })),
    saved_today: S.saved.get(today()) ?? 0, waiting: waiting.length,
    oldest_waiting_deleted_on: oldest ? dayOf(Date.parse(oldest.created_at) + oldest.expiry_days * DAY) : null, no_digest_reason: reason,
  };
}
function page(list, q) {
  const limit = Math.min(100, Math.max(1, Number(q.get("limit") ?? 20) || 20)), start = Number(q.get("cursor") ?? 0) || 0;
  return { slice: list.slice(start, start + limit), next_cursor: start + limit < list.length ? String(start + limit) : null };
}
function calendarSvg(theme) {
  const dark = theme === "dark", ink = dark ? "#F5F5F3" : "#0B0B0B", grey = dark ? "#929290" : "#6B6B6B", bg = theme === "clear" ? "" : `<rect width="196" height="${28 * 5 + 28}" fill="${dark ? "#0B0B0B" : "#F5F5F3"}"/>`;
  const dots = calendarOut().days.filter((d) => d.mark !== "future").map((d, i) => {
    const x = 28 + (i % 7) * 24, y = 28 + Math.floor(i / 7) * 24;
    if (d.mark === "empty") return `<circle cx="${x}" cy="${y}" r="1.5" fill="${grey}"/>`;
    if (d.mark === "saved") return `<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="${grey}" stroke-width="1.5"/>`;
    if (d.mark === "digest_unread") return `<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="${ink}" stroke-width="1.5"/>`;
    return `<circle cx="${x}" cy="${y}" r="6.75" fill="${d.mark === "note" ? "#C5A229" : ink}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 168" width="196" height="168">${bg}${dots}</svg>`;
}

// ---------------------------------------------------------------- what the core checks before a handler runs (web#613)
// The core holds every request against a table made from the contract, before the handler of its operation runs:
// who is calling first (401, 403), then the parameters, then the body (its src/app.ts: `run`, `readBody`, `checked`;
// the rules and their sentences are its src/validate.ts). The fake does the same with the same table
// (read below from the copy of the contract that is here), so a request the core refuses for a field is
// refused here, in the core's sentence, and never reaches a handler. `/v1/keys` keeps its own checks (web#608), which
// say the same. What a handler of the core refuses for what a value means (an unknown time zone, an empty question)
// is not in the table and is each handler's own here as there.
// The table is read from the copy of the contract that is here (contract/openapi.yaml, which `npm run sync:spec`
// brings), as the core makes its own from the same file (its scripts/contract-lib.mjs: `resolve`, `buildContract`):
// every `$ref` is followed, a `discriminator` becomes the index of the variant each value selects, a path's shared
// parameters come before the operation's own, and the body is the schema of the first content type.
const DOC = parseYaml(fs.readFileSync(new URL("../contract/openapi.yaml", import.meta.url), "utf8"));
function resolved(node, seen = []) {
  if (Array.isArray(node)) return node.map((n) => resolved(n, seen));
  if (node === null || typeof node !== "object") return node;
  if (typeof node.$ref === "string") {
    if (seen.includes(node.$ref)) throw new Error("circular $ref " + node.$ref);
    return resolved(node.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o[k], DOC), [...seen, node.$ref]);
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === "discriminator") {
      const refs = (node.oneOf ?? []).map((s) => s.$ref);
      out["x-discriminator"] = { property: v.propertyName, map: Object.fromEntries(Object.entries(v.mapping ?? {}).map(([value, ref]) => [value, refs.indexOf(ref)])) };
      continue;
    }
    out[k] = resolved(v, seen);
  }
  return out;
}
const CONTRACT = { asset_types: DOC.components.schemas.AssetType.enum, asset_max_bytes: DOC["x-limits"].asset_max_bytes, operations: [] };
for (const [route, item] of Object.entries(DOC.paths)) {
  const shared = resolved(item.parameters ?? []);
  for (const method of ["get", "put", "post", "patch", "delete"]) {
    const op = item[method];
    if (!op) continue;
    const content = op.requestBody?.content ?? {}, bodyType = Object.keys(content)[0] ?? null;
    CONTRACT.operations.push({
      operationId: op.operationId, method: method.toUpperCase(), path: route,
      params: [...shared, ...resolved(op.parameters ?? [])].map((p) => ({ name: p.name, in: p.in, required: p.required === true, schema: p.schema ?? { type: "string" } })),
      bodyType, bodyRequired: op.requestBody?.required === true, body: bodyType ? resolved(content[bodyType].schema) : null,
    });
  }
}
const shapeOf = (route) => route.replace(/\{[^}]+\}|:[a-z_]+/g, "{}");
const OPERATIONS = new Map(CONTRACT.operations.map((op) => [`${op.method} ${shapeOf(op.path)}`, op]));
const SAYS = {
  no_body: ["缺少请求内容。", "The request body is missing."],
  not_json: ["请求内容不是合法的 JSON。", "The request body is not valid JSON."],
  not_object: ["请求内容应为 JSON 对象。", "The request body must be a JSON object."],
  bad_percent: ["地址里有解不开的百分号编码。", "The address has percent-encoding that cannot be decoded."],
  bad_char: ["名字里有不能用的字，可能是看不见的。把名字重新打一遍再试。", "That name has a character that can’t be used. It may be invisible. Type the name again."],
};
// The core's `check` (src/validate.ts), rule for rule and in its order: the first thing that is wrong, or null.
const kindOfValue = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v);
const isOfType = (v, type) => { const t = kindOfValue(v); return t === type || (type === "number" && t === "integer"); };
function wrongWith(value, schema, at = "") {
  const name = at || "body";
  const wrong = (where, zh, en) => ({ where, zh, en });
  if (schema.oneOf) {
    const notNull = schema.oneOf.filter((v) => v.type !== "null");
    if (value === null && notNull.length < schema.oneOf.length) return null;
    const by = schema["x-discriminator"];
    if (by) {
      if (kindOfValue(value) !== "object") return wrong(name, "应为对象", "must be an object");
      const index = typeof value[by.property] === "string" ? by.map[value[by.property]] : undefined;
      if (index === undefined || index < 0) { const allowed = Object.keys(by.map).join(", "); return wrong(`${name}.${by.property}`, `只能是 ${allowed} 之一`, `must be one of ${allowed}`); }
      return wrongWith(value, schema.oneOf[index], at);
    }
    let first = null;
    for (const v of notNull) { const w = wrongWith(value, v, at); if (!w) return null; first ??= w; }
    return first;
  }
  if (schema.allOf) { for (const part of schema.allOf) { const w = wrongWith(value, part, at); if (w) return w; } return null; }
  if ("const" in schema && value !== schema.const) return wrong(name, `只能是 ${schema.const}`, `must be ${schema.const}`);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => isOfType(value, t))) return wrong(name, `类型应为 ${types.join(" | ")}`, `must be of type ${types.join(" | ")}`);
  }
  if (value === null) return null;
  if (schema.enum && !schema.enum.includes(value)) { const allowed = schema.enum.filter((v) => v !== null).join(", "); return wrong(name, `只能是 ${allowed} 之一`, `must be one of ${allowed}`); }
  if (typeof value === "string") {
    const n = [...value].length;
    if (schema.maxLength !== undefined && n > schema.maxLength) return wrong(name, `最多 ${schema.maxLength} 个字，现在是 ${n} 个`, `must be at most ${schema.maxLength} characters, got ${n}`);
    if (schema.minLength !== undefined && n < schema.minLength) return wrong(name, `至少 ${schema.minLength} 个字`, `must be at least ${schema.minLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) return wrong(name, "格式不对", "has the wrong format");
    if (schema.format === "uri" && !/^[a-z][a-z0-9+.-]*:\S+$/i.test(value)) return wrong(name, "应为网址", "must be a URI");
    if (schema.format === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return wrong(name, "应为邮箱地址", "must be an email address");
  }
  if (typeof value === "number") {
    if (schema.maximum !== undefined && value > schema.maximum) return wrong(name, `不能大于 ${schema.maximum}`, `must be at most ${schema.maximum}`);
    if (schema.minimum !== undefined && value < schema.minimum) return wrong(name, `不能小于 ${schema.minimum}`, `must be at least ${schema.minimum}`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return wrong(name, `最多 ${schema.maxItems} 条，现在是 ${value.length} 条`, `must have at most ${schema.maxItems} entries, got ${value.length}`);
    if (schema.minItems !== undefined && value.length < schema.minItems) return wrong(name, `至少 ${schema.minItems} 条`, `must have at least ${schema.minItems} entries`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) return wrong(name, "同一项写了两遍", "holds the same entry twice");
    if (schema.items) for (let i = 0; i < value.length; i++) { const w = wrongWith(value[i], schema.items, `${at}[${i}]`); if (w) return w; }
  }
  if (kindOfValue(value) === "object") {
    const held = Object.values(value).filter((v) => v !== undefined).length;
    if (schema.minProperties !== undefined && held < schema.minProperties) return wrong(name, `至少要有 ${schema.minProperties} 个字段`, `must have at least ${schema.minProperties} ${schema.minProperties === 1 ? "field" : "fields"}`);
    if (schema.maxProperties !== undefined && held > schema.maxProperties) return wrong(name, `最多只能有 ${schema.maxProperties} 个字段，现在是 ${held} 个`, `must have at most ${schema.maxProperties} ${schema.maxProperties === 1 ? "field" : "fields"}, got ${held}`);
    for (const key of schema.required ?? []) if (value[key] === undefined) return wrong(at ? `${at}.${key}` : key, "必填", "is required");
    for (const [key, v] of Object.entries(value)) {
      if (v === undefined) continue;
      const sub = (schema.properties ?? {})[key], where = at ? `${at}.${key}` : key;
      if (!sub) { if (schema.additionalProperties === false) return wrong(where, "不接受这个字段", "is not an accepted field"); continue; }
      const w = wrongWith(v, sub, where);
      if (w) return w;
    }
  }
  return null;
}
const refuseField = (c, w) => fail(400, "bad_request", c.lang === "zh" ? `字段 ${w.where}：${w.zh}。` : `Field ${w.where}: ${w.en}.`);
/** A value of the query string as the type its schema asks for (the core's `coerce`). */
function asAsked(raw, schema) {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.includes("integer") || types.includes("number")) { const n = Number(raw); return raw.trim() !== "" && Number.isFinite(n) ? n : raw; }
  if (types.includes("boolean")) return raw === "true" ? true : raw === "false" ? false : raw;
  return raw;
}
// The operations that give something a name, and the field that carries it (the core's `NAMED`; the keys' are theirs).
const NAMED = { updateDevice: "name", updateAssistant: "name", renameDeviceGroup: "name", signIn: "device_name", createDeviceCode: "device_name", approveDeviceCode: "device_name", decideAuthorizationRequest: "name" };
/**
 * The request held against the contract, as the core holds it once the caller is let in: `c.body` is then the body
 * the handler reads. `shape`: the route's pattern. A route that is no operation of the contract is left as it was.
 */
function heldAgainstContract(c, shape, malformed) {
  const op = OPERATIONS.get(`${c.req.method} ${shapeOf(shape)}`);
  const say = (words) => fail(400, "bad_request", words[c.lang === "zh" ? 0 : 1]);
  if (!op || KEY_PATH.test(c.path)) { if (malformed) fail(400, "bad_request"); return; }
  if (c.badPercent) say(SAYS.bad_percent);
  const names = Object.keys(c.p);
  op.params.filter((p) => p.in === "path").forEach((p, i) => { const w = wrongWith(c.p[names[i]] ?? "", p.schema, p.name); if (w) refuseField(c, w); });
  for (const p of op.params.filter((p) => p.in === "query")) {
    const raw = c.q.get(p.name);
    if (raw === null) { if (p.required) fail(400, "bad_request", c.lang === "zh" ? `缺少参数 ${p.name}。` : `The parameter ${p.name} is missing.`); continue; }
    const w = wrongWith(asAsked(raw, p.schema), p.schema, p.name);
    if (w) refuseField(c, w);
  }
  // An operation that takes an `Idempotency-Key` says that it is missing here, before the body is read: the core
  // goes through the parameters in the contract's order, this header among them, and reads the body after them
  // (its src/app.ts `run`; ticket 987). The key's length is the handler's to look at, there as here.
  if (op.params.some((p) => p.in === "header" && p.name === "Idempotency-Key") && !c.req.headers["idempotency-key"]) fail(400, "idempotency_key_required");
  if (op.bodyType !== "application/json") return;
  const text = c.raw.toString("utf8");
  let body = {};
  if (!text.trim()) { if (op.bodyRequired) say(SAYS.no_body); }
  else {
    try { body = JSON.parse(text); } catch { say(SAYS.not_json); }
    if (typeof body !== "object" || body === null || Array.isArray(body)) say(SAYS.not_object);
  }
  c.body = body;
  // An upload that is too large, or of a type that is not taken, is told so by its handler, in a status of its own.
  if (op.operationId === "requestUpload" && ((typeof body.bytes === "number" && body.bytes > CONTRACT.asset_max_bytes) || (typeof body.content_type === "string" && !CONTRACT.asset_types.includes(body.content_type)))) return;
  // A name: nothing to see in it is left to the handler, which has words for a missing name; the blanks at its ends
  // come off; a control character in it is refused here.
  const named = NAMED[op.operationId];
  if (named && typeof body[named] === "string") {
    if (/^[\s\p{Cf}]*$/u.test(body[named])) { if (body[named]) body[named] = " "; }
    else { body[named] = body[named].trim(); if (/[\p{Cc}\p{Cs}]/u.test(body[named])) say(SAYS.bad_char); }
  }
  const w = wrongWith(body, op.body);
  if (!w) return;
  // A save that is refused here, when its `kind` can be read, is kept by the device as the handler's own refusals are.
  if (op.operationId === "saveItem" && c.device && ["link", "text", "image", "file"].includes(body.kind)) wrote(c.device, "refused", body.kind, { reason: "invalid" });
  refuseField(c, w);
}

// ---------------------------------------------------------------- routes
const routes = [];
function on(method, pattern, tier, handler) {
  const keys = [];
  const re = new RegExp("^" + pattern.replace(/:[a-z_]+/g, (k) => { keys.push(k.slice(1)); return "([^/]+)"; }) + "$");
  routes.push({ method, re, keys, tier, handler, pattern });
}
const need = (cond, status = 400, code = "bad_request") => { if (!cond) fail(status, code); };
const getItem = (id) => S.items.get(id) ?? fail(404, "not_found");
function onlyKeys(body, keys) { need(body && typeof body === "object" && Object.keys(body).every((k) => keys.includes(k))); }
// ---- one save carries a page and a copied text; a second press adds a picture (spec#44, contract/save-several.md)
// The fake's clock for the ten minutes: the real one, moved by `/__test/clock`.
const now = () => Date.now() + (S.skew ?? 0);
const fingerprint = (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex");
// As the core compares two texts: blanks at both ends do not count, a run of blanks counts as one.
const words = (text) => text.trim().replace(/\s+/g, " ");
// The living item that holds these words, as its own text or as the text copied with it.
const holderOf = (text) => [...S.items.values()].find((i) => (i.kind === "text" && typeof i.body === "string" && words(i.body) === words(text)) || (typeof i.clip_text === "string" && words(i.clip_text) === words(text)));
// A fingerprint is "seen" while the item it was remembered with is living.
const seen = (key) => S.items.has(S.clipSeen.get(key));
// What became of the save a device sent (`Device.last_save`); a refusal is kept in `last_failed` too, and stays there.
function wrote(d, result, kind, more = {}) {
  d.last_save = { at: iso(now()), result, kind, ...more };
  if (result === "refused") d.last_failed = { at: d.last_save.at, kind, reason: more.reason };
}
// The item a device may add to: the one its last final answer named (`last_save.item_id`), when that answer is not older
// than `attach_window_minutes`. Null for anything else. Which `result` it was is not asked: a picture refused by the
// add-a-picture operation leaves `refused` with the `item_id`, and that item can be added to again.
function lastItemOf(d) {
  const l = d.last_save;
  if (!l?.item_id || now() - Date.parse(l.at) > LIMITS.attach_window_minutes * 60e3) return null;
  return S.items.get(l.item_id) ?? null;
}
// A second account (web#604), made up: who signs in with this address is someone else. It is there for one thing,
// that a page can learn its browser now belongs to another account: a device signed in with it is told this user by
// the sign-in and by `GET /v1/devices/me`. Nothing else is kept apart for it: its devices stand among the first
// account's and read the same items, keys and settings. Its language and timezone are the first account's.
const SECOND_EMAIL = "second-reader@example.com";
const userOf = (d) => (d?.second ? { ...S.user, id: "u_second" } : S.user);
function createDevice(name, client, tier) {
  const d = { id: rid("dev"), name, category: "client", client, tier, created_at: ago(0), last_used_at: null, notifications: false };
  const credential = "kd_" + crypto.randomBytes(20).toString("hex");
  S.devices.set(d.id, d); S.creds.set(credential, d.id);
  return { d, credential };
}
function guardLastManager(d, lowering) {
  const managers = [...S.devices.values()].filter((x) => x.tier === "manage");
  if (d.tier === "manage" && lowering && managers.length === 1) fail(409, "last_manager");
}
function idempotent(c, make) {
  const key = c.req.headers["idempotency-key"];
  if (!key || key.length < 8) fail(400, "idempotency_key_required");
  const k = `${c.req.method} ${c.path} ${key}`;
  if (!S.idem.has(k)) S.idem.set(k, make());
  return S.idem.get(k);
}
function newDeviceCode(body, origin) {
  need(body.device_name && CLIENTS.includes(body.client) && TIERS.includes(body.requested_tier));
  const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", pick = () => Array.from(crypto.randomBytes(3), (b) => A[b % A.length]).join("");
  const code = `${pick()}-${pick()}`;
  const rec = { code, device_name: body.device_name, client: body.client, requested_tier: body.requested_tier, poll_secret: "ps_" + crypto.randomBytes(16).toString("hex"), expires: Date.now() + 10 * 60e3, status: "pending", grant: null };
  S.codes.set(normCode(code), rec);
  return [201, { code, poll_secret: rec.poll_secret, expires_at: iso(rec.expires), approve_url: `${origin}/approve?code=${code}` }];
}
function pendingCode(code) {
  const rec = S.codes.get(normCode(code)) ?? fail(404, "not_found");
  if (rec.status !== "pending" || Date.now() > rec.expires) fail(410, "gone");
  return rec;
}

// An older core has no `auto_lookup` in its shared rules (`/__test/auto-lookup` with `rules: false`).
on("GET", "/v1/meta", null, () => {
  const { auto_lookup, ...older } = SHARED_RULES;
  return [200, { contract_version: "1.0.0", limits: { ...LIMITS, ...S.limits }, shared_rules: S.noLookupRules ? older : SHARED_RULES }];
});

on("POST", "/v1/auth/email-codes", null, (c) => {
  need(typeof c.body.email === "string" && /^\S+@\S+\.\S+$/.test(c.body.email));
  if (c.body.lang !== undefined) { need(["zh", "en"].includes(c.body.lang)); S.codeLang = c.body.lang; }
  return [202];
});
on("POST", "/v1/auth/sessions", null, (c) => {
  const b = c.body;
  need(b.email && b.code && b.device_name && CLIENTS.includes(b.client));
  if (!/@example\.com$/i.test(b.email) || b.code !== LOGIN_CODE) fail(401, "unauthorized", c.lang === "zh" ? "验证码不对，或已经失效。" : "The code is wrong or has expired.");
  // As in the core: the first sign-in makes the account, in the language of the sign-in page
  // that asked for the code. Later sign-ins leave the account's language alone.
  const second = b.email.trim().toLowerCase() === SECOND_EMAIL;
  if (!S.signedInOnce && !second) { S.user.lang = S.codeLang ?? c.lang; S.email = b.email.trim().toLowerCase(); }
  if (!second) S.signedInOnce = true;
  const { d, credential } = createDevice(b.device_name, b.client, "manage");
  if (second) d.second = true;
  return [201, { credential, device: deviceOut(d, d), user: userOf(d) }];
});

on("POST", "/v1/device-codes", null, (c) => newDeviceCode(c.body, c.origin));
on("GET", "/v1/device-codes/:code", "poll", (c) => {
  const rec = S.codes.get(normCode(c.p.code));
  if (!rec || c.bearer !== rec.poll_secret) fail(401, "unauthorized");
  if (rec.status === "pending") { if (Date.now() > rec.expires) fail(410, "gone"); return [200, { status: "pending" }]; }
  if (rec.status === "denied") return [200, { status: "denied" }];
  if (!rec.grant) fail(410, "gone");
  const grant = rec.grant; rec.grant = null;
  return [200, { status: "approved", grant }];
});
on("GET", "/v1/device-codes/:code/request", "manage", (c) => {
  const r = pendingCode(c.p.code);
  return [200, { device_name: r.device_name, client: r.client, requested_tier: r.requested_tier, expires_at: iso(r.expires) }];
});
on("POST", "/v1/device-codes/:code/approve", "manage", (c) => {
  const r = pendingCode(c.p.code), tier = c.body.tier ?? r.requested_tier;
  need(TIERS.includes(tier) && rank(tier) <= rank(r.requested_tier));
  const { d, credential } = createDevice(c.body.device_name || r.device_name, r.client, tier);
  r.status = "approved"; r.grant = { credential, device: deviceOut(d, d), user: S.user };
  S.decisions.push({ kind: "device_code", code: r.code, allowed: true, tier });
  return [200, deviceOut(d, c.device)];
});
on("POST", "/v1/device-codes/:code/deny", "manage", (c) => {
  const r = pendingCode(c.p.code); r.status = "denied";
  S.decisions.push({ kind: "device_code", code: r.code, allowed: false });
  return [204];
});

// One entry for each device and each assistant, as before keys existed, and one for every key that works (techspec
// §12.1): a `writer` key made with `createKey` is a client with the save tier and no `client`; an `analyzer` key is its
// assistant. Each carries `key_id`.
on("GET", "/v1/devices", "manage", (c) => [200, { devices: [...[...S.devices.values()].map((d) => deviceEntry(d, c.device)), ...S.keys.filter((k) => k.kind === "writer" && !k.revoked_at).map(keyDevice), ...S.assistants.filter((a) => !a.built_in).map(assistantDevice)] }]);
// ---- fixed keys (spec#66). A device with the save tier is a `writer` key too, with where it comes from (`source`); the
// core holds no character of its credential, so `masked` is the prefix and `…` alone.
const KEY_PREFIX = { writer: "kw_", analyzer: "ka_" };
const KEY_ACTIONS = ["read", "analyze", "save", "mark", "edit", "clear_thread", "attach", "delete", "copy"];
// Two more kinds of line (spec#119, #121, #123; the core's pull request 263): a call a working key was refused with
// 403 (`blocked`), and a request that came with a key after it was revoked (`tried_after_revoke`). Each is a `daily`
// line with the fields of a line of reading, and neither is a use: never a key's `last_action`.
const KEY_REFUSALS = ["blocked", "tried_after_revoke"];
const KEY_STEPS = ["analysis", "digest", "deep_read", "deep_dive"];
/** A text no one could take for a real key: it says what it is. */
const madeUpKey = (kind) => `${KEY_PREFIX[kind]}FAKE-not-a-key-made-up-by-the-fake-core-${String(++S.keysMade).padStart(4, "0")}-EXAMPLE`;
const maskOf = (text) => `${text.slice(0, 7)}…${text.slice(-4)}`;
function keyOut(k) {
  return { id: k.id, name: k.name, kind: k.kind, masked: k.masked, source: "key", created_at: k.created_at, last_used_at: k.last_used_at ?? null, last_used_by: k.last_used_by ?? null, last_action: k.last_action ?? null,
    can_copy: S.switches.key_copy && !!k.text && !k.revoked_at, assistant_id: k.assistant_id ?? null, expired: false, revoked_at: k.revoked_at ?? null };
}
const deviceKeyOut = (d) => ({ id: d.id, name: d.name, kind: "writer", masked: "kd_…", source: d.client ?? "other", created_at: d.created_at, last_used_at: d.key_used_at ?? null, last_used_by: d.key_used_by ?? null, last_action: d.key_action ?? null,
  can_copy: false, assistant_id: null, expired: !!d.expired, revoked_at: null });
const deviceKeys = () => [...S.devices.values()].filter((d) => d.tier === "save");
const byNewest = (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at);
const linesOf = (id) => S.keyActivity.get(id) ?? [];
// A revoked key is listed, after those that work, for as long as a line of its record is left: a key that was made, and
// a device connected earlier that was a key when it was revoked. Those that work, the newest first; the revoked ones,
// the one revoked last first (core `listKeys`).
const byRevokedLast = (a, b) => Date.parse(b.revoked_at) - Date.parse(a.revoked_at);
function keysOut() {
  const made = S.keys.map(keyOut), old = deviceKeys().map(deviceKeyOut);
  const revoked = [...made.filter((k) => k.revoked_at), ...S.revokedDevices.values()].filter((k) => linesOf(k.id).length);
  return [...[...made.filter((k) => !k.revoked_at), ...old].sort(byNewest), ...revoked.sort(byRevokedLast)];
}
/** A device connected earlier is revoked while it is listed as a key: it is gone as a device, and its row stays in the list of keys while its record has a line. */
function revokeDeviceKey(d, at = ago(0)) {
  S.devices.delete(d.id); S.keysGone.add(d.id);
  S.revokedDevices.set(d.id, { ...deviceKeyOut(d), expired: false, revoked_at: at });
}
// ---- what the core says when it refuses something about a key (web#576). The statuses, the codes and the sentences
// of `/v1/keys` and what is under it are the core's own, word for word: core `src/handlers/keys.ts`, `src/validate.ts`,
// `src/app.ts`, `src/errors.ts`, `src/services/guard.ts`. They are not kept right by reading: the cases at the end of
// e2e/real-core.spec.ts ask this fake and a real core the same things and are red when the two say different things.
// When they are red, it is this fake that changes.
const KEY_PATH = /^\/v1\/keys(\/|$)/;
// The sentence of a code that the handler gave no sentence of its own (core `DEFAULT_TEXTS`), under `/v1/keys`.
// `ERRORS` says the same sentences for every path since web#608; this table is the older one and stays as it was.
const KEY_ERRORS = {
  bad_request: ["请求格式不对，或有字段超出范围。", "The request is malformed or a field is out of range."],
  unauthorized: ["没有凭据，或凭据无效、已撤销、已过期。", "No credential, or it is unknown, revoked or expired."],
  forbidden: ["这个凭据的权限不允许这样做。", "This credential's permission does not allow this."],
  not_found: ["没有这个东西。", "There is no such thing."],
  conflict: ["这个请求和当前状态冲突。", "The request conflicts with the current state."],
  rate_limited: ["请求太多，请稍后再试。", "Too many requests. Try again later."],
};
const KEY_SAYS = {
  no_body: ["缺少请求内容。", "The request body is missing."],
  not_json: ["请求内容不是合法的 JSON。", "The request body is not valid JSON."],
  not_object: ["请求内容应为 JSON 对象。", "The request body must be a JSON object."],
  bad_char: ["名字里有不能用的字，可能是看不见的。把名字重新打一遍再试。", "That name has a character that can’t be used. It may be invisible. Type the name again."],
  no_name: ["要给钥匙起个名字。", "A name for the key is required."],
  long_name: [`钥匙的名字最多 ${LIMITS.key_name_max_chars} 个字。`, `The name of a key has at most ${LIMITS.key_name_max_chars} characters.`],
  full: ["钥匙已经到上限了，先撤掉不用的。", "You’ve reached the limit for keys. Revoke one you don’t use first."],
  // The twenty-first key of a day (core `TOO_MANY_TODAY`, core#220). Only making a key says it: every other 429
  // under `/v1/keys`, the thirty-first copy of an hour among them, has the one of the code (`KEY_ERRORS.rate_limited`).
  today: ["今天建的钥匙太多了，过一天再建。", "You’ve made too many keys today. Try again in a day."],
  revoked: ["这把钥匙已经撤掉了。", "This key was revoked."],
  copy_off: ["这个核心没有开「复制钥匙」。", "Copying a key is switched off on this core."],
  no_copy: ["这把钥匙复制不了，只能换一把。", "This key cannot be copied. It can only be replaced by a new one."],
};
const keyFail = (c, status, code, says) => fail(status, code, says[c.lang === "zh" ? 0 : 1]);
const chars = (text) => [...text].length;
/**
 * A key's name as the core takes it before it holds the body to its schema (core `givenNameHeld`): one with nothing
 * to see in it (blanks and format characters, however many) becomes one blank, which the handler then refuses as no
 * name; an empty one stays empty; the blanks at the two ends come off, so the length that is held is the name's own;
 * a control character (a tab, a newline) or half a surrogate pair inside it is refused.
 */
function givenName(c, given) {
  if (/^[\s\p{Cf}]*$/u.test(given)) return given ? " " : given;
  const name = given.trim();
  if (/[\p{Cc}\p{Cs}]/u.test(name)) keyFail(c, 400, "bad_request", KEY_SAYS.bad_char);
  return name;
}
/**
 * The body of a request about a key, held to its schema as the core holds it (core `readBody`, `assertValid`): the
 * first thing at fault is said, the fields that must be there first, then each field in the order it was sent. Every
 * field of these bodies is a text; `fields` says which there may be: `{ required, one_of, min, max }`.
 */
function keyBody(c, fields) {
  const text = c.raw.toString("utf8");
  if (!text.trim()) keyFail(c, 400, "bad_request", KEY_SAYS.no_body);
  let b;
  try { b = JSON.parse(text); } catch { keyFail(c, 400, "bad_request", KEY_SAYS.not_json); }
  if (typeof b !== "object" || b === null || Array.isArray(b)) keyFail(c, 400, "bad_request", KEY_SAYS.not_object);
  if (typeof b.name === "string") b.name = givenName(c, b.name);
  const field = (name, zh, en) => keyFail(c, 400, "bad_request", [`字段 ${name}：${zh}。`, `Field ${name}: ${en}.`]);
  for (const [name, f] of Object.entries(fields)) if (f.required && b[name] === undefined) field(name, "必填", "is required");
  for (const [name, v] of Object.entries(b)) {
    const f = fields[name];
    if (!f) field(name, "不接受这个字段", "is not an accepted field");
    if (typeof v !== "string") field(name, "类型应为 string", "must be of type string");
    if (f.one_of && !f.one_of.includes(v)) field(name, `只能是 ${f.one_of.join(", ")} 之一`, `must be one of ${f.one_of.join(", ")}`);
    const n = chars(v);
    if (f.max !== undefined && n > f.max) field(name, `最多 ${f.max} 个字，现在是 ${n} 个`, `must be at most ${f.max} characters, got ${n}`);
    if (f.min !== undefined && n < f.min) field(name, `至少 ${f.min} 个字`, `must be at least ${f.min} characters`);
  }
  return b;
}
/**
 * One more call against a limit, as the core counts (core `rateLimit`): every call that gets this far counts, also
 * one that is refused afterwards; the windows are cut from the epoch (a day's is the day in UTC), by the fake's
 * clock; past the limit the answer is 429 with `Retry-After`, the seconds to the end of the window. `/__test/reset`
 * forgets every count, and keys put there by `/__test/keys` were not made by a call: they count for nothing.
 * `says`: the sentence of that 429, where the core gives the limit one of its own; without it, the one of the code.
 */
function countHit(name, limit, windowMs, says) {
  const t = clock(), win = Math.floor(t / windowMs), k = `${name}:${win}`, n = (S.hits.get(k) ?? 0) + 1;
  S.hits.set(k, n);
  if (n > limit) throw tooMany(t, win, windowMs, says);
}
/**
 * Whether the window of a limit is used up, counting nothing (core `rateLimitSpent`, core#200): the same 429 as
 * `countHit` gives when it is. For a limit that counts what was done, not what was asked.
 */
function hitsSpent(name, limit, windowMs, says) {
  const t = clock(), win = Math.floor(t / windowMs);
  if ((S.hits.get(`${name}:${win}`) ?? 0) >= limit) throw tooMany(t, win, windowMs, says);
}
function tooMany(t, win, windowMs, says) {
  const e = new HttpError(429, "rate_limited", says);
  e.headers = { "Retry-After": String(Math.max(1, Math.ceil(((win + 1) * windowMs - t) / 1000))) };
  return e;
}
/**
 * The key or the device connected earlier that a record is kept for: 404 for anything else. `gone`: a device that
 * was revoked while it was listed as a key. The core still finds it under its id (core `findKey`).
 */
function keyOrDevice(id) {
  const k = S.keys.find((x) => x.id === id);
  if (k) return { k };
  const d = deviceKeys().find((x) => x.id === id);
  if (d) return { d };
  if (S.keysGone.has(id)) return { gone: true };
  fail(404, "not_found");
}
function writeLine(id, line) {
  const lines = linesOf(id);
  lines.unshift({ id: `ka_line_${++S.keyLines}`, ...line });
  S.keyActivity.set(id, lines);
}
// A line that says an item was deleted keeps what the record kept of it; any other line reads the item as it is now,
// and has no title once the item is gone (core `listKeyRecord`).
const lineOut = (l) => {
  const item = l.item_id ? S.items.get(l.item_id) : null, live = item && !item.archived_at ? item : null;
  return l.type === "daily" ? { id: l.id, type: "daily", action: l.action, client: l.client ?? null, day: l.day, count: l.count, last_at: l.last_at }
    : { id: l.id, type: "single", action: l.action, client: l.client ?? null, at: l.at, item_id: l.item_id ?? null, title: l.action === "delete" ? l.title ?? null : live ? live.title ?? null : null };
};
/** A key is made: an `analyzer` key is also one of the user's assistants, under the key's name. */
function makeKey(kind, name, more = {}) {
  const text = madeUpKey(kind);
  const k = { id: rid("key", 6), name, kind, masked: maskOf(text), text: S.switches.key_copy ? text : null, created_at: ago(0), last_used_at: null, last_used_by: null, last_action: null, revoked_at: null, assistant_id: null, ...more };
  if (kind === "analyzer" && !k.revoked_at) {
    k.assistant_id = rid("as", 6);
    S.assistants.push({ id: k.assistant_id, name, kind: "scheduled", steps: [...KEY_STEPS], built_in: false, connected_at: k.created_at, last_seen_at: k.last_used_at, runs_at: null, key_id: k.id });
  }
  S.keys.unshift(k);
  return { k, text };
}
// As the core lists it: under the id of the key itself (core `keyEntry`), so that a client that knows nothing of keys
// can rename and revoke it as a device.
const keyDevice = (k) => ({ id: k.id, name: k.name, category: "client", tier: "save", created_at: k.created_at, last_used_at: k.last_used_at, notifications: false, this_device: false, key_id: k.id, name_max: LIMITS.key_name_max_chars });
on("GET", "/v1/keys", "manage", () => [200, { keys: keysOut(), switches: { ...S.switches } }]);
on("POST", "/v1/keys", "manage", (c) => {
  // In the core's order (core `createKey`, core#200): the body, a name of nothing but blanks, whether today's keys
  // are all made (looked at, not counted: 429), how many work now (409, which is not counted against the day), and
  // only a call that got past both is counted, as it goes on to make the key. So the count of a day is of keys made.
  const b = keyBody(c, { kind: { required: true, one_of: Object.keys(KEY_PREFIX) }, name: { required: true, min: 1, max: LIMITS.key_name_max_chars } });
  const name = b.name.trim();
  if (!name) keyFail(c, 400, "bad_request", KEY_SAYS.no_name);
  const said = KEY_SAYS.today[c.lang === "zh" ? 0 : 1];
  hitsSpent("key-create", LIMITS.keys_created_per_user_per_day, DAY, said);
  if (S.keys.filter((k) => !k.revoked_at).length + deviceKeys().filter((d) => !d.expired).length >= LIMITS.keys_per_user_max) keyFail(c, 409, "conflict", KEY_SAYS.full);
  countHit("key-create", LIMITS.keys_created_per_user_per_day, DAY, said);
  const { k, text } = makeKey(b.kind, name);
  // The text of the key is in the answer only when the core keeps no copy of it: this once.
  return [201, { ...keyOut(k), ...(S.switches.key_copy ? {} : { key: text }) }, undefined, { "Cache-Control": "no-store" }];
});
/** The name a key that was made may get, whichever operation it came through (core `renameMadeKey`). */
function renameMadeKey(c, k, name) {
  if (!name) keyFail(c, 400, "bad_request", KEY_SAYS.no_name);
  if (chars(name) > LIMITS.key_name_max_chars) keyFail(c, 400, "bad_request", KEY_SAYS.long_name);
}
function revokeMadeKey(k) {
  if (k.revoked_at) return;
  k.revoked_at = ago(0); k.text = null; S.keysRevoked = (S.keysRevoked ?? 0) + 1;
}
/** An assistant that stands for an `analyzer` key is revoked: the key is revoked with it, from whichever side it is asked. */
function revokeKeyOf(a) {
  const k = a.key_id ? S.keys.find((x) => x.id === a.key_id) : null;
  if (k) revokeMadeKey(k);
}
// Revoked: nothing that opens anything stays; an analyzer key's assistant goes with it, and a device connected
// earlier is revoked as a device is. Revoking a revoked key changes nothing.
on("PATCH", "/v1/keys/:id", "manage", (c) => {
  // In the core's order (core `renameKey`, `renameMadeKey`): the body, which lets a name be as long as a device's;
  // whether there is such a key; then for a key that was made the name (none, longer than a key's) before whether it
  // was revoked, and for a device whether it was revoked before the name.
  const b = keyBody(c, { name: { required: true, min: 1, max: 60 } });
  const { k, d } = keyOrDevice(c.p.id);
  const name = b.name.trim();
  if (!k) {
    if (!d) keyFail(c, 409, "conflict", KEY_SAYS.revoked);
    if (!name) keyFail(c, 400, "bad_request", KEY_SAYS.no_name);
    d.name = name;
    return [200, deviceKeyOut(d)];
  }
  renameMadeKey(c, k, name);
  if (k.revoked_at) keyFail(c, 409, "conflict", KEY_SAYS.revoked);
  k.name = name;
  const a = S.assistants.find((x) => x.key_id === k.id);
  if (a) a.name = name;
  return [200, keyOut(k)];
});
on("GET", "/v1/keys/:id/activity", "manage", (c) => {
  // `limit` is held as the contract has it (`Limit`: an integer from 1 to 100, 20 when it is not given), before the
  // key is looked for, in the core's words (core `assertValid`).
  const raw = c.q.get("limit");
  if (raw !== null) {
    const n = raw.trim() !== "" && Number.isFinite(Number(raw)) ? Number(raw) : raw;
    if (!Number.isInteger(n)) keyFail(c, 400, "bad_request", ["字段 limit：类型应为 integer。", "Field limit: must be of type integer."]);
    if (n > 100) keyFail(c, 400, "bad_request", ["字段 limit：不能大于 100。", "Field limit: must be at most 100."]);
    if (n < 1) keyFail(c, 400, "bad_request", ["字段 limit：不能小于 1。", "Field limit: must be at least 1."]);
  }
  keyOrDevice(c.p.id);
  const { slice, next_cursor } = page(linesOf(c.p.id), c.q);
  return [200, { entries: slice.map(lineOut), next_cursor }];
});
// Every line goes; who came last and what they did go with them, when stays.
on("DELETE", "/v1/keys/:id/activity", "manage", (c) => {
  const { k, d } = keyOrDevice(c.p.id);
  S.keyActivity.delete(c.p.id);
  if (k) { k.last_used_by = null; k.last_action = null; } else if (d) { d.key_used_by = null; d.key_action = null; }
  return [204];
});
on("DELETE", "/v1/keys/:id/activity/:entry_id", "manage", (c) => {
  keyOrDevice(c.p.id);
  const lines = linesOf(c.p.id), i = lines.findIndex((l) => l.id === c.p.entry_id);
  if (i < 0) fail(404, "not_found");
  lines.splice(i, 1);
  return [204];
});
on("DELETE", "/v1/keys/:id", "manage", (c) => {
  // Revoking what is revoked already changes nothing and is answered as the first time, for a key that was made
  // and for a device connected earlier (core `revokeKey`): 404 is only for an id that never was a key of this user.
  const { k, d } = keyOrDevice(c.p.id);
  if (!k) { if (d) revokeDeviceKey(d); return [204]; }
  revokeMadeKey(k);
  for (const a of S.assistants.filter((x) => x.key_id === k.id)) removeAssistant(a);
  return [204];
});
on("POST", "/v1/keys/:id/copy", "manage", (c) => {
  // In the core's order (core `copyKey`): the switch, before anything is looked up or counted; whether there is such
  // a key; the thirty-first call of an hour; then what cannot be copied: a device, a revoked key, a key no copy is kept of.
  if (!S.switches.key_copy) keyFail(c, 409, "conflict", KEY_SAYS.copy_off);
  const { k } = keyOrDevice(c.p.id);
  countHit("key-copy", LIMITS.key_copies_per_user_per_hour, HOUR);
  if (!k || !keyOut(k).can_copy) keyFail(c, 409, "conflict", KEY_SAYS.no_copy);
  S.keyCopies = (S.keyCopies ?? 0) + 1;
  // A copy is a line of the record, under the name of the device that asked; it is not a use of the key.
  writeLine(k.id, { type: "single", action: "copy", client: c.device.name, at: ago(0), item_id: null });
  return [200, { key: k.text }, undefined, { "Cache-Control": "no-store" }];
});
on("GET", "/v1/devices/me", "save", (c) => [200, { device: deviceOut(c.device, c.device), user: userOf(c.device) }]);
on("DELETE", "/v1/devices/me", "save", (c) => { S.devices.delete(c.device.id); return [204]; });
on("PUT", "/v1/devices/me/push", "read", (c) => {
  const b = c.body; need(b.kind === "webpush" && typeof b.endpoint === "string" && b.keys?.p256dh && b.keys?.auth);
  // One row for a device, as in the core (`INSERT OR REPLACE`): the endpoint handed in last is the one it holds.
  c.device.notifications = true; S.pushes = [...S.pushes.filter((p) => p.device_id !== c.device.id), { device_id: c.device.id, endpoint: b.endpoint }];
  return [204];
});
on("DELETE", "/v1/devices/me/push", "read", (c) => { c.device.notifications = false; S.pushes = S.pushes.filter((p) => p.device_id !== c.device.id); return [204]; });
on("PATCH", "/v1/devices/:id", "manage", (c) => {
  onlyKeys(c.body, ["name", "tier"]);
  const a = assistantById(c.p.id);
  if (a && !a.built_in) {
    if (c.body.tier !== undefined) fail(400, "bad_request");
    // The assistant of an `analyzer` key: its name is the key's name.
    const k = a.key_id ? S.keys.find((x) => x.id === a.key_id) : null;
    // Held to the limit of a key's name, as the core holds it (core `renameMadeKey`): no name and one too long are 400.
    if (k && c.body.name !== undefined) {
      const name = givenName(c, String(c.body.name)).trim();
      if (name !== k.name) { renameMadeKey(c, k, name); k.name = name; a.name = name; }
    } else if (c.body.name) a.name = c.body.name.trim();
    return [200, assistantDevice(a)];
  }
  const d = S.devices.get(c.p.id);
  if (!d) {
    // A `writer` key the user made: a new name is the key's, held to a key's limit; its kind cannot be changed.
    const k = S.keys.find((x) => x.id === c.p.id && x.kind === "writer" && !x.revoked_at) ?? fail(404, "not_found");
    if (c.body.tier !== undefined && c.body.tier !== "save") fail(400, "bad_request");
    if (c.body.name !== undefined) { const name = givenName(c, String(c.body.name)).trim(); renameMadeKey(c, k, name); k.name = name; }
    return [200, keyDevice(k)];
  }
  if (c.body.tier !== undefined) { need(TIERS.includes(c.body.tier)); guardLastManager(d, rank(c.body.tier) < rank("manage")); d.tier = c.body.tier; }
  if (c.body.name !== undefined) { need(c.body.name.length >= 1 && c.body.name.length <= 60); d.name = c.body.name; }
  return [200, deviceEntry(d, c.device)];
});
on("DELETE", "/v1/devices/:id", "manage", (c) => {
  const a = assistantById(c.p.id);
  // The assistant of an `analyzer` key takes the key with it.
  if (a && !a.built_in) { revokeKeyOf(a); removeAssistant(a); return [204]; }
  const d = S.devices.get(c.p.id);
  if (d) { guardLastManager(d, true); if (d.tier === "save") revokeDeviceKey(d); else S.devices.delete(d.id); return [204]; }
  // A `writer` key the user made: its entry among the devices has the id of the key, and revoking it revokes the key.
  const k = S.keys.find((x) => x.id === c.p.id && x.kind === "writer" && !x.revoked_at) ?? fail(404, "not_found");
  revokeMadeKey(k);
  return [204];
});
// ---- the rows of signed-in devices (contract §12, `listDeviceGroups`): every client device with the read or the manage
// tier, those of one kind and one name (trimmed) together. As the core does it: the id of a row stands for the kind and
// the name, the row of the calling device is first and never stale, a rename may put a row into another, and revoking
// leaves the calling device.
const groupId = (type, name) => "dg_" + crypto.createHash("sha256").update(`device-group|${type}|${name}`, "utf8").digest("hex").slice(0, 32);
function deviceGroups() {
  const groups = new Map();
  for (const d of [...S.devices.values()].filter((x) => x.tier === "read" || x.tier === "manage").sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const name = d.name.trim(), key = `${d.client}\n${name}`;
    if (!groups.has(key)) groups.set(key, { id: groupId(d.client, name), name, type: d.client, devices: [] });
    groups.get(key).devices.push(d);
  }
  return [...groups.values()];
}
const usedAt = (d) => Date.parse(d.last_used_at ?? d.created_at);
const isStale = (g, me) => !g.devices.includes(me) && g.devices.every((d) => usedAt(d) <= clock() - LIMITS.device_stale_days * DAY);
function groupOut(g, me) {
  const used = g.devices.map((d) => d.last_used_at).filter(Boolean).map((at) => Date.parse(at));
  return { id: g.id, name: g.name, type: g.type, created_at: iso(Math.min(...g.devices.map((d) => Date.parse(d.created_at)))), last_used_at: used.length ? iso(Math.max(...used)) : null,
    this_device: g.devices.includes(me), group_count: g.devices.length, stale: isStale(g, me), expired: g.devices.every((d) => !!d.expired) };
}
const ownGroup = (id) => deviceGroups().find((g) => g.id === id) ?? fail(404, "not_found");
function revokeGroups(groups, me) {
  const gone = groups.flatMap((g) => g.devices).filter((d) => d !== me);
  for (const d of gone) { S.devices.delete(d.id); for (const [cred, id] of S.creds) if (id === d.id) S.creds.delete(cred); }
  return gone.length;
}
on("GET", "/v1/device-groups", "manage", (c) => {
  const lastUse = (g) => Math.max(...g.devices.map(usedAt));
  const groups = deviceGroups().sort((a, b) => Number(b.devices.includes(c.device)) - Number(a.devices.includes(c.device)) || lastUse(b) - lastUse(a));
  return [200, { groups: groups.map((g) => groupOut(g, c.device)) }];
});
on("PATCH", "/v1/device-groups/:id", "manage", (c) => {
  onlyKeys(c.body, ["name"]);
  const g = ownGroup(c.p.id);
  need(typeof c.body.name === "string" && c.body.name.length >= 1 && c.body.name.length <= 60);
  const name = c.body.name.trim();
  if (!name) fail(400, "bad_request", c.lang === "zh" ? "要有一个名字。" : "A name is required.");
  for (const d of g.devices) d.name = name;
  return [200, groupOut(ownGroup(groupId(g.type, name)), c.device)];
});
on("DELETE", "/v1/device-groups/:id", "manage", (c) => [200, { revoked: revokeGroups([ownGroup(c.p.id)], c.device) }]);
on("POST", "/v1/device-groups/stale/revoke", "manage", (c) => {
  onlyKeys(c.body, ["ids"]);
  need(Array.isArray(c.body.ids) && c.body.ids.length >= 1 && c.body.ids.length <= 100 && c.body.ids.every((x) => typeof x === "string"));
  // Only the rows that were named, and of those only the ones that are still stale now.
  const groups = deviceGroups().filter((g) => c.body.ids.includes(g.id) && isStale(g, c.device));
  S.staleRevokes = [...(S.staleRevokes ?? []), [...c.body.ids]];
  return [200, { revoked: revokeGroups(groups, c.device), groups: groups.length }];
});
on("GET", "/v1/push/key", "read", () => [200, { public_key: S.pushKey }]);

on("POST", "/v1/items", "save", (c) => {
  const [status, body] = idempotent(c, () => {
    const b = c.body;
    // A 400 of a request whose `kind` can be read is kept by the device: `refused`, the `kind` of the request, no `item_id`.
    const refuse = (reason) => { if (["link", "text", "image", "file"].includes(b?.kind)) wrote(c.device, "refused", b.kind, { reason }); fail(400, "bad_request"); };
    const must = (cond, reason = "invalid") => { if (!cond) refuse(reason); };
    must(b && typeof b === "object" && Object.keys(b).every((k) => ["kind", "url", "title", "text", "asset_id", "entry", "clip_key", "attachment_ids"].includes(k)));
    need(["link", "text", "image", "file"].includes(b.kind));
    if (b.kind === "link") must(typeof b.url === "string" && hostOf(b.url), "bad_address");
    if (b.kind === "text") must(typeof b.text === "string" && b.text.length > 0 && b.text.length <= 200000);
    let asset = null;
    if (b.kind === "image" || b.kind === "file") { asset = S.assets.get(b.asset_id); must(asset, "file_gone"); must(asset.stored || asset.over_quota, "file_pending"); }
    // spec#44. The fingerprint of a copied text goes with a link and nothing else; the text itself is not in this request.
    if (b.clip_key !== undefined) must(b.kind === "link" && typeof b.clip_key === "string" && /^[0-9a-f]{64}$/.test(b.clip_key));
    // Pictures saved with a link or a text, step 1 of 3: what is wrong with the request itself, whether or not the link
    // or the text is a duplicate.
    if (b.attachment_ids !== undefined) must(["link", "text"].includes(b.kind) && Array.isArray(b.attachment_ids) && b.attachment_ids.every((id) => typeof id === "string") && b.attachment_ids.length <= LIMITS.item_attachments_max && new Set(b.attachment_ids).size === b.attachment_ids.length);
    const clip = b.clip_key === undefined ? {} : { clip: seen(b.clip_key) ? "already" : "wanted" };
    // The item the last final answer to this device named: read before this answer takes its place.
    const last = lastItemOf(c.device);
    const msg = (key) => SHARED_RULES.save_messages[key][c.lang];
    S.lastSaved = { kind: b.kind, url: b.url ?? null, text: b.text ?? null, title: b.title ?? null, entry: b.entry ?? null, asset_bytes: asset?.data?.length ?? null, asset_content_type: asset?.content_type ?? null };
    // A link saved before; a text whose words a living item holds already, as its own text or as the text copied with it.
    const dup = b.url ? [...S.items.values()].find((i) => i.url === b.url) : b.kind === "text" ? holderOf(b.text) : null;
    if (dup) {
      // Step 2 of 3: a duplicate, and none of the pictures of the request is looked at. A second press on the same
      // thing: the run has nothing new to save, the item is a link or a text, and it is the one this device's last
      // answer named, not longer ago than the window.
      const attach = clip.clip !== "wanted" && ["link", "text"].includes(dup.kind) && last?.id === dup.id ? { attach_to: dup.id } : {};
      wrote(c.device, "duplicate", b.kind, { item_id: dup.id });
      if (b.kind === "text") S.clipSeen.set(fingerprint(b.text), dup.id);
      return [200, { status: "duplicate", item_id: dup.id, message_key: "duplicate", message: msg("duplicate"), ...clip, ...attach }];
    }
    // Step 3 of 3, only when a new item is to be stored: the pictures one by one in the order of the request, each for
    // what is wrong with the file itself (not there, bytes not arrived, not an image); the first at fault gives the
    // reason. The room is asked about last, once for all of them. Nothing is written: the link or the text neither.
    for (const id of b.attachment_ids ?? []) {
      const a = S.assets.get(id);
      must(a, "file_gone"); must(a.stored || a.over_quota, "file_pending"); must(IMAGE_TYPES.includes(a.content_type), "wrong_type");
    }
    must(!(b.attachment_ids ?? []).some((id) => S.assets.get(id).over_quota), "no_room");
    const skipped = !!asset?.over_quota;
    // As the core does: bytes refused for quota, and no text given with them, leave nothing to read; an entry without a title is then named so.
    const unreadable = skipped && !b.text;
    const title = b.title || (b.kind === "link" ? hostOf(b.url) : b.kind === "text" ? shorten(b.text.trim().split("\n")[0], 80) : unreadable ? SHARED_RULES.content_unavailable[c.lang] : b.kind === "image" ? (c.lang === "zh" ? "图片" : "Image") : (c.lang === "zh" ? "文件" : "File"));
    const it = { id: rid("it", 6), kind: b.kind, title, site: b.url ? hostOf(b.url) : null, url: b.url ?? null, created_at: iso(now()), stage: "saved", content_unavailable: unreadable, dispatch_to: null, expiry_days: 30, pinned: false, signal: null, analysis: null,
      // The core reads a text file itself: its text is the item's body.
      body: b.text ?? (asset && !skipped && /^text\/(plain|markdown)$/.test(asset.content_type) ? asset.data.toString("utf8") : null), asset_id: asset && !skipped ? b.asset_id : null, digest_day: null, source: c.device.client, clip_text: null, attachment_ids: [...(b.attachment_ids ?? [])] };
    S.items.set(it.id, it); S.saved.set(today(), (S.saved.get(today()) ?? 0) + 1);
    // As the core does: the device keeps what became of its save, and a text is remembered by its fingerprint, over the
    // text as it came in.
    wrote(c.device, "saved", b.kind, { item_id: it.id });
    if (b.kind === "text") S.clipSeen.set(fingerprint(b.text), it.id);
    // As the core does: over quota, an image has its sentence and any other file (a PDF, a text file) has its own.
    const key = skipped ? (b.kind === "image" ? "saved_image_skipped_quota" : "saved_file_skipped_quota") : "saved";
    return [201, { status: "saved", item_id: it.id, message_key: key, message: msg(key), ...(asset ? { image_stored: !skipped } : {}), ...clip }];
  });
  return [status, body];
});
// One picture, or the copied text, for the item this device has just saved (spec#44).
on("POST", "/v1/items/:id/attachments", "save", (c) => idempotent(c, () => {
  const b = c.body;
  // The one 400 that comes before the gate: a body that holds both, or neither. It reads the body alone, tells nothing
  // about the item and is not written to `last_save`.
  need(b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).length === 1 && (typeof b.asset_id === "string" || typeof b.clip_text === "string"));
  // Which item: the one the last final answer to this device named, within the window. Any other id, and an item of the
  // wrong kind, get the same 403, which does not tell whether the item exists. This is the only gate: whether that
  // answer carried `attach_to` is not asked.
  const it = lastItemOf(c.device);
  if (!it || it.id !== c.p.id) fail(403, "forbidden");
  if (b.asset_id !== undefined) {
    if (!["link", "text"].includes(it.kind)) fail(403, "forbidden");
    const a = S.assets.get(b.asset_id);
    // A picture refused here leaves the item's id with the device: the same item can be added to again within the
    // window, counted from this answer, and the next press on the same thing is given `attach_to`.
    const refuse = (reason) => { wrote(c.device, "refused", "image", { item_id: it.id, reason }); fail(400, "bad_request"); };
    // What is wrong with the file itself, in this order: not there, bytes not arrived yet, not an image.
    if (!a) refuse("file_gone");
    if (!a.stored && !a.over_quota) refuse("file_pending");
    if (!IMAGE_TYPES.includes(a.content_type)) refuse("wrong_type");
    const out = (status) => ({ item_id: it.id, status, asset_id: a.id, attachment_ids: [...it.attachment_ids] });
    // Neither of these two is an error, and neither is written to `last_save`. `already` comes before `full`, and
    // `full` before the room: nothing would be added, so no room is not the reason.
    if (it.attachment_ids.includes(a.id)) return [200, out("already")];
    if (it.attachment_ids.length >= LIMITS.item_attachments_max) return [200, out("full")];
    if (a.over_quota) refuse("no_room");
    it.attachment_ids.push(a.id);
    wrote(c.device, "attached", "image", { item_id: it.id });
    return [201, out("added")];
  }
  // The copied text: the second half of the same run, so `last_save` stays as the link left it.
  if (it.kind !== "link") fail(403, "forbidden");
  need(b.clip_text.trim().length > 0 && b.clip_text.length <= LIMITS.clip_text_max_chars);
  S.clipTexts++;
  const key = fingerprint(b.clip_text), holder = holderOf(b.clip_text);
  if (holder) { S.clipSeen.set(key, holder.id); return [200, { item_id: it.id, status: "already" }]; }
  // Into this item when it was saved less than the window ago and carries no copied text yet; a text item of its own if not.
  if (it.clip_text == null && now() - Date.parse(it.created_at) < LIMITS.attach_window_minutes * 60e3) {
    it.clip_text = b.clip_text; S.clipSeen.set(key, it.id);
    return [201, { item_id: it.id, status: "added" }];
  }
  const own = { id: rid("it", 6), kind: "text", title: shorten(b.clip_text.trim().split("\n")[0], 80), site: null, url: null, created_at: iso(now()), stage: "saved", content_unavailable: false, dispatch_to: null, expiry_days: 30, pinned: false, signal: null, analysis: null,
    body: b.clip_text, asset_id: null, digest_day: null, source: c.device.client, clip_text: null, attachment_ids: [] };
  S.items.set(own.id, own); S.saved.set(today(), (S.saved.get(today()) ?? 0) + 1); S.clipSeen.set(key, own.id);
  return [201, { item_id: it.id, status: "added", clip_item_id: own.id }];
}));
on("GET", "/v1/items", "read", (c) => {
  const state = c.q.get("state"); need(["today", "digested", "pinned"].includes(state));
  if (state === "today") {
    S.itemListRequests.push({ limit: c.q.get("limit"), cursor: c.q.get("cursor") });
    // A shift while Today is being read (#116, `/__test/today-drift`): just before this page is served, the first item still
    // waiting is analysed and not seen, so it moves to the front and every item before its old place moves back one (the core's
    // cursor is a position). The page asked for then starts with the item the page before it ended with.
    const d = S.todayDrift;
    if (d && d.times > 0 && (c.q.get("cursor") ?? "first") === d.cursor) {
      const w = [...S.items.values()].filter((i) => !i.digest_day && !i.analysis).sort((a, b) => a.id.localeCompare(b.id))[0];
      if (w) {
        d.times--; d.done++;
        w.stage = "analysed"; w.analysis = analysis(S.assistants[0], `刚交回的解读，内容是编的（${w.id}）。`, "文章 · 约 1000 字", [], "good_to_know", null, 0);
      }
    }
  }
  // As the core orders Today (`listItems`): the analysed first, the newest analysis first, the ones not analysed yet after them.
  const at = (i) => i.analysis?.created_at ?? i.created_at;
  const order = state === "today"
    ? (a, b) => (a.analysis ? 0 : 1) - (b.analysis ? 0 : 1) || at(b).localeCompare(at(a)) || a.id.localeCompare(b.id)
    : (a, b) => b.created_at.localeCompare(a.created_at);
  const all = [...S.items.values()].filter((i) => state === "pinned" ? i.pinned : state === "today" ? !i.digest_day : !!i.digest_day).sort(order);
  const { slice, next_cursor } = page(all, c.q);
  return [200, { items: slice.map((i) => itemOut(i)), next_cursor }];
});
on("GET", "/v1/items/search", "read", (c) => {
  const q = (c.q.get("q") ?? "").toLowerCase(); need(q.length >= 1 && q.length <= 100);
  const hits = [...S.items.values()].filter((i) => `${i.title}\n${i.body ?? ""}`.toLowerCase().includes(q));
  return [200, { items: page(hits, c.q).slice.map((i) => itemOut(i)) }];
});
on("GET", "/v1/items/:id", "read", (c) => [200, itemOut(getItem(c.p.id), true)]);
on("PATCH", "/v1/items/:id", "manage", (c) => {
  const it = getItem(c.p.id); onlyKeys(c.body, ["expiry_days", "dispatch_to"]);
  if (c.body.expiry_days !== undefined) {
    need(Number.isInteger(c.body.expiry_days) && c.body.expiry_days >= 1 && c.body.expiry_days <= 365); it.expiry_days = c.body.expiry_days;
    // Days chosen on a kept item give it an end date again, counted from now.
    if (it.pinned) { it.pinned = false; it.term_from = clock(); }
  }
  if (c.body.dispatch_to !== undefined) { const a = assistantById(c.body.dispatch_to); need(a && a.steps.includes("analysis")); it.dispatch_to = { id: a.id, name: a.name }; it.user_assistant = true; }
  // Any edit by the user protects the retention (and the assistant, when there is one) from triage.
  if (Object.keys(c.body).length) { it.user_set = true; if (it.dispatch_to) it.user_assistant = true; }
  return [200, itemOut(it, true)];
});
on("DELETE", "/v1/items/:id", "manage", (c) => {
  const it = getItem(c.p.id), q = inQueue(it.id); S.items.delete(it.id); S.queue.delete(it.id); S.threads.delete(it.id);
  const d = it.digest_day && S.digests.get(it.digest_day);
  if (d) (d.gone ??= {})[it.id] = { title: it.title, worth: it.analysis?.verdict === "worth_deep_dive" && !it.signal && !q, signal: it.signal ?? null, line: it.line ?? it.analysis?.summary ?? "" };
  return [204];
});
// The conversation about an item with the built-in assistant, kept by the core per item (`…/thread`, contract v1.14.0).
// The answers are made up from the item itself (never a model). What matters here is what the page sends, shows and finds
// again after a reload. `/__test/thread` arranges: a slow answer (`answer_ms`: the request is held that long, as the core
// holds it while the model writes), a slow read (`load_ms`), a question that gets no answer (`no_answer`), the next question
// or "ask again" refused with 409 and nothing recorded (`conflict_next`), the item gone between the start of the next
// question and its recording (`gone_at_question`: 409, and every read after it 404), an item gone at any moment
// (`delete_item`), how many questions were asked today (`asked`) and the operator's number a day (`per_day`; 0 is off),
// the request of the next question or "ask again" cut on its way back while the core goes on with it (`cut`: "502", a
// gateway's page, or "dropped", the connection closed with no answer; after `cut_ms`), and the next reads answered by a
// gateway's 502 (`reads_fail`: how many).
const turnsOf = (itemId) => S.threads.get(itemId) ?? [];
const unavailableOf = (it) => (S.askPerDay <= 0 ? "off" : !(usableAnalysis(it) || readable(it)) ? "analysis" : S.noModel || !S.assistants.some((a) => a.built_in) ? "assistant" : null);
function threadOut(it, lang) {
  return {
    title: it.title, site: it.site ?? null, url: it.url ?? null, unavailable: unavailableOf(it), original_available: readable(it),
    turns: turnsOf(it.id).map((t) => ({ id: t.id, question: t.question, attempt: t.attempt, status: t.status, answer: t.answer, failure: t.failure ? t.failure[lang] : null, note_id: t.note_id })),
  };
}
function threadAnswer(it, turn, turns, lang) {
  const zh = lang === "zh", text = (it.body || it.recognized_text || it.analysis?.summary || it.title).replace(/\s+/g, " ").trim(), quote = text.slice(0, 40);
  const n = turns.filter((t) => t.status === "answered").length + 1, a = S.assistants.find((x) => x.built_in);
  const answer = zh
    ? `第 ${n} 问的回答（编的，不是模型写的）。\n\n原文里的这一句：「${quote}」\n\n- 你问的是：${turn.question.trim().slice(0, 80)}`
    : `Answer to question ${n} (made up, not written by a model).\n\nThis sentence of the original: "${quote}"\n\n- You asked: ${turn.question.trim().slice(0, 80)}`;
  const entry = S.queue.get(it.id);
  if (entry) entry.last_activity_at = ago(0);
  return { answer, assistant: { id: a.id, name: a.name },
    read: { analysis: usableAnalysis(it), deep_read: !!entry?.report, rules: !!S.settings.rules.trim(), preference: false,
      notes: S.notes.filter((x) => x.origin?.item_id === it.id).slice(0, 8).map((x) => ({ id: x.id, title: x.title })) },
    left_today: Math.max(0, S.askPerDay - S.asked) };
}
// The one sentence for a question that got no answer, as the core says it (core `NO_REPLY`).
const NO_REPLY = { zh: "这次没答上来。", en: "No answer came this time." };
/** The wait for an answer: the request is held, and the turn is written when the wait is over unless it was asked again or cleared meanwhile. */
async function answerTurn(it, turn, lang) {
  const attempt = turn.attempt;
  const noAnswer = S.threadNoAnswer; S.threadNoAnswer = false;
  if (S.threadMs) await new Promise((r) => setTimeout(r, S.threadMs));
  // The item is read again after the wait: one that is gone by now is 404, not a conversation without turns (core#134).
  if (!S.items.has(it.id)) fail(404, "not_found");
  // The conversation was started anew meanwhile, or the turn asked again: nothing is written, and what is there is returned.
  const turns = turnsOf(it.id);
  if (!turns.includes(turn) || turn.status !== "pending" || turn.attempt !== attempt) return;
  if (noAnswer) { turn.status = "failed"; turn.failure = NO_REPLY; return; }
  S.asked++;
  turn.answer = threadAnswer(it, turn, turns, lang);
  turn.status = "answered";
}
// What stands in front of the core when the core is not there: its page, not the core's JSON.
const GATEWAY = [502, "<html><body><h1>502 Bad Gateway</h1></body></html>", "text/html; charset=utf-8"];
/**
 * A question's request, held until its answer is there (`work`), unless `/__test/thread` arranged that it is cut: then the
 * core goes on with the question as it would, and the request ends first, by a gateway's 502 or with its connection closed.
 */
async function held(c, key, work, out) {
  const cut = S.threadCut; S.threadCut = null;
  if (!cut) { await work; return out(); }
  work.catch(() => {});
  await new Promise((r) => setTimeout(r, cut.ms));
  if (cut.how === "dropped") { S.threadDropped = { key, at: Date.now() }; c.req.socket.destroy(); return null; }
  return GATEWAY;
}
// A browser sends a request again by itself when the connection it reused closes with no answer, on each connection it
// still has open. Those get no answer either for two seconds, so that the page is told of the cut, as it is when a
// connection of its own is cut.
function droppedAgain(c, key) {
  const d = S.threadDropped;
  if (!d || d.key !== key || Date.now() - d.at > 2000) return false;
  c.req.socket.destroy();
  return true;
}
const moved = (zh) => fail(409, "conflict", zh ? "这段对话刚刚有了新的内容，看过最新的再问。" : "The conversation has moved on. Look at the latest before asking again.");
function askable(it, zh) {
  const why = unavailableOf(it);
  if (why === "off") fail(409, "conflict", zh ? "现在不能提问。" : "Questions cannot be asked right now.");
  if (why === "analysis") fail(409, "conflict", zh ? "这一条还没有可用的解读，也没有可读的内容。" : "This item has no usable analysis yet, and nothing to read.");
  if (why === "assistant") fail(409, "conflict", zh ? "现在没有助手可以回答，请稍后再试。" : "No assistant can answer right now. Try again later.");
}
// What `/__test/thread` arranged for the next question or "ask again": refused as it is, or the item gone under it.
function arranged(it, zh) {
  if (S.threadGoneAtQuestion) { S.threadGoneAtQuestion = false; S.items.delete(it.id); S.queue.delete(it.id); S.threads.delete(it.id); moved(zh); }
  if (S.threadConflictNext) { S.threadConflictNext = false; moved(zh); }
}
// The day's questions used up: said before anything is recorded, so the question stays the user's to ask tomorrow.
const usedUp = (zh) => { if (S.asked >= S.askPerDay) fail(429, "rate_limited", zh ? `今天的 ${S.askPerDay} 问用完了，明天再问。` : `Today's ${S.askPerDay} questions are used up. Ask again tomorrow.`); };
on("GET", "/v1/items/:id/thread", "read", async (c) => {
  if (S.threadLoadMs) await new Promise((r) => setTimeout(r, S.threadLoadMs));
  if (S.threadReadsFail > 0) { S.threadReadsFail--; return GATEWAY; }
  return [200, threadOut(getItem(c.p.id), c.lang)];
});
on("POST", "/v1/items/:id/thread", "read", async (c) => {
  const it = getItem(c.p.id), b = c.body, zh = c.lang === "zh";
  onlyKeys(b, ["turn_id", "after", "question"]);
  need(typeof b.turn_id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(b.turn_id) && (b.after === null || typeof b.after === "string"));
  need(typeof b.question === "string" && b.question.trim().length >= 1 && b.question.length <= LIMITS.ask_question_max_chars);
  const question = b.question.trim(), turns = turnsOf(it.id);
  // The same question under the same id again: nothing new is recorded and nobody is asked again.
  const same = turns.find((t) => t.id === b.turn_id);
  if (same) { if (same.question !== question) fail(409, "conflict"); return droppedAgain(c, `send ${b.turn_id}`) ? null : [200, threadOut(it, c.lang)]; }
  askable(it, zh);
  arranged(it, zh);
  if ((turns.at(-1)?.id ?? null) !== b.after || turns.some((t) => t.status === "pending")) moved(zh);
  usedUp(zh);
  const turn = { id: b.turn_id, question, attempt: 1, status: "pending", answer: null, failure: null, note_id: null };
  // A question that got no answer is not part of the conversation: the last one stayed to be asked again, and goes now.
  S.threads.set(it.id, [...turns.filter((t) => t.status === "answered"), turn]);
  S.threadRequests.push({ kind: "send", item_id: it.id, turn_id: turn.id, after: b.after, question, earlier: turns.filter((t) => t.status === "answered").length });
  return held(c, `send ${turn.id}`, answerTurn(it, turn, c.lang), () => [200, threadOut(it, c.lang)]);
});
on("DELETE", "/v1/items/:id/thread", "read", (c) => { const it = getItem(c.p.id); S.threads.delete(it.id); return [200, threadOut(it, c.lang)]; });
on("POST", "/v1/items/:id/thread/:turn_id", "read", async (c) => {
  const it = getItem(c.p.id), b = c.body, zh = c.lang === "zh";
  onlyKeys(b, ["action", "attempt"]); need(["retry", "stop", "keep"].includes(b.action) && Number.isInteger(b.attempt) && b.attempt >= 1);
  const turns = turnsOf(it.id), turn = turns.find((t) => t.id === c.p.turn_id);
  if (!turn) fail(404, "not_found");
  // An action for an attempt that is no longer the current one changes nothing.
  if (turn.attempt !== b.attempt) return droppedAgain(c, `${b.action} ${turn.id} ${b.attempt}`) ? null : [200, threadOut(it, c.lang)];
  if (b.action === "stop") { if (turn.status === "pending") turn.status = "stopped"; }
  else if (b.action === "retry") {
    if ((turn.status === "failed" || turn.status === "stopped") && turns.at(-1) === turn) {
      askable(it, zh);
      arranged(it, zh);
      usedUp(zh);
      turn.status = "pending"; turn.attempt++; turn.failure = null;
      S.threadRequests.push({ kind: "retry", item_id: it.id, turn_id: turn.id, after: null, question: turn.question, earlier: turns.filter((t) => t.status === "answered").length });
      return held(c, `retry ${turn.id} ${b.attempt}`, answerTurn(it, turn, c.lang), () => [200, threadOut(it, c.lang)]);
    }
  } else if (turn.status === "answered" && !turn.note_id) {
    // Kept as a note of the item, signed by the assistant that answered; a note that came back takes the item out of the deep-dive queue.
    // Its id follows from the turn, as the core's does (its services/notes.ts, `createNote` with `id`): an answer
    // kept again after its note was deleted is a note with the id the deleted one had.
    const n = { id: `n_${String(turn.id).replace(/[^A-Za-z0-9]/g, "").slice(-12)}`, title: [...it.title].slice(0, 200).join(""), body: `> ${zh ? "问：" : "Question: "}${turn.question.replace(/\s*\n\s*/g, " ")}\n\n${turn.answer.answer}`, question: turn.question.replace(/\s*\n\s*/g, " "), created_at: ago(0),
      assistant: { ...turn.answer.assistant, submitted_by_user: true }, origin: { item_id: it.id, item_title: it.title, item_url: it.url, digest_day: it.digest_day }, sources: [], asset_ids: [] };
    S.notes.push(n); S.noteDays.add(today()); S.queue.delete(it.id); turn.note_id = n.id;
  }
  return [200, threadOut(it, c.lang)];
});
on("POST", "/__test/thread", null, (c) => {
  const b = c.body ?? {};
  if (typeof b.answer_ms === "number") S.threadMs = b.answer_ms;
  if (typeof b.load_ms === "number") S.threadLoadMs = b.load_ms;
  if (b.no_answer) S.threadNoAnswer = true;
  if (b.conflict_next) S.threadConflictNext = true;
  if (b.gone_at_question) S.threadGoneAtQuestion = true;
  if (b.cut === "502" || b.cut === "dropped") S.threadCut = { how: b.cut, ms: typeof b.cut_ms === "number" ? b.cut_ms : 0 };
  if (typeof b.reads_fail === "number") S.threadReadsFail = b.reads_fail;
  if (typeof b.delete_item === "string") { S.items.delete(b.delete_item); S.queue.delete(b.delete_item); S.threads.delete(b.delete_item); }
  if (typeof b.asked === "number") S.asked = b.asked;
  if (typeof b.per_day === "number") S.askPerDay = b.per_day;
  return [200, { ok: true }];
});
on("PUT", "/v1/items/:id/pin", "read", (c) => { const it = getItem(c.p.id); it.pinned = true; it.user_set = true; return [204]; });
on("DELETE", "/v1/items/:id/pin", "read", (c) => { const it = getItem(c.p.id); if (it.pinned) { it.pinned = false; it.term_from = clock(); } it.user_set = true; return [204]; });
on("PUT", "/v1/items/:id/signal", "read", (c) => { need(["not_interested", "seen"].includes(c.body.signal)); getItem(c.p.id).signal = c.body.signal; return [204]; });
on("DELETE", "/v1/items/:id/signal", "read", (c) => { getItem(c.p.id).signal = null; return [204]; });

on("GET", "/v1/digests", "read", (c) => {
  S.digestListRequests.push({ limit: c.q.get("limit"), cursor: c.q.get("cursor") });
  const all = [...S.digests.values()].sort((a, b) => b.day.localeCompare(a.day)).map((d) => ({ day: d.day, read: d.read }));
  const { slice, next_cursor } = page(all, c.q);
  return [200, { digests: slice, next_cursor }];
});
const getDigest = (day) => {
  if (day === "latest") day = [...S.digests.keys()].sort().pop();
  return S.digests.get(day) ?? fail(404, "not_found");
};
on("GET", "/v1/digests/:day", "read", (c) => [200, digestOut(getDigest(c.p.day))]);
on("POST", "/v1/digests/:day/read", "read", (c) => { getDigest(c.p.day).read = true; return [204]; });

on("GET", "/v1/deep-read-queue", "read", () => [200, { entries: [...S.queue.values()].sort((a, b) => b.added_at.localeCompare(a.added_at)).map(queueOut) }]);
on("PUT", "/v1/deep-read-queue/:item_id", "read", (c) => {
  const it = getItem(c.p.item_id);
  if (!S.queue.has(it.id)) S.queue.set(it.id, { item_id: it.id, added_at: ago(0), deep_read: S.settings.roles.deep_read ? "waiting" : "none", report: null, went_at: null, fetched_at: null, entry: null });
  return [200, queueOut(S.queue.get(it.id))];
});
on("DELETE", "/v1/deep-read-queue/:item_id", "read", (c) => { S.queue.delete(c.p.item_id); return [204]; });
// A deep dive with another assistant. As in the core (`src/handlers/reading.ts`): `deepDiveParties` refuses for both
// calls alike, the item first (404) and then the assistant (409, with the core's sentence); `deepDiveEntry` makes the
// one answer both give; the line is the shared rule with the item's title in it, in the language of the request
// (`openingLine`, `src/services/work.ts`). Only the POST writes that the user went; the preview only reads (web#651).
const deepDiveParties = (c, itemId, assistantId) => {
  const it = getItem(itemId ?? "");
  const none = () => fail(409, "conflict", c.lang === "zh" ? "还没有可以深挖的助手：先接入一只，或在助手设置里选一只缺省的。" : "There is no assistant to deep dive with yet: connect one, or choose a default in the assistant settings.");
  const divers = S.assistants.filter((a) => a.steps.includes("deep_dive"));
  if (!divers.length) none();
  const a = assistantId ? divers.find((x) => x.id === assistantId) ?? none() : divers.find((x) => x.id === S.settings.roles.deep_dive) ?? divers[0];
  return { it, a };
};
const deepDiveEntry = (c, it, a) => {
  const e = S.queue.get(it.id);
  const opening_line = SHARED_RULES.opening_line[c.lang].replace("{first_line}", it.title);
  return { assistant: { id: a.id, name: a.name }, opening_line, open_url: a.kind === "chat" ? `https://chat.example.com/new?q=${encodeURIComponent(opening_line)}` : null, entry: a.kind === "chat" ? null : e?.entry ?? null };
};
on("POST", "/v1/deep-dive-requests", "read", (c) => {
  const { it, a } = deepDiveParties(c, c.body.item_id, c.body.assistant_id);
  const e = S.queue.get(it.id); if (e) e.went_at = ago(0);
  return [201, deepDiveEntry(c, it, a)];
});
on("GET", "/v1/deep-dive-requests/preview", "read", (c) => {
  need(c.q.get("item_id") !== null);
  const { it, a } = deepDiveParties(c, c.q.get("item_id"), c.q.get("assistant_id") ?? undefined);
  return [200, deepDiveEntry(c, it, a)];
});

// `question`: the question a note was kept from (only `keep` of a conversation writes it); null for every other note.
// `no_question` of `/__test/reset` is a core from before the field: neither the list nor the note has it.
// The excerpt as the core makes it (core `services/notes.ts`): the body with its blanks pressed to one, its first 160
// characters; the marks of the writing (`>`, `#`) stay.
const noteSummary = (n) => ({ id: n.id, title: n.title, excerpt: [...n.body.replace(/\s+/g, " ").trim()].slice(0, 160).join(""), created_at: n.created_at, item_id: n.origin?.item_id ?? null,
  ...(S.noQuestion ? {} : { question: n.question ?? null }) });
const noteOut = (n) => { const { question, ...rest } = n; return S.noQuestion ? rest : { ...rest, question: question ?? null }; };
on("GET", "/v1/notes", "read", (c) => {
  const q = (c.q.get("q") ?? "").trim().toLowerCase(); need(q.length <= 100);
  // `item_id`: only the notes that came out of that item, whether the item is still there or not; an id no note came out of gives an empty list.
  // `no_item_filter` of `/__test/reset` is a core that does not know `item_id`: it answers with every note, as for no filter.
  const asked = c.q.get("item_id"); need(asked === null || asked.length >= 1);
  const of = S.noItemFilter ? null : asked;
  const all = S.notes.filter((n) => (of === null || n.origin?.item_id === of) && (!q || `${n.title}\n${n.body}`.toLowerCase().includes(q))).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { slice, next_cursor } = page(all, c.q);
  return [200, { notes: slice.map(noteSummary), next_cursor }];
});
on("POST", "/v1/notes", "read", (c) => idempotent(c, () => {
  const b = c.body; onlyKeys(b, ["title", "body", "item_id", "assistant_id", "asset_ids"]);
  need(typeof b.title === "string" && b.title.length >= 1 && b.title.length <= 200 && typeof b.body === "string" && b.body.length >= 1);
  const it = b.item_id ? S.items.get(b.item_id) : null;
  const a = assistantById(b.assistant_id) ?? assistantById(S.settings.roles.deep_dive) ?? S.assistants[0];
  const n = { id: rid("n", 6), title: b.title, body: b.body, created_at: ago(0), assistant: { id: a.id, name: a.name, submitted_by_user: true },
    origin: it ? { item_id: it.id, item_title: it.title, item_url: it.url, digest_day: it.digest_day } : null, sources: [], asset_ids: b.asset_ids ?? [] };
  S.notes.push(n); S.noteDays.add(today()); if (it) S.queue.delete(it.id);
  return [201, n];
}));
// Deleting a note (contract `deleteNote`, core ticket 148): the manage tier only, 204 without a body, no
// Idempotency-Key; a note that is not there, or was deleted before, is 404 `not_found`. What names the note goes with
// it: the turn it was kept from has no `note_id` again and can be kept once more, every answer that was handed the
// note no longer lists it in `read.notes`, and the answer kept under the key it was saved with is forgotten. The item
// it came out of is not touched, nor the days that count it.
on("DELETE", "/v1/notes/:id", "manage", (c) => {
  const at = S.notes.findIndex((x) => x.id === c.p.id);
  if (at < 0) fail(404, "not_found");
  S.notes.splice(at, 1);
  for (const turns of S.threads.values()) for (const turn of turns) {
    if (turn.note_id === c.p.id) turn.note_id = null;
    const read = turn.answer?.read;
    if (Array.isArray(read?.notes)) read.notes = read.notes.filter((x) => x.id !== c.p.id);
  }
  for (const [key, kept] of S.idem) if (key.startsWith("POST /v1/notes") && kept?.[1]?.id === c.p.id) S.idem.delete(key);
  return [204];
});
on("GET", "/v1/notes/:id", "read", (c) => {
  const n = S.notes.find((x) => x.id === c.p.id) ?? fail(404, "not_found");
  if (!(c.req.headers.accept ?? "").includes("text/markdown")) return [200, noteOut(n)];
  const src = n.sources.length ? `\n\n## ${c.lang === "zh" ? "出处" : "Sources"}\n\n` + n.sources.map((s) => (s.url ? `- [${s.title}](${s.url})` : `- ${s.title}`)).join("\n") : "";
  return [200, `# ${n.title}\n\n${n.body}${src}\n`, "text/markdown; charset=utf-8"];
});

on("POST", "/v1/assets", "save", (c) => {
  const b = c.body;
  need(/^[0-9a-f]{64}$/.test(b.sha256 ?? "") && Number.isInteger(b.bytes) && b.bytes >= 1);
  // A refusal at an upload step is kept by the device without an `item_id` (the core does not know there which item the
  // file is for): the press after it is answered `duplicate` without `attach_to`.
  const kind = String(b.content_type).startsWith("image/") ? "image" : "file";
  if (b.bytes > LIMITS.asset_max_bytes) { wrote(c.device, "refused", kind, { reason: "too_large" }); fail(413, "too_large"); }
  // `/__test/refuse-type` makes one more type a type the core does not take (the personal shortcut only ever asks for image/jpeg).
  if (!ASSET_TYPES.includes(b.content_type) || b.content_type === S.refusedType) {
    wrote(c.device, "refused", kind, { reason: "unsupported" });
    fail(415, "unsupported_type");
  }
  const have = [...S.assets.values()].find((a) => a.sha256 === b.sha256 && a.stored);
  if (have) return [200, { asset_id: have.id, status: "stored" }];
  const a = { id: rid("as", 6), sha256: b.sha256, bytes: b.bytes, content_type: b.content_type, sig: crypto.randomBytes(12).toString("hex"), expires: Date.now() + 10 * 60e3, data: null, stored: false, over_quota: S.overQuota };
  S.assets.set(a.id, a);
  if (a.over_quota) { wrote(c.device, "refused", kind, { reason: "no_room" }); return [200, { asset_id: a.id, status: "over_quota" }]; }
  return [200, { asset_id: a.id, status: "upload", upload_url: `${c.origin}/v1/assets/${a.id}/upload?sig=${a.sig}`, expires_at: iso(a.expires) }];
});
const signedAsset = (c) => { const a = S.assets.get(c.p.id); if (!a || c.q.get("sig") !== a.sig) fail(401, "unauthorized"); return a; };
on("PUT", "/v1/assets/:id/upload", null, (c) => {
  const a = signedAsset(c);
  if (Date.now() > a.expires) fail(410, "gone");
  if (c.raw.length > LIMITS.asset_max_bytes) fail(413, "too_large");
  a.data = c.raw; return [204];
});
on("POST", "/v1/assets/:id/complete", "save", (c) => {
  const a = S.assets.get(c.p.id) ?? fail(404, "not_found");
  if (a.stored) return [204];
  if (!a.data || a.data.length !== a.bytes || crypto.createHash("sha256").update(a.data).digest("hex") !== a.sha256) fail(409, "conflict");
  a.stored = true; return [204];
});
// The signed download address, as the core serves it: valid for 5 minutes, an image shown in
// place and every other file handed over as a download, never run as a page.
const DOWNLOAD_MS = 5 * 60e3;
on("GET", "/v1/assets/:id/download", null, (c) => {
  const a = signedAsset(c); if (!a.stored) fail(404, "not_found");
  const exp = Number(c.q.get("exp"));
  if (!(exp > Date.now()) || exp - DOWNLOAD_MS < (S.downloadsNotBefore ?? 0)) fail(401, "unauthorized");
  return [200, a.data, a.content_type, {
    "cache-control": "private, max-age=300", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox",
    "content-disposition": a.content_type.startsWith("image/") ? "inline" : "attachment",
  }];
});
on("GET", "/v1/assets/:id", "read", (c) => {
  const a = S.assets.get(c.p.id); if (!a?.stored) fail(404, "not_found");
  const exp = Date.now() + DOWNLOAD_MS;
  return [200, { download_url: `${c.origin}/v1/assets/${a.id}/download?exp=${exp}&sig=${a.sig}`, expires_at: iso(exp), content_type: a.content_type, bytes: a.bytes }];
});

on("GET", "/v1/status", "read", () => [200, statusOut()]);
on("GET", "/v1/calendar", "read", (c) => { const m = c.q.get("month"); need(!m || /^\d{4}-\d{2}$/.test(m)); return [200, calendarOut(m ?? undefined)]; });
on("GET", "/v1/stats", "read", (c) => {
  const n = Math.min(366, Math.max(1, Number(c.q.get("days") ?? 30) || 30)), days = [];
  for (let i = 0; i < n; i++) { const day = dayN(i), saved = S.saved.get(day) ?? 0; days.push({ day, saved, analysed: Math.max(0, saved - 1), digests: S.digests.has(day) ? 1 : 0, notes: S.notes.filter((x) => dayOf(Date.parse(x.created_at)) === day).length, by_source: saved ? { web: saved } : {} }); }
  return [200, { days }];
});
on("GET", "/v1/usage", "manage", () => [200, { assistants: S.assistants.map((a, i) => ({ assistant_id: a.id, name: a.name, calls: 40 - i * 12, input_tokens: 52000 - i * 9000, output_tokens: 8100 - i * 1500, items: 36 - i * 10, self_reported: !a.built_in })) }]);

on("GET", "/v1/settings", "read", (c) => [200, settingsOut(c.origin, c.device.tier)]);
on("PATCH", "/v1/settings", "manage", (c) => {
  const b = c.body, s = S.settings;
  onlyKeys(b, ["rules", "expiry_options", "notify", "timezone", "lang", "always_my_language", "roles", "calendar_image_enabled"]);
  if (b.rules !== undefined) { need(typeof b.rules === "string" && b.rules.length <= 4000); s.rules = b.rules; }
  if (b.expiry_options !== undefined) { need(Array.isArray(b.expiry_options) && b.expiry_options.length >= 1 && b.expiry_options.length <= 6 && b.expiry_options.every((n) => Number.isInteger(n) && n >= 1 && n <= 365)); s.expiry_options = b.expiry_options; }
  if (b.notify !== undefined) { need(typeof b.notify === "boolean"); s.notify = b.notify; }
  if (b.timezone !== undefined) { need(typeof b.timezone === "string" && b.timezone.length > 0); S.user.timezone = b.timezone; }
  if (b.lang !== undefined) { need(["zh", "en"].includes(b.lang)); S.user.lang = b.lang; }
  if (b.always_my_language !== undefined) { need(typeof b.always_my_language === "boolean"); s.always_my_language = b.always_my_language; }
  if (b.calendar_image_enabled !== undefined) { need(typeof b.calendar_image_enabled === "boolean"); s.calendar_enabled = b.calendar_image_enabled; }
  if (b.roles !== undefined) {
    onlyKeys(b.roles, ["analysis", "digest", "deep_read", "deep_dive"]);
    for (const [step, id] of Object.entries(b.roles)) {
      if (id !== null) { const a = assistantById(id); need(a && a.steps.includes(step) && (a.kind === "scheduled" || step === "deep_dive")); }
      s.roles = { ...s.roles, [step]: id };
    }
  }
  return [200, settingsOut(c.origin, c.device.tier)];
});
on("POST", "/v1/settings/calendar-image/rotate", "manage", (c) => { S.settings.calendar_secret = crypto.randomBytes(16).toString("hex"); return [200, settingsOut(c.origin, c.device.tier)]; });
on("GET", "/c/:file", null, (c) => {
  if (!S.settings.calendar_enabled || c.p.file !== `${S.settings.calendar_secret}.svg`) return [404, "Not found", "text/plain; charset=utf-8"];
  return [200, calendarSvg(c.q.get("theme") ?? "light"), "image/svg+xml"];
});

// Everything of the account that lasts, as one document (the core streams it; the shape is the same).
const EXT = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "application/pdf": "pdf", "text/plain": "txt", "text/markdown": "md" };
function exportOut(lang) {
  const sig = (id) => { const a = id && assistantById(id); return a ? { id: a.id, name: a.name } : null; };
  const fileOf = (it) => { const a = it.asset_id && S.assets.get(it.asset_id); return a?.stored ? { id: a.id, name: it.title, type: a.content_type, size: a.bytes } : null; };
  const items = [...S.items.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const s = S.settings;
  return {
    version: 1, exported_at: iso(Date.now()),
    contents: lang === "zh"
      ? { included: ["你的各项选择。", "每一份每日摘要。", "每一篇笔记，连同出处。", "每一条还在的条目，连同解读和标签。", "你的文件清单。"], not_included: ["已经删除的条目。", "文件本身的内容。"], files: "文件的内容不在这份文档里。每个文件单独下载。" }
      : { included: ["Your rules and choices.", "Every daily digest.", "Every note, with its sources.", "Every item that still exists, with its analysis and tags.", "A list of your files."], not_included: ["Items that were deleted.", "The contents of files."], files: "File contents are not in this document. Each file is downloaded separately." },
    account: { id: S.user.id, email: S.email, created_at: ago(80 * DAY) },
    settings: { rules: s.rules, expiry_options: s.expiry_options, notify: s.notify, timezone: S.user.timezone, lang: S.user.lang, always_my_language: !!s.always_my_language,
      roles: Object.fromEntries(Object.entries(s.roles).map(([k, id]) => [k, sig(id)])), calendar_image_enabled: s.calendar_enabled },
    digests: [...S.digests.values()].sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ day: d.day, read: d.read, created_at: null, covers: [d.day], summary: d.summary, question: d.question,
      worth: d.item_ids.map((id) => S.items.get(id)).filter((it) => it?.line).map((it) => ({ item_id: it.id, line: it.line })),
      entries: d.item_ids.map((id) => ({ item_id: id, title: S.items.get(id)?.title ?? (S.goneCleared ? "" : d.gone?.[id]?.title) ?? "", verdict: S.items.get(id)?.analysis?.verdict ?? null })), assistant: d.assistant })),
    notes: [...S.notes].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    items: items.map((it) => ({ ...itemOut(it, true), file: fileOf(it) })),
    files: items.map(fileOf).filter(Boolean),
  };
}
on("GET", "/v1/export", "manage", (c) => [200, JSON.stringify(exportOut(c.lang), null, 1) + "\n", "application/json; charset=utf-8",
  { "content-disposition": `attachment; filename="export-${today()}.json"` }]);
// Feedback to the operator: kept in memory so the tests can look at it.
on("POST", "/v1/feedback", "save", (c) => {
  onlyKeys(c.body, ["where", "doing", "wrong", "wish"]);
  need(typeof c.body.wrong === "string" && c.body.wrong.trim().length > 0 && c.body.wrong.length <= 4000);
  (S.feedback ??= []).push({ ...c.body, email: S.email, client: c.device.client });
  return [201, { id: `fb_${S.feedback.length}` }];
});
// The user deletes their own account: the email must be the account's. Everything goes, every
// credential stops working, and the same email can come back later as a new, empty account.
on("DELETE", "/v1/account", "manage", (c) => {
  onlyKeys(c.body, ["confirm_email"]);
  const typed = typeof c.body.confirm_email === "string" ? c.body.confirm_email.trim().toLowerCase() : "";
  if (typed !== S.email) fail(400, "bad_request", c.lang === "zh" ? "邮箱和这个账户的邮箱不一致，没有删除。" : "The email does not match the email of this account. Nothing was deleted.");
  const gone = { user_id: S.user.id, email: S.email, at: iso(Date.now()), items: S.items.size, notes: S.notes.length, devices: S.devices.size };
  seed({ empty: true });
  DELETED = gone;
  return [204];
});

// What a list says of an assistant beside its own row (contract `Assistant`): the key it stands for, the name its own
// side gave, and whether it can still come. One that stands for a key, and the built-in one, are always `in_use`.
const assistantOut = (a) => ({ ...a, key_id: a.key_id ?? null, fixed_credential: !!a.fixed_credential, client_name: a.key_id || a.built_in ? null : a.client_name ?? null, status: a.key_id || a.built_in ? "in_use" : a.status ?? "in_use" });
on("GET", "/v1/assistants", "read", (c) => [200, { assistants: S.assistants.map(assistantOut), connect_url: `${c.origin}/mcp` }]);
function removeAssistant(a) {
  S.assistants = S.assistants.filter((x) => x !== a);
  for (const k of Object.keys(S.settings.roles)) if (S.settings.roles[k] === a.id) S.settings.roles[k] = null;
}
on("PATCH", "/v1/assistants/:id", "manage", (c) => {
  const a = assistantById(c.p.id) ?? fail(404, "not_found"); onlyKeys(c.body, ["name", "steps"]);
  if (c.body.name !== undefined) {
    need(c.body.name.length >= 1 && c.body.name.length <= 40);
    if (S.assistants.some((x) => x !== a && x.name === c.body.name)) fail(409, "conflict", c.lang === "zh" ? "已经有一个助手叫这个名字。" : "Another assistant already has this name.");
    a.name = c.body.name;
  }
  if (c.body.steps !== undefined) {
    need(Array.isArray(c.body.steps) && c.body.steps.every((s) => STEPS.includes(s)));
    a.steps = a.kind === "chat" ? c.body.steps.filter((s) => s === "deep_dive") : c.body.steps;
    for (const k of Object.keys(S.settings.roles)) if (S.settings.roles[k] === a.id && !a.steps.includes(k)) S.settings.roles[k] = null;
  }
  return [200, a];
});
on("DELETE", "/v1/assistants/:id", "manage", (c) => {
  const a = assistantById(c.p.id) ?? fail(404, "not_found");
  if (a.built_in) fail(409, "conflict");
  revokeKeyOf(a); removeAssistant(a); return [204];
});

on("GET", "/oauth/authorize", null, (c) => {
  const id = rid("req", 6); let host = "unknown.example.com";
  try { host = new URL(c.q.get("redirect_uri")).host; } catch { fail(400, "bad_request"); }
  const steps = (c.q.get("scope") ?? "").split(" ").filter((s) => STEPS.includes(s) && s !== "triage");
  S.oauth.set(id, { client_name: c.q.get("client_id") ?? "Client", client_uri: null, redirect_host: host, steps_requested: steps.length ? steps : ["deep_dive"], state: c.q.get("state") ?? "" });
  return [302, null, null, { location: `/authorize?request=${id}` }];
});
const pendingRequest = (id) => { const r = S.oauth.get(id); if (!r || r.decided) fail(410, "gone"); return r; };
on("GET", "/v1/oauth/requests/:id", "manage", (c) => { const r = pendingRequest(c.p.id); return [200, { client_name: r.client_name, client_uri: r.client_uri, redirect_host: r.redirect_host, steps_requested: r.steps_requested }]; });
on("POST", "/v1/oauth/requests/:id/decision", "manage", (c) => {
  const r = pendingRequest(c.p.id), b = c.body; onlyKeys(b, ["allow", "name", "kind", "steps"]); need(typeof b.allow === "boolean");
  if (b.allow) {
    need(typeof b.name === "string" && b.name.length >= 1 && b.name.length <= 40);
    if (S.assistants.some((a) => a.name === b.name)) fail(409, "conflict", c.lang === "zh" ? "已经有一个助手叫这个名字。" : "Another assistant already has this name.");
    const kind = b.kind ?? "scheduled"; need(["scheduled", "chat"].includes(kind));
    const steps = kind === "chat" ? ["deep_dive"] : (b.steps ?? r.steps_requested).filter((s) => r.steps_requested.includes(s));
    S.assistants.push({ id: rid("as", 6), name: b.name, kind, steps, built_in: false, connected_at: ago(0), last_seen_at: null, runs_at: r.redirect_host });
    S.decisions.push({ kind: "oauth", request: c.p.id, allowed: true, name: b.name, assistant_kind: kind, steps });
  } else S.decisions.push({ kind: "oauth", request: c.p.id, allowed: false });
  r.decided = true;
  return [200, { redirect_to: `${c.origin}/__test/oauth-done?allowed=${b.allow ? 1 : 0}&state=${encodeURIComponent(r.state)}` }];
});

// ---------------------------------------------------------------- test hooks
// The account's notes are taken away, the rest as it is: beside the notes a wide screen then has nothing open (web#285).
on("POST", "/__test/no-notes", null, () => { S.notes = []; return [200, { ok: true }]; });
// The table the requests are held against, as it was read from the copy of the contract (web#613): for the test
// that counts what is in it (tests/fake-core-contract.test.ts).
on("GET", "/__test/contract", null, () => [200, CONTRACT]);
on("POST", "/__test/reset", null, (c) => {
  const at = c.body?.now === undefined ? null : Date.parse(c.body.now);
  need(at === null || Number.isFinite(at));
  SHIFT = at === null ? 0 : at - Date.now();
  seed(c.body ?? {}); DELETED = null; return [200, { ok: true }];
});
// An item with a video (#103), made or changed: `state` is its `video_state`, `recognized_text` what was recognized, `body` the author's words.
// `stage: "analysed"` gives it an analysis. Without an `item_id` a new item is made (a Xiaohongshu note, just saved).
on("POST", "/__test/video", null, (c) => {
  const b = c.body ?? {};
  let it = b.item_id ? getItem(b.item_id) : null;
  if (!it) {
    it = { id: rid("it", 6), kind: "link", title: b.title ?? "阳台上的薄荷", site: "www.xiaohongshu.com", url: "https://www.xiaohongshu.com/explore/demo", created_at: ago(2 * 60e3), stage: "saved", content_unavailable: false,
      dispatch_to: null, expiry_days: 30, pinned: false, signal: null, analysis: null, body: null, asset_id: null, digest_day: null, source: "web" };
    S.items.set(it.id, it);
  }
  for (const k of ["body", "recognized_text", "content_unavailable"]) if (k in b) it[k] = b[k];
  if ("state" in b) it.video_state = b.state;
  if (b.stage === "analysed") {
    const a = S.assistants[0];
    it.stage = "analysed"; it.dispatch_to ??= { id: a.id, name: a.name };
    it.analysis = analysis(a, "这是一份刚交回的解读，内容是编的。", "视频 · 约 1 分钟", ["第一条要点。", "第二条要点。"], "good_to_know", null, 0);
  }
  return [200, itemOut(it, true)];
});
// Today's daily digest is written (#44): everything that was not in a digest goes into it, so Today's list is empty and
// the calendar says today has a digest. As the core does when the digest is built.
// What an automatic lookup found for an item (web#358): `items` are given as they are, so a case can hand over an entry no
// core would (an address that is not http or https); `items: null` takes the field away. `rules: false` makes this an
// older core, whose shared rules have no `auto_lookup`; `rules: true` puts them back.
on("POST", "/__test/auto-lookup", null, (c) => {
  const b = c.body ?? {};
  if ("rules" in b) S.noLookupRules = b.rules === false;
  if (b.item_id) {
    const it = getItem(b.item_id);
    need(it);
    if (Array.isArray(b.items)) it.auto_lookup = { items: b.items };
    else delete it.auto_lookup;
  }
  return [200, { ok: true }];
});
on("POST", "/__test/digest-today", null, () => {
  const day = today(), a = S.assistants[0];
  const ids = [...S.items.values()].filter((i) => !i.digest_day).map((i) => { i.digest_day = day; return i.id; });
  S.digests.set(day, { day, read: false, item_ids: ids, saved: ids.length, summary: "今天存入的几条，内容是编的。", question: "明天最想弄明白的一个问题是什么？", assistant: { id: a.id, name: a.name } });
  S.saved.set(day, Math.max(S.saved.get(day) ?? 0, ids.length));
  return [200, { ok: true, items: ids.length }];
});
// A long history of daily digests (#114): the account's digests are replaced by `total` of them, one a day, yesterday back
// `total` days. `unread` is "oldest" (only the oldest is not read), "none" (all read) or "newest". They have no items:
// the panel beside a digest only needs the day and whether it was read. The `GET /v1/digests` requests are counted in
// `/__test/state` (`digest_list_requests`: the `cursor` each one carried), and a reset clears the count.
on("POST", "/__test/digest-history", null, (c) => {
  const total = Number(c.body.total), unread = c.body.unread ?? "oldest", a = S.assistants[0];
  need(Number.isInteger(total) && total >= 0 && total <= 500 && ["oldest", "none", "newest"].includes(unread));
  S.digests = new Map();
  // `days`: which days have one, as how many days ago each is, instead of every day from yesterday back: a history
  // with days between that have no digest (ticket 904). `total` is then the most days ago any may be.
  const only = Array.isArray(c.body.days) ? new Set(c.body.days.map(Number)) : null;
  for (let n = 1; n <= total; n++) {
    if (only && !only.has(n)) continue;
    const day = dayN(n);
    S.digests.set(day, { day, read: !(unread === "oldest" ? n === total : unread === "newest" && n === 1), item_ids: [], saved: 0,
      summary: `编的第 ${n} 份摘要。`, question: "明天最想弄明白的一个问题是什么？", assistant: { id: a.id, name: a.name } });
  }
  S.digestListRequests = [];
  return [200, { ok: true, total }];
});
// A day's digest with many lines (web#350): `count` more items of the rest in the digest of `n` days ago (1 when left
// out). Synthetic, no content.
on("POST", "/__test/digest-more", null, (c) => {
  const n = Number(c.body.n ?? 1), count = Number(c.body.count), d = S.digests.get(dayN(n)), like = S.items.get(`d${n}_r1`);
  need(d && like && Number.isInteger(count) && count >= 0 && count <= 200);
  for (let i = 1; i <= count; i++) {
    const id = `d${n}_more${i}`;
    S.items.set(id, { ...like, id, title: `多出来的第 ${i} 条：一个为了排满这一栏而写得很长很长的标题，长到一行放不下`, url: `https://read.example.com/${id}` });
    d.item_ids.push(id);
  }
  return [200, { ok: true, items: d.item_ids.length }];
});
// A long Today (#116): what is in Today is replaced by `analysed` items with an analysis and `waiting` items without one. With
// `handled: true` the analysed ones are all marked seen (they leave the analyses and wait in "handled"); otherwise none is.
// `unreadable`: that many more whose analysis says only that the content could not be read, each analysed half a second after
// the analysed item of the same number, so that the two kinds alternate at the head of the list and share its first pages.
// Synthetic, no content. The core serves them analysed first (see `GET /v1/items`), so the waiting ones are the last. The
// `GET /v1/items?state=today` requests are counted in `/__test/state` (`item_list_requests`: the `cursor` each one carried);
// this hook and a reset clear the count.
// What became of the last save a device sent (`Device.last_save`, web#224), written as the test says: `device_id` names the
// device (`dev_ext` when left out; one that is not there is made, a save-tier client), `last_save` is the value as the
// core would send it, or null for none, and its `at` is `ago_ms` before now unless it is given. Nothing is checked: a
// value the contract does not know is what some tests are about.
on("POST", "/__test/last-save", null, (c) => {
  const id = c.body.device_id ?? "dev_ext";
  if (!S.devices.has(id)) S.devices.set(id, { id, name: c.body.name ?? "iPhone · 快捷指令", category: "client", client: "shortcut", tier: "save", created_at: ago(DAY), last_used_at: ago(0), notifications: false });
  const d = S.devices.get(id);
  d.last_save = c.body.last_save ? { at: iso(Date.now() - Number(c.body.ago_ms ?? 0)), ...c.body.last_save } : null;
  return [200, deviceOut(d, null)];
});
on("POST", "/__test/today-list", null, (c) => {
  const analysed = Number(c.body.analysed ?? 0), waiting = Number(c.body.waiting ?? 0), unreadable = Number(c.body.unreadable ?? 0), handled = !!c.body.handled, a = S.assistants[0];
  need(Number.isInteger(analysed) && Number.isInteger(waiting) && Number.isInteger(unreadable) && analysed >= 0 && waiting >= 0 && unreadable >= 0 && analysed + waiting + unreadable <= 5000);
  for (const [id, it] of S.items) if (!it.digest_day) S.items.delete(id);
  const pad = (n) => String(n).padStart(4, "0"), H = 3600e3;
  for (let n = 1; n <= analysed; n++) {
    const created = ago(2 * H + n * 1000);
    S.items.set(`it_a${pad(n)}`, { id: `it_a${pad(n)}`, kind: "link", title: `已解读的第 ${n} 条`, site: "synthetic.example", url: `https://synthetic.example/a${n}`, created_at: created, stage: "analysed", content_unavailable: false,
      dispatch_to: { id: a.id, name: a.name }, expiry_days: 30, pinned: false, signal: handled ? "seen" : null, analysis: analysis(a, `编的第 ${n} 条解读。`, "文章 · 约 1000 字", [], "good_to_know", null, 60e3 + n * 1000), body: null, asset_id: null, digest_day: null, source: "web" });
  }
  for (let n = 1; n <= unreadable; n++) {
    const id = `it_u${pad(n)}`;
    S.items.set(id, { id, kind: "link", title: `没读出来的第 ${n} 条`, site: "synthetic.example", url: `https://synthetic.example/u${n}`, created_at: ago(2 * H + n * 1000 + 500), stage: "analysed", content_unavailable: true,
      dispatch_to: { id: a.id, name: a.name }, expiry_days: 30, pinned: false, signal: handled ? "seen" : null,
      analysis: { unavailable: true, summary: SHARED_RULES.content_unavailable[S.user.lang] ?? SHARED_RULES.content_unavailable.zh, assistant: { id: a.id, name: a.name }, created_at: ago(60e3 + n * 1000 + 500) }, body: null, asset_id: null, digest_day: null, source: "web" });
  }
  for (let n = 1; n <= waiting; n++) {
    const id = `it_w${pad(n)}`;
    S.items.set(id, { id, kind: "link", title: `待解读的第 ${n} 条`, site: "synthetic.example", url: `https://synthetic.example/w${n}`, created_at: ago(n * 1000), stage: "triaged", content_unavailable: false,
      dispatch_to: { id: a.id, name: a.name }, expiry_days: 30, pinned: false, signal: null, analysis: null, body: null, asset_id: null, digest_day: null, source: "web" });
  }
  S.queue.clear();
  S.itemListRequests = [];
  S.todayDrift = null;
  return [200, { ok: true, analysed, waiting, unreadable }];
});
// Today as the test writes it (web#245): what is in Today is replaced by `items`, each as given. Of an item: `id` (made
// when left out), `kind` ("link"), `title` (as the core would send it: an item without one is called by its host or its
// kind), `url`, `site` (the address's host when left out), `age_ms` (saved that long ago; 0 when left out), `stage`
// ("analysed" with an analysis, else "triaged"), `content_unavailable`, `video_state`, `expiry_days` (30), `pinned`,
// `signal`, `queued` (in the deep-dive queue), `working` (an assistant holds it now, core#129), `unavailable_reason`
// (sent as given when the key is there, absent when it is not; web#415), and `analysis`: null,
// `{ unavailable: true }`, or `{ verdict, summary }` (`verdict: null` for an analysis without one).
on("POST", "/__test/today-items", null, (c) => {
  const list = c.body.items, a = S.assistants[0], said = { id: a.id, name: a.name };
  need(Array.isArray(list) && list.length <= 500);
  for (const [id, it] of S.items) if (!it.digest_day) S.items.delete(id);
  S.queue.clear();
  const ids = [];
  for (const b of list) {
    const id = b.id ?? rid("it", 6), kind = b.kind ?? "link", age = Number(b.age_ms ?? 0);
    const an = !b.analysis ? null : b.analysis.unavailable
      ? { unavailable: true, summary: SHARED_RULES.content_unavailable[S.user.lang] ?? SHARED_RULES.content_unavailable.zh, assistant: said, created_at: ago(Math.max(0, age - 60e3)) }
      : analysis(a, b.analysis.summary ?? "编的一句概述。", "文章 · 约 1000 字", b.analysis.points ?? ["第一条要点。"], b.analysis.verdict === null ? undefined : b.analysis.verdict ?? "good_to_know", null, Math.max(0, age - 60e3));
    S.items.set(id, { id, kind, title: b.title ?? "", site: b.site !== undefined ? b.site : b.url ? hostOf(b.url) : null, url: b.url ?? null, created_at: ago(age), stage: b.stage ?? (an ? "analysed" : "triaged"),
      content_unavailable: !!b.content_unavailable, video_state: b.video_state ?? null, dispatch_to: said, expiry_days: b.expiry_days ?? 30, pinned: !!b.pinned, signal: b.signal ?? null, analysis: an, working: !!b.working,
      body: kind === "text" ? (b.body ?? b.title ?? "") : null, asset_id: null, digest_day: null, source: "web", ...("unavailable_reason" in b ? { unavailable_reason: b.unavailable_reason } : {}) });
    if (b.queued) S.queue.set(id, { item_id: id, added_at: ago(0), deep_read: "waiting", report: null, went_at: null, fetched_at: null, entry: null });
    ids.push(id);
  }
  S.itemListRequests = [];
  S.todayDrift = null;
  return [200, { ok: true, ids }];
});
// An assistant takes an item, or lets go of it (core#129): `{ id, working }`. The item's `working` in every answer
// follows; an item with an analysis is never said to be worked on.
on("POST", "/__test/item-working", null, (c) => {
  const it = S.items.get(c.body.id);
  need(it && typeof c.body.working === "boolean");
  it.working = c.body.working;
  return [200, { ok: true }];
});
// Arms a shift of Today's list (#116): the next `times` requests for `state=today` that carry `cursor` (`"first"` for the first
// page, else the cursor value, e.g. "500" for the sixth page) are each preceded by the analysis of the first item still waiting
// (never seen), which the core's order then puts first (see `GET /v1/items`). `times: 1` is the counter-example of QA #116 (an
// analysis lands between the fifth and the sixth page); `times` as large as the reads asked for is a list that keeps moving.
// `GET /__test/state` has `item_list_drifts`, how many were applied. The list hook and a reset clear it.
on("POST", "/__test/today-drift", null, (c) => {
  const times = Number(c.body.times ?? 1), cursor = String(c.body.cursor ?? "500");
  need(Number.isInteger(times) && times >= 0);
  S.todayDrift = { cursor, times, done: 0 };
  return [200, { ok: true, cursor, times }];
});
on("POST", "/__test/analyse", null, (c) => {
  const it = c.body.item_id ? getItem(c.body.item_id) : [...S.items.values()].filter((i) => !i.digest_day && i.stage !== "analysed").sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? fail(404, "not_found");
  const a = S.assistants[0];
  it.stage = "analysed"; it.dispatch_to ??= { id: a.id, name: a.name }; it.working = false;
  it.analysis = analysis(a, "这是一份刚交回的解读，内容是编的。", "文章 · 约 1000 字", ["第一条要点。", "第二条要点。"], "good_to_know", null, 0);
  // `unavailable`: the assistant could not read it and says so in one sentence (the built-in
  // assistant after three failed attempts: "content could not be read").
  if (Array.isArray(c.body.points)) it.analysis.points = c.body.points; // `points: []`: the analysis came back without a key point
  if (c.body.unavailable) it.analysis = { unavailable: true, summary: String(c.body.unavailable), assistant: { id: a.id, name: a.name }, created_at: ago(0) };
  return [200, itemOut(it)];
});
// One synthetic item for the rows that have a title and no analysis (spec#42): made in Today, analysed, not marked and not
// in the queue; the test marks it, queues it or has today's digest written. `how` is how it came out. "fetch": nothing of
// it was fetched (`content_unavailable`), and the built-in assistant's analysis says only that. "tries": it was fetched,
// and the analysis was not written in three tries, so the built-in assistant handed it in as not read
// (`analysis.unavailable` alone). "read": it was read. `worth: true` makes the analysis one that is worth a deep dive, so
// that a daily digest lists the item among those: with "read" as usual; with "fetch" the item has `content_unavailable`
// and an analysis that says something. The real core does not make that pair (for an item nothing was fetched of it
// takes only `unavailable: true`, `checkAnalysis`). It is kept here because this fake sorts a digest's lines by the
// verdict, so it is its only way to a line worth a deep dive whose item counts as not read; and it shows that either
// field alone is enough. `title` is the title as the core gives it: an item that has none is named by its kind
// ("你存的网页", core#120).
on("POST", "/__test/unreadable", null, (c) => {
  const b = c.body ?? {}, a = S.assistants[0];
  need(["fetch", "tries", "read"].includes(b.how) && typeof b.title === "string" && b.title !== "" && !(b.worth && b.how === "tries"));
  const id = rid("it", 6), said = { id: a.id, name: a.name };
  const notRead = { unavailable: true, summary: SHARED_RULES.content_unavailable[S.user.lang] ?? SHARED_RULES.content_unavailable.zh, assistant: said, created_at: ago(0) };
  S.items.set(id, { id, kind: "link", title: b.title, site: "synthetic.example", url: `https://synthetic.example/${id}`, created_at: ago(60e3), stage: "analysed", content_unavailable: b.how === "fetch",
    dispatch_to: said, expiry_days: 30, pinned: false, signal: null, body: null, asset_id: null, digest_day: null, source: "web",
    analysis: b.how === "read" || b.worth ? analysis(a, "这是一份编的解读，只为这一条用例。", "文章 · 约 1000 字", ["第一条要点。"], b.worth ? "worth_deep_dive" : "good_to_know", null, 0) : notRead });
  return [200, itemOut(S.items.get(id))];
});
// A core older than `unreadable` (spec#42): `none: true` and neither a queue entry nor a digest line carries the field;
// `none: false` puts it back. A reset puts it back too.
on("POST", "/__test/unreadable-field", null, (c) => { S.noUnreadableField = !!c.body.none; return [200, { ok: true }]; });
// What the dispatch step does when it comes: it gives the item an assistant and a number of
// days, except where the user has set them.
on("POST", "/__test/triage", null, (c) => {
  const it = getItem(c.body.item_id);
  if (it.stage === "saved") {
    const a = assistantById(c.body.assistant_id) ?? assistantById(S.settings.roles.analysis) ?? S.assistants[0];
    if (!it.user_assistant) it.dispatch_to = { id: a.id, name: a.name };
    if (!it.user_set) it.expiry_days = c.body.expiry_days ?? 30;
    it.stage = "triaged";
  }
  return [200, itemOut(it, true)];
});
// Time passes for one item (web#79): it was saved `days` days ago and its term counts from then, so `days_left` can
// reach 0 the way it does when an item's time runs out. In the queue or not is left as it is.
on("POST", "/__test/item-age", null, (c) => {
  const it = getItem(c.body.item_id);
  need(Number.isFinite(c.body.days) && c.body.days >= 0);
  it.created_at = ago(c.body.days * DAY); delete it.term_from;
  return [200, itemOut(it, true)];
});
// A slow core (every /v1 answer waits `ms`), and one answer that fails, to see what the app shows meanwhile.
// Time passes: every download address handed out so far is past its five minutes.
on("POST", "/__test/expire-downloads", null, () => { S.downloadsNotBefore = Date.now() + 1; return [200, { ok: true }]; });
// Fixed keys as a case wants them (spec#66). `switches`: the deployment's, any of the three. `none`: no key at all,
// the seeded extension (a device with the save tier, so a `writer` key) gone too. `keys`: put there in the order given,
// the last one the newest; each `{ name, kind, source?, used_ms?, by?, action?, made_ms?, no_copy?, revoked_ms?, expired? }`
// (`source` other than "key": a device connected earlier, with that client; `used_ms`, `made_ms`, `revoked_ms`: so
// long ago; `no_copy`: made while the copy was off). `activity`: the lines of its record, the newest first, each
// `{ action, client?, ago_ms, count? , item_id?, title? }`: with `count` a merged line of that day whose last call was
// `ago_ms` ago, without it a line of its own (`blocked` and `tried_after_revoke` are merged lines only, so they need
// `count`, and they are lines only: not what a key did last). `revoke`: ids of keys to revoke now. The answer has the ids, in the order
// given. Never a key's text.
function putLines(id, activity) {
  for (let l of [...(activity ?? [])].reverse()) {
    need((KEY_ACTIONS.includes(l.action) || (KEY_REFUSALS.includes(l.action) && l.count >= 1)) && typeof l.ago_ms === "number");
    // A line of its own that is not a deletion says its item's title as the item has it now. So a case that gives
    // such a line a title and no item gets an item of that title for it (in an older digest: not in Today's list);
    // `item_gone` says the item is not there any more, and the line then has no title, whatever was given.
    if (!l.count && l.action !== "delete" && l.title != null && !l.item_id && !l.item_gone) {
      const item_id = rid("it", 6);
      S.items.set(item_id, { id: item_id, kind: "link", title: l.title, site: "example.org", url: `https://example.org/${item_id}`, created_at: ago(l.ago_ms + 60e3), stage: "analysed", content_unavailable: false, dispatch_to: null, expiry_days: 30, pinned: false, signal: null, analysis: null, body: null, asset_id: null, digest_day: dayN(40), source: "web", clip_text: null, attachment_ids: [] });
      l = { ...l, item_id };
    }
    writeLine(id, l.count ? { type: "daily", action: l.action, client: l.client ?? null, day: dayOf(clock() - l.ago_ms), count: l.count, last_at: ago(l.ago_ms) }
      : { type: "single", action: l.action, client: l.client ?? null, at: ago(l.ago_ms), item_id: l.item_id ?? null, title: l.title ?? null });
  }
}
on("POST", "/__test/keys", null, (c) => {
  const b = c.body ?? {};
  for (const name of Object.keys(S.switches)) if (typeof b.switches?.[name] === "boolean") S.switches[name] = b.switches[name];
  if (b.none) { S.assistants = S.assistants.filter((a) => !a.key_id); S.keys = []; S.keyActivity = new Map(); S.revokedDevices = new Map(); for (const d of deviceKeys()) S.devices.delete(d.id); }
  // `limits`: the deployment's numbers the page says (how long a record is kept, after how long an idle device runs out).
  for (const name of ["key_activity_days", "device_idle_days"]) if (Number.isInteger(b.limits?.[name])) S.limits[name] = b.limits[name];
  const ids = [];
  for (const [i, x] of (b.keys ?? []).entries()) {
    need(typeof x.name === "string" && (x.action == null || KEY_ACTIONS.includes(x.action)));
    const used = x.used_ms == null ? null : ago(x.used_ms), made = ago(x.made_ms ?? (b.keys.length - i) * 60e3);
    if (x.source && x.source !== "key") {
      const id = rid("dev");
      S.devices.set(id, { id, name: x.name, category: "client", client: CLIENTS.includes(x.source) ? x.source : undefined, tier: "save", created_at: made, last_used_at: used, notifications: false, key_used_at: used, key_used_by: x.by ?? null, key_action: x.action ?? null, expired: !!x.expired });
      ids.push(id);
      putLines(id, x.activity);
      // Revoked so long ago, while it was listed as a key: its row stays while its record has a line.
      if (x.revoked_ms != null) revokeDeviceKey(S.devices.get(id), ago(x.revoked_ms));
    } else {
      need(Object.keys(KEY_PREFIX).includes(x.kind));
      const { k } = makeKey(x.kind, x.name, { created_at: made, last_used_at: used, last_used_by: x.by ?? null, last_action: x.action ?? null, revoked_at: x.revoked_ms == null ? null : ago(x.revoked_ms) });
      if (x.no_copy || k.revoked_at) k.text = null;
      else if (!k.text) k.text = madeUpKey(k.kind);
      ids.push(k.id);
      putLines(k.id, x.activity);
    }
  }
  // `revoke`: these keys are revoked now, as from another of the user's devices; the page is not told.
  for (const id of b.revoke ?? []) { const k = S.keys.find((x) => x.id === id) ?? fail(404, "not_found"); revokeMadeKey(k); for (const a of S.assistants.filter((x) => x.key_id === k.id)) removeAssistant(a); }
  return [200, { ids, switches: { ...S.switches } }];
});
// The rows of signed-in devices and the assistants connected the old way, for a test.
//   `mine`: so many more sign-ins with the name and the kind of the calling device (the request carries its credential),
//     the oldest `mine_made_ms` ago; `rows`: `{ name, type, count, used_ms, made_ms, expired }`, `count` devices each,
//     last used `used_ms` ago (null: never); `none_else`: every other device with the read or the manage tier goes first.
//   `old`: the assistants that are neither built in nor a key's are these: `{ name, status, seen_ms, runs_at, client_name }`.
// The answer has the ids of the rows, in the order they were given.
on("POST", "/__test/devices", null, (c) => {
  const b = c.body ?? {}, me = c.bearer ? S.devices.get(S.creds.get(c.bearer)) : null;
  if (b.none_else) for (const d of [...S.devices.values()]) if (d !== me && (d.tier === "read" || d.tier === "manage")) S.devices.delete(d.id);
  const put = (name, client, made_ms, used_ms, expired) => { const id = rid("dev"); S.devices.set(id, { id, name, category: "client", client, tier: "manage", created_at: ago(made_ms), last_used_at: used_ms == null ? null : ago(used_ms), notifications: false, expired: !!expired }); };
  if (b.mine) { need(!!me); for (let i = 0; i < b.mine; i++) put(me.name, me.client, (b.mine_made_ms ?? 20 * DAY) - i * 60e3, 2 * DAY + i * 3600e3, false); }
  const ids = [];
  for (const r of b.rows ?? []) {
    need(typeof r.name === "string");
    const type = r.type ?? "web", made = r.made_ms ?? (r.used_ms ?? 0) + 10 * DAY;
    for (let i = 0; i < (r.count ?? 1); i++) put(r.name, type, made - i * 60e3, r.used_ms == null ? null : r.used_ms + i * 3600e3, r.expired);
    ids.push(groupId(type, r.name.trim()));
  }
  if (b.old) {
    S.assistants = S.assistants.filter((a) => a.built_in || a.key_id);
    for (const role of Object.keys(S.settings.roles)) if (!assistantById(S.settings.roles[role])) S.settings.roles[role] = null;
    for (const o of b.old) {
      need(typeof o.name === "string" && ["in_use", "renewal_only", "ended"].includes(o.status ?? "in_use"));
      S.assistants.push({ id: rid("as", 6), name: o.name, kind: o.kind ?? "scheduled", steps: o.kind === "chat" ? ["deep_dive"] : ["analysis", "digest"], built_in: false, connected_at: ago(o.connected_ms ?? (o.seen_ms ?? 0) + 5 * DAY), last_seen_at: o.seen_ms == null ? null : ago(o.seen_ms), runs_at: o.runs_at ?? null, client_name: o.client_name ?? null, status: o.status ?? "in_use" });
    }
  }
  return [200, { ids, assistants: S.assistants.filter((a) => !a.built_in && !a.key_id).map((a) => a.id) }];
});
// Every request of `/v1/` is held that long before it is answered; with `method` and `path` (a pattern, as `fail-next`
// has) only the requests that fit, each one for itself from the moment it comes (web#726: one item's reads are
// slow, and what is written is not).
on("POST", "/__test/delay", null, (c) => { S.delay = Number(c.body.ms) || 0; S.delayOnly = c.body.path ? { method: c.body.method ?? "GET", path: c.body.path } : null; return [200, { ok: true }]; });
// The next request that fits fails: with 500, or as the core refuses when `refused` is given (a 403 of its own, which
// alone says the core did not do what was asked: web#585). It is one that comes after this was set (`after`: how many requests had
// come by then): a request that came earlier and is still held by `/__test/delay` does not use it up when it wakes.
// `always`: every such request from here on, until this is set anew (with a method no request has, to end it) or the fake is
// put back to its seed: for a read that others on the page ask for as well, where "the next one" may be theirs.
// `dropped`: the request gets no answer and its connection is closed, as when the network goes while it waits.
on("POST", "/__test/fail-next", null, (c) => { S.failNext = { method: c.body.method, path: c.body.path, refused: c.body.refused === true, dropped: c.body.dropped === true, always: c.body.always === true, after: ARRIVED }; return [200, { ok: true }]; });
on("POST", "/__test/device-code", null, (c) => {
  const made = newDeviceCode(c.body, c.origin);
  // `expired`: a code that is past its ten minutes when the page is opened.
  if (c.body.expired) S.codes.get(normCode(made[1].code)).expires = Date.now() - 1;
  return made;
});
// spec#44. `clock`: the fake's clock for the ten minutes is moved on by `ms` (a reset puts it back). `refuse-type`: `POST
// /v1/assets` answers 415 for this content type too (null: no longer). `attachments`: the item gets `count` made-up pictures,
// so that the next one meets `full`, and so that the item's page has pictures to show; `sizes` ([[width, height], …]) gives
// the pictures those sizes in turn, for a page that must be seen with a picture of one shape (a phone's screenshot).
on("POST", "/__test/clock", null, (c) => { S.skew += Number(c.body.ms) || 0; return [200, { skew_ms: S.skew }]; });
on("POST", "/__test/refuse-type", null, (c) => { S.refusedType = c.body.content_type ?? null; return [200, { ok: true }]; });
// A made-up picture as a PNG file: two colours meeting on a slant inside a dark rim, so that nine of them are told apart at
// a glance and a cut of one shows. The sizes go round wide, tall and square, unless the test names its own.
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pngChunk = (type, data) => { const len = Buffer.alloc(4), sum = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, sum]); };
const PICTURE_SIZES = [[480, 320], [300, 450], [360, 360]];
const PICTURE_COLOURS = [[0x2f, 0x6f, 0xb5], [0xc9, 0x5a, 0x3a], [0x3c, 0x8c, 0x5a], [0x8a, 0x5a, 0xb0], [0xd0, 0x9a, 0x2a], [0x2a, 0x9a, 0xa6], [0xb0, 0x4a, 0x7a], [0x5a, 0x6a, 0x7a], [0x7a, 0x9a, 0x2a]];
function madeUpPicture(i, sizes = PICTURE_SIZES) {
  const [w, h] = sizes[i % sizes.length], rim = Math.max(2, Math.round(Math.min(w, h) / 40)), dark = [0x20, 0x20, 0x20], a = PICTURE_COLOURS[i % PICTURE_COLOURS.length], b = a.map((v) => Math.round(v + (255 - v) * 0.7));
  const rows = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0, o = 0; y < h; y++) { rows[o++] = 0; for (let x = 0; x < w; x++) { const c = x < rim || y < rim || x >= w - rim || y >= h - rim ? dark : x / w + y / h < 1 ? a : b; rows[o++] = c[0]; rows[o++] = c[1]; rows[o++] = c[2]; } }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk("IHDR", head), pngChunk("IDAT", zlib.deflateSync(rows)), pngChunk("IEND", Buffer.alloc(0))]);
}
on("POST", "/__test/attachments", null, (c) => {
  const it = getItem(c.body.item_id), count = Number(c.body.count), missing = c.body.missing ?? [], sizes = c.body.sizes;
  need(Number.isInteger(count) && count >= 0 && count <= LIMITS.item_attachments_max);
  need(Array.isArray(missing) && missing.every((n) => Number.isInteger(n) && n >= 1 && n <= count));
  need(sizes === undefined || (Array.isArray(sizes) && sizes.length > 0 && sizes.every((wh) => Array.isArray(wh) && wh.length === 2 && wh.every((n) => Number.isInteger(n) && n >= 1 && n <= 4096))));
  // Each is a stored picture that `GET /v1/assets/{id}` hands out like any other (web#268). `missing` names, counting from
  // 1, the ones whose file is no longer there: the item still lists the id, and the core answers 404 for it.
  it.attachment_ids = Array.from({ length: count }, (_, i) => {
    const id = `as_made_up_${i + 1}`;
    if (missing.includes(i + 1)) S.assets.delete(id);
    else {
      const data = madeUpPicture(i, sizes);
      S.assets.set(id, { id, sha256: crypto.createHash("sha256").update(data).digest("hex"), bytes: data.length, content_type: "image/png", sig: crypto.randomBytes(12).toString("hex"), expires: Date.now() + 10 * 60e3, data, stored: true, over_quota: false });
    }
    return id;
  });
  return [200, { attachment_ids: it.attachment_ids }];
});
on("POST", "/__test/storage", null, (c) => { S.storage = c.body.none ? null : { used_bytes: Number(c.body.used_bytes), quota_bytes: Number(c.body.quota_bytes ?? 1073741824) }; return [200, { ok: true }]; });
on("POST", "/__test/set-tier", "save", (c) => { need(TIERS.includes(c.body.tier)); c.device.tier = c.body.tier; return [200, deviceOut(c.device, c.device)]; });
// The number a notification sent now would carry for each of the two kinds that have a group on Today: `count` of a push for
// several items, `all.count` beside a push for one. Counted the way the core counts it, in one pass over everything that is
// kept, with the contract's definition, and never over a page of a list: in Today (in no daily digest yet), analysed, not
// marked, not in the deep-dive queue; `analysis`: the analysis says something; `unreadable`: it says only that the content
// could not be read. Whether the item was opened is not looked at.
function pushCounts() {
  const open = [...S.items.values()].filter((i) => !i.digest_day && i.analysis && !i.signal && !inQueue(i.id));
  return { analysis: open.filter((i) => !i.analysis.unavailable).length, unreadable: open.filter((i) => i.analysis.unavailable).length };
}
on("GET", "/__test/state", null, () => [200, {
  push_counts: pushCounts(),
  counts: { items: S.items.size, today: [...S.items.values()].filter((i) => !i.digest_day).length, notes: S.notes.length, queue: S.queue.size, devices: S.devices.size, assistants: S.assistants.length, digests: S.digests.size, assets: [...S.assets.values()].filter((a) => a.stored).length },
  feedback: S.feedback ?? [], last_saved: S.lastSaved, pushes: S.pushes, decisions: S.decisions, settings: { ...S.settings, calendar_secret: undefined }, user: S.user, email: S.email,
  deleted_account: DELETED, digest_list_requests: S.digestListRequests, item_list_requests: S.itemListRequests, item_list_drifts: S.todayDrift?.done ?? 0,
  // spec#44: how many times a copied text was sent (never the text), and how many fingerprints are remembered.
  // Fixed keys: how many times a key's text was handed out by `copyKey` (never the text), and how many keys there are.
  stale_revokes: S.staleRevokes ?? [],
  key_copies: S.keyCopies ?? 0, keys: S.keys.length, keys_working: S.keys.filter((k) => !k.revoked_at).length, keys_revoked: S.keysRevoked ?? 0, key_lines: [...S.keyActivity.values()].reduce((n, l) => n + l.length, 0),
  clip_texts_received: S.clipTexts, clip_keys_remembered: S.clipSeen.size,
  thread_requests: S.threadRequests, thread_turns: Object.fromEntries([...S.threads].map(([id, ts]) => [id, ts.length])),
}]);
on("GET", "/__test/oauth-done", null, (c) => [200, `<!doctype html><meta charset="utf-8"><title>oauth-done</title><p id="done">oauth-done allowed=${c.q.get("allowed") === "1" ? 1 : 0}</p>`, "text/html; charset=utf-8"]);
on("POST", "/share", null, () => [303, null, null, { location: "/share" }]);

// ---------------------------------------------------------------- server
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2", ".map": "application/json" };
function serveStatic(pathname, res) {
  let file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
  if (!file.startsWith(DIST)) file = DIST;
  // As the core's server does: `/save` is answered with `save.html` when the package has one.
  if (!path.extname(pathname) && pathname !== "/" && fs.existsSync(`${file}.html`)) file = `${file}.html`;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (path.extname(pathname)) return send(res, 404, "Not found", "text/plain; charset=utf-8");
    file = path.join(DIST, "index.html");
    if (!fs.existsSync(file)) return send(res, 404, "dist/ is missing. Run `npm run build`.", "text/plain; charset=utf-8");
  }
  const headers = { "cache-control": "no-cache" };
  if (path.basename(file) === "sw.js") headers["service-worker-allowed"] = "/";
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] ?? "application/octet-stream", headers);
}
function send(res, status, body, type, headers = {}) {
  if (body === undefined || body === null) { res.writeHead(status, headers); return res.end(); }
  const data = Buffer.isBuffer(body) ? body : typeof body === "string" ? Buffer.from(body) : Buffer.from(JSON.stringify(body));
  res.writeHead(status, { "content-type": type ?? "application/json; charset=utf-8", "content-length": data.length, "cache-control": "no-store", ...headers });
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve, reject) => { const chunks = []; req.on("data", (d) => chunks.push(d)); req.on("end", () => resolve(Buffer.concat(chunks))); req.on("error", reject); });
}

seed();
const server = http.createServer(async (req, res) => {
  // Which request this is among all that came, and which seed it came under (see `fail-next` and the wait below).
  const order = ++ARRIVED, seeds = SEEDS;
  const url = new URL(req.url, `http://${req.headers.host ?? "127.0.0.1"}`);
  const lang = /^\s*en/i.test(req.headers["accept-language"] ?? "") ? "en" : "zh";
  try {
    const hit = routes.map((r) => ({ r, m: r.method === req.method && url.pathname.match(r.re) })).find((x) => x.m);
    if (!hit) {
      const api = /^\/(v1|oauth|mcp|c|__test|\.well-known)(\/|$)/.test(url.pathname);
      if (api || req.method !== "GET") return send(res, 404, { error: { code: "not_found", message: ERRORS.not_found[lang === "zh" ? 0 : 1] } });
      return serveStatic(url.pathname, res);
    }
    const raw = await readBody(req);
    const bearer = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null;
    // As the core, which says it to a device and to no other credential (`DEVICE_MAY_NOT`).
    const deviceMayNot = () => fail(403, "forbidden", DEVICE_MAY_NOT[lang === "zh" ? 0 : 1]);
    if (url.pathname.startsWith("/v1/")) {
      if (S.delay && (!S.delayOnly || (S.delayOnly.method === req.method && new RegExp(S.delayOnly.path).test(url.pathname)))) await new Promise((r) => setTimeout(r, S.delay));
      // Held while the fake was put back to its seed (`/__test/reset`): it belongs to a case that is over. Its
      // connection is cut, and it reads nothing of the case that runs now, not `fail-next` and not the account.
      if (seeds !== SEEDS) { res.destroy(); return; }
      const f = S.failNext;
      if (f && order > f.after && f.method === req.method && new RegExp(f.path).test(url.pathname)) {
        if (!f.always) S.failNext = null;
        // `dropped`: no answer at all, the connection is closed (web#828: "no connection" while the page waits).
        // With `always`, so that the request a browser sends again by itself on another connection gets none either.
        if (f.dropped) { req.socket.destroy(); return; }
        // Refused as the core refuses a device before anything is done: its tier is not enough, said in the
        // device's sentence. A request that carries no device's credential gets the one of the code.
        if (f.refused) { if (bearer && S.devices.get(S.creds.get(bearer))) deviceMayNot(); fail(403, "forbidden"); }
        fail(500, "server_error");
      }
    }
    // A body that cannot be read, or a part of the address that cannot be decoded, is said once the caller is let
    // in, as the core says it (`heldAgainstContract`).
    let body = {}, malformed = false, badPercent = false;
    if (raw.length && /json/.test(req.headers["content-type"] ?? "")) { try { body = JSON.parse(raw.toString("utf8")); } catch { malformed = !KEY_PATH.test(url.pathname); } }
    const part = (text) => { try { return decodeURIComponent(text); } catch { badPercent = true; return text; } };
    const c = { req, q: url.searchParams, path: url.pathname, origin: url.origin, lang, body, raw, bearer, device: null, p: Object.fromEntries(hit.r.keys.map((k, i) => [k, part(hit.m[i + 1])])) };
    c.badPercent = badPercent;
    if (hit.r.tier && hit.r.tier !== "poll") {
      const d = bearer && S.devices.get(S.creds.get(bearer));
      if (!d) fail(401, "unauthorized");
      if (rank(d.tier) < rank(hit.r.tier)) deviceMayNot();
      d.last_used_at = ago(0); c.device = d;
    }
    heldAgainstContract(c, hit.r.pattern, malformed);
    // A handler may hold its request (a question of a conversation waits for its answer).
    const answer = await hit.r.handler(c);
    // Nothing to send: the handler closed the connection itself (a request cut on its way back).
    if (!answer) return;
    const [status, out, type, headers] = answer;
    send(res, status, out, type, headers);
  } catch (e) {
    // Under `/v1/keys` a code with no sentence of its own has the core's (`KEY_ERRORS`).
    if (e instanceof HttpError) return send(res, e.status, { error: { code: e.code, message: e.text ?? ((KEY_PATH.test(url.pathname) && KEY_ERRORS[e.code]) || ERRORS[e.code] || ERRORS.server_error)[lang === "zh" ? 0 : 1] } }, undefined, e.headers);
    console.error(e);
    send(res, 500, { error: { code: "server_error", message: ERRORS.server_error[lang === "zh" ? 0 : 1] } });
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`fake core on http://127.0.0.1:${PORT} (sign-in code ${LOGIN_CODE})`));
