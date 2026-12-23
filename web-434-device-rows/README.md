# 「设置 › 设备」：登录过的设备、以前接上的助手（示意图状态 14–17）

分支 `feat/device-rows-434` 的 `a916e78` 上拍的（改了用户体验拦的 8 处字和图标之后，全部重拍），对假 core；名字都是编的，图里没有钥匙。上一版（`cc05e03` 上拍的 126 张）在这个分支的 `2b83149`。
文件名：`状态-语言-机型-深浅.png`。手机 390 宽、电脑 1440 宽；中文浅色深色，英文只拍浅色。共 156 张。

| 文件名开头 | 是什么 |
|---|---|
| `14-devices` | 设备列表，这台设备那行点开 |
| `14-devices-closed` | 都没点开 |
| `14-whole-page` | 整页从头（钥匙块在上） |
| `14-row-other-open` | 别的行点开 |
| `14-row-only-me` | 这台设备只有自己一次登录 |
| `14-renaming` / `14-rename-failed` | 改名；名字没存上 |
| `14-row-revoked` / `14-others-revoked` / `14-revoke-failed` | 撤掉一行；撤掉另外几次；没撤成 |
| `14-expired-row` | 已失效的行 |
| `15-stale-ask` / `15-stale-failed` | 把很久没用的都撤掉：确认；没撤成 |
| `16-stale-done` | 都撤掉之后 |
| `17-earlier` / `17-earlier-all` | 以前接上的助手；展开全部 |
| `17-remove-ask` / `17-remove-failed` / `17-removed` | 撤掉：确认；没撤成；撤完 |
| `17-local-merged` | 本机多次接入并成一行；从没来过的助手（第 4 处：还没来过） |
| `17-local-some-left` | 并成一行的有一次没撤成（第 2 处：撤掉了 2 次，还有 1 次没撤成…） |
| `17-never` | 从没来过的助手一个；本机接了两次、一次都没来过的一个（第 4、11 处） |
| `14-one-other` / `14-one-other-revoked` | 这台设备另外只有 1 次登录：按钮；撤掉之后的通知（第 12 处，看英文那几张） |
| `15-stale-ask-one` | 很久没用的只有 1 行时的确认（第 12 处，看英文那几张） |
| `14-no-rows` | 一行都不剩（第 14 处）。假 core 总有这台设备那一行，这张是拦住请求、回一个空列表拍的 |

## 这一版改了的 8 处，各看哪张
| 处 | 图 |
|---|---|
| 1 | `17-remove-failed` |
| 2 | `17-local-some-left` |
| 4 | `17-local-merged`、`17-never` |
| 7 | `14-revoke-failed` |
| 11 | `17-never` |
| 12 | `15-stale-ask-one-en-*`、`14-one-other-en-*`、`14-one-other-revoked-en-*` |
| 13 | 每一张有设备行的图；`15-stale-ask` 弹层里的那几行也是同一个图标 |
| 14 | `14-no-rows` |
