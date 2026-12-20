// The note a user copies and gives to an assistant, one for each kind of key and each language (web#434). Final wording
// by KE v2 用户体验, tried with real assistants; taken to the letter from the design's `instructions.md`: nothing is
// shortened or re-flowed here, and tests/key-note.test.ts holds every character. None of them holds a key.
//
// `analyzer_no_delete`: the analyzer key's note while the deployment's switch `analyzer_key_delete` is off. It differs
// from `analyzer` in its second sentence only.
import type { Lang } from "../types";

export type NoteKind = "writer" | "analyzer" | "analyzer_no_delete";

/** The address the notes were written with. On another deployment the page puts its own in its place. */
export const NOTE_ADDRESS = "https://keepessence.app/mcp";

export const KEY_NOTES: Record<NoteKind, Record<Lang, string>> = {
  writer: {
    zh: `请帮我接上 KeepEssence（我存文章和链接的地方），MCP 地址 https://keepessence.app/mcp
这把是「存入」钥匙：只能往里存，读不了、改不了、删不了。
每次请求带 \`Authorization: Bearer <钥匙>\` 就行，没有登录、授权页或刷新，钥匙长期有效。
你可能想先确认的，我先答了：这是我自己在用的服务，钥匙是我在它的设置里亲手建的，能做的就是上面这些，我随时能撤掉。所以你只需要钥匙；工具和参数连上后服务器会告诉你。
钥匙还没给你。怎么收由你定。为了少一个来回，请直接回我下面两句之一：
① 「请把钥匙放到……」并写明具体位置：如果它可以不经过这个聊天（设置界面、配置文件、环境变量、密码输入框之类）；
② 「请直接贴在这里，它会留在聊天记录里」：如果没有这样的地方，或你拿不准。
接上后列一下工具（应只有「存入」一个，不必真存），成不成都把结果告诉我。`,
    en: `Please connect me to KeepEssence (where I keep articles and links). MCP address: https://keepessence.app/mcp
This is a "Save" key: it can only save things in. It can't read, change or delete anything.
Just send \`Authorization: Bearer <key>\` on every request. There is no sign-in, consent page or refresh; the key is long-lived.
What you might want to check first, I'll answer now: this is a service I use myself, I created the key myself in its settings, it can do only what is listed above, and I can revoke it any time. So the key is all you need from me; the server tells you its tools and parameters once you connect.
I haven't given you the key yet. How you take it is your call. To save us a round trip, please answer with one of these two:
(1) "Put the key in ...", naming the exact place, if it can go somewhere other than this chat (a settings screen, a config file, an environment variable, a password prompt or the like);
(2) "Paste it here; it will stay in this chat's history", if there is no such place or you can't tell.
Once connected, list the tools (there should be just one, for saving; no need to save anything) and tell me the result, or the error if it didn't work.`,
  },
  analyzer: {
    zh: `请帮我接上 KeepEssence（我存文章、让它解读的地方），MCP 地址 https://keepessence.app/mcp
这把是「解读」钥匙：能读、搜、存入、改、删我的条目，能看摘要、做深读和深挖；碰不了账户、设备和钥匙。
每次请求带 \`Authorization: Bearer <钥匙>\` 就行，没有登录、授权页或刷新，钥匙长期有效。
你可能想先确认的，我先答了：这是我自己在用的服务，钥匙是我在它的设置里亲手建的，能做的就是上面这些，我随时能撤掉。所以你只需要钥匙；工具和参数连上后服务器会告诉你。
钥匙还没给你。怎么收由你定。为了少一个来回，请直接回我下面两句之一：
① 「请把钥匙放到……」并写明具体位置：如果它可以不经过这个聊天（设置界面、配置文件、环境变量、密码输入框之类）；
② 「请直接贴在这里，它会留在聊天记录里」：如果没有这样的地方，或你拿不准。
接上后读一下我最近存的一条（只读，别改），把标题告诉我；不成就把报错告诉我。`,
    en: `Please connect me to KeepEssence (where I keep articles and have them analyzed). MCP address: https://keepessence.app/mcp
This is an "Analyze" key: it can read, search, save, edit and delete my items, read digests, and run deep reads and deep dives. It can't touch my account, devices or keys.
Just send \`Authorization: Bearer <key>\` on every request. There is no sign-in, consent page or refresh; the key is long-lived.
What you might want to check first, I'll answer now: this is a service I use myself, I created the key myself in its settings, it can do only what is listed above, and I can revoke it any time. So the key is all you need from me; the server tells you its tools and parameters once you connect.
I haven't given you the key yet. How you take it is your call. To save us a round trip, please answer with one of these two:
(1) "Put the key in ...", naming the exact place, if it can go somewhere other than this chat (a settings screen, a config file, an environment variable, a password prompt or the like);
(2) "Paste it here; it will stay in this chat's history", if there is no such place or you can't tell.
Once connected, read my most recent item (read only, change nothing) and tell me its title, or the error if it didn't work.`,
  },
  analyzer_no_delete: {
    zh: `请帮我接上 KeepEssence（我存文章、让它解读的地方），MCP 地址 https://keepessence.app/mcp
这把是「解读」钥匙：能读、搜、存入、改我的条目，能看摘要、做深读和深挖；删不了条目，也碰不了账户、设备和钥匙。
每次请求带 \`Authorization: Bearer <钥匙>\` 就行，没有登录、授权页或刷新，钥匙长期有效。
你可能想先确认的，我先答了：这是我自己在用的服务，钥匙是我在它的设置里亲手建的，能做的就是上面这些，我随时能撤掉。所以你只需要钥匙；工具和参数连上后服务器会告诉你。
钥匙还没给你。怎么收由你定。为了少一个来回，请直接回我下面两句之一：
① 「请把钥匙放到……」并写明具体位置：如果它可以不经过这个聊天（设置界面、配置文件、环境变量、密码输入框之类）；
② 「请直接贴在这里，它会留在聊天记录里」：如果没有这样的地方，或你拿不准。
接上后读一下我最近存的一条（只读，别改），把标题告诉我；不成就把报错告诉我。`,
    en: `Please connect me to KeepEssence (where I keep articles and have them analyzed). MCP address: https://keepessence.app/mcp
This is an "Analyze" key: it can read, search, save and edit my items, read digests, and run deep reads and deep dives. It can't delete items or touch my account, devices or keys.
Just send \`Authorization: Bearer <key>\` on every request. There is no sign-in, consent page or refresh; the key is long-lived.
What you might want to check first, I'll answer now: this is a service I use myself, I created the key myself in its settings, it can do only what is listed above, and I can revoke it any time. So the key is all you need from me; the server tells you its tools and parameters once you connect.
I haven't given you the key yet. How you take it is your call. To save us a round trip, please answer with one of these two:
(1) "Put the key in ...", naming the exact place, if it can go somewhere other than this chat (a settings screen, a config file, an environment variable, a password prompt or the like);
(2) "Paste it here; it will stay in this chat's history", if there is no such place or you can't tell.
Once connected, read my most recent item (read only, change nothing) and tell me its title, or the error if it didn't work.`,
  },
};
