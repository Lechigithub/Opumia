// the gate's source checks (fair use, credits, licences) without a render
//   npx tsx apps/cli/src/dev/hand/source-checks.ts out/<job> <film seconds>
import path from "node:path";
import { sourceChecks } from "../../film-agent/gate.js";
const job = path.resolve(process.argv[2] ?? "."), d = Number(process.argv[3] ?? 600);
const r = await sourceChecks({ root: process.cwd(), job, channel: "magnates-media" }, d);
for (const c of r.checks.filter((c) => /fair|licen|sources/.test(c.id))) console.log(c.pass ? "PASS" : "FAIL", c.id, c.detail.slice(0, 200));
