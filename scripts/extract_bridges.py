#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
桥见平湖：古桥源数据采集与整理脚本
====================================

流程：
1. 从嘉兴市人民政府“省级文物保护单位”栏目抓取列表与平湖古桥词条；
2. 从平湖市人民政府抓取县（市）级文物保护单位名录；
3. 与 data/curated/bridges.seed.json 中的人工校注记录合并；
4. 校验、计算统计量，输出网站读取的 data/bridges.json、data/bridges.csv
   和可供课程展示的 data/extraction-report.json。

设计原则：
- 默认优先读取 data/raw/ 中的缓存快照，保证断网也能复现；
- 使用 --refresh 强制重新访问来源；
- 官方名录用于核对名称、时代、地址、保护级别；深度描述来自人工校注，
  不把未经核实的推测写成“官方数据”；
- 只用 Python 标准库，不需要安装第三方依赖。

用法：
    python scripts/extract_bridges.py
    python scripts/extract_bridges.py --refresh
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import html as html_lib
import json
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
RAW = DATA / "raw"
CURATED = DATA / "curated" / "bridges.seed.json"
JIAXING_EXTRA = DATA / "curated" / "jiaxing-extension.json"
JIAXING_BULK = DATA / "curated" / "jiaxing-bulk-extension.json"
SOURCES_FILE = DATA / "sources.json"
OUT_JSON = DATA / "bridges.json"
OUT_CSV = DATA / "bridges.csv"
OUT_REPORT = DATA / "extraction-report.json"

JIAXING_COLUMN_URL = "https://www.jiaxing.gov.cn/col/col1536217/index.html"
JIAXING_API = "https://www.jiaxing.gov.cn/api-gateway/jpaas-publish-server/front/page/build/unit"
JIAXING_QUERY = {
    "parseType": "bulidstatic",
    "webId": "2778",
    "tplSetId": "E1rvoXDgylyTkSwFaGnkP",
    "pageType": "column",
    "tagId": "当前栏目列表",
    "editType": "null",
    "pageId": "1536217",
}
PINGHU_LIST_URL = "https://www.pinghu.gov.cn/art/2021/1/7/art_1229596010_59793296.html"

# 已确认的平湖古桥词条缓存名；新词条会按 URL 哈希生成缓存名。
ARTICLE_CACHE = {
    "马厩庙大桥": "majiumiao.html",
    "新埭姐妹桥": "xindai_sisters.html",
}
ARTICLE_TARGETS = {
    "马厩庙大桥": ["majiumiao-daqiao"],
    "新埭姐妹桥": ["taiping-qiao", "qingyun-qiao"],
}

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 "
    "PinghuBridgeDH/1.0 (course project)"
)

WARNINGS: list[str] = []
FETCH_LOG: list[dict[str, Any]] = []


# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------


def log(message: str) -> None:
    print(message, flush=True)


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def read_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
        fh.write("\n")


def clean_text(value: str) -> str:
    value = html_lib.unescape(value or "")
    value = value.replace("\u3000", " ").replace("\xa0", " ")
    value = re.sub(r"[ \t\r\f\v]+", " ", value)
    value = re.sub(r"\s*\n\s*", "\n", value)
    return value.strip()


def strip_tags(value: str) -> str:
    value = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", value)
    value = re.sub(r"(?i)</(p|div|li|tr|h\d)>", "\n", value)
    value = re.sub(r"(?i)</t[dh]>", " | ", value)
    value = re.sub(r"(?s)<[^>]+>", " ", value)
    return clean_text(value)


def absolute_url(href: str) -> str:
    return urllib.parse.urljoin("https://www.jiaxing.gov.cn/", href)


def fetch_bytes(url: str, cache: Path, refresh: bool, timeout: int = 45) -> bytes:
    """缓存优先抓取。网络失败时退回缓存，并在报告中记录。"""
    cache.parent.mkdir(parents=True, exist_ok=True)
    if cache.exists() and not refresh:
        FETCH_LOG.append({"url": url, "cache": str(cache.relative_to(ROOT)), "mode": "cache"})
        return cache.read_bytes()

    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/json,application/xhtml+xml,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Referer": JIAXING_COLUMN_URL,
        },
    )
    context = ssl.create_default_context()
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=timeout, context=context) as response:
                body = response.read()
            cache.write_bytes(body)
            FETCH_LOG.append(
                {
                    "url": url,
                    "cache": str(cache.relative_to(ROOT)),
                    "mode": "network",
                    "status": getattr(response, "status", 200),
                    "bytes": len(body),
                }
            )
            return body
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as exc:
            last_error = exc
            time.sleep(1.5 * (attempt + 1))

    if cache.exists():
        WARNINGS.append(f"网络抓取失败，已回退缓存：{url}（{last_error}）")
        FETCH_LOG.append({"url": url, "cache": str(cache.relative_to(ROOT)), "mode": "cache-fallback"})
        return cache.read_bytes()

    raise RuntimeError(f"无法抓取且无缓存：{url}（{last_error}）")


def decode_html(body: bytes) -> str:
    for encoding in ("utf-8", "gb18030"):
        try:
            return body.decode(encoding)
        except UnicodeDecodeError:
            continue
    return body.decode("utf-8", errors="replace")


# ---------------------------------------------------------------------------
# HTML 解析
# ---------------------------------------------------------------------------


class ZoomParser(HTMLParser):
    """提取政府文章页 <div id="zoom"> 内的段落、图片与全文。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_zoom = False
        self.zoom_depth = 0
        self.paragraph_depth = 0
        self.buffer: list[str] = []
        self.paragraphs: list[str] = []
        self.images: list[str] = []
        self.loose: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = dict(attrs)
        if tag == "div" and attrs_dict.get("id") == "zoom" and not self.in_zoom:
            self.in_zoom = True
            self.zoom_depth = 1
            return
        if not self.in_zoom:
            return
        if tag == "div":
            self.zoom_depth += 1
        elif tag == "p":
            self.paragraph_depth += 1
            if self.paragraph_depth == 1:
                self.buffer = []
        elif tag == "br":
            self.buffer.append("\n")
        elif tag == "img":
            src = attrs_dict.get("src") or attrs_dict.get("oldsrc")
            if src:
                self.images.append(absolute_url(src))

    def handle_data(self, data: str) -> None:
        if not self.in_zoom:
            return
        self.buffer.append(data)
        self.loose.append(data)

    def handle_endtag(self, tag: str) -> None:
        if not self.in_zoom:
            return
        if tag == "p" and self.paragraph_depth:
            self.paragraph_depth -= 1
            if self.paragraph_depth == 0:
                text = clean_text("".join(self.buffer))
                if text:
                    self.paragraphs.append(text)
                self.buffer = []
        elif tag == "div":
            self.zoom_depth -= 1
            if self.zoom_depth <= 0:
                self.in_zoom = False

    @property
    def text(self) -> str:
        return clean_text("\n".join(self.paragraphs) or "".join(self.loose))


class TableParser(HTMLParser):
    """把一个页面中的表格行解析为二维字符串数组。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[list[str]] = []
        self.row: list[str] | None = None
        self.cell: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "tr":
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []

    def handle_data(self, data: str) -> None:
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.row.append(clean_text("".join(self.cell)))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            if any(self.row):
                self.rows.append(self.row)
            self.row = None


def article_meta(raw: str) -> dict[str, str]:
    meta: dict[str, str] = {}
    for key in ("ArticleTitle", "PubDate", "ContentSource", "Description", "Keywords"):
        match = re.search(
            rf'<meta\s+name="{re.escape(key)}"\s+content="([^"]*)"',
            raw,
            flags=re.IGNORECASE,
        )
        if match:
            meta[key] = clean_text(match.group(1))
    title_match = re.search(r"(?is)<title>(.*?)</title>", raw)
    if title_match and "ArticleTitle" not in meta:
        meta["ArticleTitle"] = clean_text(strip_tags(title_match.group(1)))
    return meta


def parse_article(raw: str, url: str) -> dict[str, Any]:
    parser = ZoomParser()
    parser.feed(raw)
    meta = article_meta(raw)
    body = parser.text
    return {
        "title": meta.get("ArticleTitle", ""),
        "pubDate": meta.get("PubDate", ""),
        "contentSource": meta.get("ContentSource", ""),
        "url": url,
        "paragraphs": parser.paragraphs,
        "images": parser.images,
        "text": body,
        "excerpt": (parser.paragraphs[0] if parser.paragraphs else body)[:700],
    }


# ---------------------------------------------------------------------------
# 来源采集
# ---------------------------------------------------------------------------


def load_jiaxing_index(refresh: bool) -> list[dict[str, str]]:
    index_cache = RAW / "jiaxing_col1536217.html"
    list_cache = RAW / "jiaxing_col1536217_list.json"

    try:
        index_html = decode_html(fetch_bytes(JIAXING_COLUMN_URL, index_cache, refresh))
        (RAW / "jiaxing_col1536217.html").write_text(index_html, encoding="utf-8")
    except Exception as exc:  # 栏目 HTML 仅作快照，失败不阻断主流程
        WARNINGS.append(f"嘉兴栏目页快照失败：{exc}")

    payload = dict(JIAXING_QUERY)
    payload["paramJson"] = json.dumps(
        {"pageNo": 1, "pageSize": 200, "search": ""}, ensure_ascii=False
    )
    api_url = JIAXING_API + "?" + urllib.parse.urlencode(payload)
    try:
        body = fetch_bytes(api_url, list_cache, refresh)
        data = json.loads(body.decode("utf-8"))
        if not data.get("success"):
            raise RuntimeError(data.get("message") or "CMS 返回 success=false")
        listing_html = data["data"]["html"]
        (RAW / "jiaxing_col1536217_list.html").write_text(listing_html, encoding="utf-8")
    except Exception as exc:
        if not list_cache.exists():
            WARNINGS.append(f"嘉兴列表 API 抓取失败且无缓存：{exc}")
            return []
        WARNINGS.append(f"嘉兴列表 API 抓取失败，使用旧缓存：{exc}")
        data = read_json(list_cache)
        listing_html = data["data"]["html"]

    items: list[dict[str, str]] = []
    pattern = re.compile(
        r'<a\s+href="([^"]+)"[^>]*title="([^"]*)"[^>]*>\s*(.*?)\s*</a>\s*<span>\s*([^<]*)\s*</span>',
        flags=re.S,
    )
    for match in pattern.finditer(listing_html):
        href, title, _inner, published = match.groups()
        items.append(
            {
                "title": clean_text(title),
                "url": absolute_url(href),
                "published": clean_text(published),
            }
        )
    log(f"[1/4] 嘉兴省级文保栏目：解析到 {len(items)} 条记录")
    return items


def collect_official_articles(items: list[dict[str, str]], refresh: bool) -> list[dict[str, Any]]:
    candidates = [
        item
        for item in items
        if "桥" in item["title"]
        and not any(word in item["title"] for word in ("遗址", "墓", "塔", "馆"))
    ]
    log(f"[2/4] 含“桥”的候选词条：{len(candidates)} 篇，开始核对平湖归属")

    articles: list[dict[str, Any]] = []
    for item in candidates:
        cache_name = ARTICLE_CACHE.get(item["title"])
        if not cache_name:
            digest = hashlib.sha1(item["url"].encode("utf-8")).hexdigest()[:10]
            cache_name = f"jiaxing_article_{digest}.html"
        cache = RAW / cache_name
        try:
            raw = decode_html(fetch_bytes(item["url"], cache, refresh))
        except Exception as exc:
            WARNINGS.append(f"词条抓取失败：{item['title']}（{exc}）")
            continue
        parsed = parse_article(raw, item["url"])
        parsed["published"] = parsed["pubDate"] or item["published"]
        parsed["cache"] = str(cache.relative_to(ROOT))
        parsed["is_pinghu"] = "平湖市" in parsed["text"] or item["title"] in ARTICLE_TARGETS
        if parsed["is_pinghu"]:
            articles.append(parsed)
            log(f"      ✓ {item['title']}：确认平湖")
        else:
            log(f"      · {item['title']}：非平湖，跳过")

    return articles


def collect_municipal_list(refresh: bool) -> list[dict[str, Any]]:
    cache = RAW / "ph_wenbao.html"
    try:
        raw = decode_html(fetch_bytes(PINGHU_LIST_URL, cache, refresh))
        cache.write_text(raw, encoding="utf-8")
    except Exception as exc:
        if not cache.exists():
            WARNINGS.append(f"平湖市保名录抓取失败且无缓存：{exc}")
            return []
        WARNINGS.append(f"平湖市保名录抓取失败，使用旧缓存：{exc}")
        raw = cache.read_text(encoding="utf-8")

    parser = TableParser()
    parser.feed(raw)
    header: list[str] | None = None
    for row in parser.rows:
        if "序号" in row and "名称" in row:
            header = row
            break
    if not header:
        WARNINGS.append("未在平湖市保页面找到表头，市保数据为空。")
        return []

    def col(name: str) -> int | None:
        try:
            return header.index(name)
        except ValueError:
            return None

    idx_name = col("名称")
    idx_era = col("时代")
    idx_addr = col("地址")
    idx_pub = col("公布时间")
    if idx_name is None or idx_era is None or idx_addr is None:
        WARNINGS.append("平湖市保表格列名不完整，市保数据为空。")
        return []

    records: list[dict[str, Any]] = []
    for row in parser.rows:
        if not row or not re.fullmatch(r"\d+", row[0] or ""):
            continue
        name = row[idx_name] if idx_name < len(row) else ""
        if "桥" not in name or "遗址" in name:
            continue
        published = row[idx_pub] if idx_pub is not None and idx_pub < len(row) else ""
        year_match = re.search(r"(\d{4})", published)
        records.append(
            {
                "name": name,
                "category": row[col("类别")] if col("类别") is not None and col("类别") < len(row) else "",
                "era": row[idx_era] if idx_era < len(row) else "",
                "address": row[idx_addr] if idx_addr < len(row) else "",
                "published": published,
                "year": int(year_match.group(1)) if year_match else None,
                "level": "市级文物保护单位",
                "sourceId": "ph-city-list",
            }
        )
    log(f"[3/4] 平湖县（市）级文保名录：解析到 {len(records)} 座桥")
    return records


# ---------------------------------------------------------------------------
# 合并、校验与输出
# ---------------------------------------------------------------------------


def article_for_bridge(articles: list[dict[str, Any]], bridge_id: str) -> dict[str, Any] | None:
    for title, ids in ARTICLE_TARGETS.items():
        if bridge_id in ids:
            for article in articles:
                if article["title"] == title:
                    return article
    return None


def municipal_for_bridge(records: list[dict[str, Any]], bridge: dict[str, Any]) -> dict[str, Any] | None:
    for row in records:
        if row["name"] == bridge["name"]:
            if bridge["id"] == "renshou-qiao-xincang" and "新仓" not in row["address"]:
                continue
            return row
    return None


def source_index(sources_doc: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {source["id"]: source for source in sources_doc.get("sources", [])}


def validate_and_enrich(
    seed: dict[str, Any],
    sources_doc: dict[str, Any],
    articles: list[dict[str, Any]],
    municipal: list[dict[str, Any]],
) -> tuple[dict[str, Any], dict[str, Any]]:
    bridges = seed["bridges"]
    source_map = source_index(sources_doc)
    errors: list[str] = []
    ids: set[str] = set()
    names: set[str] = set()
    matched_municipal: list[str] = []
    matched_articles: list[str] = []

    valid_status = {"extant", "rebuilt", "lost", "uncertain"}
    valid_water = {system["id"] for system in seed["meta"]["waterSystems"]}

    for bridge in bridges:
        bridge_id = bridge.get("id", "")
        if not bridge_id:
            errors.append("发现缺少 id 的桥记录")
        if bridge_id in ids:
            errors.append(f"重复 id：{bridge_id}")
        ids.add(bridge_id)
        # 嘉兴水乡同名桥很多，桥名不作为唯一键；网站以 id 区分。
        names.add(f"{bridge.get('county', '')}|{bridge['name']}")
        if bridge.get("status") not in valid_status:
            errors.append(f"{bridge['name']} 的 status 非法：{bridge.get('status')}")
        if bridge.get("location", {}).get("waterSystem") not in valid_water:
            errors.append(f"{bridge['name']} 的 waterSystem 不在 meta.waterSystems 中")
        if bridge.get("mapVisible") and (
            bridge.get("location", {}).get("lat") is None
            or bridge.get("location", {}).get("lng") is None
        ):
            errors.append(f"{bridge['name']} 标记为地图可见，但没有坐标")

        for source_id in bridge.get("sources", []):
            if source_id not in source_map:
                errors.append(f"{bridge['name']} 引用了不存在的来源：{source_id}")

        lat = bridge.get("location", {}).get("lat")
        lng = bridge.get("location", {}).get("lng")
        if lat is not None and not (30.30 <= lat <= 31.25):
            errors.append(f"{bridge['name']} 纬度超出嘉兴范围：{lat}")
        if lng is not None and not (120.25 <= lng <= 121.35):
            errors.append(f"{bridge['name']} 经度超出嘉兴范围：{lng}")

        image = bridge.get("image")
        if image and not (ROOT / image["src"]).exists():
            WARNINGS.append(f"{bridge['name']} 的图片不存在：{image['src']}")

        # 官方市保名录核对：仅补足缺失字段，不覆盖人工校注中的细节。
        row = municipal_for_bridge(municipal, bridge)
        official_article = article_for_bridge(articles, bridge_id)
        verification: dict[str, Any] = {
            "municipalMatched": bool(row),
            "articleMatched": bool(official_article),
            "planMatched": "ph-nanhetou-plan" in bridge.get("sources", []),
            "checkedAt": sources_doc.get("accessed"),
        }
        if row:
            matched_municipal.append(bridge["name"])
            verification["municipal"] = {
                "name": row["name"],
                "level": row["level"],
                "era": row["era"],
                "address": row["address"],
                "published": row["published"],
                "year": row["year"],
            }
            if not bridge["protection"].get("level") or bridge["protection"].get("rank", 4) >= 3:
                bridge["protection"]["level"] = row["level"]
                bridge["protection"]["rank"] = 2
            if not bridge["protection"].get("year") and row["year"]:
                bridge["protection"]["year"] = row["year"]
        if official_article:
            matched_articles.append(bridge["name"])
            verification["article"] = {
                "title": official_article["title"],
                "url": official_article["url"],
                "published": official_article.get("published", ""),
                "excerpt": official_article.get("excerpt", ""),
                "sourceId": "jx-majiumiao" if bridge_id == "majiumiao-daqiao" else "jx-xindai",
            }
            if not bridge["protection"].get("year"):
                year_match = re.search(r"(19|20)\d{2}", official_article.get("published", ""))
                if year_match:
                    bridge["protection"]["year"] = int(year_match.group(0))
        bridge["verification"] = verification

    if errors:
        for error in errors:
            log(f"  ✗ {error}")
        raise SystemExit(f"数据校验失败：{len(errors)} 个错误，未写出文件。")

    for bridge in bridges:
        verification = bridge.get("verification", {})
        if not (
            verification.get("municipalMatched")
            or verification.get("articleMatched")
            or verification.get("planMatched")
        ):
            WARNINGS.append(f"{bridge['name']} 未直接匹配本次抓取的官方名录/词条，依赖人工校注来源。")

    # 计算水系关系
    systems = []
    for system in seed["meta"]["waterSystems"]:
        member_ids = [b["id"] for b in bridges if b["location"]["waterSystem"] == system["id"]]
        systems.append({**system, "bridgeIds": member_ids, "bridgeCount": len(member_ids)})
    if any(system["bridgeCount"] == 0 for system in systems):
        WARNINGS.append("存在没有桥记录的水系节点，请检查 waterSystem 拼写。")

    # 统计
    mapped = [b for b in bridges if b.get("mapVisible") and b["location"].get("lat") is not None]
    provincial = [
        b for b in bridges if b["protection"].get("level") == "省级文物保护单位"
    ]
    national = [
        b
        for b in bridges
        if str(b["protection"].get("level", "")).startswith("全国重点")
    ]
    city_level = [
        b
        for b in bridges
        if b["protection"].get("level") in ("市级文物保护单位", "县级文物保护单位")
    ]
    points = [b for b in bridges if b["protection"].get("level") == "文物保护点"]
    ungraded = [
        b
        for b in bridges
        if b["protection"].get("rank") == 4 or b["protection"].get("level") in ("未定级古桥", "已改建（原桥不存）")
    ]
    dynasties: dict[str, int] = {}
    for bridge in bridges:
        dynasties[bridge["era"]["dynasty"]] = dynasties.get(bridge["era"]["dynasty"], 0) + 1
    couplet_count = sum(len(b.get("couplets", [])) for b in bridges)
    trivia_count = sum(len(b.get("trivia", [])) for b in bridges)

    stats = {
        "total": len(bridges),
        "mapped": len(mapped),
        "extant": sum(1 for b in bridges if b["status"] == "extant"),
        "rebuilt": sum(1 for b in bridges if b["status"] == "rebuilt"),
        "lostOrUncertain": sum(1 for b in bridges if b["status"] in ("lost", "uncertain")),
        "provincial": len(provincial),
        "national": len(national),
        "cityLevel": len(city_level),
        "protectionPoints": len(points),
        "ungraded": len(ungraded),
        "waterSystems": len(systems),
        "photos": sum(1 for b in bridges if b.get("image")),
        "couplets": couplet_count,
        "trivia": trivia_count,
        "dynasties": dynasties,
        "officialMunicipalMatched": len(set(matched_municipal)),
        "officialArticleMatched": len(set(matched_articles)),
        "sources": len(sources_doc.get("sources", [])),
    }

    dataset_hash = hashlib.sha256(
        json.dumps(seed["bridges"], ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()[:16]

    output_meta = dict(seed["meta"])
    output_meta.update(
        {
            "version": seed.get("version", "1.0.0"),
            "generatedAt": now_iso(),
            "generatedBy": "scripts/extract_bridges.py",
            "datasetHash": dataset_hash,
            "accessed": sources_doc.get("accessed"),
            "stats": stats,
            "waterSystems": systems,
            "dataStatement": (
                "本数据为数字人文课程作业数据集。官方名录用于核对保护级别、名称、时代与地址；"
                "深度描述由人工据方志、地方文史与公开报道整理，并逐条标注来源。"
                "桥点除注明“exact”者外均为示意坐标，不可用于测绘、导航或文物认定。"
            ),
        }
    )
    output = {
        "meta": output_meta,
        "sources": sources_doc.get("sources", []),
        "bridges": bridges,
    }

    report = {
        "generatedAt": output_meta["generatedAt"],
        "datasetHash": dataset_hash,
        "pipeline": [
            "嘉兴市政府 CMS 列表 API → data/raw/jiaxing_col1536217_list.json",
            "平湖古桥词条 → data/raw/*.html",
            "平湖县（市）级文保名录 → data/raw/ph_wenbao.html",
            "人工校注底稿 → data/curated/bridges.seed.json",
            "合并校验 → data/bridges.json / data/bridges.csv",
        ],
        "stats": stats,
        "sourceFetches": FETCH_LOG,
        "officialMunicipalRows": len(municipal),
        "officialArticleCandidates": len(articles),
        "matchedMunicipal": sorted(set(matched_municipal)),
        "matchedArticles": sorted(set(matched_articles)),
        "warnings": WARNINGS,
        "errors": [],
        "fieldPolicy": {
            "official": "名称、时代、地址、保护级别优先以政府名录/词条核对",
            "curated": "建筑尺寸、桥联、历史细节仅来自所列来源，待考处明确标注",
            "coordinates": "exact 为公开坐标；village/town/approximate 均为示意",
        },
    }
    return output, report


CSV_FIELDS = [
    ("id", lambda b: b["id"]),
    ("名称", lambda b: b["name"]),
    ("县市", lambda b: b.get("county", "")),
    ("别名", lambda b: "、".join(b.get("aliases", []))),
    ("桥群", lambda b: b.get("group") or ""),
    ("状态", lambda b: b.get("statusLabel", "")),
    ("保护级别", lambda b: b["protection"].get("level", "")),
    ("公布年份", lambda b: b["protection"].get("year") or ""),
    ("年代", lambda b: b["era"].get("label", "")),
    ("朝代", lambda b: b["era"].get("dynasty", "")),
    ("排序年", lambda b: b["era"].get("sortYear", "")),
    ("乡镇街道", lambda b: b["location"].get("town", "")),
    ("村社区", lambda b: b["location"].get("village", "")),
    ("地址", lambda b: b["location"].get("address", "")),
    ("河道", lambda b: b["location"].get("waterway", "")),
    ("水系", lambda b: b["location"].get("waterSystem", "")),
    ("桥型", lambda b: b["architecture"].get("type", "")),
    ("孔数", lambda b: b["architecture"].get("arches") or ""),
    ("全长米", lambda b: b["architecture"].get("lengthM") or ""),
    ("桥宽米", lambda b: b["architecture"].get("widthM") or ""),
    ("纬度", lambda b: b["location"].get("lat") or ""),
    ("经度", lambda b: b["location"].get("lng") or ""),
    ("坐标精度", lambda b: b["location"].get("precision", "")),
    ("简介", lambda b: b.get("summary", "")),
    ("来源ID", lambda b: "|".join(b.get("sources", []))),
]


def write_csv(output: dict[str, Any]) -> None:
    with OUT_CSV.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow([label for label, _ in CSV_FIELDS])
        for bridge in output["bridges"]:
            writer.writerow([getter(bridge) for _, getter in CSV_FIELDS])


def main() -> None:
    parser = argparse.ArgumentParser(description="采集并整理平湖古桥源数据")
    parser.add_argument("--refresh", action="store_true", help="忽略缓存，重新访问政府网站")
    args = parser.parse_args()

    if not CURATED.exists():
        raise SystemExit(f"找不到人工校注底稿：{CURATED}")
    if not SOURCES_FILE.exists():
        raise SystemExit(f"找不到来源清单：{SOURCES_FILE}")

    log("桥见平湖 · 数据管线")
    log("=" * 52)
    seed = read_json(CURATED)
    existing_ids = {bridge.get("id") for bridge in seed["bridges"]}
    existing_systems = {system["id"] for system in seed["meta"]["waterSystems"]}
    for extra_path in (JIAXING_EXTRA, JIAXING_BULK):
        if not extra_path.exists():
            continue
        extra = read_json(extra_path)
        for bridge in extra.get("bridges", []):
            if bridge.get("id") not in existing_ids:
                seed["bridges"].append(bridge)
                existing_ids.add(bridge.get("id"))
        for system in extra.get("meta", {}).get("waterSystems", []):
            if system.get("id") not in existing_systems:
                seed["meta"]["waterSystems"].append(system)
                existing_systems.add(system.get("id"))
    sources_doc = read_json(SOURCES_FILE)

    items = load_jiaxing_index(args.refresh)
    articles = collect_official_articles(items, args.refresh)
    municipal = collect_municipal_list(args.refresh)

    output, report = validate_and_enrich(seed, sources_doc, articles, municipal)
    write_json(OUT_JSON, output)
    write_csv(output)
    write_json(OUT_REPORT, report)

    stats = output["meta"]["stats"]
    log("[4/4] 写出完成")
    log(f"      data/bridges.json：{stats['total']} 座桥，{stats['mapped']} 个地图点")
    log(f"      data/bridges.csv：Excel 可直接打开（UTF-8 BOM）")
    log(f"      官方市保匹配：{stats['officialMunicipalMatched']} 座 / 官方词条匹配：{stats['officialArticleMatched']} 座")
    log(f"      数据集指纹：{output['meta']['datasetHash']}")
    if WARNINGS:
        log(f"      提示：{len(WARNINGS)} 条警告，详见 data/extraction-report.json")
    log("")
    log("下一步：npm start  →  http://localhost:4173")


if __name__ == "__main__":
    main()
