"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const recall_1 = require("../controllers/recall");
const router = (0, express_1.Router)();
router.use(auth_1.auth);
router.post("/chat", recall_1.recallChat);
exports.default = router;
