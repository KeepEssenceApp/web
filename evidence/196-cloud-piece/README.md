# internal-qa#196 甲路件：候选件和读数（2026-12-14，ms；18:45 重签的这一份）

**还没放出。** 这是给 KE v2 cto、tester、Ke 复核和 KE v2 用户体验看的候选件，不是网站上的那一份：`public/ios` 和 `latest.json` 没动。
这一份顶替 17:37 的那一份（56,727 字节，`35240cbc…1440`，一个文件大家用的那一稿）：那一份不要再用。

和上一份不同的三处（cto c7691041691、c7691126385，用户体验 c7691112777）：

1. **凭据文件一台设备一个**：`KeepEssence-save-code-<设备名>.txt`。没有自己那个文件的设备就是没接上，别台的文件不读。
2. **件里三句是用户体验的定稿**（下面）。
3. **接上成功后清空剪贴板**：只在文件真写成、说「接上了」的那一支里。

构建器：`ios/build_public.py`，自 web `1bb620b` 起没再动；web#348 已经合进 `main`（头 `0b76cb1`，合并提交 `c32ba75`），在那上面又造了一遍，
还是这个 sha256。macOS 27.2。没签名的那份前后造了多遍，逐字节相同（页面那条线在 `2951427` 上自己也造了两遍，#196 c7691524203）。
放出的那一半（`public/ios`、`latest.json`）在 web#349，开着，没合：下面签好的那一份和 web#349 里的逐字节相同。

| 文件 | 字节 | sha256 |
| --- | --- | --- |
| `存入 KeepEssence.unsigned.shortcut`（签名前） | 59,401 | `34a81e5c520eb43bc574a68415d6a455fb8500246e23910f2959a2afd078e97b` |
| `存入 KeepEssence.shortcut`（经 Apple 签） | 57,227 | `f060bf1c6f28c4243b5465e36f7f72c8670f3b2fab58d54a3f186a1d37c7d11d` |

## 件里的话（只有中文，和旧件一样）

- 接上了：「接上了。这部手机以后在哪儿都能直接存。」
- 没接上：「还没接上 KeepEssence，这次没存上。你要存的东西还在原处。打开 KeepEssence，在「设置」的「账户」里接一次，再存就行。」
- 凭据失效：「和 KeepEssence 的连接断开了，这次没存上。你要存的东西还在原处。打开 KeepEssence，在「设置」的「账户」里接一次，再存就行。」
- 件最前面那条注释（只有在编辑器里打开才看得到，什么都不做）也改了字，说文件一台设备一个；它不在用户体验定稿的三句里。

## 签名前那份件里读到的（`ios/build_public.py --read`）

- 导入问题：**0 个**。
- 第 0 个动作：「文本」，**是空的**（0 个字）。平时就是空的；手工贴进一把存入码，件按它走，一个文件动作都不跑（cto 留的退路）。
- 读一个文件：`KeepEssence-save-code-‹设备名称›.txt`，设备名里不是字母、数字、`.`、`_`、`-` 的字符换成 `_`；不写位置
  （iCloud 云盘「快捷指令」文件夹），不弹选择框，没有这个文件不报错。
- 写一个文件：同一个名字，不写位置，不问存哪儿，覆盖。
- 往剪贴板放东西的动作：1 个，放的是一段空的「文本」。
- 整份文件里像凭据的字：**0 处**。
- 523 个动作（旧件 450 个，UUID 没变，＋ 新加 73 个，在 8 处）。

设备名怎么变成文件名，自测里写死的九例：

| 设备名 | 文件 |
| --- | --- |
| `iPhone` | `KeepEssence-save-code-iPhone.txt` |
| `Kim’s iPhone` | `KeepEssence-save-code-Kim_s_iPhone.txt` |
| `Kim's iPhone 12 Pro` | `KeepEssence-save-code-Kim_s_iPhone_12_Pro.txt` |
| `小明的 iPhone` | `KeepEssence-save-code-小明的_iPhone.txt` |
| `iPad_2-mini.5` | `KeepEssence-save-code-iPad_2-mini.5.txt` |
| `a/b:c\d` | `KeepEssence-save-code-a_b_c_d.txt` |
| `../../x` | `KeepEssence-save-code-.._.._x.txt` |
| `📱 Phone` 加一个换行 | `KeepEssence-save-code-__Phone_.txt` |
| 空名字 | `KeepEssence-save-code-.txt` |

## 签名

- `python3.11 ios/build_public.py --sign <目录>`（里面是 `shortcuts sign --mode anyone`）：第一次就成，57,227 字节。
- 文件头：`AEA1`，头 2,204 字节，只有 `SigningCertificateChain` 一项；三张证书：`b20eb39c26564f51b48b8fbf7c74f921`（一串字，不是人名）、
  `Apple System Integration CA 4`、`Apple Root CA - G3`。

## 没导入，把签好的文件解开对了一遍

`aea decrypt -sign-pub <第一张证书的公钥>`（这一步同时验了签名）→ `aa extract` → `Shortcut.wflow`。和构建器造的比：

- 523 个动作逐个相等；导入问题 0 个；第 0 个动作的字仍是空的。
- 签名多出一项 `WFQuickActionSurfaces = []`，改了一项 `WFWorkflowClientVersion`（`2607.1.3` → `5114.0.6.204`）。别的键都一样。

## 页面各状态的图（`page/`，都是替身数据）

12 张，由 KE coder 做页面那一半的那条线在 Linux 容器里拍的（Playwright `v1.65.1-noble`，Chromium，手机尺寸，带 iPhone 的 UA；
不是 iPhone 的 Safari），拍的是什么以它的回执为准。上一份里的 8 张是 `e1d04c1` 的页面，已经换掉。

- 9 张是 web `2951427` 的页面（用户体验定稿的字和排法），#196 c7691524203。这 9 张在 `0b76cb1` 上没有重拍。
- 3 张是 web `0b76cb1` 的页面（「装不上？」里按了「添加快捷指令」之后卡不再跳回没按过的样子），#196 c7692137505：
  `connect-late-fold-open`、`connect-late-fold-pressed`、`paste-late-fold-pressed`（最后一张是 `way: "paste"` 的同一条路）。

我这边只打开看过两张：`connect-2-added.png` 和 `connect-late-fold-pressed.png`。

`connect-1-first`、`connect-1-card`（按之前：「账户」里那一段、「今天」上的卡）、`connect-2-added`、`connect-2-card-added`（按了「添加快捷指令」之后：
「账户」里、卡上；后一张是新加的）、`connect-3-run`（再按了「接上」之后）、`connect-held`、`connect-late`、`connect-has-it-fold`、`connect-no-manage`。

`"way": "connect"` 只在用例里有，网站上没有。

## 没量过的（都要真机）

- 这份件没有导入过任何手机或模拟器，一趟都没跑过。自测是替身手机、替身 core。
- 从网站装、第一次接上、之后原地存（分享／剪贴板／Safari 前台）。
- **这一份新带来的三样**：① 「设备名称」在 27.0 上原地取不取得到，取到的是不是「设置 › 通用 › 关于本机 › 名称」里的那个；
  ② 文件名交的是一个变量（不是写死的名字）时，读和写是不是还不弹框、不切前台（12-07 量 3 量的是写死的名字；r5–r7.4 这样读写过，也是从分享表、轻点背面跑，留在原 App 里；这一份没量）；
  ③ 复制一段空的「文本」是不是真把剪贴板清空了（没清的话，接上以后再按一下听到的是「像是密码或验证码」，存入码也还在剪贴板里）。
- 没开 iCloud 云盘时什么样（模拟器上是系统自己的框 `Location Doesn’t Exist`，#132 c7457807604；真机没量）。
- 写文件要不要问、问什么；`shortcuts://run-shortcut?name=…`（不带输入）在 27.0 上跑不跑；页面自己开始的下载在 Safari 里起不起。

## 已知，没有处理的两件（自测里各有一例）

- 同一个 Apple 账户下**两台设备同名**（比如都叫「iPhone」）：还是共用一个文件。设备名是件手里唯一能分开两台设备的东西。
- **设备改了名**：新名字下面没有文件，件说「还没接上」，要再接一次；旧名字的那个文件留在原处。
