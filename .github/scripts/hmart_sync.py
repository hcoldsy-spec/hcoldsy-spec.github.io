#!/usr/bin/env python3
"""H Mart 공식 사이트의 내용을 읽어 앱이 쓰는 hmart/data/<지역>-<언어>.json 으로 저장한다.

- 형식이 바뀌어 읽지 못한 항목은 이전 값을 그대로 두고, 끝에서 오류로 끝난다(깃허브가 메일로 알린다).
- 본문은 HTML이 아니라 [종류, 글] 목록으로만 저장해, 앱이 외부 HTML을 실행할 일이 없다.
"""
import html
import json
import re
import sys
import time
import urllib.parse as up
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "hmart" / "data"
HOSTS = {"bc": "hmart.ca", "vic": "victoria.hmart.ca", "edm": "ab.hmart.ca", "cal": "calgary.hmart.ca"}
LANGS = {"ko": "ko_KR", "en": "en_US", "zh": "zh_CN"}
BOARDS = ("bbs1", "bbs2", "bbs3", "bbs4")
# 이미 읽은 글은 게시판마다 최근 2개만 다시 읽고, 하루 한 번(UTC 0~2시 실행)은 모두 다시 읽어 고친 내용을 반영한다
REFRESH = 10**6 if time.gmtime().tm_hour < 3 else 2
STORE_NAMES = {"Edmonton Southre": "Edmonton South"}  # 사이트 오타
SCREENS = {"flyer": "#/flyer", "branch": "#/stores", "company": "#/about", "customer": "#/service",
           "bakery": "#/promo/bakery", "catering": "#/promo/catering"}  # 사이트 화면 → 앱 화면
POSTS = ThreadPoolExecutor(4)  # 글 읽기 전용. 지역·언어별 작업과 따로 둬야 서로 기다리다 멈추지 않는다


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; hmart-app-sync)"})
    for wait in (2, 6, None):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def link(base, src):
    """hmart.ca 이미지·파일 주소만 https 절대 주소로 바꾼다. 다른 곳은 None."""
    u = up.urlsplit(up.urljoin(base, html.unescape(src).strip()))
    host = (u.hostname or "").removeprefix("www.")
    if u.scheme not in ("http", "https") or not (host == "hmart.ca" or host.endswith(".hmart.ca")):
        return None
    return up.urlunsplit(("https", host, up.quote(u.path, safe="/%@"), up.quote(u.query, safe="=&%"), ""))


def image(base, src):
    """꼭 있어야 하는 그림. 주소가 hmart.ca가 아니면 오류로 알린다(앱은 다른 곳의 그림을 막는다)."""
    url = link(base, src)
    assert url, f"다른 곳의 그림 {src}"
    return url


def text(s):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", s)).split())


class Blocks(HTMLParser):
    """본문 HTML을 [종류, 값] 목록으로 바꾼다. t=큰 제목, h=소제목, lead=안내, q/a=문답, p=글, img=그림."""

    BREAK = {"p", "div", "br", "tr", "td", "th", "li", "ul", "ol", "table", "hr", "h1", "h2", "h3", "h4", "h5", "h6"}
    VOID = {"br", "img", "hr", "input", "meta", "link", "col", "wbr"}
    ICONS = {"q.jpg": "q", "a.jpg": "a", "c_title.jpg": "h", "title_arrow.gif": "lead"}

    def __init__(self, base):
        super().__init__(convert_charrefs=True)
        self.base, self.out, self.buf, self.stack = base, [], [], []
        self.kind, self.gap, self.skip = None, False, 0

    def flush(self):
        words = " ".join("".join(t for t, _ in self.buf).split())
        bold = all(b for t, b in self.buf if t.strip())
        self.buf = []
        if not words:
            return False
        kind = self.kind or ("h" if bold else "p")
        last = self.out[-1] if self.out else None
        if last and kind == "p" and not self.kind and ((last[0] == "p" and not self.gap) or last[0] == "a"):
            last[1] += "\n" + words
        else:
            self.out.append([kind, words])
        self.kind, self.gap = None, False
        return True

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("style", "script"):
            self.skip += 1
        if tag in self.BREAK:
            had = self.flush()
            if tag == "p" or (tag == "br" and not had):
                self.gap = True
        if tag == "img":
            name = (a.get("src") or "").rsplit("/", 1)[-1]
            if name in self.ICONS:
                self.flush()
                self.kind = self.ICONS[name]
            elif m := re.match(r"ptitle_(\d+)_", name):
                self.flush()
                self.out.append(["t", m[1]])
            elif url := link(self.base, a.get("src") or ""):
                self.flush()
                self.out.append(["img", url])
        if tag not in self.VOID:
            style = (a.get("style") or "").replace(" ", "").lower()
            if "c_div_title" in (a.get("class") or ""):
                self.kind = "h"
            self.stack.append((tag, tag in ("b", "strong") or "font-weight:bold" in style))

    def handle_endtag(self, tag):
        if tag in ("style", "script"):
            self.skip = max(0, self.skip - 1)
        if tag in self.BREAK:
            self.flush()
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        if not self.skip:
            self.buf.append((data, any(b for _, b in self.stack)))


def blocks(base, src):
    p = Blocks(base)
    p.feed(src)
    p.close()
    p.flush()
    return p.out


def body(page):
    """모바일 페이지에서 메뉴와 꼬리말을 뺀 본문."""
    return re.search(r"page area start -+>(.*)<!-+ page area end", page, re.S)[1]


def find(pattern, src):
    return re.search(pattern, src, re.S)[1]


def target(base, href):  # 배너에 걸린 링크: 사이트 안의 화면은 앱 화면으로, 그 밖의 주소는 그대로
    u = up.urlsplit(up.urljoin(base, html.unescape(href).strip()))
    q = dict(up.parse_qsl(u.query))
    return SCREENS.get(q.get("pn") or q.get("type")) or (up.urlunsplit(u) if u.scheme in ("http", "https") else "")


def read_main(base, page):
    slides = [{"src": image(base, x), "href": target(base, a) if a else ""} for a, x in
              re.findall(r'carousel-item[^>]*>\s*(?:<a [^>]*?href="([^"]*)"[^>]*>)?\s*<img src="([^"]+)', page)]
    banners = {k: image(base, x) for k, x in re.findall(r'type=(flyer|bakery|catering)"><img src="([^"]+)', page)}
    assert slides and len(banners) == 3, "첫 화면 배너"
    return {"slides": slides, "banners": banners}


def read_flyer(base, page):
    b = body(page)
    intro = blocks(base, find(r'flyer-intro-body">(.*?)</div>\s*</section>', b)) if "flyer-intro-body" in b else []
    title = re.search(r'flyer-intro-title">(.*?)</h2>', b, re.S)
    pdf = re.search(r'href="([^"]+\.pdf)"', b)
    pages = [{"src": image(base, a), "thumb": image(base, t), **({"w": int(w), "h": int(h)} if w else {})} for a, t, w, h in
             re.findall(r'<a href="([^"]+)" data-fancybox="flyer"[^>]*>\s*<img src="([^"]+)"(?:\s*width="(\d+)" height="(\d+)")?', b)]
    if "FLYER_CONFIG" in b:
        s = b[b.index("[", b.index("pages:")):]
        pages = [{"src": image(base, x["src"]), "thumb": image(base, x["thumb"])} for x in json.JSONDecoder().raw_decode(s)[0]]
    for p in pages:  # 400px 축소본은 휴대폰에서 흐려 보여, 공식 사이트처럼 원본을 쓴다
        if "_400x0" in p["thumb"]:
            p["thumb"] = p["src"]
    assert pages or "flyer-empty" in b, "전단"
    return {"title": text(title[1]) if title else "", "intro": intro,
            "pdf": link(base, pdf[1]) if pdf else None, "pages": pages}


def read_stores(base, page):
    stores = []
    for item in page.split('<div class="accordion-item">')[1:]:
        rows = {text(k): text(v) for k, v in re.findall(r"<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>", item, re.S)}
        phones = [[*(["", p] if ":" not in p else p.split(":", 1))] for p in re.split(r"\s*,\s*", rows["Phone"])]
        if rows.get("China Phone"):
            phones.append(["中文", rows["China Phone"]])
        name = text(find(r"<button[^>]*>(.*?)</button>", item))
        stores.append({"name": STORE_NAMES.get(name, name), "map": link(base, find(r'<img src="([^"]+)', item)),
                       "address": re.sub(r"\s*,\s*", ", ", rows["Address"]), "phones": phones, "hours": rows["Open Hours"]})
    assert stores, "매장"
    return stores


def read_page(base, page, least):
    b = blocks(base, body(page))
    assert len(b) >= least, "본문"
    return b


def read_popups(host):
    base = f"https://{host}/"
    out = []
    page = get(base + "index.php?pn=main")
    for n, src in re.findall(r'pn=popup&(?:amp;)?wr_id=(\d+)"><img src="([^"]+)', page):
        detail = get(f"{base}index.php?pn=popup&wr_id={n}")
        imgs = [link(base, x) for x in re.findall(r'<img src="([^"]*/data/editor/[^"]+)', detail)]
        out.append({"id": int(n), "img": image(base, src), "blocks": [["img", x] for x in imgs if x]})
    return out


def read_board(host, lang, board, old):
    base = f"https://{host}/m/"
    q = f"{base}main.php?lang={lang}&bo_table={board}_{lang}"
    page = body(get(q + "&type=board-list"))
    name = text(find(r'class="card-header">(.*?)</div>', page))
    known = {p["id"]: p for p in old.get("posts", [])}
    posts = [(int(i), text(t)) for i, t in re.findall(r'type=board&[^"]*wr_id=(\d+)">(.*?)</a>', page, re.S)]
    posts = [(i, t) for i, t in posts if t]  # 제목 없는 글은 시험용 글이라 뺀다

    def post(n, i, t):
        if n >= REFRESH and i in known:
            return {**known[i], "title": t}
        p = body(get(f"{q}&type=board&wr_id={i}"))
        return {"id": i, "title": t, "blocks": blocks(base, find(r'wrContent">(.*?)<div class="text-end', p))}

    return {"name": name, "posts": list(POSTS.map(lambda x: post(x[0], *x[1]), enumerate(posts)))}


def sync(region, lang):
    host, code = HOSTS[region], LANGS[lang]
    base = f"https://{host}/m/"
    path = OUT / f"{region}-{lang}.json"
    old = json.loads(path.read_text("utf-8")) if path.exists() else {}
    page = lambda t: get(f"{base}main.php?lang={code}&type={t}")
    jobs = {
        "main": lambda: read_main(base, get(f"{base}main.php?lang={code}")),
        "flyer": lambda: read_flyer(base, page("flyer")),
        "stores": lambda: read_stores(base, page("branch")),
        "company": lambda: read_page(base, page("company"), 2),
        "customer": lambda: read_page(base, page("customer"), 15),
        "bakery": lambda: read_page(base, page("bakery"), 0),
        "catering": lambda: read_page(base, page("catering"), 0),
        "popups": lambda: read_popups(host),
        **{b: (lambda b=b: read_board(host, code, b, old.get(b, {}))) for b in BOARDS},
    }
    new, errors = {}, []
    for key, job in jobs.items():
        try:
            new[key] = job()
        except Exception as e:  # 한 항목이 실패해도 나머지는 갱신한다
            errors.append(f"{region}-{lang} {key}: {type(e).__name__} {e}")
            if key in old:
                new[key] = old[key]
    if new != old:
        path.write_text(json.dumps(new, ensure_ascii=False, indent=1) + "\n", "utf-8")
    return errors, new != old


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    pairs = [(r, l) for r in HOSTS for l in LANGS]
    with ThreadPoolExecutor(4) as ex:  # 사이트에 부담을 주지 않을 만큼만 동시에
        results = list(ex.map(lambda p: sync(*p), pairs))
    for (r, l), (errors, changed) in zip(pairs, results):
        print(f"{r}-{l}: {'바뀜' if changed else '그대로'}")
        for e in errors:
            print(f"::error::{e}")
    return 1 if any(e for e, _ in results) else 0


if __name__ == "__main__":
    sys.exit(main())
