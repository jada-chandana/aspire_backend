import fs from "fs";
import path from "path";
import db from "../db.js";
import { io } from "../server.js"; // socket.io

// ------------------ UPLOADS FOLDER ------------------
const UPLOADS_DIR = path.join(process.cwd(), "uploads");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR);

// ------------------ MULTER ------------------
import multer from "multer";

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, filename);
  },
});

export const upload = multer({ storage });

// ------------------ CONTROLLERS ------------------

// 🟢 Add SubCategory
export const addSubCategory = (req, res) => {
  try {
    console.log("🟢 ADD SUBCATEGORY API HIT");

    console.log("📦 req.body =", req.body);
    console.log("📂 req.files =", req.files);

    const {
      productCategory,
      subCategaryname,
      price,
      material,
      sku,
      brand,
      description,
      gender,
    } = req.body;

    const files = req.files || {};

    console.log("✅ Parsed Fields:", {
      productCategory,
      subCategaryname,
      price,
      sku,
      material,
      brand,
      gender,
    });

    // ---------------- VALIDATION ----------------
    if (!productCategory || !subCategaryname || !price || !sku) {
      console.warn("⚠️ Missing required fields");
      return res.status(400).json({
        message: "Product Category, Sub Category, Price and SKU are required",
      });
    }

    if (
      !files.image_1 ||
      !files.image_2 ||
      !files.image_3 ||
      !files.image_4
    ) {
      console.warn("⚠️ Missing images:", Object.keys(files));
      return res.status(400).json({
        message: "All 4 images are required",
      });
    }

    // ---------------- IMAGE PATHS ----------------
    const image_1 = `/uploads/${files.image_1[0].filename}`;
    const image_2 = `/uploads/${files.image_2[0].filename}`;
    const image_3 = `/uploads/${files.image_3[0].filename}`;
    const image_4 = `/uploads/${files.image_4[0].filename}`;

    console.log("🖼️ Image Paths:", {
      image_1,
      image_2,
      image_3,
      image_4,
    });

    // ---------------- DUPLICATE SKU CHECK ----------------
    console.log("🔍 Checking duplicate SKU:", sku);

    db.query(
      "SELECT id FROM subcategories WHERE LOWER(sku) = LOWER(?)",
      [sku],
      (err, skuRes) => {
        if (err) {
          console.error("❌ SKU Check DB Error:", err);
          return res.status(500).json({ message: "DB error", err });
        }

        console.log("📄 SKU Check Result:", skuRes);

        if (skuRes.length > 0) {
          console.warn("⚠️ SKU already exists");
          return res.status(400).json({ message: "SKU already exists" });
        }

        // ---------------- INSERT QUERY ----------------
        const sql = `
          INSERT INTO subcategories 
          (productCategory, subCategaryname, price, image_1, image_2, image_3, image_4, material, sku, brand, description, gender, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const createdAt = new Date()
          .toISOString()
          .slice(0, 19)
          .replace("T", " ");

        const values = [
          productCategory,
          subCategaryname,
          price,
          image_1,
          image_2,
          image_3,
          image_4,
          material,
          sku,
          brand,
          description,
          gender,
          createdAt,
        ];

        console.log("📝 INSERT SQL:", sql);
        console.log("📦 VALUES:", values);

        db.query(sql, values, (err, result) => {
          if (err) {
            console.error("❌ INSERT DB Error:", err);
            return res.status(500).json({ message: "DB error", err });
          }

          console.log("✅ INSERT SUCCESS:", result);

          io.emit("subCategoryAdded", {
            id: result.insertId,
            productCategory,
            subCategaryname,
            price,
            sku,
          });

          res.status(201).json({
            message: "SubCategory added successfully",
            id: result.insertId,
          });
        });
      }
    );
  } catch (err) {
    console.error("🔥 SERVER CRASH ERROR:", err);
    res.status(500).json({ message: "Server error", err });
  }
};


// 🟡 Get all subcategories
export const getSubCategories = (req, res) => {
  db.query("SELECT * FROM subcategories ORDER BY id DESC", (err, results) => {
    if (err) return res.status(500).json({ message: "DB error", err });
    res.json(results);
  });
};

// 🟠 Update SubCategory
export const updateSubCategory = (req, res) => {
  try {
    const { id } = req.params;
    const { productCategory, subCategaryname, price, material, sku, brand, description, gender } = req.body;
    const files = req.files || {};

    db.query("SELECT * FROM subcategories WHERE id = ?", [id], (err, rows) => {
      if (err) return res.status(500).json({ message: "DB error", err });
      if (!rows.length) return res.status(404).json({ message: "Not found" });

      const existing = rows[0];
      let updateFields = [];
      let params = [];

      const fields = { productCategory, subCategaryname, price, material, sku, brand, description, gender };
      for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined && value !== null && value !== "") {
          updateFields.push(`${key} = ?`);
          params.push(value);
        }
      }

      ["image_1", "image_2", "image_3", "image_4"].forEach((imgKey) => {
        if (files[imgKey]) {
          const newUrl = `/uploads/${files[imgKey][0].filename}`;
          updateFields.push(`${imgKey} = ?`);
          params.push(newUrl);

          // Delete old file
          const oldPath = path.join(process.cwd(), existing[imgKey] || "");
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
      });

      if (!updateFields.length) return res.status(400).json({ message: "Nothing to update" });

      const sql = `UPDATE subcategories SET ${updateFields.join(", ")} WHERE id = ?`;
      params.push(id);

      db.query(sql, params, (err) => {
        if (err) return res.status(500).json({ message: "DB error", err });

        db.query("SELECT * FROM subcategories WHERE id = ?", [id], (err, updatedRows) => {
          if (err || !updatedRows.length) return res.status(200).json({ message: "Updated but fetch failed" });

          io.emit("subCategoryUpdated", updatedRows[0]);
          res.json({ message: "Updated successfully", updated: updatedRows[0] });
        });
      });
    });
  } catch (err) {
    res.status(500).json({ message: "Server error", err });
  }
};

// 🔴 Delete SubCategory
export const deleteSubCategory = (req, res) => {
  const { id } = req.params;

  db.query("SELECT * FROM subcategories WHERE id = ?", [id], (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error", err });
    if (!rows.length) return res.status(404).json({ message: "Not found" });

    const existing = rows[0];
    ["image_1", "image_2", "image_3", "image_4"].forEach((imgKey) => {
      const oldPath = path.join(process.cwd(), existing[imgKey] || "");
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    });

    db.query("DELETE FROM subcategories WHERE id = ?", [id], (err) => {
      if (err) return res.status(500).json({ message: "DB error", err });
      io.emit("subCategoryDeleted", id);
      res.json({ message: "Deleted successfully" });
    });
  });
};

// ✅ CKEditor image upload
export const uploadEditorImage = (req, res) => {
  if (!req.file) return res.status(400).json({ message: "No image uploaded" });
  res.json({ default: `/uploads/${req.file.filename}` });
};
