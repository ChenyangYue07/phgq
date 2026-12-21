#!/usr/bin/env python3
"""抓取中国桥梁网“浙江桥梁·嘉兴篇”古桥页面，供后续筛选扩充使用。"""

from __future__ import annotations

import concurrent.futures
import html
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "raw" / "china-qiao-jiaxing" / "candidates.json"
INDEX = "http://china-qiao.com/ql15/jxql/zjql_jx.htm"
COUNTIES = ["南湖区", "秀洲区", "嘉善县", "海盐县", "海宁市", "平湖市", "桐乡市"]


def fetch(url: str, timeout: int = 25) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0", "Referer": "http://china-qiao.com/"},
    )
    return urllib.request.urlopen(req, timeout=timeout).read()


def clean_page(raw: bytes) -> dict:
    text = raw.decode("gb18030", "replace")
    title = re.findall(r"<title>(.*?)</title>", text, re.S)[0]
    title = title.replace("——【老百晓集桥】", "").strip()
    bracket = ""
    match = re.search(r"［([^］]*)］", text)
    if match:
        bracket = html.unescape(re.sub(r"<[^>]+>", "", match.group(1))).strip()
    stripped = re.sub(
        r"<script.*?</script>|<style.*?</style>", "", text, flags=re.S | re.I
    )
    stripped = re.sub(r"<[^>]+>", "\n", stripped)
    stripped = html.unescape(stripped)
    lines = [line.strip() for line in stripped.splitlines() if line.strip()]
    body = []
    for line in lines:
        if line.startswith("上一座"):
            break
        if line in ("老百晓集桥", "省份列表", "浙江桥梁", "嘉兴篇"):
            continue
        body.append(line)
    images = re.findall(r"<img[^>]+src=\"([^\"]*pic_jx/[^\"]+)\"", text, re.I)
    return {
        "title": title,
        "bracket": bracket,
        "lines": body,
        "text": "\n".join(body),
        "images": images,
    }


def main() -> None:
    index = fetch(INDEX).decode("gb18030", "replace")
    seen = set()
    items = []
    for match in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', index, re.S):
        href = match.group(1)
        title = html.unescape(re.sub(r"<[^>]+>", "", match.group(2))).strip()
        if not title or "桥" not in title or not href.endswith(".htm"):
            continue
        if href.startswith("../") or href in seen:
            continue
        county = next((name for name in COUNTIES if name in title), None)
        if not county:
            continue
        seen.add(href)
        items.append(
            {
                "href": href,
                "title": title,
                "county": county,
                "url": f"http://china-qiao.com/ql15/jxql/{href}",
            }
        )

    def work(item: dict) -> dict:
        try:
            parsed = clean_page(fetch(item["url"]))
            return {**item, **parsed, "ok": True}
        except Exception as exc:  # noqa: BLE001 - 抓取失败记录下来继续
            return {**item, "ok": False, "error": str(exc)}

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        rows = list(pool.map(work, items))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"pages={len(rows)} ok={sum(row['ok'] for row in rows)} -> {OUT}")


if __name__ == "__main__":
    main()
