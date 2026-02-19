import express from "express";
import {
  addAdVideos,
  getAdVideos,
  reorderAdVideos,
  deleteAdVideo,
  uploadAdVideos,
} from "../controllers/adVideoController.js";

const router = express.Router();

// Routes
router.post("/videos", uploadAdVideos.array("videos", 5), addAdVideos);
router.get("/videos", getAdVideos);
router.put("/videos/reorder", reorderAdVideos);
router.delete("/videos/:id", deleteAdVideo);

export default router;
