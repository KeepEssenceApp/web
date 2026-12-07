# web#193 Galaxy S23 真机回执

Galaxy S23（SM-S911B，Android 17）→ Chrome 普通标签页（com.android.chrome，158.0.8127.108）→ KeepEssence 设置。2026-12-08 03:31–03:36 AEDT。竖屏，候选实读 360 CSS px、DPR 3，线上使用同一设备及浏览器。

**结论**　候选 `73b05a044653dfdc419f3cb5e9914bf67848cb72` 和线上六页均为中文一行，六个标签都在屏内，「账户」没有独占第二行。切换后各页对应标签保持高亮。候选标签栏可见宽和内容宽均为 328 CSS px。线上「通知」页在标签栏内向左滑动后，六个标签的坐标未变。

候选通过 adb reverse 打开 ms 本地精确提交的构建，搭配仓库自带的合成核心，用 S23 Chrome 裁取标签栏。线上在本轮新标签内经 Android 点按和截图，只保存标签栏裁图。测试时线上公开发布元数据报 `1.25.1`（`eba5f6289ecb0bfd111326baf2b147dc409a834d`）。[线上发布元数据](https://keepessence.app/version.json)

| 页面 | 候选 PNG | 线上 PNG |
| --- | --- | --- |
| 助手 | [候选](evidence/candidate-assistants.png) | [线上](evidence/online-assistants.png) |
| 规则 | [候选](evidence/candidate-rules.png) | [线上](evidence/online-rules.png) |
| 设备 | [候选](evidence/candidate-devices.png) | [线上](evidence/online-devices.png) |
| 我的月历 | [候选](evidence/candidate-calendar.png) | [线上](evidence/online-calendar.png) |
| 通知 | [候选](evidence/candidate-notify.png) | [线上](evidence/online-notify.png) |
| 账户 | [候选](evidence/candidate-account.png) | [线上](evidence/online-account.png) |

[候选坐标](evidence/candidate-measurements.json) · [线上坐标](evidence/online-measurements.json) · [线上滑动读回](evidence/online-scroll-check.json) · [验收标准](standard.md)

本轮两个测试标签已关闭并读回。本地服务已停止，共用锁已于 03:36:41 AEDT 归还。
