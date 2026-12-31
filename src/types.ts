// Shapes from contract/openapi.yaml. Only what the screens use.
export type Lang = "zh" | "en";
export type Tier = "save" | "read" | "manage";
export type Step = "triage" | "analysis" | "digest" | "deep_read" | "deep_dive";
export type AssistantKind = "scheduled" | "chat";
export type ClientKind = "web" | "phone" | "extension" | "shortcut" | "share" | "menubar" | "eink";
export type ItemKind = "link" | "text" | "image" | "file";
export type Verdict = "worth_deep_dive" | "good_to_know" | "skippable";
export type Signal = "not_interested" | "seen";
export type LangText = Record<Lang, string>;

/** The sentences about an item's video, by `video_state`, and the label and note that go with the recognized text. `too_long` holds `{minutes}`. */
export interface VideoRules {
  reading: LangText;
  no_speech: LangText;
  too_long: LangText;
  unavailable: LangText;
  recognized_text_label: LangText;
  recognized_text_note: LangText;
}
export type VideoState = "reading" | "recognized" | "no_speech" | "too_long" | "unavailable";

/** What goes with an item's `auto_lookup`: the title of the block and the sentence under it. */
export interface AutoLookupRules {
  label: LangText;
  note: LangText;
}
/** One entry an automatic lookup found. Only `url` is always there. `kind` and `confidence` are never shown. */
export interface AutoLookupEntry {
  url: string;
  kind?: string;
  title?: string;
  source?: string;
  reason?: string;
  confidence?: number | null;
  summary?: string;
}

export interface SharedRules {
  secret_like: { max_length_checked: number; patterns: { name: string; regex: string; flags?: string }[] };
  save_messages: Record<string, LangText>;
  verdicts: Record<Verdict, LangText>;
  content_unavailable: LangText;
  /** What an item says about its video (#103). Absent from a core that does not read videos. */
  video?: VideoRules;
  /** The words for what an automatic lookup found (web#358). Absent from an older core: the block is then not shown at all. */
  auto_lookup?: AutoLookupRules;
  notifications: Record<string, LangText>;
  opening_line: LangText;
}
export interface Meta {
  contract_version: string;
  limits: Record<string, number | number[]>;
  shared_rules: SharedRules;
}

export interface User { id: string; timezone: string; lang?: Lang }
export interface Device {
  id: string;
  name: string;
  category: "client" | "assistant";
  client?: ClientKind;
  tier?: Tier;
  steps?: Step[];
  created_at: string;
  last_used_at?: string | null;
  notifications?: boolean;
  this_device?: boolean;
  /**
   * The most characters this entry's name may have, as the core says it for each entry (web#551; the contract has it
   * required). Absent from a core older than that. No field on a page renames an entry of this list now: keys are
   * renamed in "Your keys" (`nameMaxOf`), signed-in devices by their row (`renameDeviceGroup`).
   */
  name_max?: number;
  /** The key this entry stands for, where it stands for one: the assistant of an `analyzer` key, a `writer` key, a device with the save tier. Null for an entry that is not a key; absent from an older core. */
  key_id?: string | null;
  /** What became of the last save this device sent (spec#43); null when there was none, absent from a core without it. */
  last_save?: LastSave | null;
}
/** `result`, `kind` and `reason` are strings: values will be added to all three, and one this page does not know must not fail. */
export interface LastSave { at: string; result: string; kind: string; item_id?: string; reason?: string }
// ---- fixed keys (spec#66, techspec §12)
export type KeyKind = "writer" | "analyzer";
/** What was done with a key. More values may be added: a line whose action this page has no words for is left out. */
export type KeyAction = "read" | "analyze" | "save" | "mark" | "edit" | "clear_thread" | "attach" | "delete" | "copy" | "blocked" | "tried_after_revoke";
/** One key, as the core lists it. Never the text of the key. */
export interface Key {
  id: string;
  name: string;
  kind: KeyKind;
  /** What stands in place of the key on a page: its first characters and its last four, `…` between. */
  masked: string;
  /** `key`: made here. Anything else: the kind of client of a device connected earlier, which is a `writer` key. */
  source: string;
  created_at: string;
  last_used_at: string | null;
  last_used_by: string | null;
  /** A string: actions will be added, and one this page does not know must not fail. */
  last_action: string | null;
  can_copy: boolean;
  assistant_id?: string | null;
  expired: boolean;
  revoked_at: string | null;
}
/** What holds in this deployment for each of the three switches. */
export interface KeySwitches { key_copy: boolean; analyzer_key_delete: boolean; key_delete_keeps_title: boolean }
export interface KeyList { keys: Key[]; switches: KeySwitches }
/** The answer to making a key: `key`, its text, only when the core keeps no copy of it (the copy is switched off). */
export type KeyMade = Key & { key?: string };
/**
 * One line of the record of a key's use. `daily`: reading or working, merged for a day, an action and a caller.
 * `single`: a change, or a copy of the key, each a line of its own. Nothing of an item but its id and its title.
 */
export type KeyLine =
  | { id: string; type: "daily"; action: KeyAction; client: string | null; day: string; count: number; last_at: string }
  | { id: string; type: "single"; action: KeyAction; client: string | null; at: string; item_id: string | null; title: string | null };

export interface DeviceGrant { credential: string; device: Device; user: User }

export interface Signature { id: string; name: string; submitted_by_user?: boolean }
export interface Analysis {
  unavailable: boolean;
  summary?: string;
  key_fact?: string;
  points?: string[];
  verdict?: Verdict;
  related_hint?: string | null;
  assistant: Signature;
  created_at?: string;
}
export interface Item {
  id: string;
  kind: ItemKind;
  title: string;
  site?: string | null;
  url?: string | null;
  created_at: string;
  stage: "saved" | "triaged" | "analysed";
  content_unavailable?: boolean;
  /**
   * Why the content could not be had, where the core knows it (`Item.unavailable_reason` of the contract): only on an
   * item with `content_unavailable`. A string, not the four values: more may come, and one this page does not know is
   * read as no reason given (`reasonOf`, src/unavailable-reason.ts). Null or absent: no reason (and an older core).
   */
  unavailable_reason?: string | null;
  /** What became of the item's video; null or absent when it has none. `reading`: the analysis waits for it. */
  video_state?: VideoState | null;
  dispatch_to?: { id: string; name: string } | null;
  days_left?: number | null;
  pinned?: boolean;
  signal?: Signal | null;
  in_queue?: boolean;
  analysis?: Analysis | null;
  /** An assistant holds the item at this moment (core#129). Absent from a core older than the field: read as false. */
  working?: boolean;
  /**
   * The pictures of a link or a text: those saved with it, then those added after, in that order. Each is read with
   * `GET /v1/assets/{id}`. Not the item's own file (`asset_id`). Absent from a core older than the field: read as none.
   */
  attachment_ids?: string[];
}
export interface ItemDetail extends Item {
  body?: string | null;
  /** What was recognized from the sound of the video. Not the author's words, and it may hold mistakes: shown apart from `body`, with the note. */
  recognized_text?: string | null;
  /** What an automatic lookup found for a post that says little about itself. Not the item's content: shown apart from `body` and `recognized_text`. */
  auto_lookup?: { items: AutoLookupEntry[] } | null;
  asset_id?: string | null;
  tags?: string[];
  expiry_days?: number | null;
  /** When the item is deleted as things stand; null when it is kept without expiry. */
  expires_at?: string | null;
  retention_set_by?: "user" | "triage" | "default";
  assistant_set_by?: "user" | "triage" | "default";
  /**
   * Whether the conversation about an item is on in this core. Absent on an older core: read as false. Whether a question
   * can be asked about this very item now is `unavailable` of its conversation.
   */
  can_chat?: boolean;
}
/** What the built-in assistant answered to one question of a conversation about an item. */
export interface ThreadAnswer {
  answer: string;
  assistant: Signature;
  /** What the assistant was given besides the item's own text. All of it is the asking user's. */
  read: { analysis: boolean; deep_read: boolean; rules: boolean; preference: boolean; notes: { id: string; title: string }[] };
  left_today: number;
}
/** One question of the conversation the core keeps about an item, and what came of it. */
export interface ThreadTurn {
  id: string;
  question: string;
  /** Which asking of this question this is: 1, and one more each time it is asked again. */
  attempt: number;
  status: "pending" | "answered" | "failed" | "stopped";
  answer: ThreadAnswer | null;
  /** The core's one sentence on why there is no answer, for a `failed` turn. Shown as it is. */
  failure: string | null;
  /** The note this answer was kept as. */
  note_id: string | null;
}
/** The conversation the user has had about one item with the built-in assistant, as the core keeps it. */
export interface ItemThread {
  title: string;
  site: string | null;
  url: string | null;
  /** Why no question can be asked now; null when one can. */
  unavailable: "off" | "analysis" | "assistant" | null;
  original_available: boolean;
  turns: ThreadTurn[];
}
export interface SaveResult {
  status: "saved" | "duplicate";
  item_id?: string;
  message_key: string;
  message: string;
  image_stored?: boolean;
}

export interface DigestWorth {
  item_id: string;
  title?: string;
  /** The name of the site the item came from, never its address. Null or missing: no source, the item is gone, or a core older than the field. */
  site?: string | null;
  line: string;
  verdict?: Verdict;
  available?: boolean;
  in_queue?: boolean;
  /** The item could not be read (`unreadable.ts`). A core older than the field does not send it, and a line whose item is gone never has it. */
  unreadable?: boolean;
}
export interface DigestRest {
  item_id: string;
  title: string;
  /** As on a line worth a deep dive. */
  site?: string | null;
  signal?: string | null;
  in_queue?: boolean;
  available?: boolean;
  can_restore?: boolean;
  /** As on a line worth a deep dive. */
  unreadable?: boolean;
}
export interface Digest {
  day: string;
  read: boolean;
  counts?: { saved?: number; worth?: number };
  summary: string;
  worth: DigestWorth[];
  rest: DigestRest[];
  question: string;
  assistant: Signature;
  previous_day?: string | null;
  next_day?: string | null;
}

export interface DeepReadReport { read: string; found: string; questions: string[]; assistant?: Signature }
export interface QueueEntry {
  item_id: string;
  title: string;
  added_at: string;
  deep_read: "waiting" | "reading" | "ready" | "none";
  report?: DeepReadReport | null;
  went_at?: string | null;
  fetched_at?: string | null;
  entry?: string | null;
  /** The item could not be read, as it is now (`unreadable.ts`). A core older than the field does not send it. */
  unreadable?: boolean;
}
export interface DeepDiveEntry {
  assistant: Signature;
  opening_line: string;
  open_url?: string | null;
  entry?: string | null;
}

/**
 * `item_id`: the item the note came out of, `null` for a note that came out of none. Always there (the contract's `NoteSummary`).
 * `question`: the question the note was kept from, for an answer of the item's conversation kept as a note; null or absent
 * for every other note, and absent on an older core.
 */
export interface NoteSummary { id: string; title: string; excerpt?: string; created_at: string; item_id: string | null; question?: string | null }
export interface Note {
  id: string;
  title: string;
  body: string;
  created_at: string;
  assistant: Signature;
  origin?: { item_id?: string | null; item_title?: string; item_url?: string | null; digest_day?: string | null } | null;
  sources?: { title?: string; url?: string | null }[];
  asset_ids?: string[];
}

export type AssistantState = "working" | "recent" | "quiet" | "never";
export interface Status {
  assistants: { id: string; name: string; state: AssistantState; last_seen_at?: string | null }[];
  saved_today: number;
  waiting: number;
  oldest_waiting_deleted_on?: string | null;
  no_digest_reason?: "not_yet_time" | "nothing_analysed" | "no_assistant" | "waiting_for_assistant" | null;
}

export type DayMark = "empty" | "saved" | "digest_unread" | "digest_read" | "note" | "future";
export interface Calendar {
  month: string;
  today?: string;
  days: { day: string; mark: DayMark; has_digest?: boolean }[];
  counts: { saved: number; digests: number; read: number; notes: number };
  previous_month?: string | null;
  next_month?: string | null;
}

export interface Assistant {
  id: string;
  name: string;
  kind: AssistantKind;
  steps: Step[];
  built_in: boolean;
  connected_at?: string | null;
  last_seen_at?: string | null;
  runs_at?: string | null;
  /** The `analyzer` key it stands for, when it stands for one; absent from a core before fixed keys. */
  key_id?: string | null;
  /** The name its own side gave when it connected. */
  client_name?: string | null;
  /** Whether it can still come: it holds access now, it can renew its access on its own, or it can do neither. */
  status?: AssistantStatus;
}
export type AssistantStatus = "in_use" | "renewal_only" | "ended";
/** One row of signed-in devices: those of one kind and one name together (contract §12, `listDeviceGroups`). */
export interface DeviceGroup {
  id: string;
  name: string;
  type: string;
  created_at: string;
  last_used_at: string | null;
  this_device: boolean;
  group_count: number;
  stale: boolean;
  expired: boolean;
}
/** One assistant's row of `GET /v1/usage`: what it used in the days asked for. */
export interface AssistantUsage {
  assistant_id: string;
  name: string;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  items: number;
  self_reported: boolean;
}
export type Role = "analysis" | "digest" | "deep_read" | "deep_dive";
export interface Settings {
  rules: string;
  expiry_options: number[];
  notify: boolean;
  timezone: string;
  lang: Lang;
  /** Off: an analysis follows the language of the item itself. On: new analyses and daily digests use `lang`. */
  always_my_language: boolean;
  /** The account's email. Only the manage tier gets it. */
  email?: string;
  roles: Partial<Record<Role, string | null>>;
  calendar_image: { enabled: boolean; url?: string | null };
  /** Bytes of files the account's storage counts, and how many it may hold (core#97). A core older than the field sends none. */
  storage?: { used_bytes: number; quota_bytes: number };
}
export interface SettingsChange {
  rules?: string;
  expiry_options?: number[];
  notify?: boolean;
  timezone?: string;
  lang?: Lang;
  always_my_language?: boolean;
  roles?: Partial<Record<Role, string | null>>;
  calendar_image_enabled?: boolean;
}

export interface DeviceCode { code: string; poll_secret: string; expires_at: string; approve_url: string }
export interface DeviceCodePoll { status: "pending" | "approved" | "denied"; grant?: DeviceGrant }
export interface DeviceCodeRequest { device_name: string; client: ClientKind; requested_tier: Tier; expires_at: string }
export interface AuthorizationRequest {
  client_name: string;
  client_uri?: string | null;
  redirect_host: string;
  steps_requested: Step[];
}

/** One day of `GET /v1/stats`: what happened that day, as numbers. */
export interface DayCounts { day: string; saved: number; analysed: number; digests: number; notes: number }

/** `GET /v1/export`: everything of the account that lasts. Only what the web app reads is typed. */
export interface ExportDoc {
  version: number;
  exported_at: string;
  account: { id: string; email: string; created_at: string };
  notes: Note[];
  [more: string]: unknown;
}
