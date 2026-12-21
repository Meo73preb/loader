"use strict";
/**
 * v1.5: Phân biệt xác thực license vs toàn vẹn payload
 * - License auth: kiểm ở /init bằng key (server-only)
 * - Payload integrity: HMAC với CLIENT_VERIFY_SALT hoặc ED25519
 *   Private key CHỈ ở server env. Không bao giờ nhúng vào Lua/client.
 *   Chữ ký không ngăn user sửa client/trích source — chỉ bảo vệ transport.
 */
const crypto = require("crypto");

const HMAC_SALT = process.env.CLIENT_VERIFY_SALT;
const SIGN_MODE = (process.env.SIGN_MODE || "hmac").toLowerCase(); // hmac | ed25519
const ED_PRIVATE_PEM = process.env.ED_PRIVATE_KEY_PEM; // nếu dùng ed25519, chỉ server
let edPrivateKey = null;
let edPublicKeyPem = null;

if (SIGN_MODE === "ed25519") {
  if (!ED_PRIVATE_PEM) {
    console.warn("[signature] SIGN_MODE=ed25519 nhưng thiếu ED_PRIVATE_KEY_PEM — fallback hmac");
  } else {
    try {
      edPrivateKey = crypto.createPrivateKey(ED_PRIVATE_PEM);
      edPublicKeyPem = crypto.createPublicKey(edPrivateKey).export({ type: "spki", format: "pem" });
      console.log("[signature] Ed25519 đã sẵn sàng — private key chỉ ở server");
    } catch (e) {
      console.error("[signature] ED_PRIVATE_KEY_PEM lỗi:", e.message);
    }
  }
}

function hmacSign(chunk, percent, sessionId, dynamicSha) {
  if (!HMAC_SALT || HMAC_SALT.length < 16) throw new Error("CLIENT_VERIFY_SALT chưa cấu hình");
  return crypto.createHmac("sha256", HMAC_SALT).update(`${chunk}|${percent}|${sessionId}|${dynamicSha}`, "utf8").digest("hex");
}

function edSign(chunk, percent, sessionId, dynamicSha) {
  if (!edPrivateKey) throw new Error("Ed25519 private key chưa cấu hình");
  const payload = `${chunk}|${percent}|${sessionId}|${dynamicSha}`;
  const sig = crypto.sign(null, Buffer.from(payload, "utf8"), edPrivateKey);
  return sig.toString("base64");
}

function signChunk({ chunk, percent, sessionId, dynamicSha }) {
  if (SIGN_MODE === "ed25519" && edPrivateKey) return { sig: edSign(chunk, percent, sessionId, dynamicSha), algo: "ed25519" };
  return { sig: hmacSign(chunk, percent, sessionId, dynamicSha), algo: "hmac-sha256" };
}

function getPublicKeyPem() {
  return edPublicKeyPem;
}

module.exports = { signChunk, getPublicKeyPem, SIGN_MODE };
