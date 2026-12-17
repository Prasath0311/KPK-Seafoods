const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

const ROOT_ENV_PATH = path.resolve(__dirname, "..", "..", ".env");

let lastEnvMtime = -1;
let cachedDiskEnv = null;

function readDiskEnvIfPresent() {
  try {
    if (!fs.existsSync(ROOT_ENV_PATH)) {
      cachedDiskEnv = null;
      lastEnvMtime = -1;
      return null;
    }
    const stat = fs.statSync(ROOT_ENV_PATH);
    if (cachedDiskEnv && stat.mtimeMs === lastEnvMtime) {
      return cachedDiskEnv;
    }
    cachedDiskEnv = dotenv.parse(fs.readFileSync(ROOT_ENV_PATH, "utf8"));
    lastEnvMtime = stat.mtimeMs;
    return cachedDiskEnv;
  } catch (_) {
    return null;
  }
}

function readEnvVar(key) {
  const diskEnv = readDiskEnvIfPresent();
  if (diskEnv && Object.prototype.hasOwnProperty.call(diskEnv, key)) {
    const diskVal = String(diskEnv[key] || "").trim();
    if (diskVal) return diskVal;
  }
  return String(process.env[key] || "").trim();
}

module.exports = { readDiskEnvIfPresent, readEnvVar };
