"""Expression intensity of a face crop: SigLIP 2 (the local model the picture index uses, no download) scores the crop
against intense and calm descriptions; the result is the probability mass on the intense ones (0 calm … 1 intense).
The channel's heroes scream, snarl, sneer or stare wide-eyed; a calm or talking face was a blind-test tell (2026-12-02).

  python -I expression.py crop1.jpg crop2.jpg …   → one JSON line per crop: {"file", "intense"}
"""
import json, sys
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModel, GemmaTokenizerFast

MODEL = "google/siglip2-so400m-patch14-384"
INTENSE = ["a photo of a person screaming with an open mouth", "a photo of a furious, snarling face",
           "a photo of a shocked face with wide eyes", "a photo of a person laughing wildly", "a photo of a greedy sneering face"]
CALM = ["a photo of a calm face", "a photo of a person smiling politely", "a photo of a person talking calmly",
        "a neutral portrait photo", "a photo of a person listening quietly"]

model = AutoModel.from_pretrained(MODEL, local_files_only=True).eval()
# AutoProcessor cannot resolve SigLIP 2's tokenizer on this transformers (2026-12-02: every face read 0.5, the fallback);
# the image processor and the Gemma tokenizer load on their own
proc = AutoImageProcessor.from_pretrained(MODEL, local_files_only=True)
tok = GemmaTokenizerFast.from_pretrained(MODEL, local_files_only=True)
def vec(x):
    """newer transformers return an output object, older a tensor"""
    return x if torch.is_tensor(x) else x.pooler_output


with torch.no_grad():
    t = tok([x.lower() for x in INTENSE + CALM], padding="max_length", max_length=64, return_tensors="pt")
    te = vec(model.get_text_features(**t)); te = te / te.norm(dim=-1, keepdim=True)
    for f in sys.argv[1:]:
        try:
            im = Image.open(f).convert("RGB")
            ie = vec(model.get_image_features(**proc(images=im, return_tensors="pt"))); ie = ie / ie.norm(dim=-1, keepdim=True)
            logits = (ie @ te.T)[0] * model.logit_scale.exp() + model.logit_bias
            p = torch.softmax(logits, 0)
            print(json.dumps({"file": f, "intense": round(float(p[:len(INTENSE)].sum()), 4)}), flush=True)
        except Exception as e:
            print(json.dumps({"file": f, "error": str(e)[:120]}), flush=True)
