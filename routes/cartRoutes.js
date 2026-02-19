import express from "express";
import {
  addToCart,
  getCart,
  removeCartItem,
  clearCart,
  updateCartQuantity,
  bulkDeleteCart,
} from "../controllers/cartController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

/* ================= ADD TO CART ================= */
router.post("/add", authMiddleware, addToCart);

/* ================= GET CART ================= */
router.get("/", authMiddleware, getCart);

/* ================= UPDATE QUANTITY ================= */
router.put("/update", authMiddleware, updateCartQuantity);

/* ================= CLEAR FULL CART ================= */
router.delete("/clear", authMiddleware, clearCart);

/* ================= BULK DELETE ================= */
router.delete("/bulk-delete", authMiddleware, bulkDeleteCart);

/* ================= DELETE SINGLE ITEM (KEEP LAST) ================= */
router.delete("/:productId", authMiddleware, removeCartItem);

export default router;
