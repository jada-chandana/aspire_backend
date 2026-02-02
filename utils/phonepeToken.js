import axios from "axios";

let cachedToken = null;
let tokenExpiry = 0;

export const getPhonePeAccessToken = async () => {
  try {
    // reuse token if valid
    if (cachedToken && Date.now() < tokenExpiry) {
      return cachedToken;
    }

    const response = await axios.post(
      process.env.PHONEPE_AUTH_URL,
      new URLSearchParams({
        client_id: process.env.PHONEPE_CLIENT_ID,
        client_secret: process.env.PHONEPE_CLIENT_SECRET,
        grant_type: "client_credentials",
      }),
      {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
      }
    );

    cachedToken = response.data.access_token;
    tokenExpiry = Date.now() + response.data.expires_in * 1000;

    console.log("🔑 PhonePe Access Token Generated");
    return cachedToken;
  } catch (err) {
    console.error("❌ PhonePe Token Error:", err.response?.data || err);
    throw new Error("Failed to get PhonePe access token");
  }
};
