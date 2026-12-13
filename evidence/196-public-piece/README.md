# internal-qa#196 乙路件：候选件和读数（2026-12-13 晚，ms）

**还没放出。** 这是给 KE v2 cto、Ke 复核和 KE v2 用户体验看的候选件，不是网站上的那一份：`public/ios` 和 `latest.json` 没动。
导入问题的字和「还没接上」那一句是占位的，定了字要重签，这两个文件的 sha256 会变。

构建器：`ios/build_public.py`，web `01431d2711fe35936072c97a8bfbd44a813a30a8`（PR web#290）。macOS 27.2.1（26B131）。

| 文件 | 字节 | sha256 |
| --- | --- | --- |
| `存入 KeepEssence.unsigned.shortcut`（签名前） | 52,331 | `8e55865b0748d02f63dac950b225b23cf1bad073de75f6ca68561fc9b3b6cc74` |
| `存入 KeepEssence.shortcut`（经 Apple 签） | 52,828 | `781f16b12cfca643eb909b0b3365e643163e7adce3ad7e7c95bc25bbc8527bf3` |

## 签名前那份件里读到的（`PlistBuddy` 直接读文件，和 `ios/build_public.py --read` 读到的一致）

- 导入问题：**1 个**。`Category = Parameter`，`ActionIndex = 0`，`ParameterKey = WFTextActionText`，没有 `DefaultValue`（不带预填的答案）。
- 第 0 个动作：`is.workflow.actions.gettext`（「文本」），`WFTextActionText` **是空的**（0 个字）。
- 整份文件里像凭据的字：**0 处**。`kd_` 只出现一次，是问「这是不是一把凭据的样子」的那条正则（`\Akd_[A-Za-z0-9_-]{32,64}\z`）。
- 456 个动作（旧件 450 个 ＋ 新加 6 个）。

## 签名

- `python3.11 ios/build_public.py --sign <目录>`，里面是 `shortcuts sign --mode anyone`：第一次就成，**退出码 0**，约 5 秒，52,828 字节，`-rw-r--r--`。
- 文件头：`AEA1`，头 2,205 字节，只有 `SigningCertificateChain` 一项；Apple 的三张证书，第一张的名字是一串数字（不是人名）。
- 同一份没签名的件再签一次得到的字节不同（第二次 52,824 字节）：每签一次是另一份文件。留的是第一次的。

## 没导入，把签好的文件解开对了一遍

`aea decrypt -sign-pub <第一张证书的公钥>`（这一步同时验了签名）→ `aa extract` → `Shortcut.wflow`（52,882 字节）。和签名前那份比：

- 456 个动作逐个相等；导入问题相等；第 0 个动作的字仍是空的；像凭据的字 0 处。
- 多一个顶层键 `WFQuickActionSurfaces = []`；`WFWorkflowClientVersion` 从 `2607.1.3` 变成 `5114.0.6.204`（签名那一步写的）。别的都相同。

## ms 上没做的

没导入库、没运行、没碰剪贴板。库里的条数签前签后都是 60，没有叫「存入 KeepEssence」的。两次签名前后各读了一次剪贴板的变更计数（只读那个数）：
紧挨着签名的那一次前后相同（2595、2595）。签名在本人临时目录里留下的那一份（就是签好的文件，逐字节相同）当场删了。

## 只有真机量得出的（没验）

添加时导入问题那一屏出不出、存入码贴不贴得进、`Add Shortcut` 点不点得动；跳过那一问以后按一下，是不是就那一句通知；
填了凭据以后把这一条再共享出去，凭据带不带出去。
