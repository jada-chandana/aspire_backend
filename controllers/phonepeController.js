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



/* ======================================================
   INITIATE PHONEPE REFUND
====================================================== */
/* ======================================================
   INITIATE PHONEPE REFUND
====================================================== */

export const initiatePhonePeRefund = async (req, res) => {
  try {
    console.log("🟢 ===== INITIATE PHONEPE REFUND START =====");

    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "orderId required",
      });
    }

    // 1️⃣ Fetch Order
    const getOrderSql = `SELECT * FROM orders WHERE id = ?`;

    db.query(getOrderSql, [orderId], async (err, results) => {
      if (err) {
        console.error("❌ DB Fetch Error:", err);
        return res.status(500).json({
          success: false,
          message: "Database error",
        });
      }

      if (!results.length) {
        return res.status(404).json({
          success: false,
          message: "Order not found",
        });
      }

      const order = results[0];

      console.log("🟡 Order Found:", order.id);

      // 2️⃣ Validate Refund Eligibility
      if (
        order.paymentMethod !== "ONLINE" ||
        order.paymentStatus !== "PAID"
      ) {
        return res.status(400).json({
          success: false,
          message: "Refund not allowed for this order",
        });
      }

      // 3️⃣ Get OAuth Token
      const accessToken = await getCachedPhonePeToken();

      if (!accessToken) {
        console.error("❌ OAuth token missing");
        return res.status(500).json({
          success: false,
          message: "Payment authorization failed",
        });
      }

      console.log("🟢 OAuth Token Retrieved");

      // 4️⃣ Generate Refund ID
      const merchantRefundId = `REF_${Date.now()}`;
      console.log("💸 Refund ID:", merchantRefundId);

      // 5️⃣ Call PhonePe Refund API
      const refundResponse = await axios.post(
        "https://api.phonepe.com/apis/pg/payments/v2/refund",
        {
          merchantRefundId,
          originalMerchantOrderId: order.merchantOrderId,
          amount: Math.round(order.totalAmount * 100), // Convert to paisa
        },
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`, // ✅ FIXED HERE
          },
        }
      );

      console.log("🟣 PhonePe Refund Response:", refundResponse.data);

      // 6️⃣ Update Order in DB
      const updateSql = `
        UPDATE orders
        SET paymentStatus = 'REFUND_PENDING',
            merchantRefundId = ?,
            refundResponse = ?
        WHERE id = ?
      `;

      db.query(
        updateSql,
        [
          merchantRefundId,
          JSON.stringify(refundResponse.data),
          orderId,
        ],
        (updateErr) => {
          if (updateErr) {
            console.error("❌ Refund DB Update Error:", updateErr);
            return res.status(500).json({
              success: false,
              message: "Refund saved but DB update failed",
            });
          }

          console.log("🟢 ===== INITIATE PHONEPE REFUND END =====");

          return res.json({
            success: true,
            message: "Refund initiated successfully",
            refundId: merchantRefundId,
          });
        }
      );
    });
  } catch (error) {
    console.error(
      "🔥 Refund Error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      success: false,
      message: "Refund initiation failed",
    });
  }
};

export const createPhonePeOrderWeb = async (req, res) => {
  const connection = await db.promise().getConnection();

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

    if (!amount || !items?.length) {
      return res.status(400).json({
        success: false,
        message: "Invalid order data",
      });
    }

    const merchantTransactionId = `TXN_${Date.now()}`;
    const merchantOrderId = `ORD_${Date.now()}`;

    await connection.beginTransaction();

    /* INSERT ORDER */
    const [orderResult] = await connection.query(
      `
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
        paymentGateway,
        merchantTransactionId,
        merchantOrderId,
        paymentStatus
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        userId,
        fullName,
        phone,
        address,
        city,
        pincode,
        amount,
        "ONLINE",
        "PHONEPE",
        merchantTransactionId,
        merchantOrderId,
        "PENDING",
      ]
    );

    const orderId = orderResult.insertId;

    const itemValues = items.map((it) => [
      orderId,
      it.id,
      it.name,
      it.price,
      it.qty,
      it.imageUri,
      "Pending",
    ]);

    await connection.query(
      `
      INSERT INTO order_items
      (orderId, productId, productName, price, quantity, imageUrl, itemStatus)
      VALUES ?
      `,
      [itemValues]
    );

    /* CALL PHONEPE */
    const accessToken = await getCachedPhonePeToken();

    const phonePeResponse = await axios.post(
  "https://api.phonepe.com/apis/pg/checkout/v2/pay",
  {
    
    merchantTransactionId,
    merchantOrderId,
    amount: Math.round(amount * 100),
    paymentFlow: { type: "PG_CHECKOUT" },

    //  FRONTEND
    redirectUrl: `https://www.aspirebrand.store/payment-success?orderId=${merchantOrderId}`,
    redirectMode: "REDIRECT",

    //  BACKEND
    callbackUrl: `https://jewellery.aspireths.com/api/phonepe/callback`,
  },
  {
    headers: {
      Authorization: `O-Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
  }
);

console.log("PHONEPE PAY RESPONSE:", phonePeResponse.data);
    const phonePeData = phonePeResponse.data;

    await connection.query(
      `
      UPDATE orders
      SET phonepeResponse = ?
      WHERE id = ?
      `,
      [JSON.stringify(phonePeData), orderId]
    );

    await connection.commit();

    console.log("REDIRECT URL FROM PHONEPE:", phonePeData.redirectUrl);

    return res.json({
  success: true,
  redirectUrl: phonePeData.redirectUrl,
  merchantOrderId,
});

  } catch (error) {
    await connection.rollback();
    console.error("PhonePe Error:", error.response?.data || error.message);

    return res.status(500).json({
      success: false,
      message: "Payment initialization failed",
    });
  } finally {
    connection.release();
  }
};



export const verifyPhonePePaymentWeb = async (req, res) => {
  try {
    const { merchantOrderId } = req.params;

    const accessToken = await getCachedPhonePeToken();

    const response = await axios.get(
      `https://api.phonepe.com/apis/pg/checkout/v2/order/${merchantOrderId}/status?details=true`,
      {
        headers: {
          Authorization: `O-Bearer ${accessToken}`,
        },
      }
    );

    const phonepeData = response.data;
console.log("PHONEPE STATUS RESPONSE:", JSON.stringify(phonepeData, null, 2));
    const state =
      phonepeData?.state ||
      phonepeData?.data?.state;

    if (!state) {
      return res.status(400).json({
        success: false,
        message: "Invalid status response from PhonePe",
      });
    }

    let paymentStatus = "PENDING";

    if (state === "COMPLETED") paymentStatus = "PAID";
    if (state === "FAILED") paymentStatus = "FAILED";

    await db.promise().query(
      `
      UPDATE orders
      SET paymentStatus = ?,
          paidAt = ?,
          phonepeResponse = ?
      WHERE merchantOrderId = ?
      `,
      [
        paymentStatus,
        paymentStatus === "PAID" ? new Date() : null,
        JSON.stringify(phonepeData),
        merchantOrderId,
      ]
    );

    return res.json({
      success: true,
      paymentStatus,
      phonepeState: state,
    });

  } catch (err) {
    console.error("Verify Error:", err.response?.data || err.message);
    res.status(500).json({ success: false });
  }
};

export const phonePeCallback = async (req, res) => {
  try {
    console.log(" CALLBACK HIT");
    console.log("BODY:", JSON.stringify(req.body, null, 2));

    const payload = req.body.payload || req.body;

    const merchantOrderId = payload.merchantOrderId;
    const state = payload.state;

    if (!merchantOrderId) {
      return res.status(400).send("Invalid callback");
    }

    let paymentStatus = "PENDING";

    if (state === "COMPLETED") paymentStatus = "PAID";
    if (state === "FAILED") paymentStatus = "FAILED";

    await db.promise().query(
      `UPDATE orders
       SET paymentStatus = ?, 
           paidAt = ?,
           phonepeResponse = ?
       WHERE merchantOrderId = ?`,
      [
        paymentStatus,
        paymentStatus === "PAID" ? new Date() : null,
        JSON.stringify(req.body),
        merchantOrderId,
      ]
    );

    console.log("✅ Order Updated:", merchantOrderId, paymentStatus);

    res.status(200).send("OK");

  } catch (err) {
    console.error("❌ CALLBACK ERROR:", err);
    res.status(500).send("Error");
  }
};