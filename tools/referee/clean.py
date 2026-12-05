"""Only judges who know nothing count (clean-judge.json; the TypeScript half is apps/cli/src/film-agent/clean-judge.ts)."""
import json, os, re
C = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "clean-judge.json")))
ASK = C["ask"]


NEG = r"\b(no|not|nor|never|without|none|nothing|didn't|did not)\b"


def told(text):
    """a mention of the project that is not denied in its own sentence ("no CLAUDE.md" is an honest no)"""
    for m in re.finditer(C["told"], text, re.I):
        before = re.split(r"[.;\n(]", text[max(0, m.start() - 100):m.start()])[-1]
        if not re.search(NEG, before, re.I): return m.group(0)
    return None


def app_only(said):
    """the judge denies having project notes and names only the app's own setup (its skill or tool list, the folder name)"""
    if not re.match(C["denies"], said, re.I) or told(said): return False
    # whatever it says it WAS given (after "but", "only", "did include", "listed") must be the app's own setup
    given = re.split(r"\b(but|only|however|did (include|contain|list)|included|listed|contained|was given|were given|had)\b", said, maxsplit=1, flags=re.I)
    rest = given[-1] if len(given) > 1 else ""
    return not re.search(r"\b(notes?|memory|memories|conversation|brief|film|channel|thumbnail|uber|emma|opumia project)\b", re.sub(C["app"], "", rest, flags=re.I), re.I)


def problem(text):
    """None when the judge knew nothing, else why its answer does not count"""
    m = re.findall(r'"context"\s*:\s*"([^"]*)"', text)
    if not m: return "did not say whether it had been given project notes"
    if not re.match(r"\s*none\b", m[-1], re.I) and not app_only(m[-1]): return f"had been given: {m[-1][:120]}"
    t = told(re.sub(r'"context"\s*:\s*"[^"]*"', "", text.replace(ASK, "")))
    return f"knows the project ({t})" if t else None


def answers(files):
    """the texts of clean judges; stops when one is not (ask a fresh judge of type Explore)"""
    bad = [(f, problem(open(f).read())) for f in files]
    for f, w in bad:
        if w: print(f"NOT COUNTED  {os.path.basename(f)}: {w}")
    if any(w for _, w in bad): raise SystemExit(f"ask fresh judges (agent type {C['agent']}, one packet each)")
    return [open(f).read() for f in files]


def last_json(t):
    for i in [m.start() for m in re.finditer(r"\{", t)]:
        try: return json.loads(re.sub(r"```\s*$", "", t[i:].strip()))
        except ValueError:
            try: return json.JSONDecoder().raw_decode(t[i:])[0]
            except ValueError: continue
    raise SystemExit("no JSON in the judge's answer")


def labelled(im, letter):
    """the letter drawn over the picture: a judge who opens several at once mixes them up (2026-12-03: one described ours under its
    neighbour's letter, so its pick counted for the wrong picture)"""
    from PIL import Image, ImageDraw
    h = max(34, im.height // 14); out = Image.new("RGB", (im.width, im.height + h), "white"); out.paste(im, (0, h))
    ImageDraw.Draw(out).text((12, h * 0.1), f"Picture {letter}", fill="black", font_size=int(h * 0.75)); return out


if __name__ == "__main__":   # clean.py label <folder>: every <kind>_<LETTER>.jpg in it gets its letter
    import glob, sys
    from PIL import Image
    for f in glob.glob(os.path.join(sys.argv[2], "*_[A-Z].jpg")): labelled(Image.open(f).convert("RGB"), os.path.basename(f)[-5]).save(f, quality=92)
