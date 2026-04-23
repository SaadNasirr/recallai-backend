"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recallChat = void 0;
const mongoose_1 = require("mongoose");
const Memory_1 = require("../models/Memory");
const embeddings_1 = require("../utils/embeddings");
const groqRecall_1 = require("../utils/groqRecall");
const logger_1 = require("../utils/logger");
const TIME_KEYWORDS = [
    "today", "tomorrow", "yesterday", "next", "last", "week",
    "month", "year", "monday", "tuesday", "wednesday", "thursday",
    "friday", "saturday", "sunday",
];
// POST /recall/chat — FAISS-style search + Groq response
const recallChat = async (req, res) => {
    try {
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const { query } = req.body;
        if (!query || typeof query !== "string" || !query.trim()) {
            return res.status(400).json({ message: "Query is required" });
        }
        logger_1.logger.info("Recall chat query:", { query });
        // #region agent log
        fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'pre', hypothesisId: 'H2', location: 'src/controllers/recall.ts:entry', message: 'recallChat received', data: { queryPreview: query.slice(0, 160) }, timestamp: Date.now() }) }).catch(() => { });
        // #endregion agent log
        // 1. Normalize query if it has time keywords (exact Recall AI logic)
        let searchQuery = query;
        const hasTimeKeyword = TIME_KEYWORDS.some((k) => query.toLowerCase().includes(k));
        if (hasTimeKeyword) {
            logger_1.logger.info("Time context detected, normalizing query...");
            searchQuery = await (0, groqRecall_1.normalizeQueryWithLLM)(query);
        }
        logger_1.logger.info("Search query:", { searchQuery });
        // 2. Detect retrieval intent (exact Recall AI logic)
        const filterType = await (0, groqRecall_1.detectRetrievalIntent)(query);
        logger_1.logger.info("Intent filter:", { filterType });
        // 3. Load all user's memories with embeddings
        // IMPORTANT: exclude "recall of recall" entries (Android used to save recall Q/A back into /memory).
        // This pollutes retrieval and makes recall answers worse.
        const allMemoriesRaw = await Memory_1.Memory.find({ userId }).lean();
        const allMemories = allMemoriesRaw.filter((m) => {
            const rawText = String(m?.rawText || "");
            const originalInput = String(m?.originalInput || "");
            return !rawText.startsWith("Recall Query:") && !originalInput.startsWith("Recall Query:");
        });
        // #region agent log
        fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'pre', hypothesisId: 'H2', location: 'src/controllers/recall.ts:pre-search', message: 'recall search setup', data: { hasTimeKeyword, searchQueryPreview: String(searchQuery).slice(0, 160), filterType, memoriesCount: allMemories.length }, timestamp: Date.now() }) }).catch(() => { });
        // #endregion agent log
        if (allMemories.length === 0) {
            return res.json({
                response: "You haven't saved any memories yet. Go to the Memory Bank to add some!",
                sources: [],
            });
        }
        // 4. Generate query embedding
        const queryVec = await (0, embeddings_1.generateEmbedding)(searchQuery);
        const K = 5;
        // ATTEMPT 1: Search with type filter (exact Recall AI logic)
        let filteredResults = [];
        if (filterType) {
            filteredResults = (0, embeddings_1.vectorSearch)(queryVec, allMemories, K, filterType);
        }
        // ATTEMPT 2: Always search unfiltered (exact Recall AI logic)
        const unfilteredResults = (0, embeddings_1.vectorSearch)(queryVec, allMemories, K, undefined);
        // Merge and deduplicate (exact Recall AI logic)
        const seenIds = new Set();
        const memories = [];
        for (const m of filteredResults) {
            const id = m._id.toString();
            if (!seenIds.has(id)) {
                memories.push(m);
                seenIds.add(id);
            }
        }
        for (const m of unfilteredResults) {
            const id = m._id.toString();
            if (!seenIds.has(id)) {
                memories.push(m);
                seenIds.add(id);
            }
        }
        const finalMemories = memories.slice(0, Math.floor(K * 1.5));
        // 5. Generate Groq response (exact Recall AI logic)
        let responseText;
        let sources;
        if (finalMemories.length > 0) {
            // #region agent log
            fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'pre', hypothesisId: 'H2', location: 'src/controllers/recall.ts:post-retrieval', message: 'recall retrieved memories', data: { finalCount: finalMemories.length, top: finalMemories.slice(0, 5).map((m) => ({ id: String(m._id), type: m.type, eventTime: m.eventTime, rawTextPreview: String(m.rawText || '').slice(0, 120) })) }, timestamp: Date.now() }) }).catch(() => { });
            // #endregion agent log
            const t0 = Date.now();
            responseText = await (0, groqRecall_1.generateRecallResponse)(query, finalMemories);
            const tGenMs = Date.now() - t0;
            sources = finalMemories.map((m) => `[${m.type}] ${m.rawText}`);
            // #region agent log
            fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'pre', hypothesisId: 'H1', location: 'src/controllers/recall.ts:post-generate', message: 'recall generated response', data: { tGenMs, responsePreview: String(responseText).slice(0, 160), looksLikeGroqAuthFail: (String(responseText).includes('invalid_api_key') || String(responseText).includes('Invalid API Key') || String(responseText).includes('Error generating response: 401')) }, timestamp: Date.now() }) }).catch(() => { });
            // #endregion agent log
        }
        else {
            responseText = "I couldn't find any relevant memories to answer that.";
            sources = [];
        }
        res.json({ response: responseText, sources });
    }
    catch (error) {
        logger_1.logger.error("Error in recall chat:", error);
        res.status(500).json({ message: "Error processing recall query" });
    }
};
exports.recallChat = recallChat;
