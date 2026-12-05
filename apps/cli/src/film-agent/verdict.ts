// What may stop a film, and what may only be said about it (owner, 2026-12-04: "if the script, the sound, the pictures, the
// grading and the style are right, a score that's slightly off shouldn't hold up a film"). Hand Chinese cars took ~16 h: 18 drafts
// and 25 preflights, 19 of them failed on the picture score alone, while three judges preferred it to every earlier film of ours.
// A FAULT is something a viewer, a lawyer or YouTube would call wrong, yes or no: it stops the film. A MEASURE says how far the
// film sits from the channel's average: it is reported, it helps choose what the next film improves, and it never stops this one.
// Whether the film is GOOD is judged craft by craft by the review (review.ts), which stops after two rounds of fixes.
import type { GateCheck } from "./gate.js";

/** Reported, never blocking. Anything not named here is a fault: a new check must be put here on purpose. */
export const MEASURES: ReadonlySet<string> = new Set([
  "referee", "source_mix", "designed_craft", "crafts",          // how the pictures, the cut and the sound sit in the channel's range
  "type", "type_look", "dark_frames", "burnt_frames",            // how words are set and how light the picture is
  "story", "voice_pace",                                         // the script was settled before it was narrated
  "blind", "blind_film",                                         // could it pass as theirs? (resemblance, not quality)
  "current_draft",                                               // the gate watches the finished film itself
  "best_footage", "footage_shows", "searched_enough", "too_dark", // a scene's scores
]);
export const isMeasure = (id: string): boolean => MEASURES.has(id);
/** Does this check stop the film? */
export const blocks = (c: GateCheck): boolean => !c.pass && !isMeasure(c.id);
/** A set of checks passes when nothing in it is a fault. */
export const noFaults = (checks: GateCheck[]): boolean => checks.length > 0 && !checks.some(blocks);
/** PASS, FAIL (stops the film) or NOTE (a measure off the channel's range: reported, carried to the next film). */
export const verdictWord = (c: GateCheck): "PASS" | "FAIL" | "NOTE" => (c.pass ? "PASS" : isMeasure(c.id) ? "NOTE" : "FAIL");
export const verdictLine = (c: GateCheck): string => `${verdictWord(c)} ${c.id}: ${c.detail}`;
