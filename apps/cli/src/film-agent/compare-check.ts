// The crafts the still picture cannot show — cutting, camera motion, sound — against the channel's own films
// (tools/referee/compare.py; hand Uber, 2026-12-01: 14 measures outside the channel's range on a film every still check
// had passed). Preflight reads the last comparison of a draft; the gate measures the finished film.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

/** Measures the owner's rules decide, not the channel's spread: the narration keeps its own natural pace and pauses. */
export const CRAFT_EXEMPT = new Set(["share of time speaking"]);
type Gap = { craft: string; measure: string; ours: number; channel: { p10?: number | null; p50?: number | null; p90?: number | null }; outside: boolean };

export function verdictOf(gaps: Gap[]): { pass: boolean; out: Gap[] } {
  const out = gaps.filter((g) => g.outside && !CRAFT_EXEMPT.has(g.measure));
  return { pass: out.length === 0, out };
}
const say = (g: Gap) => `${g.craft} ${g.measure}: ${g.ours} (channel ${g.channel.p90 != null ? `${g.channel.p10}–${g.channel.p90}` : g.channel.p10 != null ? `bar ${g.channel.p10}` : g.channel.p50})`;

/** Preflight: the last draft comparison (film-tools render --draft, then film-tools compare). */
export function craftsVerdict(job: string): { pass: boolean; detail: string } {
  const f = path.join(job, "COMPARE.json");
  if (!existsSync(f)) return { pass: false, detail: "no comparison yet — film-tools render --draft, then film-tools compare (the cut, the camera and the sound against the channel)" };
  const rep = JSON.parse(readFileSync(f, "utf8")) as { gaps: Gap[]; at?: string; video?: string };
  const v = verdictOf(rep.gaps);
  return { pass: v.pass, detail: v.pass ? `cut, camera and sound inside the channel's range (${rep.video ?? "draft"}, ${rep.at?.slice(0, 16) ?? ""})` : `${v.out.length} outside the channel's range: ${v.out.slice(0, 6).map(say).join("; ")}` };
}

/** Gate: the finished film measured now. */
export function craftsOfFilm(root: string, film: string): { pass: boolean; detail: string } {
  const r = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(root, "tools/referee/compare.py"), film, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26, timeout: 3_600_000 });
  try {
    const v = verdictOf((JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { gaps: Gap[] }).gaps);
    return { pass: v.pass, detail: v.pass ? "cut, camera and sound inside the channel's range" : `${v.out.length} outside the channel's range: ${v.out.slice(0, 6).map(say).join("; ")}` };
  } catch { return { pass: false, detail: `the comparison could not run: ${(r.stderr ?? "").split("\n").slice(-3).join(" ").slice(0, 200)}` }; }
}

/** Gate: is the finished film broken — hard mutes, freezes, stutters (tools/referee/integrity.py, the channel's bars)? */
export function integrityOfFilm(root: string, film: string): { pass: boolean; detail: string } {
  const r = spawnSync(process.env.OPUMIA_PY ?? path.join(process.env.HOME ?? "", "lechi_tts/venv/bin/python"), ["-I", path.join(root, "tools/referee/integrity.py"), film, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 24, timeout: 1_800_000 });
  try {
    const rep = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { pass: boolean; measures: Array<{ measure: string; ours: number; bar: number; broken: boolean }> };
    const bad = rep.measures.filter((m) => m.broken);
    return { pass: rep.pass, detail: rep.pass ? `no hard mutes, freezes or stutters beyond the channel's own (${rep.measures.map((m) => `${m.measure} ${m.ours}`).join(", ")})` : `sounds or looks broken: ${bad.map((m) => `${m.measure} ${m.ours} (bar ${m.bar})`).join(", ")} — find them and listen; a hard mute in the music or a jump inside a shot reads as a faulty file` };
  } catch { return { pass: false, detail: `the integrity check could not run: ${(r.stderr ?? "").split("\n").slice(-2).join(" ").slice(0, 200)}` }; }
}
