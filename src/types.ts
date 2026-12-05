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

export interface SharedRules {
  secret_like: { max_length_checked: number; patterns: { name: string; regex: string; flags?: string }[] };
  save_messages: Record<string, LangText>;
  verdicts: Record<Verdict, LangText>;
  content_unavailable: LangText;
  /** What an item says about its video (#103). Absent from a core that does not read videos. */
  video?: VideoRules;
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
}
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
  /** What became of the item's video; null or absent when it has none. `reading`: the analysis waits for it. */
  video_state?: VideoState | null;
  dispatch_to?: { id: string; name: string } | null;
  days_left?: number | null;
  pinned?: boolean;
  signal?: Signal | null;
  in_queue?: boolean;
  analysis?: Analysis | null;
}
export interface ItemDetail extends Item {
  body?: string | null;
  /** What was recognized from the sound of the video. Not the author's words, and it may hold mistakes: shown apart from `body`, with the note. */
  recognized_text?: string | null;
  asset_id?: string | null;
  tags?: string[];
  expiry_days?: number | null;
  /** When the item is deleted as things stand; null when it is kept without expiry. */
  expires_at?: string | null;
  retention_set_by?: "user" | "triage" | "default";
  assistant_set_by?: "user" | "triage" | "default";
  /** Whether the built-in assistant can be asked about the item now. Absent on an older core: no. */
  can_ask?: boolean;
  /**
   * Whether the item has what a conversation the core keeps needs: a usable analysis, or something to read. Absent on a core
   * from before that conversation: there is only the first version's asking, when `can_ask` is true.
   */
  can_chat?: boolean;
}
/** One earlier turn of a conversation about an item, as the client keeps it and sends it back. */
export interface AskTurn {
  role: "user" | "assistant";
  text: string;
}
export interface AskAnswer {
  answer: string;
  assistant: { id: string; name: string };
  /** What the assistant was given besides the item's own text. All of it is the asking user's. */
  read: { analysis: boolean; deep_read: boolean; rules: boolean; preference: boolean; notes: { id: string; title: string }[] };
  left_today: number;
}
/** One question of a conversation the core keeps, and what came of it. */
export interface ThreadTurn {
  id: string;
  question: string;
  /** Which asking of this question this is: 1, and one more each time it is asked again. */
  attempt: number;
  status: "pending" | "answered" | "failed" | "stopped";
  answer: AskAnswer | null;
  /** One sentence on why there is no answer, for a `failed` turn. */
  failure: string | null;
  /** The note this answer was kept as. */
  note_id: string | null;
}
/** The conversation the user has had about one item with one assistant, as the core keeps it. */
export interface ItemThread {
  title: string;
  site: string | null;
  url: string | null;
  /** Whom this conversation is with. */
  assistant: { id: string; name: string };
  original_available: boolean;
  /** Why no question can be asked now; null when one can. */
  unavailable: "analysis" | "assistant" | null;
  turns: ThreadTurn[];
}
/**
 * Which conversation a document is written from: with `turns`, the one this page holds; without, the one the core keeps
 * for the item and the assistant. `assistant` is the assistant that answered (absent: the built-in one, or the one last asked).
 */
export interface DocumentRequest {
  turns?: AskTurn[];
  assistant?: string;
}
/** A conversation about an item as one Markdown file. The core keeps none of it. */
export interface ItemDocument {
  /** The item's title, to name the file by. */
  title: string;
  /** The whole file. */
  markdown: string;
  assistant: { id: string; name: string };
  left_today: number;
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
  line: string;
  verdict?: Verdict;
  available?: boolean;
  in_queue?: boolean;
}
export interface DigestRest {
  item_id: string;
  title: string;
  signal?: string | null;
  in_queue?: boolean;
  available?: boolean;
  can_restore?: boolean;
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
}
export interface DeepDiveEntry {
  assistant: Signature;
  opening_line: string;
  open_url?: string | null;
  entry?: string | null;
}

export interface NoteSummary { id: string; title: string; excerpt?: string; created_at: string }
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
  /**
   * What the user asks of an assistant they made in the product. Null or absent for every other assistant: that is how a
   * made one is told apart. A made assistant is no connection, has no steps, and only answers questions about an item.
   */
  instructions?: string | null;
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
