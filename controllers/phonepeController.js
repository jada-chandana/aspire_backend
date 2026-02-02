import axios from "axios";
import db from "../db.js";
import { getPhonePeAccessToken } from "../utils/phonepeToken.js";

// promise helper
const query = (sql, params) => db.promise().query(sql, params);

// ---------------- CREATE PHONEPE PAYMENT ----------------
export const createPhonePePayment = async (req, res) => {
  try {
    const userId = req.user.id;
    const { amount, orderId } = req.body;

    console.log("🧾 Payment Request:", { userId, amount, orderId });

    if (!amount || !orderId) {
      return res.status(400).json({ success: false, message: "Invalid data" });
    }

    const merchantTransactionId = `TXN_${Date.now()}`;

    // 1️⃣ Save transaction
    await query(
      `INSERT INTO phonepe_transactions
       (userId, orderId, merchantTransactionId, amount, status)
       VALUES (?, ?, ?, ?, 'PENDING')`,
      [userId, orderId, merchantTransactionId, amount]
    );

    console.log("✅ Transaction saved:", merchantTransactionId);

    // 2️⃣ OAuth token
    const accessToken = await getPhonePeAccessToken();

    // 3️⃣ PhonePe payload (v2)
    const payload = {
      merchantId: process.env.PHONEPE_MERCHANT_ID,
      merchantTransactionId,
      merchantUserId: `USER_${userId}`,
      amount: Math.round(amount * 100), // paise
      callbackUrl: process.env.PHONEPE_CALLBACK_URL,
      paymentInstrument: {
        type: "PAY_PAGE",
      },
    };

    console.log("📤 PhonePe Payload:", payload);

    // 4️⃣ Call PhonePe
    const response = await axios.post(
      process.env.PHONEPE_PAY_URL,
      payload,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
      }
    );

    console.log("📩 PhonePe Response:", response.data);

    const redirectUrl =
      response.data?.data?.instrumentResponse?.redirectInfo?.url;

    if (!redirectUrl) {
      throw new Error("Invalid PhonePe response");
    }

    return res.json({
      success: true,
      paymentUrl: redirectUrl,
      merchantTransactionId,
      merchantId: process.env.PHONEPE_MERCHANT_ID,
    });
  } catch (err) {
    console.error("❌ PhonePe Pay Error:", err.response?.data || err);
    return res.status(500).json({
      success: false,
      message: "PhonePe payment initiation failed",
    });
  }
};

// ---------------- PHONEPE CALLBACK ----------------
export const phonePeCallback = async (req, res) => {
  try {
    console.log("📩 CALLBACK BODY:", JSON.stringify(req.body));

    const data = req.body?.data;
    if (!data) return res.status(200).send("NO DATA");

    const { merchantTransactionId, state } = data;
    const paymentStatus = state === "COMPLETED" ? "PAID" : "FAILED";

    console.log("📝 Payment Status:", paymentStatus);

    // update transaction
    await query(
      `UPDATE phonepe_transactions SET status=? WHERE merchantTransactionId=?`,
      [paymentStatus, merchantTransactionId]
    );

    // update order
    await query(
      `UPDATE orders
       SET paymentStatus=?, paymentMethod='PHONEPE'
       WHERE id=(
         SELECT orderId FROM phonepe_transactions
         WHERE merchantTransactionId=?
       )`,
      [paymentStatus, merchantTransactionId]
    );

    console.log("✅ Payment updated:", merchantTransactionId);
    res.status(200).send("OK");
  } catch (err) {
    console.error("❌ CALLBACK ERROR:", err);
    res.status(500).send("ERROR");
  }
};
