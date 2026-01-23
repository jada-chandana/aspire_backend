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

// ------------------ 4 images upload ------------------
router.post(
  "/",
  upload.fields([
    { name: "image_1", maxCount: 1 },
    { name: "image_2", maxCount: 1 },
    { name: "image_3", maxCount: 1 },
    { name: "image_4", maxCount: 1 },
  ]),
  addSubCategory
);

// ------------------ Get all ------------------
router.get("/", getSubCategories);

// ------------------ Update ------------------
router.put(
  "/:id",
  upload.fields([
    { name: "image_1", maxCount: 1 },
    { name: "image_2", maxCount: 1 },
    { name: "image_3", maxCount: 1 },
    { name: "image_4", maxCount: 1 },
  ]),
  updateSubCategory
);

// ------------------ Delete -----------------------
router.delete("/:id", deleteSubCategory);

// ------------------ CKEditor image ------------------
router.post("/upload-image", upload.single("upload"), uploadEditorImage);

export default router;
