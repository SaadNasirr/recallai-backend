"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyzeMemoryContent = analyzeMemoryContent;
exports.detectRetrievalIntent = detectRetrievalIntent;
exports.normalizeQueryWithLLM = normalizeQueryWithLLM;
exports.generateRecallResponse = generateRecallResponse;
const groq_sdk_1 = __importDefault(require("groq-sdk"));
// Native date helpers (avoids date-fns dependency)
function fmtDateTime(d) {
    const pad = (n) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function fmtDayName(d) {
    return d.toLocaleDateString('en-US', { weekday: 'long' });
}
// Lazy Groq client — created on first use so dotenv.config() has already run
let _groq = null;
let _groqAuthFailed = false;
function readGroqKey() {
    const key = process.env.GROQ_API_KEY?.trim();
    return key ? key : null;
}
function getGroq() {
    if (!_groq) {
        _groq = new groq_sdk_1.default({ apiKey: readGroqKey() || undefined });
    }
    return _groq;
}
function isInvalidGroqKey(err) {
    const msg = String(err?.message || "");
    const code = String(err?.error?.error?.code || err?.error?.code || "");
    return (msg.includes("Invalid API Key") ||
        msg.includes("invalid_api_key") ||
        code === "invalid_api_key" ||
        (err?.status === 401));
}
function fallbackRecallFromMemories(query, memories) {
    // Deterministic fallback: still answers *from* retrieved memories.
    // Best-effort to satisfy queries like "what did I say last time?"
    const q = query.toLowerCase();
    if (memories.length === 0)
        return "I couldn't find any relevant memories to answer that.";
    const top = memories[0];
    const topText = String(top.text || "");
    // Memory text often looks like:
    // "[2026-..] User: ..." or "User (voice): ..." or "User: ..."
    // We extract only the user utterance for 1–2 line answers.
    const userMatch = topText.match(/(?:^\[.*?\]\s*)?User(?:\s*\(voice\))?\s*:\s*(.+)$/im) ||
        topText.match(/Patient\s*:\s*(.+)$/im);
    const userSaid = (userMatch?.[1] || "").trim();
    // Timestamp often exists at start of stored memory: "[YYYY-MM-DD HH:MM:SS]"
    const timeMatch = topText.match(/^\[(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})\]/);
    const memoryTime = (timeMatch?.[1] || "").trim();
    if (q.includes("last time") || q.includes("what did i say")) {
        // 1–2 line answer, not a full transcript.
        if (userSaid)
            return `You said: ${userSaid}`;
        // Fallback: first sentence-ish
        return `Latest memory: ${topText.slice(0, 140)}${topText.length > 140 ? "..." : ""}`;
    }
    if (q.startsWith("when") || q.includes("when did") || q.includes("what time") || q.includes("what date")) {
        if (memoryTime && userSaid)
            return `You said "${userSaid}" on ${memoryTime}.`;
        if (memoryTime)
            return `That happened on ${memoryTime}.`;
    }
    const lines = memories.slice(0, 5).map((m, i) => `${i + 1}) ${m.text}`);
    // Keep it short for demo UX.
    return `Most relevant memory: ${String(memories[0].text || "").slice(0, 180)}${String(memories[0].text || "").length > 180 ? "..." : ""}`;
}
// ─── Exact Recall AI Prompts ──────────────────────────────────────────────────
/**
 * Analyze memory content using Groq llama-3.3-70b-versatile
 * EXACT same prompt as Recall AI analyze_memory_content()
 */
async function analyzeMemoryContent(text) {
    const currentTime = new Date();
    const formattedTime = fmtDateTime(currentTime);
    const dayName = fmtDayName(currentTime);
    const systemPrompt = `
    Current Date: ${formattedTime} (${dayName})
    
    Task: Analyze the user's text to extract structural metadata.
    
    Return a JSON object with these fields:
    1. "normalized_text": Rewrite replacing relative times (today, tomorrow) with YYYY-MM-DD.
    2. "event_time": ISO 8601 timestamp (YYYY-MM-DD HH:MM:SS) if a specific event time is mentioned. Else null.
    3. "memory_type": Choose ONE from ["event", "habit", "location", "object", "conversation", "note"].
       - "event": A specific occurrence (e.g., "Met Ali", "Went to park").
       - "habit": A recurring action (e.g., "I run every morning").
       - "location": Where something is (e.g., "Keys are on the table", "Parked car under tree").
       - "object": Description of an item (e.g., "My laptop is silver").
       - "conversation": Record of a chat (e.g., "Discussed project with Sam").
       - "note": General thought or info.
    4. "tags": List of 1-3 short, lowercase keywords (e.g., ["car", "parking"]).

    CRITICAL DATE RULES:
    - If the user says "today" or "just now" or "now", the output \`event_time\` MUST BE EXACTLY "${formattedTime}".
    - If the user simply states an event without a time, default the \`event_time\` to EXACTLY "${formattedTime}".
    - Do NOT default the time to 00:00:00 unless the user specifically implies midnight.

    Example 1:
    User: "I parked under the big tree yesterday"
    Output: { "normalized_text": "On [Yesterday] I parked under the big tree", "event_time": "[Yesterday]", "memory_type": "location", "tags": ["parking", "car"] }

    Example 2:
    User: "I run 5km every Sunday"
    Output: { "normalized_text": "I run 5km every Sunday", "event_time": null, "memory_type": "habit", "tags": ["running", "health"] }
    
    Example 3:
    User: "Today I had a meeting with Sam"
    Output: { "normalized_text": "Today I had a meeting with Sam", "event_time": "${formattedTime}", "memory_type": "conversation", "tags": ["meeting", "sam"] }

    RETURN ONLY JSON.
    `;
    try {
        if (!readGroqKey() || _groqAuthFailed) {
            return {
                normalized_text: text,
                event_time: formattedTime,
                memory_type: "note",
                tags: [],
            };
        }
        const completion = await getGroq().chat.completions.create({
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: text },
            ],
            model: "llama-3.3-70b-versatile",
            temperature: 0.1,
            response_format: { type: "json_object" },
        });
        const result = completion.choices[0].message.content || "{}";
        return JSON.parse(result);
    }
    catch (error) {
        if (isInvalidGroqKey(error)) {
            _groqAuthFailed = true;
            console.warn("Groq auth failed in memory analysis; using local fallback.");
        }
        else {
            console.error("Error in memory analysis:", error);
        }
        return {
            normalized_text: text,
            event_time: null,
            memory_type: "note",
            tags: [],
        };
    }
}
/**
 * Detect retrieval intent using llama-3.1-8b-instant
 * EXACT same prompt as Recall AI detect_retrieval_intent()
 */
async function detectRetrievalIntent(query) {
    const systemPrompt = `
    Task: meaningful filtering of memory search results.
    Determine which 'memory_type' (location, habit, event, object, conversation, note) the user is looking for based on their question.
    
    Rules:
    - "Where is/are..." -> "location" (or "object")
    - "Where did I put..." -> "location"
    - "Do I usually...", "How often...", "My routine..." -> "habit"
    - "When did I...", "What did I do..." -> "event"
    - "What is...", "Describe..." -> "object"
    - "What did we talk about...", "Said to..." -> "conversation"
    - If unsure or general, return "null".
    
    Return ONLY a JSON object: {"filter_type": "string_or_null"}
    `;
    try {
        if (!readGroqKey() || _groqAuthFailed)
            return null;
        const completion = await getGroq().chat.completions.create({
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: query },
            ],
            model: "llama-3.1-8b-instant",
            temperature: 0.1,
            response_format: { type: "json_object" },
        });
        const result = completion.choices[0].message.content || "{}";
        const data = JSON.parse(result);
        return data.filter_type || null;
    }
    catch (error) {
        if (isInvalidGroqKey(error)) {
            _groqAuthFailed = true;
        }
        return null;
    }
}
/**
 * Normalize time-sensitive queries for better vector search
 * EXACT same logic as Recall AI normalize_content_with_llm()
 */
async function normalizeQueryWithLLM(text) {
    const systemPrompt = "Task: Rewrite the user's query to be a standalone, clear semantic search query for a vector database. Remove conversational filler.";
    try {
        if (!readGroqKey() || _groqAuthFailed)
            return text;
        const completion = await getGroq().chat.completions.create({
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: text },
            ],
            model: "llama-3.1-8b-instant",
            temperature: 0.1,
        });
        return completion.choices[0].message.content?.trim() || text;
    }
    catch (error) {
        if (isInvalidGroqKey(error)) {
            _groqAuthFailed = true;
        }
        return text;
    }
}
/**
 * Generate Groq chat response from retrieved memories
 * EXACT same system prompt as Recall AI groq_chat_response()
 */
async function generateRecallResponse(query, memories) {
    const apiKey = readGroqKey();
    if (!apiKey) {
        return fallbackRecallFromMemories(query, memories);
    }
    if (_groqAuthFailed) {
        return fallbackRecallFromMemories(query, memories);
    }
    const memoryContext = memories.map((m) => `- ${m.text}`).join("\n");
    const currentTimeStr = `${fmtDateTime(new Date())} (${fmtDayName(new Date())})`;
    const systemPrompt = `You are Recall AI, a helpful memory assistant that remembers everything the user tells you.
    Current System Time: ${currentTimeStr}
    
    Instructions:
    - Answer the user's question based ONLY on the stored memories above.
    - The memories might have timestamps or dates embedded. Use the Current System Time to calculate relative times.
    - **CRITICAL: TIME SENSITIVITY**: If the user asks about a specific time (e.g., "today", "tomorrow", "this week"), YOU MUST ONLY discuss events within that specific window. 
    - **"TODAY" HANDLING**: "Today" ALWAYS means ${currentTimeStr}. If a memory says "today" but its timestamp is from yesterday, then THAT MEMORY IS NOT ABOUT TODAY. IGNORE IT.
    - Do NOT mention events from other dates (like next month) unless explicitly asked. If there are no memories for the requested date, simply say "I don't have any plans stored for [Date]." and STOP. Do not offer unrelated future info.
    - Be conversational but concise.
    `;
    try {
        const completion = await getGroq().chat.completions.create({
            messages: [
                { role: "system", content: systemPrompt },
                {
                    role: "user",
                    content: `User Question: ${query}\nRelevant Memories:\n${memoryContext}`,
                },
            ],
            model: "llama-3.1-8b-instant",
            temperature: 0.7,
        });
        return completion.choices[0].message.content || "I couldn't generate a response.";
    }
    catch (error) {
        if (isInvalidGroqKey(error)) {
            _groqAuthFailed = true;
            // #region agent log
            fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'post-fix', hypothesisId: 'H1', location: 'src/utils/groqRecall.ts:generateRecallResponse', message: 'Groq auth failed; using fallback recall', data: {}, timestamp: Date.now() }) }).catch(() => { });
            // #endregion agent log
            return fallbackRecallFromMemories(query, memories);
        }
        return `Error generating response: ${error.message}`;
    }
}
