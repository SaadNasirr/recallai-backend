import { Router } from 'express';
import multer from 'multer';
import { analyzeObjectLocator } from '../controllers/locator.controller';

const router = Router();
const upload = multer({ dest: 'uploads/' });

// Route to handle object locator
router.post('/', upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'audio', maxCount: 1 }
]), analyzeObjectLocator);

export default router;
