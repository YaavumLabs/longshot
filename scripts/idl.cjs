// Writes the Longshot IDL to idls/longshot.json and app/src/lib/longshot/idl/longshot.json.
//
//   pnpm idl            generate on the host with tools/idlgen (no Anchor CLI needed)
//   pnpm idl --target   copy target/idl/longshot.json from `anchor build` instead
//
// Run it again after `anchor keys sync` so the IDL carries the deployed program id.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const OUTPUTS = [
  path.join(ROOT, "idls", "longshot.json"),
  path.join(ROOT, "app", "src", "lib", "longshot", "idl", "longshot.json"),
];

let json;
if (process.argv.includes("--target")) {
  json = fs.readFileSync(path.join(ROOT, "target", "idl", "longshot.json"), "utf8");
} else {
  json = execFileSync(
    "cargo",
    ["run", "-q", "--manifest-path", path.join(ROOT, "tools", "idlgen", "Cargo.toml"), "--", path.join(ROOT, "programs", "longshot")],
    { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 },
  );
}
const idl = JSON.parse(json);
if (!Array.isArray(idl.instructions) || !idl.address) throw new Error("not an Anchor IDL");
for (const out of OUTPUTS) fs.writeFileSync(out, JSON.stringify(idl, null, 2) + "\n");
console.log(`IDL ${idl.address}: ${idl.instructions.length} instructions -> ${OUTPUTS.map((o) => path.relative(ROOT, o)).join(", ")}`);
