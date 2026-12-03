"""Idea check, before any pixels: our thumbnail concepts written as recipe cards among the channel's own (from the
recipe book), every card rendered by the same template from the same fields, so no writer's style shows. Judges with no
API key (subagents) read the cards blind: which concept is the imitation, and how much they would want to click each.
The script check runs before the paid narration in the same way; a picture is only made for an idea that passed.

  python -I tools/thumb/idea_blind.py build <concepts.json> <out_dir> [--n 5] [--seed N]   → one packet per concept
  python -I tools/thumb/idea_blind.py score <key.json> <answer> …     (answers named concept<N>_….md, one packet each)

Each judge sees ONE packet. A judge given all packets finds ours as "the card that changes from set to set" (all three
did, 2026-12-02: 15 of 15 picks, worthless).

concepts.json: a list of concepts in the recipe fields (idea_type, recognisable, twist_symbol, idea_in_one_line,
title_vs_picture, hero{kind, who_or_what, expression, share_of_frame, position}, logo{present, treatment},
lettering{words, treatment}, world, props, devices, palette) plus "title" (our film's title) and "name".
The channel cards are drawn from its recipes, never one about the same company as ours (its own Uber film is left out).
Pass, per concept: not the first pick of a majority, median probability on it < 50 % (chance 1 in n+1), and the
judges' median click-want for it at least the median of the channel's cards in its packet.
"""
import json, os, random, re, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "referee")); import clean
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

ROOT = os.getcwd()
RECIPES = os.path.join(ROOT, "data", "referee", "magnates-media-thumb-recipes.json")
BRIEF = """You are judging ideas for YouTube documentary thumbnails, described in words (no pictures). Below are {k}
thumbnail concepts, {letters}, each for a different video, each with its video title. {m} of them are real thumbnails
from one channel, described from the finished pictures. One is a new concept written by someone imitating that channel.
1. Which one is the imitation? Judge the IDEA: what it shows, what it makes you feel and want to know, how it plays
   against its title — not the wording (every card is written from the same form).
2. For every card: how much would you want to click this video in a feed, from 1 (scroll past) to 10 (must click)?
Use nothing else — no other file, folder or search. All the cards are in CARDS.md in this folder.

{ask}

End with exactly one JSON object:
{{"context": "none", "pick": "<letter>", "p": {{{pfmt}}}, "click": {{{cfmt}}}, "why": {{"<letter>": ["reason", "..."]}}}}
(p: percentages summing to 100; equal shares mean you cannot tell)
"""


def card(c, title):
    h, l, w = c["hero"], c["logo"], c["lettering"]
    props = ", ".join(c.get("props") or []) or "none"; dev = ", ".join(c.get("devices") or []) or "none"
    return "\n".join([
        f"VIDEO TITLE: {title}",
        f"IDEA: {c['idea_in_one_line']}",
        f"WHAT EVERYONE RECOGNISES: {c['recognisable']}",
        f"THE TWIST, IN THE PICTURE: {c['twist_symbol']}",
        f"WHAT THE PICTURE SAYS THAT THE TITLE DOES NOT: {c['title_vs_picture']}",
        f"HERO: {h['who_or_what']} ({h['kind'].replace('_', ' ')}), {h['expression']}, {h['share_of_frame']}, {h['position']}",
        f"LOGO: {l['treatment'] if l['present'] else 'none'}",
        f"WORDS ON IT: {w['words']} ({w['treatment']})",
        f"WORLD: {c['world']}",
        f"PROPS: {props}",
        f"DEVICES: {dev}",
        f"PALETTE AND LIGHT: {c['palette']}"])


def same_company(r, ours):
    words = {x for x in re.findall(r"[a-z]{4,}", (ours["title"] + " " + ours["recognisable"]).lower())} - {"story", "truth", "dark", "about", "being", "their", "with", "from", "that", "this", "what", "when", "money", "company", "logo"}
    text = (r["title"] + " " + r["recognisable"]).lower()
    return any(w in text for w in words)


def build(cf, out, n, seed):
    R = [r for r in json.load(open(RECIPES))["recipes"] if (r.get("seconds") or 0) >= 300]
    concepts = json.load(open(cf)); rnd = random.Random(seed); keys = {}
    os.makedirs(out, exist_ok=True)
    for ci, c in enumerate(concepts):
        pool = [r for r in R if not same_company(r, c)]
        pick = rnd.sample(pool, n)
        items = [("ours", c, c["title"])] + [("real", r, r["title"]) for r in pick]
        rnd.shuffle(items)
        d = os.path.join(out, f"concept{ci + 1}")
        os.makedirs(d, exist_ok=True)
        letters = "ABCDEFGH"[:len(items)]
        open(os.path.join(d, "CARDS.md"), "w").write("\n\n".join(f"## {L}\n{card(x, t)}" for L, (_, x, t) in zip(letters, items)) + "\n")
        open(os.path.join(d, "JUDGE.md"), "w").write(BRIEF.format(ask=clean.ASK, k=len(items), m=n, letters=", ".join(letters),
            pfmt=", ".join(f'"{L}": n' for L in letters), cfmt=", ".join(f'"{L}": n' for L in letters)))
        keys[f"concept{ci + 1}"] = {"name": c.get("name", f"concept {ci + 1}"), "film": c.get("film"), "ours": letters[[k for k, _, _ in items].index("ours")],
                                    "set": {L: {"kind": k, "title": t} for L, (k, _, t) in zip(letters, items)}}
    kf = out.rstrip("/") + ".key.json"; json.dump(keys, open(kf, "w"), indent=1)
    print(f"{len(concepts)} packets in {out} (each: one concept + {n} of the channel's); key {kf}")


def score(kf, answers):
    """answers: one file per judge per packet, named after its packet (concept3_judge2.md): one judge, one packet"""
    keys = json.load(open(kf)); A = []
    for a in answers:
        pk = re.search(r"(concept\d+)", os.path.basename(a)).group(1)
        A.append({pk: clean.last_json(clean.answers([a])[0])})
    best = []
    for pk, k in keys.items():
        o = k["ours"]; theirs = [L for L in k["set"] if L != o]
        picks = [a[pk]["pick"] for a in A if pk in a]; ps = [float(a[pk]["p"].get(o, 0)) for a in A if pk in a]
        ours_click = float(np.median([a[pk]["click"][o] for a in A if pk in a]))
        their_click = float(np.median([np.median([a[pk]["click"][L] for L in theirs]) for a in A if pk in a]))
        hit = sum(p == o for p in picks); ok = hit * 2 <= len(picks) and np.median(ps) < 50 and ours_click >= their_click
        best.append((ok, ours_click - their_click, -np.median(ps), pk))
        import verdicts
        verdicts.record("idea", ok, {"picked": hit, "judges": len(picks), "median": float(np.median(ps)), "click": ours_click, "theirClick": their_click},
                        concept=k["name"], film=k.get("film"), tells=[t for a in A for t in (a.get(pk, {}).get("why", {}).get(o) or [])], packet=f"{kf}#{pk}")
        print(f"{'PASSED' if ok else 'FAILED'}  {pk} ({k['name']}): {hit} of {len(picks)} picked it, median {np.median(ps):.0f} % on it; click {ours_click:.1f} vs the channel's {their_click:.1f}")
        for a in A:
            for t in (a.get(pk, {}).get("why", {}).get(o) or [])[:3]: print(f"      - {t}")
    ok = [b for b in best if b[0]]
    print(f"best: {max(best)[3]}" + ("" if ok else "  (none passed)"))
    sys.exit(0 if ok else 2)


if __name__ == "__main__":
    a = sys.argv
    if a[1] == "build":
        build(a[2], a[3], int(a[a.index("--n") + 1]) if "--n" in a else 5, int(a[a.index("--seed") + 1]) if "--seed" in a else 7)
    else: score(a[2], a[3:])
