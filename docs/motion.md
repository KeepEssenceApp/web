# 动效

界面里会动的东西，多长、怎么加速减速，只从 `design/tokens.css` 取。这一页说每个值给谁用，和几条不能破的规矩。来由：Cheney 2026-12-16 给的「迪士尼 12 条动画原则在界面动效里怎么落地」。

## 时长

| token | 值 | 给谁 |
| --- | --- | --- |
| `--ke-dur-instant` | 80ms | 换色、切图标 |
| `--ke-dur-quick` | 160ms | 悬停、开关、勾选、按下和松手 |
| `--ke-dur-base` | 260ms | 弹层、面板、列表里一行的进出、通知 |
| `--ke-dur-base-exit` | 180ms | 上面这些离开时（离开比进入短约 30%） |
| `--ke-dur-slow` | 420ms | 整页转场、几样东西编排着进 |
| `--ke-dur-reduced` | 120ms | 系统开了「减少动态效果」时唯一留下的淡入淡出 |

上限 700ms：一次动效从开始到结束不超过它，含交错的延迟。转着等的图形是一圈一圈的，不算在这条里，一圈不超过 1.2s。

## 曲线

| token | 值 | 给谁 |
| --- | --- | --- |
| `--ke-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | 进入：快到位，再稳稳停下 |
| `--ke-ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | 离开：加速走掉 |
| `--ke-ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | 屏幕内从一处移到另一处（补位、换位置） |
| `--ke-ease-spring` | `cubic-bezier(0.34, 1.45, 0.64, 1)` | 回弹，过冲 6.6%：弹层打开、按下后松手 |

`linear` 只给颜色和透明度。会移动、会缩放的东西不用它。

## 交错

一组东西自上而下进场时，后一个比前一个晚 `--ke-stagger`（40ms）。延迟到 `--ke-stagger-max`（500ms）为止，再往后的和它同时进：

```css
animation-delay: min(calc(var(--i) * var(--ke-stagger)), var(--ke-stagger-max));
```

只在进页面那一次。滚动、刷新数据、处理完一条时不重播。

## 等待

| token | 值 | 给谁 |
| --- | --- | --- |
| `--ke-wait-show` | 400ms | 等了这么久才出「在等」的图形；比它短的等待什么都不出，免得一闪 |
| `--ke-loop` | 1200ms | 「在等」的图形走一圈 |

## 规矩

- **减少动态效果**（`prefers-reduced-motion: reduce`）：位移、缩放、过冲、交错、抖动全关，只留不超过 `--ke-dur-reduced` 的淡入淡出。
- **不推迟能用的时刻**：元素一上页面就能点、能读，动效只是画出来的样子。键盘操作和读屏不受影响。
- **只动 `transform`（含 `translate`、`scale`、`rotate`）和 `opacity`**。别的属性（高度、位置、阴影）动起来会重排，要动先量过不掉帧，并在这一页记一笔。
- **不闪、不跳帧、不穿层**：过渡中间不出现闪一下、上下层互相透出来。
- 进入用 `--ke-ease-out`，离开用 `--ke-ease-in` 且更短，屏幕内移动用 `--ke-ease-in-out`。

## CI 怎么守

`tests/motion.test.ts`（`npm test`，CI 的 `check` 跑）：

- `src/` 下的 `.css`、`.svg`、`.ts`、`.tsx` 里，`transition`、`animation` 和它们的 `-duration`、`-delay`、`-timing-function` 不许写出时间（`160ms`、`0.2s`），也不许写出曲线（`ease`、`ease-out`、`cubic-bezier(...)`、`steps(...)` 这一类），都用 `var(--ke-dur-*)`、`var(--ke-ease-*)`、`var(--ke-stagger*)`。
- `linear` 放行一种情形：这一个过渡或动画只改颜色、透明度（`transition` 看列出的属性，`animation` 看同一个文件里那组 `@keyframes` 改了什么）。时间照样要用 token。
- 脚本里的 `.animate(` 一律报出来，逐个看过再放进名单。
- 立尺子之前写下的 20 处列在文件里的 `OLD`。一处换到 token 上，就把它那一行从 `OLD` 里拿掉（不拿也会红）；`OLD` 只减不加。
- 同一个文件还守着 token 本身：六个时长的值、都不超过 700ms、离开比进入短约 30%、只有 `--ke-ease-spring` 过冲且在 5% 到 10% 之间。

`design/tokens.css` 是 spec 仓库那一份的拷贝（`npm run sync:spec`），改值先改 spec。
