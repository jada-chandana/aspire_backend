import express from "express";
import {
  upload,
  addSubCategory,
  getSubCategories,
  updateSubCategory,
  deleteSubCategory,
  uploadEditorImage,
} from "../controllers/addSubCategoryController.js";

const router = express.Router();

router.post(
  "/",
  upload.array("media", 10),
  addSubCategory
);

router.put(
  "/:id",
  upload.array("media", 10),
  updateSubCategory
);

// ------------------ Get all ------------------
router.get("/", getSubCategories);

// ------------------ Update ------------------


// ------------------ Delete -----------------------
router.delete("/:id", deleteSubCategory);

// ------------------ CKEditor image ------------------
router.post("/upload-image", upload.single("upload"), uploadEditorImage);

export default router;
