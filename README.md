# KeepEssence web

KeepEssence 的网页客户端：读的平台，加上网页收件箱。
The KeepEssence web app: read analyses, daily digests and notes, save from the web inbox, manage assistants and devices.

状态：1.x，内测中，线上在 keepessence.app。对着契约的假核心和线上的真核心都验过；真机上验了安卓的 Chrome（含装成应用、从分享菜单存入）和 iPhone 的 Safari。还没验的见下面「没验的」。

## 它做什么

| 页面 | 内容 |
|---|---|
| 今天 | 标题下的一行状态行（只在助手出问题、今天的每日摘要没出、有每日摘要没读时出；没有常驻的状态栏）、还没进每日摘要的解读和条目；页头有搜索和月历的图标。存入用每一页底部那一排里的「+」 |
| 每日摘要 | 最新一份，固定四部分，「读了，晚安」，按日期前后翻 |
| 笔记 | 快速查找、深挖队列、笔记（查看、下载、分享）、月历卡片 |
| 设置 | 助手和各步由谁做、接入一个助手、规则、设备（改名、改档、撤销、允许短码）、我的月历、通知、账户。只有管理档的设备有这个入口 |
| `/approve` | 允许一台设备：填或核对短码，可以调低权限 |
| `/authorize` | 允许一个助手：核心把浏览器转到这里 |
| `/share` | 系统分享菜单的落点：直接存入，回一句话 |
| `/save` | 一个地址带着要存的东西：`/save#u=<网址>&t=<标题>&x=<文字>&s=sc`（值都用百分号编码，放在 `#` 后面，不到服务器）。登录着就直接存入，回一句话和「撤销」；没登录先登录，登录完接着存。同一个标签页里再来一条（只换 `#` 后面，或带着新的 `#` 重新载入）照第一条那样自己存；只有上一条还没等到核心的答复、或距这个标签页上一次发出存入不满 3 秒时，停在「存这一条」等一下按。`u`（或只有一个网址的 `x`）指向这个站自己（页面所在的主机，以及 `keepessence.app`、`www.keepessence.app`）时不存，说一句话，下面也有「粘贴并存」。什么都没带来时，屏上有「粘贴并存」：按了才读剪贴板，里面的网址（或一段字里的第一个网址）当链接存，别的文字当文字存；读到的是空的、和没读到（没点系统的「粘贴」、被拒、浏览器不给），各说一句，按钮都还在。地址里带 `c=1`（东西是从剪贴板读的）或是按「粘贴并存」存的，存好那句话说「剪贴板里的链接已存入」「剪贴板里的文字已存入」。它是单独的一页（`save.html`、`src/save-link/`），不带应用的壳；服务器把 `/save` 答成 `save.html` |

网页只经接口契约和核心说话（`contract/openapi.yaml`）。应用和接口同一个域名，所以请求都是相对路径 `/v1/...`。

## 结构

| 位置 | 内容 |
|---|---|
| `src/` | Vite + Preact + TypeScript，没有界面框架，手写的 CSS |
| `src/i18n/zh.ts`、`en.ts` | 界面上的每一句话，中英各一份。只用 `design/terms.md` 里的词 |
| `src/styles/app.css` | 样式。颜色、圆角、字号只取 `design/tokens.css`，不写色值；动效的时长和曲线也只取那里（`docs/motion.md`） |
| `public/` | `manifest.webmanifest`、`sw.js`（通知和分享入口，不缓存接口应答）、`reload-once.js`（两张页面在 `<head>` 里载入的脚本：`/assets/` 下的文件没载入时把页面重新要一次；地址不随版本变，见 `docs/pitfalls.md`）、图标 |
| `contract/`、`design/` | 从 spec 仓库拷来的契约、色表、用词表、词表。不在这里改；`npm run sync:spec` 重新拷 |
| `dev/fake-core.mjs` | 契约的内存假核心，内容全是编的。开发和端到端测试用 |
| `tests/` | 单元检查：颜色、用词、凭据、像密码的内容 |
| `e2e/` | Playwright 端到端：桌面和手机（带触摸）两种视口 |
| `docs/pitfalls.md` | 踩过的坑 |
| `docs/motion.md` | 动效：时长、曲线、交错的 token 给谁用，几条规矩，CI 怎么守 |

## 开发

需要 Node 22。

```
npm install
npm run dev          # http://127.0.0.1:8792，/v1、/oauth、/mcp、/.well-known、/c 转给核心 http://127.0.0.1:8801
```

核心没跑起来时用假核心：

```
npm run fake         # 假核心，http://127.0.0.1:8803
npm run dev:fake     # 另开一个终端；同样是 8792，接口转给假核心
```

假核心的登录：任何 `@example.com` 的邮箱，验证码固定是 `246810`。它也直接提供构建好的 `dist/`（和线上一样，带单页回退），所以 `npm run build && npm run fake` 之后打开 `http://127.0.0.1:8803` 就是整套应用。

## 测试

```
npm run typecheck
npm test             # 单元检查
npm run build
npm run e2e          # 自己构建、起假核心，在 Chromium 的桌面和手机视口里跑
```

在 imac 上，`npm run e2e` 先排一把锁再跑：那台机器上同时只跑一趟 Playwright，后到的排队等，排队和实际用时分开记（`npm run e2e:queue` 看谁占着；直接 `npx playwright test` 不走锁。见 `docs/e2e-lock.md`）。别的机器和 CI 上没有这一步。

在 Mac 上，`npm run e2e` 缺省略过点名剪贴板的用例文件：`e2e/` 下文本里带 `clipboard` 这个词（不分大小写）的那些。哪些文件算，每次载入 `playwright.config.ts` 时现算（`e2e/clipboard-files.ts`），不留名单；只提到剪贴板、不真碰它的文件也一起略过。原因：Mac 的桌面可能有人在用，复制、粘贴的用例可能碰到那个人的剪贴板。起跑时第一行（写在标准错误里）说这一趟收了几份、略过哪几份、为什么；点名跑一份被略过的，Playwright 报没有用例，退出码不是 0。

```
KE_E2E_CLIPBOARD=1 npm run e2e   # Mac 上也收这些文件：只在桌面没有人用的机器上这样跑
KE_E2E_CLIPBOARD=0 npm run e2e   # 在哪种系统上都不收
```

别的系统缺省全收，什么都不用设；`1`、`0` 之外的取值当没设。自己另写的配置（比如换端口）要把仓里这一份整个展开（`...base`）才带得上这道略过。新写的用例只要给剪贴板权限、用 `navigator.clipboard`，或按「复制」「分享」「从剪贴板存入」、手机底部那一排的「+」，文件里就得有 `clipboard` 这个词（注释里有也算）；没有的话 `tests/e2e-clipboard.test.ts` 会失败。

对着别的后端跑端到端：

```
BASE_URL=http://127.0.0.1:8792 LOGIN_EMAIL=you@example.com LOGIN_CODE=123456 npm run e2e
```

带 `BASE_URL` 时不起假核心；依赖假核心的示例内容和 `/__test/*` 的测试会跳过，`e2e/real-core.spec.ts` 只在这时跑（真的授权服务器、真的短码、助手存回笔记）。没有 `LOGIN_CODE` 时，测试用核心的管理接口取验证码：`ADMIN_SECRET` 是它的密钥，`ADMIN_URL` 是核心自己的地址（`BASE_URL` 是 Vite 时要给，Vite 不转 `/admin`）。

```
# 核心在 8801（见 ../core 的 README），Vite 在 8792
BASE_URL=http://127.0.0.1:8792 ADMIN_URL=http://127.0.0.1:8801 ADMIN_SECRET=… npm run e2e
```

截图（浅色深色、桌面手机各一套，放在 `screenshots/`，不进仓库）：

```
npm run build && npm run fake &
node dev/shots.mjs
```

三项自动检查各自守着一条验收标准：

| 检查 | 标准 |
|---|---|
| `tests/colours.test.ts` | W8：样式和组件里出现色表以外的颜色就失败 |
| `tests/words.test.ts` | W9：两份词典里出现「不用的词」就失败；组件里直接写中文也失败 |
| `tests/credential.test.ts`、`e2e/credential.spec.ts` | W11：凭据只进浏览器存储和请求头，不进页面 |

## 构建和部署

```
npm run build        # 产物在 dist/
```

`dist/version.json` 写着这份产物是哪个版本、哪个提交：`{"name":"keepessence-web","version":"<版本>","commit":"<提交号>"}`。发版时两样由发版的那一步经环境变量 `KE_VERSION`、`KE_COMMIT` 给；本地构建没有这两个变量，版本是 `0.0.0-development`，提交是空的。里面不写时间。

线上的网页由 core 的服务器从一个目录直接发，不再部署到 Cloudflare 的 Worker。

发版时 CI 构建产物并挂到 GitHub Release：`main` 上的检查通过之后，版本号算出来、tag 还没打的时候，`dev/release-tarball.mjs` 按这个版本号构建、打包、检查，检查不过就不发。每个 Release 带两个附件：

| 附件 | 内容 |
|---|---|
| `keepessence-web-v<版本>.tar.gz` | `dist/` 里的全部文件。解开就是 `index.html`、`version.json`、`assets/` 这些，外面不套目录 |
| `keepessence-web-v<版本>.tar.gz.sha256` | 上面那个文件的 sha256，一行，`sha256sum` 的格式 |

下载之后校验 sha256（两个文件放在同一个目录里）：

```
sha256sum -c keepessence-web-v<版本>.tar.gz.sha256     # 没有 sha256sum 的 macOS：shasum -a 256 -c keepessence-web-v<版本>.tar.gz.sha256
```

要连包里的内容一起核对（`version.json` 的版本和提交、每张页面引用的文件都在包里、页面里没有写在页面里的脚本）：

```
node dev/release-tarball.mjs --check keepessence-web-v<版本>.tar.gz <版本> [<提交号>]
```

上线是服务器按 tag 下载这两个文件、校验后切换，由后端这边安排。**合并和发 tag 不等于上线。** 线上是哪个版本，读 `/version.json`。

改了构建或打包之后先在本地演练一遍，只构建、打包、检查，不打 tag、不发布：

```
node dev/release-tarball.mjs 1.2.3     # 在仓库根目录留下 keepessence-web-v1.2.3.tar.gz 和它的 .sha256
```

同一个提交打两次，两个文件每个字节都一样（文件按路径排序，时间是 0，属主是 0:0，gzip 头里不写文件名和时间）。

## 先读

- [平台](https://github.com/KeepEssenceApp/spec/blob/main/product/platforms.md)：读的平台、设备权限、状态栏、通知。
- [产品形态](https://github.com/KeepEssenceApp/spec/blob/main/product/form.md)：读的界面。
- [验收标准](https://github.com/KeepEssenceApp/spec/blob/main/product/acceptance.md)：第 4 节 W1–W11。
- [UX mock](https://github.com/KeepEssenceApp/spec/tree/main/design/mock)：打开 `index.html#web`。
- 接口见 [spec/contract](https://github.com/KeepEssenceApp/spec/tree/main/contract)。

## 没验的

- iPhone 上的「加到主屏幕」没点过；iPhone 上的通知没验（要先加到主屏幕才收得到）。
- 核心换过推送钥匙之后，打开页面自己重新订阅：自动测试用的是推送那一层的替身（`e2e/push-resubscribe.spec.ts`），不经过真浏览器的订阅，也不经过推送服务。Safari 上不点就重新订阅成不成没量过；哪些浏览器不给读订阅用的钥匙也没量过（见 `docs/pitfalls.md`）。
- 每日摘要页没有在线上的浏览器里看过，只经接口核对了内容；对着假核心的浏览器测试是过的。
- 像密码的内容先问，只对着假核心验过。
- 对比度没有量过。
- 安卓上从 Chrome 的网页里长按图片「分享图片」：图片到不了应用，存下的是网页的地址（Chrome 不把它自己的文件交给装好的应用，见 `docs/pitfalls.md`）。从相册等别的应用分享图片没验。

验过的：安卓真机（Samsung S23 的 Chrome）上登录、读解读、左右滑、网页收件箱存入、装成应用、从系统分享菜单存入；iPhone 12 Pro 的 Safari 上登录、读解读、左滑。线上的浏览器测试（`BASE_URL=https://keepessence.app`）覆盖存入、允许页、批准短码、笔记的快速查找和下载、月历、公开月历图。

## 参与

见 [贡献指南](https://github.com/KeepEssenceApp/.github/blob/main/CONTRIBUTING.md)。许可证：[AGPL-3.0](LICENSE)。
