import fs from 'fs';
import { Groq } from 'groq-sdk';

const readGroqKey = () => process.env.GROQ_API_KEY?.trim();
const getGroqClient = () => new Groq({
    apiKey: readGroqKey(),
});

/**
 * Encodes a buffer to a base64 string
 */
export const encodeImage = (imageBuffer: Buffer): string => {
    return imageBuffer.toString('base64');
};

/**
 * Analyzes an image with a text query using Groq's Vision model.
 */
export const analyzeImageWithQuery = async (
    query: string,
    encodedImage: string,
    model: string = 'meta-llama/llama-4-scout-17b-16e-instruct'
) => {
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
    } catch (error: any) {
        console.error('Error analyzing image:', error);
        throw new Error(`Error analyzing image: ${error.message}`);
    }
};

/**
 * Transcribes audio using Groq's Whisper model.
 * Input expects the file path to the audio file.
 */
export const transcribeAudio = async (
    audioFilePath: string,
    model: string = 'whisper-large-v3'
) => {
    try {
        const groq = getGroqClient();
        const transcription = await groq.audio.transcriptions.create({
            model: model,
            file: fs.createReadStream(audioFilePath),
            language: 'en',
        });
        return transcription.text;
    } catch (error: any) {
        console.error('Error transcribing audio:', error);
        throw new Error(`Error transcribing audio: ${error.message}`);
    }
};
