// controllers/cartController.js
import db from "../db.js";

/* ================= ADD TO CART ================= */
export const addToCart = async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, price, quantity } = req.body;

    if (!productId || !price) {
      return res.status(400).json({ message: "Missing fields" });
    }

    const qty = quantity || 1;

    await db.promise().query(
      `INSERT INTO cart (userId, productId, quantity, price)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = quantity + ?`,
      [userId, productId, qty, price, qty]
    );

    res.status(200).json({ message: "Added to cart successfully" });

  } catch (error) {
    console.error("Add to cart error:", error);
    res.status(500).json({ message: "Server error" });
  }
};


/* ================= GET CART ================= */
export const getCart = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const [rows] = await db.promise().query(
      `SELECT c.id, c.productId, c.quantity, c.price,
              s.subCategaryname,
              s.image_1
       FROM cart c
       JOIN subcategories s ON c.productId = s.id
       WHERE c.userId = ?`,
      [userId]
    );

    res.json(rows);

  } catch (error) {
    console.error("Get cart error:", error);
    res.status(500).json({ message: "Server error" });
  }
};


/* ================= UPDATE QUANTITY ================= */
export const updateCartQuantity = async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, type } = req.body;

    if (!productId || !type) {
      return res.status(400).json({ message: "Missing fields" });
    }

    if (type === "increment") {
      await db.promise().query(
        `UPDATE cart 
         SET quantity = quantity + 1 
         WHERE userId = ? AND productId = ?`,
        [userId, productId]
      );
    }

    if (type === "decrement") {
      await db.promise().query(
        `UPDATE cart 
         SET quantity = quantity - 1 
         WHERE userId = ? AND productId = ? AND quantity > 1`,
        [userId, productId]
      );
    }

    res.json({ message: "Quantity updated" });

  } catch (error) {
    console.error("Update qty error:", error);
    res.status(500).json({ message: "Server error" });
  }
};



/* ================= DELETE SINGLE ITEM ================= */
export const removeCartItem = async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId } = req.params;

    await db.promise().query(
      `DELETE FROM cart 
       WHERE userId = ? AND productId = ?`,
      [userId, productId]
    );

    res.json({ message: "Item removed successfully" });

  } catch (error) {
    console.error("Remove item error:", error);
    res.status(500).json({ message: "Server error" });
  }
};


/* ================= CLEAR FULL CART ================= */
export const clearCart = async (req, res) => {
  try {
    const userId = req.user.id;

    await db.promise().query(
      `DELETE FROM cart WHERE userId = ?`,
      [userId]
    );

    res.json({ message: "Cart cleared successfully" });

  } catch (error) {
    console.error("Clear cart error:", error);
    res.status(500).json({ message: "Server error" });
  }
};


/* ================= BULK DELETE ================= */
export const bulkDeleteCart = async (req, res) => {
  try {
    const userId = req.user.id;
    const { productIds } = req.body;

    if (!productIds || !Array.isArray(productIds) || productIds.length === 0) {
      return res.status(400).json({ message: "Invalid product IDs" });
    }

    await db.promise().query(
      `DELETE FROM cart 
       WHERE userId = ? 
       AND productId IN (?)`,
      [userId, productIds]
    );

    res.json({ message: "Selected items deleted" });

  } catch (error) {
    console.error("Bulk delete error:", error);
    res.status(500).json({ message: "Server error" });
  }
};
