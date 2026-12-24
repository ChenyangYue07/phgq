# 桥见嘉兴 · 数字古桥志

> 一座桥，一页水域的地方志。  
> 以桥为经，以水为纬，重访嘉兴七县市的古桥、河道与地方记忆。

**在线网站（GitHub Pages）**  
<https://chenyangyue07.github.io/phgq/>

**GitHub 仓库**  
<https://github.com/ChenyangYue07/phgq>

![桥见嘉兴首页](docs/preview-home.jpg)

![嘉兴七县市古桥地图](docs/preview-jiaxing-map.png)

![桥谱：桥点按县市排成桥名谱](docs/preview-index.png)

![桥梁详情：深色全幅实景、竖排章节与概览实景图](docs/preview-detail.png)

![控制台进入桥志前的桥体模型](docs/preview-model.png)

![古桥变成年轮](docs/preview-atlas.png)

![古桥沿着水脉排开](docs/preview-water.png)

![古桥变成冷知识星图](docs/preview-trivia.png)

这是一个纯静态、可提交 GitHub 的数字人文网站，收录 **152 座有文献线索的嘉兴古桥**（平湖 57 座、桐乡 45 座、南湖 15 座、秀洲 12 座、嘉善 10 座、海宁 8 座、海盐 5 座）、**37 条水脉**、**4 副桥联**与 **55 则冷知识**。其中平湖 39 座为逐条校注的底稿，其余 113 座来自中国桥梁网“老百晓集桥”嘉兴篇桥谱的批量整理。

网站不包含任何大模型 API、API Key、Node 后端函数或第三方部署依赖。地图、年轮、水脉、筛选、搜索、详情页和冷知识全部在浏览器中运行。

---

## 1. 网站功能

- **古桥地图**：全屏自绘 SVG 地图，初始显示嘉兴七县市；点击县市进入后展开该县市桥点。支持搜索、缩放、流线动画、文献题咏浮动效果、桥影卡片、河流与图谱变形，并可进入沉浸模式
- **县市入口小图标**：七个县市入口带小桥图标和落图桥数；点击县市后，桥点带类型小图标，点击桥点弹出带桥型动画的浮动缩略卡
- **密集点位聚合**：相近桥点聚合成桥群，南河头桥群、新埭姐妹桥恢复成组；地图点使用单个按保护级别着色的实心点，悬停时才出现光环，水脉名称使用无圆点引线标签
- **古桥详情**：深色全幅实景作底，左侧竖排章节导航，右侧按“概览 / 桥的尺度 / 沿革 / 文献与题咏 / 冷知识 / 位置与来源”切换；概览栏并列清晰实景图与基本数据，返回古桥图谱时使用轻微的缩放淡入淡出过渡；默认显示沿革，页面保持一屏，支持点击与 ← → 键切换，保留放大的位置图
- **桥体模型**：从控制台查看桥志时，先显示按实际桥型与孔数生成的桥体模型（单孔拱桥、三孔拱桥、石梁桥等各有对应模型），再进入桥志；不再播放地图连续放大和全屏过场
- **桥梁立面示意图**：依据孔数、桥型、尺寸数据实时生成
- **地图内变形**：地图右上角有桥谱、年轮、水脉、冷知识四个小图标；也可以直接点地图上的河名进入水脉。地图先淡下去，桥点再按县市、年代和河道重排，没有独立白色卡片，也不再切页
- **桥谱**：148 个落图点分成七列县市桥名谱，桥名直接贴在小圆点旁；四座暂无坐标的桥另列在底部，搜索、筛选和点桥都照旧
- **年轮**：元、明、清、民国/近现代、待考由内到外排成五圈，每个桥点旁边标出桥名；点一圈即可筛选这一朝的桥
- **水脉**：河道线按七县市拆成 37 条，平湖仍保留八条细水脉，其他县市各有四条以上；水脉目录在左、地图在右，目录使用水脉全称，“全部”左对齐；河道线整体延长，点击宽度收窄并辅以县市视图的短签，选中水脉后的桥梁列表固定在下方中间偏右；水面上不弹说明框，地图与河道线严格对齐
- **筛选与搜索**：按年代、桥型、保护级别筛选；搜索桥名、别名、村镇或河道
- **桥谱标记**：未落图 = 无可靠坐标；无实景 = 暂无照片、使用桥影示意
- **冷知识**：55 则冷知识变成地图上的星点，点星点或“抽一条”切换，点卡片会回到地图定位该桥
- **开始页与地图用按钮切换**：取消向下滚动翻页和整屏分页；首页淡出后，地图边缘以金色流线依次描出，再平滑过渡回原地图边界并显现县市与桥点；“翻一张冷知识”和地图上的“开始页”按钮负责切换，取消顶部切页栏与右侧页码点；地图以县域轮廓留在首页后面，“一日一桥”卡移到首页右侧栏
- **完全响应式**：桌面、平板和手机均可浏览

目前已为 144 座桥补入可核对的实景照片；152 座桥中有 148 座有落图坐标，4 座暂无可靠坐标，没有照片的桥会自动生成 SVG 桥影。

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
│  ├─ js/app.js                  # 首页/地图切换、地图变形、水脉路由与联动
│  └─ images/                    # 本地实景图
├─ data/
│  ├─ bridges.json               # ★ 网站读取的最终源数据
│  ├─ bridges.csv                # ★ 课程提交用表（UTF-8 BOM）
│  ├─ sources.json               # 来源总表
│  ├─ extraction-report.json     # 提取统计与警告
│  ├─ curated/
│  │  ├─ bridges.seed.json       # ★ 平湖人工校注底稿
│  │  ├─ jiaxing-extension.json  # ★ 嘉兴其他县市人工增补底稿
│  │  └─ jiaxing-bulk-extension.json  # ★ 中国桥梁网 113 座批量整理
│  ├─ geo/
│  │  ├─ pinghu-boundary.json    # 平湖市域边界（旧版兼容）
│  │  └─ jiaxing-boundary.json   # 嘉兴七县市边界
│  └─ raw/                       # 政府网站与中国桥梁网原始快照
├─ scripts/
│  ├─ extract_bridges.py         # 提取 → 合并 → 校验 → 输出
│  ├─ scrape_china_qiao_pages.py # 抓取中国桥梁网嘉兴篇 431 个桥页面
│  ├─ build_jiaxing_bulk.py      # 筛选、去重、地理编码与批量桥数据生成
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
   抓取“浙江桥梁·嘉兴篇”431 个桥页面，筛出 113 座古石桥，补充桥名、县市、镇街、年代、桥型、孔数、尺寸、照片与桥谱说明；另有 18 座重点桥在上一阶段人工精编。

5. **嘉兴各县市官方资料与照片**  
   嘉兴市人民政府“省级文物保护单位”词条（塔塘桥、三步两爿桥、鱼池汇桥、濮院古桥群）与秀洲区人民政府长虹桥资料，用于核对文保级别与建筑信息。

6. **OpenStreetMap / Photon 地理编码（辅助）**  
   批量桥缺实测坐标时，用镇街中心位与确定性轻微偏移落图；`precision` 标为 `town` 或 `county`，仅作分布示意，不作为测绘坐标。

### 数据流程

```text
官方网页 / CMS 接口 / 原始快照
              +
data/curated/bridges.seed.json
data/curated/jiaxing-extension.json
data/curated/jiaxing-bulk-extension.json
              ↓
scripts/extract_bridges.py
  校验重复 id、坐标越界、来源引用、落图坐标
              ↓
data/bridges.json + data/bridges.csv + data/extraction-report.json
              ↓
前端 fetch('data/bridges.json')
              ↓
地图 / 年轮 / 水脉 / 冷知识 / 详情页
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
    "siteTitle": "桥见嘉兴",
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

**只改人工校注底稿：平湖桥改 `bridges.seed.json`，其他县市重点桥改 `jiaxing-extension.json`，批量桥改 `jiaxing-bulk-extension.json`。**

```text
data/curated/bridges.seed.json
data/curated/jiaxing-extension.json
data/curated/jiaxing-bulk-extension.json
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
- `waterSystem` 必须是 `meta.waterSystems` 中已有的 14 个 id 之一（如 `danghu`、`donghu`、`caoqiao`、`fuzhen`、`nanhu`、`tongxiang` 等，完整列表见 `data/bridges.json` 的 `meta.waterSystems`）；
- 坐标不确定时把 `mapVisible` 设为 `false`，桥仍会出现在桥谱、年轮筛选名单和详情页；
- `sources` 中每个 id 必须存在于 `data/sources.json`；
- 图片放到 `assets/images/`，在 `image.src` 填写相对路径；
- 新增来源时编辑 `data/sources.json`。

### 删除一座桥

删除 `bridges.seed.json` 中整个桥对象，重新运行脚本。地图、桥谱、年轮与水脉模式会自动更新。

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
   方志记载、始建、重建和现存构件可能相隔数百年。年轮优先使用现存桥体的始建/重建年，桥志中说明原始记载。

3. **保留了一处明显矛盾**  
   地方报道称沈庄桥为“平湖最早石拱桥”，但秀源桥始建于明嘉靖。本站没有删除矛盾，而是在沈庄桥桥志中保留原说并标注存疑。

4. **保护级别以官方名录为准**  
   南河头五桥按保护规划列为“文物保护点”；新埭姐妹桥两座桥合并为省级文保；马厩庙大桥为第六批省保。

5. **部分来源链接可能失效**  
   地方报刊、微信公众号文章可能迁移或限制访问。关键引文已保存在桥志中。

6. **图片版权**  
   实景图来自嘉兴市人民政府网站、Wikimedia Commons（CC BY-SA 4.0）、搜狐“虎斋”古桥系列、携程社区及公开图片检索。图片仅用于课程学习与说明，版权归原作者及原网站；部分检索图片的原始作者待考。

7. **批量条目的精度不同**  
   113 座批量桥的桥名、县市、镇街、年代、桥型、孔数、尺寸与照片多来自中国桥梁网桥谱，文字经过自动提取与轻量清理；简介较简略，坐标以镇街中心加轻微偏移示意，不能与 39 座逐条校注桥的考据深度等同。后续如发现地名、年代或归属冲突，应回到 `jiaxing-bulk-extension.json` 逐条核对。

---

## 9. 课堂 Presentation 建议（5 分钟）

1. **先讲数据来源**  
   打开仓库，指出 `extract_bridges.py`、`bridges.json`、`bridges.csv` 和 `data/raw/`。

2. **演示数据如何进入网站**  
   修改 `bridges.seed.json` 的一条简介，运行提取脚本，刷新页面，展示地图/桥谱/年轮/详情页同步变化。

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

- 页面结构、色板、SVG 市域地图、桥梁立面图、桥影生成、年轮、水脉、冷知识模式均为本项目手写，没有套用现成数字人文模板。
- 视觉取自江南水乡的“纸、墨、青灰、朱印”。
- 标题“桥见嘉兴”取“瞧见”的谐音。
- 每座桥的桥影根据孔数、桥型、状态实时生成，不依赖外部图片。
- 数据不确定性没有被藏起来：坐标精度、官方核验、存疑说法、来源质量都在界面上可见。

| 评分维度 | 设计 |
|---|---|
| 原创性 | 自绘地图、自绘桥影、手写版式与交互，无模板 |
| 有趣 | 冷知识抽卡、桥群聚合、水脉过滤、桥联释读 |
| 深度 | 方志引文、桥联原文、文保级别核对、年代口径与“最早”矛盾讨论、可复核数据管线 |

---

## 11. 常见问题

**Q：为什么双击 `index.html` 地图不显示？**  
浏览器对 `file://` 的 `fetch` 有限制。运行 `npm start`，访问 `http://localhost:4173`。

**Q：为什么地图上不是 152 个点？**  
152 座桥中有 148 座落图，4 座没有可靠坐标（万安桥、糖饼桥、汉水桥、陈家桥），因此不落图，但仍出现在桥谱、年轮筛选名单和详情页；其余按县市分组，点击县市后展开。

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
