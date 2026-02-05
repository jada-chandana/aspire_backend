// controllers/phonepeController.js
import axios from "axios";
import db from "../db.js";

export const startPhonePePayment = async (req, res) => {
  console.log("\n================ PHONEPE V2 START ================");

  try {
    // 🔹 BASIC REQUEST LOGS
    console.log("User from token:", req.user);
    console.log("Request body:", req.body);

    const userId = req.user?.id;
    const { orderId, amount } = req.body;

    if (!userId || !orderId || !amount) {
      console.error("❌ Missing required fields", {
        userId,
        orderId,
        amount,
      });
      return res.status(400).json({
        success: false,
        message: "Missing orderId / amount / user",
      });
    }

    const merchantTransactionId = "TXN_" + Date.now();
    console.log("Generated merchantTransactionId:", merchantTransactionId);

    // 🔹 UPDATE ORDER (CALLBACK STYLE — FIXED)
    console.log("Updating order in DB...");

    db.query(
      `UPDATE orders
       SET paymentMethod='ONLINE',
           paymentStatus='PENDING',
           razorpayOrderId=?
       WHERE id=? AND user_id=?`,
      [merchantTransactionId, orderId, userId],
      async (err, result) => {
        if (err) {
          console.error("❌ DB Update Error:", err);
          return res.status(500).json({
            success: false,
            message: "Database update failed",
          });
        }

        console.log("✅ Order updated successfully:", result);

        try {
          // 🔹 1. FETCH OAUTH TOKEN (V2)
          console.log("Fetching PhonePe OAuth token...");
          console.log("Client ID:", process.env.PHONEPE_CLIENT_ID);
          console.log("Merchant ID:", process.env.PHONEPE_MERCHANT_ID);

          const tokenRes = await axios.post(
            "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token",
            new URLSearchParams({
              client_id: process.env.PHONEPE_CLIENT_ID,
              client_secret: process.env.PHONEPE_CLIENT_SECRET,
              client_version: 1,
              grant_type: "client_credentials",
            }),
            {
              headers: {
                "Content-Type": "application/x-www-form-urlencoded",
              },
            }
          );

          console.log("OAuth token response:", tokenRes.data);

          const accessToken = tokenRes.data?.access_token;
          if (!accessToken) {
            console.error("❌ Access token missing");
            throw new Error("Failed to fetch access token");
          }

          // 🔹 2. CREATE PHONEPE PAYLOAD (V2)
          const payload = {
            merchantId: process.env.PHONEPE_MERCHANT_ID, // MID
            merchantTransactionId,
            merchantUserId: String(userId),
            amount: amount * 100, // paise
            redirectUrl: "https://agmall.com/api/phonepe/callback",
            redirectMode: "POST",
            paymentInstrument: {
              type: "PAY_PAGE",
            },
          };

          console.log("✅ Final PhonePe Payload (OBJECT):");
          console.log(JSON.stringify(payload, null, 2));

          console.log("================ PHONEPE V2 END =================\n");

          // 🔹 SEND OBJECT TO APP
          return res.json({
            success: true,
            payload, // ✅ JSON OBJECT
            merchantTransactionId,
          });

        } catch (apiErr) {
          console.error("\n❌ PHONEPE V2 API ERROR ❌");
          if (apiErr.response) {
            console.error("Status:", apiErr.response.status);
            console.error("Data:", apiErr.response.data);
          } else {
            console.error(apiErr);
          }

          return res.status(500).json({
            success: false,
            message: "PhonePe OAuth / payload creation failed",
          });
        }
      }
    );
  } catch (err) {
    console.error("\n❌ PHONEPE V2 ERROR ❌", err);
    return res.status(500).json({
      success: false,
      message: "PhonePe payment init failed",
    });
  }
};
