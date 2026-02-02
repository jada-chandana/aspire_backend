import express from "express";
import {
  createPhonePePayment,
  phonePeRedirect,
  phonePeCallback,
} from "../controllers/phonepeController.js";
import { verifyToken }   from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/create-payment", verifyToken, createPhonePePayment);
router.post("/redirect", phonePeRedirect);
router.post("/callback", phonePeCallback);

export default router;
