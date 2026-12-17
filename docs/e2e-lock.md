# imac 上跑 Playwright：先排同一把锁（web#433）

imac 上几条线都起 Playwright：Ke 复核的整套和改坏对照、长时间重复跑、coder 本地的 e2e、每夜整套。同时跑会互相拖慢，偶尔红一条跟页面无关的用例。以前靠「看一眼机器上有没有别的 Playwright」互相让；现在都先排同一把锁：先到的先跑，后到的排队等，按到的先后轮。

这把锁只管先后。假核心的端口照旧各用各的（`docs/pitfalls.md`「端到端的假核心端口是固定的」）。

## 仓库里的入口

| 怎么起 | 走不走锁 |
| --- | --- |
| `npm run e2e`、`npm run e2e -- e2e/x.spec.ts --repeat-each=20` | imac 上缺省走 |
| `bash dev/e2e-lock.sh <任何命令>`（如 `bash dev/e2e-lock.sh npx playwright test -c 自己的配置.ts`） | imac 上缺省走 |
| 直接 `npx playwright test …` | **不走**。imac 上会在标准错误里提醒一行，不拦 |
| `npm run e2e:queue` | 不跑东西，只看：谁占着、占了多久、谁在排、最近 5 趟 |

走不走由 `dev/e2e-lock.sh` 定：`KE_E2E_LOCK=1` 走，`=0` 不走；没设时，机器名是 `imac` 且没有 `CI` 才走。CI（GitHub 的 runner）、Mac、别的机器上，脚本第一件事就是原样 `exec` 那条命令，不建目录、不写任何东西。CI 的各个 job 本来就直接起 `npx playwright test`，不经过它。

## 锁在哪，记在哪

目录固定，在所有检出之外：`~/.local/state/keepessence/e2e-lock/`（imac 上各会话和 Ke 复核是同一个系统用户，都读写得到）。第一趟走锁的会建它。

| 文件 | 是什么 |
| --- | --- |
| `lock` | 锁本身。`flock` 加在打开的文件上，由 `dev/e2e-lock.sh` 这个进程拿着，命令跑多久拿多久 |
| `queue/` | 每个在排的一份文件，名字是到的那一毫秒。按名字的先后轮 |
| `holder` | 现在占着的那一趟：进程号、几点拿到锁、几点到的、谁、命令（一行，制表符分开） |
| `runs.tsv` | 每一趟结束时写一行，见下 |

`runs.tsv` 第一行是栏名，之后一趟一行，制表符分开：

| 栏 | 内容 |
| --- | --- |
| `queued_from` | 到的钟点（本机时间，带时区，如 `2026-12-17T20:41:03+1100`） |
| `lock_at` | 拿到锁、开始跑的钟点 |
| `ended_at` | 结束的钟点 |
| `queued_s` | **排队等了多少秒**（`lock_at − queued_from`） |
| `ran_s` | **实际跑了多少秒**（`ended_at − lock_at`） |
| `exit` | 命令的退出码 |
| `who` | 谁起的：检出的路径；设了 `KE_E2E_WHO` 时是 `名字 @ 路径` |
| `pid` | `dev/e2e-lock.sh` 的进程号 |
| `command` | 跑的命令 |

没等到锁就走了的也有一行：`lock_at` 和 `ran_s` 是 `-`，`exit` 是 `left-queue`，`queued_s` 是白等的秒数。被 `SIGKILL` 直接杀掉的那一趟没有行。每一趟结束时脚本也在标准错误里说一句 `e2e-lock: waited 12 s, ran 340 s, exit 0`。

看：`npm run e2e:queue`，或 `column -t -s "$(printf '\t')" ~/.local/state/keepessence/e2e-lock/runs.tsv | tail`。

## 等多久，怎么放锁

- 缺省一直等。排队时每分钟在标准错误里说一句：等了多久、前面还有几个、现在谁占着占了多久。
- `KE_E2E_LOCK_WAIT=<秒>`：最多等这么久，过了就退出，退出码 75，命令没有跑。外面还包着一层会超时的（比如一条限时的后台命令），排队的时间也算在那个限时里：把 `KE_E2E_LOCK_WAIT` 设得比它小。
- **放锁不用做任何事。** 命令结束，脚本退出，锁就放开。进程不管怎么死的（崩了、被杀、机器重启），内核关掉它的文件，锁也就放开，没有要人手工清的东西；`holder` 和 `queue/` 里留下的旧文件不算数（看锁有没有人拿着，看的是锁本身），下一个到的会顺手清掉。
- 命令拿不到锁文件（脚本起它时关掉了那个描述符）。所以一趟被杀后留下的假核心（`node dev/fake-core.mjs`）不会替它占着锁。
- 要中途停一趟：停命令本身，或者停整个进程组（终端里 Ctrl-C、`timeout`、会话的停止都是这样）。只给 `dev/e2e-lock.sh` 发 `TERM`，它等命令结束才退；只 `kill -9` 它，锁放开了而命令还在跑，别这样做。
- 已经在锁里的命令再经过这把锁（比如一份走了锁的脚本里又 `npm run e2e`），直接跑，不会自己等自己。

## 不在这个仓库里的入口怎么接（Ke 复核的 `qm*.sh`、每夜整套等）

在起 Playwright 的那一行前面加一段，一行：

```
KE_E2E_WHO=ke-review bash <脚本>/e2e-lock.sh npx playwright test …原来的参数…
```

- 那一行前面本来有 `env …` 或变量的，加在它们前面就行：`KE_E2E_WHO=ke-review bash <脚本>/e2e-lock.sh env -u BASE_URL -u CI REVIEW_PORT=$PORT npx playwright test -c pw.review.config.ts …`。
- `<脚本>` 是任何一份带 `dev/e2e-lock.sh` 的 web 检出（`main` 在 web#433 合并之后的都有）。脚本只有这一个文件，不依赖检出里别的东西；锁的目录是固定的，所以从哪份检出、哪个目录起，排的都是同一把锁。
- 要跑的检出比这次合并早（复核一个还没跟上 `main` 的分支）：存一份 `main` 的脚本在自己的工作区里用，`git -C <任一 web 检出> show origin/main:dev/e2e-lock.sh > <自己的目录>/e2e-lock.sh`。
- 一份脚本里连着起好几次 Playwright、中间不想被别人插进来的（改坏对照的一整轮）：把整份脚本包进去，`KE_E2E_WHO=ke-review bash <脚本>/e2e-lock.sh bash qm2.sh`。里面每一次再经过锁都直接跑。整轮算一趟，两个数也只记一行；一轮很长时别人就等一整轮，要不要这样包由起的人看着办。
- `KE_E2E_WHO` 写自己是谁（`ke-review`、`nightly`、会话名），`runs.tsv` 和「谁占着」里看得到。
- 每夜整套另外带 `KE_E2E_NIGHTLY=1`（见下「每夜 02:00–03:40」）；别的都不带。
- 接了锁之后，原来「等机器上 60 秒没有别的 Playwright 再起」那一步可以拿掉：等这件事由锁做。还没接锁、直接 `npx playwright test` 的那些它管不到，所以各条线都接上之前，那一步留着也不碍事。
- 两个数不用自己记：都在 `runs.tsv` 里。要抄进报告的，取自己那一行的 `queued_s` 和 `ran_s`。

实在不能用这份脚本的，最少要做到的是在同一个文件上拿 `flock`：

```
came=$(date +%s); mkdir -p ~/.local/state/keepessence/e2e-lock
exec 9>> ~/.local/state/keepessence/e2e-lock/lock; flock 9; got=$(date +%s)
npx playwright test … 9>&-; code=$?
echo "queued $((got - came)) s, ran $(( $(date +%s) - got )) s, exit $code"
```

这样能保证不同时跑，但不排队（锁一放开它就抢到，排在它前面的会被插队），`holder` 里没有它，`runs.tsv` 里也没有它的行，两个数要自己记。所以只当退路。

## 每夜 02:00–03:40（web#442）

这一段只留给每夜整套。脚本管着（KE v2 cto 2026-12-17 定，web#433）：

- 钟点按 `Australia/Sydney` 的墙上钟算，02:00 起、03:40 止（03:40:00 已在段外）。夏令时冬令时都读时区库，脚本里没有写死的偏移。
- **这一段里轮到的，不带记号的不放**：照样在队里排着，扣到 03:40 再按到的先后放。扣着的时候在标准错误里说一行（之后每分钟一行）：`e2e-lock: held for the night: 02:00 to 03:40 in Australia/Sydney is the night's whole suite's, and it is 02:13:05 there; this run stays in the queue and goes at 03:40 (…)`。
- **`KE_E2E_NIGHTLY=1` 是每夜整套的记号**：带它的不扣，照常排锁。段内它只跟别的带记号的排先后，越过排在前面、被扣着的那些。段外这个记号什么都不改。别的会话不要带。
- **02:00 前已经拿到锁在跑的不动**：扣的只是「拿锁」这一下，跑着的命令脚本不碰。它 02:00 后还没跑完的，每夜整套（带记号）照常排在它后面等它结束。
- 02:00 前到、但 02:00 后才轮到的，也扣到 03:40。
- 扣住的秒数算在 `queued_s` 里（`lock_at − queued_from` 本来就包含）。结束时那一句会多说一段：`waited 5640 s (5400 s of them held for the night), ran …`。`runs.tsv` 的栏不变。
- `KE_E2E_LOCK_WAIT` 照旧：扣着的时候过了它，带着 75 走，`runs.tsv` 里是 `left-queue`。
- `npm run e2e:queue` 在这一段里多一行，说现在是悉尼几点、不带记号的被扣着；队里带记号的那几个后面标 `(KE_E2E_NIGHTLY)`。
- 直接 `npx playwright test`、不经过锁的，脚本管不到：这一段里不新起的规矩对它们照旧靠自觉。

每夜整套的起跑处（不在这个仓库里，是 Ke 复核的每夜例行）在起 Playwright 的那一行前面写：

```
KE_E2E_NIGHTLY=1 KE_E2E_WHO=nightly bash <脚本>/e2e-lock.sh npx playwright test …原来的参数…
```

`.github/workflows/e2e-motion.yml`（带动效的每夜一趟）跑在 GitHub 的 runner 上，不在 imac，不经过这把锁，不用改。

`KE_E2E_LOCK_NOW=<1970 年起的秒数>` 只给演练用：这一趟的钟从那一刻起走，不读机器的钟点。平时不要设。

## 在本机证实

`bash dev/e2e-lock-drill.sh`（约 15 秒）：用只会 `sleep` 的假任务，对着一把临时目录里的锁，不起浏览器、不占端口、不碰真的那把锁，什么时候都能跑。它起三个几乎同时到的假任务，打印各自的起止和 `runs.tsv`，并且守住：一个接一个按到的先后跑；后一个拿到锁不早于前一个结束；两个数和钟对得上；占着锁的被 `kill -9` 后下一个马上拿到；等过了 `KE_E2E_LOCK_WAIT` 的带着 75 走；锁里再过锁不卡；`KE_E2E_LOCK=0` 和有 `CI` 时原样跑、什么都不写。

每夜那一段也在里面，用假钟点（`KE_E2E_LOCK_NOW`，给的是 UTC 的时刻，悉尼几点由脚本自己算），不真等到 03:40：03:39:56 到、不带记号的，03:40:00 才拿到锁，`queued_s` 是 4；02:30 带 `KE_E2E_NIGHTLY=1` 的马上跑，越过先到而被扣着的那个；01:59:50 和 03:40:00 到的不等；同一个 UTC 时刻，12 月是悉尼 02:00（扣）、7 月是 01:00（不扣），7 月的 02:00 也扣；01:59:58 拿到锁的跑过 02:00 一直到完，排在它后面、02:00 后才轮到的被扣。

CI 的 `check` 每次都跑它。演练自己设了 `KE_E2E_LOCK=1`，所以在 CI 上也确实走锁、走到每夜那一段（只有第 5 项看的是「有 `CI` 就不走」）。
