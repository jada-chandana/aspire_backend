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

export const initiatePhonePeRefund = async (req, res) => {
  console.log("🟢 ===== INITIATE PHONEPE REFUND START =====");

  const connection = await db.promise().getConnection();

  try {
    const { orderId } = req.params;
    console.log("🆔 Order ID:", orderId);

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "orderId required",
      });
    }

    await connection.beginTransaction();

    // 🔒 Lock row
    const [orders] = await connection.query(
      "SELECT * FROM orders WHERE id = ? FOR UPDATE",
      [orderId]
    );

    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    const order = orders[0];

    console.log("📦 Order Details From DB:");
    console.log("   - totalAmount:", order.totalAmount);
    console.log("   - paymentStatus:", order.paymentStatus);
    console.log("   - merchantOrderId:", order.merchantOrderId);

    // ❌ Prevent double refund
    if (
      order.paymentStatus === "REFUND_PENDING" ||
      order.paymentStatus === "REFUNDED"
    ) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Refund already initiated",
      });
    }

    if (
      order.paymentMethod !== "ONLINE" ||
      order.paymentStatus !== "PAID"
    ) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Refund not allowed for this order",
      });
    }

    if (!order.merchantOrderId) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Original merchant order ID missing",
      });
    }

    // 🔐 Get OAuth token
    const accessToken = await getCachedPhonePeToken();
    if (!accessToken) {
      await connection.rollback();
      return res.status(500).json({
        success: false,
        message: "PhonePe authorization failed",
      });
    }

    /* ======================================================
       🔥 IMPORTANT FIX
       Use ACTUAL PAID AMOUNT from PhonePe response
    ====================================================== */

    let paidAmountInPaisa = 0;

    if (order.phonepeResponse) {
      try {
        const phonepeData = JSON.parse(order.phonepeResponse);
        paidAmountInPaisa = phonepeData.amount || 0;
      } catch (e) {
        console.log("⚠️ Failed to parse phonepeResponse");
      }
    }

    // Fallback if not stored
    if (!paidAmountInPaisa) {
      paidAmountInPaisa = Math.round(Number(order.totalAmount) * 100);
    }

    if (paidAmountInPaisa <= 0) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Invalid refund amount",
      });
    }

    console.log("💰 Final Refund Amount (Paisa):", paidAmountInPaisa);

    // 🆔 Refund ID
    const merchantRefundId = `REF_${orderId}_${Date.now()}`;

    const payload = {
      merchantRefundId,
      originalMerchantOrderId: order.merchantOrderId,
      amount: paidAmountInPaisa,
    };

    console.log("📤 Refund Payload:", payload);

    // 💳 Call PhonePe Refund API
    const refundResponse = await axios.post(
      "https://api.phonepe.com/apis/pg/payments/v2/refund",
      payload,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
      }
    );

    console.log("📥 PhonePe Refund Response:", refundResponse.data);

    const phonepeRefundId = refundResponse.data?.refundId || null;
    const refundState = refundResponse.data?.state || "PENDING";

    // 📝 Update DB
    await connection.query(
      `UPDATE orders
       SET paymentStatus = 'REFUND_PENDING',
           merchantRefundId = ?,
           phonepeRefundId = ?,
           refundAmount = ?,
           refundState = ?,
           refundedAt = NOW()
       WHERE id = ?`,
      [
        merchantRefundId,
        phonepeRefundId,
        paidAmountInPaisa / 100,
        refundState,
        orderId,
      ]
    );

    await connection.commit();

    console.log("🟢 ===== INITIATE PHONEPE REFUND SUCCESS =====");

    return res.status(200).json({
      success: true,
      message: "Refund initiated successfully",
      refundId: merchantRefundId,
      state: refundState,
    });

  } catch (error) {
    await connection.rollback();

    console.log("🔥 ===== REFUND ERROR =====");
    console.log(error.response?.data || error.message);

    return res.status(500).json({
      success: false,
      message: "Refund initiation failed",
      debug: error.response?.data || error.message,
    });
  } finally {
    connection.release();
  }
};


/* ======================================================
   CHECK PHONEPE REFUND STATUS
====================================================== */

export const checkPhonePeRefundStatus = async (req, res) => {
  console.log("🟢 ===== CHECK PHONEPE REFUND STATUS START =====");

  try {
    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "orderId required",
      });
    }

    // 1️⃣ Fetch order
    const [orders] = await db.promise().query(
      "SELECT * FROM orders WHERE id = ?",
      [orderId]
    );

    if (!orders.length) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    const order = orders[0];

    if (!order.merchantRefundId) {
      return res.status(400).json({
        success: false,
        message: "Refund not initiated for this order",
      });
    }

    // 2️⃣ OAuth Token
    const accessToken = await getCachedPhonePeToken();
    if (!accessToken) {
      return res.status(500).json({
        success: false,
        message: "PhonePe authorization failed",
      });
    }

    // 3️⃣ Call Refund Status API
    const response = await axios.get(
      `https://api.phonepe.com/apis/pg/payments/v2/refund/${order.merchantRefundId}/status`,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `O-Bearer ${accessToken}`,
        },
      }
    );

    const refundData = response.data;

    console.log("📥 Refund Status Response:", refundData);

    const {
      state,
      errorCode,
      detailedErrorCode,
      amount,
      rail,
      instrument,
      refundId,
    } = refundData;

    /* ======================================================
       4️⃣ Map PhonePe State → Internal Payment Status
    ====================================================== */

    let newPaymentStatus = order.paymentStatus;

    switch (state) {
      case "COMPLETED":
        newPaymentStatus = "REFUNDED";
        break;

      case "FAILED":
        newPaymentStatus = "PAID"; // revert back
        break;

      case "PENDING":
        newPaymentStatus = "REFUND_PENDING";
        break;

      default:
        newPaymentStatus = "REFUND_PENDING";
    }

    /* ======================================================
       5️⃣ Update Database With Full Details
    ====================================================== */

    await db.promise().query(
      `UPDATE orders
       SET paymentStatus = ?,
           refundState = ?,
           refundErrorCode = ?,
           refundDetailedErrorCode = ?,
           refundAmount = ?,
           phonepeRefundId = ?,
           refundRail = ?,
           refundInstrument = ?,
           refundResponse = ?
       WHERE id = ?`,
      [
        newPaymentStatus,
        state,
        errorCode || null,
        detailedErrorCode || null,
        amount ? amount / 100 : null, // convert paisa → rupees
        refundId || null,
        rail ? JSON.stringify(rail) : null,
        instrument ? JSON.stringify(instrument) : null,
        JSON.stringify(refundData),
        orderId,
      ]
    );

    console.log("🟢 ===== CHECK PHONEPE REFUND STATUS END =====");

    return res.json({
      success: true,
      refundState: state,
      paymentStatus: newPaymentStatus,
      errorCode: errorCode || null,
    });

  } catch (error) {
    console.log(
      "🔥 Refund Status Error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      success: false,
      message: "Refund status check failed",
      debug: error.response?.data || error.message,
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
    
    merchantOrderId,
    amount: Math.round(amount * 100),
    paymentFlow: {
      type: "PG_CHECKOUT",
      merchantUrls: {
        redirectUrl: `https://www.aspirebrand.store/payment-success?orderId=${merchantOrderId}`,
        
      }
    }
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
    const redirectUrl =
      phonePeData.redirectUrl ||
      phonePeData.data?.redirectUrl;

    if (!redirectUrl) {
      throw new Error("Redirect URL missing from PhonePe response");
    }

    return res.json({
      success: true,
      redirectUrl,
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

    /* ================= GET EXISTING ORDER ================= */
    const [existingOrder] = await db.promise().query(
      `SELECT id, user_id, paymentStatus 
       FROM orders 
       WHERE merchantOrderId = ?`,
      [merchantOrderId]
    );

    if (!existingOrder.length) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    const orderId = existingOrder[0].id;
    const userId = existingOrder[0].user_id;
    const alreadyPaid = existingOrder[0].paymentStatus === "PAID";

    /* ================= UPDATE ORDER STATUS ================= */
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

    /* ================= DELETE PURCHASED ITEMS FROM CART ================= */
    if (paymentStatus === "PAID" && !alreadyPaid) {

      const [orderedItems] = await db.promise().query(
        `SELECT productId FROM order_items WHERE orderId = ?`,
        [orderId]
      );

      const productIds = orderedItems.map(item => item.productId);

      if (productIds.length > 0) {
        await db.promise().query(
          `DELETE FROM cart 
           WHERE userId = ? 
           AND productId IN (?)`,
          [userId, productIds]
        );
      }
    }

    /* ================= RETURN ORDER DETAILS ================= */
    const [order] = await db.promise().query(
      `SELECT id, merchantOrderId, totalAmount, paymentStatus 
       FROM orders 
       WHERE id = ?`,
      [orderId]
    );

    const [items] = await db.promise().query(
      `SELECT productName, price, quantity, imageUrl 
       FROM order_items 
       WHERE orderId = ?`,
      [orderId]
    );

    return res.json({
      success: true,
      paymentStatus,
      phonepeState: state,
      order: order[0],
      items,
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
