import db from "../db.js";
import axios from "axios";
/* =========================================================
   PLACE ORDER (Transaction Safe + iThink Ready)
========================================================= */
export const placeOrder = async (req, res) => {
  const connection = await db.promise().getConnection();

  try {
    const userId = req.user?.id || 1;
    const userEmail = req.user?.email || "akash@example.com";

    const { fullName, phone, address, city, pincode, items, totalAmount, paymentMethod } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Items required" });
    }

    await connection.beginTransaction();

    // 1️⃣ Insert order (Pending)
    const [orderResult] = await connection.execute(
      `INSERT INTO orders
        (user_id, fullName, phone, address, city, pincode, totalAmount, paymentMethod, paymentStatus, orderStatus)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, fullName, phone, address, city, pincode, totalAmount, paymentMethod, "PENDING", "Pending"]
    );

    const orderId = orderResult.insertId;

    // 2️⃣ Insert items
    for (const it of items) {
      await connection.execute(
        `INSERT INTO order_items
         (orderId, productId, productName, price, quantity, imageUrl, itemStatus)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orderId, it.id, it.name, it.price, it.qty, it.imageUri || "", "Pending"]
      );
    }

    await connection.commit();
    connection.release();

    return res.json({
      success: true,
      message: "Order created successfully. Waiting for admin confirmation.",
      orderId,
    });

  } catch (error) {
    await connection.rollback();
    connection.release();
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* =========================================================
   BATCH UPDATE ITEM STATUS
========================================================= */
export const updateItemsStatusBatch = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0)
      return res.status(400).json({ success: false, message: "No items provided" });

    const validStatuses = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];

    // Update items in DB
    for (const item of items) {
      if (!validStatuses.includes(item.status)) {
        return res.status(400).json({ success: false, message: `Invalid status: ${item.status}` });
      }
      await db.promise().query(
        `UPDATE order_items SET itemStatus=? WHERE id=? AND orderId=?`,
        [item.status, item.id, orderId]
      );
    }

    // Fetch updated order and items
    const [[order]] = await db.promise().query(`SELECT * FROM orders WHERE id=?`, [orderId]);
    const [orderItems] = await db.promise().query(`SELECT * FROM order_items WHERE orderId=?`, [orderId]);

    if (!order) return res.status(404).json({ success: false, message: "Order not found" });

    const shipmentDateStr = new Date().toISOString().slice(0, 19).replace("T", " ");

    // Build iThink payload
    const ithinkPayload = {
      data: {
        shipments: [
          {
           
            order: `ORDER_${orderId}`,
            order_date: shipmentDateStr,
            total_amount: order.totalAmount.toString(),
            name: order.fullName,
            add: order.address,
            pin: order.pincode.toString(),
            city: order.city,
            phone: order.phone.toString(),
            shipment_length: "10",
            shipment_width: "5",
            shipment_height: "2",
            weight: "0.5",
            products: orderItems.map(it => ({
              product_name: it.productName,
              product_sku: `SKU_${it.productId}`,
              product_quantity: it.quantity.toString(),
              product_price: it.price.toString(),
              item_status: it.itemStatus
            })),
            return_address_id: process.env.ITHINK_RETURN_ID.toString()
          }
        ],
        pickup_address_id: process.env.ITHINK_PICKUP_ID.toString(),
        return_address_id: process.env.ITHINK_RETURN_ID.toString(),
        access_token: process.env.ITHINK_API_TOKEN,
        secret_key: process.env.ITHINK_SECRET_KEY,
        logistics: "Delhivery"
      }
    };

    const ithinkResponse = await axios.post(process.env.ITHINK_API_URL, ithinkPayload, {
      headers: { "Content-Type": "application/json" },
      timeout: 15000
    });

    return res.json({
      success: true,
      message: "Items updated successfully",
      ithinkResponse: ithinkResponse.data
    });

  } catch (error) {
    console.error("❌ Batch update error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
/* =========================================================
   GET MY ORDERS
========================================================= */
export const getMyOrders = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const [orders] = await db
      .promise()
      .query(`SELECT * FROM orders WHERE user_id=? ORDER BY id DESC`, [userId]);

    if (!orders.length) return res.json({ success: true, orders: [] });

    const orderIds = orders.map(o => o.id);
    const placeholders = orderIds.map(() => '?').join(',');

    const [items] = await db
      .promise()
      .query(`SELECT * FROM order_items WHERE orderId IN (${placeholders})`, orderIds);

    const result = orders.map(o => ({
      ...o,
      items: items.filter(i => i.orderId === o.id),
    }));

    return res.json({ success: true, orders: result });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* =========================================================
   GET ALL ORDERS (Admin)
========================================================= */
export const getAllOrders = async (req, res) => {
  try {
    const phoneFilter = req.query.phone;
    let sql = `SELECT * FROM orders`;
    const params = [];

    if (phoneFilter) {
      sql += ` WHERE phone=?`;
      params.push(phoneFilter);
    }

    sql += ` ORDER BY createdAt DESC`;
    const [orders] = await db.promise().query(sql, params);

    if (!orders.length) return res.json({ success: true, orders: [] });

    const orderIds = orders.map(o => o.id);
    const placeholders = orderIds.map(() => '?').join(',');

    const [items] = await db
      .promise()
      .query(`SELECT * FROM order_items WHERE orderId IN (${placeholders})`, orderIds);

    const grouped = {};
    items.forEach(i => {
      if (!grouped[i.orderId]) grouped[i.orderId] = [];
      grouped[i.orderId].push(i);
    });

    const result = orders.map(o => ({
      ...o,
      items: grouped[o.id] || [],
    }));

    return res.json({ success: true, orders: result });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* =========================================================
   GET ORDER BY ID
========================================================= */
export const getOrderById = async (req, res) => {
  try {
    const orderId = req.params.id;

    const [[order]] = await db
      .promise()
      .query(`SELECT * FROM orders WHERE id=?`, [orderId]);

    if (!order) return res.status(404).json({ success: false, message: "Not found" });

    const [items] = await db
      .promise()
      .query(`SELECT * FROM order_items WHERE orderId=?`, [orderId]);

    return res.json({
      success: true,
      order: { ...order, items },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* =========================================================
   UPDATE ORDER STATUS
========================================================= */
export const updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const orderId = req.params.id;

    const valid = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];
    if (!valid.includes(status)) return res.status(400).json({ success: false, message: "Invalid status" });

    await db
      .promise()
      .query(`UPDATE orders SET orderStatus=? WHERE id=?`, [status, orderId]);

    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* =========================================================
   UPDATE ITEM STATUS
========================================================= */

export const updateItemStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const { orderId, itemId } = req.params;

    // ✅ Convert IDs to numbers and validate
    const orderIdNum = parseInt(orderId, 10);
    const itemIdNum = parseInt(itemId, 10);

    if (isNaN(orderIdNum) || isNaN(itemIdNum)) {
      return res.status(400).json({ success: false, message: "Invalid orderId or itemId" });
    }

    // ✅ Validate status
    const validStatuses = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    // 1️⃣ Update item status in DB
    const [updateResult] = await db
      .promise()
      .query(
        `UPDATE order_items SET itemStatus=? WHERE id=? AND orderId=?`,
        [status, itemIdNum, orderIdNum]
      );

    if (updateResult.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Item or order not found" });
    }

    // 2️⃣ Fetch full order and items
    const [[order]] = await db.promise().query(`SELECT * FROM orders WHERE id=?`, [orderIdNum]);
    const [items] = await db.promise().query(`SELECT * FROM order_items WHERE orderId=?`, [orderIdNum]);

    if (!order) return res.status(404).json({ success: false, message: "Order not found" });

    // 3️⃣ Build iThink payload
    const shipmentDateStr = new Date().toISOString().slice(0, 19).replace("T", " ");
    const ithinkPayload = {
      data: {
        shipments: [
          {
            waybill: " ",
            order: `ORDER_${orderIdNum}`,

            order_date: shipmentDateStr,
            total_amount: order.totalAmount,
            name: order.fullName,
            add: order.address,
            pin: parseInt(order.pincode, 10),
            city: order.city,
            phone: parseInt(order.phone, 10),
            products: items.map(item => ({
              product_name: item.productName,
              product_sku: `SKU_${item.productId}`,
              product_quantity: item.quantity,
              product_price: item.price,
              item_status: item.id === itemIdNum ? status : item.itemStatus
            })),
            shipment_length: 10,
            shipment_width: 10,
            shipment_height: 5,
            weight: 0.5,
            return_address_id: parseInt(process.env.ITHINK_RETURN_ID, 10)
          }
        ],
        pickup_address_id: parseInt(process.env.ITHINK_PICKUP_ID, 10),
        return_address_id: parseInt(process.env.ITHINK_RETURN_ID, 10),
        access_token: process.env.ITHINK_API_TOKEN,
        secret_key: process.env.ITHINK_SECRET_KEY,
        logistics: "Delhivery"
      }
    };

    // 4️⃣ Send request to iThink
    let ithinkResponse;
    try {
      ithinkResponse = await axios.post(process.env.ITHINK_API_URL, ithinkPayload, {
        headers: { "Content-Type": "application/json" }
      });
    } catch (err) {
      console.error("iThink API error:", err.response?.data || err.message);
      return res.status(500).json({ success: false, message: "Failed to update item in iThink" });
    }

    console.log("✅ Sent payload to iThink:", JSON.stringify(ithinkPayload, null, 2));
    console.log("✅ iThink Response:", ithinkResponse.data);

    // 5️⃣ Return success response
    return res.json({ success: true, ithinkResponse: ithinkResponse.data });

  } catch (error) {
    console.error("❌ updateItemStatus error:", error);
    return res.status(500).json({ success: false, message: error.message || "Internal Server Error" });
  }
};
export const confirmOrderAndCreateShipment = async (req, res) => {
  const orderId = req.params.id;
  const connection = await db.promise().getConnection();

  try {
    await connection.beginTransaction();

    // 1️⃣ Get Order
    const [orders] = await connection.execute(
      "SELECT * FROM orders WHERE id = ?",
      [orderId]
    );

    if (!orders.length) {
      await connection.rollback();
      connection.release();
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    const order = orders[0];

    // 🔒 Prevent duplicate shipment
    if (order.orderStatus === "Shipped" || order.shipment_id) {
      await connection.rollback();
      connection.release();
      return res.json({
        success: false,
        message: "Shipment already created"
      });
    }

    // 2️⃣ Get Items
    const [items] = await connection.execute(
      "SELECT * FROM order_items WHERE orderId = ?",
      [orderId]
    );

    if (!items.length) {
      throw new Error("No items found");
    }

    // 3️⃣ Prepare iThink Payload
    const shipmentDateStr = new Date()
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    // 3️⃣ Prepare Payload
    const payload = {
      data: {
        shipments: [
          {
            waybill: "",
            order: `ORDER_${orderId}`,
            sub_order: "A",
            order_date: new Date().toISOString().slice(0, 19).replace("T", " "),
            total_amount: order.totalAmount.toString(),
            first_attemp_discount: "0",
            total_discount: "0",
            transaction_charges: "0",
            giftwrap_charges: "0",
            shipping_charges: "0",
            weight: "0.5",
            shipment_length: "10",
            shipment_width: "5",
            shipment_height: "5",
            alt_phone: order.phone.toString(),
            add2: "N/A",
            cod_amount: order.paymentMethod === "COD" ? order.totalAmount.toString() : "0",
            payment_mode: order.paymentMethod,
            gst_number: "N/A",
            eway_bill_number: "",
            reseller_name: "N/A",
            name: order.fullName,
            add: order.address,
            pin: order.pincode.toString(),
            city: order.city,
            state: order.state || "Telangana",
            country: "India",
            phone: order.phone.toString(),
            email: order.email || "customer@email.com",
            is_billing_same_as_shipping: "yes",
            billing_name: order.fullName,
            billing_add: order.address,
            billing_pin: order.pincode.toString(),
            billing_city: order.city,
            billing_state: order.state || "Telangana",
            billing_country: "India",
            billing_phone: order.phone.toString(),
            api_source: "1",
            store_id: "1",
            products: items.map(item => ({
              product_name: item.productName,
              product_sku: `SKU_${item.productId}`,
              product_quantity: item.quantity.toString(),
              product_price: item.price.toString(),
              product_tax_rate: "5",
              product_hsn_code: "91308",
              product_discount: "0",
              product_img_url: ""
            }))
          }
        ],
        pickup_address_id: Number(process.env.ITHINK_PICKUP_ID),
        return_address_id: Number(process.env.ITHINK_RETURN_ID),
        access_token: process.env.ITHINK_API_TOKEN,
        secret_key: process.env.ITHINK_SECRET_KEY,
        logistics: "Delhivery"
      }
    };


    console.log("📦 Sending payload to iThink:", JSON.stringify(payload, null, 2));

    // 4️⃣ Call iThink API
    const response = await axios.post(
      process.env.ITHINK_API_URL,
      payload,
      { headers: { "Content-Type": "application/json" } }
    );

    console.log("📦 iThink Response:", JSON.stringify(response.data, null, 2));

    // 🔥 Proper success validation
    if (
      response.data.status !== "success" ||
      !response.data.data ||
      Object.values(response.data.data)[0]?.status === "error"
    ) {
      const errorMsg =
        Object.values(response.data.data || {})[0]?.remark ||
        "Shipment creation failed";

      throw new Error(errorMsg);
    }

    const shipment = Object.values(response.data.data)[0];

    // 5️⃣ Update Order as SHIPPED
   await connection.execute(
  `UPDATE orders
   SET orderStatus='Confirmed',
       shipment_id=?
   WHERE id=?`,
  [
    shipment.waybill || "",
    orderId
  ]
);
    await connection.commit();
    connection.release();

    return res.json({
      success: true,
      message: "Shipment created successfully",
      
    });

  } catch (error) {
    await connection.rollback();
    connection.release();

    console.error("❌ Shipment Error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      success: false,
      message:
        error.response?.data?.message ||
        error.message ||
        "Shipment failed"
    });
  }
}; 