import express from "express";
import { createPhonePeOrder } from "../controllers/phonepeController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/pay", authMiddleware, createPhonePeOrder);

export default router;
