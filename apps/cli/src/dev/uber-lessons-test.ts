// What the owner heard and saw in hand Uber (2026-12-03), each as a fault that must be caught and a clean twin that must
// pass: music too loud under the voice, effects too loud for their kind, a transition whose light snaps off in one frame,
// checks that always look at the same moments, and comparisons that push a film to fill a count. Offline, ffmpeg only.
//   npx tsx apps/cli/src/dev/uber-lessons-test.ts
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { effectGain, effectKind, EFFECT_LEVEL, isHit, levels, MUSIC_UNDER_VOICE, underVoice } from "../film-agent/levels.js";
import { verdictOf } from "../film-agent/compare-check.js";
import { sampleTimes } from "../film-agent/sample-times.js";
import { cutSheets, lookedAtAll } from "../film-agent/blind.js";
import { existsSync, mkdirSync, readFileSync } from "node:fs";

const PY = process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts", "venv", "bin", "python");
export function uberLessons(): string[] {
  const bad: string[] = [], want = (ok: boolean, why: string) => { if (!ok) bad.push(why); };
  const dir = mkdtempSync(path.join(tmpdir(), "uber-lessons-")), ff = (a: string[]) => spawnSync("ffmpeg", ["-v", "error", "-y", ...a], { encoding: "utf8" }).status === 0;
  try {
    // the music's level under the voice is read right (the mix corrects whatever is off it)
    const v = path.join(dir, "v.wav"), b = path.join(dir, "b.wav");
    ff(["-f", "lavfi", "-i", "sine=f=400:d=20", "-af", "volume='if(lt(mod(t,4),3),0.8,0.0001)':eval=frame", v]); ff(["-f", "lavfi", "-i", "sine=f=500:d=20", "-af", "volume=0.8,volume=-12dB", b]);
    const u = underVoice(levels(v), levels(b));
    want(Math.abs(u - 12) < 0.5, `music 12 dB under the voice read as ${u.toFixed(1)}`);
    want(MUSIC_UNDER_VOICE >= 19, "the music's target is louder than the channel's typical film");
    const mix = readFileSync("apps/cli/src/film-agent/mix.ts", "utf8");
    want(/MUSIC_UNDER_VOICE/.test(mix) && /volume=\$\{cueGain\(c\)\}dB/.test(mix), "the mix does not set the music's and the effects' levels itself");
    // a metal hit asked for at -6 dB plays at its kind's level, never 11 dB over it
    const g = effectGain({ kind: "texture", peakDb: -12, speechDb: -16, askedDb: -6 });
    want(g === Math.round((-16 + EFFECT_LEVEL.texture! + 12 + 3) * 10) / 10, `an effect asked too loud played at ${g} dB`);
    want(effectKind("whoosh_tunnel.mp3", "sub_boom") === "whoosh" && isHit("factory_metal_hit.mp3") && !isHit("whoosh_air.mp3"), "effect kinds");
    // having fewer devices than the channel never fails a film; more still does
    const gap = (measure: string, ours: number) => ({ craft: "x", measure, ours, channel: { p10: 5, p50: 8, p90: 12 }, outside: true, extreme: true });
    want(verdictOf([gap("sound hits a minute", 1), gap("share of whip transitions", 0)]).pass, "a film failed for having too few hits or whips");
    want(!verdictOf([gap("sound hits a minute", 30)]).pass && !verdictOf([gap("brightness", 1)]).pass, "too many hits, or a dark film, passed");
    // the checked moments move: unknown before the film exists, the same for the same film
    const a = sampleTimes(600, 60, "a"), a2 = sampleTimes(600, 60, "a"), c = sampleTimes(600, 60, "b");
    want(a.join() === a2.join() && a.filter((t, i) => Math.abs(t - c[i]!) > 0.5).length > 40 && a.every((t, i) => !i || t > a[i - 1]!), "the checked moments do not move between films, or not in order");
    // a wash of light over the new shot: dropped in one frame fails, eased off over 8 frames passes
    const film = (off: string, f: string) => ff(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=30", "-vf", `eq=brightness='if(lt(mod(t,3),0.5),0.45,${off})':eval=frame`, "-pix_fmt", "yuv420p", f]);
    const pop = path.join(dir, "pop.mp4"), soft = path.join(dir, "soft.mp4");
    film("0", pop); film("max(0,0.45*(1-(mod(t,3)-0.5)/0.6))", soft);
    const run = (f: string) => JSON.parse((spawnSync(PY, ["-I", "tools/referee/wash_pop.py", f, "--json"], { encoding: "utf8" }).stdout || "{}").trim().split("\n").at(-1) ?? "{}") as { pass?: boolean; at?: number[] };
    const p = run(pop), s = run(soft);
    want(p.pass === false && (p.at?.length ?? 0) >= 8, `light snapping off in one frame was not caught (${JSON.stringify(p)})`);
    want(s.pass === true && !s.at?.length, `light easing off was called a defect (${JSON.stringify(s)})`);
    // the blind judges get the joins between shots at full speed
    const set = path.join(dir, "set"); mkdirSync(set);
    cutSheets(pop, set, "A", { aspect: "16:9", refWide: false, ph: 0 });
    want(existsSync(path.join(set, "joins_A.jpg")), "the judges' sheet of joins was not made");
    const j = { pick: "A", p: { A: 100 }, tells: {} };
    want(!lookedAtAll(dir, j) && lookedAtAll(dir, { ...j, joins: { A: "hard cuts, all finished" } }), "a judge who skipped the joins was counted");
  } finally { rmSync(dir, { recursive: true, force: true }); }
  return bad;
}
if (process.argv[1]?.endsWith("uber-lessons-test.ts")) { const f = uberLessons(); console.log(f.length ? `FAIL\n${f.map((x) => `- ${x}`).join("\n")}` : "uber lessons: all faults caught, all clean twins pass"); process.exitCode = f.length ? 1 : 0; }
