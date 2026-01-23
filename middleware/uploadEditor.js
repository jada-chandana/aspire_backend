// middleware/uploadEditor.js
import multer from "multer";
import path from "path";
import fs from "fs";

// Ensure /uploads/editor folder exists
const uploadDir = path.join(process.cwd(), "uploads", "editor");
fs.mkdirSync(uploadDir, { recursive: true });

// Multer local storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + "-" + Math.round(Math.random() * 1e9) + ext);
  },
});

// Export the middleware
export const uploadEditor = multer({ storage }).single("upload");
