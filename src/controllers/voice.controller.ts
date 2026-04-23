import { Request, Response } from 'express';
import { transcribeAudioLocal, generateSpeechLocal } from '../utils/localVoice';
import fs from 'fs';
import path from 'path';

export const handleSpeechToText = async (req: Request, res: Response) => {
    try {
        const audioFile = req.file;

        if (!audioFile) {
            return res.status(400).json({ error: 'Audio file is required' });
        }

        // #region agent log
        fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'adef53'},body:JSON.stringify({sessionId:'adef53',runId:'pre',hypothesisId:'H4',location:'src/controllers/voice.controller.ts:entry',message:'STT request received',data:{originalName:audioFile.originalname,sizeBytes:audioFile.size,mimetype:audioFile.mimetype},timestamp:Date.now()})}).catch(()=>{});
        // #endregion agent log

        const t0 = Date.now();
        const transcribedText = await transcribeAudioLocal(audioFile.path);
        const tSttMs = Date.now() - t0;

        // Clean up tmp file
        fs.unlinkSync(audioFile.path);

        // #region agent log
        fetch('http://127.0.0.1:7784/ingest/ac388006-f95d-4864-b330-3913caf8f096',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'adef53'},body:JSON.stringify({sessionId:'adef53',runId:'pre',hypothesisId:'H4',location:'src/controllers/voice.controller.ts:exit',message:'STT finished',data:{tSttMs,textLen:transcribedText?.length||0,textPreview:String(transcribedText||'').slice(0,120)},timestamp:Date.now()})}).catch(()=>{});
        // #endregion agent log

        res.json({ text: transcribedText });
    } catch (error: any) {
        console.error('Error in STT controller:', error);
        res.status(500).json({ error: error.message });
    }
};

export const handleTextToSpeech = async (req: Request, res: Response) => {
    try {
        const { text } = req.body;

        if (!text) {
            return res.status(400).json({ error: 'Text is required for TTS' });
        }

        const audioFilePath = await generateSpeechLocal(text);

        // Send the file back down, and delete it once finished transmitting to save space
        res.sendFile(audioFilePath, (err) => {
            if (err) {
                console.error("Error sending audio file:", err);
            }
            try {
                if (fs.existsSync(audioFilePath)) {
                    fs.unlinkSync(audioFilePath);
                }
            } catch (cleanupErr) {
                console.error("Error cleaning up audio file:", cleanupErr);
            }
        });

    } catch (error: any) {
        console.error('Error in TTS controller:', error);
        res.status(500).json({ error: error.message });
    }
};
