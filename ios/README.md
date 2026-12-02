# iPhone 快捷指令（internal-qa#132，r7）

两条指令可以同时装，共用一份授权和待存记录：

| | 日常静默版（推荐） | 调试版 |
| --- | --- | --- |
| 文件 | `public/ios/存入 KeepEssence.shortcut` | `public/ios/存入 KeepEssence 调试.shortcut` |
| 导入后的名字 | 存入 KeepEssence（授权页按这个名字叫回，不要改） | 存入 KeepEssence 调试 |
| 授权后成功 / 已存过 | 不弹框、不发通知、不跳页，留在来源 App | 弹出本次各阶段和结果 |
| 失败、部分存入 | 一条简短通知 | 弹出各阶段和结果 |
| 没拿到网址时 | 导入时设一次：「画面」（默认）/「剪贴板」/「不存」，不问 | 选单：查看上次结果 / 存当前画面 / 存剪贴板链接 / 取消 |

上线后的下载地址：`https://keepessence.app/ios/%E5%AD%98%E5%85%A5%20KeepEssence.shortcut`、
`https://keepessence.app/ios/%E5%AD%98%E5%85%A5%20KeepEssence%20%E8%B0%83%E8%AF%95.shortcut`。

## 构建与签名

```sh
python3.11 ios/build.py --variant silent /tmp/ke.unsigned.shortcut   # 需要 Python ≥ 3.10，输出可逐字节复现
python3.11 ios/build.py --variant debug  /tmp/ke-debug.unsigned.shortcut
# 签名件的名字就是导入后的指令名，所以先改成发布名再签
shortcuts sign --mode anyone --input "存入 KeepEssence.unsigned.shortcut" --output "public/ios/存入 KeepEssence.shortcut"
shortcuts sign --mode anyone --input "存入 KeepEssence 调试.unsigned.shortcut" --output "public/ios/存入 KeepEssence 调试.shortcut"
```

签名件里没有任何账户信息。`--simulator-fixture` 只用于隔离模拟器测试（回环地址、临时状态），不能发给用户。
构建逻辑来自原 tester 的 r4。r5 定了发布名和回跳标记；r6 加「存当前画面」；r6.1 统一结束出口；r6.2 按 JSON 字段读签名地址；
r7 拆成静默版和调试版（同一套存入逻辑），去掉日常版的选择框和成功通知，加了脱敏的「上次结果」记录。
授权、凭据和待存记录沿用 r5 的文件名，从 r5–r6.2 换成 r7 不用重新授权。

## 授权后哪些地方还会打断（r7 静默版）

**快捷指令自己的弹框**：只在第一次使用或授权失效时有一次「授权存入 KeepEssence」说明框，接着打开授权页（唯一一次跳出来源 App）；
允许后网页把指令叫回「快捷指令」App 存入，并发一条「已授权，以后存入留在原 App，成功不提示。」以后成功、已存过都不提示。
失败时发一条通知（见下面「结束和重试」）。

**iOS 系统的授权提示**（指令改不掉，大多点一次「始终允许」后不再出现；在「快捷指令 → 本指令 → 详细信息 → 隐私」可以重置）：

| 提示 | 什么时候 | 怎样不再出现 |
| --- | --- | --- |
| 允许「存入 KeepEssence」连接 keepessence.app | 第一次联网 | 选「始终允许」 |
| 允许连接附件存储的地址 | 第一次存图（上传地址是另一个域名） | 选「始终允许」 |
| 允许分享 / 发送项目到 keepessence.app | 把分享来的链接或截图发出去时 | 选「始终允许」 |
| 允许获取屏幕上的内容 | 第一次用背面轻点等方式、iOS 把屏幕内容交给指令时 | 选「允许」 |
| 允许粘贴 | 只有设为「剪贴板」时，每次读剪贴板 | 设置 → App → 快捷指令 → 从其他 App 粘贴 → 允许 |
| 快捷指令的通知权限 | 第一次发失败通知 | 允许，否则失败只记在「上次结果」里 |

**输入来源的限制**：分享菜单一定把网址交给指令。背面轻点、操作按钮能不能拿到当前网页由 iOS 决定：
Apple 文档说背面轻点在 Safari 等 App 里可以把屏幕内容交给指令（要实机验）；模拟器上的操作按钮实测拿不到网址。
拿不到时按导入时设的做法：存当前画面（一张图，没有网址）、存剪贴板里的网页链接，或不存并提示。剪贴板只在设成「剪贴板」时才读。
要保留网页来源，用 Safari 的分享 → 存入 KeepEssence。

## 上次结果（两个版本都写）

每次结束都把一份脱敏记录写到 iCloud Drive「快捷指令」文件夹的 `…-last.txt`：时间、入口（分享或屏幕内容 / 无网址 / 授权回跳）、
种类（link / image）、结果码、「再运行会接着这次存入：是/否」。不含网址、截图、剪贴板、短码、凭据或请求体。
发出存入请求前先记一次 `sent_unconfirmed`，所以 iOS 中途停掉指令、或通知关着，也能在调试版「查看上次结果」里看到停在哪。
结果码：`saved`、`duplicate`、`saved_without_image_quota`、`refused`、`too_large`、`no_screen`、`screen_unreadable`、
`upload_unfinished`、`no_receipt`、`sent_unconfirmed`、`busy`、`not_a_web_link`、`no_clipboard_link`、`off_no_url`、
`key_failed`、`awaiting_approval`、`pair_pending`、`pair_unavailable`。

## 流程

1. **入口**：分享菜单选「存入 KeepEssence」，或在「设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下」、操作按钮绑定这个指令。
2. **第一次（或授权失效）**：先把链接或截图和这次的操作键记在 iCloud Drive「快捷指令」文件夹，再申请一次 `client=shortcut`、`requested_tier=save` 的短码，
   打开 `/approve?code=…&from=shortcut&name=存入 KeepEssence`（调试版也叫回这个名字）。用户登录并点「允许」后，网页用
   `shortcuts://run-shortcut?name=存入 KeepEssence&input=text&text=keepessence-approve:<短码>` 把指令叫回来。指令领取仅存入的凭据，
   用同一个操作键提交，存一次。网页没能自动跳回时，手动运行一次任一版本都会接着存。
3. **以后每次**：直接 `POST /v1/items`（`Idempotency-Key` 为本次操作键），不打开浏览器，前台还是来源 App。
   回执按 Core 的 `status` 加 `item_id` 判。回执丢了就保留操作键，下次运行（任一版本）接着用同一个键，Core 里仍是一条。
4. **授权**：只有 Core 回 `unauthorized` 才重新配对。凭据仅能存入，可以在「设备」里撤销。

## 没拿到网址时（静默版）

| 导入时的设置 | 做什么 |
| --- | --- |
| 画面（默认；填别的也按画面） | 第一个动作截屏，存成图片条目，不问 |
| 剪贴板 | 不截屏；剪贴板是公开 http(s) 链接就存链接，不是就通知「未保存：剪贴板里没有公开的网页链接。」 |
| 不存 | 不截屏、不读剪贴板，通知「未保存：这次没拿到网址，你选了没网址时不存。」 |

改设置：编辑指令，第一个「文本」动作里的字。

## 存当前画面

1. 截屏转成 JPEG（质量 0.7，去掉元数据），和操作键一起记在 iCloud Drive「快捷指令」文件夹（`…-screen.jpg`、`…-pending.txt` 里的 `KE3I`）。第一次授权回跳、回执丢了，都用这张图和这个键接着存。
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

静默版：`saved`、`duplicate` 不发通知；`saved_image_skipped_quota` 照发（部分存入）。调试版每个出口都弹出阶段和结果，不发通知。

## 结束和重试

截图和 `KE3I` 待存记录写下以后，每个出口不是「结束」就是「可重试」。

**结束**（这次存入不会再重放）：先通知，再把待存记录写成占位，存图时再用占位覆盖 `…-screen.jpg`，然后退出。链接模式没有截图文件，只清待存记录。

| 出口 | 通知 |
| --- | --- |
| 收到回执：`saved` / `saved_image_skipped_quota` / `duplicate`（要有 `item_id`） | 静默版只有 `saved_image_skipped_quota` 发通知；调试版弹出回执 |
| `POST /v1/assets` 回 `too_large` | 当前画面超过 3 MB，没有存入。 |
| `POST /v1/items` 回 `bad_request` | 未保存：KeepEssence 拒绝了这次存入。 |
| 有 `KE3I` 记录，但截图文件已经读不到 | 没拿到当前画面，没有存入。请再轻点两下背面试一次。 |

**可重试**（截图、`KE3I` 记录和原操作键都留着，下次运行用同一个 `Idempotency-Key` 重放）：

| 出口 | 通知 |
| --- | --- |
| 没收到回执：连接断了（指令报错停下），或回来的不是 Core 的结果（没有 `item_id`），或 `conflict`（同一个键还在处理）等其他错误 | 还没确认是否存入。请再运行一次「存入 KeepEssence」核对，同一条不会重复存。（连接断了时由 iOS 报错；「上次结果」记为 `sent_unconfirmed`） |
| 读不出截图的大小或 SHA-256 | 没读出当前画面的大小或校验值，没有存入。请再运行一次。 |
| `POST /v1/assets` 没给 `asset_id`、签名地址不对，`PUT` 或 `complete` 回了错误 | 当前画面没传完。请再运行一次「存入 KeepEssence」接着存这张图。 |
| `unauthorized`（附件或条目）：清掉凭据，重新申请短码、打开授权页；授权完成前的各个出口 | 授权页 / 授权还未完成… / 暂时无法申请 KeepEssence 授权… |
| 还没处理完上一次存入时又分享了别的链接 | 还有一次存入没收到回执… |

截图写下之前就停下的出口（取消、设为不存、剪贴板没有链接、没截到图、转 JPEG 失败、生成操作键失败、分享来的不是公开链接）什么都没写，不用清。

每次截屏的字节都不一样，同一画面再触发一次会新增一张图，这是预期行为。

## 限制

- 拿不到页面正文和选中文字。截图里是什么就存什么，不做识别。
- Safari 前台时 iOS 是否把当前网页交给「轻点背面」触发的指令，要在实机上验。没交的话静默版按导入时的设置处理（默认存当前画面），不会拿剪贴板顶替。
- 只接受公开的 http(s) 链接：拒绝本机名、IP、带账户信息的地址，长度不超过 2000。
- 一次存入没收到回执之前，再分享别的链接会提示先运行一次指令，把上一次处理完；这时轻点背面也是先把上一次存完，不截新的。
- 首次授权回跳落在「快捷指令」App，不是来源 App，因为 iOS 不能跳回任意 App。只有这一次例外。
- 改了指令名字，网页就叫不回来，要手动运行一次。
