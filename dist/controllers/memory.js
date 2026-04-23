"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteMemory = exports.addMemory = exports.getMemories = void 0;
const mongoose_1 = require("mongoose");
const Memory_1 = require("../models/Memory");
const embeddings_1 = require("../utils/embeddings");
const groqRecall_1 = require("../utils/groqRecall");
const logger_1 = require("../utils/logger");
// GET /memory — get all memories for a user (with optional search/type filter)
const getMemories = async (req, res) => {
    try {
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const { search, type_filter } = req.query;
        let query = { userId };
        if (type_filter && typeof type_filter === "string") {
            query.type = type_filter;
        }
        let memories = await Memory_1.Memory.find(query)
            .select("-embedding") // don't send 384 floats to the client!
            .sort({ createdAt: -1 })
            .lean();
        // Text search filter (simple includes search on rawText)
        if (search && typeof search === "string") {
            const searchLower = search.toLowerCase();
            memories = memories.filter((m) => m.rawText.toLowerCase().includes(searchLower));
        }
        res.json(memories);
    }
    catch (error) {
        logger_1.logger.error("Error fetching memories:", error);
        res.status(500).json({ message: "Error fetching memories" });
    }
};
exports.getMemories = getMemories;
// POST /memory — save a new memory
const addMemory = async (req, res) => {
    try {
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const { text } = req.body;
        if (!text || typeof text !== "string" || !text.trim()) {
            return res.status(400).json({ message: "Memory text is required" });
        }
        // #region agent log
        fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'pre', hypothesisId: 'H1', location: 'src/controllers/memory.ts:pre-analyze', message: 'addMemory received', data: { textLen: text.length, textPreview: text.slice(0, 120) }, timestamp: Date.now() }) }).catch(() => { });
        // #endregion agent log
        logger_1.logger.info("Analyzing memory content...");
        // 1. Analyze with Groq (exact Recall AI logic)
        const t0 = Date.now();
        const analysis = await (0, groqRecall_1.analyzeMemoryContent)(text);
        const tAnalyzeMs = Date.now() - t0;
        const timestamp = new Date().toISOString().replace("T", " ").substring(0, 19);
        const eventTime = analysis.event_time || timestamp;
        const normalizedText = analysis.normalized_text || text;
        const memoryType = analysis.memory_type || "note";
        const tags = analysis.tags || [];
        // #region agent log
        fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'pre', hypothesisId: 'H1', location: 'src/controllers/memory.ts:post-analyze', message: 'analyzeMemoryContent result', data: { tAnalyzeMs, eventTime, normalizedPreview: normalizedText.slice(0, 120), memoryType, tagsCount: tags.length, isLikelyFallback: (analysis.event_time === null && analysis.tags?.length === 0 && analysis.memory_type === 'note') }, timestamp: Date.now() }) }).catch(() => { });
        // #endregion agent log
        const fullText = `[${eventTime}] ${normalizedText}`;
        // 2. Generate embedding
        logger_1.logger.info("Generating embedding...");
        const t1 = Date.now();
        const embedding = await (0, embeddings_1.generateEmbedding)(normalizedText);
        const tEmbedMs = Date.now() - t1;
        // 3. Save to MongoDB
        const memory = new Memory_1.Memory({
            userId,
            text: fullText,
            rawText: normalizedText,
            originalInput: text,
            timestamp,
            eventTime,
            type: memoryType,
            tags,
            embedding,
        });
        await memory.save();
        logger_1.logger.info("Memory saved:", { id: memory._id, type: memoryType });
        // #region agent log
        fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'pre', hypothesisId: 'H2', location: 'src/controllers/memory.ts:post-save', message: 'memory saved', data: { tEmbedMs, memoryId: String(memory._id), memoryType, eventTime, rawTextPreview: normalizedText.slice(0, 120) }, timestamp: Date.now() }) }).catch(() => { });
        // #endregion agent log
        // Return without embedding field
        const { embedding: _e, ...memoryData } = memory.toObject();
        res.status(201).json(memoryData);
    }
    catch (error) {
        logger_1.logger.error("Error adding memory:", error);
        res.status(500).json({ message: "Error saving memory" });
    }
};
exports.addMemory = addMemory;
// DELETE /memory/:id — delete a memory
const deleteMemory = async (req, res) => {
    try {
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const { id } = req.params;
        const memory = await Memory_1.Memory.findOneAndDelete({ _id: id, userId });
        if (!memory) {
            return res.status(404).json({ message: "Memory not found" });
        }
        res.json({ status: "deleted" });
    }
    catch (error) {
        logger_1.logger.error("Error deleting memory:", error);
        res.status(500).json({ message: "Error deleting memory" });
    }
};
exports.deleteMemory = deleteMemory;
