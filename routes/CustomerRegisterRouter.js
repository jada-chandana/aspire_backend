import express from "express";
import {
  registerUser,
  loginUser,
  getUserProfile,
  updateUserProfile,
  uploadProfile,      // changed here
  updatePassword,
  forgotPassword,
  googleLogin,
  forgotPasswordWeb,
  resetPasswordWeb,
} from "../controllers/CustomerRegisterController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

//  URLS REMAIN SAME — NO CHANGE
router.post("/register", uploadProfile.single("profile"), registerUser);
router.post("/login", loginUser);
router.get("/profile", verifyToken, getUserProfile);
router.put("/profile", verifyToken, uploadProfile.single("profile"), updateUserProfile);
router.put("/update-password", verifyToken, updatePassword);
// router.post("/forgot-password", forgotPassword);
router.post("/google-login", googleLogin);
router.post("/forgot-password", forgotPasswordWeb);
router.post("/reset-password/:token", resetPasswordWeb);

export default router;
