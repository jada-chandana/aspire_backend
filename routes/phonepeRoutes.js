import express from "express";
import {
  createPhonePeOrder,
  verifyPhonePePayment,
    createPhonePeOrderWeb,
    phonePeCallback,
    verifyPhonePePaymentWeb,
    initiatePhonePeRefund,
    checkPhonePeRefundStatus,
} from "../controllers/phonepeController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Step 1 → Create PhonePe Order
router.post("/pay", authMiddleware, createPhonePeOrder);

// Step 2 → Verify Payment Status (After SDK success)
router.get(
  "/status/:merchantOrderId",
  authMiddleware,
  verifyPhonePePayment
);
//  Step 3 → Initiate Refund
router.put(
  "/refund/:orderId",
  authMiddleware,
  initiatePhonePeRefund
);


router.get("/refund-status/:orderId", checkPhonePeRefundStatus);
//wesite routes
router.post("/webpay", authMiddleware, createPhonePeOrderWeb);
router.get("/webstatus/:merchantOrderId", verifyPhonePePaymentWeb);
router.post("/callback", phonePeCallback);

export default router;