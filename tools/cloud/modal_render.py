"""Cloud rendering on Modal (owner, 2026-12-02: "minutes, not hours" — a 4K master took ~4 h on the 16 GB Mac at 3 tabs).
The scene cache's missing chunks are drawn in parallel, one container per chunk, each over its frame range of the WHOLE
composition (exactly as the local chunked render draws them), and come back as the same chunk files the local join uses.

  ~/.opumia/modal-venv/bin/python -I tools/cloud/modal_render.py <manifest.json>        (paid: the owner's approval first)
  ~/.opumia/modal-venv/bin/python -I tools/cloud/modal_render.py <manifest.json> --local (offline: the same flow, run here)

manifest: {"job": id, "bundle": dir, "public": dir, "chunks": [{"from", "to", "key"}], "scale", "crf", "concurrency",
           "remotion": "4.0.539", "out_dir": dir}  → out_dir/<key>.part.mp4 for every chunk, one JSON line per event.

Spend: refused before it starts when its conservative estimate passes the per-run cap (OPUMIA_MODAL_RUN_MAX_USD, $3) or
this month's ceiling (OPUMIA_MODAL_MONTHLY_USD, $30 — the account's free allowance, owner 2026-12-02); stopped mid-run
when the running total reaches either; every run recorded in data/modal-spend.json.
Keys: MODAL_TOKEN_ID / MODAL_TOKEN_SECRET come from the environment film-tools fills from Keychain; never printed.
Upload: the job's public/ is mirrored once into the volume and only files whose size|mtime changed are sent again; the
bundle (a few MB of webpack output) is sent per run. Nothing of Library/ or Reference/ is read — only the job's own files.
"""
import hashlib, json, os, shutil, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
# beside render-film.ts, so the offline run resolves @remotion/renderer from the motion engine
RENDER_JS = os.path.join(HERE, "..", "..", "packages", "motion-engine", "src", "hand", "render-chunk.mjs")
VOLUME = "opumia-render"
CPU, MEM_MB, TIMEOUT_S = 8.0, 16384, 1800
# Modal's published CPU and memory rates (per physical core second, per GiB second); an estimate — the bill is Modal's
USD_CORE_S = float(os.environ.get("OPUMIA_MODAL_USD_CORE_S", "0.0000131"))
USD_GIB_S = float(os.environ.get("OPUMIA_MODAL_USD_GIB_S", "0.00000222"))
# the owner's ceiling (2026-12-02): the account's free $30 a month, never exceeded; a run has its own cap too
MONTHLY_USD = float(os.environ.get("OPUMIA_MODAL_MONTHLY_USD", "30"))
RUN_MAX_USD = float(os.environ.get("OPUMIA_MODAL_RUN_MAX_USD", "3"))
SEC_PER_FRAME_1080 = float(os.environ.get("OPUMIA_MODAL_SEC_PER_FRAME", "1.5"))   # conservative: the Mac draws ~1 frame/s at 4K over 3 tabs
LEDGER = os.path.join(HERE, "..", "..", "data", "modal-spend.json")
RATE = CPU * USD_CORE_S + MEM_MB / 1024 * USD_GIB_S          # dollars per container second


def ledger():
    try: return json.load(open(LEDGER))
    except Exception: return {"runs": []}


def month_spent(L, month=None):
    month = month or time.strftime("%Y-%m")
    return sum(r.get("usd", 0) for r in L["runs"] if r.get("month") == month)


def preflight_cost(m):
    """a conservative estimate before anything is sent: frames × seconds per frame (× scale²) × the container rate,
    plus a minute of start-up per chunk; refused when it would pass the run cap or this month's ceiling"""
    frames = sum(c["to"] - c["from"] for c in m["chunks"])
    est = (frames * SEC_PER_FRAME_1080 * float(m.get("scale", 1)) ** 2 + 60 * len(m["chunks"])) * RATE
    spent = month_spent(ledger())
    if est > RUN_MAX_USD: return est, spent, f"estimated ${est:.2f} is over the per-run cap ${RUN_MAX_USD:.2f}"
    if spent + est > MONTHLY_USD: return est, spent, f"this month's Modal spend ${spent:.2f} + this run's estimated ${est:.2f} would pass the ${MONTHLY_USD:.0f} ceiling"
    return est, spent, None


def record(usd, seconds, chunks, job):
    L = ledger(); L["runs"].append({"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "month": time.strftime("%Y-%m"), "job": job, "chunks": chunks, "container_s": round(seconds, 1), "usd": round(usd, 4)})
    os.makedirs(os.path.dirname(LEDGER), exist_ok=True); tmp = LEDGER + ".tmp"; json.dump(L, open(tmp, "w"), indent=1); os.replace(tmp, LEDGER)


def say(**k): print(json.dumps(k), flush=True)


def files_of(root, skip=()):
    out = {}
    for d, ds, fs in os.walk(root, followlinks=True):
        if d == root: ds[:] = [x for x in ds if x not in skip]
        for f in fs:
            if f == ".DS_Store": continue
            p = os.path.join(d, f); st = os.stat(p)
            out[os.path.relpath(p, root)] = f"{st.st_size}|{int(st.st_mtime)}"
    return out


def changed(local, remote_index):
    """the files to send: new or changed by size|mtime (the remote index is what the last upload recorded)"""
    return sorted(r for r, sig in local.items() if remote_index.get(r) != sig)


def run_id(m):
    return hashlib.sha1(json.dumps([m["job"], [c["key"] for c in m["chunks"]], time.time()]).encode()).hexdigest()[:12]


# ---------------------------------------------------------------------------------------------------------- local
def render_local(m):
    """the whole flow without Modal: a temp dir stands in for the volume, chunks render here one after another"""
    vol = tempfile.mkdtemp(prefix="modal-vol-")
    pub = os.path.join(vol, "jobs", m["job"], "public"); os.makedirs(pub)
    for r in changed(files_of(m["public"]), {}):
        os.makedirs(os.path.dirname(os.path.join(pub, r)), exist_ok=True); shutil.copy2(os.path.join(m["public"], r), os.path.join(pub, r))
    b = os.path.join(vol, "bundle"); shutil.copytree(m["bundle"], b, ignore=shutil.ignore_patterns("public"))
    os.symlink(pub, os.path.join(b, "public"))
    for c in m["chunks"]:
        out = os.path.join(m["out_dir"], f"{c['key']}.part.mp4")
        r = subprocess.run(["node", RENDER_JS, b, out, str(c["from"]), str(c["to"]), str(m["scale"]), str(m["crf"]), str(m.get("concurrency", 1))], capture_output=True, text=True)
        if r.returncode: say(event="chunk_failed", key=c["key"], error=r.stderr[-400:]); return 2
        say(event="chunk", key=c["key"], frames=c["to"] - c["from"])
    shutil.rmtree(vol, ignore_errors=True)
    say(event="done", chunks=len(m["chunks"]))
    return 0


# ---------------------------------------------------------------------------------------------------------- modal
def render_modal(m):
    est, spent, refuse = preflight_cost(m)
    if refuse: say(event="refused", reason=refuse, estimate_usd=round(est, 2), month_spent_usd=round(spent, 2)); return 3
    say(event="estimate", estimate_usd=round(est, 3), month_spent_usd=round(spent, 2), month_ceiling_usd=MONTHLY_USD)
    import modal
    vol = modal.Volume.from_name(VOLUME, create_if_missing=True)
    image = (modal.Image.from_registry("node:20-bookworm-slim", add_python="3.11")
             .apt_install("libnss3", "libdbus-1-3", "libatk1.0-0", "libatk-bridge2.0-0", "libgbm1", "libasound2", "libxrandr2",
                          "libxkbcommon0", "libxfixes3", "libxcomposite1", "libxdamage1", "libpango-1.0-0", "libcairo2", "libcups2",
                          "fonts-liberation", "fonts-noto-color-emoji", "ca-certificates")
             .run_commands("mkdir -p /r && cd /r && npm init -y >/dev/null && npm i --no-audit --no-fund "
                           f"@remotion/renderer@{m['remotion']} remotion@{m['remotion']}",
                           "cd /r && node -e \"require('@remotion/renderer').ensureBrowser().then(()=>console.log('browser ok'))\"")
             .add_local_file(RENDER_JS, "/r/render-chunk.mjs"))
    app = modal.App("opumia-render")

    @app.function(image=image, volumes={"/vol": vol}, cpu=CPU, memory=MEM_MB, timeout=TIMEOUT_S, serialized=True, retries=1)
    def draw(job, run, c, scale, crf, conc):
        import os, shutil, subprocess, time
        t = time.time()
        b = f"/tmp/b-{c['key']}"
        shutil.copytree(f"/vol/runs/{run}/bundle", b)
        os.symlink(f"/vol/jobs/{job}/public", f"{b}/public")
        out = f"/tmp/{c['key']}.mp4"
        r = subprocess.run(["node", "/r/render-chunk.mjs", b, out, str(c["from"]), str(c["to"]), str(scale), str(crf), str(conc)], capture_output=True, text=True, cwd="/r")
        if r.returncode: raise RuntimeError(r.stderr[-600:])
        os.makedirs(f"/vol/runs/{run}/out", exist_ok=True)
        shutil.copy(out, f"/vol/runs/{run}/out/{c['key']}.mp4"); vol.commit()
        return {"key": c["key"], "seconds": round(time.time() - t, 1)}

    run = run_id(m); t0 = time.time()
    # public/: only what changed since the last upload of this job
    idx_path = f"jobs/{m['job']}/index.json"
    try: remote = json.loads(b"".join(vol.read_file(idx_path)))
    except Exception: remote = {}
    local = files_of(m["public"]); send = changed(local, remote)
    with vol.batch_upload(force=True) as up:
        for r in send: up.put_file(os.path.join(m["public"], r), f"jobs/{m['job']}/public/{r}")
        for r in files_of(m["bundle"], skip=("public",)):
            up.put_file(os.path.join(m["bundle"], r), f"runs/{run}/bundle/{r}")
    tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(local, tmp); tmp.close()
    with vol.batch_upload(force=True) as up: up.put_file(tmp.name, idx_path)
    say(event="uploaded", files=len(send), mb=round(sum(int(local[r].split("|")[0]) for r in send) / 1e6, 1), seconds=round(time.time() - t0, 1))

    secs, failed = [], []
    with modal.enable_output() if os.environ.get("OPUMIA_MODAL_VERBOSE") else _null(), app.run():
        args = [(m["job"], run, c, m["scale"], m["crf"], m.get("concurrency", 4)) for c in m["chunks"]]
        for c, res in zip(m["chunks"], draw.starmap(args, return_exceptions=True, order_outputs=True)):
            if isinstance(res, Exception): failed.append(c["key"]); say(event="chunk_failed", key=c["key"], error=str(res)[-400:]); continue
            secs.append(res["seconds"]); say(event="chunk", key=c["key"], frames=c["to"] - c["from"], seconds=res["seconds"])
            # stop the run the moment its spend reaches the run cap or the month's ceiling (leaving the app stops the containers)
            if sum(secs) * RATE >= min(RUN_MAX_USD, MONTHLY_USD - spent):
                say(event="stopped", reason="spend cap reached", usd=round(sum(secs) * RATE, 3)); failed += [x["key"] for x in m["chunks"][len(secs):]]; break
    t1 = time.time()

    def fetch(c):
        dst = os.path.join(m["out_dir"], f"{c['key']}.part.mp4")
        with open(dst + ".dl", "wb") as f:
            for b in vol.read_file(f"runs/{run}/out/{c['key']}.mp4"): f.write(b)
        os.replace(dst + ".dl", dst)
    with ThreadPoolExecutor(8) as ex: list(ex.map(fetch, [c for c in m["chunks"] if c["key"] not in failed]))
    try: vol.remove_file(f"runs/{run}", recursive=True)
    except Exception: pass
    usd = sum(secs) * RATE
    record(usd, sum(secs), len(m["chunks"]) - len(failed), m["job"])
    say(event="done", chunks=len(m["chunks"]) - len(failed), failed=len(failed), render_s=round(t1 - t0, 1), download_s=round(time.time() - t1, 1),
        container_s=round(sum(secs), 1), usd_estimate=round(usd, 2))
    return 2 if failed else 0


class _null:
    def __enter__(self): return self
    def __exit__(self, *a): return False


if __name__ == "__main__":
    m = json.load(open(sys.argv[1]))
    os.makedirs(m["out_dir"], exist_ok=True)
    sys.exit(render_local(m) if "--local" in sys.argv else render_modal(m))
