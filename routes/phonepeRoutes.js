import express from "express";
import { createPhonePeOrder ,updatePaymentSuccess  } from "../controllers/phonepeController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/pay", authMiddleware, createPhonePeOrder);
router.post("/payment-success", authMiddleware, updatePaymentSuccess);
export default router;
