# 选股工作台（Stock Workbench）

纯静态前端应用：HTML + CSS + 原生 JS，零外部依赖、零构建步骤，图表全部用 Canvas 2D 自绘，
数据为内置结构化模拟行情。双击 `index.html` 即可在浏览器中直接运行（无需本地服务器）。

> 所有数据均为演示用途的模拟数据，不构成任何投资建议。

## 一、目录结构

```
output/
├─ index.html            双视图单页骨架（首页 / 动态自选股 / 多股对比抽屉）
├─ README.md             本说明文件
└─ assets/
   ├─ styles.css         深色行情主题、卡片栅格、表格、筛选面板、标签、进度条、响应式
   ├─ data.js            结构化模拟数据（指数 / 板块 / 60 只股票 / 涨跌分布 / 资金流 / 情报 / 备选股）
   ├─ charts.js          零依赖 Canvas 图表库（折线、双向柱、直方图、环形、横向进度条、迷你走势）
   └─ app.js             状态驱动交互（股票池 / 推荐方案 / 8 类筛选 / 排序 / 分组 / 增删 / 对比 / 联动）
```

## 二、功能对照

### 1. 首页行情（`#view-home`）

| 模块 | 内容 | 实现位置 |
|---|---|---|
| 大盘概览 | 5 大指数卡片：上证指数、深证成指、创业板指、科创50、沪深300，含点位、涨跌额、涨跌幅、成交额与 60 日迷你走势 | `app.js → renderIndexCards` |
| 主要指数走势 | 可切换指数的 60 日折线图（渐变面积 + 末点高亮 + 区间最高/最低） | `app.js → renderIndexTrend`、`charts.js → line` |
| 涨跌分布 | 11 个区间直方图（跌停 → 涨停），上涨/下跌/涨停跌停/涨跌比统计 | `app.js → renderBreadth`、`charts.js → histogram` |
| 行业板块数据与趋势 | 12 个板块的双向涨幅柱、双向资金流柱、明细表（涨跌幅、净流入、成交额、涨跌家数、20 日迷你趋势） | `app.js → renderSectors`、`charts.js → divergingRows` |
| 资金流向 | 主力/超大单/大单/北向指标卡、双向资金结构进度条、行业净流入环形图、近 5 日主力净流入折线 | `app.js → renderFlow`、`charts.js → hbar / donut / line` |
| 行情分析情报摘要 | 8 条情报：标签、时间、来源、摘要、影响方向（利好/中性/利空用左侧色条区分） | `app.js → renderIntel` |

### 2. 动态自选股（`#view-watchlist`）

| 能力 | 说明 |
|---|---|
| 股票池切换 | 全部股票 / 最近涨停 / 近期热点 / 大资金流入 / 大机构持有，标签上实时显示各池数量 |
| 推荐筛选方案 | 6 套可一键套用方案：短线强势、资金抢筹、低估值蓝筹、机构重仓、底部启动、高弹性成长；套用后仍可继续微调 |
| 8 类参数联动筛选 | 涨跌幅（区间）、成交量、换手率、资金净流入、PE、PB、技术形态（多选标签）、机构持仓；任一条件变化即时重算列表与命中数 |
| 表头排序 | 股票名、行业、现价、涨跌幅、成交量、换手率、净流入、PE、PB、技术形态、机构持仓，点击表头切换升/降序 |
| 三种分组管理 | 不分组 / 按行业分组 / 按股票池分组 / 按涨跌幅区间分组（涨停、强势上涨、小幅上涨、平盘、小幅下跌、弱势下跌） |
| 自选增删 | 表格行「加入自选 / 移出自选」、备选股卡片「加入自选」；自选数量显示在顶部标签上并写入 `localStorage` |
| 多股对比 | 勾选最多 4 只股票，底部抽屉展示指标对比表，自动高亮最优值（涨幅/换手/净流入/机构持仓取最大，PE/PB 取最小） |
| 首页联动 | 点击首页任一板块行或「筛股票」按钮，自动切换到自选股视图，带入行业条件并按行业分组 |
| 条件标签 | 生效条件以标签形式展示，单个标签可一键移除；「清空条件」「重置全部条件」两级重置 |

### 3. 建议备选股票

6 只备选股卡片，每只包含：备选原因、潜在上涨空间、建议止损点、信心等级与持有周期、风险提示，
并可直接加入自选或加入对比。

## 三、数据结构说明（`assets/data.js`）

全部数据挂载在 `window.DASHBOARD_DATA` 上，结构如下：

```js
window.DASHBOARD_DATA = {
  meta:        { tradeDate, updatedAt, status, totalAmount, northbound, limitUp, limitDown },
  indices:     [ { code, name, value, change, changePct, amount, series[60] } ],           // 5 个
  sectors:     [ { name, changePct, netInflow, amount, leader, upCount, downCount, series[20] } ], // 12 个
  stocks:      [ { id, code, name, industry, price, changePct, volume, turnover,
                   netInflow, pe, pb, pattern, instHolding, pools[], seq } ],              // 60 只
  breadth:     { total, up, down, flat, limitUp, limitDown,
                 distribution: [ { label, count, dir } ] },
  capitalFlow: { mainNet, detail[4], extra[3], trend[5], sectorTop[7] },
  intel:       [ { tag, impact, time, source, title, summary } ],                          // 8 条
  picks:       [ { code, name, industry, price, changePct, reason, upside,
                   stopLoss, risk, confidence, horizon } ],                                // 6 只
  pools:       [ { key, label, desc } ],   // limit / hot / money / inst
  patterns:    [ '多头排列', '均线粘合', ... ]
};
```

字段口径：

- `changePct` 涨跌幅（%），`volume` 成交量（万手），`turnover` 换手率（%），`netInflow` 主力净流入（亿元）
- `pe` / `pb` 为估值倍数，`instHolding` 机构持仓比例（%）
- `pattern` 为技术形态枚举，取值来自 `patterns`
- `pools` 为所属股票池键数组，可多选：`limit` 最近涨停、`hot` 近期热点、`money` 大资金流入、`inst` 大机构持有
- `series` 为走势序列（指数 60 点、板块 20 点），由 `data.js` 内的确定性伪随机函数生成，保证每次打开走势一致

## 四、图表能力（`assets/charts.js`）

| API | 用途 |
|---|---|
| `Charts.line(canvas, opts)` | 折线图（网格、Y 轴刻度、渐变面积、末点高亮、首末 X 轴标注） |
| `Charts.sparkline(canvas, data, color)` | 迷你走势线（指数卡片、板块趋势列） |
| `Charts.divergingRows(canvas, items, opts)` | 横向双向柱状图，零轴居中（板块涨跌幅、板块资金流） |
| `Charts.histogram(canvas, bins, opts)` | 直方图（涨跌分布，按涨跌方向着色） |
| `Charts.donut(canvas, items, opts)` | 环形图（行业净流入分布，含中心汇总值） |
| `Charts.hbar(canvas, items, opts)` | 横向进度条（资金结构占比） |

所有绘制函数通过 `devicePixelRatio` 缩放画布，保证高分屏清晰；窗口尺寸变化时首页自动重绘。

## 五、运行方式

1. 直接双击 `output/index.html`，或把它拖入 Chrome / Edge / Firefox 任意现代浏览器。
2. 无需安装依赖、无需启动服务器；`assets/` 与 `index.html` 保持同级相对路径即可。
3. 若希望以本地服务器方式访问（可选）：

```bash
cd output
# Python 3
python -m http.server 8080
# 然后浏览器访问 http://localhost:8080
```

## 六、交互要点提示

- 顶部「首页行情 / 动态自选股」切换视图；自选股数量显示在切换按钮上。
- 首页点击指数卡片可切换下方主要指数走势图；点击板块行跳到自选股并带入行业筛选。
- 自选股页面左侧条件面板改动立即生效，无需点击「查询」；生效条件会显示为可单独移除的标签。
- 表格表头带 `▲▼` 即为可排序列；分组方式在列表右上角下拉切换。
- 勾选行首复选框（最多 4 只）后，页面底部出现对比抽屉，可横向比较 8 项指标。
- 自选列表保存在浏览器 `localStorage`（键名 `stock_workbench_watchlist_v1`），刷新不丢失。