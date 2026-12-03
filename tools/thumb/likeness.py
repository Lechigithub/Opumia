# Likeness check for generated packaging (owner, 2026-11-29): is the largest face in each test image the same person
# as the reference frames? FaceNet (InceptionResnetV1, VGGFace2) embeddings; cosine similarity to the mean of the
# reference faces. The bar is 0.75 (packages/agents/src/thumb-generate.ts). From the owner's test
# (out/ai-thumb-test/likeness.py): the person's own frames 0.87-0.95, other women -0.02-0.16.
#   likeness.py [--json] --ref a.png b.png ... --test x.jpg y.jpg ...
# Needs facenet-pytorch (and torchvision). It pins its own torch version, so it lives in its own venv
# (OPUMIA_FACE_PY), not the project's. Without it: {"ok": false, ...} and every caller fails closed.
import json
import sys

args = sys.argv[1:]
as_json = "--json" in args
args = [a for a in args if a != "--json"]


def fail(why):
    if as_json:
        print(json.dumps({"ok": False, "error": why}))
    else:
        print(f"likeness: {why}", file=sys.stderr)
    sys.exit(0 if as_json else 1)


if "--ref" not in args or "--test" not in args:
    fail("usage: likeness.py [--json] --ref a.png ... --test x.jpg ...")
ref = args[args.index("--ref") + 1: args.index("--test")]
test = args[args.index("--test") + 1:]
try:
    import torch
    from PIL import Image
    from facenet_pytorch import MTCNN, InceptionResnetV1
except Exception as e:  # noqa: BLE001
    fail(f"facenet-pytorch is not installed in this interpreter ({type(e).__name__})")

mtcnn = MTCNN(image_size=160, margin=20, keep_all=True, post_process=True)
net = InceptionResnetV1(pretrained="vggface2").eval()


def emb(p):
    im = Image.open(p).convert("RGB")
    if max(im.size) > 1600:
        im.thumbnail((1600, 1600))
    boxes, _ = mtcnn.detect(im)
    if boxes is None:
        return None, 0
    faces = mtcnn(im)
    areas = [(b[2] - b[0]) * (b[3] - b[1]) for b in boxes]
    i = max(range(len(areas)), key=lambda k: areas[k])
    with torch.no_grad():
        e = net(faces[i:i + 1])[0]
    return e / e.norm(), len(boxes)


refs = [e for e, _ in (emb(p) for p in ref) if e is not None]
if not refs:
    fail("no face found in the reference frames")
R = torch.stack(refs).mean(0)
R = R / R.norm()
results = []
for p in test:
    e, n = emb(p)
    results.append({"file": p, "score": None if e is None else round(float(e @ R), 4), "faces": n})
if as_json:
    print(json.dumps({"ok": True, "refs": len(refs), "results": results}))
else:
    print(f"reference: {len(refs)} faces")
    for r in results:
        print(f"{'-' if r['score'] is None else format(r['score'], '.3f')}  faces={r['faces']}  {r['file'].split('/')[-1]}")
