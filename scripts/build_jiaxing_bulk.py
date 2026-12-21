#!/usr/bin/env python3
"""把中国桥梁网嘉兴篇的旧石桥页面整理成第二层扩充数据。

这一步只做“广谱增补”：页面文字、照片和镇街中心位置都直接来自抓取结果；
精确的建筑尺寸、桥联和校注仍以人工精编的 39 座桥为准。
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import time
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PAGES = DATA / "raw" / "china-qiao-jiaxing" / "candidates.json"
TOWN_CACHE = DATA / "raw" / "china-qiao-jiaxing" / "town-coordinates.json"
GEO = DATA / "geo" / "jiaxing-boundary.json"
SOURCES = DATA / "sources.json"
OUT = DATA / "curated" / "jiaxing-bulk-extension.json"
IMAGE_DIR = ROOT / "assets" / "images"

COUNTIES = ["南湖区", "秀洲区", "嘉善县", "海盐县", "海宁市", "平湖市", "桐乡市"]
EXCLUDE = {
    # 现代重建、已拆或与已有人工精编条目重复
    "jxql005", "jxql018", "jxql036", "jxql037", "jxql039", "jxql073",
    "jxql107", "jxql319", "jxql320", "jxql321", "jxql322", "jxql323",
    "jxql324", "jxql325", "jxql342", "jxql451", "jxql459", "jxql461",
    "jxql468",
}
MODERN_BRACKET = ["公路", "高速", "铁路", "航道", "混凝土", "钢桁架", "连续箱梁", "互通", "枢纽", "高架", "立交", "斜拉", "悬索"]
MODERN_TEXT = ["混凝土", "钢筋混凝土", "钢桁架", "连续箱梁", "斜拉桥", "悬索桥", "高速公路", "航道桥", "互通", "枢纽", "高架", "立交", "系杆拱桥"]
ERA_WORDS = ["明", "清", "元", "宋", "民国", "乾隆", "光绪", "道光", "同治", "咸丰", "康熙", "雍正", "嘉庆", "宣统", "洪武", "永乐", "万历", "崇祯", "正德", "嘉靖", "天启", "弘治", "成化", "景泰", "正统", "宣德", "建文", "至正", "咸淳", "绍定", "德祐", "宝庆", "嘉定", "开禧", "始建于", "重建", "古桥", "南北朝", "唐代"]
STONE_WORDS = ["石拱桥", "石梁桥", "石板桥", "石平桥", "石级桥", "石桥", "石梁", "石拱", "石柱", "石墩", "石板梁桥"]
ARCH_WORDS = {"单": 1, "一": 1, "二": 2, "两": 2, "双": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}
MID_YEAR = {"宋": 1150, "元": 1320, "明": 1550, "清": 1850, "民国": 1930, "近现代": 1980, "待考": 0}


def clean_title(title: str) -> str:
    title = re.sub(r"——【[^】]*】$", "", title)
    return title.strip()


def is_old_stone(row: dict) -> bool:
    text = row.get("text", "")
    bracket = row.get("bracket", "")
    modern = any(word in bracket for word in MODERN_BRACKET)
    if "人行" in bracket:
        modern = False
    if not bracket:
        modern = any(word in text for word in MODERN_TEXT)
    human = "人行" in bracket or (
        not modern and any(word in text for word in ["始建", "重建", "古桥", "清代", "明代", "元代", "宋代", "民国"])
    )
    stone = any(word in text or word in bracket for word in STONE_WORDS)
    historical = any(word in text or word in bracket for word in ERA_WORDS)
    return not modern and (human or historical) and stone


def clean_town(title: str, county: str) -> str:
    value = clean_title(title).replace("嘉兴市", "", 1).replace(county, "", 1)
    match = re.match(r"([\u4e00-\u9fa5]{2,6}?(?:镇|街道|乡))", value)
    return match.group(1) if match else ""


def bridge_name(title: str, county: str, town: str) -> str:
    value = clean_title(title)
    value = value.replace("嘉兴市", "", 1).replace(county, "", 1)
    if town:
        value = value.replace(town, "", 1)
    value = value.strip(" -—")
    return value


def normalize_number(value: str) -> str:
    return value.translate(str.maketrans("０１２３４５６７８９．，", "0123456789.,"))


def first_sentence(text: str, limit: int = 170) -> str:
    text = re.sub(r"\s+", "", text or "")
    for sentence in re.split(r"[。！？；]", text):
        sentence = sentence.strip(" ，、")
        if len(sentence) >= 10:
            return sentence[:limit]
    return text[:limit]


def get_town_from_text(text: str) -> str:
    for match in re.finditer(r"([\u4e00-\u9fa5]{2,6}?(?:镇|街道|乡))", text):
        town = match.group(1)
        if town not in COUNTIES and not town.startswith("嘉兴"):
            return town
    return ""


def hash_jitter(key: str, scale: float) -> tuple[float, float]:
    digest = hashlib.sha256(key.encode("utf-8")).digest()
    dx = ((digest[0] / 255) - 0.5) * 2 * scale
    dy = ((digest[1] / 255) - 0.5) * 2 * scale
    return dx, dy


def detect_dynasty(text: str) -> str:
    for dynasty in ["近现代", "民国", "清", "明", "元", "宋"]:
        if dynasty in text:
            return dynasty
    return "待考"


def detect_protection(text: str) -> dict:
    if "全国重点" in text:
        level, rank = "全国重点文物保护单位", 0
    elif "省级" in text:
        level, rank = "省级文物保护单位", 1
    elif "市级" in text:
        level, rank = "市级文物保护单位", 2
    elif "县级" in text:
        level, rank = "县级文物保护单位", 2
    elif "文物保护点" in text:
        level, rank = "文物保护点", 3
    else:
        level, rank = "未定级古桥", 4
    year_match = re.search(r"(19[0-9]{2}|20[0-2][0-9])年.{0,12}公布", text)
    return {
        "level": level,
        "rank": rank,
        "year": int(year_match.group(1)) if year_match else None,
        "batch": None,
        "note": "据中国桥梁网页面；具体公布批次与级别以文物部门为准。",
    }


def detect_type(text: str, bracket: str) -> str:
    source = f"{bracket} {text}"
    if "石拱" in source:
        return "石拱桥"
    if "石梁" in source or "石板梁" in source:
        return "石梁桥"
    if "石板" in source:
        return "石板桥"
    return "石拱桥"


def detect_arches(text: str, bracket: str) -> int:
    match = re.search(r"([单二两双三四五六七八九十]+)(?:孔|跨)", f"{bracket} {text}")
    if not match:
        return 1
    chars = match.group(1)
    values = [ARCH_WORDS[ch] for ch in chars if ch in ARCH_WORDS]
    return max(values) if values else 1


def detect_dimension(text: str, labels: list[str]) -> float | None:
    for label in labels:
        match = re.search(rf"{label}[约]?([0-9０-９]+(?:[.．][0-9０-９]+)?)米", text)
        if match:
            value = normalize_number(match.group(1)).replace("．", ".")
            try:
                return float(value)
            except ValueError:
                continue
    return None


def town_coordinate(county: str, town: str, cache: dict, county_centers: dict) -> tuple[float, float, str]:
    if town:
        alias = {"钟埭镇": "钟埭街道", "高桥镇": "高桥街道"}.get(town, town)
        for key in (f"{county}|{town}", f"{county}|{alias}"):
            value = cache.get(key)
            if value:
                return float(value[0]), float(value[1]), "town"
    center = county_centers.get(county, [120.75, 30.7])
    dx, dy = hash_jitter(f"{county}|{town}", 0.018)
    return float(center[0]) + dx, float(center[1]) + dy, "county"


def download_image(row: dict, stem: str) -> str | None:
    images = [path for path in row.get("images", []) if path.lower().endswith(".jpg")]
    if not images:
        return None
    preferred = next((path for path in images if path.endswith(f"{stem}.jpg")), images[0])
    url = f"http://china-qiao.com/ql15/jxql/{preferred.lstrip('./')}"
    target = IMAGE_DIR / f"jiaxing-{stem}.jpg"
    if target.exists():
        return f"assets/images/{target.name}"
    try:
        request = urllib.request.Request(
            url,
            headers={"User-Agent": "Mozilla/5.0", "Referer": "http://china-qiao.com/"},
        )
        raw = urllib.request.urlopen(request, timeout=25).read()
        temp = target.with_suffix(".tmp")
        temp.write_bytes(raw)
        image = Image.open(temp).convert("RGB")
        image.thumbnail((920, 920))
        image.save(target, "JPEG", quality=84, optimize=True)
        temp.unlink(missing_ok=True)
        return f"assets/images/{target.name}"
    except Exception:
        return None


def main() -> None:
    rows = json.loads(PAGES.read_text(encoding="utf-8"))
    town_cache = json.loads(TOWN_CACHE.read_text(encoding="utf-8"))
    geo = json.loads(GEO.read_text(encoding="utf-8"))
    county_centers = {
        feature["properties"]["name"]: feature["properties"].get("centroid")
        or feature["properties"].get("center")
        for feature in geo["features"]
    }
    bridges = json.loads((DATA / "bridges.json").read_text(encoding="utf-8"))["bridges"]
    existing = {(bridge["county"], bridge["name"]) for bridge in bridges}
    existing_ids = {bridge["id"] for bridge in bridges}
    sources_doc = json.loads(SOURCES.read_text(encoding="utf-8"))
    source_ids = {source["id"] for source in sources_doc["sources"]}
    if "osm-photon" not in source_ids:
        sources_doc["sources"].append(
            {
                "id": "osm-photon",
                "title": "Photon / OpenStreetMap 镇街中心地理编码",
                "publisher": "Photon · OpenStreetMap",
                "url": "https://photon.komoot.io/",
                "type": "geo",
                "quality": "地图辅助",
                "note": "用于把镇、街道名称转为示意坐标；不是桥址实测，仅用于地图落点。",
            }
        )

    output = []
    for row in rows:
        href = row["href"]
        stem = href.removesuffix(".htm")
        if stem in EXCLUDE or not row.get("ok") or not is_old_stone(row):
            continue
        title = clean_title(row["title"])
        county = row["county"]
        town = clean_town(title, county) or get_town_from_text(row.get("text", ""))
        name = bridge_name(title, county, town)
        if not name or "桥" not in name:
            continue
        if (county, name) in existing:
            continue
        river_match = re.search(r"〈([^〉]*)〉", row.get("text", ""))
        waterway = river_match.group(1).strip() if river_match and river_match.group(1).strip() else "河道待考"
        alias_match = re.search(r"〔([^〕]*)〕", row.get("text", ""))
        aliases = (
            [part.strip() for part in re.split(r"[+、，,]", alias_match.group(1)) if part.strip()]
            if alias_match
            else []
        )
        text = row.get("text", "")
        dynasty = detect_dynasty(text)
        year = None
        year_match = re.search(
            r"(?:始建于|重建于|重修于|建于|重建|重修)[^0-9]{0,24}(1[0-9]{3}|20[0-2][0-9])",
            text,
        )
        if year_match:
            year = int(year_match.group(1))
        lng, lat, precision = town_coordinate(county, town, town_cache, county_centers)
        dx, dy = hash_jitter(stem, 0.007 if precision == "town" else 0.012)
        lng += dx
        lat += dy
        paragraph_lines = [
            line
            for line in row.get("lines", [])
            if line
            and line != row["title"]
            and not line.startswith(("〖", "〈", "上一座"))
            and "老百晓集桥" not in line
        ]
        prose = " ".join(paragraph_lines[:4])
        summary = first_sentence(prose) or f"{name}，位于{county}{town or ''}，据中国桥梁网桥谱整理。"
        history = [first_sentence(prose, 260)] if prose else []
        lost = any(word in text for word in ["已拆除", "已消失", "原桥不存"])
        status = "lost" if lost else ("rebuilt" if "重建" in text else "extant")
        status_label = "已消失" if lost else ("重建" if "重建" in text else "现存")
        length = detect_dimension(text, ["全长", "桥长", "东西桥身长", "桥身长"])
        width = detect_dimension(text, ["桥面宽", "面宽", "桥宽", "宽"])
        rise = detect_dimension(text, ["矢高", "拱矢高"])
        steps_match = re.search(r"([0-9０-９]+)级", text)
        steps = int(normalize_number(steps_match.group(1))) if steps_match else None
        protection = detect_protection(text)
        image_path = None if lost else download_image(row, stem)
        source_id = f"china-qiao-{stem}"
        if source_id not in source_ids:
            sources_doc["sources"].append(
                {
                    "id": source_id,
                    "title": title,
                    "publisher": "中国桥梁网 · 老百晓集桥",
                    "url": row["url"],
                    "type": "reference",
                    "quality": "民间桥谱",
                    "note": "中国桥梁网嘉兴篇桥谱页面；提供形制、沿革、尺寸与照片。",
                }
            )
            source_ids.add(source_id)
        bridge_id = f"jiaxing-{stem}"
        if bridge_id in existing_ids:
            continue
        output.append(
            {
                "id": bridge_id,
                "name": name,
                "aliases": aliases,
                "county": county,
                "group": f"{county[:-1]}古桥",
                "status": status,
                "statusLabel": status_label,
                "featured": False,
                "mapVisible": not lost,
                "protection": protection,
                "era": {
                    "label": f"{dynasty}代" if dynasty != "待考" else "年代待考",
                    "dynasty": dynasty,
                    "year": year,
                    "sortYear": year or MID_YEAR.get(dynasty, 0),
                    "note": "据中国桥梁网页面自动整理；具体年代以原文为准。",
                },
                "location": {
                    "county": county,
                    "town": town or county,
                    "village": "",
                    "address": f"{county}{town or ''}",
                    "waterway": waterway,
                    "waterSystem": {
                        "南湖区": "nanhu",
                        "秀洲区": "xiuzhou",
                        "嘉善县": "jiashan",
                        "海盐县": "haiyan",
                        "海宁市": "haining",
                        "平湖市": "danghu",
                        "桐乡市": "tongxiang",
                    }.get(county, "danghu"),
                    "lat": round(lat, 4),
                    "lng": round(lng, 4),
                    "precision": precision,
                    "note": "按镇/街道中心或县市中心推算，非桥址实测；同镇多点有轻微偏移。",
                },
                "architecture": {
                    "type": detect_type(text, row.get("bracket", "")),
                    "arches": detect_arches(text, row.get("bracket", "")),
                    "lengthM": length,
                    "widthM": width,
                    "riseM": rise,
                    "middleSpanM": None,
                    "sideRiseM": None,
                    "steps": steps,
                    "material": "石",
                    "features": [row.get("bracket", "")] if row.get("bracket") else [],
                    "note": "据中国桥梁网页面整理；尺寸与孔数以原文为准。",
                },
                "summary": summary,
                "history": history,
                "quotes": [
                    {
                        "text": first_sentence(prose, 160),
                        "source": f"中国桥梁网《{title}》",
                        "sourceId": source_id,
                    }
                ]
                if prose
                else [],
                "couplets": [],
                "poems": [],
                "trivia": [],
                "tags": [protection["level"], detect_type(text, row.get("bracket", "")), dynasty, county],
                "image": {
                    "src": image_path,
                    "alt": f"{name}{detect_type(text, row.get('bracket', ''))}",
                    "credit": f"中国桥梁网《{title}》",
                    "sourceId": source_id,
                    "note": "中国桥梁网页面配图；仅用于课程学习，版权归原作者及原网站。",
                }
                if image_path
                else None,
                "sources": [source_id],
            }
        )
        print(f"add {county} {name} {image_path or 'no-image'}", flush=True)

    OUT.write_text(
        json.dumps({"bridges": output}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    SOURCES.write_text(
        json.dumps(sources_doc, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"bridges={len(output)} sources={len(sources_doc['sources'])} -> {OUT}")

    # 稍作停留，避免连续请求外部站点过快
    time.sleep(0.1)


if __name__ == "__main__":
    main()
