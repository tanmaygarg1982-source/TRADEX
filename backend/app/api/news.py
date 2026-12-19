"""Read fixed public RSS feeds and score headlines with VADER."""
from html import unescape
import re
from urllib.parse import urlparse

import feedparser
import httpx
from cachetools import TTLCache
from fastapi import APIRouter
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

router = APIRouter(tags=["News"])
_cache = TTLCache(maxsize=1, ttl=300)
_analyzer = SentimentIntensityAnalyzer()
_FEED = "https://news.google.com/rss/search?q=Indian+stock+market&hl=en-IN&gl=IN&ceid=IN:en"
_SAMPLE = [
    ("Understanding market breadth in Indian equities", "Markets"),
    ("Technology shares and the changing earnings outlook", "Technology"),
    ("Investors track inflation and central bank policy", "Economy"),
]


def clean(text: str) -> str:
    return unescape(re.sub(r"<[^>]+>", "", text)).strip()[:240]


@router.get("/news")
def news():
    if "news" in _cache:
        return _cache["news"]
    items = []
    try:
        response = httpx.get(_FEED, timeout=5, follow_redirects=True)
        response.raise_for_status()
        feed = feedparser.parse(response.content)
        for entry in feed.entries[:24]:
            title = clean(entry.get("title", ""))
            link = entry.get("link", "")
            if not title or urlparse(link).scheme != "https":
                continue
            items.append({"title": title, "link": link, "published": entry.get("published", ""),
                          "source": "Google News RSS", "sentiment": _analyzer.polarity_scores(title)["compound"]})
    except (httpx.HTTPError, ValueError):
        pass
    if not items:
        items = [{"title": title, "link": "", "published": "", "source": source,
                  "sentiment": _analyzer.polarity_scores(title)["compound"]} for title, source in _SAMPLE]
        result = {"source": "Demo data", "items": items}
    else:
        result = {"source": "RSS", "items": items}
    _cache["news"] = result
    return result

