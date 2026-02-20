import express from "express";
import {
  createPhonePeOrder,
  verifyPhonePePayment,
    createPhonePeOrderWeb,
    phonePeCallback,
    verifyPhonePePaymentWeb,
} from "../controllers/phonepeController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Step 1 → Create PhonePe Order
router.post("/pay", authMiddleware, createPhonePeOrder);
router.post("/webpay", authMiddleware, createPhonePeOrderWeb);
// Step 2 → Verify Payment Status (After SDK success)
router.get(
  "/status/:merchantOrderId",
  authMiddleware,
  verifyPhonePePayment
);

router.post("/callback", phonePeCallback);
router.get("/webstatus/:merchantOrderId", verifyPhonePePaymentWeb);

export default router;