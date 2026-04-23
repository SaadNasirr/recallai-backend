import { Request, Response } from 'express';
import { analyzeImageWithQuery, encodeImage } from '../utils/groqVision';
import { transcribeAudioLocal } from '../utils/localVoice';
import fs from 'fs';

export const analyzeObjectLocator = async (req: Request, res: Response) => {
    try {
        // Using multer fields: `image` and `audio`
        const files = req.files as { [fieldname: string]: Express.Multer.File[] };
        const imageFile = files?.['image']?.[0];
        const audioFile = files?.['audio']?.[0];
        const textQuery = req.body.query || '';

        if (!imageFile) {
            return res.status(400).json({ error: 'Image file is required.' });
        }

        // process audio if present
        let transcribedText = '';
        if (audioFile) {
            transcribedText = await transcribeAudioLocal(audioFile.path);
            fs.unlinkSync(audioFile.path); // clean up tmp audio
        }

        let finalQuery = textQuery;
        if (transcribedText) {
            finalQuery = `${finalQuery} (Voice: ${transcribedText})`.trim();
        }

        if (!finalQuery) {
            finalQuery = 'What is in this image?';
        }

        // Read image file and encode it base64
        const imageBuffer = fs.readFileSync(imageFile.path);
        const encodedImg = encodeImage(imageBuffer);

        // cleanup image
        fs.unlinkSync(imageFile.path);

        const responseContent = await analyzeImageWithQuery(finalQuery, encodedImg);

        return res.json({
            text_query: finalQuery,
            response: responseContent,
            audio_url: null
        });

    } catch (error: any) {
        console.error('Error in object locator controller:', error);
        return res.status(500).json({ error: error.message || 'Error processing request.' });
    }
};
