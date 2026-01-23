import Razorpay from "razorpay";
import crypto from "crypto";
import db from "../db.js";

/* ==============================
   RAZORPAY INSTANCE
============================== */
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

/* ==============================
   CREATE ORDER (DB + RAZORPAY)
============================== */
export const createRazorpayOrder = async (req, res) => {
  try {
    const {
      user_id,
      fullName,
      phone,
      address,
      city,
      pincode,
      amount,
    } = req.body;

    // ✅ LOG 1: WHAT FRONTEND SENT
    console.log("👉 AMOUNT RECEIVED FROM FRONTEND:", amount, typeof amount);

    if (!amount || !fullName || !phone || !address || !city || !pincode) {
      return res
        .status(400)
        .json({ success: false, message: "Missing order data" });
    }

    // 1. INSERT ORDER INTO DB (PENDING)
    db.query(
      `INSERT INTO orders 
       (user_id, fullName, phone, address, city, pincode, totalAmount, paymentMethod, paymentStatus)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ONLINE', 'PENDING')`,
      [user_id || null, fullName, phone, address, city, pincode, amount],
      async (err, result) => {
        if (err) {
          console.error("DB INSERT ERROR:", err);
          return res
            .status(500)
            .json({ success: false, message: "DB insert failed" });
        }

        const dbOrderId = result.insertId;

        try {
          // ✅ LOG 2: FINAL AMOUNT IN PAISE
          const finalAmount = Math.round(Number(amount) * 100);
          console.log("👉 FINAL AMOUNT (PAISE):", finalAmount);

          // 2. CREATE RAZORPAY ORDER
          const razorOrder = await razorpay.orders.create({
            amount: finalAmount,
            currency: "INR",
            receipt: `rcpt_${dbOrderId}`,
          });

          // ✅ LOG 3: RAZORPAY ORDER RESPONSE
          console.log("👉 RAZORPAY ORDER:", razorOrder);

          // 3. SAVE RAZORPAY ORDER ID IN DB
          db.query(
            `UPDATE orders SET razorpayOrderId=? WHERE id=?`,
            [razorOrder.id, dbOrderId]
          );

          return res.json({
            success: true,
            razorpayOrderId: razorOrder.id,
            dbOrderId,
          });
        } catch (rzErr) {
          console.error("RAZORPAY ERROR:", rzErr);
          return res
            .status(500)
            .json({ success: false, message: "Razorpay order failed" });
        }
      }
    );
  } catch (error) {
    console.error("CREATE ORDER ERROR:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};


/* ==============================
   VERIFY PAYMENT + UPDATE DB
============================== */
export const verifyRazorpayPayment = (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      dbOrderId,
    } = req.body;

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature ||
      !dbOrderId
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Missing payment data" });
    }

    // VERIFY SIGNATURE
    const body = `${razorpay_order_id}|${razorpay_payment_id}`;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid signature" });
    }

    // UPDATE PAYMENT STATUS IN DB
    db.query(
      `UPDATE orders 
       SET paymentStatus='PAID', razorpayPaymentId=? 
       WHERE id=?`,
      [razorpay_payment_id, dbOrderId],
      (err) => {
        if (err) {
          console.error("DB UPDATE ERROR:", err);
          return res
            .status(500)
            .json({ success: false, message: "DB update failed" });
        }

        return res.json({ success: true, message: "Payment verified" });
      }
    );
  } catch (error) {
    console.error("VERIFY ERROR:", error);
    res.status(500).json({ success: false, message: "Verification failed" });
  }
};
