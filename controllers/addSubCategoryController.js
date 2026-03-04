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

//  Add SubCategory
export const addSubCategory = (req, res) => {
  try {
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

    const mediaFiles = req.files || [];

    if (!productCategory || !subCategaryname || !price || !sku) {
      return res.status(400).json({ message: "Required fields missing" });
    }

    if (!mediaFiles.length) {
      return res.status(400).json({ message: "At least 1 media file required" });
    }

    db.query(
      "SELECT id FROM subcategories WHERE LOWER(sku)=LOWER(?)",
      [sku],
      (err, skuRes) => {
        if (skuRes.length) {
          return res.status(400).json({ message: "SKU exists" });
        }

        const sql = `
          INSERT INTO subcategories 
          (productCategory, subCategaryname, price, material, sku, brand, description, gender, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
        `;

        db.query(
          sql,
          [productCategory, subCategaryname, price, material, sku, brand, description, gender],
          (err, result) => {
            const subId = result.insertId;

            // Insert media rows
            mediaFiles.forEach((file, index) => {
              const url = `/uploads/${file.filename}`;
              db.query(
                "INSERT INTO subcategory_media (subcategory_id, media_url, media_order) VALUES (?, ?, ?)",
                [subId, url, index + 1]
              );
            });

            res.status(201).json({ message: "Added", id: subId });
          }
        );
      }
    );
  } catch (err) {
    res.status(500).json({ message: "Server error", err });
  }
};

export const getSubCategoryCount = (req, res) => {
  try {
    const sql = "SELECT COUNT(*) AS total FROM subcategories";

    db.query(sql, (err, result) => {
      if (err) {
        return res.status(500).json({
          success: false,
          message: "Database error",
          error: err,
        });
      }

      res.status(200).json({
        success: true,
        total: result[0].total,
      });
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
      error,
    });
  }
};


export const getSubCategoryCountByCategory = (req, res) => {
  try {
    const sql = "SELECT COUNT(*) AS total FROM product_categories";

    db.query(sql, (err, result) => {
      if (err) {
        console.error("Count Error:", err);
        return res.status(500).json({
          success: false,
          message: "Database error",
        });
      }

      return res.status(200).json({
        success: true,
        total: result[0].total,
      });
    });
  } catch (error) {
    console.error("Server Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};


//  Get all subcategories
export const getSubCategories = (req, res) => {
  const sql = `
    SELECT 
      s.*,
      m.media_url,
      m.media_order
    FROM subcategories s
    LEFT JOIN subcategory_media m 
      ON s.id = m.subcategory_id
    ORDER BY s.id DESC, m.media_order ASC
  `;

  db.query(sql, (err, rows) => {
    if (err) return res.status(500).json(err);

    //  Group media by subcategory
    const grouped = {};

    rows.forEach(row => {
      if (!grouped[row.id]) {
        grouped[row.id] = {
          ...row,
          media: [],
        };
      }

      if (row.media_url) {
        grouped[row.id].media.push(row.media_url);
      }

      // Remove unwanted fields
      delete grouped[row.id].media_url;
      delete grouped[row.id].media_order;
    });

    res.json(Object.values(grouped));
  });
};



//  Update SubCategory
export const updateSubCategory = (req, res) => {
  const { id } = req.params;
  const {
    productCategory,
    subCategaryname,
    price,
    material,
    sku,
    brand,
    description,
    gender,
    existingMedia = [],
  } = req.body;

  const mediaFiles = req.files || [];

  const existingMediaArray = Array.isArray(existingMedia)
    ? existingMedia
    : [existingMedia];

  // Update text fields
  const sql = `
    UPDATE subcategories SET
    productCategory=?,
    subCategaryname=?,
    price=?,
    material=?,
    sku=?,
    brand=?,
    description=?,
    gender=?
    WHERE id=?
  `;

  db.query(
    sql,
    [productCategory, subCategaryname, price, material, sku, brand, description, gender, id],
    () => {

      //  Get old media from DB
      db.query(
        "SELECT media_url FROM subcategory_media WHERE subcategory_id=?",
        [id],
        (err, oldMedia) => {

          const oldUrls = oldMedia.map(m => m.media_url);

          //  Delete only removed files
          oldUrls.forEach(url => {
            if (!existingMediaArray.includes(url)) {
              const p = path.join(process.cwd(), url);
              if (fs.existsSync(p)) fs.unlinkSync(p);
            }
          });

          //  Clear media table
          db.query(
            "DELETE FROM subcategory_media WHERE subcategory_id=?",
            [id],
            () => {

              //  Re-insert old media in new order
              existingMediaArray.forEach((url, index) => {
                db.query(
                  "INSERT INTO subcategory_media (subcategory_id, media_url, media_order) VALUES (?, ?, ?)",
                  [id, url, index + 1]
                );
              });

              //  Insert new files after old ones
              mediaFiles.forEach((file, i) => {
                const url = `/uploads/${file.filename}`;
                db.query(
                  "INSERT INTO subcategory_media (subcategory_id, media_url, media_order) VALUES (?, ?, ?)",
                  [id, url, existingMediaArray.length + i + 1]
                );
              });

              res.json({ message: "Updated successfully" });
            }
          );
        }
      );
    }
  );
};




//  Delete SubCategory
export const deleteSubCategory = (req, res) => {
  const { id } = req.params;

  //  Get all media files for this subcategory
  db.query(
    "SELECT media_url FROM subcategory_media WHERE subcategory_id = ?",
    [id],
    (err, mediaRows) => {
      if (err) return res.status(500).json({ message: "DB error", err });

      //  Delete subcategory first (DB integrity)
      db.query("DELETE FROM subcategories WHERE id = ?", [id], (err) => {
        if (err) return res.status(500).json({ message: "DB error", err });

        //  Delete media rows
        db.query(
          "DELETE FROM subcategory_media WHERE subcategory_id = ?",
          [id],
          () => {
            //  Delete files from disk AFTER DB success
            mediaRows.forEach((m) => {
              const fullPath = path.join(process.cwd(), m.media_url);
              if (fs.existsSync(fullPath)) {
                fs.unlink(fullPath, (err) => {
                  if (err)
                    console.error("Failed to delete file:", fullPath, err);
                });
              }
            });

            io.emit("subCategoryDeleted", id);
            res.json({ message: "Deleted successfully" });
          }
        );
      });
    }
  );
};



//  CKEditor image upload
export const uploadEditorImage = (req, res) => {
  if (!req.file) return res.status(400).json({ message: "No image uploaded" });
  res.json({ default: `/uploads/${req.file.filename}` });
};



//  Save Product Overview
export const saveProductOverview = (req, res) => {

  console.log("🔥 FULL BODY:", req.body);

  const { productId, description } = req.body;

  console.log("📦 Product ID:", productId);
  console.log("📝 Description:", description);

  if (!productId || !description) {
    return res.status(400).json({
      message: "Product ID and Description are required",
    });
  }

  db.query(
    "SELECT id FROM product_overview WHERE product_id = ?",
    [productId],   // ✅ use productId
    (err, rows) => {

      if (err) {
        console.log("❌ DB Select Error:", err);
        return res.status(500).json({ message: "DB error" });
      }

      if (rows.length > 0) {
        db.query(
          "UPDATE product_overview SET description = ? WHERE product_id = ?",
          [description, productId],  // ✅ use productId
          (err) => {
            if (err) {
              console.log("❌ DB Update Error:", err);
              return res.status(500).json({ message: "DB error" });
            }

            console.log("✅ Product overview updated");
            return res.json({
              message: "Product overview updated successfully",
            });
          }
        );
      } else {
        db.query(
          "INSERT INTO product_overview (product_id, description) VALUES (?, ?)",
          [productId, description],   // ✅ use productId
          (err, result) => {

            if (err) {
              console.log("❌ DB Insert Error:", err);
              return res.status(500).json({ message: "DB error" });
            }

            console.log("✅ Product overview inserted:", result.insertId);

            return res.status(201).json({
              message: "Product overview saved successfully",
              insertId: result.insertId,
            });
          }
        );
      }
    }
  );
};

//  Get Product Overview
export const getProductOverview = (req, res) => {
  const { productId } = req.params;

  console.log("📦 Fetching Product ID:", productId);

  db.query(
    "SELECT * FROM product_overview WHERE product_id = ?",
    [productId],
    (err, rows) => {
      if (err) {
        console.error("❌ DB Error:", err);
        return res.status(500).json({ message: "DB error", err });
      }

      if (rows.length === 0) {
        console.log("⚠ No overview found");
        return res.status(404).json({
          message: "No product overview found",
        });
      }

      console.log("✅ Product overview fetched:", rows[0]);

      res.json(rows[0]);
    }
  );
};