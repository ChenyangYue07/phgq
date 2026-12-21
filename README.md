# 桥见平湖 · 数字古桥志

> 一座桥，一页水域的地方志。  
> 以桥为经，以水为纬，从平湖出发，重访嘉兴七县市的古桥、河道与地方记忆。

**在线网站（GitHub Pages）**  
<https://chenyangyue07.github.io/phgq/>

**GitHub 仓库**  
<https://github.com/ChenyangYue07/phgq>

![桥见平湖首页](docs/preview-home.jpg)

![嘉兴七县市古桥地图](docs/preview-jiaxing-map.png)

这是一个纯静态、可提交 GitHub 的数字人文网站，收录 **39 座有文献线索的嘉兴古桥**（平湖 21 座，南湖、秀洲、嘉善、海盐、桐乡、海宁各 3 座）、**14 条水脉**、**4 副桥联**与 **61 则冷知识**。

网站不包含任何大模型 API、API Key、Node 后端函数或第三方部署依赖。地图、时间线、水脉谱、筛选、搜索、详情页和冷知识全部在浏览器中运行。

---

## 1. 网站功能

- **古桥地图**：全屏自绘 SVG 地图，初始显示嘉兴七县市；点击县市进入后展开该县市桥点。支持搜索、缩放、流线动画、文献题咏浮动效果、桥影卡片与桥谱抽屉，并可进入沉浸模式
- **县市入口小图标**：七个县市入口带小桥图标和落图桥数；点击县市后，桥点带类型小图标，点击桥点弹出带桥型动画的浮动缩略卡
- **密集点位聚合**：南河头桥群、新埭姐妹桥以聚合圆展开
- **古桥详情**：名称、别名、年代、位置、文保级别、建筑形制、尺寸、沿革、方志引文、桥联、诗文；位置图点击可放大
- **桥梁立面示意图**：依据孔数、桥型、尺寸数据实时生成
- **时间线**：元、明、清、民国、近现代五个年代段
- **水脉谱**：14 条水系与 39 座桥的桥—水关系图，悬停桥梁时所属水脉会出现流动提示
- **筛选与搜索**：按年代、桥型、保护级别筛选；搜索桥名、别名、村镇或河道
- **桥谱标记**：未落图 = 无可靠坐标；无实景 = 暂无照片、使用桥影示意
- **冷知识卡片**：可左右滑动、随机抽取
- **整屏分页浏览**：首页五个栏目按屏幕翻页，导航与右侧页码点精确对齐
- **完全响应式**：桌面、平板和手机均可浏览

目前已为 34 座桥补入可核对的实景照片；没有可靠公开照片的桥会自动生成 SVG 桥影，后续可替换为实际照片或 3D 模型。

---

## 2. 本地打开

### 方式一：本地静态服务器（推荐）

```bash
npm start
```

打开 **http://localhost:4173**。

项目没有 npm 依赖，不需要 `npm install`。

### 方式二：直接双击 `index.html`

不推荐。浏览器对 `file://` 下的 `fetch` 有限制，地图数据可能无法加载。

### 自检

```bash
npm run check
```

检查 JSON、来源引用、图片、坐标与前端是否仍含 API 引用。

---

## 3. 目录结构

```text
.
├─ index.html                    # 网站外壳
├─ assets/
│  ├─ css/styles.css             # 全部视觉样式
│  ├─ js/app.js                  # 路由、地图、时间线、水脉谱、冷知识
│  └─ images/                    # 本地实景图
├─ data/
│  ├─ bridges.json               # ★ 网站读取的最终源数据
│  ├─ bridges.csv                # ★ 课程提交用表（UTF-8 BOM）
│  ├─ sources.json               # 来源总表
│  ├─ extraction-report.json     # 提取统计与警告
│  ├─ curated/
│  │  ├─ bridges.seed.json       # ★ 平湖人工校注底稿
│  │  └─ jiaxing-extension.json  # ★ 嘉兴其他县市增补底稿
│  ├─ geo/
│  │  ├─ pinghu-boundary.json    # 平湖市域边界（旧版兼容）
│  │  └─ jiaxing-boundary.json   # 嘉兴七县市边界
│  └─ raw/                       # 政府网站原始 HTML / JSON 快照
├─ scripts/
│  ├─ extract_bridges.py         # 提取 → 合并 → 校验 → 输出
│  └─ check-site.js              # 项目自检
├─ server.js                     # 仅用于本地静态预览
├─ docs/                         # README 预览图
└─ README.md
```

---

## 4. 数据从哪里来

`scripts/extract_bridges.py` 默认访问：

1. **嘉兴市人民政府“省级文物保护单位”栏目**  
   <https://www.jiaxing.gov.cn/col/col1536217/index.html>  
   通过 CMS 接口抓取 63 条省级文保记录，再识别平湖古桥词条（马厩庙大桥、新埭姐妹桥）。

2. **平湖市人民政府“平湖市县（市）级文物保护单位名录”**  
   <https://www.pinghu.gov.cn/art/2021/1/7/art_1229596010_59793296.html>  
   解析出 8 座平湖市保古桥的名称、时代、地址和公布时间。

3. **人工校注底稿**  
   `data/curated/bridges.seed.json` 与 `data/curated/jiaxing-extension.json` 补足建筑尺寸、桥联、沿革与地方文献细节，并通过 `sources` 字段逐条关联来源。

4. **中国桥梁网 · 老百晓集桥**  
   各县市页面用于补充塔塘桥、三步两爿桥、长虹桥、鱼池汇桥、沈荡大桥、濮院大有桥等 18 座桥的形制、尺寸、照片与地方桥谱信息。

5. **嘉兴各县市官方资料与照片**  
   嘉兴市人民政府“省级文物保护单位”词条（塔塘桥、三步两爿桥、鱼池汇桥、濮院古桥群）与秀洲区人民政府长虹桥资料，用于核对文保级别与建筑信息。

### 数据流程

```text
官方网页 / CMS 接口 / 原始快照
              +
data/curated/bridges.seed.json
data/curated/jiaxing-extension.json
              ↓
scripts/extract_bridges.py
  校验重复 id、坐标越界、来源引用、落图坐标
              ↓
data/bridges.json + data/bridges.csv + data/extraction-report.json
              ↓
前端 fetch('data/bridges.json')
              ↓
地图 / 时间线 / 水脉谱 / 冷知识 / 详情页
```

默认优先读取 `data/raw/` 中的缓存快照，断网也能重建；需要重新抓取时：

```bash
python scripts/extract_bridges.py --refresh
```

脚本只使用 Python 标准库，无需安装第三方包。

---

## 5. 源数据在哪里、格式是什么

### 网站读取的文件

```text
data/bridges.json
```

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

单座桥的主要字段：

| 字段 | 说明 |
|---|---|
| `id` | 唯一英文 id，用于 URL，如 `majiumiao-daqiao` |
| `name` / `aliases` | 桥名与别名 |
| `group` | 桥群，如 `南河头古桥群` |
| `status` / `statusLabel` | `extant` 现存、`rebuilt` 改建/重建、`lost` 已消失、`uncertain` 待考 |
| `protection` | 保护级别、公布年份、批次、说明 |
| `era` | 年代文字、朝代、精确年、排序年、说明 |
| `location` | 镇街、村社区、地址、河道、水系、经纬度、精度 |
| `county` | 所属县市，如 `平湖市`、`南湖区`；用于地图县市下钻 |
| `architecture` | 桥型、孔数、长宽高、跨径、石阶、材料、特征 |
| `summary` | 一段简介 |
| `history` | 沿革段落数组 |
| `quotes` | 方志/官方原文摘录 |
| `couplets` | 桥联，含联位与释读 |
| `poems` | 诗文 |
| `trivia` | 冷知识数组 |
| `image` | 本地图片路径、替代文本、版权说明 |
| `sources` | 来源 id 数组 |
| `verification` | 官方名录/词条核验状态 |

### 课程提交用文件

```text
data/bridges.csv
```

UTF-8 BOM 编码，Excel 可直接打开。每次运行脚本自动生成，不建议手工编辑。

### 原始快照

```text
data/raw/
```

包含嘉兴栏目 HTML、CMS 列表 JSON、古桥词条 HTML、平湖市保名录 HTML，是“提取”阶段的证据。

---

## 6. 如何手动增删一座桥

**只改人工校注底稿：平湖桥改 `bridges.seed.json`，其他县市桥改 `jiaxing-extension.json`。**

```text
data/curated/bridges.seed.json
data/curated/jiaxing-extension.json
```

然后重新运行：

```bash
python scripts/extract_bridges.py
```

不要长期直接改 `data/bridges.json`，因为下次运行脚本会覆盖它。

### 新增一座桥

在 `"bridges"` 数组中复制一条记录，至少填写：

```json
{
  "id": "my-new-bridge",
  "name": "某某桥",
  "county": "平湖市",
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
    "lat": 30.7,
    "lng": 121.01,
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
  "history": ["第一段沿革。"],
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

- `id` 必须唯一；
- `waterSystem` 必须是 `meta.waterSystems` 中已有的 id（`danghu`、`donghu`、`caoqiao`、`xindai`、`shantang`、`dushan`、`fuzhen`、`shanqing`）；
- 坐标不确定时把 `mapVisible` 设为 `false`，桥仍会出现在列表、时间线和详情页；
- `sources` 中每个 id 必须存在于 `data/sources.json`；
- 图片放到 `assets/images/`，在 `image.src` 填写相对路径；
- 新增来源时编辑 `data/sources.json`。

### 删除一座桥

删除 `bridges.seed.json` 中整个桥对象，重新运行脚本。地图、列表、时间线、水脉图会自动更新。

---

## 7. 更新 GitHub Pages

GitHub Pages 当前从 `main` 分支根目录发布。

修改文件后：

```bash
git add .
git commit -m "更新古桥数据"
git push
```

或者在 GitHub 网页上直接上传修改后的文件。Pages 会自动重新构建。

> `.env`、API 密钥和生产部署配置均已从项目中移除。
> 网站不需要任何服务器环境变量。

---

## 8. 数据口径与局限

1. **坐标不是测绘数据**  
   只有个别桥有公开坐标（`precision: "exact"`），其余为村域/镇域/方位推算。地图用于理解分布关系，不可用于导航或文物保护范围判断。

2. **“年代”不等于“现存桥体”**  
   方志记载、始建、重建和现存构件可能相隔数百年。时间线优先使用现存桥体的始建/重建年，桥志中说明原始记载。

3. **保留了一处明显矛盾**  
   地方报道称沈庄桥为“平湖最早石拱桥”，但秀源桥始建于明嘉靖。本站没有删除矛盾，而是在沈庄桥桥志中保留原说并标注存疑。

4. **保护级别以官方名录为准**  
   南河头五桥按保护规划列为“文物保护点”；新埭姐妹桥两座桥合并为省级文保；马厩庙大桥为第六批省保。

5. **部分来源链接可能失效**  
   地方报刊、微信公众号文章可能迁移或限制访问。关键引文已保存在桥志中。

6. **图片版权**  
   实景图来自嘉兴市人民政府网站、Wikimedia Commons（CC BY-SA 4.0）、搜狐“虎斋”古桥系列、携程社区及公开图片检索。图片仅用于课程学习与说明，版权归原作者及原网站；部分检索图片的原始作者待考。

---

## 9. 课堂 Presentation 建议（5 分钟）

1. **先讲数据来源**  
   打开仓库，指出 `extract_bridges.py`、`bridges.json`、`bridges.csv` 和 `data/raw/`。

2. **演示数据如何进入网站**  
   修改 `bridges.seed.json` 的一条简介，运行提取脚本，刷新页面，展示地图/时间线/详情页同步变化。

3. **讲地图**  
   筛选“省级 + 石拱”，解释南河头桥群为何聚合，以及为什么坐标只标注“示意”。

4. **讲一座桥**  
   打开马厩庙大桥：39 米、3 孔、中孔矢高 5.2 米、四副桥联、铁构件 + 糯米汁。

5. **讲一处矛盾**  
   打开沈庄桥，说明“最早石拱桥”与秀源桥的冲突，展示如何处理不确定性。

6. **抽一张冷知识，再核对来源**  
   从卡片进入对应桥梁，打开方志/地方文史来源，说明“叙事”与“史料”的边界。

---

## 10. 原创性与设计

- 页面结构、色板、SVG 市域地图、桥梁立面图、桥影生成、时间线、水脉谱、冷知识卡片均为本项目手写，没有套用现成数字人文模板。
- 视觉取自江南水乡的“纸、墨、青灰、朱印”。
- 标题“桥见平湖”取“瞧见”的谐音。
- 每座桥的桥影根据孔数、桥型、状态实时生成，不依赖外部图片。
- 数据不确定性没有被藏起来：坐标精度、官方核验、存疑说法、来源质量都在界面上可见。

| 评分维度 | 设计 |
|---|---|
| 原创性 | 自绘地图、自绘桥影、手写版式与交互，无模板 |
| 有趣 | 冷知识抽卡、桥群聚合、水脉谱、桥联释读 |
| 深度 | 方志引文、桥联原文、文保级别核对、年代口径与“最早”矛盾讨论、可复核数据管线 |

---

## 11. 常见问题

**Q：为什么双击 `index.html` 地图不显示？**  
浏览器对 `file://` 的 `fetch` 有限制。运行 `npm start`，访问 `http://localhost:4173`。

**Q：为什么地图上不是 39 个点？**  
39 座桥中 3 座平湖古桥没有可靠坐标（万安桥、糖饼桥、汉水桥），因此不落图，但仍出现在桥谱列表和时间线中；其余 36 座桥先按县市分组，点击县市后展开。

**Q：需要 API Key 吗？**  
不需要。本项目已移除全部大模型 API 与后端代码，是纯静态网站。

**Q：可以直接改 `data/bridges.json` 吗？**  
可以临时测试，但下次运行提取脚本会覆盖。长期维护请改 `data/curated/bridges.seed.json`（平湖）或 `data/curated/jiaxing-extension.json`（其他县市）。

---

## 12. 来源与版权

主要来源见 `data/sources.json`，包括：

- 嘉兴市人民政府“省级文物保护单位”栏目及马厩庙大桥、新埭姐妹桥词条
- 嘉兴市人民政府塔塘桥、三步两爿桥、鱼池汇桥、濮院古桥群词条
- 秀洲区人民政府“历史文化 · 长虹桥”资料
- 平湖市人民政府“平湖市县（市）级文物保护单位名录”
- 中国桥梁网“老百晓集桥”嘉兴各县市桥谱
- 《平湖市南河头历史文化街区保护规划（2021—2035）》
- 浙江社科在线（平湖市档案馆供稿）
- 嘉兴日报·平湖版、平湖发布等地方文史文章
- 明清《平湖县志》《嘉兴府志》《敕修浙江通志》相关记载
- 阿里云 DataV.GeoAtlas 嘉兴市各县市区行政区划边界

代码以 MIT License 使用；桥志文字与图片的权利归各原作者及原网站，仅用于课程学习与研究展示。

---

**课程作业**：数字人文导论 · 2026
