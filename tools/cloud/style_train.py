"""Teaches an open image editor (Qwen-Image-Edit 2511, Apache 2.0) the channel's finish, on Modal. Pairs: tools/thumb/style_set.py.
  npx tsx apps/cli/src/dev/style-train.ts fetch            the model into our private volume (no GPU)
                                          plain [n]        the finish taken off the thumbnails (n = only the first n, to look at) → data/thumb-style/plain/
                                          train            the lesson, on 4 GPUs at once → the volume
                                          edit <jobs.json> <out>   plain pictures made from real photos, for a thumbnail
                                          apply <dir> <out> [strength]   the learned finish put on every picture in <dir>
Spend: every step's GPUs × its own time limit is what it can cost at the very most; a step is refused when that would pass what is left of
STYLE_MAX_USD ($15, owner 2026-12-03) or the month's $30 (modal_render.py's ledger and bill). The limit kills the container, so it cannot run over."""
import glob, io, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import modal_render as M
ROOT = os.getcwd(); SET = os.path.join(ROOT, "data", "thumb-style"); CAP = float(os.environ.get("STYLE_MAX_USD", "15"))
USD_H100_S = 0.00125   # Modal's H100 second with its CPU and memory
VOL = "opumia-style"; STEPS = {"fetch": (0, 1, 2400), "plain": (1, 4, 1200), "train": (4, 1, 1800), "apply": (1, 1, 900), "edit": (1, 1, 900)}   # GPUs a container, containers, seconds
say = M.say


def guard(step, n=None):
    g, c, t = STEPS[step]; c = min(c, n or c); worst = max(g, .1) * c * t * USD_H100_S; L = M.ledger()
    style = sum(r.get("usd", 0) for r in L["runs"] if r.get("job") == "style-train"); month = M.month_spent(L, M.billed())
    say(event="estimate", step=step, at_most_usd=round(worst, 2), style_spent_usd=round(style, 2), month_spent_usd=round(month, 2))
    if style + worst > CAP: sys.exit(f"refused: ${style:.2f} spent + at most ${worst:.2f} would pass ${CAP:.0f}")
    if month + worst > M.MONTHLY_USD: sys.exit(f"refused: the month's ${M.MONTHLY_USD:.0f} would be passed")
    run = f"style-{step}-{int(time.time())}"; M.record(run, job="style-train", step=step, usd=round(worst, 3), state="running"); return run


def main():
    import modal
    step = sys.argv[1]; vol = modal.Volume.from_name(VOL, create_if_missing=True); meta = json.load(open(os.path.join(SET, "set.json")))
    image = (modal.Image.debian_slim(python_version="3.11").apt_install("git", "libgl1", "libglib2.0-0")
             .run_commands("git clone --depth 1 https://github.com/modelscope/DiffSynth-Studio /ds && cd /ds && pip install -e . && pip install accelerate 'huggingface_hub[hf_transfer]' peft")
             .env({"HF_HUB_ENABLE_HF_TRANSFER": "1", "DIFFSYNTH_MODEL_BASE_PATH": "/vol/models", "DIFFSYNTH_SKIP_DOWNLOAD": "true", "TOKENIZERS_PARALLELISM": "false"}))
    app = modal.App("opumia-style"); fn = lambda s, **k: app.function(image=image, volumes={"/vol": vol}, serialized=True, retries=0, timeout=STEPS[s][2], scaledown_window=2, **k)

    @fn("fetch", cpu=8, memory=16384)
    def fetch():
        from huggingface_hub import snapshot_download as d
        for m, p in (("Qwen/Qwen-Image-Edit-2511", ["transformer/*"]), ("Qwen/Qwen-Image", ["text_encoder/*", "vae/*", "tokenizer/*"]), ("Qwen/Qwen-Image-Edit", ["processor/*"])):
            d(m, allow_patterns=p, local_dir=f"/vol/models/{m}")
        import os; vol.commit(); return sum(os.path.getsize(os.path.join(a, f)) for a, _, fs in os.walk("/vol/models") for f in fs) / 1e9

    def run_pipe(jobs, prompt, lora=None, strength=1.0, steps=30):
        import io, os, time, torch; os.makedirs("/w", exist_ok=True); os.chdir("/w")
        if not os.path.exists("/w/models"): os.symlink("/vol/models", "/w/models")
        from PIL import Image; from diffsynth.pipelines.qwen_image import QwenImagePipeline, ModelConfig as C
        t = time.time(); pipe = QwenImagePipeline.from_pretrained(torch_dtype=torch.bfloat16, device="cuda", tokenizer_config=None, processor_config=C(model_id="Qwen/Qwen-Image-Edit", origin_file_pattern="processor/"),
            model_configs=[C(model_id="Qwen/Qwen-Image-Edit-2511", origin_file_pattern="transformer/diffusion_pytorch_model*.safetensors"), C(model_id="Qwen/Qwen-Image", origin_file_pattern="text_encoder/model*.safetensors"), C(model_id="Qwen/Qwen-Image", origin_file_pattern="vae/diffusion_pytorch_model.safetensors")])
        if lora: pipe.load_lora(pipe.dit, lora, alpha=strength)
        print("loaded", round(time.time() - t), "s", flush=True); out = {}
        for name, b in jobs.items():
            im = Image.open(io.BytesIO(b)).convert("RGB"); t = time.time(); r = pipe(prompt, edit_image=[im], seed=7, num_inference_steps=steps, height=im.height, width=im.width, edit_image_auto_resize=True, zero_cond_t=True)
            f = io.BytesIO(); r.save(f, "PNG"); out[name] = f.getvalue(); print(name, round(time.time() - t, 1), "s", flush=True)
        return out

    @fn("plain", gpu="H100", memory=98304, max_containers=STEPS["plain"][1])
    def plain(jobs, prompt): return run_pipe(jobs, prompt)

    @fn("apply", gpu="H100", memory=98304)
    def apply(jobs, prompt, lora, strength): return run_pipe(jobs, prompt, lora, strength)

    @fn("edit", gpu="H100", memory=98304)
    def edit(refs, jobs):
        """plain pictures for a thumbnail: each job is a prompt and the real photos it is made from"""
        import io, os, torch; os.makedirs("/w", exist_ok=True); os.chdir("/w")
        if not os.path.exists("/w/models"): os.symlink("/vol/models", "/w/models")
        from PIL import Image; from diffsynth.pipelines.qwen_image import QwenImagePipeline, ModelConfig as C
        pipe = QwenImagePipeline.from_pretrained(torch_dtype=torch.bfloat16, device="cuda", tokenizer_config=None, processor_config=C(model_id="Qwen/Qwen-Image-Edit", origin_file_pattern="processor/"),
            model_configs=[C(model_id="Qwen/Qwen-Image-Edit-2511", origin_file_pattern="transformer/diffusion_pytorch_model*.safetensors"), C(model_id="Qwen/Qwen-Image", origin_file_pattern="text_encoder/model*.safetensors"), C(model_id="Qwen/Qwen-Image", origin_file_pattern="vae/diffusion_pytorch_model.safetensors")])
        out = {}
        for j in jobs:
            r = pipe(j["prompt"], edit_image=[Image.open(io.BytesIO(refs[n])).convert("RGB") for n in j["refs"]], seed=j.get("seed", 1), num_inference_steps=36, height=768, width=1344, edit_image_auto_resize=True, zero_cond_t=True)
            f = io.BytesIO(); r.save(f, "PNG"); out[j["name"]] = f.getvalue(); print(j["name"], flush=True)
        return out

    @fn("train", gpu="H100:4", memory=262144, cpu=24)
    def train(files, rows, limit):
        import os, subprocess, time, json, glob, shutil
        os.makedirs("/w/d", exist_ok=True); os.chdir("/w")
        if not os.path.exists("/w/models"): os.symlink("/vol/models", "/w/models")
        for n, b in files.items(): open(f"/w/d/{n}", "wb").write(b)
        json.dump(rows, open("/w/d/metadata.json", "w")); out = "/w/lora"
        cmd = ["accelerate", "launch", "--multi_gpu", "--num_processes", "4", "--mixed_precision", "bf16", "/ds/examples/qwen_image/model_training/train.py", "--dataset_base_path", "/w/d", "--dataset_metadata_path", "/w/d/metadata.json",
               "--data_file_keys", "image,edit_image", "--extra_inputs", "edit_image", "--max_pixels", "1048576", "--dataset_repeat", "20", "--num_epochs", "20", "--save_steps", "100",
               "--model_id_with_origin_paths", "Qwen/Qwen-Image-Edit-2511:transformer/diffusion_pytorch_model*.safetensors,Qwen/Qwen-Image:text_encoder/model*.safetensors,Qwen/Qwen-Image:vae/diffusion_pytorch_model.safetensors",
               "--learning_rate", "1e-4", "--remove_prefix_in_ckpt", "pipe.dit.", "--output_path", out, "--lora_base_model", "dit", "--lora_rank", "32", "--use_gradient_checkpointing", "--dataset_num_workers", "4", "--find_unused_parameters", "--zero_cond_t",
               "--lora_target_modules", "to_q,to_k,to_v,add_q_proj,add_k_proj,add_v_proj,to_out.0,to_add_out,img_mlp.net.2,img_mod.1,txt_mlp.net.2,txt_mod.1"]
        t = time.time(); log = open("/w/log", "w"); p = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT, cwd="/w"); tail = lambda n=1500: open("/w/log", errors="replace").read()[-n:]
        while p.poll() is None and time.time() - t < limit: time.sleep(20); print(round(time.time() - t), tail(120).replace("\r", "\n").split("\n")[-1], flush=True)
        if p.poll() is None: p.terminate(); time.sleep(5); p.kill()
        os.makedirs("/vol/lora", exist_ok=True); C = sorted(glob.glob(out + "/**/*.safetensors", recursive=True), key=os.path.getmtime)
        for f in C: shutil.copy(f, "/vol/lora/" + os.path.basename(f))
        vol.commit(); return {"checkpoints": [os.path.basename(f) for f in C], "seconds": round(time.time() - t), "log": tail()}

    rd = lambda p: open(p, "rb").read(); t0 = time.time(); g, c, _ = STEPS[step]
    if step == "plain":
        os.makedirs(os.path.join(SET, "plain"), exist_ok=True); todo = [i["file"] for i in meta["items"] if not os.path.exists(os.path.join(SET, "plain", os.path.basename(i["file"])))]
        if len(sys.argv) > 2: todo = todo[:int(sys.argv[2])]
        c = min(c, -(-len(todo) // 6)); 
    run = guard(step, c)
    with modal.enable_output(), app.run():
        M.record(run, app=app.app_id)
        if step == "fetch": say(event="fetched", gb=round(fetch.remote(), 1))
        elif step == "plain":
            parts = [{os.path.basename(f): rd(os.path.join(SET, f)) for f in todo[k::c]} for k in range(c)]
            for o in plain.map(parts, kwargs={"prompt": meta["plain"]}, return_exceptions=True):
                if isinstance(o, Exception): say(event="failed", error=str(o)[-600:]); continue
                for n, b in o.items(): open(os.path.join(SET, "plain", n), "wb").write(b)
        elif step == "train":
            files, rows = crops(meta); r = train.remote(files, rows, STEPS["train"][2] - 240); say(event="trained", **r)
        elif step == "edit":   # edit <jobs.json> <out dir>: [{"name","prompt","refs":["photo.jpg"],"seed"}], photos beside the json
            jf, out = sys.argv[2], sys.argv[3]; jobs = json.load(open(jf)); os.makedirs(out, exist_ok=True); d = os.path.dirname(jf)
            for n, b in edit.remote({r: rd(os.path.join(d, r)) for j in jobs for r in j["refs"]}, jobs).items(): open(os.path.join(out, n + ".png"), "wb").write(b)
        elif step == "apply":
            src, out = sys.argv[2], sys.argv[3]; os.makedirs(out, exist_ok=True); k = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0; lora = "/vol/lora/" + (sys.argv[5] if len(sys.argv) > 5 else json.load(open(os.path.join(SET, "best.json")))["lora"])
            for n, b in apply.remote({os.path.basename(p): png(p) for p in sorted(glob.glob(os.path.join(src, "*"))) if p.lower().endswith((".png", ".jpg"))}, meta["finish"], lora, k).items(): open(os.path.join(out, os.path.splitext(n)[0] + ".png"), "wb").write(b)
    secs = time.time() - t0; M.record(run, usd=round(max(g, .1) * c * min(secs, STEPS[step][2]) * USD_H100_S, 3), state="done"); say(event="done", step=step, seconds=round(secs))


def png(p):
    from PIL import Image
    f = io.BytesIO(); Image.open(p).convert("RGB").resize((1344, 768), Image.LANCZOS).save(f, "PNG"); return f.getvalue()


def crops(meta):
    """the whole picture and four closer looks at it, before and after alike (faces, hands, objects and lettering at their full detail)"""
    from PIL import Image
    files, rows = {}, []
    for i in meta["items"]:
        n = os.path.basename(i["file"]); a, b = os.path.join(SET, "plain", n), os.path.join(SET, i["file"])
        if i["set"] != "train" or not os.path.exists(a) or n in set(meta.get("drop", [])): continue
        A, B = Image.open(a).convert("RGB").resize((1344, 768), Image.LANCZOS), Image.open(b).convert("RGB")
        for k, box in enumerate([(0, 0, 1344, 768), (0, 0, 896, 512), (448, 0, 1344, 512), (224, 128, 1120, 640), (224, 256, 1120, 768)]):
            for s, im in (("a", A), ("b", B)):
                f = io.BytesIO(); im.crop(box).resize((1344, 768), Image.LANCZOS).save(f, "JPEG", quality=96); files[f"{n[:-4]}_{k}{s}.jpg"] = f.getvalue()
            rows.append({"prompt": meta["finish"], "image": f"{n[:-4]}_{k}b.jpg", "edit_image": [f"{n[:-4]}_{k}a.jpg"]})
    say(event="pairs", n=len(rows)); return files, rows


if __name__ == "__main__": main()
