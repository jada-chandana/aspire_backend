import axios from "axios";
import crypto from "crypto";
import db from "../db.js";

// 1 CREATE PHONEPE PAYMENT
export const createPhonePePayment = (req, res) => {
  try {
    const userId = req.user.id;
    const { amount, orderId } = req.body;

    if (!amount || amount <= 0 || !orderId) {
      return res.status(400).json({
        success: false,
        message: "Invalid amount or missing orderId",
      });
    }

    const merchantTransactionId = `TXN_${Date.now()}`;

    // 1 Save transaction
    db.query(
      `INSERT INTO phonepe_transactions 
       (userId, orderId, merchantTransactionId, amount, status)
       VALUES (?, ?, ?, ?, 'PENDING')`,
      [userId, orderId, merchantTransactionId, amount],
      async (err) => {
        if (err) {
          console.error("❌ DB Insert Error:", err);
          return res.status(500).json({
            success: false,
            message: "Failed to save transaction",
          });
        }

        try {
          // 2 Prepare PhonePe payload
          const payload = {
            merchantId: process.env.PHONEPE_MERCHANT_ID,
            merchantTransactionId,
            merchantUserId: `USER_${userId}`,
            amount: amount * 100, // Paise
            redirectUrl: process.env.PHONEPE_REDIRECT_URL,
            redirectMode: "POST",
            callbackUrl: process.env.PHONEPE_CALLBACK_URL,
            paymentInstrument: { type: "PAY_PAGE" },
          };

          const base64Payload = Buffer.from(
            JSON.stringify(payload)
          ).toString("base64");

          const stringToHash =
            base64Payload + "/pg/v1/pay" + process.env.PHONEPE_SALT_KEY;

          const checksum =
            crypto.createHash("sha256").update(stringToHash).digest("hex") +
            "###" +
            process.env.PHONEPE_SALT_INDEX;

          const response = await axios.post(
            "https://api.phonepe.com/apis/hermes/pg/v1/pay",
            { request: base64Payload },
            {
              headers: {
                "Content-Type": "application/json",
                "X-VERIFY": checksum,
              },
            }
          );

          return res.json({
            success: true,
            paymentUrl:
              response.data.data.instrumentResponse.redirectInfo.url,
            merchantTransactionId,
          });
        } catch (apiErr) {
          console.error("❌ PhonePe API Error:", apiErr.response?.data || apiErr);
          return res.status(500).json({
            success: false,
            message: "PhonePe payment initiation failed",
          });
        }
      }
    );
  } catch (err) {
    console.error("❌ PhonePe Payment Fatal Error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};


// 2 PHONEPE CALLBACK
export const phonePeCallback = (req, res) => {
  try {
    const { response } = req.body;

    if (!response) return res.status(400).send("Invalid callback");

    const decoded = JSON.parse(
      Buffer.from(response, "base64").toString("utf8")
    );

    console.log("📩 PhonePe Callback Decoded:", decoded);

    const { merchantTransactionId, state } = decoded.data;

    const paymentStatus = state === "COMPLETED" ? "PAID" : "FAILED";

    //  UPDATE TRANSACTION
    db.query(
      `UPDATE phonepe_transactions 
       SET status = ? 
       WHERE merchantTransactionId = ?`,
      [paymentStatus, merchantTransactionId],
      (err) => {
        if (err) {
          console.error("❌ Transaction Update Error:", err);
          return res.status(500).send("ERROR");
        }

        //  UPDATE ORDER
        db.query(
          `UPDATE orders 
           SET paymentStatus = ?, paymentMethod = 'PHONEPE'
           WHERE id = (
             SELECT orderId FROM phonepe_transactions 
             WHERE merchantTransactionId = ?
           )`,
          [paymentStatus, merchantTransactionId],
          (err2) => {
            if (err2) {
              console.error("❌ Order Update Error:", err2);
              return res.status(500).send("ERROR");
            }

            return res.status(200).send("OK");
          }
        );
      }
    );
  } catch (err) {
    console.error("❌ Callback Fatal Error:", err);
    return res.status(500).send("ERROR");
  }
};
export const phonePeRedirect = (req, res) => {
  // Deep link back to app
  res.redirect("aspirebrand://payment-status");
};
