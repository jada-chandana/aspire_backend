import dotenv from "dotenv";
dotenv.config();

import multer from "multer";
import db from "../db.js";
import path from "path";
import fs from "fs";

// ================================
//  Auto-create uploads folder
// ================================
const UPLOAD_DIR = path.join(process.cwd(), "uploads");

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ================================
// Multer Local Storage Config
// ================================
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, filename);
  },
});

export const uploadCategory = multer({ storage });

// ================================
//  Helper: delete local image
// ================================
function deleteLocalFile(filePath) {
  if (!filePath) return;

  const absolutePath = path.join(process.cwd(), filePath);

  if (fs.existsSync(absolutePath)) {
    fs.unlinkSync(absolutePath);
  }
}

// ================================
//  ADD Product Category
// ================================
export const addProductCategory = (req, res) => {
  try {
    const { productName, productCategory } = req.body;
    const file = req.file;

    if (!productName || !productCategory) {
      return res.status(400).json({
        message: "Both productName and productCategory are required",
      });
    }

    if (!file) {
      return res.status(400).json({
        message: "Category image is required",
      });
    }

    const imagePath = `/uploads/${file.filename}`;

    const checkSql =
      "SELECT id FROM product_categories WHERE LOWER(productCategory) = LOWER(?)";

    db.query(checkSql, [productCategory.trim()], (checkErr, checkRes) => {
      if (checkErr) {
        console.error("DB Check Error:", checkErr);
        return res.status(500).json({ message: "Database error" });
      }

      if (checkRes.length > 0) {
        // Remove uploaded file if duplicate
        deleteLocalFile(imagePath);
        return res.status(400).json({
          message: "productCategory already exists",
        });
      }

      const insertSql =
        "INSERT INTO product_categories (productName, productCategory, productCategoryImage) VALUES (?, ?, ?)";

      db.query(
        insertSql,
        [productName.trim(), productCategory.trim(), imagePath],
        (insErr, insRes) => {
          if (insErr) {
            console.error("DB Insert Error:", insErr);
            deleteLocalFile(imagePath);
            return res.status(500).json({ message: "Database error" });
          }

          return res.status(201).json({
            message: "Category added successfully",
            categoryId: insRes.insertId,
            categoryImage: imagePath,
          });
        }
      );
    });
  } catch (err) {
    console.error("Add Category Error:", err);
    return res.status(500).json({ message: "Server error" });
  }
};

// ================================
//  GET All Categories
// ================================
export const getProductCategories = (req, res) => {
  const sql =
    "SELECT id, productName, productCategory, productCategoryImage FROM product_categories ORDER BY id DESC";

  db.query(sql, (err, results) => {
    if (err) {
      console.error("DB Fetch Error:", err);
      return res.status(500).json({ message: "Database error" });
    }

    return res.status(200).json(results);
  });
};

// ================================
//  UPDATE Category
// ================================
export const updateProductCategory = (req, res) => {
  try {
    const { id } = req.params;
    const { productName, productCategory } = req.body;
    const file = req.file;

    if (!productName || !productCategory) {
      return res.status(400).json({
        message: "Both productName and productCategory are required",
      });
    }

    const selectSql =
      "SELECT productCategoryImage FROM product_categories WHERE id = ?";

    db.query(selectSql, [id], (selErr, selRes) => {
      if (selErr) {
        console.error("DB Select Error:", selErr);
        return res.status(500).json({ message: "Database error" });
      }

      if (selRes.length === 0) {
        if (file) deleteLocalFile(`/uploads/${file.filename}`);
        return res.status(404).json({ message: "Category not found" });
      }

      const oldImagePath = selRes[0].productCategoryImage;
      let newImagePath = oldImagePath;

      if (file) {
        newImagePath = `/uploads/${file.filename}`;
        deleteLocalFile(oldImagePath);
      }

      const dupCheckSql =
        "SELECT id FROM product_categories WHERE LOWER(productCategory) = LOWER(?) AND id != ?";

      db.query(
        dupCheckSql,
        [productCategory.trim(), id],
        (dupErr, dupRes) => {
          if (dupErr) {
            console.error("Duplicate Check Error:", dupErr);
            return res.status(500).json({ message: "Database error" });
          }

          if (dupRes.length > 0) {
            if (file) deleteLocalFile(newImagePath);
            return res.status(400).json({
              message: "productCategory already exists",
            });
          }

          const updateSql =
            "UPDATE product_categories SET productName = ?, productCategory = ?, productCategoryImage = ? WHERE id = ?";

          db.query(
            updateSql,
            [
              productName.trim(),
              productCategory.trim(),
              newImagePath,
              id,
            ],
            (updErr) => {
              if (updErr) {
                console.error("DB Update Error:", updErr);
                return res.status(500).json({ message: "Database error" });
              }

              return res.status(200).json({
                message: "Category updated successfully",
              });
            }
          );
        }
      );
    });
  } catch (err) {
    console.error("Update Category Error:", err);
    return res.status(500).json({ message: "Server error" });
  }
};

// ================================
// ✅ DELETE Category
// ================================
export const deleteProductCategory = (req, res) => {
  try {
    const { id } = req.params;

    const selectSql =
      "SELECT productCategoryImage FROM product_categories WHERE id = ?";

    db.query(selectSql, [id], (selErr, selRes) => {
      if (selErr) {
        console.error("DB Select Error:", selErr);
        return res.status(500).json({ message: "Database error" });
      }

      if (selRes.length === 0) {
        return res.status(404).json({ message: "Category not found" });
      }

      const imagePath = selRes[0].productCategoryImage;
      deleteLocalFile(imagePath);

      const deleteSql = "DELETE FROM product_categories WHERE id = ?";

      db.query(deleteSql, [id], (delErr) => {
        if (delErr) {
          console.error("DB Delete Error:", delErr);
          return res.status(500).json({ message: "Database error" });
        }

        return res.status(200).json({
          message: "Category deleted successfully",
        });
      });
    });
  } catch (err) {
    console.error("Delete Category Error:", err);
    return res.status(500).json({ message: "Server error" });
  }
};
