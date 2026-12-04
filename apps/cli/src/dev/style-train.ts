// Runs tools/cloud/style_train.py with the Modal keys in its own process only (never printed, never written).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { loadKeys } from "../keys.js";
loadKeys(process.cwd());
process.exitCode = spawnSync(path.join(process.env.HOME ?? "", ".opumia/modal-venv/bin/python"), ["-I", "tools/cloud/style_train.py", ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1;
