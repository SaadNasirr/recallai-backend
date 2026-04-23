"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const morgan_1 = __importDefault(require("morgan"));
const dotenv_1 = __importDefault(require("dotenv"));
const express_2 = require("inngest/express");
const errorHandler_1 = require("./middleware/errorHandler");
const logger_1 = require("./utils/logger");
const auth_1 = __importDefault(require("./routes/auth"));
const chat_1 = __importDefault(require("./routes/chat"));
const mood_1 = __importDefault(require("./routes/mood"));
const activity_1 = __importDefault(require("./routes/activity"));
const memory_1 = __importDefault(require("./routes/memory"));
const recall_1 = __importDefault(require("./routes/recall"));
const locator_routes_1 = __importDefault(require("./routes/locator.routes"));
const voice_routes_1 = __importDefault(require("./routes/voice.routes"));
const db_1 = require("./utils/db");
const client_1 = require("./inngest/client");
const functions_1 = require("./inngest/functions");
// Load environment variables
dotenv_1.default.config({ override: true });
const groqKey = process.env.GROQ_API_KEY?.trim();
if (!groqKey) {
    logger_1.logger.warn("GROQ_API_KEY is missing. Groq-powered features will use fallback behavior.");
}
else if (!groqKey.startsWith("gsk_")) {
    logger_1.logger.warn("GROQ_API_KEY format looks invalid (expected prefix: gsk_).");
}
// Create Express app
const app = (0, express_1.default)();
const corsOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
const allowAllCors = corsOrigins.length === 0;
// Middleware
app.use((0, helmet_1.default)()); // Security headers
app.use((0, cors_1.default)({
    origin: allowAllCors ? true : corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
})); // Enable CORS
app.use(express_1.default.json()); // Parse JSON bodies
app.use((0, morgan_1.default)("dev")); // HTTP request logger
// Set up Inngest endpoint
app.use("/api/inngest", (0, express_2.serve)({ client: client_1.inngest, functions: functions_1.functions }));
// OnaF6EGHhgYY9OPv
// Routes
app.get("/health", (req, res) => {
    res.json({ status: "ok", message: "Server is running" });
});
app.use("/auth", auth_1.default);
app.use("/chat", chat_1.default);
app.use("/api/mood", mood_1.default);
app.use("/api/activity", activity_1.default);
app.use("/memory", memory_1.default);
app.use("/recall", recall_1.default);
app.use("/api/locator", locator_routes_1.default);
app.use("/api/voice", voice_routes_1.default);
// Error handling middleware
app.use(errorHandler_1.errorHandler);
// Start server
const startServer = async () => {
    try {
        // Connect to MongoDB first
        await (0, db_1.connectDB)();
        // Then start the server
        const PORT = process.env.PORT || 3001;
        app.listen(PORT, () => {
            logger_1.logger.info(`Server is running on port ${PORT}`);
            logger_1.logger.info(`Inngest endpoint available at http://localhost:${PORT}/api/inngest`);
        });
    }
    catch (error) {
        logger_1.logger.error("Failed to start server:", error);
        process.exit(1);
    }
};
startServer();
