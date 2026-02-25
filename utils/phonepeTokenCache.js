import axios from "axios";

let cachedEncryptedToken = null;
let tokenExpiryTime = null;

export const getCachedPhonePeToken = async () => {
  // ♻️ Reuse token if still valid
  if (
    cachedEncryptedToken &&
    tokenExpiryTime &&
    Date.now() < tokenExpiryTime
  ) {
    return cachedEncryptedToken;
  }

  // 🔐 Fetch new OAuth token
  const requestBody = new URLSearchParams({
    client_version: process.env.PHONEPE_CLIENT_VERSION,
    grant_type: "client_credentials",
    client_id: process.env.PHONEPE_CLIENT_ID,
    client_secret: process.env.PHONEPE_CLIENT_SECRET,
  }).toString();

  const response = await axios.post(
    "https://api.phonepe.com/apis/identity-manager/v1/oauth/token",
    requestBody,
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    }
  );

  // ✅ IMPORTANT CHANGE
  cachedEncryptedToken = response.data.encrypted_access_token;

  // ⏰ expiry (keep 1 min buffer)
  tokenExpiryTime = response.data.expires_at * 1000 - 60_000;

  return cachedEncryptedToken;
};