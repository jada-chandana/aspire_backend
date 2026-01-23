import express from "express";
import {
  createRazorpayOrder,
  verifyRazorpayPayment,
} from "../controllers/paymentController.js";

const router = express.Router();

// Create Razorpay + DB Order
router.post("/create-order", createRazorpayOrder);

// Verify payment + update DB
router.post("/verify", verifyRazorpayPayment);

export default router;
