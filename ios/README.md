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
构建逻辑来自原 tester 的 r4（`keepessence-iphone-capture/r3/build.py`），r5 只改了发布名、回跳标记、入口标签和提示文字，动作序列与 r4 相同。

## 流程

1. **入口**：分享菜单选「存入 KeepEssence」，或在「设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下」绑定这个指令。
2. **第一次（或授权失效）**：先把链接和这次的操作键记在 iCloud Drive「快捷指令」文件夹，再申请一次 `client=shortcut`、`requested_tier=save` 的短码，
   打开 `/approve?code=…&from=shortcut&name=存入 KeepEssence`。用户登录并点「允许」后，网页用
   `shortcuts://run-shortcut?name=存入 KeepEssence&input=text&text=keepessence-approve:<短码>` 把指令叫回来。指令领取仅存入的凭据，
   用同一个操作键提交原链接，回执「已存入 KeepEssence」。网页没能自动跳回时，点「回到快捷指令」，或者手动运行一次指令，都会接着存。
3. **以后每次**：直接 `POST /v1/items`（`Idempotency-Key` 为本次操作键），只发通知，不打开浏览器，前台还是来源 App。
   回执按 Core 的 `status` 加 `item_id` 判：`saved` →「已存入 KeepEssence」，`duplicate` →「这条链接已存过」。
   回执丢了就保留操作键，下次运行接着用同一个键，所以首次接续不会被误报成「已存过」。
4. **授权**：只有 Core 回 `unauthorized` 才重新配对。凭据仅能存入，可以在「设备」里撤销。

## 轻点背面能拿到什么

| 当前情况 | 指令拿到的 | 结果 |
| --- | --- | --- |
| iOS 把屏幕内容交给指令（指令声明了「接收屏幕内容」，类型限 URL 和 Safari 网页），比如 Safari 前台 | 当前网页的 URL | 直接存，不弹确认；优先于剪贴板 |
| iOS 没给屏幕内容（大多数非 Safari App：微信、小红书等） | 剪贴板里的一条公开 http(s) 链接 | 先弹框显示链接，确认后才存；iOS 可能先问「允许粘贴」 |
| 两样都没有 | 什么也没有 | 通知「没拿到当前网页链接…」，不存 |

限制：

- 拿不到页面正文、选中文字和截图。r5 不存图片：Core 的图片要先 `POST /v1/assets` 声明大小和 SHA-256，再上传、完成，在指令里还没做稳，留到下一版。
- Safari 前台时 iOS 27 是否把当前网页交给「轻点背面」触发的指令，要在实机上验。没交的话会走剪贴板分支，但会先弹框显示链接，不会悄悄存错。
- 只接受公开的 http(s) 链接：拒绝本机名、IP、带账户信息的地址，长度不超过 2000。
- 一条链接没确认存入之前，换别的链接分享会提示先运行一次指令，把上一条处理完。
- 首次授权回跳落在「快捷指令」App，不是来源 App，因为 iOS 不能跳回任意 App。只有这一次例外。
- 改了指令名字，网页就叫不回来，要手动运行一次。
