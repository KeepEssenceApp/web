# 改坏对照的 run：用脚本派，不手敲（web#603、web#626）

改坏对照（`.github/workflows/e2e-broken.yml`，web#550）以前靠手敲 `gh workflow run e2e-broken.yml …` 起，一份清单一趟，先后和「同一份别发两遍」靠发的人自己记。PR #602 的头上有过一次：半分钟里起了八趟，本 PR 自己那份清单不在最前，事后从 GitHub 的记录里分不出是谁发的（所有 bot 是同一个号）。

现在用 `dev/e2e-broken-dispatch.mjs` 派。先后、去重、回执由它守。只靠 `node` 和 `gh`，imac（Linux）和 ms 上一样跑。

## 怎么派

```sh
# 短边界批不用写，脚本自己排在最前；然后本 PR 自己那份清单（第一个写的就是），再其余
node dev/e2e-broken-dispatch.mjs send --sha <要改坏的提交，40 位> --by "Ke 复核" \
  dev/e2e-broken/web-586.json dev/e2e-broken/web-548.json dev/e2e-broken/web-574.json

# 跑完后只读一遍，把当时还没有的用时出齐；什么也不派
node dev/e2e-broken-dispatch.mjs receipt --sha <同一个提交> \
  dev/e2e-broken/web-586.json dev/e2e-broken/web-548.json dev/e2e-broken/web-574.json
```

| 参数 | 是什么 |
| --- | --- |
| `--sha` | 要改坏的提交，40 位小写 |
| `--by` | 谁发的：哪个 bot、哪条线程，或者哪个人。必填，写进 run 的名字里 |
| 清单 | 仓库里的 JSON 文件，从仓库顶上写起。**第一个**是本 PR 自己那份，它在短边界批之后单独走。短边界批不用写，也没有文件可写：脚本从清单项上的标记拼出来，排在最前（见下） |
| `--list-ref` | 清单从哪个分支／标签／提交读。不给就是 `--sha` 那个提交：清单跟着它对得上的代码走 |
| `--pr` | 各趟的表贴到哪张 PR；`none` 只留在 run 的汇总里。不给就是头正好是这个提交的那一张 |
| `--workflow-ref` | 跑哪个分支上的那份 workflow，缺省 `main`。只有合并前验这张 PR 自己时才指到别的分支 |
| `--wait` | `send` 最多等短边界批的样本拿到 runner 多少分钟，之后等第一份清单的样本又是这么多，缺省各 30 |
| `--receipt` | 回执另写一份到这个文件 |
| `--repo` | `owner/name`，不给就是当前检出的那个仓 |

`gh` 要登录在一个能起 workflow 的号上。脚本不读也不打印令牌。要换一个 `gh`（比如包了一层的脚本），设 `KE_GH=<路径>`。

回执是 Markdown，打在标准输出上；进度（派了哪份、还在等几个样本）打在标准错误上。脚本不替你把回执贴到 PR 上；每趟自己的那张表照旧由 workflow 贴。

**发和读回执都用 `main` 上的这份脚本**（把检出更新到含 web#722 的 `main`，或者从一份 `main` 的检出里跑；`--sha` 可以是任何提交）。web#722 之前的脚本读不了样本合了 job 的 run，见「没守住的地方」。

## 样本怎么分 job（web#722）

以前一个样本一个 job。点了用例名的样本（清单项里有 `grep`）只跑几秒到一分钟，却各自要半分钟装机器，各自按开了头的一分钟算。2026-12-28 同一个头上六份清单 36 个样本：48 个 job，按 job 向上取整 52 分钟，而 36 个样本自己的用例加起来 713 秒。

现在读清单的那个 job 把样本分好（`dev/e2e-broken.mjs` 的 `jobsOf`）：

- **短样本**（清单项里有 `grep`）：同一份清单的短样本合在一个 job 里，按清单里的先后一个接一个跑。一个 job 最多 10 个；多于 10 个就匀成几个 job（22 个是 8、7、7）。
- **跑整份文件的样本**（没有 `grep`）：照旧一个样本一个 job，各 job 并排跑。一份清单里只有一个短样本时，它也自己一个 job。
- **job 的名字**：单个样本的还是 `broken: <样本名>`；合起来的是 `broken: <第几个> of <这趟一共几个样本 job>, <第一个样本名> and <还有几个> more`，例如 `broken: 1 of 1, K1-limit-fifteen and 2 more`。
- **清单不用改，起法不变。** 分法只看清单项里有没有 `grep`。

合在一个 job 里，每个样本守住这几条：

- **每个样本都从那个提交原样起。** 上一个样本的那处改动逐字节写回去，它的构建和用例留下的东西（`dist/`、`test-results/` 这类）删掉，再问一遍 git：检出和第一个样本开跑之前一模一样，才跑下一个。不一样就停：这个 job 里后面的样本不跑，表里是 `no result`，这趟红。
- **每个样本自己最多 8 分钟。** 到点把它起的进程全停掉，它没有结果（表里写 `cut off at its 8 min`），下一个照跑。合起来的 job 时限是 5 分钟装机器加每个样本 8 分钟；单个样本的 job 还是 15 分钟。
- **结果一出就写下。** 每个样本的结果是它自己的一个文件（产物 `broken-result-<第几个 job>` 里的 `<样本名>.json`），它的用例一跑完就写。后面的样本红了、卡了、job 被掐了，都动不到它。
- **红绿的判法没变。** 每个样本照旧是它自己的那几条用例、两个项目、一个 worker、不重试，红绿只按它自己的结果算。一个 job 里有样本没照清单期望出来，这个 job 红，表里写是哪一个，别的样本的行不变。样本没被发现（一直绿）照旧算红。别的清单是别的 run，各出各的表、各自红绿。

每趟的表（run 的汇总里，和贴到 PR 的那条）是两张：上面每个样本一行，写它自己的红绿、几条红／几条跑了、它自己的用例从几点到几点、用了多久、在第几个 job；下面每个 job 一行，写 GitHub 记的排队多久、几点拿到机器、job 用了多久、怎么结束的。

出表的 job 末尾有两步：`every sample has a result`，有样本没结果就红；`every sample as the list expects`，有样本没照清单期望出来就红。脚本靠前一步认一趟 run 欠不欠样本。

runner 分钟怎么数没变：见 `docs/e2e-commit.md`「总 runner 分钟怎么算」。

## 样本在哪个 project 里跑（`"project"`，web#949）

清单的样本可以多写一个词：`"project": "webkit-desktop"`。可以写的是 `desktop`、`phone`、`webkit-desktop`、`webkit-phone`，一个样本一个；别的值读清单时就拒。

```json
{ "id": "D27-webkit", "edits": [ … ], "specs": ["e2e/web-827.spec.ts"], "grep": "answers the deletion with 404", "project": "webkit-desktop" }
```

- **不写就和以前一样**：Chromium 的 `desktop` 和 `phone` 两个 project 都跑，命令一个字不多。现有的清单不用改。
- **写了**：这个样本的用例只在那一个 project 里跑（命令里多一个 `--project=<它>`）。写的是 WebKit 的 project 时，用例带着 `KE_E2E_WEBKIT=1` 起（`playwright.config.ts` 只在这时有这两个 project）。
- **装什么看 job 里的样本**：读清单的 job 给每个样本 job 算出它在哪个浏览器里跑。一个 job 只有一种浏览器：短样本按浏览器分开并（Chromium 的并一个 job，WebKit 的并一个 job），不混。Chromium 的 job 照旧在 runner 主机上、读缓存装 Chromium。**WebKit 的 job 跑在镜像里（web#956）**：`mcr.microsoft.com/playwright:v<版本>-resolute`，和 `ci.yml` 的 `e2e-webkit-leg` 同一个；`<版本>` 读的是被测提交的 `package-lock.json` 里 `@playwright/test` 那一项（`ci.yml` 的 `playwright-version` 读的也是它）。镜像里浏览器和系统依赖都有，什么也不装；主机上的字体那几步（要 sudo）WebKit 的 job 不跑。为什么：主机上现装的 WebKit 和镜像里的排字不一样，同一个提交 web-904-phone 的 360、320 两条手发红、CI 绿（ticket 952 的回执）。
- **怎么知道真跑在 WebKit 上**：那个 job 的日志里，`WebKit, for the samples that name it` 一步打出浏览器目录里有什么和浏览器自己报的名字、版本（`the samples that name WebKit run in: webkit <版本>`）；样本开跑时有一行 `<样本名>: the project webkit-desktop, which runs in WebKit (KE_E2E_WEBKIT=1)`；用例每一行开头是 `[webkit-desktop]`。
- **起 WebKit 那一步最多 3 分钟（web#954、web#956）。** 这一步现在不装东西，只把镜像里的 WebKit 起一次、打出版本，平常几秒；时限留着，卡住了到 3 分钟就断：这个 job 红，它的样本没有结果，表里这些样本写「no result (环境准备失败（镜像里的 WebKit 没在时限内起来）…)」，汇总那一行另数「because the setup failed」有几个——和「用例没跑」（`did not run`：用例起了、一条也没匹配上）不是一回事。这一步没到 3 分钟就自己失败的，写「the setup failed: … ended in failure after N s」。**镜像没拉下来、容器没起来**（GitHub 自己的 `Initialize containers` 那一步红）另是一句，写「环境准备失败（WebKit 镜像拉取或启动失败）: the image that has WebKit was not pulled or its container did not start (N s)」。不重试：再发一趟就是了。以前主机上 `install --with-deps` 平常 23–38 秒，apt 源慢的时候跑过 707 秒（run 53102597783）。表是从 GitHub 对那个 job 各步的记录里按步名读的（`dev/e2e-broken.mjs` 的 `setupOf`），所以这一步的名字不要改。`e2e-commit.yml` 的同一步也是 3 分钟，也在同一个镜像里（ticket 959）。
- **分 job 的办法不变**（只看有没有 `grep`），job 的名字不变，`dev/e2e-broken-dispatch.mjs` 派法不变：它读清单用的是同一个 `readList`，认得这个词。
- 同一处改动要在 Chromium 和 WebKit 里各验一遍，就写两个样本（名字不同），一个不写 `project`，一个写。
- 用例文件要在那个 project 的 `testMatch` 里（`playwright.config.ts`），不然一条也不跑，那个样本是 `none`，和清单期望的 `red` 对不上，这趟红。

## 它守的四条

1. **CI 全绿才派。** 「全绿」：以这个提交为头的 `ci.yml` 的 run 至少有一趟，**每一趟**都跑完且是 success；并且每一趟里名叫 `e2e-webkit` 的 job 自己是 success（被跳过的 job 不会让整趟变红，所以单独核）。别的 job 不按名字核，以后拆成几个也一样。没绿就拒，一趟一行写明缺什么，什么也不派。
2. **先后：短边界批 → 第一份清单 → 其余。**（web#626）
   - 短边界批单独最先走。跑它的样本的每个 job 都拿到 runner（GitHub 的记录里那个 job 有了机器名）之后，才派第一份清单。
   - 第一份清单也单独走。跑它的样本的每个 job 都拿到 runner 之后，才派其余清单。
   - 样本合在一个 job 里时（web#722），那个 job 拿到 runner 就是它里面的样本都拿到了；回执和进度里数的仍然是样本（`N of M samples on a machine`）。
   - 每 15 秒看一次。每放下一步之前再核一遍 CI、再查一遍有没有别人已经派了。
   - 前面的清单已经有一趟了（这次之前就在）也一样要等：它的样本全拿到 runner，后面的才走。
3. **同一个提交＋同一份清单只有一趟。** 清单按「路径＋内容」认：同一路径、内容不同，算另一份。已有的那趟只要**在途**，或者**跑完且每个样本都有结果、表也出了**（样本红不红不论），就不再派，回执指到那一趟、写它是谁发的。**欠样本的 run 不算已有**：跑完了却有样本没结果，或表没出（被取消、被掐断、清单没读成，多半是这样），会重派，回执里写明是哪一趟、为什么不算。GitHub 标着 cancelled 但一个样本都不欠的那种，算已有，不重派。「每个样本都有结果」读的是那趟出表的 job 里 `every sample has a result` 那一步（web#722）；更早的 workflow 没有这一步，那种 run 照旧按每个样本自己的 job 读。**去重只按整份清单，不会少跑样本。** 短边界批没有路径，按「读标记的那个提交＋内容」认（见下）。
4. **回执。** 每份清单一行：run 的号和链接、这次新派的还是已有的、谁发的、触发时刻、现在怎样、下面几项用时；另有一张表把每趟的清单／样本／汇总三段分开写。

## 短边界批

把「一次改动给十秒」的那个数改掉的样本。现在三样：`K1-limit-fifteen`（在 `web-574.json`），`E1-limit-nine-and-a-half`、`E2-limit-fifteen`（在 `web-583.json`）。出处是 Ke 复核在 PR #593 上单独发的那一批（c8033797383）；「就这三样、不分通道每个头都先带」是 cto 定的（web#626 c8052429909）。

- **为什么先发**：web#550 要量的是这几样不被别的批挤着时排多久、跑多久。所以它先走，等它的样本都开跑了再放别的。
- **哪几样算短边界批，写在清单项上**：样本上加一行 `"boundary": true`。脚本里没有这三个名字，仓库里也没有另抄的一份。以后新加改时限的样，在它自己的清单里打上标记就进短边界批，去掉标记就出去，脚本不用动。标记只在 `dev/e2e-broken/` 这一层的 `.json` 里找。
- **怎么发**：一趟 run 只跑一份清单，三样却分在两份清单里。所以脚本读「读清单的那个提交」里 `dev/e2e-broken/` 下的每份清单，把带标记的样本按文件名、再按清单里的先后拼成一份，用 `list_json` 敲进一趟 run。拼出来的内容每次从原清单现读；敲进去的那份不带 `boundary` 这个字，哪一版 workflow 的工具都读得了。
- **怎么去重**：敲进去的清单在 run 的名字里没有内容。所以脚本同时把读标记的那个提交放进 `list_ref`——workflow 对敲进去的清单不读 `list_ref`，但照样把它写进名字：`broken <sha> a-list-typed-in at <提交> by <谁>`。再派时，脚本把名字里那个提交的带标记样本重读一遍：和这次拼出来的逐字相同，并且那趟的样本 job 就是这几样，才算同一批，不再派。样本合在一个 job 里时，job 的名字里只有第一个样本和个数，就按这两样对。在途、跑完、欠样本怎么算，和别的清单一样。
- **带标记的样本照旧也跟原清单跑**：脚本不从原清单里抽样本。所以这三样每个头上跑两遍，短边界批里一遍，原清单里一遍。全套因此多一趟、多 3 个样本 job，不同的样本一样不少：这张合并时 GitHub 上跑的是 13 份清单、142 样，原来 13 趟、142 个样本 job，现在 14 趟、145 个。
- **发不发短边界批只看一件事**：读清单的那个提交里有没有带标记的样本（脚本里 `shortBatchOf` 一处）。有就先发，不分通道、不分谁发、不管这次点名的是哪几份清单；同一个头只跑一趟。**没有跳过它的参数。**
- **提交里一个标记也没有**（分支还没含 web#626）：没有短边界批，照原来的顺序走——第一份单独先走，再其余；回执里写一行。不因此少跑任何一样。
- **两种情形什么也不派**（`REFUSED`，写明是哪份文件）：`dev/e2e-broken/` 下有一份清单读不出来——脚本没法知道它有没有带标记的样本，宁可不派，不悄悄漏；两份清单里带标记的样本重名——一趟 run 里的 job 按样本名认。
- **这趟自己贴到 PR 的那张表**，清单一栏写的是 `typed into the run`。是哪几样、各在哪份清单、在哪个提交读的，看回执里 The short batch 那一行。

## 回执里的几项怎么算

都取自 GitHub 对 run 和 job 的记录；钟点是悉尼时间。run 还在途时没有的项写「—」，跑完后 `receipt` 再读一遍就齐了。

| 回执的列 | 怎么算 |
| --- | --- |
| the list's job waited（**plan 等待**） | 从这趟 run 被触发，到读清单的那个 job（`which samples`）拿到 runner |
| from the trigger to a sample's machine | 从触发到各样本 job 拿到 runner，取中位和最长。它含 plan 等待、读清单的时间和样本自己排队的时间。样本合在一个 job 里的，一个 job 算一次 |
| a sample's job took | 各样本 job 从开跑到结束，取中位和最长。样本合在一个 job 里的，是那个 job 的用时，一个 job 算一次；每个样本自己用了多久，看那趟的表 |
| all jobs on machines（**runner 用时**） | 这趟里所有拿到过 runner 的 job，各自从开跑到结束，加起来 |
| from the trigger to the end | 从触发到最后一个 job 结束 |
| started by（**谁发的**） | 发的人自己报的那句 `--by`。所有 run 在 GitHub 上都是同一个号起的，**核不了真假** |

**三段分开的那张表**（web#626）：每趟 run 的三段各自排了多久、跑了多久，都取自 job 的记录。

| 段 | 是哪个 job | 排队（queued） | 执行（ran） |
| --- | --- | --- | --- |
| 清单 | 读清单的 job（`which samples`） | 从 run 被触发，到它拿到 runner（就是上表的 plan 等待） | 它开跑到结束 |
| 样本 | 各样本 job（`broken: <id>`，合起来的是 `broken: 1 of 3, <id> and 7 more`） | 从这个 job 被建出来（清单读完的那一刻），到它拿到 runner；取中位和最长 | 开跑到结束；取中位和最长 |
| 汇总 | 出表的 job（`the table`） | 从它被建出来（最后一个样本结束的那一刻），到它拿到 runner | 它开跑到结束 |

样本段的排队和上表的「from the trigger to a sample's machine」不是一个数：后者从触发算起，把清单段的排队和执行也算在里面。

回执还有两行先后：The short batch went first（短边界批最后一个样本拿到 runner 的时刻，和它之后那份清单被触发的时刻）；The order（第一份清单最后一个样本拿到 runner 的时刻，和其余清单里第一趟被触发的时刻）。这次没有新派出后面的清单时，对应的那一行不出。

回执里还有一节 **Which list and which samples each run ran**（2026-12-30 加的）：每趟 run 一行，写清单的路径和它在读清单的那个提交上展开出来的样本 ID；短边界批没有路径，写的是它那几个样本各标在哪份清单里，并说明它不是任何一份清单的验收。**拿一趟 run 当某张单的验收时，写 run 号加清单路径**，照那一节里的写法抄。同一个提交上，同一份清单路径的同一个样本被不止一趟 run 跑过的（按「提交＋清单路径＋样本 ID」算：同路径另一种内容的 run、又派了一遍的、没跑完整的、短边界批里跑过又随自己的清单跑的），那一节末尾各有一行 Ran more than once，只是提示，不拦派发；一个都没有就写一行 No sample … ran more than once。

有清单的样本合了 job 时，回执多一行 Samples that share a job：是哪几份清单，各几个样本、几个 job。

## 每趟 run 等第一个 job 等了多久（web#818）

GitHub 上有过「run 建好了、迟迟不出 job」：72 小时里 3 次，最长 48 分钟，回执里看不出等在哪一段。现在 `send` 和 `receipt` 的回执末尾多一节，`### How long each run waited for its first job`，这个提交自己的 `ci` 各趟和各份清单的 run 一趟一行，都带 run 号：

| 栏 | 怎么算 |
| --- | --- |
| from the run to its first job's start | run 建好（`created_at`；重跑过的按最后一次的 `run_started_at`）→ 最早开跑的那个 job 的 `started_at`。下面两段加起来 |
| no job yet | run 建好 → 它的第一个 job 被建出来（job 的 `created_at`）。**这一段就是「有 run 没 job」** |
| the job waited for its machine | 那个 job 建好 → 分到 runner 开跑（`started_at`） |
| the longest a job of the run waited for its machine | 这趟里等 runner 最久的那个 job，和它的名字 |

**「no job yet」超过 2 分钟的**（加粗），表下面单列一行：这一段从几点到几点、之后那个 job 又等了 runner 多久、**这一段里本仓有哪些 job 正在机器上**（哪趟 run、哪个 workflow、哪几个 job）和它们的 runner 标签（`labels`，括号里是 runner 组）。run 到现在还没有 job、也已经过了 2 分钟的，同样单列，写「and none yet」。别的仓的 job 从这里看不到，那一行里照实写了。

手动起的 `ci`（`gh workflow run ci.yml --ref <分支>`）没有别的回执，单看几趟 run 用：

```sh
node dev/e2e-broken-dispatch.mjs waits <run 号> [<run 号> …]
```

三处都**只读** run 和 job 的元数据：不起 run、不取消、不重跑，也不拿这些数拦任何东西；样本的门和必过的 job 没有因为它改动。同时段的别的 run 只在有一趟超过 2 分钟时才去问（多几次 API）；问不到就在那一行写问不到，回执照出。

## 退出码

| `send` | 是什么 |
| --- | --- |
| 0 | 每份清单都有一趟了（这次新派的，或已有的） |
| 1 | 被拒（CI 没全绿、参数或清单不对），或短边界批／第一份清单那趟坏了、被取消了，它后面的没派 |
| 3 | 等了 `--wait` 分钟，短边界批（或第一份清单）的样本还没都拿到 runner，它后面的没派。**原样再敲一遍**就从这里接着走，不会重派 |

`receipt` 只读：每份清单都有一趟是 0，否则 1。

## 没守住的地方

脚本守的是**用它的人**的顺序。

- **手敲 `gh workflow run` 绕得过三条**：CI 全绿才派、先后、去重——workflow 自己不查这三样（查要给 workflow 加读 Actions 的权限，这张单不加）。**绕不过的一条是谁发的**：workflow 把 `by` 列为必填，第一步见到空的就拒。手敲的 run 只要带了名字，脚本看得见，它跑过的那份清单不会再派。
- **从旧分支手敲（`--ref <web#603 之前的分支>`）四条都绕得过。** 那份 workflow 没有 `by`，run 也没有名字，脚本认不出它是哪个提交、哪份清单，去重看不见它。
- **合并之前起的那些 run 不参与去重**，同样因为没有名字。回执里会数出有几趟「没有名字，没看」。
- **手敲的 `list_json`（清单直接敲进 run）不参与去重**：名字里只有 `a-list-typed-in`，看不出内容。敲进去的 run 里脚本只认它自己发的短边界批（名字里带读标记的提交，内容和样本 job 都对得上）。
- **手敲时 `list_ref` 写的是分支名而不是提交**：事后分不清当时读到的是哪个内容。脚本不拿它当已有的一趟，回执里写明，清单照派。脚本自己派的一律给 40 位提交。
- **只往回看 30 天，且最多最新的 1000 趟**（GitHub 对一次按日期的查询只给这么多；碰到上限时回执里有一行）。
- **两边同一刻 `send` 同一份**：各自都查不到对方，会各起一趟。后结束的那份回执会把另一趟也列出来（has one run more），不会自己取消。
- **没有「硬要再发一次」的口子**：一份清单已有完整的一趟，脚本就不再派。
- **没有跳过短边界批的口子**：提交的清单里有带标记的样本，每个头就先带它一趟（现在 3 样）。只发自己一份小清单的人也一样。
- **清单带了标记，旧的工具就读不了它**：workflow 用的是它自己那个分支上的 `dev/e2e-broken.mjs`。`--workflow-ref` 指到还没含 web#626 的分支（或从那种分支手敲），读 `web-574.json`、`web-583.json` 会停在读清单那一步，说 `"boundary" is not a word of the list`——停得响，不会悄悄少跑。缺省的 `main` 没这回事。
- **旧检出里的派发脚本不知道短边界批**：碰到带标记的清单它直接拒；点名的清单都不带标记时，它照老顺序发，不带短边界批。用之前先把检出更新到含 web#626 的 `main`。
- **旧检出里的派发脚本读不了样本合了 job 的 run**（web#722 之前的那份）：它按 `broken: <样本名>` 一个一个找样本 job，在合起来的 run 里一个也找不到。等短边界批（或第一份清单）时它会一直等到那趟结束，然后停下，说 `ended … with 0 of N samples on a machine`，后面的清单不派；已经跑完的那趟它当成欠样本，再敲一遍又会多起一趟。**停得响，但白起了 run。发和读回执都用含 web#722 的 `main` 上的脚本。** 每个样本都自己一个 job 的清单（没有两个短样本）不受影响。
- **合起来的 job 只报第一个样本和个数**：认短边界批那一趟时，脚本按这两样对。有人手敲了一份清单，`list_ref` 正好写的是同一个提交，第一个样本和个数也都一样，会被当成短边界批。
- **手敲的 run 不守「短边界批先走」**：和别的先后一样，手敲绕得过。
- **脚本不判断通道，也不判断谁有资格发**：慢通道 PR 要合的头上只由 Ke 复核发、写的人预跑放在自己分支的头上——这两句它守不了，对谁都是同一条顺序。写的人要是先在要合的头上发了，Ke 复核再发同一份会被指到那一趟。
- **被重跑过的 run** 按最后一次尝试读：用时从那次尝试开始算，没被重跑的 job 带的是它当时那次的钟点。回执里标 attempt。

## 合并前验这份脚本自己

workflow 的改动（`by`、run 的名字）合进 `main` 之前，`main` 上那份还不认 `by`。验的时候指到自己的分支：`--workflow-ref <自己的分支>`，`--pr none` 或自己的 PR，清单挑小的。合并之后一律用缺省的 `main`。

web#626 起多一样：带标记的清单要认得 `boundary` 的工具才读得了，所以合并前在这张 PR 的头上验，同样要 `--workflow-ref <自己的分支>`。

### 同一个提交、同一份清单要再跑一趟做对照时

脚本不给起第二趟（去重），只能手敲，一份清单一趟。web#722 合并前就是这样拿同一个头、同样的六份清单，和合 job 之前的六趟对的：

```sh
gh workflow run e2e-broken.yml --ref <自己的分支> \
  -f sha=<要改坏的提交，40 位> \
  -f list=dev/e2e-broken/web-661.json -f list_ref=<读清单的提交，40 位> \
  -f pr=none -f by="<谁，为哪张 PR 的对照>"
```

- `pr` 一定给 `none` 或自己的 PR：不给的话，表会贴到头正好是那个提交的那张 PR 上。
- 原来那趟的清单是敲进去的（短边界批，或手敲的 `list_json`）：不要自己重拼，从那趟的产物 `broken-list` 里取 `list.json`，原样给 `-f list_json=…`，不给 `list` 和 `list_ref`。
- 手敲的这几趟不守 CI 全绿、先后、去重三条：先在单上说要起几趟、估多少分钟，起完把每趟的 run 号、几个 job、几分钟记下来。
- 带 `list` 手敲的这一趟有名字，之后回执会把它列成 has one run more；敲进去的那种没有名字，回执只数它一趟「没看」。
