"""The channel's thumbnails as they are made NOW (owner, 2026-12-03). The reference films stop in mid-2023; the style has moved on since
(one big painted hero, saturated, money) and every thumbnail of ours was measured and judged against the old one. Public thumbnails of
its documentaries, newest first, kept on this machine as reference only — never in a film or a thumbnail.
  python -I tools/thumb/refs.py fetch <list.tsv>     id, views, upload time, seconds, title (yt-dlp --flat-playlist): downloads what is missing
  → data/reference-thumbs/MagnatesMedia/<yyyymmdd - title>/thumbnail.jpg, index.json"""
import json, os, re, subprocess, sys, time

ROOT = os.getcwd(); DIR = os.path.join(ROOT, "data", "reference-thumbs", "MagnatesMedia")


def fetch(f):
    out = []; os.makedirs(DIR, exist_ok=True)
    for i, l in enumerate(open(f)):
        p = l.rstrip("\n").split("\t")
        try: vid, views, t, d, title = p[0], int(p[1]), int(p[2]), float(p[3]), p[4]
        except (ValueError, IndexError): continue
        if d < 480 or t < 1609459200 or not re.fullmatch(r"[\w-]{11}", vid): continue
        name = f"{time.strftime('%Y%m%d', time.gmtime(t))} - {re.sub(r'[/:|?*<>]', ' ', title)[:80].strip()}"; dst = os.path.join(DIR, f"{name} [{vid}]"); img = os.path.join(dst, "thumbnail.jpg"); os.makedirs(dst, exist_ok=True)
        if not os.path.exists(img):
            for q in ("maxresdefault", "sddefault", "hqdefault"):
                if subprocess.run(["curl", "-sf", "--max-time", "30", "-o", img, f"https://i.ytimg.com/vi/{vid}/{q}.jpg"]).returncode == 0: break
        if os.path.exists(img): out.append({"id": vid, "title": title, "views": views, "order": i, "year": int(time.strftime("%Y", time.gmtime(t))), "file": os.path.relpath(img, ROOT)})
    json.dump(out, open(os.path.join(DIR, "index.json"), "w"), indent=1, ensure_ascii=False); current_list(); print(len(out), "thumbnails")


def current_list(): json.dump([x for x in index() if x["order"] < OLD_LOOK], open(os.path.join(DIR, "current.json"), "w"), indent=1, ensure_ascii=False)   # the packaging agent's list (exemplars.ts)


# not documentaries made in today's look: two carry the channel's own badge (a giveaway in a blind test), one is about the channel itself
NOT_STYLE = {"3RKU9XBwZro", "KDURb6xfZBY", "aJLdLb9dwAY"}
OLD_LOOK = 51   # from the LEGO film back (2022) the look is the older one: boxed titles, plain logos


def index(): return [x for x in sorted(json.load(open(os.path.join(DIR, "index.json"))), key=lambda x: x["order"]) if x["id"] not in NOT_STYLE]


def current(n=OLD_LOOK):
    """how the channel makes them now, newest first — the one reference every thumbnail tool uses (never the 2021–23 films in Reference/)"""
    r = [os.path.join(ROOT, x["file"]) for x in index() if x["order"] < OLD_LOOK][:n]
    if len(r) < min(n, 30): raise SystemExit("the channel's current thumbnails are missing: data/reference-thumbs (tools/thumb/refs.py fetch)")
    return r


if __name__ == "__main__": fetch(sys.argv[2])
