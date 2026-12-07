// Syntax-checks every bot module (`node --check`) so CI catches a broken bot
// before it is deployed. Usage: pnpm --filter bots check
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const SRC = path.resolve(__dirname, "..", "src");

function listCjs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listCjs(full);
    return entry.name.endsWith(".cjs") ? [full] : [];
  });
}

const files = listCjs(SRC);
if (files.length === 0) throw new Error(`no .cjs files found under ${SRC}`);

const failures = [];
for (const file of files) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    failures.push(`${path.relative(SRC, file)}\n${String(err.stderr || err.message)}`);
  }
}

if (failures.length > 0) {
  console.error(`Syntax errors in ${failures.length} bot file(s):\n\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`bots: ${files.length} files pass node --check`);
