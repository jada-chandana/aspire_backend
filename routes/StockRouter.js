import express from "express";
import * as stock from "../controllers/StockController.js";

const router = express.Router();
router.get("/getStocks", stock.getStocks);
router.get("/categories", stock.getCategories);
router.post("/updateStock", stock.updateStock);
router.get("/getStockById", stock.getStockById );
export default router;