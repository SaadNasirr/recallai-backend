"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyzeObjectLocator = void 0;
const groqVision_1 = require("../utils/groqVision");
const localVoice_1 = require("../utils/localVoice");
const fs_1 = __importDefault(require("fs"));
const analyzeObjectLocator = async (req, res) => {
    try {
        // Using multer fields: `image` and `audio`
        const files = req.files;
        const imageFile = files?.['image']?.[0];
        const audioFile = files?.['audio']?.[0];
        const textQuery = req.body.query || '';
        if (!imageFile) {
            return res.status(400).json({ error: 'Image file is required.' });
        }
        // process audio if present
        let transcribedText = '';
        if (audioFile) {
            transcribedText = await (0, localVoice_1.transcribeAudioLocal)(audioFile.path);
            fs_1.default.unlinkSync(audioFile.path); // clean up tmp audio
        }
        let finalQuery = textQuery;
        if (transcribedText) {
            finalQuery = `${finalQuery} (Voice: ${transcribedText})`.trim();
        }
        if (!finalQuery) {
            finalQuery = 'What is in this image?';
        }
        // Read image file and encode it base64
        const imageBuffer = fs_1.default.readFileSync(imageFile.path);
        const encodedImg = (0, groqVision_1.encodeImage)(imageBuffer);
        // cleanup image
        fs_1.default.unlinkSync(imageFile.path);
        const responseContent = await (0, groqVision_1.analyzeImageWithQuery)(finalQuery, encodedImg);
        return res.json({
            text_query: finalQuery,
            response: responseContent,
            audio_url: null
        });
    }
    catch (error) {
        console.error('Error in object locator controller:', error);
        return res.status(500).json({ error: error.message || 'Error processing request.' });
    }
};
exports.analyzeObjectLocator = analyzeObjectLocator;
