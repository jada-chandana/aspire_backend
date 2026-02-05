import express from "express";
import { startPhonePePayment } from "../controllers/phonepeController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/start", authMiddleware, startPhonePePayment);
// router.post("/callback", phonePeCallback);

export default router;
