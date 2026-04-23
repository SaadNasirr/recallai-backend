import { Request, Response } from "express";
import { Types } from "mongoose";
import { Memory } from "../models/Memory";
import { generateEmbedding, vectorSearch } from "../utils/embeddings";
import {
  detectRetrievalIntent,
  normalizeQueryWithLLM,
  generateRecallResponse,
} from "../utils/groqRecall";
import { logger } from "../utils/logger";

const TIME_KEYWORDS = [
  "today", "tomorrow", "yesterday", "next", "last", "week",
  "month", "year", "monday", "tuesday", "wednesday", "thursday",
  "friday", "saturday", "sunday",
];

// POST /recall/chat — FAISS-style search + Groq response
export const recallChat = async (req: Request, res: Response) => {
  try {
    const userId = new Types.ObjectId(req.user.id);
    const { query } = req.body;

    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({ message: "Query is required" });
    }

    logger.info("Recall chat query:", { query });

    // #region agent log
    fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'adef53'},body:JSON.stringify({sessionId:'adef53',runId:'pre',hypothesisId:'H2',location:'src/controllers/recall.ts:entry',message:'recallChat received',data:{queryPreview:query.slice(0,160)},timestamp:Date.now()})}).catch(()=>{});
    // #endregion agent log

    // 1. Normalize query if it has time keywords (exact Recall AI logic)
    let searchQuery = query;
    const hasTimeKeyword = TIME_KEYWORDS.some((k) =>
      query.toLowerCase().includes(k)
    );
    if (hasTimeKeyword) {
      logger.info("Time context detected, normalizing query...");
      searchQuery = await normalizeQueryWithLLM(query);
    }
    logger.info("Search query:", { searchQuery });

    // 2. Detect retrieval intent (exact Recall AI logic)
    const filterType = await detectRetrievalIntent(query);
    logger.info("Intent filter:", { filterType });

    // 3. Load all user's memories with embeddings
    // IMPORTANT: exclude "recall of recall" entries (Android used to save recall Q/A back into /memory).
    // This pollutes retrieval and makes recall answers worse.
    const allMemoriesRaw = await Memory.find({ userId }).lean();
    const allMemories = allMemoriesRaw.filter((m: any) => {
      const rawText = String(m?.rawText || "");
      const originalInput = String(m?.originalInput || "");
      return !rawText.startsWith("Recall Query:") && !originalInput.startsWith("Recall Query:");
    });

    // #region agent log
    fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'adef53'},body:JSON.stringify({sessionId:'adef53',runId:'pre',hypothesisId:'H2',location:'src/controllers/recall.ts:pre-search',message:'recall search setup',data:{hasTimeKeyword,searchQueryPreview:String(searchQuery).slice(0,160),filterType,memoriesCount:allMemories.length},timestamp:Date.now()})}).catch(()=>{});
    // #endregion agent log

    if (allMemories.length === 0) {
      return res.json({
        response: "You haven't saved any memories yet. Go to the Memory Bank to add some!",
        sources: [],
      });
    }

    // 4. Generate query embedding
    const queryVec = await generateEmbedding(searchQuery);

    const K = 5;

    // ATTEMPT 1: Search with type filter (exact Recall AI logic)
    let filteredResults: any[] = [];
    if (filterType) {
      filteredResults = vectorSearch(queryVec, allMemories as any, K, filterType);
    }

    // ATTEMPT 2: Always search unfiltered (exact Recall AI logic)
    const unfilteredResults = vectorSearch(queryVec, allMemories as any, K, undefined);

    // Merge and deduplicate (exact Recall AI logic)
    const seenIds = new Set<string>();
    const memories: any[] = [];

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
    let responseText: string;
    let sources: string[];

    if (finalMemories.length > 0) {
      // #region agent log
      fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'adef53'},body:JSON.stringify({sessionId:'adef53',runId:'pre',hypothesisId:'H2',location:'src/controllers/recall.ts:post-retrieval',message:'recall retrieved memories',data:{finalCount:finalMemories.length,top:finalMemories.slice(0,5).map((m:any)=>({id:String(m._id),type:m.type,eventTime:m.eventTime,rawTextPreview:String(m.rawText||'').slice(0,120)}))},timestamp:Date.now()})}).catch(()=>{});
      // #endregion agent log

      const t0 = Date.now();
      responseText = await generateRecallResponse(query, finalMemories);
      const tGenMs = Date.now() - t0;
      sources = finalMemories.map(
        (m) => `[${m.type}] ${m.rawText}`
      );

      // #region agent log
      fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'adef53'},body:JSON.stringify({sessionId:'adef53',runId:'pre',hypothesisId:'H1',location:'src/controllers/recall.ts:post-generate',message:'recall generated response',data:{tGenMs,responsePreview:String(responseText).slice(0,160),looksLikeGroqAuthFail:(String(responseText).includes('invalid_api_key')||String(responseText).includes('Invalid API Key')||String(responseText).includes('Error generating response: 401'))},timestamp:Date.now()})}).catch(()=>{});
      // #endregion agent log
    } else {
      responseText = "I couldn't find any relevant memories to answer that.";
      sources = [];
    }

    res.json({ response: responseText, sources });
  } catch (error) {
    logger.error("Error in recall chat:", error);
    res.status(500).json({ message: "Error processing recall query" });
  }
};
