// Load the repo-root .env if present (Node >= 20.12 has process.loadEnvFile).
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..", "..");
const envPath = path.join(ROOT, ".env");
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);

module.exports = { ROOT };
