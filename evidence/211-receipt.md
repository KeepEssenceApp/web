Chrome 158.0.8127.108

# web#211 Galaxy S23 真机回执

Galaxy S23 真机（SM-S911B，Android 17），Chrome 普通标签页，竖屏，系统字号 115%。前后字体与系统语言读数一致。本地构建提交 `2966f99caca07f52e1ec5b919026abd1c5edb438`，由浏览器的 /version.json 读回。本地合成测试账户经 ms 环回服务和 USB adb reverse 访问。

| 截图 | 标签宽度（CSS px，按顺序） | 行布局 | 首行余量（CSS px） | innerWidth | 标签栏 clientWidth / scrollWidth | 构建提交 | 判定 |
| --- | --- | --- | ---: | ---: | ---: | --- | --- |
| [中文直达设置](211-zh-direct.png) | 助手 30.4010、规则 30.4010、设备 30.4010、我的月历 60.8021、通知 30.4010、账户 30.4010 | 6 | 25.1927 | 360 | 328 / 328 | `2966f99caca07f52e1ec5b919026abd1c5edb438` | 通过 |
| [中文点按「账户」](211-zh-account.png) | 助手 30.4010、规则 30.4010、设备 30.4010、我的月历 60.8021、通知 30.4010、账户 30.4010 | 6 | 25.1927 | 360 | 328 / 328 | `2966f99caca07f52e1ec5b919026abd1c5edb438` | 通过 |
| [英文「账户」](211-en-account.png) | Assistants 76.0260、Rules 40.0885、Devices 56.2812、My calendar 87.9219、Notifications 92.1510、Account 59.6667 | 4+2 | 13.6823 | 360 | 328 / 328 | `2966f99caca07f52e1ec5b919026abd1c5edb438` | 通过 |

首行余量为标签栏内容区右边界减去首行最右标签右边界。[三张截图对应的逐标签 DOMRect](211-measurements.json)

Chrome DevTools Rendered Fonts 读回英文六标签的实际字体为 `Roboto-Regular`。[六个标签的字体原始读数](211-english-readbacks.json)

英文标签栏横划前后，标签栏 `scrollLeft` 和页面 `scrollX` 均为 0，六个标签的横坐标一致。[横划前后的滚动读数和各标签横坐标](211-english-readbacks.json)

英文依次点六个标签，六次均记录了四加二的行布局和坐标比对结果 `positionsMatch: true`。每次点按后各标签独立的 `left`、`top` 原始读数没留。中文留有直达设置和点按「账户」两次记录。[英文账户基准坐标和六次点按记录](211-english-readbacks.json)

英文截图后，用设置 › 账户 › 语言切回中文。页面 `zh-Hans`、语言控件 `zh`、测试账户持久设置 `zh` 均已读回。

12 Pro 未验。当前构建仅经 S23 的 USB adb reverse 可达。

本轮测试标签、ADB 转接与本地服务已关闭并读回，共用锁于 05:30:35 AEDT 归还。
