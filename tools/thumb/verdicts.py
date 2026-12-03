"""Every thumbnail verdict is data (owner, 2026-12-02: "best in class self-improvement"). Each judged picture or concept
is appended to data/thumbs/verdicts.jsonl by the scorer that judged it — blind test, quality judge, idea check, crafts
check, likeness — with its numbers and the judges' tells. From that store:

  python -I tools/thumb/verdicts.py misses           pictures that passed every automated check and failed the blind
                                                     test: each must be explained in data/thumbs/misses.json by the
                                                     measure (or case) that now catches it — the regression suite fails
                                                     on an unexplained one (as `film-tools predict-miss` does for films)
  python -I tools/thumb/verdicts.py explain <sha> --check <measure> --why "…"   (the measure must catch it without
                                                     having been trained on it)
  python -I tools/thumb/verdicts.py tells             the judges' tells grouped by kind, most frequent first: the queue of
                                                     crafts that still need a measure
  python -I tools/thumb/verdicts.py labels           pictures with a blind verdict (picked out / passed) for calibration
  python -I tools/thumb/verdicts.py benchmark        per film: ideas checked, pictures judged, blind tests to the first
                                                     pass, first-draft pass, spend → data/thumbs/benchmarks.json
"""
import datetime, hashlib, json, os, re, sys
from collections import Counter

ROOT = os.getcwd()
DIR = os.environ.get("OPUMIA_THUMBS_DIR") or os.path.join(ROOT, "data", "thumbs")
STORE = os.path.join(DIR, "verdicts.jsonl")
MISSES = os.path.join(DIR, "misses.json")

# tells → kinds (first match wins); a kind is the craft a measure must learn
KINDS = [
    ("photoreal_ai_smooth", r"photoreal|ai[- ]?(look|smooth|render|portrait)|smooth (render|finish|face|skin)|clean (ai|render)|generated|render finish|no painterly|less painterly|plastic"),
    ("pasted_cutout", r"cut[- ]?out|pasted|placed|collage|composit|sticker|floating|layer"),
    ("lettering", r"letter|wordmark|typed|font|\btext\b|\btitle\b|caption|boxed"),
    ("halo_edges", r"halo|glow outline|rim|edge|fringe|over-?sharpen"),
    ("generic_fire_or_props", r"generic|stock|cliche|cliché|token|add-?on|added|second idea"),
    ("idea_designed", r"designed|tidy|neat|metaphor|clever|didactic|explain|brief"),
    ("expression_pose", r"expression|calm|talking|pose|conference|mic"),
    ("hands", r"hand|finger|fist"),
    ("colour_grade", r"colour|color|grade|palette|teal|orange"),
]


def sha(path):
    return hashlib.sha1(open(path, "rb").read()).hexdigest()[:16]


def record(gate, passed, numbers, file=None, concept=None, film=None, tells=(), packet=None):
    """append one verdict; file = the picture judged (its content hash keys it), concept = a concept's name for ideas"""
    os.makedirs(DIR, exist_ok=True)
    row = {"at": datetime.datetime.now().isoformat(timespec="seconds"), "gate": gate, "passed": bool(passed), "numbers": numbers,
           "file": os.path.relpath(file, ROOT) if file else None, "sha": sha(file) if file and os.path.exists(file) else None,
           "concept": concept, "film": film or (re.search(r"out/([^/]+)/", os.path.abspath(file) + "/").group(1) if file and "/out/" in os.path.abspath(file) else None),
           "tells": list(tells), "packet": packet}
    with open(STORE, "a") as f: f.write(json.dumps(row) + "\n")
    return row


def rows():
    return [json.loads(l) for l in open(STORE)] if os.path.exists(STORE) else []


def kind_of(t):
    t = t.lower()
    for k, rx in KINDS:
        if re.search(rx, t): return k
    return "other"


def misses():
    by = {}
    for r in rows():
        if r["sha"]: by.setdefault(r["sha"], []).append(r)
    explained = json.load(open(MISSES)) if os.path.exists(MISSES) else {}
    out = []
    for s, rs in by.items():
        last = {}
        for r in rs: last[r["gate"]] = r
        # only judges who knew nothing count (2026-12-03); crafts must have run and passed; likeness only where it applies (a picture with no real person has none)
        # one pass of the crafts check is enough: a later refit fails the pictures it was trained on, which explains nothing
        # (hand Uber's v8: 0.28 under the bar in-sample, 0.81 far over it with the film held out)
        crafts = any(r["gate"] == "crafts" and r["passed"] for r in rs)
        if "blind" in last and last["blind"]["numbers"].get("clean") and not last["blind"]["passed"] and crafts and ("likeness" not in last or last["likeness"]["passed"]):
            out.append((s, last["blind"]["file"], s in explained))
    return out, explained


def main():
    a = sys.argv
    if a[1] == "misses":
        out, ex = misses()
        for s, f, ok in out: print(f"{'explained' if ok else 'UNEXPLAINED'}  {s}  {f}{'  — ' + ex[s]['check'] + ': ' + ex[s]['why'] if ok else ''}")
        bad = [x for x in out if not x[2]]
        print(f"{len(out)} miss(es), {len(bad)} unexplained")
        sys.exit(2 if bad else 0)
    if a[1] == "explain":
        ex = json.load(open(MISSES)) if os.path.exists(MISSES) else {}
        ex[a[2]] = {"check": a[a.index("--check") + 1], "why": a[a.index("--why") + 1], "at": datetime.date.today().isoformat()}
        os.makedirs(DIR, exist_ok=True); tmp = MISSES + ".tmp"; json.dump(ex, open(tmp, "w"), indent=1); os.replace(tmp, MISSES)
        print(f"explained {a[2]}")
    if a[1] == "tells":
        c = Counter(); ex = {}
        for r in rows():
            if r["passed"] or r["gate"] not in ("blind", "quality", "idea"): continue   # judges' tells only
            for t in r["tells"]:
                k = kind_of(t); c[k] += 1; ex.setdefault(k, t)
        for k, n in c.most_common(): print(f"  {n:3d}  {k:24s}  e.g. {ex[k][:90]}")
    if a[1] == "benchmark":
        films = {}
        for r in rows():
            f = films.setdefault(r["film"] or "?", {"ideas": 0, "ideasPassed": 0, "pictures": set(), "blind": [], "quality": []})
            if r["gate"] == "idea": f["ideas"] += 1; f["ideasPassed"] += r["passed"]
            if r["sha"]: f["pictures"].add(r["sha"])
            if r["gate"] == "blind": f["blind"].append(r["passed"])
            if r["gate"] == "quality": f["quality"].append(r["passed"])
        spend = {}
        P = os.path.join(DIR, "prompts.jsonl")
        for l in (open(P) if os.path.exists(P) else []):
            j = json.loads(l); sp = spend.setdefault(j.get("film") or "?", {"usd": 0.0, "credits": 0.0, "generations": 0})
            sp["usd"] += j.get("usd") or 0; sp["credits"] += j.get("credits") or 0; sp["generations"] += 1
        out = {}
        for k, f in films.items():
            first = next((i + 1 for i, x in enumerate(f["blind"]) if x), None)
            out[k] = {"ideasChecked": f["ideas"], "ideasPassed": f["ideasPassed"], "picturesJudged": len(f["pictures"]), "blindTests": len(f["blind"]),
                      "blindTestsToFirstPass": first, "firstBlindPassed": bool(f["blind"][:1] == [True]), "qualityPassed": sum(f["quality"]), "spend": spend.get(k)}
            print(f"  {k:22s} ideas {f['ideas']} ({f['ideasPassed']} passed), pictures judged {len(f['pictures'])}, blind tests {len(f['blind'])}, "
                  f"first pass at test {first or '—'}, quality passed {sum(f['quality'])}/{len(f['quality'])}, spend {spend.get(k) or '—'}")
        os.makedirs(DIR, exist_ok=True); tmp = os.path.join(DIR, "benchmarks.json.tmp"); json.dump(out, open(tmp, "w"), indent=1); os.replace(tmp, os.path.join(DIR, "benchmarks.json"))
    if a[1] == "labels":
        for r in rows():
            if r["gate"] == "blind" and r["file"]: print(f"{'passed' if r['passed'] else 'picked'}  {r['numbers'].get('median')}  {r['file']}")


if __name__ == "__main__":
    main()
