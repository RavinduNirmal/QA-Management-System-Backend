import { Request, Response } from 'express';
import { analyzeReports } from '../services/analyzer.service';
import { generateExcelReport } from '../services/reportGenerator.service';
import { AnalysisConfig } from '../types/analysis.types';

export class AnalysisController {
  /**
   * Analyze sales and failed reports
   */
  async analyze(req: Request, res: Response): Promise<void> {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      
      const salesFile = files?.['salesReport']?.[0];
      const failedFile = files?.['failedReport']?.[0];

      if (!salesFile || !failedFile) {
        res.status(400).json({ error: 'Both files are required' });
        return;
      }

      console.log(`📄 Sales file: ${salesFile.originalname} (${(salesFile.size / 1024 / 1024).toFixed(2)} MB)`);
      console.log(`📄 Failed file: ${failedFile.originalname} (${(failedFile.size / 1024 / 1024).toFixed(2)} MB)`);

      const config: AnalysisConfig = {
        highTimeLimit: parseInt(req.body.highTimeLimit as string) || 300,
        mediumTimeLimit: parseInt(req.body.mediumTimeLimit as string) || 120
      };

      console.log(`⚙️ Config: High=${config.highTimeLimit}s, Medium=${config.mediumTimeLimit}s`);

      const result = await analyzeReports(
        salesFile.buffer,
        failedFile.buffer,
        config
      );

      console.log(`✅ Analysis complete: ${result.totalFailures} failures, ${result.totalRecovered} recovered (${result.recoveryRate}%)`);
      
      res.json(result);
    } catch (error) {
      console.error('❌ Analysis error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Analysis failed' });
    }
  }

  /**
   * Export results as Excel report
   */
  async exportReport(req: Request, res: Response): Promise<void> {
    try {
      const { results } = req.body;

      if (!results) {
        res.status(400).json({ error: 'Results data is required' });
        return;
      }

      console.log('📊 Export request received');
      const excelBuffer = await generateExcelReport(results);

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename=card_read_error_recovery_analysis.xlsx');
      res.send(excelBuffer);
      
      console.log('✅ Export complete');
    } catch (error) {
      console.error('❌ Export error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Export failed' });
    }
  }
}