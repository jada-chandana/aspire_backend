import fs from "fs";
import path from "path";
import db from "../db.js";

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


export const uploadAdVideos = multer({
  storage,
  limits: { files: 5 }, // max 5
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("video/")) cb(null, true);
    else cb(new Error("Only videos allowed"), false);
  },
});

export const addAdVideos = (req, res) => {
  const videos = req.files || [];

  if (!videos.length)
    return res.status(400).json({ message: "Upload at least 1 video" });

  // Get current count
  db.query("SELECT COUNT(*) as count FROM ad_videos", (err, result) => {
    const currentCount = result[0].count;

    if (currentCount + videos.length > 5) {
      return res.status(400).json({ message: "Maximum 5 videos allowed" });
    }

    // Get current max order
    db.query(
      "SELECT MAX(media_order) as maxOrder FROM ad_videos",
      (err, rows) => {
        let startOrder = rows[0].maxOrder || 0;

        videos.forEach((file, index) => {
          const url = `/uploads/${file.filename}`;

          db.query(
            "INSERT INTO ad_videos (video_url, media_order) VALUES (?,?)",
            [url, startOrder + index + 1]
          );
        });

        res.json({ message: "Videos added successfully" });
      }
    );
  });
};

export const getAdVideos = (req, res) => {
  db.query(
    "SELECT * FROM ad_videos ORDER BY media_order ASC",
    (err, rows) => {
      res.json(rows);
    }
  );
};

export const reorderAdVideos = (req, res) => {
  const { orderedVideos } = req.body; // array of video_url

  orderedVideos.forEach((url, index) => {
    db.query(
      "UPDATE ad_videos SET media_order=? WHERE video_url=?",
      [index + 1, url]
    );
  });

  res.json({ message: "Order updated" });
};

export const deleteAdVideo = (req, res) => {
  const { id } = req.params;

  db.query(
    "SELECT video_url FROM ad_videos WHERE id=?",
    [id],
    (err, rows) => {
      if (!rows.length) return res.status(404).json({ message: "Not found" });

      const url = rows[0].video_url;
      const fullPath = path.join(process.cwd(), url);

      db.query("DELETE FROM ad_videos WHERE id=?", [id], () => {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
        res.json({ message: "Video deleted" });
      });
    }
  );
};
