# iPhone 快捷指令「存入 KeepEssence」（internal-qa#132）

签名件：`public/ios/存入 KeepEssence.shortcut`，上线后的下载地址
`https://keepessence.app/ios/%E5%AD%98%E5%85%A5%20KeepEssence.shortcut`。导入后的名字必须是「存入 KeepEssence」，
授权页按这个名字把指令叫回来。

## 构建与签名

```sh
python3.11 ios/build.py /tmp/ke.unsigned.shortcut          # 需要 Python ≥ 3.10，输出可逐字节复现
shortcuts sign --mode anyone --input /tmp/ke.unsigned.shortcut --output "public/ios/存入 KeepEssence.shortcut"
```

签名件里没有任何账户信息。`--simulator-fixture` 只用于隔离模拟器测试（回环地址、临时状态），不能发给用户。
构建逻辑来自原 tester 的 r4（`keepessence-iphone-capture/r3/build.py`）。r5 只改了发布名、回跳标记、入口标签和提示文字；r6 加上「存当前画面」（见下）。
授权、凭据和待存记录沿用 r5 的文件名，从 r5 换成 r6 不用重新授权。

## 流程

1. **入口**：分享菜单选「存入 KeepEssence」，或在「设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下」绑定这个指令。
2. **第一次（或授权失效）**：先把链接和这次的操作键记在 iCloud Drive「快捷指令」文件夹，再申请一次 `client=shortcut`、`requested_tier=save` 的短码，
   打开 `/approve?code=…&from=shortcut&name=存入 KeepEssence`。用户登录并点「允许」后，网页用
   `shortcuts://run-shortcut?name=存入 KeepEssence&input=text&text=keepessence-approve:<短码>` 把指令叫回来。指令领取仅存入的凭据，
   用同一个操作键提交原链接，回执「已存入 KeepEssence」。网页没能自动跳回时，点「回到快捷指令」，或者手动运行一次指令，都会接着存。
3. **以后每次**：直接 `POST /v1/items`（`Idempotency-Key` 为本次操作键），只发通知，不打开浏览器，前台还是来源 App。
   存当前画面时先走 Core 的附件接口，见下面「存当前画面」。
   回执按 Core 的 `status` 加 `item_id` 判：`saved` →「已存入 KeepEssence」，`duplicate` →「这条链接已存过」。
   回执丢了就保留操作键，下次运行接着用同一个键，所以首次接续不会被误报成「已存过」。
4. **授权**：只有 Core 回 `unauthorized` 才重新配对。凭据仅能存入，可以在「设备」里撤销。

## 轻点背面能拿到什么

| 当前情况 | 指令做什么 | 结果 |
| --- | --- | --- |
| iOS 把屏幕内容交给指令（指令声明了「接收屏幕内容」，类型限 URL 和 Safari 网页），比如 Safari 前台；或从分享菜单进来 | 拿当前网页的 URL | 直接存链接，不弹框，不截屏 |
| iOS 没交 URL（大多数非 Safari App：微信、小红书等），剪贴板里有一条公开 http(s) 链接 | **先截屏**，再弹一次选择框，标题里显示剪贴板链接：「存剪贴板链接 / 存当前画面 / 取消」 | 按用户选的存；iOS 可能先问「允许粘贴」，这时截屏已经做完 |
| iOS 没交 URL，剪贴板里没有可用链接 | **先截屏**，再弹选择框：「存当前画面 / 取消」 | 选了才存图，不会悄悄存，也不会拿剪贴板顶替画面 |

截屏是没交 URL 时的第一个动作，排在选择框、「允许粘贴」和任何通知之前，所以截到的是触发那一刻的画面，不含指令自己的提示。
选「取消」或关掉选择框，什么都不存，截图也不留。

## 存当前画面

1. 截屏转成 JPEG（质量 0.7，去掉元数据），和操作键一起记在 iCloud Drive「快捷指令」文件夹（`…-screen.jpg`、`…-pending.txt` 里的 `KE3I`）。第一次授权回跳、回执丢了，都用这张图和这个键接着存。
2. `POST /v1/assets`：`sha256`（小写十六进制）、`bytes`、`content_type: image/jpeg`。
   - `upload`：把图 `PUT` 到 Core 给的签名地址（`Content-Type: image/jpeg`），再 `POST /v1/assets/{id}/complete`。
   - `stored`：同样的字节已经存过，不再上传。
   - `over_quota`：不上传，照样存条目，Core 回 `saved_image_skipped_quota`。
   - `too_large`（超过 3 MB）：通知「当前画面超过 3 MB，没有存入。」
3. `POST /v1/items {kind: "image", asset_id, entry: "ios-shortcut"}`，`Idempotency-Key` 用第 1 步记下的同一个键。
4. 回执（要有 `item_id`）：
   - `saved` →「当前画面已存入 KeepEssence」
   - `saved` 且 `message_key` 是 `saved_image_skipped_quota` →「已存入。图片没存入：超出存储配额。」（Core 原话，不报「已存入 KeepEssence」）
   - `duplicate` →「这张图已存过」
   - 没收到回执：保留操作键和图，下次运行同一个键重放，Core 回第一次的结果。
   - 收到回执后清掉待存记录，手机上那张截图用占位内容覆盖，不留。
5. 上传或完成失败：通知「当前画面没传完…」，记录保留，再运行一次接着存同一张图。

每次截屏的字节都不一样，同一画面再触发一次会新增一张图，这是预期行为。

## 限制

- 拿不到页面正文和选中文字。截图里是什么就存什么，不做识别。
- Safari 前台时 iOS 27 是否把当前网页交给「轻点背面」触发的指令，要在实机上验。没交的话走截屏 + 选择框，不会悄悄存错。
- 只接受公开的 http(s) 链接：拒绝本机名、IP、带账户信息的地址，长度不超过 2000。
- 一次存入没收到回执之前，再分享别的链接会提示先运行一次指令，把上一次处理完；这时轻点背面也是先把上一次存完，不截新的。
- 首次授权回跳落在「快捷指令」App，不是来源 App，因为 iOS 不能跳回任意 App。只有这一次例外。
- 改了指令名字，网页就叫不回来，要手动运行一次。
