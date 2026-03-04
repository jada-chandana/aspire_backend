import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "path";
import fs from "fs";
import db from "../db.js";
import admin from "../utils/firebaseAdmin.js";
import crypto from "crypto";
import nodemailer from "nodemailer";

dotenv.config();

/* ---------------------------------------------------
   📁 AUTO CREATE UPLOADS FOLDER
--------------------------------------------------- */
const UPLOAD_DIR = "uploads";

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  console.log("✅ uploads folder created");
}

/* ---------------------------------------------------
   📸 MULTER LOCAL STORAGE CONFIG
--------------------------------------------------- */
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

export const uploadProfile = multer({ storage });

/* ---------------------------------------------------
   🧹 DELETE LOCAL FILE HELPER
--------------------------------------------------- */
const deleteLocalFile = (filePath) => {
  if (!filePath) return;

  const cleanPath = filePath.replace(/^\/+/, ""); // remove leading /
  if (fs.existsSync(cleanPath)) {
    fs.unlink(cleanPath, (err) => {
      if (err) console.error("❌ Failed to delete file:", err);
      else console.log("🗑️ File deleted:", cleanPath);
    });
  }
};

/* ---------------------------------------------------
   ✅ REGISTER USER
--------------------------------------------------- */
export const registerUser = (req, res) => {
  const { fullName, email, phone, password } = req.body;

  const profileUrl = req.file ? `/uploads/${req.file.filename}` : null;

  if (!fullName || !email || !phone || !password) {
    return res.status(400).json({ success: false, message: "All fields are required" });
  }

  const hashedPassword = bcrypt.hashSync(password, 10);

  const sql = `
    INSERT INTO customers (fullName, email, phone, password, profile)
    VALUES (?, ?, ?, ?, ?)
  `;

  db.query(sql, [fullName, email, phone, hashedPassword, profileUrl], (err) => {
    if (err) {
      console.error("❌ Register error:", err);

      if (req.file) deleteLocalFile(profileUrl);

      if (err.code === "ER_DUP_ENTRY") {
        if (err.sqlMessage.includes("email")) {
          return res.status(409).json({ success: false, message: "Email already exists" });
        }
        if (err.sqlMessage.includes("phone")) {
          return res.status(409).json({ success: false, message: "Phone number already exists" });
        }
      }

      return res.status(500).json({ success: false, message: "Database error" });
    }

    return res.json({
      success: true,
      message: "User registered successfully",
    });
  });
};

/* ---------------------------------------------------
    LOGIN USER
--------------------------------------------------- */
export const loginUser = (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: "Email and password required" });
  }

  db.query("SELECT * FROM customers WHERE email = ?", [email], (err, results) => {
    if (err) return res.status(500).json({ success: false, message: "Database error" });
    if (!results.length) return res.status(401).json({ success: false, message: "Invalid credentials" });

    const user = results[0];
    if (!user.password) {
  return res.status(400).json({
    success: false,
    message: "Please login using Google",
  });
}
    const isMatch = bcrypt.compareSync(password, user.password);
    if (!isMatch) return res.status(401).json({ success: false, message: "Invalid credentials" });

    const token = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      success: true,
      message: "Login successful",
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        profile: user.profile,
      },
    });
  });
};

/* ---------------------------------------------------
   👤 GET PROFILE
--------------------------------------------------- */
export const getUserProfile = (req, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

  const sql = `
    SELECT id, fullName, email, phone, profile, created_at
    FROM customers WHERE id = ?
  `;

  db.query(sql, [userId], (err, results) => {
    if (err) return res.status(500).json({ success: false, message: "Database error" });
    if (!results.length) return res.status(404).json({ success: false, message: "User not found" });

    res.json({ success: true, data: results[0] });
  });
};

/* ---------------------------------------------------
   ✏️ UPDATE PROFILE
--------------------------------------------------- */
export const updateUserProfile = (req, res) => {
  const userId = req.user?.id;
  const { fullName, email, phone } = req.body;
  const newProfile = req.file ? `/uploads/${req.file.filename}` : null;

  if (!userId) {
    if (req.file) deleteLocalFile(newProfile);
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  db.query("SELECT profile FROM customers WHERE id = ?", [userId], (err, results) => {
    if (err) return res.status(500).json({ success: false, message: "Database error" });
    if (!results.length) return res.status(404).json({ success: false, message: "User not found" });

    const oldProfile = results[0].profile;

    if (newProfile && oldProfile) {
      deleteLocalFile(oldProfile);
    }

    const updateSql = `
      UPDATE customers
      SET fullName = ?, email = ?, phone = ?, profile = COALESCE(?, profile)
      WHERE id = ?
    `;

    db.query(updateSql, [fullName, email, phone, newProfile, userId], (updErr) => {
      if (updErr) {
        if (newProfile) deleteLocalFile(newProfile);

        if (updErr.code === "ER_DUP_ENTRY") {
          if (updErr.sqlMessage.includes("phone")) {
            return res.status(409).json({ success: false, message: "Phone already exists" });
          }
          if (updErr.sqlMessage.includes("email")) {
            return res.status(409).json({ success: false, message: "Email already exists" });
          }
        }

        return res.status(500).json({ success: false, message: "Update failed" });
      }

      res.json({ success: true, message: "Profile updated successfully" });
    });
  });
};

/* ---------------------------------------------------
   🔑 UPDATE PASSWORD
--------------------------------------------------- */
export const updatePassword = async (req, res) => {
  const userId = req.user.id;
  const { oldPassword, newPassword } = req.body;

  if (!oldPassword || !newPassword) {
    return res.status(400).json({ success: false, message: "Fill both fields" });
  }

  db.query("SELECT password FROM customers WHERE id = ?", [userId], async (err, results) => {
    if (err) return res.status(500).json({ success: false, message: "DB error" });
    if (!results.length) return res.status(404).json({ success: false, message: "User not found" });

    const isMatch = await bcrypt.compare(oldPassword, results[0].password);
    if (!isMatch) return res.status(401).json({ success: false, message: "Old password incorrect" });

    const newHash = await bcrypt.hash(newPassword, 10);

    db.query("UPDATE customers SET password = ? WHERE id = ?", [newHash, userId], () => {
      res.json({ success: true, message: "Password updated successfully" });
    });
  });
};

/* ---------------------------------------------------
   🔁 FORGOT PASSWORD
--------------------------------------------------- */
export const forgotPassword = async (req, res) => {
  const { emailOrPhone, newPassword } = req.body;

  if (!emailOrPhone || !newPassword) {
    return res.status(400).json({ success: false, message: "All fields required" });
  }

  db.query(
    "SELECT id FROM customers WHERE email = ? OR phone = ?",
    [emailOrPhone, emailOrPhone],
    async (err, users) => {
      if (err) return res.status(500).json({ success: false, message: "Database error" });
      if (!users.length) return res.status(404).json({ success: false, message: "User not found" });

      const hashedPassword = await bcrypt.hash(newPassword, 10);

      db.query("UPDATE customers SET password = ? WHERE id = ?", [hashedPassword, users[0].id], () => {
        res.json({ success: true, message: "Password updated successfully" });
      });
    }
  );
};



export const googleLogin = async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({ success: false, message: "Token missing" });
    }

    // 1️⃣ Verify Firebase ID token
    const decoded = await admin.auth().verifyIdToken(idToken);

    const { email, name, picture } = decoded;

    if (!email) {
      return res.status(400).json({ success: false, message: "Email not found in Google account" });
    }

    // 2️⃣ Check if user already exists
    db.query("SELECT * FROM customers WHERE email = ?", [email], (err, results) => {
      if (err) return res.status(500).json({ success: false, message: "Database error" });

      // =============================
      // USER EXISTS → LOGIN
      // =============================
      if (results.length > 0) {
        const user = results[0];

        const token = jwt.sign(
          { id: user.id, email: user.email },
          process.env.JWT_SECRET,
          { expiresIn: "7d" }
        );

        return res.json({
          success: true,
          message: "Google login successful",
          token,
          user: {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            phone: user.phone,
            profile: user.profile,
          },
        });
      }

      // =============================
      // NEW USER → CREATE ACCOUNT
      // =============================
      const insertSql = `
        INSERT INTO customers (fullName, email, phone, password, profile, provider)
        VALUES (?, ?, ?, ?, ?, ?)
      `;

      db.query(
        insertSql,
        [name, email, null, null, picture, "google"],
        (insertErr, result) => {
          if (insertErr) {
            return res.status(500).json({ success: false, message: "User creation failed" });
          }

          const newUserId = result.insertId;

          const token = jwt.sign(
            { id: newUserId, email },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
          );

          res.json({
            success: true,
            message: "Google account created",
            token,
            user: {
              id: newUserId,
              fullName: name,
              email,
              phone: null,
              profile: picture,
            },
          });
        }
      );
    });
  } catch (error) {
    console.error("Google login error:", error);
    res.status(401).json({ success: false, message: "Invalid Google token" });
  }
};






export const forgotPasswordWeb = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ success: false, message: "Email is required" });
  }

  db.query("SELECT * FROM customers WHERE email = ?", [email], async (err, users) => {
    if (err) return res.status(500).json({ success: false, message: "Database error" });

    if (!users.length) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const user = users[0];

    // Generate token
    const resetToken = crypto.randomBytes(32).toString("hex");

    // Expiry 1 hour
    const expiry = new Date(Date.now() + 60 * 60 * 1000);

    // Save token in DB
    db.query(
      "UPDATE customers SET reset_token = ?, reset_token_expiry = ? WHERE id = ?",
      [resetToken, expiry, user.id]
    );

    // Create reset link (LIVE DOMAIN)
    const resetLink = `https://www.aspirebrand.store/reset-password/${resetToken}`;
   
console.log("EMAIL_USER:", process.env.EMAIL_USER);
console.log("EMAIL_PASS:", process.env.EMAIL_PASS);
    // Email transporter
    const transporter = nodemailer.createTransport({
  host: "smtp.hostinger.com",
  port: 465,
  secure: true, // MUST be true for 465
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

transporter.verify((error, success) => {
  if (error) {
    console.log("SMTP ERROR:", error);
  } else {
    console.log("SMTP READY");
  }
});

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: email,
      subject: "Reset Your Password - Aspire Brand Store",
      html: `
        <h2>Password Reset Request</h2>
        <p>Click below to reset your password:</p>
        <a href="${resetLink}" style="color:blue;">Reset Password</a>
        <p>This link expires in 1 hour.</p>
      `,
    });

    res.json({ success: true, message: "Reset link sent to your email" });
  });
};


export const resetPasswordWeb = async (req, res) => {
  const { token } = req.params;
  const { newPassword } = req.body;

  if (!newPassword) {
    return res.status(400).json({ success: false, message: "New password required" });
  }

  db.query(
    "SELECT * FROM customers WHERE reset_token = ? AND reset_token_expiry > NOW()",
    [token],
    async (err, users) => {
      if (err) return res.status(500).json({ success: false, message: "Database error" });

      if (!users.length) {
        return res.status(400).json({ success: false, message: "Invalid or expired token" });
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);

      db.query(
        "UPDATE customers SET password = ?, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
        [hashedPassword, users[0].id]
      );

      res.json({ success: true, message: "Password reset successful" });
    }
  );
};