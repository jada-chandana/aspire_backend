import axios from "axios";
import { getCachedPhonePeToken } from "../utils/phonepeTokenCache.js";

export const createPhonePeOrder = async (req, res) => {
  try {
    const { amount } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid amount",
      });
    }

    // 🔐 Get cached OAuth token
    const accessToken = await getCachedPhonePeToken();

    // 🧾 Generate IDs
    const merchantTransactionId = `TXN_${Date.now()}`;
    const merchantOrderId = `ORD_${Date.now()}`;

    // 📦 PhonePe request body (V2 SDK)
    const requestBody = {
      merchantTransactionId,
      merchantOrderId,
      amount: Math.round(amount * 100), // ₹ → paise
      expireAfter: 1200,
      metaInfo: {
        udf1: "order",
        udf2: "mobile",
      },
      paymentFlow: {
        type: "PG_CHECKOUT",
      },
    };

    // 💳 Call PhonePe SDK Order API
    const response = await axios.post(
      "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/sdk/order",
      requestBody,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
      }
    );

    console.log("🔴 PHONEPE RESPONSE:", JSON.stringify(response.data, null, 2));

    // ✅ PhonePe V2 SDK returns FLAT response
    const phonePeData = response.data;

    // ❌ Validate mandatory fields
    if (!phonePeData?.orderId || !phonePeData?.token) {
      return res.status(400).json({
        success: false,
        message: "Invalid PhonePe SDK response",
        phonepe: phonePeData,
      });
    }

    // ✅ Send response EXACTLY as frontend + SDK expect
    return res.json({
      success: true, // your API flag
      orderId: phonePeData.orderId,
      token: phonePeData.token,
      expireAt: phonePeData.expireAt,
      state: phonePeData.state,
      merchantTransactionId,
      merchantOrderId,
    });

  } catch (error) {
    console.error("❌ PHONEPE ORDER ERROR", error?.response?.data || error);

    return res.status(500).json({
      success: false,
      message: "PhonePe order creation failed",
      error: error?.response?.data || error.message,
    });
  }
};
