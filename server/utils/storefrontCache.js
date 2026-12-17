const crypto = require("crypto");

const TTL_MS = 25000;

let entry = {
  payload: null,
  jsonString: "",
  etag: "",
  expiresAt: 0
};

function getCachedStorefront() {
  if (!entry.payload || Date.now() > entry.expiresAt) {
    return null;
  }
  return entry;
}

function setCachedStorefront(payload) {
  const jsonString = JSON.stringify(payload);
  const etag = `"${crypto.createHash("sha1").update(jsonString).digest("hex").slice(0, 16)}"`;
  entry = {
    payload,
    jsonString,
    etag,
    expiresAt: Date.now() + TTL_MS
  };
  return entry;
}

function invalidateStorefrontCache() {
  entry = {
    payload: null,
    jsonString: "",
    etag: "",
    expiresAt: 0
  };
}

module.exports = {
  getCachedStorefront,
  setCachedStorefront,
  invalidateStorefrontCache
};
