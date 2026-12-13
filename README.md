# 桥见平湖 · 数字古桥志

> 一座桥，一页水域的地方志。  
> 以桥为经，以水为纬，重访嘉兴平湖的古桥、河道与地方记忆。

![桥见平湖首页](docs/preview-home.jpg)

![古桥图谱与示意地图](docs/preview-atlas.jpg)

这是一个可部署的数字人文网站，收录 **21 座有文献线索的平湖古桥**、**8 条水脉**、**4 副桥联**与 **44 则冷知识**。网站不是把桥梁数据写死在 HTML 里，而是由数据采集脚本从政府网站抓取、整理、校验成本地 JSON/CSV，再由前端读取渲染。

技术栈刻意保持简单：

- 前端：原生 HTML / CSS / JavaScript，无框架、无构建步骤
- 数据：Python 标准库采集脚本 + 本地 JSON / CSV
- 服务端：Node.js 原生 `http`，本地开发与 Vercel Function 共用一套 AI 逻辑
- 地图：自绘 SVG 市域图（DataV 行政区划边界 + 桥梁示意坐标）
- AI：服务端代理，支持 DeepSeek / 通义千问等 OpenAI 兼容接口

---

## 1. 快速开始

### 环境

- Node.js 18+
- Python 3.10+（只有采集脚本需要，使用标准库，无需 `pip install`）

### 启动

```bash
# 1. 生成 / 更新源数据（首次运行会读取 data/raw 缓存）
python scripts/extract_bridges.py

# 2. 启动本地服务器
npm start
```

打开 **http://localhost:4173**。

没有运行 `npm install` 也可以，因为项目没有前端依赖。

### 自检

```bash
npm run check
```

会检查数据完整性、来源引用、图片、密钥硬编码与本地服务状态。

---

## 2. 目录结构

```text
.
├─ index.html                    # 单页应用外壳
├─ assets/
│  ├─ css/styles.css             # 全部视觉样式
│  ├─ js/app.js                  # 路由、地图、时间线、水脉图、AI 前端
│  └─ images/                    # 本地实景图（含来源说明）
├─ data/
│  ├─ bridges.json               # ★ 网站读取的最终源数据
│  ├─ bridges.csv                # ★ 课程提交用表（UTF-8 BOM，Excel 可开）
│  ├─ sources.json               # 来源总表
│  ├─ extraction-report.json     # 每次提取的统计、警告、抓取记录
│  ├─ curated/
│  │  └─ bridges.seed.json       # ★ 人工校注底稿：增删桥改这里
│  ├─ geo/
│  │  └─ pinghu-boundary.json    # 平湖市域边界（DataV.GeoAtlas）
│  └─ raw/                       # 政府网站原始 HTML / JSON 快照
├─ scripts/
│  ├─ extract_bridges.py         # 提取 → 合并 → 校验 → 输出
│  └─ check-site.js              # 项目自检
├─ server.js                     # 本地服务器 + /api/ai
├─ api/ai.js                     # Vercel Serverless Function
├─ lib/ai-core.js                # 提示词、上下文、模型调用、降级
├─ .env.example                  # API 配置模板（复制为 .env）
├─ vercel.json                   # Vercel 配置
└─ README.md
```

---

## 3. 数据从哪里来

### 3.1 自动抓取

`scripts/extract_bridges.py` 默认访问两类官方来源：

1. **嘉兴市人民政府**“省级文物保护单位”栏目  
   <https://www.jiaxing.gov.cn/col/col1536217/index.html>  
   该栏目列表由 CMS 接口动态生成，脚本直接请求接口，解析 63 条记录，并识别其中属于平湖的古桥词条（马厩庙大桥、新埭姐妹桥）。

2. **平湖市人民政府**“平湖市县（市）级文物保护单位名录”  
   <https://www.pinghu.gov.cn/art/2021/1/7/art_1229596010_59793296.html>  
   脚本解析表格，得到丁店桥、沈庄桥、成美桥、仁寿桥、利生桥、当湖第一桥、清溪桥、钟南仁寿桥的名称、时代、地址、公布时间。

### 3.2 人工校注

官方页面通常只提供名称、时代、地址与保护级别。建筑尺寸、桥联、历史细节，需要从方志、地方文史、公开报道中补录。这部分放在：

```text
data/curated/bridges.seed.json
```

每条记录都通过 `sources` 字段关联到 `data/sources.json` 中的来源。来源分为“官方名录 / 官方词条 / 保护规划 / 地方档案 / 地方文史 / 民间整理 / 民间桥考”等等级，不把民间整理伪装成官方定论。

### 3.3 合并与校验

运行脚本后：

```text
官方页面 + 原始快照
        +
人工校注 seed
        ↓
字段校验（重复 id、坐标越界、来源不存在、落图必须有坐标……）
        ↓
data/bridges.json + data/bridges.csv + data/extraction-report.json
```

脚本会计算：

- 数据集指纹（`datasetHash`）
- 桥、水脉、文保级别统计
- 官方市保匹配数 / 官方词条匹配数
- 每条桥的 `verification` 字段
- 警告（如某桥未直接匹配官方名录，仅依赖人工校注来源）

默认**优先读取 `data/raw/` 缓存**，所以即使政府网站暂时不可访问，也能重建数据。需要重新抓取时：

```bash
python scripts/extract_bridges.py --refresh
```

---

## 4. 源数据放在哪里，格式是什么

### 4.1 网站真正读取的文件

```text
data/bridges.json
```

前端启动时：

```js
fetch('data/bridges.json')
```

地图、时间线、水脉谱、冷知识卡片、详情页与 AI 上下文，全部由这一份数据生成。

顶层结构：

```json
{
  "meta": {
    "siteTitle": "桥见平湖",
    "stats": {},
    "waterSystems": [],
    "datasetHash": "...",
    "dataStatement": "..."
  },
  "sources": [],
  "bridges": []
}
```

单座桥的字段：

| 字段 | 说明 |
|---|---|
| `id` | 唯一英文 id，用于 URL 与引用，如 `majiumiao-daqiao` |
| `name` / `aliases` | 桥名与别名 |
| `group` | 桥群，如 `南河头古桥群`、`新埭姐妹桥` |
| `status` / `statusLabel` | `extant` 现存、`rebuilt` 改建/重建、`lost` 已消失、`uncertain` 待考 |
| `protection` | 保护级别、rank、公布年份、批次、说明 |
| `era` | 年代文字、朝代、精确年、排序年、说明 |
| `location` | 镇街、村社区、地址、河道、水系、经纬度、精度、备注 |
| `architecture` | 桥型、孔数、长宽高、跨径、石阶、材料、特征 |
| `summary` | 一段简介 |
| `history` | 沿革段落数组 |
| `quotes` | 方志/官方原文摘录 |
| `couplets` | 桥联，含联位与释读 |
| `poems` | 诗文 |
| `trivia` | 冷知识数组 |
| `image` | 本地图片路径、替代文本、版权说明 |
| `sources` | 来源 id 数组 |
| `verification` | 脚本写入的官方核验状态 |

### 4.2 课程提交用文件

```text
data/bridges.csv
```

字段与 JSON 基本对应，UTF-8 BOM 编码，Excel 可直接打开。每次运行脚本自动生成，不建议手工编辑。

### 4.3 原始快照

```text
data/raw/
```

包括嘉兴栏目 HTML、CMS 列表 JSON、古桥词条 HTML、平湖市保名录 HTML。这是“提取”阶段的证据，建议一并提交。

---

## 5. 如何手动增删一座桥

### 推荐流程

**只改人工校注底稿：**

```text
data/curated/bridges.seed.json
```

然后重新运行：

```bash
python scripts/extract_bridges.py
```

不要直接长期维护 `data/bridges.json`，因为下次运行脚本会覆盖它。

### 新增一座桥

在 `bridges.seed.json` 的 `"bridges"` 数组中复制一条记录，至少填写：

```json
{
  "id": "my-new-bridge",
  "name": "某某桥",
  "aliases": [],
  "group": null,
  "status": "extant",
  "statusLabel": "现存",
  "featured": false,
  "mapVisible": true,
  "protection": {
    "level": "市级文物保护单位",
    "rank": 2,
    "year": 2015,
    "batch": "第八批",
    "note": "说明文字"
  },
  "era": {
    "label": "清乾隆年间",
    "dynasty": "清",
    "year": null,
    "sortYear": 1750,
    "note": "具体年份待考"
  },
  "location": {
    "town": "当湖街道",
    "village": "某某社区",
    "address": "详细位置",
    "waterway": "市河",
    "waterSystem": "danghu",
    "lat": 30.7000,
    "lng": 121.0100,
    "precision": "approximate",
    "note": "按村镇位置推算，非实测"
  },
  "architecture": {
    "type": "石拱桥",
    "arches": 1,
    "lengthM": null,
    "widthM": null,
    "features": [],
    "note": ""
  },
  "summary": "一句话简介。",
  "history": ["第一段沿革。", "第二段沿革。"],
  "quotes": [],
  "couplets": [],
  "poems": [],
  "trivia": ["一条冷知识。"],
  "tags": ["市级文保", "单孔", "石拱桥"],
  "image": null,
  "sources": ["ph-city-list"]
}
```

要点：

- `id` 必须唯一，建议用拼音 + 桥名；
- `waterSystem` 必须是 `meta.waterSystems` 中已有的 id（`danghu`、`donghu`、`caoqiao`、`xindai`、`shantang`、`dushan`、`fuzhen`、`shanqing`）；
- 坐标不确定时，把 `mapVisible` 设为 `false`，桥仍会出现在列表、时间线与详情页，但不会在地图上落点；
- `sources` 中每个 id 必须存在于 `data/sources.json`；
- `image` 可为 `null`，前端会依据桥型生成 SVG 桥影占位；有实景图时填：

```json
"image": {
  "src": "assets/images/my-bridge.jpg",
  "alt": "某某桥的说明",
  "credit": "图片来源与作者",
  "sourceId": "my-source",
  "note": "仅用于课程学习"
}
```

### 删除一座桥

在 `bridges.seed.json` 中删掉整个对象，重新运行脚本。地图、列表、时间线、水脉图会自动少一条，无需改前端。

### 新增一条水脉

在 `bridges.seed.json` 的 `meta.waterSystems` 中加一个对象：

```json
{
  "id": "new-system",
  "name": "某某水系",
  "subtitle": "一句副标题",
  "description": "说明文字",
  "color": "#6d8d9a"
}
```

再把相关桥的 `location.waterSystem` 改为该 id，重新运行脚本。

### 新增来源

编辑 `data/sources.json`，新增：

```json
{
  "id": "my-source",
  "title": "来源标题",
  "publisher": "发布者",
  "url": "https://...",
  "published": "2024-01-01",
  "type": "local-media",
  "quality": "地方文史",
  "note": "这个来源提供了什么"
}
```

---

## 6. 大模型 API 配置（Key 不会进前端）

### 本地开发

1. 复制模板：

```bash
copy .env.example .env        # Windows
# cp .env.example .env        # macOS / Linux
```

2. 编辑 `.env`，填入自己的 Key：

```dotenv
AI_API_KEY=sk-your-key-here
AI_BASE_URL=https://api.deepseek.com
AI_MODEL=deepseek-chat
```

3. 重新启动：

```bash
npm start
```

如果使用阿里云百炼 / 通义千问：

```dotenv
AI_API_KEY=sk-your-dashscope-key
AI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
AI_MODEL=qwen-plus
```

### 部署到 Vercel

在 Vercel 项目的 **Settings → Environment Variables** 中添加：

| 变量 | 必填 | 示例 |
|---|---|---|
| `AI_API_KEY` | 是 | `sk-...` |
| `AI_BASE_URL` | 否 | `https://api.deepseek.com` |
| `AI_MODEL` | 否 | `deepseek-chat` |

保存后重新部署。

### 安全设计

- 浏览器只请求本站 `/api/ai`；
- API Key 只在 `lib/ai-core.js` 中通过 `process.env` 读取，永远不会返回给浏览器；
- `.env` 已加入 `.gitignore`；
- 服务端有请求体大小限制、每分钟请求数限制、60 秒超时；
- 未配置 Key 时自动进入“本地演示模式”，仍然可以展示讲解与问答，但会明确标注“未配置大模型 API”。

> 不要把 Key 写进 `assets/js/app.js`、HTML 或任何会被浏览器下载的文件。

---

## 7. 部署到 Vercel

### 方式 A：网页导入（推荐）

1. 把项目 push 到 GitHub；
2. 在 Vercel 新建项目，导入该仓库；
3. Framework Preset 选 **Other**；
4. Build Command 留空，Output Directory 留空；
5. 在 Environment Variables 填入 `AI_API_KEY`（可选 `AI_BASE_URL` / `AI_MODEL`）；
6. Deploy。

`vercel.json` 已配置：

- `api/ai.js` 作为 Serverless Function；
- 函数包含 `data/bridges.json`；
- 数据文件禁用强缓存，方便更新。

### 方式 B：命令行

```bash
npm i -g vercel
vercel
vercel --prod
```

按提示设置环境变量，或部署后在 Vercel 面板补充，再重新部署。

### 可以部署到 GitHub Pages 吗？

可以托管静态页面，但 **`/api/ai` 不会工作**，AI 会退化为前端本地演示。若课程要求演示真实大模型调用，请使用 Vercel（或任何支持 Node Serverless 的平台）。

---

## 8. 网站功能

### 8.1 古桥地图

- 平湖市域 SVG 示意地图，含镇街标签、主要河道、市保/省保图例；
- 21 座桥中 18 座落图；
- 密集点位自动聚合：南河头桥群、新埭姐妹桥；
- 单击单桥进入详情；单击聚合圆展开桥群列表；
- 列表与地图联动：悬浮/聚焦列表项会高亮地图节点；
- 支持按年代、桥型、保护级别筛选，支持桥名/别名/村镇/河道搜索。

> 地图坐标除 `precision: "exact"` 外，均为村镇位置推算，不是测绘成果。

### 8.2 古桥详情

每座桥包含：

- 名称、别名、桥群、年代、位置、文保级别；
- 建筑形制：孔数、类型、尺寸、石阶、材料、特征；
- 依据数据生成的桥梁立面示意图；
- 历史沿革；
- 方志/官方原文摘录；
- 桥联（含释读）、诗文；
- 冷知识；
- 位置小图、坐标精度说明；
- 逐条来源；
- 相邻古桥翻页；
- “让 AI 细读此桥”入口。

没有实景图的桥会自动生成 SVG 桥影，留出未来替换为真实图片或 2D/3D 模型的位置。

### 8.3 时间线

“桥的年轮”按元、明、清、民国、近现代分栏，按现存桥体的始建或重建年代排序。年代不详者只标朝代，不硬凑年份。

### 8.4 水脉谱

“桥—水关系图”把 8 条水系作为横向水脉，桥作为节点。点击桥名进入桥志。归属依据方志所载河道、村镇位置与相邻水系整理，界面明确说明“横向为阅读顺序，非实际地理流向”。

### 8.5 冷知识卡片

从桥志的 `trivia` 字段生成 14 张可滑动卡片，支持前后翻、随机“抽一张”。内容来自桥联、形制、迁建史、姓名与数字等细节。

### 8.6 AI 讲解员 / 知识问答

- **AI 讲解**：选定一座桥，生成 280—420 字的讲解；
- **知识问答**：基于本站全部桥志回答“哪年建、几孔、桥联写了什么”等问题；
- 服务端将桥志 JSON 作为上下文，提示词明确要求“资料不足就说未载”；
- 回答下方附参考来源；
- 未配置 Key 或服务异常时，前端/服务端都会回退到基于桥志的本地演示，并明确标注；
- 支持 DeepSeek、通义千问及其他 OpenAI 兼容接口。

---

## 9. 数据口径与已知局限

1. **坐标不是测绘数据**  
   只有个别桥有公开坐标（`precision: "exact"`），其余为村域/镇域/方位推算。地图用于理解分布关系，不可用于导航或文物保护范围判断。

2. **“年代”不等于“现存桥体”**  
   方志记载、始建、重建、现存构件可能相隔数百年。时间线优先使用现存桥体的始建/重建年，桥志中说明原始记载。

3. **保留了一处明显矛盾**  
   地方报道称沈庄桥为“平湖最早石拱桥”，但秀源桥始建于明嘉靖。两者统计口径可能不同。本站没有删除矛盾，而是在沈庄桥桥志中保留原说并标注存疑。

4. **保护级别以官方名录为准**  
   南河头五桥按保护规划列为“文物保护点”，不是省级文保；新埭姐妹桥两座桥合并为省级文保；马厩庙大桥为第六批省保。

5. **部分来源链接可能失效**  
   地方报刊、微信公众号文章可能迁移或限制访问。`data/sources.json` 保留标题、发布者与 URL，正文关键引文已保存在桥志中。

6. **AI 可能出错**  
   AI 是讲解员，不是史料。模型回答下方附来源；涉及年代、尺寸、桥联时请回到桥志原文。

7. **图片版权**  
   两张实景图来自嘉兴市人民政府网站（马厩庙大桥、新埭姐妹桥词条），仅用于课程学习与说明，版权归原作者及原网站。替换图片时请同步更新 `image.credit`。

---

## 10. 课堂 Presentation 建议（5 分钟）

1. **先讲方法，不先讲页面**  
   打开“数据方法”，指出 `scripts/extract_bridges.py`、`data/bridges.json`、`data/bridges.csv`、`data/raw/` 原始快照，说明“提取 → 储存 → 读取”不是前端硬编码。

2. **展示一条数据如何进入网站**  
   在 `bridges.seed.json` 中改一个 `summary`，运行 `python scripts/extract_bridges.py`，刷新页面，显示地图/详情/时间线同时变化。

3. **讲一张地图**  
   筛选“省级 + 石拱”，说明为什么南河头桥群要聚合，为什么桥点坐标只敢标“示意”。

4. **讲一座桥**  
   打开马厩庙大桥：39 米、3 孔、中孔矢高 5.2 米、四副桥联、铁构件 + 糯米汁。再点开来源。

5. **讲一个矛盾**  
   打开沈庄桥，说明“最早石拱桥”的说法与秀源桥的冲突，展示你如何处理不确定性。

6. **问 AI 一个问题，再核对引文**  
   例如“青云桥的题记写了什么？”让 AI 回答，再点来源。最后说明：AI 负责组织语言，史料负责判断。

---

## 11. 原创性与设计说明

- 页面结构、色板、版式、SVG 市域地图、桥梁立面图、桥影生成、时间线、水脉谱、冷知识卡片均为本项目手写，没有套用现成数字人文网站模板。
- 视觉取自江南水乡的“纸、墨、青灰、朱印”：米纸底色、墨绿正文、青灰水线、朱砂印章。
- 标题“桥见平湖”取“瞧见”的谐音，中文标题、英文小字与数据编号共同构成版式节奏。
- 每座桥的桥影根据孔数、桥型、状态实时生成，不依赖外部图片；后续可替换为实景照片或 3D 模型。
- 数据不确定性没有被藏起来：坐标精度、官方核验、存疑说法、来源质量都在界面上可见。

对应评分维度：

| 维度 | 设计 |
|---|---|
| 原创性 | 自绘地图、自绘桥影、手写版式与交互，无模板 |
| 有趣 | 冷知识抽卡、桥群聚合、水脉谱、AI 讲解、桥联释读 |
| 深度 | 方志引文、桥联原文、文保级别核对、年代口径与“最早”矛盾讨论、可复核数据管线 |

---

## 12. 常见问题

**Q：为什么打开 `index.html` 是空白 / 数据报错？**  
不要双击文件。浏览器对 `file://` 的 `fetch` 有限制。运行 `npm start`，访问 `http://localhost:4173`。

**Q：为什么地图上只有 18 个点？**  
21 座桥中有 3 座没有可靠坐标（万安桥、糖饼桥、汉水桥），因此不落图。它们仍出现在列表、时间线和详情页的“纸上桥影”部分。

**Q：为什么 AI 说“本地演示”？**  
没有配置 `AI_API_KEY`，或服务端调用失败。按第 6 节配置后重启 / 重新部署。

**Q：为什么 Vercel 上 AI 不工作？**  
检查环境变量是否在部署环境中设置，检查 `AI_BASE_URL` 是否应包含 `/v1`，以及 Vercel Function 日志。

**Q：如何替换实景图？**  
把图片放进 `assets/images/`，在对应桥的 `image.src` 中填写相对路径，并更新 `alt`、`credit`。建议宽度 1200px、体积 300KB 以内。

**Q：可以直接改 `data/bridges.json` 吗？**  
可以临时测试，但下次运行提取脚本会覆盖。长期维护请改 `data/curated/bridges.seed.json`。

---

## 13. 课程提交清单

- [x] 可运行网站（`npm start`）
- [x] 源数据：`data/bridges.json`
- [x] 课程提交表：`data/bridges.csv`
- [x] 数据采集脚本：`scripts/extract_bridges.py`
- [x] 原始网页快照：`data/raw/`
- [x] 来源清单：`data/sources.json`
- [x] 提取报告：`data/extraction-report.json`
- [x] AI 服务端代码与 Key 配置模板
- [x] 部署说明（Vercel）
- [x] 数据局限与版权说明

---

## 14. 来源与版权

主要来源见 `data/sources.json`，包括：

- 嘉兴市人民政府“省级文物保护单位”栏目及马厩庙大桥、新埭姐妹桥词条
- 平湖市人民政府“平湖市县（市）级文物保护单位名录”
- 《平湖市南河头历史文化街区保护规划（2021—2035）》
- 浙江社科在线（平湖市档案馆供稿）
- 嘉兴日报·平湖版、平湖发布等地方文史文章
- 明清《平湖县志》《嘉兴府志》《敕修浙江通志》相关记载
- 阿里云 DataV.GeoAtlas 平湖市行政区划边界

代码以 MIT License 使用；桥志文字与图片的权利归各原作者及原网站，仅用于课程学习与研究展示。若公开部署，请根据实际使用范围补充授权或替换图片。

---

**数据集指纹**：每次运行脚本会变化，见 `data/bridges.json` 的 `meta.datasetHash` 与页脚。  
**生成时间**：见 `meta.generatedAt`。  
**课程作业**：数字人文导论 · 2026。
