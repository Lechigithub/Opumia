"""Only judges who know nothing count (clean-judge.json; the TypeScript half is apps/cli/src/film-agent/clean-judge.ts)."""
import json, os, re
C = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "clean-judge.json")))
ASK = C["ask"]


def problem(text):
    """None when the judge knew nothing, else why its answer does not count"""
    m = re.findall(r'"context"\s*:\s*"([^"]*)"', text)
    if not m: return "did not say whether it had been given project notes"
    if not re.match(r"\s*none\b", m[-1], re.I): return f"had been given: {m[-1][:120]}"
    t = re.search(C["told"], re.sub(r'"context"\s*:\s*"[^"]*"', "", text.replace(ASK, "")), re.I)   # "none (no CLAUDE.md …)" is an honest no
    return f"knows the project ({t.group(0)})" if t else None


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
