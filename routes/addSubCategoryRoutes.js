import express from "express";
import {
  upload,
  addSubCategory,
  getSubCategories,
  updateSubCategory,
  deleteSubCategory,
  uploadEditorImage,
  getSubCategoryCount,
  getSubCategoryCountByCategory,
  saveProductOverview,
  getProductOverview,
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

router.get("/count", getSubCategoryCount);

router.get("/count/product-categories", getSubCategoryCountByCategory);
// ------------------ Delete -----------------------
router.delete("/:id", deleteSubCategory);

// POST API
router.post("/products/overview", saveProductOverview);
router.get("/products/overview/:productId", getProductOverview);


// ------------------ CKEditor image ------------------
router.post("/upload-image", upload.single("upload"), uploadEditorImage);

export default router;
