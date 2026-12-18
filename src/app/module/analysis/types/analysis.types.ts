export interface AnalysisConfig {
  highTimeLimit: number;
  mediumTimeLimit: number;
}

export interface RecoveryRecord {
  failedTime: string;
  failedVm: string;
  failedItem: string;
  failedCard?: string;
  failedCategory?: string;
  successTime: string;
  successItem: string;
  successCard?: string;
  timeGapSeconds: number;
  gapFormatted: string;
  SalePrice: number;
}

export interface BreakdownItem {
  count: number;
  usd: number;
}

export interface AnalysisBreakdown {
  'high_confidence_card_read': BreakdownItem;
  'high_confidence_other': BreakdownItem;
  'medium_confidence_card_read': BreakdownItem;
  'medium_confidence_other': BreakdownItem;
  'total_recovered': BreakdownItem;
  'user_cancelled': BreakdownItem;
  'amex': BreakdownItem;
  'timeout': BreakdownItem;
  'sale_sp': BreakdownItem;
  'communication_failure': BreakdownItem;
  'emv_error': BreakdownItem;
  'card_read_error': BreakdownItem;
  'online_connection_error': BreakdownItem;
  'other': BreakdownItem;
  'bank_errors': Record<string, BreakdownItem>;
  'total_failures': BreakdownItem;
  'total_genuine_failures': BreakdownItem;
  [key: string]: BreakdownItem | Record<string, BreakdownItem> | undefined;
}

export interface VmStats {
  total: number;
  highCardRead: number;
  highOther: number;
  mediumCardRead: number;
  mediumOther: number;
  recovered: number;
  rate: number;
}

export interface AnalysisResult {
  highConfidenceCardRead: RecoveryRecord[];
  highConfidenceOther: RecoveryRecord[];
  mediumConfidenceCardRead: RecoveryRecord[];
  mediumConfidenceOther: RecoveryRecord[];
  totalFailures: number;
  totalHighCardRead: number;
  totalHighOther: number;
  totalHigh: number;
  totalMediumCardRead: number;
  totalMediumOther: number;
  totalMedium: number;
  totalRecovered: number;
  recoveryRate: number;
  unrecovered: number;
  totalCardReadErrors: number;
  totalCardReadUSD: number;
  totalCardReadRecovered: number;
  cardReadRecoveryRate: number;
  vmStats: Record<string, VmStats>;
  timeDistribution: {
    '0-30s': number;
    '31-60s': number;
    '61-90s': number;
    '91-120s': number;
    '>120s': number;
  };
  breakdown: AnalysisBreakdown;
  categoryDetails: Record<string, { label: string; items: any[] }>;
  totalAllFailures: number;
  totalGenuineFailures: number;
}

export interface ExcelReportOptions {
  filename?: string;
}