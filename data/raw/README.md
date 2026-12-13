# data/raw · 原始来源快照

这个目录保存“提取”阶段的原始材料，用于课程提交、复核与断网复现。**不要手工修改这里的内容**；需要更新时运行：

```bash
python scripts/extract_bridges.py --refresh
```

| 文件 | 内容 |
|---|---|
| `jiaxing_col1536217.html` | 嘉兴市人民政府“省级文物保护单位”栏目页 |
| `jiaxing_col1536217_list.json` | 栏目 CMS 接口返回的列表 JSON（63 条） |
| `jiaxing_col1536217_list.html` | 从 CMS 返回值中抽出的列表 HTML，便于阅读 |
| `majiumiao.html` | 嘉兴市人民政府《马厩庙大桥》词条原始页 |
| `xindai_sisters.html` | 嘉兴市人民政府《新埭姐妹桥》词条原始页 |
| `jiaxing_article_*.html` | 其他含“桥”的省级文保候选词条。脚本逐个核对，非平湖的记录被过滤，保留下来以展示筛选过程 |
| `ph_wenbao.html` | 平湖市人民政府《平湖市县（市）级文物保护单位名录》原始页 |
| `ph_wenbao.txt` | 上述页面的纯文本表格整理，供人工核读 |
| `nanhetou_zjol.html` | 浙江社科在线《平湖市南河头历史文化街区》文章快照 |
| `ph_bound.json` | DataV.GeoAtlas 平湖市行政区划边界原始文件 |
| `source_js_0.js` / `source_js_1.js` | 政府网站动态列表脚本快照，用于确认 CMS 接口参数 |

最终整理结果在：

- `../bridges.json`：网站读取
- `../bridges.csv`：课程提交
- `../curated/bridges.seed.json`：人工校注底稿
- `../sources.json`：来源总表
- `../extraction-report.json`：提取统计与警告
