"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.transcribeAudio = exports.analyzeImageWithQuery = exports.encodeImage = void 0;
const fs_1 = __importDefault(require("fs"));
const groq_sdk_1 = require("groq-sdk");
const readGroqKey = () => process.env.GROQ_API_KEY?.trim();
const getGroqClient = () => new groq_sdk_1.Groq({
    apiKey: readGroqKey(),
});
/**
 * Encodes a buffer to a base64 string
 */
const encodeImage = (imageBuffer) => {
    return imageBuffer.toString('base64');
};
exports.encodeImage = encodeImage;
/**
 * Analyzes an image with a text query using Groq's Vision model.
 */
const analyzeImageWithQuery = async (query, encodedImage, model = 'meta-llama/llama-4-scout-17b-16e-instruct') => {
    try {
        const groq = getGroqClient();
        const chatCompletion = await groq.chat.completions.create({
            messages: [
                {
                    role: 'user',
                    // @ts-ignore - The Groq SDK types might not be perfectly aligned with vision inputs everywhere, using generic structure
                    content: [
                        {
                            type: 'text',
                            text: query,
                        },
                        {
                            type: 'image_url',
                            image_url: {
                                url: `data:image/jpeg;base64,${encodedImage}`,
                            },
                        },
                    ],
                },
            ],
            model: model,
            temperature: 0.7,
            max_tokens: 500,
        });
        return chatCompletion.choices[0]?.message?.content || 'No response generated';
    }
    catch (error) {
        console.error('Error analyzing image:', error);
        throw new Error(`Error analyzing image: ${error.message}`);
    }
};
exports.analyzeImageWithQuery = analyzeImageWithQuery;
/**
 * Transcribes audio using Groq's Whisper model.
 * Input expects the file path to the audio file.
 */
const transcribeAudio = async (audioFilePath, model = 'whisper-large-v3') => {
    try {
        const groq = getGroqClient();
        const transcription = await groq.audio.transcriptions.create({
            model: model,
            file: fs_1.default.createReadStream(audioFilePath),
            language: 'en',
        });
        return transcription.text;
    }
    catch (error) {
        console.error('Error transcribing audio:', error);
        throw new Error(`Error transcribing audio: ${error.message}`);
    }
};
exports.transcribeAudio = transcribeAudio;
