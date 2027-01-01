# 一个提交的浏览器用例，在 GitHub 的机器上跑（web#722）

复核一张 PR 时，仓库的整套和其中的若干文件以前都在 imac 上跑，一次一个浏览器，排在锁后面（`docs/e2e-lock.md`）：一趟整套占锁一个半小时，别人的短跑排在它的各片后面。其中不靠 imac 的那部分——无头 Chromium、对着替身核心——现在可以交给 `.github/workflows/e2e-commit.yml`：给它一个提交，它在 GitHub 的机器上跑，不碰 imac 的锁。

它只在手动起的时候跑，不拦任何合并，也不是必过的检查。`ci.yml` 和它那两个必过的 job（`check`、`install-e2e`）没有因为它改动。

## 怎么起

```sh
# 整套：e2e/ 下全部文件，desktop 和 phone 两个 project，分 5 片并着跑（只在下面「整套什么时候起」那三种时候起）
gh workflow run e2e-commit.yml --ref main -f sha=<40 位提交号> -f by="<谁起的>"

# 只跑几个文件
gh workflow run e2e-commit.yml --ref main -f sha=<40 位提交号> -f by="<谁起的>" \
  -f files="e2e/today.spec.ts e2e/web-286.spec.ts"

# 再只要名字里带某段话的用例、只要一个 project
gh workflow run e2e-commit.yml --ref main -f sha=<40 位提交号> -f by="<谁起的>" \
  -f files="e2e/qa-46.spec.ts" -f grep="8. the signed-in devices" -f project=desktop

# 同一条用例连着跑 60 遍，一趟顶 60 趟（查不稳的用例时用，见下面「同一条用例连着跑很多遍」）
gh workflow run e2e-commit.yml --ref main -f sha=<40 位提交号> -f by="<谁起的>" \
  -f files="e2e/qa-46.spec.ts" -f grep="8. the signed-in devices" -f project=desktop -f repeat_each=60

# 在 WebKit 里跑（web#949）：project 给 webkit-desktop 或 webkit-phone，必须同时给 files 或 grep
gh workflow run e2e-commit.yml --ref main -f sha=<40 位提交号> -f by="<谁起的>" \
  -f files="e2e/web-904.spec.ts" -f grep="in English the new sentences" -f project=webkit-desktop -f repeat_each=10
```

| 参数 | 是什么 |
| --- | --- |
| `sha` | 跑哪个提交的用例，40 位小写，必填。GitHub 上有的提交都行：分支的头、`main` 上的提交 |
| `files` | 不给就是整套。给的话是 `e2e/` 下的用例文件名，空格隔开；只认 `e2e/<名字>.spec.ts` 这一种写法，提交里没有这个文件就不跑 |
| `grep` | 不给，或者用例名字里要带的一段话，原样交给 Playwright 的 `-g`。一行，最多 200 个字符 |
| `project` | 不给就是 `desktop` 和 `phone` 两个。或者 `desktop`，或者 `phone`。或者 `webkit-desktop`、`webkit-phone`（web#949，见下面「在 WebKit 里跑」），这两个必须同时给 `files` 或 `grep`。别的不认 |
| `repeat_each` | 不给就是每条用例跑 1 遍，整趟和没有这个参数的时候一样。给的话是 1 到 100 的整数，只认数字本身（`60`；`060`、`6e1`、`60.0`、前后带空格的都不认）：每条用例连着跑这么多遍，交给 Playwright 的 `--repeat-each` |
| `by` | 谁起的：哪个 bot、哪条线程，或者哪个人。必填，写进 run 的名字里（所有 bot 是同一个号，GitHub 自己分不出） |

`gh workflow run` 不回 run 号。起完用 `gh run list --workflow e2e-commit.yml --limit 5` 找：run 的名字是 `cases of <提交号> the whole suite by <谁起的>`（不是整套的写 `a list`）。给了 `repeat_each` 而且不是 1 的，`by` 前面多一段 ` x<遍数>`，比如 `cases of <提交号> a list phone x60 by <谁起的>`。

要跑「PR 合进 `main` 之后的样子」，给 GitHub 替这张 PR 算的那个合并提交：`gh api repos/KeepEssenceApp/web/pulls/<PR 号> --jq .merge_commit_sha`。先看它的两个父提交是不是当时的 `main` 头和 PR 头（PR 或 `main` 动过之后 GitHub 会重算）。这种提交用 `git fetch origin <提交号>` 取得到（2026-12-28 试过一个）；在这个工作流里还没跑过。

几张复核可以同时起，互相不取消。

## 在 WebKit 里跑（`project=webkit-desktop`／`webkit-phone`，web#949）

- **怎么选**：`-f project=webkit-desktop`（1280 宽的桌面）或 `-f project=webkit-phone`（390 宽的手机），同时给 `files` 或 `grep`。一趟只有这一个 project。
- **不给 `project` 时和以前一样**：`desktop` 和 `phone`，只装 Chromium，命令和环境里一个字不多。
- **整套不在 WebKit 里跑**：只给 project、不给 `files` 也不给 `grep`，`which cases` 当场拒（`project webkit-desktop is to come with files or a grep`）。这两个 project 列出的文件里，只有 `ci.yml` 按标题点的那些用例在 WebKit 里跑过，其余的没人看过。
- **跑在哪**：选了 WebKit，各片跑在镜像里（ticket 959）：`mcr.microsoft.com/playwright:v<版本>-resolute`，和 `ci.yml` 的 `e2e-webkit-leg` 同一个，`<版本>` 读的是被测提交的 `package-lock.json` 里 `@playwright/test` 那一项。镜像里 WebKit、系统依赖、字体都有，什么也不装；主机上的字体那几步和 `the fonts and the browser of this run` 那一步（量 Chromium 的）不跑。以前在主机上现装 WebKit，排字和镜像里的不一样：同一个提交 web-904-phone 的 360、320 两条这里红、CI 绿（ticket 952）。
- **怎么知道真跑在 WebKit 上**：每片的日志里有三处。`WebKit, in place of Chromium` 那一步打出镜像名（`the image of this job: …`）、镜像的浏览器目录里有什么（`the browsers of this run: …`）和浏览器自己报的名字、版本（`the cases of this part run in: webkit <版本>`）；`the cases of this part` 那一步第一行是 `e2e-commit: the project webkit-desktop, which runs in WebKit (KE_E2E_WEBKIT=1)`；用例每一行开头是 `[webkit-desktop]`。
- **文件要在那个 project 里**：`playwright.config.ts` 的 `testMatch` 里没有的文件，在那个 project 里一条也列不出来，`which cases` 会说「asked for and no case of it is in the plan」，不跑。
- 这是 Linux WebKit，和 `ci.yml` 的 `e2e-webkit-leg` 同一个容器镜像；不是真 Safari。

## 同一条用例连着跑很多遍（`repeat_each`，web#336）

一条用例偶尔才红一次，要读它的红率，或者要证明修好之后连着很多遍都绿，就得同一条跑几十遍。没有这个参数的时候只能起几十趟：每趟都是 3 个 job（`which cases`、一片、`the table`），每个 job 向上取整到分钟计费，60 趟最少 180 个 runner 分钟，其中绝大部分花在检出、装依赖、构建上，不在用例上。给 `repeat_each=60` 是**一趟顶 60 趟**：job 还是那 3 个，检出、装依赖、构建各一次，多出来的只有那一片里用例本身跑的时间。

它怎么跑：

- 列用例、切片的时候每条只算一遍，和不给的时候是同一份清单（带着 `--repeat-each` 去列，同一条用例会在同一行名字下出现很多遍，排不成片）。只有真正跑那一片的那条命令多带一个 `--repeat-each=<遍数>`。遍数记在计划里（`plan.json` 的 `repeat`）。
- 每片预计的用时按遍数乘上去。**没有哪个 job 因此多给时间**：`which cases` 10 分钟、一片 45 分钟、`the table` 5 分钟，和原来一样。带了遍数之后哪一片预计超过 30 分钟，在 `which cases` 里就红掉，一个浏览器都不起：减遍数，或者少给几条用例。不带遍数的照旧，不管预计多久都跑。
- 一片里只要有一遍红，这一片就红。汇总表数的是「遍」不是「条」（表头写 `runs`），红的用例只列一行，后面写 `red 11 of 60` 这样的数。
- `the table` 的核对也按遍数来：清单里每条用例要恰好跑了这么多遍，多了、少了（比如那一片半路被掐）都红。
- 红的那几遍的 trace 照旧在 artifact `e2e-commit-traces-<n>` 里。

不给，或者给 `1`：交给 Playwright 的每一条命令、计划、汇总表、核对的每一行字，都和没有这个参数的时候一样（`tests/e2e-commit.test.ts` 里逐条命令钉着）。

要记住的两点：

- 红率跟机器有关。GitHub 的机器上读到的红率，和 imac 上、别的机器上读到的不能直接比；「修之前 60 遍里红几遍、修之后 60 遍全绿」要在同一种机器上各跑一趟。
- runner 分钟照下面「总 runner 分钟怎么算」算。遍数只用在查不稳的用例上，给 `files`／`grep` 圈到那一条或那几条；整套带遍数，五片多半都过 30 分钟那条线，起不来。

## 整套什么时候起

KE v2 cto 2026-12-28 在 web#722 定的（c8139755622），Ke 复核照它起。**只在三种时候起整套：**

1. 慢通道 PR 的「要合的头」；
2. 每夜；
3. 改到共用的东西：`src/api.ts`、假 core、`playwright.config`、路由、样式 token。

别的时候只起改动牵到的文件，用 `files`／`grep`（上面后两条命令）。

「每夜」那一趟在哪跑，这条裁定没有改：照旧在 imac 上（下面「留在 imac 的」一节，`docs/e2e-lock.md`），不是用这个工作流起。

## 总 runner 分钟怎么算

也是 cto 在 web#722 定的（c8135619729、c8136620072、c8139755622、c8140316953）：

- **算合计**：web 复核在 imac 上实跑的分钟（读数里取的是占锁的分钟），加上它在 GitHub 上起的 run 的分钟，和搬之前最近 3 天的同一组复核比。GitHub 这一边 `e2e-commit.yml` 和复核起的 `e2e-broken.yml` 都算；只算前一样会把账算小，底数里本来就含改坏（c8140316953）。
- **允许比搬之前升到 +10%。**
- **GitHub 那一边按每个 job 向上取整到分钟的数算**，因为 GitHub 是这么计费的。
- **达标看量的数，推的只作参考；判达标的是 cto。量下来还过线，报 cto。**

一趟整套有多贵：7 个 job，实跑 87–89 分钟，向上取整 91–93 分钟（2026-12-28 同一个提交量了三批）。

2026-12-28 的读数，出处是 web#550 的 c8139464277：搬之前 72 小时是 972.3 分钟（量的），搬之后推出来是 1052.4 分钟，+8.2%。离 +10% 那条线还有 17 分钟，不够多起一趟整套。

这一次（web#722）怎么判：Ke 复核照新跑法跑的头两轮（2026-12-28）只作早期信号；拿来判的是合并后 72 小时量的数，2026-12-31 出，见 web#722。

### 怎么数，照着能重算

合计＝**imac 那一半**＋**GitHub 那一半**。两半用同一个窗（从哪一刻到哪一刻，含头不含尾），数法不一样。

**imac 那一半：一个总秒数除以 60，不取整。** 秒数是在窗里入队的 web 复核各趟占锁的秒数加起来，由 `dev/lockwait.py --window=<起>,<止>` 打出来，就是 `web review lines, the turns of the requests queued in the window, whole: … s with the lock = … min` 那一行。怎么拷记录、怎么跑、哪些线算 web 复核，见 `docs/e2e-lock.md`「等锁的读数怎么算」。除以 60，留一位小数。这一半**不按趟、不按片、不按分钟向上取整**：向上取整是因为 GitHub 按分钟计费，只是 GitHub 那一半的事。

**GitHub 那一半：每个 job 各自向上取整到分钟，再加起来。**

1. **列出窗里的 run。** 算的是这两份工作流里**起的钟点（`created_at`）落在窗里**的 run，一份工作流列一次：

   ```
   gh api --paginate "repos/KeepEssenceApp/web/actions/workflows/<e2e-commit.yml 或 e2e-broken.yml>/runs?created=<起>..<止>&per_page=100" \
     --jq '.workflow_runs[] | [.id, .run_attempt, .created_at, .status, .display_title] | @tsv'
   ```

   `<起>`、`<止>` 在这里写成 UTC（`2026-12-25T03:17:52Z`）。这个范围两头都含，起的钟点正好等于 `<止>` 的那一趟不算。还没跑完的（`status` 不是 `completed`）等它完了再数。一次查询最多给 1000 个 run，一份工作流在一个窗里比这多，就把窗拆成几段各列一次。
2. **认出复核起的。** 两份工作流的 run 的名字（`display_title`）都以 ` by <起的人在 by 里填的字>` 结尾。**`by` 后面以 `Ke 复核` 开头的是复核起的，只有这些算进合计。** 别的线起的（coder 的、为对照另起的）不在「同一组复核」里：要报就另列一张表，不加进来。
3. **一个 run 数它的各个 job。**

   ```
   gh api "repos/KeepEssenceApp/web/actions/runs/<run 号>/jobs?per_page=100" --jq '[.jobs[] | select(.conclusion != "skipped" and .started_at != null and .completed_at != null) | ((.completed_at | fromdate) - (.started_at | fromdate))] | "\(length) \(map(. / 60 | ceil) | add) \(add)"'
   ```

   打出三个数：几个 job，各 job 向上取整到分钟后加起来的分钟数，原始的秒数。一个 job 的秒数是 `completed_at − started_at`，是它有了机器之后的那一段，排机器的时间不在里面。1 秒到 60 秒算 1 分钟，61 秒算 2 分钟。跳过的 job（`skipped`）和没有起止钟点的不算。
4. **列成表，一行一个 run**：跑的是什么（run 的名字里有）、几个 job、取整后的分钟、原始秒数；最后一行合计。GitHub 那一半就是「取整后的分钟」那一栏的合计。

**重跑过的 run。** `…/runs/<run 号>/jobs` 缺省只给**最后一次**的 job（`filter=latest`），所以**数的是每个 run 最后一次的 job**，前几次的不在里面。第 1 步列出来的 `run_attempt` 大于 1 的就是重跑过的，在表里标出来。底数那一窗（下面第一条）里这两份工作流没有重跑过的 run。以后的窗里有的话，前几次的分钟算不算还没有定过：把是哪几趟、差多少分钟报给 cto。

**拿已有的数对一下自己数得对不对。**

- 底数，窗是 `2026-12-25T14:17:52+1100` 到 `2026-12-28T14:17:52+1100`（列 run 时写 `2026-12-25T03:17:52Z..2026-12-28T03:17:52Z`）：GitHub 那一半是复核起的 17 个 run、207 个 job，取整后 **378** 分钟（原始 16455 秒，合 274.2 分钟）；imac 那一半 35657 秒，**594.3** 分钟。合计 **972.3 ＝ 378 ＋ 594.3**。GitHub 那一半也不取整的话是 868.5 ＝ 274.2 ＋ 594.3，只作参考，拿来比的是前一个。
- 一张慢通道 PR 的例子（web#722 的 c8152653558）：8 个 run、58 个 job，取整后 152 分钟，原始 7390 秒。

## 一趟做什么

1. `which cases`：先把给的参数按上表的规矩过一遍，不合规矩就在这里红掉，什么都不跑；再检出那个提交，列出用例（不起浏览器），切片。整套切成用时相近的 5 片（和 `e2e-motion.yml` 一样是 5）；不是整套的，按每片约 7 分钟切，最多 5 片，多数是 1 片。给了 `repeat_each` 的，用时按遍数乘上去再切，哪一片预计超过 30 分钟也在这里红掉。
2. `part <n> of <m>`：一片一台机器，并着跑。检出那个提交、构建、跑这一片的用例，`--workers=1 --retries=0`。用的是 imac 上整套分片的那个 `dev/e2e-whole.mjs`：开跑前先核对这一片要跑的用例和计划里写的是同一批。有一条红，这一片就红。
3. `the table`：把各片的结果汇成表，并核对清单里每条用例恰好在一片里跑了一遍。有用例没跑、跑了两遍，或者哪一片没交报告，这个 job 红。

跑的是什么：

- `desktop` 和 `phone` 两个 project，都是无头 Chromium；对着替身核心（不给 `BASE_URL`）；不开动效（和 imac 上一样，`KE_E2E_MOTION` 不设）。
- 不给 `project` 时 `webkit-phone`、`webkit-desktop` 不跑；点了其中一个才跑它，而且只跑它（上面「在 WebKit 里跑」）。
- `e2e/real-core.spec.ts` 照列照跑，但它对着替身核心整份自己跳过，表里记在「skipped」。这样条数和 imac 上整套的条数对得上。
- 工具（`dev/e2e-commit.mjs`、`dev/e2e-whole.mjs`）用的是起这趟 run 的那个分支上的，不是被跑的那个提交的；所以比这个工作流早的提交也能跑。

## 结果在哪读

- **汇总表**在 run 的 summary 里（run 的网页最上面）：每片、每个 project 各多少条过、红、跳过，每片用例跑了多久，红的逐条列名字。
- 同一张表也存成 artifact **`e2e-commit-table`**（`table.md`，加上核对用的 `check.txt`），给读不到 summary 的人和脚本：`gh run download <run 号> -n e2e-commit-table -D <目录>`。
- 每片的 Playwright json 报告是 artifact `e2e-commit-part-<n>`；计划（哪一片跑哪些用例）是 `e2e-commit-plan`；红了的那一片另有 `e2e-commit-traces-<n>`（trace）。
- artifact 都留 7 天。
- 各 job 什么时候排上、什么时候有机器、跑了多久：`gh api repos/KeepEssenceApp/web/actions/runs/<run 号>/jobs`。

## 留在 imac 的（哪一样、为什么留）

| 哪一样 | 具体是什么 | 为什么留 |
| --- | --- | --- |
| WebKit | `webkit-phone` 这个 project 的用例：`web-434-webkit.spec.ts`（只有 WebKit），`web-574-page.spec.ts`、`web-586-page.spec.ts`、`web-604-page.spec.ts` 在 `webkit-phone` 里的那一份（这三个文件在 `desktop`、`phone` 里的那一份搬了）。还有复核自己在 docker 里跑的 WebKit | **web#722 的裁定点名留在 imac**。不是技术上搬不了：这四个文件 `ci.yml` 的 `e2e-webkit` 已经在 GitHub 上跑，复核也说它那一样不靠 imac（web#722 的 c8135755987） |
| 真 core | `real-core.spec.ts`（第一句是 `test.skip(FAKE, …)`，对着替身核心整份跳过）；复核对本机真 core 起的各趟 | 要一个真的 core 和它的登录凭据（`BASE_URL` 等）。这个工作流不用任何 Secret，也不该有 |
| 真切标签页 | 复核自己的做法：在带窗口的真浏览器里真的切走标签页。**仓库的用例里没有这一样** | web#722 的裁定点名留。照复核说的，它要带窗口的浏览器（挂着 Playwright 的页面一直是 visible，量不成） |
| 要 imac 屏幕的 | 复核自己的做法：带窗口的 Chrome／Edge 里的剪贴板权限等。**仓库的用例里没有这一样** | web#722 的裁定点名留 |

哪些文件是留下的，以代码为准，不以这张表为准：`playwright.config.ts` 里 `webkit-phone` 的 `testMatch`，和 `real-core.spec.ts` 的第一句。`e2e/` 下其余的用例文件，在 `desktop` 和 `phone` 里的都搬。现在各有多少条，这样数（Mac 上要带 `KE_E2E_CLIPBOARD=1` 才和 Linux 上一样多）：

```sh
npx playwright test --list --reporter=json                    # desktop、phone
KE_E2E_WEBKIT=1 npx playwright test --list --reporter=json    # 加上 webkit-phone
```

2026-12-28 在 `main` 的 `efe4b963` 上数过一遍：`e2e/` 共 129 个文件、5253 条；`desktop` 和 `phone` 两个 project 128 个文件、5232 条（各 2616），其中搬的 127 个文件、5210 条，`real-core.spec.ts` 22 条（11 × 2）；`webkit-phone` 4 个文件、21 条。用例天天在加，这几个数只是那一刻的：同一天早一个提交（`efb969c1`）上是 5239／5218／5196，差的 14 条是 `web-286.spec.ts` 新加的。逐个文件的表（`efb969c1` 那一刻的）在 web#722 的 c8136389074 里。

每夜 02:00–03:40 那一趟整套照旧在 imac 上（`docs/e2e-lock.md`），不归这里。

「同一条用例连着跑很多遍」以前也在这张单子上，web#336 之后这个工作流接了：`repeat_each`，见上面那一节。

**复核在 imac 上跑、这个工作流现在也不接的**（不是因为靠 imac，是它只收一个提交、只跑仓库里的用例）：

- PR 的用例放到父提交上跑（先红）：要两个提交拼在一起。
- 复核自己的改坏样本：要搬的话走已有的 `e2e-broken.yml`（`list_json`）。
- 探针：不在仓库里的用例文件。

## 搬过来要知道的坑

复核在 web#722 的 c8135755987 里记过的：

- **无头 Chromium 默认拒绝剪贴板的写权限，页面走的是退路**；给了权限才走主路。仓库只在 Mac 上撇开点名剪贴板的文件（`e2e/clipboard-files.ts`），Linux 上照跑，所以这里跑的是「没给权限」的那条路，和 imac 上无头跑的一样；带窗口的浏览器里给了权限的那条路在这里量不到。
- **`e2e/digest.spec.ts:97` 和钟点有关**（web#689）：有些钟点单跑必红，每夜 02:00 那个钟点是绿的。runner 不挑钟点。2026-12-28 随 web#689 修过；跑比那早的提交会撞上。
- **runner 没有中文字体**，量中文折行的用例必红。`part` 这个 job 有装字体那一步（和 `ci.yml`、`e2e-motion.yml` 的一样，web#406），以后往这个工作流里加 job 也要带。

这个工作流写的时候拿不准、还没有读数的：

- 点名剪贴板的 19 个文件在 GitHub 的无头 Chromium 上是不是都过。依据只有一条：`e2e-motion.yml` 每夜在 GitHub 上跑整个 `e2e/`，12-25 到 12-27 三趟里红的那三片的日志里，这些文件的用例过了 498 条、红了 2 条，红的都是下面这一条。
- `e2e/install-way-web.spec.ts:106`（`phone`）已知不稳，web#336 开着；GitHub 的每夜 12-26、12-27 各红过一次。在这里红了，对着 web#336 读，不要读成「GitHub 和 imac 不一样」。
- 用例里 Node 这一侧的钟是 runner 的（UTC），imac 上是悉尼时间。页面的时区和语言是配置里写死的（`Asia/Shanghai`、`zh-CN`），不跟机器走。没发现哪条用例靠 Node 这一侧的时区，也没有逐条证明过。
- GitHub 的机器和 imac 的字体不是同一份，量宽度的用例理论上可能不同。

## 它不做的、没守住的

- **只给信得过的提交起。** 它跑的是那个提交自己的代码：装依赖、构建、用例，都是那个提交里的。自己人写的、读过的提交可以起；外面来的 PR 的提交，没读过之前不要起。
- 它不知道这个提交自己的 CI 绿没绿，不拦重复：同一个提交同一份清单起两遍，就是两趟。
- 表只进 summary 和 artifact，不贴到 PR 上（它没有写 PR 的权限）。
- GitHub 上也要排机器。一趟整套是 7 个 job，机器紧的时候排队的时间不算在「用例跑了多久」里，要从上面那条 `gh api …/jobs` 里读。
- 一趟要多少 runner 分钟，见上面「总 runner 分钟怎么算」；和 imac 上同一个提交的结果差在哪，见 web#550 上的三批对照。
