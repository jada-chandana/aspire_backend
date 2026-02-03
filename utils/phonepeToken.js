import axios from "axios";
import qs from "qs";

let cachedToken = null;
let tokenExpiry = 0;

export const getPhonePeAccessToken = async () => {
  try {
    // Reuse token if valid
    if (cachedToken && Date.now() < tokenExpiry) {
      return cachedToken;
    }

    const payload = qs.stringify({
      client_id: process.env.PHONEPE_CLIENT_ID,
      client_secret: process.env.PHONEPE_CLIENT_SECRET,
      grant_type: "client_credentials",
    });

    const response = await axios.post(
      process.env.PHONEPE_AUTH_URL,
      payload,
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
  } catch (error) {
    console.error(
      "❌ PHONEPE TOKEN ERROR:",
      error.response?.data || error.message
    );
    throw new Error("Unable to generate PhonePe access token");
  }
};
