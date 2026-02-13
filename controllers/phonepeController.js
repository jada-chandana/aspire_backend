import axios from "axios";
import db from "../db.js";
import { getCachedPhonePeToken } from "../utils/phonepeTokenCache.js";

export const createPhonePeOrder = async (req, res) => {
  try {
    const userId = req.user?.id;
    const {
      amount,
      fullName,
      phone,
      address,
      city,
      pincode,
      items,
    } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid amount",
      });
    }

    // 🔐 Get OAuth token
    const accessToken = await getCachedPhonePeToken();
    if (!accessToken) throw new Error("OAuth token missing");

    // 🧾 Generate IDs
    const merchantTransactionId = `TXN_${Date.now()}`;
    const merchantOrderId = `ORD_${Date.now()}`;

    // 📦 Call PhonePe API
    const response = await axios.post(
      "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/sdk/order",
      {
        merchantTransactionId,
        merchantOrderId,
        amount: Math.round(amount * 100),
        expireAfter: 1200,
        paymentFlow: { type: "PG_CHECKOUT" },
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
      }
    );

    const phonePeData = response.data;

    if (!phonePeData?.orderId || !phonePeData?.token) {
      return res.status(400).json({
        success: false,
        message: "Invalid PhonePe response",
      });
    }

    // ✅ INSERT ORDER BEFORE REDIRECT
    const insertOrderSql = `
      INSERT INTO orders
      (
        user_id,
        fullName,
        phone,
        address,
        city,
        pincode,
        totalAmount,
        paymentMethod,
        paymentStatus,
        merchantTransactionId,
        merchantOrderId
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 'ONLINE', 'PENDING', ?, ?)
    `;

    db.query(
      insertOrderSql,
      [
        userId,
        fullName,
        phone,
        address,
        city,
        pincode,
        amount,
        merchantTransactionId,
        merchantOrderId,
      ],
      (err, result) => {
        if (err) {
          console.error("Order insert error:", err);
          return res.status(500).json({ success: false });
        }

        const orderId = result.insertId;

        // Insert items
        const values = items.map((it) => [
          orderId,
          it.id,
          it.name,
          it.price,
          it.qty,
          it.imageUri,
          "Pending",
        ]);

        db.query(
          `
          INSERT INTO order_items
          (orderId, productId, productName, price, quantity, imageUrl, itemStatus)
          VALUES ?
          `,
          [values]
        );

        return res.json({
          success: true,
          orderId: phonePeData.orderId,
          token: phonePeData.token,
          merchantTransactionId,
        });
      }
    );
  } catch (error) {
    console.error("PhonePe order error:", error);
    return res.status(500).json({
      success: false,
      message: "PhonePe order failed",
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

    return res.json({ success: true });
  });
};
