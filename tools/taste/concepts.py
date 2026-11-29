"""SigLIP 2 text embeddings for subject concepts (who is pictured, never how it is made), so the taste heads can be
checked for — and kept from — judging subject matter. Same model as tools/siglip/embed.py, local cache only.

Input (stdin): JSON {"concepts": {"name": ["prompt", …], …}}. Output (stdout): JSON {"name": [1152 floats], …},
each the L2-normalised mean of its prompts' text embeddings.

usage: python -I tools/taste/concepts.py < concepts.json > out.json
"""
import json, sys

import torch
from transformers import AutoModel, GemmaTokenizerFast
from transformers.utils import logging as hf_logging

hf_logging.set_verbosity_error()
MODEL = "google/siglip2-so400m-patch14-384"
spec = json.load(sys.stdin)["concepts"]
model = AutoModel.from_pretrained(MODEL, local_files_only=True, dtype=torch.float32).eval()
tok = GemmaTokenizerFast.from_pretrained(MODEL, local_files_only=True)
out = {}
with torch.no_grad():
    for name, prompts in spec.items():
        x = tok(prompts, padding="max_length", max_length=64, truncation=True, return_tensors="pt")
        e = model.get_text_features(**x)
        e = getattr(e, "pooler_output", e)
        e = torch.nn.functional.normalize(e.float(), dim=-1).mean(0)
        out[name] = torch.nn.functional.normalize(e, dim=0).tolist()
json.dump(out, sys.stdout)
