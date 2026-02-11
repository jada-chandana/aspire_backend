import axios from "axios";
import { getCachedPhonePeToken } from "../utils/phonepeTokenCache.js";

export const createPhonePeOrder = async (req, res) => {
  console.log("🟢 [PHONEPE] Create order API hit");

  try {
    const { amount } = req.body;
    console.log("💰 [PHONEPE] Amount received:", amount);

    // ❌ Amount validation
    if (!amount || amount <= 0) {
      console.warn("⚠️ [PHONEPE] Invalid amount");
      return res.status(400).json({
        success: false,
        message: "Invalid amount",
      });
    }

    // 🔐 Step 1: Get OAuth token
    console.log("🔐 [PHONEPE] Fetching cached OAuth token...");
    const accessToken = await getCachedPhonePeToken();

    console.log(
      "🔐 [PHONEPE] OAuth token received:",
      accessToken ? "YES" : "NO"
    );

    if (!accessToken) {
      throw new Error("OAuth token missing");
    }

    // 🧾 Step 2: Generate IDs
    const merchantTransactionId = `TXN_${Date.now()}`;
    const merchantOrderId = `ORD_${Date.now()}`;

    console.log("🧾 [PHONEPE] Generated IDs:", {
      merchantTransactionId,
      merchantOrderId,
    });

    // 📦 Step 3: Build request body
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

    console.log(
      "📦 [PHONEPE] Request body:",
      JSON.stringify(requestBody, null, 2)
    );

    // 💳 Step 4: Call PhonePe API
    console.log("🚀 [PHONEPE] Calling PhonePe SDK Order API...");

    const response = await axios.post(
      "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/sdk/order",
      requestBody,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
        timeout: 15000,
      }
    );

    console.log(
      "🟣 [PHONEPE] Raw PhonePe response:",
      JSON.stringify(response.data, null, 2)
    );

    // ✅ Step 5: Extract response
    const phonePeData = response.data;

    console.log("📥 [PHONEPE] Parsed response:", phonePeData);

    // ❌ Validate mandatory fields
    if (!phonePeData?.orderId || !phonePeData?.token) {
      console.error("❌ [PHONEPE] Missing orderId or token");
      return res.status(400).json({
        success: false,
        message: "Invalid PhonePe SDK response",
        phonepe: phonePeData,
      });
    }

    console.log("✅ [PHONEPE] Order created successfully");

    // ✅ Step 6: Send response to frontend
    return res.json({
      success: true,
      orderId: phonePeData.orderId,
      token: phonePeData.token,
      expireAt: phonePeData.expireAt,
      state: phonePeData.state,
      merchantTransactionId,
      merchantOrderId,
    });

  } catch (error) {
    console.error(
      "❌ [PHONEPE] Order creation failed:",
      error?.response?.data || error.message || error
    );

    return res.status(500).json({
      success: false,
      message: "PhonePe order creation failed",
      error: error?.response?.data || error.message,
    });
  }
};
export const updatePaymentSuccess = (req, res) => {
  const { merchantTransactionId } = req.body;

  if (!merchantTransactionId) {
    return res.status(400).json({
      success: false,
      message: "Transaction ID required",
    });
  }

  const sql = `
    UPDATE orders
    SET paymentStatus = 'PAID',
        paidAt = NOW()
    WHERE merchantTransactionId = ?
  `;

  db.query(sql, [merchantTransactionId], (err, result) => {
    if (err) {
      console.error("Payment update error:", err);
      return res.status(500).json({ success: false });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    return res.json({ success: true });
  });
};


