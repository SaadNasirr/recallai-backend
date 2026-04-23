"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateSpeechLocal = exports.transcribeAudioLocal = exports.encodeImage = void 0;
const fs_1 = __importDefault(require("fs"));
const axios_1 = __importDefault(require("axios"));
const form_data_1 = __importDefault(require("form-data"));
const path_1 = __importDefault(require("path"));
const PYTHON_SIDECAR_URL = 'http://localhost:8000';
/**
 * Encodes a buffer to a base64 string
 */
const encodeImage = (imageBuffer) => {
    return imageBuffer.toString('base64');
};
exports.encodeImage = encodeImage;
/**
 * Transcribes audio using the local Python faster-whisper sidecar.
 * Input expects the file path to the audio file.
 */
const transcribeAudioLocal = async (audioFilePath) => {
    try {
        const formData = new form_data_1.default();
        formData.append('audio', fs_1.default.createReadStream(audioFilePath), {
            filename: path_1.default.basename(audioFilePath),
            contentType: 'audio/wav', // or whatever format it is
        });
        const response = await axios_1.default.post(`${PYTHON_SIDECAR_URL}/stt`, formData, {
            headers: {
                ...formData.getHeaders(),
            },
        });
        return response.data.text;
    }
    catch (error) {
        console.error('Error invoking local STT:', error.message);
        throw new Error(`Local STT failed: ${error.message}`);
    }
};
exports.transcribeAudioLocal = transcribeAudioLocal;
/**
 * Generates speech using the local Python piper-tts sidecar.
 * Input expects text, outputs the path to the generated audio file.
 */
const generateSpeechLocal = async (text, outputFilename = `response_${Date.now()}.wav`) => {
    try {
        const response = await axios_1.default.post(`${PYTHON_SIDECAR_URL}/tts`, { text }, { responseType: 'stream' });
        const savePath = path_1.default.join(process.cwd(), 'uploads', outputFilename);
        // Ensure uploads directory exists
        if (!fs_1.default.existsSync(path_1.default.dirname(savePath))) {
            fs_1.default.mkdirSync(path_1.default.dirname(savePath), { recursive: true });
        }
        const writer = fs_1.default.createWriteStream(savePath);
        response.data.pipe(writer);
        return new Promise((resolve, reject) => {
            writer.on('finish', () => resolve(savePath));
            writer.on('error', reject);
        });
    }
    catch (error) {
        console.error('Error invoking local TTS:', error.message);
        throw new Error(`Local TTS failed: ${error.message}`);
    }
};
exports.generateSpeechLocal = generateSpeechLocal;
