import axios from "axios";
import db from "../db.js";
import { getCachedPhonePeToken } from "../utils/phonepeTokenCache.js";

/* ======================================================
   CREATE PHONEPE ORDER
====================================================== */
export const createPhonePeOrder = async (req, res) => {
  try {
    console.log("🟢 ===== CREATE PHONEPE ORDER START =====");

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

    const accessToken = await getCachedPhonePeToken();
    if (!accessToken) throw new Error("OAuth token missing");

    // Generate IDs
    const merchantTransactionId = `TXN_${Date.now()}`;
    const merchantOrderId = `ORD_${Date.now()}`;

    console.log("🧾 merchantTransactionId:", merchantTransactionId);
    console.log("🧾 merchantOrderId:", merchantOrderId);

    // Create PhonePe Order
    const response = await axios.post(
      "https://api.phonepe.com/apis/pg/checkout/v2/sdk/order",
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

    // Insert Order in DB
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
          console.error("❌ Order insert error:", err);
          return res.status(500).json({ success: false });
        }

        const orderDbId = result.insertId;

        const values = items.map((it) => [
          orderDbId,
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
          [values],
          (err2) => {
            if (err2) console.error("❌ Order items insert error:", err2);

            console.log("🟢 ===== CREATE PHONEPE ORDER END =====");

            return res.json({
              success: true,
              phonePeOrderId: phonePeData.orderId,
              token: phonePeData.token,
              merchantTransactionId,
              merchantOrderId,
            });
          }
        );
      }
    );
  } catch (error) {
    console.error("🔥 PhonePe order error:", error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      message: "PhonePe order failed",
    });
  }
};


/* ======================================================
   VERIFY PHONEPE PAYMENT  (FIXED VERSION)
====================================================== */
export const verifyPhonePePayment = async (req, res) => {
  try {
    console.log("🟢 ===== VERIFY PHONEPE PAYMENT START =====");

    const { merchantOrderId } = req.params;

    if (!merchantOrderId) {
      return res.status(400).json({
        success: false,
        message: "merchantOrderId required",
      });
    }

    console.log("🔎 Checking merchantOrderId:", merchantOrderId);

    // 1️⃣ Get OAuth Token
    const accessToken = await getCachedPhonePeToken();
    if (!accessToken) {
      throw new Error("OAuth token missing");
    }

    // 2️⃣ Call PhonePe Status API (V2 PRODUCTION)
    const response = await axios.get(
      `https://api.phonepe.com/apis/pg/checkout/v2/order/${merchantOrderId}/status?details=false&errorContext=true`,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
      }
    );

    console.log("🟣 PhonePe Status Raw Response:", response.data);

    const phonepeData = response.data;

    if (!phonepeData || !phonepeData.state) {
      return res.status(400).json({
        success: false,
        message: "Invalid status response from PhonePe",
      });
    }

    // 3️⃣ Map PhonePe state to our DB status
    let newStatus = "PENDING";

    if (phonepeData.state === "COMPLETED") {
      newStatus = "PAID";
    } else if (phonepeData.state === "FAILED") {
      newStatus = "FAILED";
    }

    console.log("🟢 PhonePe State:", phonepeData.state);
    console.log("🟢 Updating DB status to:", newStatus);

    // 4️⃣ Update Order in DB
    const paidAt = newStatus === "PAID" ? new Date() : null;

    const updateSql = `
      UPDATE orders
      SET paymentStatus = ?,
          phonepeResponse = ?,
          paidAt = ?,
          paymentGateway = 'PHONEPE'
      WHERE merchantOrderId = ?
    `;

    db.query(
      updateSql,
      [newStatus, JSON.stringify(phonepeData), paidAt, merchantOrderId],
      (err, result) => {
        if (err) {
          console.error("❌ DB Update Error:", err);
          return res.status(500).json({
            success: false,
            message: "Database update failed",
          });
        }

        console.log("✅ Order status updated successfully");
        console.log("🟢 ===== VERIFY PHONEPE PAYMENT END =====");

        return res.json({
          success: true,
          paymentStatus: newStatus,
          phonepeState: phonepeData.state,
        });
      }
    );
  } catch (error) {
    console.error(
      "🔥 PhonePe verify error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      success: false,
      message: "Payment verification failed",
    });
  }
};


export const createPhonePeOrderWeb = async (req, res) => {
  try {
    console.log("🟢 ===== CREATE PHONEPE ORDER START =====");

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

    const accessToken = await getCachedPhonePeToken();
    if (!accessToken) throw new Error("OAuth token missing");

    // Generate IDs
    const merchantTransactionId = `TXN_${Date.now()}`;
    const merchantOrderId = `ORD_${Date.now()}`;

    console.log("🧾 merchantTransactionId:", merchantTransactionId);
    console.log("🧾 merchantOrderId:", merchantOrderId);

    // Create PhonePe Order
    const response = await axios.post(
  "https://api.phonepe.com/apis/pg/checkout/v2/pay",
  {
    merchantId: process.env.PHONEPE_MERCHANT_ID,
    merchantTransactionId,
    merchantOrderId,
    amount: Math.round(amount * 100),
    expireAfter: 1200,
    metaInfo: {
      udf1: "aspireths"
    },
    paymentFlow: {
      type: "PG_CHECKOUT"
    },
    redirectUrl: "https://jewellery.aspireths.com/payment-success",
    redirectMode: "REDIRECT",
    callbackUrl: "https://jewellery.aspireths.com/api/phonepe/callback"
  },
  {
    headers: {
      "Content-Type": "application/json",
      Authorization:` O-Bearer ${accessToken}`,
    },
  }
);



    const phonePeData = response.data;

    if (!phonePeData?.redirectUrl) {
      return res.status(400).json({
        success: false,
        message: "Invalid PhonePe response",
      });
    }


    // Insert Order in DB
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
          console.error("❌ Order insert error:", err);
          return res.status(500).json({ success: false });
        }

        const orderDbId = result.insertId;

        const values = items.map((it) => [
          orderDbId,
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
          [values],
          (err2) => {
            if (err2) console.error("❌ Order items insert error:", err2);

            console.log("🟢 ===== CREATE PHONEPE ORDER END =====");

            return res.json({
              success: true,
              redirectUrl: phonePeData.redirectUrl,
              merchantOrderId
            });

          }
        );
      }
    );
  } catch (error) {
    console.error("🔥 FULL PhonePe error:");
console.error("Status:", error.response?.status);
console.error("Headers:", error.response?.headers);
console.error("Data:", JSON.stringify(error.response?.data, null, 2));

    return res.status(500).json({
      success: false,
      message: "PhonePe order failed",
    });
  }
};