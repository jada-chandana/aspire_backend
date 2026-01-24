import multer from "multer";
import path from "path";
import fs from "fs";
import db from "../db.js";
const uploadDir = "uploads";

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const fileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, fileName);
  },
});

export const upload = multer({ storage });
export const addBanner = (req, res) => {
  try {
    const { title, project, platform } = req.body;
    const file = req.file;

    if (!title?.trim()) {
      return res.status(400).json({ message: "Banner title is required" });
    }
    if (!project) {
      return res.status(400).json({ message: "Project is required" });
    }
    if (!platform) {
      return res.status(400).json({ message: "Platform is required" });
    }
    if (!file) {
      return res.status(400).json({ message: "Banner image is required" });
    }

    // 👇 store relative path
    const imagePath = `/uploads/${file.filename}`;

    const sql = `
      INSERT INTO banners (title, project, platform, bannerImage)
      VALUES (?, ?, ?, ?)
    `;

    db.query(sql, [title.trim(), project, platform, imagePath], (err, result) => {
      if (err) {
        console.error("DB Insert Error:", err);
        return res.status(500).json({ message: "Database error" });
      }

      res.status(201).json({
        message: "Banner added successfully",
        id: result.insertId,
        bannerImage: imagePath,
      });
    });
  } catch (err) {
    console.error("Add Banner Error:", err);
    res.status(500).json({ message: "Server error" });
  }
};


export const updateBanner = (req, res) => {
  try {
    const { id } = req.params;
    const { title, project, platform } = req.body;
    const file = req.file;

    const selectSql = "SELECT bannerImage FROM banners WHERE id = ?";
    db.query(selectSql, [id], (err, rows) => {
      if (err) return res.status(500).json({ message: "DB error" });
      if (!rows.length) return res.status(404).json({ message: "Banner not found" });

      let newImage = rows[0].bannerImage;

      if (file) {
        newImage = `/uploads/${file.filename}`;

        // delete old image
        const oldPath = `.${rows[0].bannerImage}`;
        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }

      const updateSql = `
        UPDATE banners
        SET title = ?, project = ?, platform = ?, bannerImage = ?
        WHERE id = ?
      `;

      db.query(
        updateSql,
        [title.trim(), project, platform, newImage, id],
        (updErr) => {
          if (updErr) return res.status(500).json({ message: "Update failed" });
          res.json({ message: "Banner updated successfully" });
        }
      );
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};
export const deleteBanner = (req, res) => {
  try {
    const { id } = req.params;

    const selectSql = "SELECT bannerImage FROM banners WHERE id = ?";
    db.query(selectSql, [id], (err, rows) => {
      if (err) return res.status(500).json({ message: "DB error" });
      if (!rows.length) return res.status(404).json({ message: "Banner not found" });

      const imagePath = `.${rows[0].bannerImage}`;

      if (fs.existsSync(imagePath)) {
        fs.unlinkSync(imagePath);
      }

      const deleteSql = "DELETE FROM banners WHERE id = ?";
      db.query(deleteSql, [id], (delErr) => {
        if (delErr) return res.status(500).json({ message: "Delete failed" });
        res.json({ message: "Banner deleted successfully" });
      });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};
export const getBanners = (req, res) => {
  try {
    const sql = "SELECT * FROM banners ORDER BY id DESC";

    db.query(sql, (err, results) => {
      if (err) {
        console.error("Fetch Error:", err);
        return res.status(500).json({ message: "Database error" });
      }

      res.status(200).json(results);
    });
  } catch (err) {
    console.error("Get Banner Error:", err);
    res.status(500).json({ message: "Server error" });
  }
};
