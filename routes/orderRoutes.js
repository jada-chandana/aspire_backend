// routes/orderRoutes.js
import express from "express";
import {
  placeOrder,
  getAllOrders,
  getOrderById,
  updateOrderStatus,
  updateItemStatus,
  getMyOrders,
  confirmOrderAndCreateShipment,
} from "../controllers/orderController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

// CREATE
router.post("/add", verifyToken, placeOrder);

// READ
router.get("/my-orders", verifyToken, getMyOrders); // 👈 MOVE UP
router.get("/", getAllOrders);
router.get("/:id", getOrderById);

// UPDATE
router.put("/:id/status", updateOrderStatus);
router.put("/:orderId/items/:itemId/status", updateItemStatus);
router.put("/confirm/:id", confirmOrderAndCreateShipment);

export default router;
