# imac 上跑 Playwright：先排同一把锁（web#433）

imac 上几条线都起 Playwright：Ke 复核的整套和改坏对照、长时间重复跑、coder 本地的 e2e、每夜整套。同时跑会互相拖慢，偶尔红一条跟页面无关的用例。以前靠「看一眼机器上有没有别的 Playwright」互相让；现在都先排同一把锁：先到的先跑，后到的排队等，按到的先后轮。

这把锁只管先后。假核心的端口照旧各用各的（`docs/pitfalls.md`「端到端的假核心端口是固定的」）。

## 仓库里的入口

| 怎么起 | 走不走锁 |
| --- | --- |
| `npm run e2e`、`npm run e2e -- e2e/x.spec.ts --repeat-each=20` | imac 上缺省走 |
| `bash dev/e2e-lock.sh <任何命令>`（如 `bash dev/e2e-lock.sh npx playwright test -c 自己的配置.ts`） | imac 上缺省走 |
| `bash dev/e2e-lock.sh bash <脚本> …`、`bash dev/e2e-lock.sh <路径>/<脚本> …`（命令是一份 shell 脚本） | imac 上缺省走。**入队那一刻脚本被拷一份只读副本，这一趟跑的是副本**（web#722，见下「入队时冻结要跑的脚本」） |
| 直接 `npx playwright test …` | **不走**。imac 上会在标准错误里提醒一行，不拦 |
| `npm run e2e:whole`（整套，分片跑，片与片之间让锁，见下「整套分片跑」） | imac 上缺省走 |
| `bash dev/e2e-lock.sh --parts <片数> <命令>`（自己的整套脚本接让锁，见下） | imac 上缺省走 |
| `npm run e2e:queue` | 不跑东西，只看：谁占着、占了多久、预计几点放、占超了没有、谁在排、最近 5 趟（`runs.tsv` 和 `holds.tsv` 各 5 行）、最近 8 件事 |

走不走由 `dev/e2e-lock.sh` 定：`KE_E2E_LOCK=1` 走，`=0` 不走；没设时，机器名是 `imac` 且没有 `CI` 才走。CI（GitHub 的 runner）、Mac、别的机器上，脚本第一件事就是原样 `exec` 那条命令，不建目录、不写任何东西。CI 的各个 job 本来就直接起 `npx playwright test`，不经过它。

## 锁在哪，记在哪

目录固定，在所有检出之外：`~/.local/state/keepessence/e2e-lock/`（imac 上各会话和 Ke 复核是同一个系统用户，都读写得到）。第一趟走锁的会建它。

| 文件 | 是什么 |
| --- | --- |
| `lock` | 锁本身。`flock` 加在打开的文件上，由 `dev/e2e-lock.sh` 这个进程拿着，命令跑多久拿多久 |
| `queue/` | 每个在排的一份文件，名字是到的那一毫秒。按名字的先后轮 |
| `holder` | 现在占着的那一趟：进程号、几点拿到锁、几点到的、谁、命令、**预计几点放**（1970 年起的秒数；不知道是 `-`）、第几片共几片（`3/12`；不分片是 `-`）。一行，制表符分开 |
| `runs.tsv` | 每一趟结束时写一行，见下。分片跑的每一片一行 |
| `events.tsv` | 锁上每发生一件事当时就写一行：入队、拿锁、放锁、片间没让、没等到就走了。见下「锁的记录」 |
| `suites.tsv` | 分片跑的每一趟结束时写一行：让出去几次、各多久、没让几次。见下「整套分片跑」 |
| `holds.tsv` | **每次占锁一行**（web#610）：入队、拿到、放下三个钟点，登记的时长和它的出处，实际占了多久，几点被提醒过占超了，怎么结束的。见下「每次占锁的记录和占超提醒」 |
| `overdue`、`overdue.next`、`holder.expect` | 现在占着的那一趟的记号：占超了被提醒过（`overdue`）、下一位也被告诉过（`overdue.next`）、它登记的时长和出处（`holder.expect`）。放锁时拿掉 |
| `frozen/` | 在排的和在跑的那几趟各自要跑的脚本的副本（web#722）：一趟一个目录 `frozen/<进程号>/`，里面一份只读的脚本。这一趟结束时收掉。见下「入队时冻结要跑的脚本」 |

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

没等到锁就走了的也有一行：`lock_at` 和 `ran_s` 是 `-`，`exit` 是 `left-queue`，`queued_s` 是白等的秒数。被 `SIGKILL` 直接杀掉的那一趟在 `runs.tsv` 里没有行（它来不及写）；它在 `holds.tsv` 里有一行，写着「没正常放下」，见下。每一趟结束时脚本也在标准错误里说一句 `e2e-lock: waited 12 s, ran 340 s, exit 0`。

分片跑的一趟，每一片在 `runs.tsv` 里各有一行，`command` 前面带 `[part 3/12] `：`queued_from` 是上一片结束（也就是放锁）的钟点，`queued_s` 是这一片前面让出去的秒数（没让是 0），`ran_s` 是这一片跑的秒数。所以按行往下看，插在两片之间的短测就夹在那两片的两行中间。

### 锁的记录：`events.tsv`（web#508）

每件事当时写一行，从上往下就是发生的先后。栏：`at`（钟点）、`event`、`pid`、`who`、`part`（`3/12`，不分片是 `-`）、`note`、`command`。

| `event` | 什么时候写 | `note` 里有什么 |
| --- | --- | --- |
| `queued` | 入队（分片跑的每一片各入一次队：让了锁的那一片在上一片结束时入队） | 前面排着几个；命令是一份 shell 脚本时，后面接着写这一趟是不是从副本跑的（web#722）：`; the script <脚本> is run from a copy taken when the run came: <副本> (cksum …)`，或 `; the script <脚本> is not run from a copy (<为什么>): it is run where it is` |
| `locked` | 拿到锁 | 等了几秒；**预计几点放**（`expected to be free at …`，不知道时是 `no time known for it`）；**登记了多少秒、出处**（`registered 36 s (KE_E2E_EXPECT)`，或 `registered 36 s (what the same command took the last time; KE_E2E_EXPECT was not set)`，或 `nothing registered (…)`；web#610 加在这一栏的末尾，前面的字没动） |
| `part-ended` | 分片跑的一片结束 | 跑了几秒、退出码 |
| `released` | 放锁：不分片的一趟结束；分片跑在两片之间让锁（`between parts 3 and 4, to the 1 in the queue`）；最后一片结束 | 跑了几秒、退出码，或让给了几个 |
| `kept` | 分片跑在两片之间**没让**（没人排，或每夜那一段） | 为什么 |
| `left-queue` | 没等到锁就走了 | 白等了几秒 |
| `run-ended` | 分片跑的一趟结束 | 跑了几片、让了几次、各多久、没让几次 |
| `overdue` | 占着的那一趟占超了、被提醒的那一刻（web#610，一次占锁至多一行） | 占了几秒、登记了几秒和出处、队里几个 |
| `overdue-next` | 排在下一位的被告诉的那一刻（一次占锁至多一行；`pid`、`who` 是被告诉的那一趟的） | 占着的是哪个进程、占了几秒、登记了几秒 |
| `not-released` | 发现上一趟没正常放下（被直接杀掉）的那一刻；`pid`、`who`、`command` 是被杀的那一趟的 | 它几点拿到的锁、谁发现的 |

「谁拿着、几点入队、几点拿锁、几点放、预计几点放」都在这里；现在这一刻的在 `holder` 和 `npm run e2e:queue` 里。预计几点放＝拿锁的钟点＋预计跑多久：起的人用 `KE_E2E_EXPECT=<秒>` 说（分片跑是每片一个数，逗号隔开；`npm run e2e:whole` 自己按上次的用时填）；没说的，取 `runs.tsv` 里同一条命令上一次正常结束（退出码 0 或 1）的 `ran_s`；都没有就是不知道。它只是个估计：脚本不拿它决定谁先谁后、也不拿它停任何东西，只拿它判断要不要提醒一句「占超了」（见下）。

比 web#508 早的那份脚本（别的检出里存的旧拷贝）照样排同一把锁、照样写 `runs.tsv`，只是不写 `events.tsv`，`holder` 里没有后两栏。比 web#610 早的拷贝（Ke 复核工作区里存的那份就是）也照样排同一把锁，`runs.tsv`、`events.tsv`、`suites.tsv`、`holder` 的栏和它写的一模一样（web#610 没动这四样的栏）；只是它跑的那几趟不写 `holds.tsv`、占超了不提醒。要记要提醒，换成 `main` 现在的这份（`git show origin/main:dev/e2e-lock.sh`）。比 web#722 早的拷贝也照样排同一把锁、各样记录的栏也一样；只是它起的那几趟**不冻结脚本**：跑的就是原来那份文件，排着或跑着的时候那份文件被原地改了，这一趟就接着读改过的。它也还是先放 `overdue` 记号后写 `overdue` 行，所以它占着锁被提醒的那一次，`events.tsv` 里 `overdue-next` 可能在 `overdue` 上面。要这两样，也是换成 `main` 现在的这份。

### 每次占锁的记录和占超提醒：`holds.tsv`（web#610）

起因：12-25 凌晨一趟本地短跑没设 `KE_E2E_EXPECT`，锁沿用了同一条命令上一次的用时（36 秒），实际占了 20 多分钟，排在后面的整套干等；当时没有哪一处把「登记了多少、实际占了多少」放在一行里，占超了也没人知道。

**记录。** `holds.tsv` 每次占锁写一行，放锁时写（分片跑的每一片是一次占锁，各一行）。第一行是栏名，制表符分开：

| 栏 | 内容 |
| --- | --- |
| `queued_at` | **入队**的钟点（本机时间，带时区） |
| `locked_at` | **拿到**锁的钟点。没等到就走了的是 `-` |
| `released_at` | **放下**的钟点（分片跑片间没让的，是这一片结束的钟点）。没等到就走了的、没正常放下的是 `-` |
| `expect_s` | **登记的时长**（秒）。什么都不知道是 `-` |
| `expect_from` | 这个数的出处：`KE_E2E_EXPECT`（起的人说的）、`last-run`（没说，取的是 `runs.tsv` 里同一条命令上一次正常结束的 `ran_s`）、`-`（没说，也没跑过）。旧拷贝留下的行由别人代写时是 `?` |
| `held_s` | 实际占了多少秒（`released_at − locked_at`） |
| `reminded_at` | 占超了被提醒的钟点；没提醒过是 `-` |
| `end` | 怎么结束的：`exit <退出码>`；`left-queue at <钟点>, after <秒> s without the lock`；**`not-released: the run was gone and the lock free when pid <谁> looked, at <钟点>`**（没正常放下） |
| `who`、`pid`、`part`、`command` | 同 `events.tsv`（`part` 是 `3/12`，不分片是 `-`） |

读：`npm run e2e:queue`（最后 5 行），或 `column -t -s "$(printf '\t')" ~/.local/state/keepessence/e2e-lock/holds.tsv | tail`。只看登记和实际对不上的：`awk -F'\t' 'NR > 1 && $4 != "-" && $6 != "-" && $6 > 2 * $4' ~/.local/state/keepessence/e2e-lock/holds.tsv`。

**被杀的持锁进程。** 锁照旧马上放开（内核关文件，和以前一样）。被 `SIGKILL` 的那一趟自己来不及写任何东西，它在 `holder` 里的那一行留了下来。之后头一个拿到锁的，或头一个在锁空着时看 `npm run e2e:queue` 的，替它补一行：`released_at` 是 `-`，`end` 是 `not-released: …`，里面的钟点是**发现**的钟点（它真正死的钟点没人知道，只知道在 `locked_at` 和这个钟点之间）；`events.tsv` 里同时写一行 `not-released`。补完 `holder` 和记号就清掉，所以只补一次。补的那一下是拿着锁做的（看的人只拿一瞬），不会把一趟还活着的写成没放下。被 `TERM`、Ctrl-C 停掉的不算这一种：它们照常写自己的行，`end` 是 `exit 143`、`exit 130`。

**占超提醒。** 一次占锁同时满足这两条时提醒：占着的时间**超过登记值的 2 倍**，**并且超过 2 分钟**。

- 提醒**占着的那一趟**一次：在它自己的标准错误里说一行，`e2e-lock: over its time: this run has had the lock for 121 s and registered 36 s for it (…). … Said once for this turn; nothing is stopped. …`。就是它平时说 `e2e-lock: waited … ran …` 的那个地方，起它的人（会话、脚本的日志）本来就读这里。
- 提醒**排在下一位的**一次：在那一趟自己的标准错误里说一行，`e2e-lock: the run that has the lock is over its time: it registered 36 s and has had the lock for 121 s (…). This run is next in the queue and is told once; it waits on. The lock is held by pid …`。下一位＝这一刻轮到就能拿锁的那一个（每夜那一段里被扣着的不算）。提醒的那一刻没人排的，之后头一个排到下一位的被告诉（同一次占锁里）；已经告诉过一个，后来的不再告诉。
- 同时留下：`events.tsv` 里 `overdue`、`overdue-next` 各一行；锁目录里 `overdue`（进程号、拿锁的秒数、提醒的秒数、登记的秒数）和 `overdue.next`（告诉了谁）两个记号；`holds.tsv` 这一行的 `reminded_at`；`npm run e2e:queue` 在「谁占着」下面多一行 `over its time: …`。
- **`events.tsv` 里 `overdue` 总在 `overdue-next` 上面**（web#722）。这两行是两个进程写的：看钟的那个进程先把 `overdue` 整行写下，再放 `overdue` 记号；下一位看到记号才写自己的 `overdue-next`。原来是先放记号后写行，下一位那一行偶尔会抢到上面去。守的是行的上下；两行里写的秒不保证谁大谁小（各是各自写之前读的钟，下一位的可能小一秒）。
- **同一次占锁只提醒一次**，放下之后不再说：放锁时两个记号拿掉，看着钟的那个进程也停掉。
- **只说，不动**：不停命令，不改先后，不往聊天、issue、桌面通知里发任何东西。渠道只有上面这几样：两趟各自的标准错误（两边都是这份脚本的进程，起它们的人读得到；脚本也不知道它们别的去处），加上锁目录里的记录（事后查得到）。
- 分片跑：每一片是一次占锁，登记的是这一片的数（`KE_E2E_EXPECT` 逗号隔开的第几个），每一片各自至多提醒一次。
- **什么都没登记的（`expect_s` 是 `-`：没设 `KE_E2E_EXPECT`，同一条命令也没跑过）用一条固定的线：占锁超过 30 分钟提醒一次**（web#639，KE v2 cto 定）。没有可以「2 倍」的数，所以不按上面那两条；也不是 2 分钟，那样没登记的整套一跑就响。说给谁、走哪里、留下什么都和上面一样，同一次占锁也只一次；话里写的是 `registered nothing for it (…). That is more than the 1800 s a turn without a number has`，`events.tsv` 的 `overdue` 里是 `registered nothing: more than 1800 s`。有登记值或有同命令记录的（`KE_E2E_EXPECT`、`last-run`）照旧按 2 倍且过 2 分钟，这条 30 分钟的线不管它们。照实登记仍是规矩：每趟设 `KE_E2E_EXPECT=<真实的秒数>`。
- 怎么做的：拿到锁时脚本在命令旁边起一个只看钟的小进程（它不拿锁文件，所以持锁的被杀时锁照旧马上放开；它每 5 秒内看一眼持锁的还在不在，不在就不出声地走）。命令结束时它被停掉；它手上那一次 `sleep`（最多 5 秒，不开着任何输出）自己到点结束。
- `KE_E2E_OVERDUE_MIN=<秒>` 只给演练用：代替那 2 分钟。`KE_E2E_OVERDUE_NONE=<秒>` 也只给演练用：代替没登记的那 30 分钟。平时都不要设。

看：`npm run e2e:queue`，或 `column -t -s "$(printf '\t')" ~/.local/state/keepessence/e2e-lock/runs.tsv | tail`。

## 等多久，怎么放锁

- 缺省一直等。排队时每分钟在标准错误里说一句：等了多久、前面还有几个、现在谁占着占了多久。
- `KE_E2E_LOCK_WAIT=<秒>`：最多等这么久，过了就退出，退出码 75，命令没有跑。外面还包着一层会超时的（比如一条限时的后台命令），排队的时间也算在那个限时里：把 `KE_E2E_LOCK_WAIT` 设得比它小。
- **放锁不用做任何事。** 命令结束，脚本退出，锁就放开。进程不管怎么死的（崩了、被杀、机器重启），内核关掉它的文件，锁也就放开，没有要人手工清的东西；`holder` 和 `queue/` 里留下的旧文件不算数（看锁有没有人拿着，看的是锁本身），下一个到的会顺手清掉。
- 命令拿不到锁文件（脚本起它时关掉了那个描述符）。所以一趟被杀后留下的假核心（`node dev/fake-core.mjs`）不会替它占着锁。
- 要中途停一趟：停命令本身，或者停整个进程组（终端里 Ctrl-C、`timeout`、会话的停止都是这样）。只给 `dev/e2e-lock.sh` 发 `TERM`，它等命令结束才退；只 `kill -9` 它，锁放开了而命令还在跑，别这样做。
- 已经在锁里的命令再经过这把锁（比如一份走了锁的脚本里又 `npm run e2e`），直接跑，不会自己等自己。

## 入队时冻结要跑的脚本（web#722）

shell 是一边读脚本一边跑的。一份脚本在它的那一趟排着队或者跑着的时候被**原地**改写，这一趟后半截读到的就是新写的字。12-28 有一轮复核就是这样：用例都过了，shell 接着往下读，停在一个语法错上，收尾的记录没写（那一轮是怎么起的，是脚本整份交给锁、还是脚本在自己里面叫的锁，不知道）。

所以交给锁的命令是一份 shell 脚本时，**入队那一刻**（`events.tsv` 里 `queued` 那一行写下之前）锁把它拷一份，轮到时跑的是那份副本。入队之后再改原来那份文件，这一趟不受影响；**下一趟**入队时拷的是改过的。

- **什么算一份脚本。** 两种写法：`bash <文件> …`、`sh <文件> …`、`dash <文件> …`（shell 和文件之间什么都没有，或者只有不带参数的短选项，如 `-e`、`-u`、`-x`、`-eu`）；或者 `<带斜杠的路径> …`，那个文件可执行，第一行是 `#!` 加 `bash`、`sh`、`dash`（`#!/usr/bin/env bash` 也算）。别的命令（`npx …`、`node …`、`python3 …`、`env … npx …`、`bash -c '…'`）锁不看，和以前一模一样地起。脚本前面套了一层的也不看（`env A=1 bash x.sh`、`timeout 600 bash x.sh`、`bash -c 'bash x.sh'`）：要冻，变量写到锁的前面，`A=1 bash <脚本>/e2e-lock.sh bash x.sh`（`timeout` 挪到锁前面的话，排队的时间也算在它的限时里，见上「等多久，怎么放锁」）。
- **副本在哪、什么样。** `~/.local/state/keepessence/e2e-lock/frozen/<这一趟的进程号>/<原来的文件名>`。权限是原文件的权限去掉写位，不比原文件宽（`0640` → `0440`，`0755` → `0555`）；交给锁的是一个链接时，副本是一份自己的文件，权限照链接指的那个文件算。`frozen/` 和里面每个目录是 `0700`。
- **跑的是什么。** 同一个 shell、同样的选项和参数、同一个当前目录，只是文件那个词换成副本的路径。`--parts` 分片跑的一趟只在头一次入队时拷一份，每一片跑的都是它。
- **记录里。** `runs.tsv`、`events.tsv`、`holds.tsv`、`suites.tsv`、`holder` 的栏都没动，里面的 `command` 还是交给锁的那条命令（原来的路径）。`queued` 那一行的 `note` 末尾写着副本在哪和它的 `cksum`；这一趟也在自己的标准错误里说一行 `e2e-lock: the script … is run from a copy taken now, …`。
- **什么时候收。** 这一趟结束时收掉自己的那个目录，不管怎么结束的（退出码、`TERM`、Ctrl-C、没等到锁就走了）。被 `kill -9` 的来不及收：下一个拿到锁的（或锁空着时的 `npm run e2e:queue`）在补「没正常放下」那一行的同一处把它收掉。一趟还在不在，和 `queue/` 一样看的是它在自己那个目录上拿着的 `flock`，不问进程号。

**不拷、照旧原地跑的五种**（每一种都在这一趟的标准错误里说一行、在 `queued` 的 `note` 里写明原因；第 4 种是自己要的，只写 `note`）：

1. **脚本的字里有 `$0`、`${0`、`${@:0`、`BASH_SOURCE`、`BASH_ARGV0` 的。** 从副本跑，这几样就是副本的路径：靠它们找「自己旁边的文件」的脚本会找到锁的目录里去。只看有没有这几个字，写在注释里、写在 `awk` 的程序里的也算。
2. **拷的那一刻原文件正在被改的。** 拷之前、拷之后各读一遍原文件，再读一遍副本，三个校验和不一样就再拷一次；还不一样，不拷。
3. **`frozen/<自己的进程号>` 已经在、而且有主人的**（进程号各数各的地方起的另一趟）。不碰它，不拷。没有主人的（同一个进程号、被杀掉的一趟留下的）先收掉再拷。
4. **`KE_E2E_FREEZE=0`。** 这一趟不拷。
5. **这台机器上做不了的。** 锁目录里建不了、写不了 `frozen/`；直接起的脚本（`<路径>/x.sh …`）要副本能执行，而锁目录所在的地方不许执行文件（挂载带 `noexec`）；bash 比 4.1 旧。

**冻不到的，三样：**

- **点了 `$0`／`BASH_SOURCE` 的脚本**（上面第 1 种）。这种脚本要这一层，得它自己先不靠 `$0`：比如把要找的目录用一个环境变量或参数传进去。
- **在自己里面叫锁的脚本**（`qm.sh` 里某一行写着 `bash e2e-lock.sh npx playwright test …`）。交给锁的是那一行的命令，不是这份脚本；这份脚本从头到尾在锁外面被 shell 读着。要这一层，把整份脚本交给锁：`bash <脚本>/e2e-lock.sh bash qm.sh`。
- **被冻的脚本再去起、去 `source` 的别的脚本和文件。** 拷的只有交给锁的那一份。

没有副本的那几趟可以数：`awk -F'\t' '$2 == "queued" && $6 ~ /is not run from a copy/' ~/.local/state/keepessence/e2e-lock/events.tsv`。

**从副本跑，和原地跑不一样的地方**（脚本的字里没有上面第 1 种那几样时，就这些）：进程表里 shell 的那一行是副本的路径（文件名没变，所以按文件名找还找得到，按整条命令行找的找不到）；shell 自己报错时前面带的是副本的路径（`…/frozen/1234/qm2.sh: line 12: …`）；脚本按名字去读自己那份文件（`grep … qm2.sh`）读到的是原来那份现在的样子，不是副本。当前目录、参数、环境、退出码、标准输出都一样。

锁脚本自己（`dev/e2e-lock.sh`）不在这一层里：它排着队的时候被原地改写，这里不管。换分支不算原地改写（`git` 是换一个新文件上去，跑着的 shell 手里还是旧的那个）。

## 整套分片跑，片与片之间让锁（web#508）

整套一趟在 imac 上一个半小时左右（一个假核心只有一个人的状态，`workers: 1`）。以前它整趟占着锁，排在后面的短测就等一整趟（Ke 复核两次短测合计等了 94 分 37 秒）。现在整套切成十来片，每片几分钟，**每跑完一片就看一眼队里有没有人**：

- 有人排：放锁，自己重新排到队尾。排着的那几个按到的先后各跑各的，跑完轮回整套，接着跑下一片。整套让锁之后才到的，排在整套后面，等它下一片跑完。
- 没人排：不放，下一片接着跑（`events.tsv` 里记一行 `kept`，`nobody waits`）。
- 所以一个短测最多等「正在跑的那一片剩下的时间＋排在它前面的那几个」。片长大约 7 分钟，最长的一片（单个文件 `notify-stopped.spec.ts` 就占一片）10 分钟上下。

### 仓库里的整套：`npm run e2e:whole`

`node dev/e2e-whole.mjs`，三步：

1. **排片**（不起浏览器，约 10 秒）：`playwright test --list` 读出这份检出现在的全部用例，按清单的先后（先 `desktop` 的各文件，再 `phone` 的）切成几片，一个「文件 × 项目」不拆开。每片大约 `KE_E2E_WHOLE_PART_SECONDS`（缺省 420）秒，用时取 `dev/e2e-whole-seconds.tsv`（没有时取 `dev/e2e-motion-seconds.tsv`）；`KE_E2E_WHOLE_PARTS=<n>` 直接说片数。各片连起来就是不分片时的那份清单、那个先后。写进 `e2e-whole/<起跑钟点>/`（已在 `.gitignore` 里；`KE_E2E_WHOLE_DIR` 另指）：`list.cases`（全部用例，一条一行）、`part-<i>.txt`（给 `--test-list`）、`part-<i>.cases`（这一片的用例，一条一行）、`plan.json`。片不等于清单（哪条不在任何一片里、或在两片里）就红，什么都不跑。
2. **逐片跑**：`bash dev/e2e-lock.sh --parts <片数> node dev/e2e-whole.mjs part <目录>`。每一片是一次单独的 `playwright test --test-list part-<i>.txt`，报告写 `part-<i>.json`，trace 等写 `out-<i>/`。
3. **核对**：各片的报告对清单。写 `ran.cases` 和 `check.txt`，最后说一句 `the parts are the list, each case once`，不是就红。

别的参数放在 `--` 后面，原样交给 Playwright：`npm run e2e:whole -- -- --project=desktop`。`KE_E2E_WHO` 照旧。退出码：有用例红是 1（和不分片时一样），核对不过也是 1。

### 被插队之后，整套自己的东西为什么碰不到

- **假核心和端口**：两片之间整套没有任何进程活着。每一片的 Playwright 结束时把它自己起的假核心（8803）停掉，下一片再起自己的。所以让锁的那一段里端口是空的，插进来的短测用哪个端口都行（哪怕也是 8803）。反过来，每一片起浏览器之前先看 8803 上有没有人在听：有（插进来的那一趟留下了没停的假核心），等半分钟还在就**不跑**这一片，退出码 3，整趟到此为止。不会对着别人的构建测。
- **临时目录和报告**：都在 `e2e-whole/<起跑钟点>/` 里，每片各一个 `out-<i>/`。`test-results/` 是每个在这份检出里起的 Playwright 一开跑就清空的，整套不往里写，所以同一份检出里插进来的短测清不到整套的报告和 trace。
- **用例清单**：每一片跑的是第 1 步写好的 `part-<i>.txt`，不是让锁回来之后重新排的。并且每一片拿到锁之后、起浏览器之前，再问一次 Playwright「这一片现在会跑哪些」，和 `part-<i>.cases` 逐行比，不一样（让锁的那一段里有人改了这份检出的用例文件）就不跑，退出码 4。
- 代价：每一片各起一次 Playwright（各构建一次、各起一次假核心、拿锁后各问一次清单），一片多十来秒，整趟多两三分钟。
- **零漏零重怎么核**：前＝`list.cases`（`--list` 的全部用例，每条是 `[项目] › 文件:行:列 › 各层标题`；同一个文件里 Playwright 不许两条同名，排片时有两行相同也会红）；后＝各片报告里真正跑了的用例，写成 `ran.cases`。两份都排过序，`cmp list.cases ran.cases` 一个字节不差才算过；`check.txt` 里另写条数、漏了几条、跑了不止一次的几条、不在清单里的几条。每片跑了的还要都在那一片的 `part-<i>.cases` 里。

### 让锁花了多少：`suites.tsv`

分片跑的一趟结束时写一行（标准错误里也说一句，`events.tsv` 里是 `run-ended`）：

| 栏 | 内容 |
| --- | --- |
| `came_at`、`first_lock_at`、`ended_at` | 到的、第一次拿到锁的、结束的钟点 |
| `parts_run`、`parts` | 跑了几片、共几片 |
| `gave_up` | **让出去几次** |
| `gave_up_s` | 让出去的秒数合计（从放锁到拿回来） |
| `gave_up_each_s` | **各次多少秒**，逗号隔开，如 `252,31,600`；没让过是 `-`。让出去之后没拿回来就结束了的那一次，数后面带 `+` |
| `kept` | 片间没让的次数：`night:2,nobody-waited:6`（每夜那一段、没人排）；没有是 `-` |
| `exit`、`who`、`pid`、`command` | 同 `runs.tsv` |

### 规矩

- 一片的退出码是 0 或 1（有用例红）：接着跑下一片。别的退出码（配置坏了、被停了、上面说的 3 和 4）：到此为止，后面的片不跑。整趟的退出码是第一个不是 0 的。
- `KE_E2E_LOCK_WAIT` 只管第一次拿锁。已经开跑的整套不会因为片间等久了半路走掉。
- 两趟分片跑的整套同时在：一趟跑完一片让给另一趟，一片一片轮着跑，各自都记让了几次。
- 不走锁的地方（CI、别的机器、`KE_E2E_LOCK=0`）`--parts` 就是把命令挨个跑 `<片数>` 遍，不写任何东西。
- internal-qa#227 那样拿锁做事的，照旧是普通的一趟：它排着时整套跑完手上那一片就让给它，它跑多久整套等多久（记在 `gave_up_each_s` 里）。

## 不在这个仓库里的入口怎么接（Ke 复核的 `qm*.sh`、每夜整套等）

在起 Playwright 的那一行前面加一段，一行：

```
KE_E2E_WHO=ke-review bash <脚本>/e2e-lock.sh npx playwright test …原来的参数…
```

- 那一行前面本来有 `env …` 或变量的，加在它们前面就行：`KE_E2E_WHO=ke-review bash <脚本>/e2e-lock.sh env -u BASE_URL -u CI REVIEW_PORT=$PORT npx playwright test -c pw.review.config.ts …`。
- `<脚本>` 是任何一份带 `dev/e2e-lock.sh` 的 web 检出（`main` 在 web#433 合并之后的都有）。脚本只有这一个文件，不依赖检出里别的东西；锁的目录是固定的，所以从哪份检出、哪个目录起，排的都是同一把锁。
- 要跑的检出比这次合并早（复核一个还没跟上 `main` 的分支）：存一份 `main` 的脚本在自己的工作区里用，`git -C <任一 web 检出> show origin/main:dev/e2e-lock.sh > <自己的目录>/e2e-lock.sh`。
- 一份脚本里连着起好几次 Playwright、中间不想被别人插进来的（改坏对照的一整轮）：把整份脚本包进去，`KE_E2E_WHO=ke-review bash <脚本>/e2e-lock.sh bash qm2.sh`。里面每一次再经过锁都直接跑。整轮算一趟，两个数也只记一行；一轮很长时别人就等一整轮，要不要这样包由起的人看着办。这样交给锁的那份脚本入队时被冻结（web#722，见上「入队时冻结要跑的脚本」）：排着、跑着的时候改 `qm2.sh`，这一轮跑的还是入队时那一份。脚本里用了 `$0`、`BASH_SOURCE` 的不冻，照旧原地跑，标准错误里会说。
- `KE_E2E_WHO` 写自己是谁（`ke-review`、`nightly`、会话名），`runs.tsv` 和「谁占着」里看得到。
- 每夜整套另外带 `KE_E2E_NIGHTLY=1`（见下「每夜 02:00–03:40」）；别的都不带。
- 接了锁之后，原来「等机器上 60 秒没有别的 Playwright 再起」那一步可以拿掉：等这件事由锁做。还没接锁、直接 `npx playwright test` 的那些它管不到，所以各条线都接上之前，那一步留着也不碍事。
- 两个数不用自己记：都在 `runs.tsv` 里。要抄进报告的，取自己那一行的 `queued_s` 和 `ran_s`。

### 自己的整套怎么接让锁（Ke 复核的整套、每夜整套；web#508）

现在整套是「拿一次锁，里面一条 `npx playwright test` 跑到底」。改成分片让锁，三处：

1. **拿锁之前排片**（不起浏览器）。在要跑的那份检出里，带着自己平时的参数（自己的配置、端口的环境变量）：

   ```
   node <带脚本的检出>/dev/e2e-whole.mjs plan <自己的目录>/whole -- -c pw.review.config.ts
   ```

   `--` 后面的参数原样用于 `--list`，也记进 `plan.json`。要跑的检出比 web#508 早、自己没有这份脚本时，用 `main` 的那份：`dev/e2e-whole.mjs` 读的是**它自己所在的那份检出**的用例，所以把它和 `dev/e2e-motion-seconds.tsv` 拷进要跑的检出的 `dev/` 里再用（两个文件，不依赖别的）。
2. **拿锁的那一行加 `--parts`**，原来锁里跑的那份脚本改成「跑第 `$KE_E2E_PART` 片」：

   ```
   n=$(node -p 'require("<自己的目录>/whole/plan.json").parts.length')
   KE_E2E_WHO=ke-review bash <脚本>/e2e-lock.sh --parts "$n" bash inlock-part.sh
   ```

   `inlock-part.sh` 每片被叫一次，环境里有 `KE_E2E_PART`（1 到 n）和 `KE_E2E_PARTS`。里面要么直接用仓库的：`node dev/e2e-whole.mjs part <自己的目录>/whole`（它看 8803 空不空、比清单、跑、写报告，`plan` 时给的参数照用）；要么照旧自己起 Playwright，只多一个参数：`npx playwright test -c pw.review.config.ts --test-list <自己的目录>/whole/part-$KE_E2E_PART.txt --output <自己的目录>/out-$KE_E2E_PART --reporter=list,json`（`PLAYWRIGHT_JSON_OUTPUT_NAME=<自己的目录>/whole/part-$KE_E2E_PART.json`）。端口空不空、前后有没有别的 Playwright 这些自己原来就查的，照旧在每一片里查。**每片的 `--output` 要各不相同**，不然后一片清掉前一片的。退出码照实传出去：0 和 1 接着跑下一片，别的到此为止。
3. **跑完核对**：`node dev/e2e-whole.mjs check <自己的目录>/whole`（要 `part-<i>.json` 在那个目录里）。条数和零漏零重抄 `check.txt`。

要抄进报告的：自己那一趟在 `suites.tsv` 里的一行（让了几次、各多久），每片在 `runs.tsv` 里的行。整套总用时＝`ended_at − first_lock_at`，其中 `gave_up_s` 是让出去的。

- 每夜整套照旧带 `KE_E2E_NIGHTLY=1`：02:00–03:40 里它片间不让（见下）。
- 短测（单个文件、几十条、改坏对照的一轮）什么都不用改：照旧 `KE_E2E_WHO=… bash <脚本>/e2e-lock.sh …`，现在最多等一片。
- 改坏对照一整轮包在一把锁里的（`bash e2e-lock.sh bash qm2.sh`），轮长的话也可以用 `--parts`：让 `qm2.sh` 按 `$KE_E2E_PART` 只做第几个改坏，片间就能让人。要不要这样由起的人看着办。
- 不想让的一趟（比如量用时的那一趟）：不加 `--parts`，和以前一样整趟占着。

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
- **分片跑的片间，这一段里不换手（web#508）**：
  - 带 `KE_E2E_NIGHTLY=1` 的整套：一片结束时还在 02:00–03:40 里，**不让**，不管谁排着，下一片接着跑（`events.tsv` 里 `kept`，`the night: …`；`suites.tsv` 的 `kept` 里记 `night:<次数>`）。过了 03:40 结束的那一片起，照常让。
  - 不带记号、02:00 前就拿到锁的整套：这一段里片间也不让（排着的不带记号的反正被扣着；它 02:00 前就在跑，照旧不动）。只有一个例外：队里有带记号的（每夜整套到了），它跑完手上这一片就让给每夜整套，自己的下一片和别的不带记号的一样扣到 03:40。

每夜整套的起跑处（不在这个仓库里，是 Ke 复核的每夜例行）在起 Playwright 的那一行前面写：

```
KE_E2E_NIGHTLY=1 KE_E2E_WHO=nightly bash <脚本>/e2e-lock.sh npx playwright test …原来的参数…
```

`.github/workflows/e2e-motion.yml`（带动效的每夜一趟）跑在 GitHub 的 runner 上，不在 imac，不经过这把锁，不用改。

一个提交的整套、或者其中几个文件，只要是无头 Chromium 对着替身核心的，可以不排这把锁：交给 `.github/workflows/e2e-commit.yml` 在 GitHub 的机器上跑（web#722）。怎么起、结果在哪读、哪几样留在 imac 和为什么，见 `docs/e2e-commit.md`。

`KE_E2E_LOCK_NOW=<1970 年起的秒数>` 只给演练用：这一趟的钟从那一刻起走，不读机器的钟点。平时不要设。

## 在本机证实

`bash dev/e2e-lock-drill.sh`（约 20 秒）：用只会 `sleep` 的假任务，对着一把临时目录里的锁，不起浏览器、不占端口、不碰真的那把锁，什么时候都能跑。它起三个几乎同时到的假任务，打印各自的起止和 `runs.tsv`，并且守住：一个接一个按到的先后跑；后一个拿到锁不早于前一个结束；两个数和钟对得上；占着锁的被 `kill -9` 后下一个马上拿到；等过了 `KE_E2E_LOCK_WAIT` 的带着 75 走；锁里再过锁不卡；`KE_E2E_LOCK=0` 和有 `CI` 时原样跑、什么都不写。

每夜那一段也在里面，用假钟点（`KE_E2E_LOCK_NOW`，给的是 UTC 的时刻，悉尼几点由脚本自己算），不真等到 03:40：03:39:56 到、不带记号的，03:40:00 才拿到锁，`queued_s` 是 4；02:30 带 `KE_E2E_NIGHTLY=1` 的马上跑，越过先到而被扣着的那个；01:59:50 和 03:40:00 到的不等；同一个 UTC 时刻，12 月是悉尼 02:00（扣）、7 月是 01:00（不扣），7 月的 02:00 也扣；01:59:58 拿到锁的跑过 02:00 一直到完，排在它后面、02:00 后才轮到的被扣。

分片让锁也在里面（web#508，同样用假钟点，各用各的锁）：三片的一趟，第 1 片跑着时到的短测夹在第 1、2 片之间跑，第 2 片跑着时到的夹在第 2、3 片之间，`runs.tsv`、`events.tsv` 的先后和 `suites.tsv` 的「让了 2 次」都对得上，`--status` 说得出第几片、预计几点放；没人排时三片连着跑、不让；02:30 带记号的分片跑不让给另一个带记号的；03:40:01 结束的那一片让给刚才被扣着的；01:59:58 拿到锁、不带记号的分片跑，02:00 后片间不让给不带记号的，让给带记号的而且自己的下一片被扣住；某一片退出码 2 则到此为止；`KE_E2E_LOCK=0` 时三片挨个跑、什么都不写。

演练里「后一个要在前一个拿到锁（或某一片开始）之后才到」的地方，是看到那个状态才往下走（最多看 20 秒，看不到就红），不是固定睡几秒当它到了；第 10 项的等待者有 8 秒说出「锁被一趟没有记录行的跑拿着」，锁一直占到它走、`--status` 也说完为止（web#514：原先只给 1 秒，整秒一翻它还没说就到点了）。

记录和占超提醒也在里面（web#610，第 16–18 项，各用各的锁，钟是演练自己的）：连着三趟短的，`holds.tsv` 里各一行，三个钟点齐、先后对，登记的时长分别是说的（`KE_E2E_EXPECT`）、沿用上一次的（`last-run`）、没有（`-`），`runs.tsv` 还是九栏；登记 1 秒、占 6 秒的一趟（演练里把 2 分钟换成 2 秒），它自己被提醒一次、排第一的被告诉一次、排第二的没被告诉，`events.tsv` 里 `overdue`、`overdue-next` 各一行，`overdue` 在上（web#722：按行的上下守，不看两行里的秒；第 17f 项同样），放锁后两个记号都不在、后面两趟照先后跑完；超过 2 倍但不到 2 分钟的、过了 2 分钟但不到 2 倍的，都不提醒（没登记的那条线对它们不起作用）；什么都没登记的（web#639，第 17f 项，演练里把 30 分钟换成 2 秒）占 5 秒：它自己被提醒一次、排第一的一次、排第二的 0 次，放锁后记号不在；什么都没登记、没过线的不提醒；分片跑只提醒占超的那一片；持锁的被 `kill -9`：`--status` 说锁空着并补上它「没正常放下」的一行，留下的那个看钟的进程 4 秒里一声不出，另一趟是下一个拿锁的来补，补在自己那一行上面，只补一行。

冻结脚本也在里面（web#722，第 19 项，各用各的锁，和第 16–18 项并排跑，不多占钟点）：一趟排着队时它的脚本被原地改写，轮到时跑的是入队时那一份，跑到一半再改一次也还是那一份，参数原样；排着的时候副本已经在 `frozen/<进程号>/` 里、和入队时的文件一个字节不差、权限是原文件去掉写位、两层目录是 `700`；`runs.tsv`、`holds.tsv`、`events.tsv` 里的命令还是交给它的那条，`queued` 的 `note` 写着副本和校验和；下一趟跑的是改过的；没等到锁就走了的、排着队被 `kill -9` 的，副本都收掉，最后 `frozen/` 是空的；分片跑的一趟在第 1 片里把自己的文件改了，第 2 片跑的还是入队时那一份；点了 `$0` 的、`KE_E2E_FREEZE=0` 的原地跑，`note` 里写着原因；用链接起的脚本，副本是一份自己的文件，权限照链接指的那个文件去掉写位；拷的时候读到的前后不一样，一次的再拷一次就好，两次的原地跑；`frozen/<进程号>` 被别人留下而没有主人的换掉，有主人的不碰、原地跑；不是脚本的命令（第 16 项那三趟）没有 `frozen/`，`queued` 那一行和以前一个字不差。

CI 的 `check` 每次都跑它。演练自己设了 `KE_E2E_LOCK=1`，所以在 CI 上也确实走锁、走到每夜那一段（只有第 5 项看的是「有 `CI` 就不走」）。

## 在 imac 上发键鼠（web#517）

imac 同时是一张有人在用的桌子。真键、真点击（扩展实测之类，Playwright 自己发不了的那种）只发到虚拟显示上，虚拟显示固定是 `:98`。有过一次 `xdotool key Escape` 没带显示号，键落到了真屏幕上正在用的窗口里（internal-qa#227）。所以现在是两条规矩，都做成了脚本，不靠人记。

### 一、发键鼠只经 `dev/imac-input.sh`，不裸调

```
DISPLAY=:98 bash dev/imac-input.sh xdotool key Escape
DISPLAY=:98 bash dev/imac-input.sh xte 'mousemove 10 10' 'mouseclick 1'
```

`xdotool`、`xte` 之类一律写在它后面，不直接调。它先看再放：

| 情形 | 结果 |
| --- | --- |
| `DISPLAY` 一字不差是 `:98` 或 `:98.0` | 原样执行后面的命令，退出码就是那条命令的 |
| `DISPLAY` 没设、是空的、`:0`、`:0.0`、`:99`、`:98.1`、`localhost:98`、`unix:98`、`:098`、前后带空格或换行 | 退出码 **77**，标准错误里说一句，**什么都不起、什么都不发** |
| 后面的命令不是 `xdotool`、`xte`（按光名字，从 `PATH` 找） | 退出码 **64**，什么都不起。`ydotool`、`wtype` 根本不看 `DISPLAY`，发的是机器自己的输入（真桌面），所以不放；写路径、`env xdotool`、`sh -c …` 是绕过名字，也不放 |
| `xte -x <显示>` | 退出码 **64**。`-x` 是 `xte` 自己另指显示，会盖过 `DISPLAY` |
| 没有命令 | 退出码 **64** |

几点取法：

- 只认 `:98` 和 `:98.0` 这两种写法，别的写法哪怕指的是同一个显示也不认。认得宽就要去猜，猜错一次就是一个键落到真桌面上。
- 它**不替调用的人设 `DISPLAY`**。忘了设的就在这里被拦下并且被告知，不是被悄悄补上：补上的话，「没带显示号」这个毛病就一直留在调用的脚本里，哪天不经它就又发到真屏幕上。
- 它不起 `Xvfb`，不起浏览器，也不去看 `:98` 上现在有没有东西；`:98` 没起时 `xdotool` 自己会报错，键哪儿也没去。
- CI 和别的机器上它也照样拦（它不看机器名）。规矩是给 imac 定的，脚本在哪儿都一个样。

### 二、本机实测先挡线上

本机起浏览器做实测（装了扩展的 Chromium 之类），一律先让它够不着线上：浏览器启动参数里带

```
--host-resolver-rules="MAP keepessence.app ~NOTFOUND, MAP *.keepessence.app ~NOTFOUND"
```

这样线上的域名在这个浏览器里根本解析不出来。**不映到 `127.0.0.1`**（最初是那样写的，12-20 cto 改掉）：imac 的 `0.0.0.0:80` 上有一个不是 KE 的服务在听，映到本机的话 `http://keepessence.app` 就打到它上面，既不是线上也不是要测的东西。也不为此另找端口。

**起跑前的硬门**：在这份隔离的浏览器配置里先请求一次 `https://keepessence.app/version.json`，结果必须是**名字解析失败**（Chromium 的 `ERR_NAME_NOT_RESOLVED`）。拿到任何应答（哪怕是 404、证书错、连接被拒）都说明这条规则没生效，**不入队、不起跑**，先查启动参数。这一步写在实测脚本里，每趟都做，不是第一次做过就算。

这一行不要各脚本自己抄，从脚本里拿（打印出来就是一个参数，不需要 `DISPLAY`）：

```
chromium "$(bash dev/imac-input.sh --host-rules)" --user-data-dir=… …
```

Playwright 的 `launchOptions.args`、`launchPersistentContext` 的 `args` 里也是同一项（那里不带外面的引号：`'--host-resolver-rules=MAP keepessence.app ~NOTFOUND, MAP *.keepessence.app ~NOTFOUND'`）。另一条路是先把扩展里的地址写成本机的再装；两条可以都做，至少做第一条，而且写成脚本的缺省，不是「这一趟记得加」。

### 不在这个仓库里的脚本怎么换过来（Ke 复核的实测脚本等）

1. 找出脚本里每一处 `xdotool …`、`xte …`（连同 `DISPLAY=… xdotool …` 这种），前面加上 `bash <web 的 main 检出>/dev/imac-input.sh`：`xdotool key Escape` → `DISPLAY=:98 bash <web 的 main 检出>/dev/imac-input.sh xdotool key Escape`。脚本开头已经 `export DISPLAY=:98` 的，只加前面那一截。
2. 起 `Xvfb` 的那一行用 `:98`；原来用别的号的改成 `:98`。
3. 起浏览器的那一行加上 `"$(bash <web 的 main 检出>/dev/imac-input.sh --host-rules)"`。
4. 换完在脚本里搜一遍，不应再有不在 `imac-input.sh` 后面的 `xdotool`、`xte`、`ydotool`、`wtype`。
5. 想先看拦不拦得住：`DISPLAY=:0 bash <web 的 main 检出>/dev/imac-input.sh xdotool getmouselocation; echo $?` 应是 77（这一条不会发任何东西：在调到 `xdotool` 之前就走了）。

旧检出里没有这个脚本的：`git show origin/main:dev/imac-input.sh > <某处>/imac-input.sh`，用那一份。

### 自测

`bash dev/imac-input-drill.sh`（不到一秒）：不起浏览器、不起显示、**不发任何键鼠**。它在临时目录里放 `xdotool`、`xte`、`ydotool`、`wtype` 的假货（只记下自己被谁、带着哪个 `DISPLAY`、什么参数调了），垫在 `PATH` 最前面，并且先确认 `PATH` 上找到的确实是假货，不是就停下。然后只看两样：退出码，和假货有没有被调到。守住的是上表每一行：`DISPLAY=:0`、没设、空的和各种别的写法都是 77 且假货没被调到；`:98`、`:98.0` 时假货被调到一次、`DISPLAY` 和参数原样、退出码传回来；不是 `xdotool`／`xte` 的、绕名字的、`xte -x` 的是 64 且没被调到；`--host-rules` 打印的一字不差就是上面那一项（`~NOTFOUND` 的写法），里面没有 `127.0.0.1`。把脚本里看 `DISPLAY` 的那一段拿掉，它就红。

CI 的 `check` 每次都跑它（在锁的演练后面一步）。**自己调试这个脚本时也只用假货，不对任何真显示试。**
