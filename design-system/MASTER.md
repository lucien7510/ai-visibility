# GEO Monitor — 设计系统（精致现代 SaaS）

数据密集型 GEO 可见度分析后台。设计目标：克制、清晰、有层次，不牺牲一屏信息量。

## 设计原则
1. 保留品牌蓝（#1F4FD8），不换主色——换色是换皮，不是设计。
2. 用**字号、字重、留白、分隔**建立层次，而不是靠颜色堆砌。
3. 正文最小 13px、辅助文字最小 11px；关键数字用大号 + 等宽数字。
4. 卡片白底、细边框、柔和阴影；hover 有微弱位移与阴影加深。
5. 微交互 150–300ms，尊重 prefers-reduced-motion。
6. 不使用 emoji 作图标；所有 SVG 图标。

## 色板（沿用并微调现有语义 token）
| Token | 值 | 用途 |
|---|---|---|
| ink | #0F172A | 主文字 |
| sub | #64748B | 辅助文字 |
| line | #E4E9F0 | 边框 |
| canvas | #F6F8FB | 页面底 |
| brand | #1F4FD8 | 主色/强调 |
| brand-soft | #EDF2FE | 浅蓝底 |
| brand-deep | #16389B | 主色 hover |
| rise | #D92D20 | 涨/正向/高危 |
| fall | #0E9F6E | 跌/负向/正常 |
| 新增 muted | #F1F4F9 | 次级填充底 |
| 新增 ink-soft | #475569 | 次级正文 |

注：本项目语境中「涨/正向」用红色（rise），「跌/负向」用绿色（fall），遵循中国习惯。

## 字体
- 无衬线：系统字体栈（-apple-system / PingFang SC / Microsoft YaHei）
- 数字：等宽（SF Mono / Menlo / Consolas），用于 KPI、评分、百分比
- 字阶：标题 20 / 区块标题 15 / 正文 13 / 辅助 11 / 微 10
- 字重：标题 600，正文 400，强调 500–600

## 间距与圆角
- 页面主区 padding 24px（小屏 16/12）
- 卡片内 padding 20px
- 卡片间距 16px
- 圆角：卡片 12px、按钮/输入框 8px、chip 6px

## 阴影（层次核心）
- card: 0 1px 2px rgba(15,23,42,.04), 0 1px 3px rgba(15,23,42,.03)
- card-hover: 0 4px 12px rgba(15,23,42,.06), 0 1px 3px rgba(15,23,42,.04)
- pop: 0 12px 32px rgba(15,23,42,.12)

## 组件规范
- KPI 卡：label 11px/次级 → value 26px 等宽加粗 → unit 11px → note 11px 次级
- 区块标题：15px/600 + 下方 11px 说明；右侧操作区
- 按钮：主色实心 / 白底描边 / 文字，高 36px，hover 150ms
- Chip：11px，浅色底 + 同色系文字
- 表格：表头 11px 次级，正文 13px，行 hover 淡底

## 反模式（避免）
- 大面积渐变、玻璃拟态、霓虹发光（不适合数据后台，且方法论标注 avoid）
- 纯文字按钮无边界、图标按钮无 title/aria-label
- 一屏塞过多同权重卡片——用分组和留白建立节奏
