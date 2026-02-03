import axios from "axios";
import db from "../db.js";
import { getPhonePeAccessToken } from "../utils/phonepeToken.js";

const query = (sql, params) => db.promise().query(sql, params);

// =================================================
// CREATE ORDER TOKEN (MOBILE SDK)
// =================================================
export const createPhonePeOrder = async (req, res) => {
  try {
    const userId = req.user.id;
    const { amount, dbOrderId } = req.body;

    console.log("🧾 SDK CREATE ORDER REQUEST:", {
      userId,
      amount,
      dbOrderId,
    });

    if (!amount || !dbOrderId) {
      return res.status(400).json({
        success: false,
        message: "amount or dbOrderId missing",
      });
    }

    // ✅ PhonePe requires UNIQUE merchantOrderId
    const merchantOrderId = `TXN_${dbOrderId}_${Date.now()}`;

    // Save transaction
    await query(
      `INSERT INTO phonepe_transactions
       (userId, orderId, merchantOrderId, amount, status)
       VALUES (?, ?, ?, ?, 'PENDING')`,
      [userId, dbOrderId, merchantOrderId, amount]
    );

    const accessToken = await getPhonePeAccessToken();

    // ✅ SDK ORDER API (JSON, NOT form-encoded)
    const payload = {
      merchantOrderId,
      amount: Math.round(amount * 100), // paise
      expireAfter: 1200,
      metaInfo: {
        udf1: `order_${dbOrderId}`,
      },
      paymentFlow: {
        type: "PG_CHECKOUT",
      },
    };

    const response = await axios.post(
      "https://api.phonepe.com/apis/pg/checkout/v2/sdk/order",
      payload,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      }
    );

    console.log("📩 SDK ORDER RESPONSE:", response.data);

    return res.json({
      success: true,
      merchantOrderId,
      orderToken: response.data.data.orderToken,
    });
  } catch (err) {
    console.error(
      "❌ CREATE ORDER TOKEN ERROR:",
      err.response?.data || err
    );
    res.status(500).json({
      success: false,
      message: "PhonePe SDK order creation failed",
    });
  }
  };



// =================================================
// CALLBACK (MOBILE SDK)
// =================================================
export const phonePeCallback = async (req, res) => {
  try {
    console.log("📩 PHONEPE CALLBACK:", JSON.stringify(req.body));

    const data = req.body?.data;
    if (!data) return res.status(200).send("NO DATA");

    const { merchantOrderId, state } = data;
    const paymentStatus = state === "COMPLETED" ? "PAID" : "FAILED";

    await query(
      `UPDATE phonepe_transactions SET status=? WHERE merchantOrderId=?`,
      [paymentStatus, merchantOrderId]
    );

    await query(
      `UPDATE orders
       SET paymentStatus=?, paymentMethod='PHONEPE'
       WHERE id=(
         SELECT orderId FROM phonepe_transactions
         WHERE merchantOrderId=?
       )`,
      [paymentStatus, merchantOrderId]
    );

    console.log("✅ PAYMENT UPDATED:", merchantOrderId, paymentStatus);
    res.status(200).send("OK");
  } catch (err) {
    console.error("❌ CALLBACK ERROR:", err);
    res.status(500).send("ERROR");
  }
};
