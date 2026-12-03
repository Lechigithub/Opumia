"""What a stretch of told story is made of, the same for a channel's transcript and for our script (lower case, no
punctuation: a transcriber gives nothing else). Used by story_grip.py, which learned from YouTube's "most replayed" graphs which
of it viewers come back to. Local models only (all-MiniLM-L6-v2; Qwen3-VL-2B as a plain language model), nothing is sent out."""
import os, re
import numpy as np
os.environ.setdefault("HF_HUB_OFFLINE", "1")

WIN = 70          # words either side of nothing: about 22 s of telling
_m = {}
LEX = {"people": "he she him her his hers himself herself man woman boy girl son daughter father mother wife husband brother sister friend partner founder boss ceo driver",
       "turns": "but until then instead suddenly however yet except unfortunately despite although",
       "causes": "so because therefore meant means led caused why",
       "loss": "died dead death killed lost lose losing fear failed failure collapse collapsed bankrupt crime fraud scam arrested prison illegal secret dark worst disaster crisis destroyed war murder attack poison threat scandal angry hate lie lied lies fired sued",
       "desire": "won win success rich billion billionaire dream love loved wanted want famous first best genius",
       "you": "you your you're yourself", "we": "we our us we're",
       "explains": "means called basically essentially example type known system process market industry percent average actually",
       "time": "later years eventually finally soon after before meanwhile today day night morning",
       "talk": "said told asked says replied called", "negation": "not never nothing nobody no didn't wasn't couldn't wouldn't"}
LEX = {k: set(v.split()) for k, v in LEX.items()}
NAMES = list(LEX) + ["numbers", "word length", "variety", "surprise", "surprise peaks", "surprise change", "new ground"]


def norm(text): return [w for w in re.sub(r"[^a-z0-9$%'£€ ]+", " ", text.lower().replace("’", "'")).split() if w]


def surprise(words):
    """how unexpected each word is to a language model that has heard the story so far (bits)"""
    import torch
    if "lm" not in _m:
        from transformers import AutoTokenizer, Qwen3VLForConditionalGeneration as Q
        _m["tk"] = AutoTokenizer.from_pretrained("Qwen/Qwen3-VL-2B-Instruct", local_files_only=True)
        _m["lm"] = Q.from_pretrained("Qwen/Qwen3-VL-2B-Instruct", local_files_only=True, dtype=torch.float16, attn_implementation="eager").to("mps" if torch.backends.mps.is_available() else "cpu").eval()
    tk, lm = _m["tk"], _m["lm"]; ids, owner = [], []
    for i, w in enumerate(words):
        t = tk.encode((" " if i else "") + w, add_special_tokens=False); ids += t; owner += [i] * len(t)
    out = np.zeros(len(words)); n, C, ST = len(ids), 1024, 640
    for a in range(0, max(1, n - (C - ST)), ST):
        x = torch.tensor([ids[a:a + C]], device=lm.device)
        if x.shape[1] < 2: break
        with torch.no_grad(): lp = torch.log_softmax(lm(input_ids=x).logits[0, :-1].float(), -1).gather(1, x[0, 1:, None])[:, 0].cpu().numpy()
        for k, v in enumerate(lp):
            p = a + k + 1
            if a == 0 or k >= C - ST - 1: out[owner[p]] -= v / np.log(2)
    return out


def connected(words, full, n=40):
    """how much each 40 words owe to the story before them: their surprise read cold, less their surprise in the story (bits a
    word). A story with its sentences shuffled reads MORE surprising than the real one; it is this that falls (1.2 against the
    channel's 1.7–2.4): surprise counts only where the story earned it"""
    out = []
    for a in range(0, len(words), n):
        w = words[a:a + n]
        if len(w) < n // 2: break
        out.append(float((surprise(w)[3:] - full[a + 3 : a + len(w)]).mean()))
    return np.array(out)


def meaning(chunks):
    import torch
    if "em" not in _m:
        from transformers import AutoModel, AutoTokenizer
        _m["et"] = AutoTokenizer.from_pretrained("sentence-transformers/all-MiniLM-L6-v2", local_files_only=True); _m["em"] = AutoModel.from_pretrained("sentence-transformers/all-MiniLM-L6-v2", local_files_only=True).eval()
    E = []
    for i in range(0, len(chunks), 64):
        t = _m["et"](chunks[i:i + 64], padding=True, truncation=True, max_length=160, return_tensors="pt")
        with torch.no_grad(): h = _m["em"](**t).last_hidden_state
        k = t["attention_mask"][..., None]; e = (h * k).sum(1) / k.sum(1); E.append(torch.nn.functional.normalize(e, dim=1).numpy())
    return np.concatenate(E)


def features(words, centres, s=None):
    """words: the story's words; centres: word positions → (features by NAMES, meaning vectors)"""
    s = surprise(words) if s is None else s; spans = [(max(0, int(c) - WIN // 2), min(len(words), int(c) + WIN // 2)) for c in centres]
    E = meaning([" ".join(words[a:b]) or "." for a, b in spans]); X = []
    for k, (a, b) in enumerate(spans):
        w = words[a:b]; n = max(1, len(w)); v = s[a:b] if b > a else np.zeros(1); before = s[max(0, a - WIN):a]
        past = E[max(0, k - 8):max(0, k - 1)]
        X.append([sum(x in L for x in w) / n * 100 for L in LEX.values()] + [sum(any(c.isdigit() for c in x) for x in w) / n * 100, float(np.mean([len(x) for x in w] or [0])), len(set(w)) / n,
                  float(v.mean()), float(np.percentile(v, 90)), float(v.mean() - (before.mean() if len(before) > 20 else v.mean())), float(1 - (past @ E[k]).max()) if len(past) else 0.3])
    return np.array(X), E
