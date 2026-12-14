# internal-qa#196 甲路件：候选件和读数（2026-12-14，ms）

**还没放出。** 这是给 KE v2 cto、tester、Ke 复核和 KE v2 用户体验看的候选件，不是网站上的那一份：`public/ios` 和 `latest.json` 没动。
版本名 `r8.3`、文件名、件里和页面上的每一句话都是暂用的；改件里的字要重签，sha256 会变。

构建器：`ios/build_public.py`，web `e1d04c175112ff656ca03ec2e779fa10c486c441`。macOS 27.2.1（26B131）。没签名的那份造了两遍，逐字节相同。

| 文件 | 字节 | sha256 |
| --- | --- | --- |
| `存入 KeepEssence.unsigned.shortcut`（签名前） | 58,490 | `8817f49d7eabb86da132aaa356ab210c93128eeba9d80c8470dec30d903d0db6` |
| `存入 KeepEssence.shortcut`（经 Apple 签） | 56,727 | `35240cbc9d7c33e40f37a03ae89ce31e74339813b9a14b74a7334222539c1440` |

## 件里的话（只有中文，和旧件一样）

- 接上了：「接上了。以后在哪儿都能直接存。」
- 没接上：「还没接上 KeepEssence，这次没存上。你要存的东西还在原处。回到安装页，照着接一次，再存就行。」
- 凭据失效：「和 KeepEssence 的连接断开了，这次没存上。回到安装页，照着接一次，再存就行。」
- 剪贴板里还是那一把存入码（旧件原有的一句，没改）：「剪贴板里的像是密码或验证码，没有存它。截屏已存入」

## 签名前那份件里读到的（`ios/build_public.py --read`）

- 导入问题：**0 个**。
- 第 0 个动作：「文本」，**是空的**（0 个字）。平时就是空的；手工贴进一把存入码，件按它走，一个文件动作都不跑。
- 读一个文件：`KeepEssence-save-code.txt`，不写位置（iCloud 云盘「快捷指令」文件夹），不弹选择框，没有这个文件不报错。
- 写一个文件：同一个名字，不写位置，不问存哪儿，覆盖。
- 整份文件里像凭据的字：**0 处**。
- 517 个动作（旧件 450 个，UUID 没变，＋ 新加 67 个，在 8 处）。

## 签名

- `python3.11 ios/build_public.py --sign <目录>`（里面是 `shortcuts sign --mode anyone`）：第一次就成，56,727 字节。
- 文件头：`AEA1`，头 2,203 字节，只有 `SigningCertificateChain` 一项；三张证书：`c13976decb0d419aa4c13b75a0ff7b49`（一串字，不是人名）、
  `Apple System Integration CA 4`、`Apple Root CA - G3`。

## 没导入，把签好的文件解开对了一遍

`aea decrypt -sign-pub <第一张证书的公钥>`（这一步同时验了签名）→ `aa extract` → `Shortcut.wflow`。和构建器造的比：

- 517 个动作逐个相等；导入问题 0 个；第 0 个动作的字仍是空的。
- 签名多出一项 `WFQuickActionSurfaces = []`，改了一项 `WFWorkflowClientVersion`（`2607.1.3` → `5114.0.6.204`）。别的键都一样。

## 页面各状态的图（`page/`，都是替身数据）

`"way": "connect"` 只在用例里有，网站上没有。412 宽的手机尺寸（Playwright 的 Pixel 7，带 iPhone 的 UA），Chromium；不是 iPhone 的 Safari。

| 图 | 是什么 | 哪台机器 |
| --- | --- | --- |
| `connect-1-first.png` | 「账户」里那一段，按之前（「装不上？」展开） | Mac |
| `connect-1-card.png` | 「今天」上的卡，按之前 | Mac |
| `connect-2-added.png` | 按了「添加快捷指令」之后 | Linux 容器（字体不同） |
| `connect-3-run.png` | 再按了「接上」之后 | Linux 容器 |
| `connect-held.png` | 浏览器不肯在这么晚收存入码：请再点一次 | Linux 容器 |
| `connect-late.png` | 卡：按过安装、回到页面一分钟 | Mac |
| `connect-has-it-fold.png` | 「账户」：这部手机已经装好，「遇到问题？」展开 | Mac |
| `connect-no-manage.png` | 没有「管理」权限的设备 | Mac |

按了会把存入码放进剪贴板的那几张是在 Linux 容器里拍的：这台 Mac 上不往剪贴板里放东西。

## 没量过的（都要真机）

- 这份件没有导入过任何手机或模拟器，一趟都没跑过。自测是替身手机、替身 core。
- 从网站装、第一次接上、之后原地存（分享／剪贴板／Safari 前台）。
- 没开 iCloud 云盘时什么样（模拟器上是系统自己的框 `Location Doesn’t Exist`，#132 c7457807604；真机没量）。
- 写文件要不要问、问什么；`shortcuts://run-shortcut?name=…`（不带输入）在 27.0 上跑不跑；页面自己开始的下载在 Safari 里起不起。
