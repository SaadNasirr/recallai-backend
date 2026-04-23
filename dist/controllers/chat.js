"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getChatHistory = exports.getChatSession = exports.getSessionHistory = exports.sendMessage = exports.createChatSession = exports.getAllSessions = void 0;
const ChatSession_1 = require("../models/ChatSession");
const generative_ai_1 = require("@google/generative-ai");
const groq_sdk_1 = __importDefault(require("groq-sdk"));
const uuid_1 = require("uuid");
const logger_1 = require("../utils/logger");
const client_1 = require("../inngest/client");
const User_1 = require("../models/User");
const mongoose_1 = require("mongoose");
let _gemini = null;
let _groq = null;
function readGeminiKey() {
    const key = process.env.GEMINI_API_KEY?.trim();
    return key ? key : null;
}
function readGroqKey() {
    const key = process.env.GROQ_API_KEY?.trim();
    return key ? key : null;
}
function isQuotaError(err) {
    const status = err?.status;
    const msg = String(err?.message || "").toLowerCase();
    return status === 429 || msg.includes("quota") || msg.includes("too many requests");
}
function isInvalidGroqKey(err) {
    const msg = String(err?.message || "").toLowerCase();
    const code = String(err?.error?.error?.code || err?.error?.code || "");
    return code === "invalid_api_key" || msg.includes("invalid api key") || err?.status === 401;
}
function localTherapyFallback(userMessage) {
    const text = userMessage.toLowerCase();
    const riskWords = ["suicide", "kill myself", "self harm", "hurt myself", "end my life"];
    const anxietyWords = ["anxious", "anxiety", "panic", "nervous", "overwhelmed", "stress"];
    const sadWords = ["sad", "depressed", "empty", "hopeless", "lonely"];
    const sleepWords = ["sleep", "insomnia", "can't sleep", "cant sleep", "nightmare"];
    const isRisk = riskWords.some((w) => text.includes(w));
    const isAnxious = anxietyWords.some((w) => text.includes(w));
    const isSad = sadWords.some((w) => text.includes(w));
    const isSleep = sleepWords.some((w) => text.includes(w));
    if (isRisk) {
        return {
            response: "Thank you for telling me this. You matter, and your safety is the top priority right now. If you might act on these thoughts, please call your local emergency number now or contact a crisis helpline immediately. If you want, I can stay with you while we make a simple safety plan for the next 10 minutes.",
            analysis: {
                emotionalState: "high distress",
                themes: ["safety", "crisis"],
                riskLevel: 9,
                recommendedApproach: "safety-first crisis support",
                progressIndicators: ["shared difficult feelings", "accepted immediate support"],
            },
        };
    }
    if (isAnxious) {
        return {
            response: "I hear you. Let us slow this down together for one minute. Try this now: inhale for 4 seconds, hold for 4, exhale for 6. Repeat 4 rounds. Then name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, and 1 you taste. If you want, tell me what thought is making the anxiety strongest right now and we will unpack it step by step.",
            analysis: {
                emotionalState: "anxious",
                themes: ["anxiety", "grounding"],
                riskLevel: 2,
                recommendedApproach: "grounding + paced breathing",
                progressIndicators: ["asked for help", "open to regulation exercise"],
            },
        };
    }
    if (isSad) {
        return {
            response: "That sounds heavy, and I am glad you shared it. We can take this gently. Could you tell me one moment today that felt hardest? After that, we can choose one tiny action for the next hour to make things 1% easier.",
            analysis: {
                emotionalState: "low mood",
                themes: ["sadness", "support"],
                riskLevel: 3,
                recommendedApproach: "validation + behavioral activation",
                progressIndicators: ["expressed feelings", "engaging in reflection"],
            },
        };
    }
    if (isSleep) {
        return {
            response: "Sleep problems can make everything feel harder. For tonight, try a short wind-down: no phone for 30 minutes, dim lights, slow breathing for 2 minutes, and write tomorrow's worries on paper so your mind does not hold them in bed. Want a personalized bedtime routine in 3 simple steps?",
            analysis: {
                emotionalState: "fatigued/stressed",
                themes: ["sleep", "routine"],
                riskLevel: 1,
                recommendedApproach: "sleep hygiene coaching",
                progressIndicators: ["identified practical concern"],
            },
        };
    }
    return {
        response: "Thank you for opening up. I am here with you. Tell me what feels most difficult right now, and what outcome you want by the end of this chat. We will break it into small, manageable steps together.",
        analysis: {
            emotionalState: "neutral",
            themes: ["support", "clarification"],
            riskLevel: 0,
            recommendedApproach: "client-centered supportive counseling",
            progressIndicators: ["engaged in conversation"],
        },
    };
}
function getGemini() {
    if (!_gemini) {
        _gemini = new generative_ai_1.GoogleGenerativeAI(readGeminiKey() || "");
    }
    return _gemini;
}
function getGroq() {
    if (!_groq) {
        _groq = new groq_sdk_1.default({ apiKey: readGroqKey() || undefined });
    }
    return _groq;
}
// Get all chat sessions for the authenticated user
const getAllSessions = async (req, res) => {
    try {
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const sessions = await ChatSession_1.ChatSession.find({ userId })
            .sort({ startTime: -1 })
            .lean();
        res.json(sessions);
    }
    catch (error) {
        logger_1.logger.error("Error fetching all sessions:", error);
        res.status(500).json({ message: "Error fetching sessions" });
    }
};
exports.getAllSessions = getAllSessions;
// Create a new chat session
const createChatSession = async (req, res) => {
    try {
        if (!req.user || !req.user.id) {
            return res
                .status(401)
                .json({ message: "Unauthorized - User not authenticated" });
        }
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const user = await User_1.User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }
        const sessionId = (0, uuid_1.v4)();
        const session = new ChatSession_1.ChatSession({
            sessionId,
            userId,
            startTime: new Date(),
            status: "active",
            messages: [],
        });
        await session.save();
        res.status(201).json({
            message: "Chat session created successfully",
            sessionId: session.sessionId,
        });
    }
    catch (error) {
        logger_1.logger.error("Error creating chat session:", error);
        res.status(500).json({
            message: "Error creating chat session",
            error: error instanceof Error ? error.message : "Unknown error",
        });
    }
};
exports.createChatSession = createChatSession;
// Send a message in the chat session
const sendMessage = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { message } = req.body;
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        logger_1.logger.info("Processing message:", { sessionId, message });
        const session = await ChatSession_1.ChatSession.findOne({ sessionId });
        if (!session) {
            logger_1.logger.warn("Session not found:", { sessionId });
            return res.status(404).json({ message: "Session not found" });
        }
        if (session.userId.toString() !== userId.toString()) {
            logger_1.logger.warn("Unauthorized access attempt:", { sessionId, userId });
            return res.status(403).json({ message: "Unauthorized" });
        }
        const event = {
            name: "therapy/session.message",
            data: {
                message,
                history: session.messages,
                memory: {
                    userProfile: {
                        emotionalState: [],
                        riskLevel: 0,
                        preferences: {},
                    },
                    sessionContext: {
                        conversationThemes: [],
                        currentTechnique: null,
                    },
                },
                goals: [],
                systemPrompt: `You are an AI therapist assistant. Your role is to:
        1. Provide empathetic and supportive responses
        2. Use evidence-based therapeutic techniques
        3. Maintain professional boundaries
        4. Monitor for risk factors
        5. Guide users toward their therapeutic goals`,
            },
        };
        logger_1.logger.info("Sending message to Inngest:", { event });
        await client_1.inngest.send(event);
        const historyText = session.messages
            .slice(-6)
            .map((m) => `${m.role === "user" ? "Patient" : "Therapist"}: ${m.content}`)
            .join("\n");
        const combinedPrompt = `You are a compassionate AI therapist. Respond to the patient's message below.

Conversation so far:
${historyText || "(new conversation)"}

Patient: ${message}

Respond with ONLY a valid JSON object (no markdown, no backticks):
{
  "response": "your warm, empathetic therapeutic response here",
  "analysis": {
    "emotionalState": "brief emotional state description",
    "themes": ["theme1"],
    "riskLevel": 0,
    "recommendedApproach": "approach name",
    "progressIndicators": ["indicator1"]
  }
}`;
        let response;
        let analysis;
        const groqKey = readGroqKey();
        const geminiKey = readGeminiKey();
        try {
            const t0 = Date.now();
            let parsed;
            if (groqKey) {
                const completion = await getGroq().chat.completions.create({
                    model: "llama-3.1-8b-instant",
                    temperature: 0.3,
                    response_format: { type: "json_object" },
                    messages: [
                        {
                            role: "system",
                            content: "You are a compassionate AI therapist. You MUST return ONLY valid JSON. Keep responses supportive, professional, and concise.",
                        },
                        { role: "user", content: combinedPrompt },
                    ],
                });
                const raw = (completion.choices?.[0]?.message?.content || "{}").trim();
                parsed = JSON.parse(raw);
            }
            else if (geminiKey) {
                const model = getGemini().getGenerativeModel({ model: "gemini-2.0-flash" });
                const result = await model.generateContent(combinedPrompt);
                const text = result.response.text().trim();
                const clean = text.replace(/```json\s*|\s*```/g, "").trim();
                parsed = JSON.parse(clean);
            }
            else {
                throw new Error("No AI provider key configured");
            }
            response =
                parsed.response ||
                    "I'm here to support you. Could you tell me more?";
            analysis =
                parsed.analysis || {
                    emotionalState: "neutral",
                    themes: [],
                    riskLevel: 0,
                    recommendedApproach: "supportive",
                    progressIndicators: [],
                };
            const tMs = Date.now() - t0;
            // #region agent log
            fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'adef53' }, body: JSON.stringify({ sessionId: 'adef53', runId: 'post-fix', hypothesisId: 'H3', location: 'src/controllers/chat.ts:provider', message: 'Therapist response generated', data: { tMs }, timestamp: Date.now() }) }).catch(() => { });
            // #endregion agent log
        }
        catch (aiError) {
            const errMessage = aiError instanceof Error ? aiError.message : String(aiError);
            // Groq -> Gemini fallback
            if (groqKey && (isInvalidGroqKey(aiError) || isQuotaError(aiError)) && geminiKey) {
                try {
                    const model = getGemini().getGenerativeModel({ model: "gemini-2.0-flash" });
                    const result = await model.generateContent(combinedPrompt);
                    const text = result.response.text().trim();
                    const clean = text.replace(/```json\s*|\s*```/g, "").trim();
                    const parsed = JSON.parse(clean);
                    response =
                        parsed.response ||
                            "I'm here to support you. Could you tell me more?";
                    analysis =
                        parsed.analysis || {
                            emotionalState: "neutral",
                            themes: [],
                            riskLevel: 0,
                            recommendedApproach: "supportive",
                            progressIndicators: [],
                        };
                }
                catch (geminiError) {
                    if (isQuotaError(geminiError)) {
                        logger_1.logger.warn("Gemini quota exceeded after Groq failure; using local fallback.");
                    }
                    else {
                        const gm = geminiError instanceof Error ? geminiError.message : String(geminiError);
                        logger_1.logger.warn("Gemini unavailable after Groq failure; using local fallback.", {
                            error: gm.slice(0, 220),
                        });
                    }
                    const fallback = localTherapyFallback(message);
                    response = fallback.response;
                    analysis = fallback.analysis;
                }
            }
            else if (isQuotaError(aiError)) {
                logger_1.logger.warn("AI provider quota exceeded; using local therapist fallback.");
                const fallback = localTherapyFallback(message);
                response = fallback.response;
                analysis = fallback.analysis;
            }
            else {
                logger_1.logger.warn("AI provider unavailable; using local therapist fallback.", {
                    error: errMessage.slice(0, 220),
                });
                const fallback = localTherapyFallback(message);
                response = fallback.response;
                analysis = fallback.analysis;
            }
        }
        logger_1.logger.info("Generated response successfully");
        session.messages.push({
            role: "user",
            content: message,
            timestamp: new Date(),
        });
        session.messages.push({
            role: "assistant",
            content: response || "I'm here to support you. Could you tell me more?",
            timestamp: new Date(),
            metadata: {
                analysis,
                progress: {
                    emotionalState: analysis.emotionalState,
                    riskLevel: analysis.riskLevel,
                },
            },
        });
        await session.save();
        logger_1.logger.info("Session updated successfully:", { sessionId });
        res.json({
            response,
            message: response,
            analysis,
            metadata: {
                progress: {
                    emotionalState: analysis.emotionalState,
                    riskLevel: analysis.riskLevel,
                },
            },
        });
    }
    catch (error) {
        logger_1.logger.error("Error in sendMessage:", error);
        res.status(500).json({
            message: "Error processing message",
            error: error instanceof Error ? error.message : "Unknown error",
        });
    }
};
exports.sendMessage = sendMessage;
// Get chat session history
const getSessionHistory = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const session = (await ChatSession_1.ChatSession.findById(sessionId).exec());
        if (!session) {
            return res.status(404).json({ message: "Session not found" });
        }
        if (session.userId.toString() !== userId.toString()) {
            return res.status(403).json({ message: "Unauthorized" });
        }
        res.json({
            messages: session.messages,
            startTime: session.startTime,
            status: session.status,
        });
    }
    catch (error) {
        logger_1.logger.error("Error fetching session history:", error);
        res.status(500).json({ message: "Error fetching session history" });
    }
};
exports.getSessionHistory = getSessionHistory;
const getChatSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        logger_1.logger.info(`Getting chat session: ${sessionId}`);
        const chatSession = await ChatSession_1.ChatSession.findOne({ sessionId });
        if (!chatSession) {
            logger_1.logger.warn(`Chat session not found: ${sessionId}`);
            return res.status(404).json({ error: "Chat session not found" });
        }
        logger_1.logger.info(`Found chat session: ${sessionId}`);
        res.json(chatSession);
    }
    catch (error) {
        logger_1.logger.error("Failed to get chat session:", error);
        res.status(500).json({ error: "Failed to get chat session" });
    }
};
exports.getChatSession = getChatSession;
const getChatHistory = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = new mongoose_1.Types.ObjectId(req.user.id);
        const session = await ChatSession_1.ChatSession.findOne({ sessionId });
        if (!session) {
            return res.status(404).json({ message: "Session not found" });
        }
        if (session.userId.toString() !== userId.toString()) {
            return res.status(403).json({ message: "Unauthorized" });
        }
        res.json(session.messages);
    }
    catch (error) {
        logger_1.logger.error("Error fetching chat history:", error);
        res.status(500).json({ message: "Error fetching chat history" });
    }
};
exports.getChatHistory = getChatHistory;
