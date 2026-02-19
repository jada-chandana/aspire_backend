// controllers/orderController.js
import db from "../db.js";

// -----------------------------
// PLACE ORDER (UPDATED FOR PHONEPE)
// -----------------------------
export const placeOrder = (req, res) => {
  console.log("=======================================");
  console.log("📦 PLACE ORDER API HIT");
  console.log("📦 ORDER BODY RECEIVED:", req.body);

  try {
    const userId = req.user?.id;
    console.log("👤 User ID:", userId);

    const {
      fullName,
      phone,
      address,
      city,
      pincode,
      items,
      totalAmount,
      paymentMethod = "COD",
      merchantTransactionId = null,
      merchantOrderId = null,
    } = req.body;

    console.log("💳 Payment Method:", paymentMethod);
    console.log("💰 Total Amount:", totalAmount);
    console.log("📦 Items Count:", items?.length);

    if (
      !fullName ||
      !phone ||
      !address ||
      !city ||
      !pincode ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields",
      });
    }

    // ✅ Payment defaults
    const paymentStatus = "PENDING";
    const paidAt = null;
    const paymentGateway = paymentMethod === "COD" ? null : "PHONEPE";

    const insertOrderSql = `
      INSERT INTO orders 
      (
        user_id,
        fullName,
        phone,
        address,
        city,
        pincode,
        totalAmount,
        paymentMethod,
        paymentGateway,
        merchantTransactionId,
        merchantOrderId,
        paymentStatus,
        paidAt
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(
      insertOrderSql,
      [
        userId,
        fullName,
        phone,
        address,
        city,
        pincode,
        totalAmount,
        paymentMethod,
        paymentGateway,
        merchantTransactionId,
        merchantOrderId,
        paymentStatus,
        paidAt,
      ],
      (err, orderResult) => {
        if (err) {
          console.error("❌ Order insert error:", err);
          return res.status(500).json({
            success: false,
            error: err.message,
          });
        }

        const orderId = orderResult.insertId;

        const values = items.map((it) => [
          orderId,
          it.id,
          it.name,
          it.price,
          it.qty,
          it.imageUri,
          "Pending",
        ]);

        db.query(
          `
          INSERT INTO order_items
          (orderId, productId, productName, price, quantity, imageUrl, itemStatus)
          VALUES ?
          `,
          [values],
          (err2) => {
            if (err2) {
              console.error("❌ Order items insert error:", err2);
              return res.status(500).json({
                success: false,
                error: err2.message,
              });
            }

            return res.json({
              success: true,
              orderId,
              paymentStatus,
            });
          }
        );
      }
    );
  } catch (error) {
    console.error("❌ Place order fatal error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};





// controllers/orderController.js
export const getMyOrders = (req, res) => {
  const userId = req.user.id;

  const sql = `
    SELECT * FROM orders 
    WHERE user_id = ?
    ORDER BY id DESC
  `;

  db.query(sql, [userId], (err, orders) => {
    if (err) {
      console.error("DB error:", err);
      return res.status(500).json({ success: false });
    }

    if (orders.length === 0) {
      return res.json({ success: true, orders: [] });
    }

    const orderIds = orders.map(o => o.id);

    const itemsSql = `SELECT * FROM order_items WHERE orderId IN (?)`;

    db.query(itemsSql, [orderIds], (err2, items) => {
      const result = orders.map(o => ({
        ...o,
        items: items.filter(i => i.orderId === o.id),
      }));

      res.json({ success: true, orders: result });
    });
  });
};







// -----------------------------
// GET ALL ORDERS
// -----------------------------
export const getAllOrders = (req, res) => {
  try {
    const phoneFilter = req.query.phone;

    let ordersSql = `SELECT * FROM orders`;
    const params = [];

    if (phoneFilter) {
      ordersSql += ` WHERE phone = ?`;
      params.push(phoneFilter);
    }

    ordersSql += ` ORDER BY createdAt DESC`;

    db.query(ordersSql, params, (err, orders) => {
      if (err) {
        console.error("DB error:", err);
        return res.status(500).json({ success: false, message: "DB error" });
      }

      if (orders.length === 0) {
        return res.json({ success: true, orders: [] });
      }

      const orderIds = orders.map(o => o.id);

      const itemsSql = `
        SELECT * FROM order_items 
        WHERE orderId IN (${orderIds.map(() => "?").join(",")})
      `;

      db.query(itemsSql, orderIds, (err2, itemsRows) => {
        if (err2) {
          console.error("Items DB error:", err2);
          return res.status(500).json({ success: false, message: "DB error" });
        }

        // 🔥 Group items by orderId
        const grouped = {};
        itemsRows.forEach(ir => {
          if (!grouped[ir.orderId]) grouped[ir.orderId] = [];

          grouped[ir.orderId].push({
            id: ir.id,
            productId: ir.productId,
            productName: ir.productName,
            price: ir.price,
            quantity: ir.quantity,
            imageUrl: ir.imageUrl,
            itemStatus: ir.itemStatus || "Pending",
          });
        });

        // ✅ FINAL RESPONSE
        const result = orders.map(o => ({
          id: o.id,
          orderNumber: o.orderNumber || null,

          // 👤 customer
          fullName: o.fullName,
          phone: o.phone,
          address: o.address,
          city: o.city,
          pincode: o.pincode,

          // 💰 payment
          paymentMethod: o.paymentMethod || "COD",
          paymentStatus: o.paymentStatus || "Pending",
          transactionId: o.transactionId || null,

          // 📦 order
          totalAmount: o.totalAmount,
          orderStatus: o.orderStatus,
          createdAt: o.createdAt,

          // 🧾 items
          items: grouped[o.id] || [],
        }));

        return res.json({ success: true, orders: result });
      });
    });
  } catch (error) {
    console.error("Server error:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};



// -----------------------------
// GET ORDER BY ID
// -----------------------------
export const getOrderById = (req, res) => {
  try {
    const orderId = req.params.id;

    const orderSql = `SELECT * FROM orders WHERE id = ?`;

    db.query(orderSql, [orderId], (err, orders) => {
      if (err) {
        console.error("DB error:", err);
        return res.status(500).json({ success: false, message: "DB error" });
      }

      if (!orders.length) {
        return res.status(404).json({ success: false, message: "Order not found" });
      }

      const order = orders[0];

      const itemsSql = `SELECT * FROM order_items WHERE orderId = ?`;

      db.query(itemsSql, [orderId], (err2, itemsRows) => {
        if (err2) {
          console.error("Items DB error:", err2);
          return res.status(500).json({ success: false, message: "DB error" });
        }

        return res.json({
          success: true,
          order: {
            id: order.id,
            orderNumber: order.orderNumber || null,

            // 👤 customer
            fullName: order.fullName,
            phone: order.phone,
            address: order.address,
            city: order.city,
            pincode: order.pincode,

            // 💰 payment
            paymentMethod: order.paymentMethod || "COD",
            paymentStatus: order.paymentStatus || "Pending",
            transactionId: order.transactionId || null,

            // 📦 order
            totalAmount: order.totalAmount,
            orderStatus: order.orderStatus,
            createdAt: order.createdAt,

            // 🧾 items
            items: itemsRows.map(ir => ({
              id: ir.id,
              productId: ir.productId,
              productName: ir.productName,
              price: ir.price,
              quantity: ir.quantity,
              imageUrl: ir.imageUrl,
              itemStatus: ir.itemStatus || "Pending",
            })),
          },
        });
      });
    });
  } catch (error) {
    console.error("Server error:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};


// -----------------------------
// UPDATE FULL ORDER STATUS
// -----------------------------
export const updateOrderStatus = (req, res) => {
  try {
    const orderId = req.params.id;
    const { status } = req.body;

    const valid = ['Pending','Confirmed','Shipped','Delivered','Cancelled'];
    if (!status || !valid.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    const updateSql = `UPDATE orders SET orderStatus = ? WHERE id = ?`;
    db.query(updateSql, [status, orderId], (err) => {
      if (err) return res.status(500).json({ success: false, message: "DB error" });

      return res.json({
        success: true,
        message: "Order status updated",
        orderId: Number(orderId),
        status
      });
    });

  } catch (error) {
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

// -----------------------------
// UPDATE INDIVIDUAL ITEM STATUS
// -----------------------------
export const updateItemStatus = (req, res) => {
  try {
    const { orderId, itemId } = req.params;
    const { status } = req.body;

    const valid = ['Pending','Confirmed','Shipped','Delivered','Cancelled'];
    if (!status || !valid.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    const sql = `
      UPDATE order_items 
      SET itemStatus = ? 
      WHERE id = ? AND orderId = ?
    `;

    db.query(sql, [status, itemId, orderId], (err) => {
      if (err) return res.status(500).json({ success: false, message: "DB error" });

      return res.json({
        success: true,
        message: "Item status updated",
        orderId: Number(orderId),
        itemId: Number(itemId),
        status
      });
    });

  } catch (error) {
    return res.status(500).json({ success: false, message: "Server error" });
  }
};