import multer from "multer";
import fs from "fs";
import path from "path";
import db from "../db.js";

// ------------------ UPLOAD FOLDER SETUP ------------------

const uploadDir = path.join(process.cwd(), "uploads");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

// ------------------ MULTER STORAGE ------------------

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, filename);
  },
});

export const upload = multer({ storage });

// ------------------ CONTROLLERS ------------------

// ADD Product
export const addProduct = (req, res) => {
  try {
    const { productName } = req.body;
    const file = req.file;

    if (!productName?.trim()) {
      return res.status(400).json({ message: "Product name is required" });
    }

    if (!file) {
      return res.status(400).json({ message: "Product image is required" });
    }

    const imageUrl = `/uploads/${file.filename}`;

    const checkSql =
      "SELECT id FROM products WHERE LOWER(productName) = LOWER(?)";

    db.query(checkSql, [productName.trim()], (err, result) => {
      if (err) return res.status(500).json({ message: "DB error", err });

      if (result.length > 0) {
        fs.unlinkSync(file.path); // delete uploaded file
        return res.status(400).json({ message: "Product already exists" });
      }

      const insertSql =
        "INSERT INTO products (productName, productImage) VALUES (?, ?)";

      db.query(insertSql, [productName.trim(), imageUrl], (err, data) => {
        if (err) return res.status(500).json({ message: "DB error", err });

        res.status(201).json({
          message: "Product added successfully",
          productId: data.insertId,
          productImage: imageUrl,
        });
      });
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", err });
  }
};

// GET Products
export const getProducts = (req, res) => {
  const sql = "SELECT * FROM products ORDER BY id DESC";
  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ message: "DB error", err });
    res.json(results);
  });
};

// UPDATE Product
export const updateProduct = (req, res) => {
  const { id } = req.params;
  const { productName } = req.body;
  const file = req.file;

  if (!productName?.trim()) {
    return res.status(400).json({ message: "Product name is required" });
  }

  const findSql = "SELECT productImage FROM products WHERE id = ?";

  db.query(findSql, [id], (err, result) => {
    if (err) return res.status(500).json({ message: "DB error", err });
    if (result.length === 0)
      return res.status(404).json({ message: "Product not found" });

    let imageUrl = result[0].productImage;

    if (file) {
      // delete old image
      const oldPath = path.join(process.cwd(), result[0].productImage);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);

      imageUrl = `/uploads/${file.filename}`;
    }

    const updateSql =
      "UPDATE products SET productName = ?, productImage = ? WHERE id = ?";

    db.query(updateSql, [productName.trim(), imageUrl, id], (err) => {
      if (err) return res.status(500).json({ message: "DB error", err });
      res.json({ message: "Product updated successfully" });
    });
  });
};

// DELETE Product
export const deleteProduct = (req, res) => {
  const { id } = req.params;

  const findSql = "SELECT productImage FROM products WHERE id = ?";

  db.query(findSql, [id], (err, result) => {
    if (err) return res.status(500).json({ message: "DB error", err });
    if (result.length === 0)
      return res.status(404).json({ message: "Product not found" });

    const imagePath = path.join(process.cwd(), result[0].productImage);

    if (fs.existsSync(imagePath)) {
      fs.unlinkSync(imagePath);
    }

    const deleteSql = "DELETE FROM products WHERE id = ?";

    db.query(deleteSql, [id], (err) => {
      if (err) return res.status(500).json({ message: "DB error", err });
      res.json({ message: "Product deleted successfully" });
    });
  });
};
