#!/usr/bin/env python3
"""Build the same-origin blog data file and sitemap consumed by the static website."""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import quote
from xml.sax.saxutils import escape as xml_escape


ROOT = Path(__file__).resolve().parents[1]
POSTS_DIR = ROOT / "_posts"
OUTPUT_PATH = ROOT / "posts.json"
SITEMAP_PATH = ROOT / "sitemap.xml"
FEED_PATH = ROOT / "feed.xml"
SITE_URL = "https://zhangshi0512.github.io"
FEED_TITLE = "Shi Zhang (Simon) — Writing"
FEED_DESCRIPTION = (
    "Essays, notes, and articles on AI engineering, agents, architecture, "
    "and systems by Shi Zhang (Simon)."
)

# Public pages only. blog_dashboard.html is intentionally omitted (noindex).
STATIC_PAGES = (
    ("/", "index.html", "monthly", "1.0"),
    ("/blog.html", "blog.html", "weekly", "0.9"),
    ("/projects.html", "projects.html", "monthly", "0.8"),
    ("/resume.html", "resume.html", "monthly", "0.7"),
    ("/biography.html", "biography.html", "monthly", "0.7"),
    ("/contact.html", "contact.html", "monthly", "0.5"),
)


def build_payload() -> dict[str, object]:
    posts = []
    for path in sorted(POSTS_DIR.glob("*.md"), key=lambda item: item.name, reverse=True):
        posts.append(
            {
                "filename": path.name,
                "content": path.read_text(encoding="utf-8"),
            }
        )

    return {
        "version": 1,
        "posts": posts,
    }


def serialize_payload(payload: dict[str, object]) -> str:
    return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"


def jekyll_permalink(filename: str) -> tuple[str, str]:
    """Map `_posts/YYYY-MM-DD-title.md` to GitHub Pages Jekyll post URLs."""
    stem = Path(filename).stem
    date_part = stem[:10]
    slug = stem[11:].replace(" ", "-")
    year, month, day = date_part.split("-")
    return f"{SITE_URL}/{year}/{month}/{day}/{slug}.html", date_part


def file_lastmod(relative: str) -> str:
    """Prefer git commit date so CI checkouts do not rewrite lastmod every run."""
    try:
        result = subprocess.run(
            ["git", "log", "-1", "--format=%cs", "--", relative],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        date = result.stdout.strip()
        if date:
            return date
    except (OSError, subprocess.CalledProcessError):
        pass

    path = ROOT / relative
    ts = path.stat().st_mtime
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")


def build_sitemap(payload: dict[str, object]) -> str:
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]

    def add_url(loc: str, lastmod: str, changefreq: str, priority: str) -> None:
        lines.extend(
            [
                "  <url>",
                f"    <loc>{loc}</loc>",
                f"    <lastmod>{lastmod}</lastmod>",
                f"    <changefreq>{changefreq}</changefreq>",
                f"    <priority>{priority}</priority>",
                "  </url>",
            ]
        )

    posts = payload["posts"]
    latest_post_date = posts[0]["filename"][:10] if posts else None

    for path, filename, changefreq, priority in STATIC_PAGES:
        lastmod = file_lastmod(filename)
        if path == "/blog.html" and latest_post_date and latest_post_date > lastmod:
            lastmod = latest_post_date
        loc = SITE_URL if path == "/" else f"{SITE_URL}{path}"
        if path == "/":
            loc = f"{SITE_URL}/"
        add_url(loc, lastmod, changefreq, priority)

    for post in posts:
        loc, lastmod = jekyll_permalink(str(post["filename"]))
        add_url(loc, lastmod, "monthly", "0.8")

    lines.append("</urlset>")
    lines.append("")
    return "\n".join(lines)


def _parse_frontmatter(raw: str) -> tuple[dict[str, object], str]:
    """Parse simple YAML frontmatter without requiring third-party packages."""
    meta: dict[str, object] = {}
    body = raw
    m = re.match(r"^---\r?\n([\s\S]*?)\r?\n---\r?\n?", raw)
    if not m:
        return meta, body
    fm_text = m.group(1)
    body = raw[m.end() :]
    for line in fm_text.splitlines():
        kv = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.*)$", line.strip())
        if not kv:
            continue
        key, val = kv.group(1).strip(), kv.group(2).strip()
        if val.startswith("[") and val.endswith("]"):
            items = [
                part.strip().strip('"').strip("'")
                for part in val[1:-1].split(",")
                if part.strip()
            ]
            meta[key] = items
        else:
            meta[key] = val.strip('"').strip("'")
    return meta, body


def _markdown_excerpt(body: str, max_chars: int = 360) -> str:
    """Build a clean plain-text excerpt from the opening paragraphs of a post."""
    cleaned = re.sub(r"```[\s\S]*?```", " ", body)
    cleaned = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", cleaned)
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"(?m)^\s*#{1,6}\s+.*$", " ", cleaned)
    cleaned = re.sub(r"(?m)^\s*---\s*$", " ", cleaned)
    cleaned = re.sub(r"[*_`~>]+", "", cleaned)
    paragraphs = [
        re.sub(r"\s+", " ", p).strip()
        for p in re.split(r"\r?\n\s*\r?\n", cleaned)
        if re.sub(r"\s+", " ", p).strip()
    ]
    out_parts: list[str] = []
    total = 0
    for para in paragraphs:
        if para.lower().startswith("originally published on"):
            continue
        if out_parts and total + len(para) + 1 > max_chars:
            break
        out_parts.append(para)
        total += len(para) + 1
        if total >= max_chars:
            break
    summary = " ".join(out_parts).strip()
    if len(summary) > max_chars:
        summary = summary[: max_chars - 1].rsplit(" ", 1)[0].rstrip(".,;:") + "…"
    return summary


def _rfc2822_from_date(date_str: str) -> str:
    try:
        dt = datetime.strptime(date_str[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except ValueError:
        dt = datetime(2026, 1, 1, tzinfo=timezone.utc)
    return format_datetime(dt, usegmt=True)


def build_rss_feed(payload: dict[str, object]) -> str:
    posts = payload["posts"]
    latest_date = str(posts[0]["filename"])[:10] if posts else "2026-01-01"
    last_build = _rfc2822_from_date(latest_date)

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        "  <channel>",
        f"    <title>{xml_escape(FEED_TITLE)}</title>",
        f"    <link>{SITE_URL}/blog.html</link>",
        f"    <description>{xml_escape(FEED_DESCRIPTION)}</description>",
        "    <language>en</language>",
        f"    <lastBuildDate>{last_build}</lastBuildDate>",
        f'    <atom:link href="{SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />',
    ]

    for post in posts:
        filename = str(post["filename"])
        raw = str(post["content"])
        meta, body = _parse_frontmatter(raw)
        date_str = str(meta.get("date") or filename[:10])
        fallback_title = Path(filename).stem[11:].replace("-", " ")
        title = str(meta.get("title") or fallback_title)
        excerpt = str(meta.get("excerpt") or "").strip() or _markdown_excerpt(body)
        link = f"{SITE_URL}/blog.html?post={quote(filename)}"
        pub_date = _rfc2822_from_date(date_str)
        tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []

        lines.extend(
            [
                "    <item>",
                f"      <title>{xml_escape(title)}</title>",
                f"      <link>{xml_escape(link)}</link>",
                f'      <guid isPermaLink="true">{xml_escape(link)}</guid>',
                f"      <pubDate>{pub_date}</pubDate>",
                f"      <description>{xml_escape(excerpt)}</description>",
            ]
        )
        for tag in tags:
            lines.append(f"      <category>{xml_escape(str(tag))}</category>")
        lines.append("    </item>")

    lines.extend(["  </channel>", "</rss>", ""])
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate posts.json, sitemap.xml, and feed.xml from _posts/*.md"
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Exit with an error if generated files are missing or out of date.",
    )
    args = parser.parse_args()

    payload = build_payload()
    rendered = serialize_payload(payload)
    sitemap = build_sitemap(payload)
    feed = build_rss_feed(payload)
    post_count = len(payload["posts"])

    if args.check:
        existing = OUTPUT_PATH.read_text(encoding="utf-8") if OUTPUT_PATH.exists() else ""
        existing_sitemap = (
            SITEMAP_PATH.read_text(encoding="utf-8") if SITEMAP_PATH.exists() else ""
        )
        existing_feed = (
            FEED_PATH.read_text(encoding="utf-8") if FEED_PATH.exists() else ""
        )
        errors = []
        if existing != rendered:
            errors.append("posts.json is out of date; run scripts/generate-blog-index.py")
        if existing_sitemap != sitemap:
            errors.append("sitemap.xml is out of date; run scripts/generate-blog-index.py")
        if existing_feed != feed:
            errors.append("feed.xml is out of date; run scripts/generate-blog-index.py")
        if errors:
            raise SystemExit("\n".join(errors))
        print(f"posts.json, sitemap.xml, and feed.xml are up to date ({post_count} posts).")
        return

    OUTPUT_PATH.write_text(rendered, encoding="utf-8", newline="\n")
    SITEMAP_PATH.write_text(sitemap, encoding="utf-8", newline="\n")
    FEED_PATH.write_text(feed, encoding="utf-8", newline="\n")
    print(f"Generated {OUTPUT_PATH.relative_to(ROOT)} ({post_count} posts).")
    print(f"Generated {SITEMAP_PATH.relative_to(ROOT)}.")
    print(f"Generated {FEED_PATH.relative_to(ROOT)}.")


if __name__ == "__main__":
    main()
