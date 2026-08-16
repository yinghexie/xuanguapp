# 股票选股分析软件 - 需求拆解文档

## 产品概述

- **产品类型**: 股票分析工具软件（金融类 Web 应用）
- **场景类型**: <scene_type>prototype-app</scene_type>
- **目标用户**: A股短线交易者、打板选手、情绪流投资者
- **核心价值**: 通过弱转强涨停选股模型和市场情绪周期分析，辅助投资者捕捉短线交易机会，规避情绪退潮期风险
- **界面语言**: 中文
- **主题偏好**: 深色（深蓝/黑色背景，金色/红色/绿色强调色，专业金融风格）
- **导航模式**: 路径导航
- **导航布局**: Topbar（顶部导航栏）

---

## 页面结构总览

| 页面名称 | 文件名 | 路由 | 页面类型 | 入口来源 |
|---------|-------|------|---------|---------|
| 首页/概览 | `OverviewPage.tsx` | `/` | 一级 | 导航 |
| 弱转强选股 | `WeakToStrongPage.tsx` | `/weak-to-strong` | 一级 | 导航 |
| 情绪分析 | `SentimentPage.tsx` | `/sentiment` | 一级 | 导航 |
| 股票详情（K线） | `StockDetailPage.tsx` | `/stock/:code` | 二级 | 弱转强选股页 → 点击股票行 |

---

## 页面布局建议

### 首页/概览页
- **布局模式**: 上下分区 + 卡片网格布局
- **视觉重心**: 市场概览指标卡 + 情绪状态指示（首屏核心信息）
- **结果承载区**: Top5 候选股票列表 + 近期情绪节点提醒；初始态直接展示 mock 数据

### 弱转强选股页
- **布局模式**: 上下分区（顶部筛选区 + 中部 Tab + 底部表格/K线详情）
- **视觉重心**: 股票列表表格（核心操作区）
- **结果承载区**: 表格下方/右侧 K 线图区域；初始态显示「今日候选」Tab 列表，点击行后展示 K 线详情

### 情绪分析页
- **布局模式**: 左右分栏（左侧主图表区 + 右侧信息面板），移动端上下堆叠
- **视觉重心**: 情绪周期曲线图（占据左/上主要区域）
- **结果承载区**: 情绪温度计仪表盘 + 今日情绪面板 + 情绪节点列表；初始态展示近 30 日数据

---

## 导航配置

- **导航布局**: Topbar（顶部固定导航栏，深色金融风格）
- **导航项**（仅一级页面）:
  | 导航文字 | 路由 | 图标(可选) |
  |---------|------|-----------|
  | 首页/概览 | `/` | LayoutDashboard |
  | 弱转强选股 | `/weak-to-strong` | TrendingUp |
  | 情绪分析 | `/sentiment` | Activity |

---

## 数据来源声明

| 数据/操作 | 来源类型 | 实现要求 | mock 兜底 |
|---|---|---|---|
| 大盘指数与市场概览数据 | demo-mock | `src/data/marketData.ts` 中定义模拟数据，基于 A 股真实逻辑构造 | ✅ 本身就是 mock |
| 弱转强候选股票列表 | demo-mock | `src/data/weakToStrongStocks.ts` 中构造 20+ 只股票数据，含烂板日、换手率、量比、评分等字段 | ✅ 本身就是 mock |
| 股票 K 线数据 | demo-mock | `src/data/klineData.ts` 中按股票代码生成近 60 日 K 线模拟数据（开高低收量） | ✅ 本身就是 mock |
| 情绪周期数据 | demo-mock | `src/data/sentimentData.ts` 中构造近 30 个交易日的情绪指标（涨停数、跌停数、炸板率等） | ✅ 本身就是 mock |
| 情绪节点历史记录 | demo-mock | `src/data/sentimentNodes.ts` 中定义冰点和高潮节点及市场特征描述 | ✅ 本身就是 mock |
| 参考案例数据 | demo-mock | 圣阳股份、华电辽能等案例数据内置于对应数据文件 | ✅ 本身就是 mock |

> **全局声明**: 页面底部标注「数据仅供演示，实盘请对接券商行情接口」。所有数据均为基于 A 股真实逻辑构造的模拟数据。

---

## 功能列表

### 页面: 首页/概览 (`OverviewPage.tsx`)
- **页面目标**: 一站式查看当日市场整体状况、弱转强候选精选和情绪状态，快速把握盘面
- **功能点**:
  - **今日市场概览**: 展示上证指数、深证成指、创业板指涨跌幅，涨跌家数（红涨绿跌），涨停数、跌停数、炸板率等核心指标，以 KPI 卡片形式排列
  - **今日弱转强候选 Top5**: 展示评分最高的 5 只候选股票，含股票代码、名称、评分、烂板类型，点击行跳转至弱转强选股页并定位该股票
  - **当前情绪状态指示**: 以大号情绪温度计仪表盘展示当前情绪分值及状态（冰点/低迷/正常/活跃/高潮），附带简要文字说明
  - **近期情绪节点提醒**: 列表展示最近 3-5 个情绪节点（冰点或高潮），含日期、类型、一句话特征，点击跳转至情绪分析页
  - **底部数据源声明**: 固定在页面底部，展示「数据仅供演示，实盘请对接券商行情接口」提示文字

### 页面: 弱转强选股 (`WeakToStrongPage.tsx`)
- **页面目标**: 浏览、筛选和分析符合"烂板爆量 → 次日弱转强"模式的股票
- **功能点**:
  - **日期筛选**: 顶部日期选择器，支持按日期范围筛选历史回测数据；「今日候选」Tab 下默认锁定为当前日期
  - **Tab 切换**: 「今日候选」Tab 展示当日评分排序的候选股票；「历史回测」Tab 展示历史上已验证的弱转强案例及后续表现
  - **可排序股票列表表格**: 列含股票代码、股票名称、烂板日、烂板类型（反复开板/尾盘回封/未能回封）、换手率、量比、次日表现（涨停/大涨/平盘/下跌）、连板数、入选评分；支持点击表头按评分/换手率/量比升序降序排序
  - **入选评分与理由展开**: 点击评分列或行展开，展示 0-100 分评分及具体入选理由（如"量比3.2、换手率12%、尾盘勉强回封，符合爆量烂板特征"）
  - **点击查看 K 线图**: 点击股票行后，页面下方/右侧展开 ECharts K 线图，标注烂板日（黄色标记）和转强日（红色标记），支持缩放和平移
  - **参考案例展示**: 页面右侧或底部固定展示「经典案例」卡片，含圣阳股份 002580、华电辽能 600396 案例，点击可直接加载对应 K 线图

### 页面: 情绪分析 (`SentimentPage.tsx`)
- **页面目标**: 追踪市场情绪周期变化，识别冰点与高潮节点，辅助仓位决策
- **功能点**:
  - **情绪周期曲线图 (ECharts)**: 展示近 30 个交易日的多指标折线/柱状组合图，包含涨停数量（红色柱）、跌停数量（绿色柱）、炸板率（黄色折线）、连板高度（紫色折线）、昨日涨停指数涨跌幅（灰色面积）；X 轴为日期，支持 hover 查看当日详情
  - **冰点/高潮节点标记**: 在曲线上用蓝色圆点标记冰点日、红色圆点标记高潮日，hover 显示该日市场特征摘要
  - **情绪温度计仪表盘 (ECharts Gauge)**: 0-100 度情绪仪表盘，颜色从蓝（冷）到红（热）渐变，指针指示当前情绪分值，下方文字标注当前情绪状态（冰点/低迷/正常/活跃/高潮）
  - **今日情绪面板**: 卡片形式展示今日各项情绪指标数值及状态标签，指标异常时高亮（如炸板率>40%标红、涨停数<80标蓝）
  - **情绪节点历史列表**: 表格形式列出历史冰点和高潮日期、类型、当日市场特征简述，支持按日期倒序/正序排列
  - **参考案例区**: 展示 2026-08-03 冰点、2026-06-12 冰点及高潮转退潮案例的详细描述，点击对应日期可在曲线图上定位并高亮

### 页面: 股票详情（K线）(`StockDetailPage.tsx`)
- **页面目标**: 深度查看单只股票的 K 线走势及弱转强模式细节
- **页面说明**: 此页通过路由 `/stock/:code` 访问，从弱转强选股页点击股票进入
- **功能点**:
  - **股票基本信息头**: 展示股票代码、名称、当前价、涨跌幅、烂板日、转强日、连板数等关键信息
  - **日 K 线图 (ECharts)**: 蜡烛图 + 成交量柱状图，支持缩放、平移、MA 均线；烂板日用黄色圆形标记并标注「烂板」，转强日用红色向上箭头标记并标注「转强」
  - **入选评分与理由详情**: 右侧/下方展示评分雷达图或分项得分（量能、封板、换手、竞价等维度）及详细入选说明
  - **后续走势统计**: 展示转强日后 N 日（1日/3日/5日/10日）的累计涨跌幅和最大涨幅统计

---

## 数据共享配置

| 存储键名 | 数据说明 | 使用页面 |
|---------|---------|---------|
| `__global_stock_market_overview` | 当日市场概览数据，类型 `IMarketOverview` | 首页/概览页、情绪分析页 |
| `__global_weak_to_strong_list` | 弱转强股票列表，类型 `IWeakToStrongStock[]` | 首页/概览页（Top5）、弱转强选股页、股票详情页 |
| `__global_sentiment_data` | 近30日情绪周期数据，类型 `ISentimentDay[]` | 首页/概览页、情绪分析页 |
| `__global_sentiment_nodes` | 历史情绪节点列表，类型 `ISentimentNode[]` | 首页/概览页、情绪分析页 |

```ts
// 市场概览
interface IMarketOverview {
  date: string;
  indices: { name: string; value: number; change: number; changePercent: number }[];
  upCount: number;
  downCount: number;
  limitUpCount: number;
  limitDownCount: number;
  friedBoardRate: number; // 炸板率 %
}

// 弱转强股票
interface IWeakToStrongStock {
  code: string;
  name: string;
  badBoardDate: string; // 烂板日
  badBoardType: 'repeated_open' | 'late_close' | 'failed_close'; // 烂板类型
  turnoverRate: number; // 换手率 %
  volumeRatio: number; // 量比
  nextDayPerformance: 'limit_up' | 'big_up' | 'flat' | 'down';
  consecutiveBoards: number; // 连板数
  score: number; // 入选评分 0-100
  reasons: string[]; // 入选理由
  isTodayCandidate: boolean; // 是否今日候选
  caseName?: string; // 参考案例名称（如"圣阳股份"）
}

// 单日情绪数据
interface ISentimentDay {
  date: string;
  limitUpCount: number; // 涨停数
  limitDownCount: number; // 跌停数
  friedBoardRate: number; // 炸板率 %
  maxConsecutiveBoard: number; // 连板高度
  prevLimitUpChange: number; // 昨日涨停指数涨跌幅 %
  sentimentScore: number; // 情绪分值 0-100
}

// 情绪节点
interface ISentimentNode {
  date: string;
  type: 'ice_point' | 'climax'; // 冰点 / 高潮
  title: string;
  features: string[]; // 市场特征描述
}
```

---

## 技术选型备注

- **前端框架**: React + TypeScript（用户明确要求）
- **图表库**: ECharts（用户明确要求），用于 K 线图、情绪周期曲线图、情绪温度计仪表盘、雷达图
- **UI 风格**: 深色金融主题（深蓝/黑底 + 金色强调 + 红涨绿跌配色），响应式布局
- **数据层**: 全部使用 TypeScript const 模拟数据，符合 demo-mock 类型要求；预留接口层以便未来对接券商行情 API

-------

<scene_type>prototype-app</scene_type>

# UI 设计指南

## 1. 设计推导依据

- **参考意图**: Free Direction —— 无参考图，从专业股票看盘软件语义与深色金融需求自主建立视觉系统
- **核心情绪 / 应用类型**: 专业盯盘感的深色金融分析工具，高密度数据、快速决策、冷静克制
- **独特记忆点**: 金色分数评级 + 红涨绿跌 A 股语义 + K 线图上"烂板日/转强日"双标记竖线，形成一眼可识别的弱转强模式视觉锚点

## 2. Art Direction

- **方向名**: 深空交易台
- **Design Style**: Modern Dark 现代深色 + Dot Matrix 点阵数据感 —— 契合专业看盘软件的冷静、高密度、数据优先特质
- **DNA 参数**: 圆角 subtle(`rounded-sm`/`rounded-md`) / 阴影 subtle(`shadow-sm` 内发光感) / 间距 compact(`gap-2`/`p-4`) / 字体方向:正文无衬线清晰+数字等宽 / 装饰手法:细金线分割、点阵底纹、发光高亮
- **应用类型**: Tool / Dashboard —— 顶部导航 + 多 Tab 数据面板，表格与图表并列

## 3. Color System

**色彩关系**: 极深靛蓝黑背景 + 冷灰中性层级 + 香槟金主色(评级/高亮) + 红涨绿跌语义色 + 冰点蓝/高潮红情绪标记
**配色设计理由**: 深空靛蓝黑营造专业盯盘沉浸感，降低长时间使用的视觉疲劳；金色作为 primary 承担评分、关键数据高亮与品牌识别，区别于普通红绿色；红涨绿跌遵循 A 股用户习惯；冰点蓝/高潮红用于情绪周期节点标注
**主色推导**: 从金融行业的"黄金/贵金属"语义提取香槟金，饱和度克制避免俗艳，作为评级分数、关键指标、激活态的主视觉锚点，与深色背景形成高对比又不刺眼
**使用比例**: 70% 深色中性(bg/card/border) / 22% 语义色(红涨绿跌+情绪色) / 8% 金色 primary；primary 仅用于评分、核心指标数字、tab 激活下划线、主按钮，不滥用

| 角色 | CSS 变量 | Tailwind Class | HSL 值 | 设计说明 |
|---|---|---|---|---|
| bg | `--background` | `bg-background` | hsl(222 47% 6%) | 页面背景，极深靛蓝黑 |
| card | `--card` | `bg-card` | hsl(222 40% 9%) | 卡片与面板，略亮于 bg 形成层次 |
| text | `--foreground` | `text-foreground` | hsl(210 20% 92%) | 主文字，冷白高对比 |
| textMuted | `--muted-foreground` | `text-muted-foreground` | hsl(215 15% 55%) | 辅助文字、说明、元信息 |
| primary | `--primary` | `bg-primary` / `text-primary` | hsl(42 90% 58%) | 香槟金，评分、核心数据、激活态 |
| primaryForeground | `--primary-foreground` | `text-primary-foreground` | hsl(222 47% 8%) | 金色上的深色文字 |
| accent | `--accent` | `bg-accent` | hsl(222 35% 14%) | hover/focus/选中浅底、菜单项状态 |
| accentForeground | `--accent-foreground` | `text-accent-foreground` | hsl(210 20% 85%) | accent 上的文字 |
| border | `--border` | `border-border` | hsl(222 25% 18%) | 细边界、表格分隔线 |

**语义色提示**:
- 上涨/涨停/高潮: hsl(0 75% 55%) —— bg: hsl(0 75% 12%) / border: hsl(0 75% 35%) / text: hsl(0 85% 65%)；饱和度与 primary 对齐，A 股红涨语义
- 下跌/跌停/冰点: hsl(145 65% 48%) —— bg: hsl(145 65% 10%) / border: hsl(145 65% 28%) / text: hsl(145 70% 58%)；A 股绿跌语义，饱和度与红对称
- 情绪冰点蓝标记: hsl(200 85% 55%) —— bg: hsl(200 85% 12%) / border: hsl(200 85% 40%) / text: hsl(200 90% 68%)；冷蓝色系，与深色基底协调
- 警告/炸板率高: hsl(30 90% 55%) —— bg: hsl(30 90% 12%) / border: hsl(30 90% 35%) / text: hsl(30 95% 65%)；橙金色系，与 primary 色温一致

## 4. 字体与节奏

- **font-display**: Noto Sans SC + Space Grotesk —— 中文标题清晰稳重，英文/数字带科技感棱角，契合金融工具气质
- **font-body**: Noto Sans SC + IBM Plex Mono —— 正文清晰可读，数字使用等宽字体，表格与数据列对齐整齐
- **字号**: H1 text-2xl；H2 text-lg；body text-sm；muted text-xs；数据数字 text-xl ~ text-3xl 加粗
- **圆角**: 小 —— `rounded-sm` 卡片、`rounded-md` 按钮与输入框；专业看盘软件的硬朗边缘感

## 5. 全局布局契约

- **Reference Layout Use**: 按需求结构推导，顶部导航 + 三页结构(概览/弱转强/情绪分析)
- **Page / Section Order**: 首页概览 → 弱转强选股器 → 情绪节点分析器，与需求功能模块 1:1 对齐
- **Standard Content Zone**: 后台 `max-w-[1400px]` + `mx-auto`，数据密集型面板需要足够宽度承载表格与图表
- **Shell / Frame Alignment**: 顶部导航栏全宽，内容区与导航同宽内边距对齐，整体同宽节奏
- **Padding & Rhythm**: `px-4 md:px-6 lg:px-8 py-6 md:py-8`，卡片内边距 `p-4 md:p-5`，保持 4px 倍数紧凑节奏
- **Full-bleed Zones**: 顶部导航栏全宽；数据图表容器撑满卡片宽度，不受内容区额外收窄
- **Local Narrowing**: 无；本产品为数据密集型，充分利用宽度
- **Overflow Strategy**: 股票列表表格、情绪节点列表使用 `overflow-x-auto`，移动端横向滚动
- **Flexibility Boundary**: 允许移动端卡片堆叠、表格横向滚动、字号微调；不允许改变主色、圆角、深色基底和涨跌色语义

## 6. 视觉与动效

- **装饰**: 细金线分割、点阵微底纹、数据发光高亮
- **阴影/边界**: 轻 —— 卡片用 1px 边界 + 极微内发光，不使用厚重外阴影
- **动效**: 克制 —— hover 状态轻微提亮 + 边界发光；数据更新时数字 200ms 淡入过渡；图表入场无夸张动效；tab 切换 150ms 滑入

## 7. 组件原则

- 按钮、表格行、Tab、筛选器必须有 Default / Hover / Active / Focus / Disabled 状态
- Primary 金色按钮仅用于核心行动(开始回测、加入自选等)；表格操作、筛选使用 outline / ghost 样式
- 涨跌数字使用对应语义色 + 等宽字体，涨前加 `+`、跌前加 `-`，颜色不是唯一表达
- K 线图中烂板日用橙色虚线竖线 + "烂"字标注，转强日用红色实线竖线 + "强"字标注
- 情绪温度计仪表盘使用渐变色带(绿→黄→红)，指针位置对应当前情绪分值
- 所有可交互元素 `focus-visible` 使用金色 2px 外描边

## 8. Image Direction

- **Image Role**: 无强制图片需求，优先通过数据可视化、排版、色彩和细金线装饰建立视觉记忆点
- **Image Art Direction**: 无强制图片需求
- **Image Prompt Keywords**: 无
- **Image Avoidance**: 避免通用商务人物素材、无意义金融抽象图、K 线拼贴海报感插图

## 9. Anti-patterns

- **Split personality**: 页面之间切换深浅主题、圆角或涨跌色方向；全站统一深色金融风格与红涨绿跌语义
- **Phantom tokens**: 编造不存在的 CSS 变量；只使用已定义的 9 个基础 token + 4 个语义色
- **Default SaaS drift**: 回到默认蓝色按钮、白色卡片；用深空靛蓝 + 香槟金 + 红绿涨跌的金融语义塑造界面
- **Invisible interaction**: hover 做了 focus-visible 丢了；每个可交互元素都要有金色描边的键盘可见状态
- **Gold everywhere**: 金色铺满按钮、图标、边框、链接；按 8% 比例把 primary 收回到评分、核心数字和主行动
- **Status color drift**: 涨跌色饱和度过高刺眼；语义色饱和度与 primary 金色对齐 ±15%，保持整体克制