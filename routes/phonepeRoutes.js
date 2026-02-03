import express from "express";
import {
  createPhonePeOrder,
  phonePeCallback,
} from "../controllers/phonepeController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

/**
 * CREATE ORDER TOKEN (Mobile SDK)
 * Frontend → Backend → PhonePe
 */
router.post("/create-order", verifyToken, createPhonePeOrder);

/**
 * CALLBACK (PhonePe → Backend)
 */
router.post("/callback", phonePeCallback);

export default router;
