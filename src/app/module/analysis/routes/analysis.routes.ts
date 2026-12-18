import { Router } from 'express';
import multer from 'multer';
import { AnalysisController } from '../controllers/analysis.controller';

const router = Router();
const analysisController = new AnalysisController();

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.originalname.match(/\.(xlsx|xls)$/)) {
      cb(null, true);
    } else {
      cb(new Error('Only Excel files are allowed'));
    }
  }
});

/**
 * Upload and analyze both files
 */
router.post(
  '/analyze',
  upload.fields([
    { name: 'salesReport', maxCount: 1 },
    { name: 'failedReport', maxCount: 1 }
  ]),
  (req, res) => analysisController.analyze(req, res)
);

/**
 * Generate and download Excel report
 */
router.post('/export', (req, res) => analysisController.exportReport(req, res));

/**
 * Health check for analysis module
 */
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', module: 'analysis' });
});

export default router;