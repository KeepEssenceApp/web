# iPhone 快捷指令（internal-qa#132）

## 现在放出的：走网页存的那一条（r7.8，`web-save`）

`public/ios/存入 KeepEssence.shortcut` 从 r7.8 起是 `ios/build_web.py` 造的。它把分享表或屏幕上交来的东西放进
`https://keepessence.app/save#u=<网址>&t=<标题>&x=<文字>&s=sc`，打开这一页，由网页用浏览器里登着的账户存入。
`public/ios` 里只有这一份，没有调试版；`latest.json` 里用 `"way": "web"` 说明这一点（安装入口读它）。

| | |
| --- | --- |
| 动作 | 10 个，一条直线，没有「如果」：注释 → 去掉首尾空白 → 从输入获取 URL → 取第一条 → 取标题 → 截文字 → 三次 URL 编码 → 打开 |
| 它自己做不做 | 不读写文件、不联网、不弹提醒、不发通知、不询问、没有菜单、没有导入问题、不叫起自己。脚本签名前按动作白名单自查（`check`） |
| 接收 | 分享表和屏幕上的内容；只收网址、Safari 网页、文字三类 |
| `u` | 交来的东西里找到的第一条网址；没有就空着 |
| `t` | 交来的就是这一条网址、且系统给它的名字不是网址时，带这个名字（Safari 分享来的网页，名字是标题；从屏幕上读来的，名字就是网址，不带） |
| `x` | 交来的东西的文字，超过 2001 个字先截断（网页只取前 2000 个字，多带 1 个字，网页才知道截过，照样说「只存了前 2000 字」）；和 `u` 一字不差时网页不用它 |
| 什么都没交来 | 三个值都空着，照样打开，网页上说没收到要存的东西 |
| 编码 | 每个值都过一遍「URL 编码」，`&`、`=`、`#`、`%`、`+` 不会原样进地址 |

```sh
python3.11 ios/build_web.py --self-test                               # 各种输入拼出什么地址；自查挡不挡得住
python3.11 ios/build_web.py --sign public/ios                         # 构建、自查、签名（macOS，`shortcuts sign --mode anyone`）
python3.11 ios/build_web.py --latest public/ios/latest.json           # 签完以后重写 latest.json
python3.11 ios/build_web.py --latest --check public/ios/latest.json   # 只核对
python3.11 ios/build_web.py --sign /tmp/ke-test --origin http://127.0.0.1:8771   # 测试件
```

- 文件名就是导入后的名字，由脚本按地址定：指向 `https://keepessence.app` 的叫「存入 KeepEssence」，指向别处的一律叫
  「KE 网页存（测试）」，而且不许写到 `public/` 下面。一个库里不要有两条同名的：按名字叫起时会找不到。
- 最后一步现在是「打开 URL」。换成「显示网页」只改一个常量（`LAST`），或构建时加 `--last showwebpage`。
- 签名后脚本会看文件头：必须是 Apple 的三张证书，第一张的名字是一串数字，不是人名；不是就不留文件。
- 「从输入获取 URL」找哪些网址、「URL 编码」留哪些字符，是系统的事：`--self-test` 里用的是替身（`http(s)://` 到下一个空白；
  只留字母、数字和 `-._~`），以设备上量到的为准。

下面是先前那条指令（r5–r7.5，`ios/build.py`，自己当一台设备存入）的说明，留作记录；它不再放在 `public/ios` 里，
`ios/build.py --latest` 也不再用来写 `latest.json`。

## 个人件：在哪儿按就在哪儿存（r8.0，`in-place`，不放出）

`ios/build_inplace.py` 造的是给**一个人**用的件：存入用的凭据在构建时写进件的第一个「文本」动作里，所以它**不进 `public/ios`、不上任何公开地址、
不进 `latest.json`**，签好的文件也不许写在这个仓库里面。为什么要这样：iPhone 上一条不在「快捷指令」App 前台跑的指令，读手机上的文件会一直等到
「快捷指令」被带到前台（12 Pro，iOS 27.0，internal-qa#132 c7458356677），r7.5、r7.6 那种把凭据和队列放在文件里的做法在原地走不完。

| | |
| --- | --- |
| 它自己做不做 | 不读写文件、不叫起自己、不打开网页、不切 App、没有要点的框和菜单、没有导入问题。说话只用一条通知，是最后一个动作 |
| 接收 | 分享表和屏幕上的内容；只收网址和 Safari 网页（和 r7.5、r7.6 一样） |
| 取什么 | 有东西交来（分享，或直接按时屏幕上的网页）：只存这一条链接，别的不看。没有东西交来：剪贴板整段是一条网址就存链接；否则剪贴板有字就存文字；剪贴板空就截屏。取到第一样就停（这是过渡；「能拿的都拿、合成一条」要后端先改） |
| 不存、通知里说一声 | `keepessence.app` 自己的页面；像密码或验证码的剪贴板（契约 `secret_like` 的那几条，构建时从 `contract/openapi.yaml` 读；另加只在这份件里的一条：整段只有 4–8 位数字，中间至多一个空格或短横） |
| 怎么存 | `POST /v1/items`（`link`／`text`／`image`），每趟新造一个 `Idempotency-Key`；截屏先 `POST /v1/assets` → `PUT` 到回来的地址 → `…/complete`。全部请求走同一个「获取 URL 内容」动作（iPhone 按动作记许可）。四个操作在契约里都是 `x-tier: save`，只存入档的设备凭据就够 |
| 截屏 | 发之前先缩：长边 1600、JPEG 0.7（契约的 `image_long_edge_px`），图不落盘；缩了还超过 `asset_max_bytes` 才说太大 |
| 凭据去哪 | 只进发往本站 `/v1/…` 的请求的 `Authorization` 头；`PUT` 图的那一趟不带。构建器自查逐处核对 |
| 没有队列 | 发不出去的不留，通知照实说。没网时「获取 URL 内容」当场被 iPhone 停掉，说话的是 iPhone 自己那一句，件的通知出不来 |

通知里的字都在 `SAVED` 和 `SAY` 两处：四句「…已存入」、「这个之前已经存过了。」和各种没存上的说法（KE v2 cto、用户体验 2026-12-07 定的）；
`not-a-link`、`own-page`、`secret`、`too-long` 四句是构建器自己先写的，等用户体验定。

```sh
python3.11 ios/build_inplace.py --self-test                    # 件自己的逻辑，对着脚本里的手机和 core 跑；有一例不过就退出 1
python3.11 ios/build_inplace.py --template /tmp/ke-look        # 没签名、凭据处是占位字，只供看
python3.11 ios/save_credential.py ~/ke-private/credential.txt  # 申请一个只存入的短码，只打印批准页地址；主人点「允许」后把凭据直接写进文件，不上屏
python3.11 ios/build_inplace.py --credential-file ~/ke-private/credential.txt --sign ~/ke-private/piece   # 出件：构建、自查、签名
python3.11 ios/build_inplace.py --credential-file … --sign … --no-screen                                  # 不带截屏那一支的件
python3.11 ios/build_inplace.py --origin http://127.0.0.1:8795 --credential-file … --sign /tmp/ke-test    # 测试件，叫「KE 原地存（测试）」，只能连本机
```

- **签好的件就等于凭据**（`--mode anyone` 签的，拿到文件的人读得出里面的字）：只交给它的主人，不要分享出去，包括「拷贝 iCloud 链接」。
  凭据 90 天不用会失效；想收回，在 KeepEssence 的设备列表里移除「iPhone 快捷指令（只存入）」。
- 两个脚本都不打印凭据；`save_credential.py` 连 core 的回答也不打印。凭据文件和签好的件写在仓库里面，脚本不干。
- 通知被关掉（或在 iPhone 问的时候点了「不允许」）时照样存，但这份件没有别的办法说话，也读不出通知是不是关着：见 PR 说明。

## 先前的：自己存入的那一条（r7.5，`ios/build.py`）

两条指令可以同时装，共用一份授权和待存记录。取材规则完全相同（见下面「内容从哪来」），调试版只是多几行调试信息：

| | 正式版（推荐） | 调试版 |
| --- | --- | --- |
| 文件 | `public/ios/存入 KeepEssence.shortcut` | `public/ios/存入 KeepEssence 调试.shortcut` |
| 导入后的名字 | 存入 KeepEssence（授权页按这个名字叫回，不要改） | 存入 KeepEssence 调试（授权页叫回调试版自己） |
| 授权后成功 / 已存过 | 不弹框、不发通知、不跳页，留在来源 App | 弹出本次各阶段和结果 |
| 失败、部分存入 | 一条简短通知 | 弹出各阶段和结果 |
| 预设「剪贴板」时剪贴板里的链接已存过（回执丢了重跑、首次授权回跳也一样） | 提示「剪贴板里的链接已经存过」 | 同左，附调试行 |

上线后的下载地址：`https://keepessence.app/ios/%E5%AD%98%E5%85%A5%20KeepEssence.shortcut`、
`https://keepessence.app/ios/%E5%AD%98%E5%85%A5%20KeepEssence%20%E8%B0%83%E8%AF%95.shortcut`。
现在放出的是哪一版、两个文件多大、SHA-256 是什么，写在 `https://keepessence.app/ios/latest.json`（见下面「latest.json」）。

## 构建与签名

```sh
python3.11 ios/build.py --variant release /tmp/ke.unsigned.shortcut  # 需要 Python ≥ 3.10，输出可逐字节复现（silent 是 release 的旧名）
python3.11 ios/build.py --variant debug  /tmp/ke-debug.unsigned.shortcut
# 签名件的名字就是导入后的指令名，所以先改成发布名再签
shortcuts sign --mode anyone --input "存入 KeepEssence.unsigned.shortcut" --output "public/ios/存入 KeepEssence.shortcut"
shortcuts sign --mode anyone --input "存入 KeepEssence 调试.unsigned.shortcut" --output "public/ios/存入 KeepEssence 调试.shortcut"
python3.11 ios/build.py --latest public/ios/latest.json  # 签完名以后，按两个签名件重写 latest.json
```

签名件里没有任何账户信息。`--simulator-fixture` 只用于隔离模拟器测试（回环地址、临时状态），不能发给用户。
构建逻辑来自原 tester 的 r4。r5 定了发布名和回跳标记；r6 加「存当前画面」；r6.1 统一结束出口；r6.2 按 JSON 字段读签名地址；
r7 拆成正式版和调试版（同一套存入逻辑），去掉正式版的选择框和成功通知，加了脱敏的「上次结果」记录；
r7.1 按 KE Project 的来源规则统一两版取材（预设「画面／剪贴板／询问」），调试版叫回自己的名字，每个可能被系统中断的请求前先记下本次进行到哪；
r7.2 让待存记录带上来源（`KE3Q` / `KE3J`），回执丢了重跑、首次授权回跳时按原来源给同样的提示，r5–r7.1 的 `KE3P` / `KE3I` 记录照样接着存；有待存记录时不再截屏（接着存、调试版只读查看后取消都不截），只有新存入才截当前画面。
r7.3 只改说明、不改逻辑：首次授权前的说明框按实际生效的预设写，第 2 个动作和本文写清重新导入时预设怎么定；除修订号以外，其余动作与 r7.2 逐字节相同。
r7.4 只改「上次结果」里的时间：r7–r7.3 记下的时间是空的，现在照「快捷指令」编辑器的写法把当前日期交给「格式化日期」，时间能记下；其余不变。
两版共用待存记录，要一起换成 r7.2 或更新的版本（r7.3）：r7.1 读不懂 `KE3Q` / `KE3J`。
授权、凭据和待存记录沿用 r5 的文件名，从 r5–r6.2 换成 r7（到 r7.4 为止）不用重新授权。
r7.5 起这些文件改放在手机上的「我的 iPhone › KeepEssence」，r5–r7.4 留在 iCloud Drive「快捷指令」文件夹里的不再读，也不搬过来：
在早先版本上允许过的手机，换成 r7.5 后第一次存入要在批准页再点一次「允许」（r7.4 → r7.5 的升级还没有在设备上走过）。

## latest.json（现在放出的是哪一版）

`public/ios/latest.json` 上线后在 `https://keepessence.app/ios/latest.json`。安装页读它，r8 起指令自己的更新检查也读它。

从 r7.8 起它由 `ios/build_web.py --latest` 写（见最上面一节）：只有 `release`，没有 `debug`，`notes` 前面多一项 `"way": "web"`。下面的表和命令是 r7.5 那一对的写法。

| 字段 | 含义 |
| --- | --- |
| `schema` | 这份文件的格式号，现在是 1 |
| `revision` | 修订号，就是 `ios/build.py` 的 `REVISION` |
| `seq` | 只增不减的整数，主 × 100 + 次（r7.4 是 704，r8 是 800）。比新旧只用它，不比 `revision` 的字 |
| `released` | 放出日期（`ios/build.py` 的 `RELEASED`，手写） |
| `release`、`debug` | 正式版、调试版签名件的站内路径（`path`，不转义）、字节数（`bytes`）、SHA-256（`sha256`，小写十六进制） |
| `icloud` | 可选。正式版「存入 KeepEssence」的 iCloud 分享链接（`https://www.icloud.com/shortcuts/…`）。有这一项，安装按钮走这个链接；没有，走下载（`release.path`）。调试版没有这一项 |
| `notes.zh`、`notes.en` | 这一版改了什么，一行一条，两种语言条数相同（`ios/build.py` 的 `NOTES`，手写） |

字节数和 SHA-256 由脚本从 `public/ios` 里的两个签名件算，不手填。换了签名件，或改了修订号、日期、说明，都要重写一次：

```sh
python3.11 ios/build.py --latest public/ios/latest.json          # 写
python3.11 ios/build.py --latest --check public/ios/latest.json  # 只核对、不写；对不上就失败
```

`npm test` 里的 `tests/ios-latest.test.ts` 不用 Python 再核对一遍：`latest.json` 和签名件对不上、修订号和 `REVISION` 对不上、字段多了少了，测试都不过。

**iCloud 链接（`icloud`）** 脚本算不出来：要有人在「快捷指令」里对这一版的「存入 KeepEssence」点「拷贝 iCloud 链接」，把得到的链接写进 `ios/icloud-link.txt`。
这个文件只有一行，先写链接是从哪一版拷出来的，空一格，再写链接；脚本把链接原样写进 `latest.json`，不改一个字：

```
r7.4 https://www.icloud.com/shortcuts/…
```

- 没有这个文件，`latest.json` 里就没有 `icloud`（现在就是这样）。
- 链接分享的是拷贝那一刻的指令，所以每出一版都要重新拷一条。文件里的修订号和 `REVISION` 不一样时，脚本不写、报错：要么换成新一版的链接，要么删掉文件。
- 文件不是「修订号 + 一条 `https://www.icloud.com/shortcuts/` 链接」，脚本也不写、报错。脚本不联网，认不出链接背后是不是这一版，这要拷的人自己对。
- 试写到别处时用 `--icloud-link 文件` 指另一个文件。
- 链接是公开的，谁拿到都能装；它是用拷贝的人的 Apple 账号发出去的，发之前要这个账号的主人同意。

出新一版的顺序：改 `REVISION`、`RELEASED`、`NOTES` → 构建 → 签名 →（要走 iCloud 链接的话：导入这一版、拷贝链接、改 `ios/icloud-link.txt`）→ 写 `latest.json`。
脚本和测试都认不出签名件里装的是哪一版：只改 `REVISION`、不重新签名就重写，`latest.json` 会写着新修订号、指着旧文件。

## 内容从哪来（两版相同，从上往下，命中一条就停）

| 情况 | 存什么 | 读剪贴板 | 选单 |
| --- | --- | --- | --- |
| iOS 交来网址或 Safari 网页（分享菜单，或「接收屏幕内容」交来的当前网页） | 这条链接 | 不读 | 没有 |
| 没交网址，预设 `画面`（默认） | 触发时截的当前画面，一张图 | 不读，不会出现「允许粘贴」 | 没有 |
| 没交网址，预设 `剪贴板` | 剪贴板里的公开 http(s) 链接；没有就提示「剪贴板里没有链接，没有存入。」，不发请求、不存图 | 读 | 没有 |
| 没交网址，预设 `询问` | r6.2 的选单：存剪贴板链接 / 存当前画面 / 取消 | 读 | 有 |
| 预设是别的字或空的 | 按 `画面`；调试版写明「预设无效，按画面」 | 不读 | 没有 |

**预设在哪、怎么改**：指令的**第一行**就是预设，一个「文本」动作，内容是 `画面`、`剪贴板` 或 `询问`。
在「快捷指令」App 里打开这条指令，改第一行的字即可；不改就是 `画面`。导入时 iOS 可能顺手问一次（填这三个词之一，填别的按 `画面`），跳过了也是 `画面`。
正式版、调试版各有一个预设，各改各的。**重新下载导入时，导入问题里填的字就是新预设；跳过就是 `画面`。** 首次授权前的说明框会写出当时生效的预设（见下面「授权后哪些地方还会打断」）。

分享菜单一定把网址交给指令。背面轻点、操作按钮能不能拿到当前网页由 iOS 决定：Apple 文档说背面轻点在 Safari 等 App 里可以把屏幕内容交给指令（要实机验），
模拟器上的操作按钮实测拿不到网址。指令分不出网址是分享菜单交来的还是屏幕内容交来的，调试行统一记作「分享或屏幕网页」。
要保留网页来源，用 Safari 的分享 → 存入 KeepEssence。

## 授权后哪些地方还会打断（正式版）

**快捷指令自己的弹框**：只在第一次使用或授权失效时有一次「授权存入 KeepEssence」说明框，接着打开授权页（唯一一次跳出来源 App）。
说明框的后半句跟着当时生效的预设写（预设是别的字或空的，按 `画面` 写），「要改成」只列另外两种：

| 预设 | 说明框后半句 |
| --- | --- |
| `画面`（默认） | 以后没收到链接时（比如轻点背面），会存当前画面。要改成剪贴板或每次询问，在「快捷指令」App 里打开这条指令，改第一行的字。 |
| `剪贴板` | 以后没收到链接时（比如轻点背面），会存剪贴板里的链接。要改成画面或每次询问，在「快捷指令」App 里打开这条指令，改第一行的字。 |
| `询问` | 以后没收到链接时（比如轻点背面），会每次让你选存什么。要改成画面或剪贴板，在「快捷指令」App 里打开这条指令，改第一行的字。 |

允许后网页把指令叫回「快捷指令」App 存入，并发一条「已授权，以后存入留在原 App，成功不提示。」以后成功、已存过都不提示，
只有预设 `剪贴板` 时剪贴板里的链接已存过会提示「剪贴板里的链接已经存过」（不然旧链接会被一遍遍静默重存）。
这条按待存记录里的来源判断：回执丢了再运行、或首次授权回跳接着存时，剪贴板已经换了也一样提示（不读新剪贴板，用原操作键）；授权回跳那次和「已授权…」合成一条。
失败时发一条通知（见下面「结束和重试」）。预设 `询问` 时每次没网址都会出选单，这是用户自己选的。

**iOS 系统的授权提示**（指令改不掉，大多点一次「始终允许」后不再出现；在「快捷指令 → 本指令 → 详细信息 → 隐私」可以重置）：

| 提示 | 什么时候 | 怎样不再出现 |
| --- | --- | --- |
| 允许「存入 KeepEssence」连接 keepessence.app | 第一次联网 | 选「始终允许」 |
| 允许连接附件存储的地址 | 第一次存图（上传地址是另一个域名） | 选「始终允许」 |
| 允许分享 / 发送项目到 keepessence.app | 把分享来的链接或截图发出去时 | 选「始终允许」 |
| 允许获取屏幕上的内容 | 第一次用背面轻点等方式、iOS 把屏幕内容交给指令时 | 选「允许」 |
| 允许粘贴 | 只有预设为「剪贴板」或「询问」时，每次读剪贴板；默认「画面」下出现就是 Fail | 设置 → App → 快捷指令 → 从其他 App 粘贴 → 允许 |
| 快捷指令的通知权限 | 第一次发失败通知 | 允许，否则失败只记在「上次结果」里 |

## 上次结果（两个版本都写）

每次结束都把一份脱敏记录写到 iCloud Drive「快捷指令」文件夹的 `…-last.txt`：指令名和版本、时间、入口（分享或屏幕内容 / 无网址 / 授权回跳）、
来源（分享或屏幕网页 / 画面 / 剪贴板 / 询问→存当前画面 / 询问→存剪贴板链接；接着存时是原来的来源，r7.1 以前留下的记录写「接着上次未确认的存入」）、续跑（是 / 否）、预设（画面 / 剪贴板 / 询问 / 预设无效，按画面）、
种类（link / image）、结果码、「再运行会接着这次存入：是/否」。不含网址、截图、剪贴板、短码、凭据、请求体，也不含用户在预设里填的原字。

**被系统中途停掉时**：每个可能被 iOS 停掉的请求之前，先把「本次进行到哪」写进这份记录，再发请求。所以断网、指令被系统中止、通知关着时，
记录里是这一次的状态（`再运行会接着这次存入：是`），不会留着上一次的「saved」让人以为存进去了：

| 请求 | 发之前记下的结果码 |
| --- | --- |
| `POST /v1/device-codes`（申请授权短码） | `unconfirmed_pair_request` |
| `GET /v1/device-codes/{code}`（领取授权） | `unconfirmed_pair_check` |
| `POST /v1/assets`（申请上传图片） | `unconfirmed_asset_request` |
| `PUT` 签名地址（传图片） | `unconfirmed_upload` |
| `POST /v1/assets/{id}/complete` | `unconfirmed_asset_complete` |
| `POST /v1/items`（存入） | `sent_unconfirmed` |

**只读查看**（不联网也行）：①调试版运行时只要有未确认的存入（任一版留下的），**发任何请求之前**先弹一次说明框：「有一次存入还没确认（link/image），
这次会用同一编号接着存。点「取消」只看不存。」下面附整份记录；点「取消」什么都不发、不改。点「好」就用原来的操作键接着存，最后仍是一条。
②「文件」App → iCloud Drive →「快捷指令」里的 `…-last.txt` 也能直接看。调试版每次结束的弹框底部也附「本次之前的上次结果」。

结果码：`saved`、`duplicate`、`saved_without_image_quota`、`refused`、`too_large`、`no_screen`、`screen_unreadable`、
`upload_unfinished`、`no_receipt`、`sent_unconfirmed`、`unconfirmed_pair_request`、`unconfirmed_pair_check`、`unconfirmed_asset_request`、
`unconfirmed_upload`、`unconfirmed_asset_complete`、`busy`、`not_a_web_link`、`no_clipboard_link`、`key_failed`、`awaiting_approval`、
`pair_pending`、`pair_unavailable`。

**调试行**（只在调试版弹框里）：构建版本、预设、入口、来源、走到哪一步、Core 回执里的 `status` 和 `message_key`、`item_id` 末 6 位。
不带凭据、操作键、完整链接、剪贴板内容和截图。快捷指令拿不到 HTTP 状态码，所以不报。

## 流程

1. **入口**：分享菜单选「存入 KeepEssence」，或在「设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下」、操作按钮绑定这个指令。
2. **第一次（或授权失效）**：先把链接或截图和这次的操作键记在 iCloud Drive「快捷指令」文件夹，再申请一次 `client=shortcut`、`requested_tier=save` 的短码，
   打开 `/approve?code=…&from=shortcut&name=<本指令名>`（正式版 `存入 KeepEssence`，调试版 `存入 KeepEssence 调试`；网页白名单只认这两个确切名字和带 r 编号的测试名）。
   用户登录并点「允许」后，网页用 `shortcuts://run-shortcut?name=<本指令名>&input=text&text=keepessence-approve:<短码>` 把发起的那一份叫回来。指令领取仅存入的凭据，
   用同一个操作键提交，存一次。网页没能自动跳回时，手动运行一次任一版本都会接着存。
3. **以后每次**：直接 `POST /v1/items`（`Idempotency-Key` 为本次操作键），不打开浏览器，前台还是来源 App。
   回执按 Core 的 `status` 加 `item_id` 判。回执丢了就保留操作键，下次运行（任一版本）接着用同一个键，Core 里仍是一条。
4. **授权**：只有 Core 回 `unauthorized` 才重新配对。凭据仅能存入，可以在「设备」里撤销。

## 存当前画面

1. 截屏转成 JPEG（质量 0.7，去掉元数据），和操作键、来源一起记在 iCloud Drive「快捷指令」文件夹（`…-screen.jpg`、`…-pending.txt` 里的 `KE3J`；链接是 `KE3Q`：操作键、来源、网址。r7.1 以前的 `KE3I` / `KE3P` 也能接着存）。第一次授权回跳、回执丢了，都用这张图和这个键接着存。
2. `POST /v1/assets`：`sha256`（小写十六进制）、`bytes`、`content_type: image/jpeg`。
   - `upload`：把图 `PUT` 到 Core 给的签名地址（`Content-Type: image/jpeg`），再 `POST /v1/assets/{id}/complete`。
     签名地址用「从输入中获取词典」+「获取词典值 upload_url」读，不对原文跑正则：`https:\/\/…`、`\u0026` 这类转义和不转义的写法是同一个地址，读出来一样。
     读出的值仍要整段是一个 http(s) 地址（不含空白、引号、反斜杠），否则按「没传完」处理，图和操作键都留着。
   - `stored`：同样的字节已经存过，不再上传。
   - `over_quota`：不上传，照样存条目，Core 回 `saved_image_skipped_quota`。
   - `too_large`（超过 3 MB）：通知「当前画面超过 3 MB，没有存入。」，清掉待存记录，截图用占位覆盖。
3. `POST /v1/items {kind: "image", asset_id, entry: "ios-shortcut"}`，`Idempotency-Key` 用第 1 步记下的同一个键。
4. 回执（要有 `item_id`）：
   - `saved` →「当前画面已存入 KeepEssence」
   - `saved` 且 `message_key` 是 `saved_image_skipped_quota` →「已存入。图片没存入：超出存储配额。」（Core 原话，不报「已存入 KeepEssence」）
   - `duplicate` →「这张图已存过」
   - 没收到回执：保留操作键和图，下次运行同一个键重放，Core 回第一次的结果。
   - `bad_request`：通知「未保存：KeepEssence 拒绝了这次存入。」，清掉待存记录，截图用占位覆盖。
   - 收到回执后清掉待存记录，手机上那张截图用占位内容覆盖，不留。
5. 上传或完成失败：通知「当前画面没传完…」，记录保留，再运行一次接着存同一张图。

正式版：`saved`、`duplicate` 不发通知；`saved_image_skipped_quota` 照发（部分存入）。调试版每个出口都弹出阶段和结果，不发通知。

## 结束和重试

截图和 `KE3J` 待存记录写下以后，每个出口不是「结束」就是「可重试」。

**结束**（这次存入不会再重放）：先通知，再把待存记录写成占位，存图时再用占位覆盖 `…-screen.jpg`，然后退出。链接模式没有截图文件，只清待存记录。

| 出口 | 通知 |
| --- | --- |
| 收到回执：`saved` / `saved_image_skipped_quota` / `duplicate`（要有 `item_id`） | 正式版只有 `saved_image_skipped_quota`，和预设 `剪贴板` 时的 `duplicate`（剪贴板里的链接已经存过）发通知；调试版弹出回执 |
| `POST /v1/assets` 回 `too_large` | 当前画面超过 3 MB，没有存入。 |
| `POST /v1/items` 回 `bad_request` | 未保存：KeepEssence 拒绝了这次存入。 |
| 有 `KE3J` / `KE3I` 记录，但截图文件已经读不到 | 没拿到当前画面，没有存入。请再轻点两下背面试一次。 |

**可重试**（截图、`KE3J` 记录和原操作键都留着，下次运行用同一个 `Idempotency-Key` 重放）：

| 出口 | 通知 |
| --- | --- |
| 没收到回执：连接断了（指令报错停下），或回来的不是 Core 的结果（没有 `item_id`），或 `conflict`（同一个键还在处理）等其他错误 | 还没确认是否存入。请再运行一次「存入 KeepEssence」核对，同一条不会重复存。（连接断了时由 iOS 报错；「上次结果」记为 `sent_unconfirmed`） |
| 读不出截图的大小或 SHA-256 | 没读出当前画面的大小或校验值，没有存入。请再运行一次。 |
| `POST /v1/assets` 没给 `asset_id`、签名地址不对，`PUT` 或 `complete` 回了错误 | 当前画面没传完。请再运行一次「存入 KeepEssence」接着存这张图。 |
| `unauthorized`（附件或条目）：清掉凭据，重新申请短码、打开授权页；授权完成前的各个出口 | 授权页 / 授权还未完成… / 暂时无法申请 KeepEssence 授权… |
| 还没处理完上一次存入时又分享了别的链接 | 还有一次存入没收到回执… |

截图写下之前就停下的出口（询问里点取消、剪贴板没有链接、没截到图、转 JPEG 失败、生成操作键失败、分享来的不是公开链接）不发请求、不写待存记录，不用清；只更新脱敏的「上次结果」。

每次截屏的字节都不一样，同一画面再触发一次会新增一张图，这是预期行为。

## 限制

- 拿不到页面正文和选中文字。截图里是什么就存什么，不做识别。
- Safari 前台时 iOS 是否把当前网页交给「轻点背面」触发的指令，要在实机上验。没交的话按预设处理（默认存当前画面），不会拿剪贴板顶替。
- 默认预设下，复制一条链接再轻点背面，存进去的是当前画面，不是这条链接。想存复制的链接，在原 App 里用分享菜单，或把预设改成「剪贴板」。
- 只接受公开的 http(s) 链接：拒绝本机名、IP、带账户信息的地址，长度不超过 2000。
- 一次存入没收到回执之前，再分享别的链接会提示先运行一次指令，把上一次处理完；这时轻点背面也是先把上一次存完，不截新的。
- 首次授权回跳落在「快捷指令」App，不是来源 App，因为 iOS 不能跳回任意 App。只有这一次例外。
- 改了指令名字，网页就叫不回来，要手动运行一次。
