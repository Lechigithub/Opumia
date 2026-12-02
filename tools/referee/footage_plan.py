"""The footage plan of a hand film's src/Film.tsx — exact, from the source, no render (owner, 2026-12-01: "errors caught
very fast and always at a cheaper stage"): every shot states its clip, where in the clip it starts and how long it runs.
Fails on: one moment of a clip shown again within 60 s (hand Uber's dashcam jumped back 1.2 s at "it didn't end very
well for him"), a clip too short for its shot at its intended speed (it would stutter or punch in on itself), a clip
with no length on record (it would freeze on its last frame). The pixel replay measure cannot see these on static
footage (the channel's own films read 0.2–5.2 s a minute), so the plan is the check.
  python -I tools/referee/footage_plan.py <job> [--json]"""
import re, json, sys, os
job = next(a for a in sys.argv[1:] if not a.startswith("--"))
s = open(os.path.join(job, "src/Film.tsx")).read(); durs = json.load(open(os.path.join(job, "src/durs.json")))
uses, slow, noLen = [], [], []
for m in re.finditer(r'<S a=\{([\d.]+)\} b=\{([\d.]+)\}[^>]*>(.*)', s):
    a, b, body = float(m.group(1)), float(m.group(2)), m.group(3)
    for v in re.finditer(r'(?:V\("([^"]+)"(?:, \{([^}]*)\})?|<Telly src="v/([^"]+)\.mp4" trim=\{([\d.]+)\})', body):
        src = v.group(1) or v.group(3); o = v.group(2) or ""
        tr = float(v.group(4)) if v.group(3) else float((re.search(r'trim: ([\d.]+)', o) or [0, 0])[1])
        L = durs.get("v/" + src + ".mp4")
        if L is None: noLen.append((a, src)); continue
        rate = float((re.search(r'rate: ([\d.]+)', o) or [0, 1])[1]); d = b - a; fit = min(rate, (L - tr - 0.06) / d)
        if fit < 0.85 and fit < rate - 0.01: slow.append((a, src, round(fit, 2)))  # a deliberate slow rate is the shot's own  # the film's Vid punches in instead of slowing below 0.85×
        uses.append((a, b, src, tr, round(min(L, tr + d * max(fit, 0.85)), 2)))
rep = []
for i, u in enumerate(uses):
    for w in uses[i + 1:]:
        if w[0] - u[1] > 60: break
        if w[2] == u[2] and w[3] < u[4] and u[3] < w[4]: rep.append((u[0], w[0], u[2], f"{u[3]}–{u[4]} vs {w[3]}–{w[4]} s of the clip"))
ok = not rep and not noLen and not slow
if "--json" in sys.argv: print(json.dumps({"pass": ok, "uses": len(uses), "replays": rep[:8], "short": slow[:8], "no_length": noLen[:8]}))
else:
    print(f"{'PASS' if ok else 'FAIL'} footage plan: {len(uses)} uses; replays within 60 s: {len(rep)}; clips too short for their shot: {len(slow)}; no length on record: {len(noLen)}")
    for r in rep: print("  replay", r)
    for r in noLen: print("  no length", r)
    for r in slow: print("  too short", r)
sys.exit(2 if rep or noLen or slow else 0)
