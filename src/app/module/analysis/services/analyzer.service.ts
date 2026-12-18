import * as XLSX from 'xlsx';
import dayjs from 'dayjs';
import {
  AnalysisConfig,
  AnalysisResult,
  BreakdownItem,
  RecoveryRecord,
  VmStats
} from '../types/analysis.types';

/**
 * Format time gap in seconds to readable format
 */
function formatTimeGap(seconds: number): string {
  if (seconds < 60) return `${Math.floor(seconds)}s`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}m${secs}s`;
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return `${hours}h${mins}m`;
}

/**
 * Bank error code descriptions mapping
 */
export const BANK_ERROR_DESCRIPTIONS: Record<string, string> = {
  '05': 'Bank Declined',
  '12': 'Invalid Transaction',
  '13': 'Invalid Amount',
  '14': 'Invalid Account',
  '25': 'Unable to Locate Original Record',
  '30': 'Format Error',
  '31': 'Bank Not Supported / Issuer Not Supported',
  '41': 'Lost Card',
  '43': 'Stolen Card',
  '45': 'Transaction Not Permitted / Restricted Transaction',
  '51': 'Insufficient Funds',
  '54': 'Expired Card',
  '55': 'Incorrect PIN',
  '57': 'Transaction Not Permitted to Cardholder',
  '65': 'Activity Limit Exceeded',
  '77': 'Reconciling Error',
  '78': 'Trace Not Found',
  '94': 'Duplicate Transaction',
  '96': 'System Error',
  'TO': 'Timeout',
  'Dup ECR Ref': 'Duplicate ECR Reference'
};

/**
 * Get bank error description
 */
export function getBankErrorDescription(code: string): string {
  return BANK_ERROR_DESCRIPTIONS[code] || `Error ${code}`;
}

/**
 * Parse Excel buffer to JSON
 */
export function parseExcel(buffer: Buffer): any[] {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

  let headerRowIndex = -1;
  let headers: any[] = [];

  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    if (row && row.length > 0) {
      const firstCell = String(row[0] || '').trim();
      if (firstCell === 'Item Code' || firstCell === 'Item Name') {
        headerRowIndex = i;
        headers = row;
        break;
      }
    }
  }

  if (headerRowIndex === -1) {
    headerRowIndex = 1;
    headers = data[1] || [];
  }

  const rows = data.slice(headerRowIndex + 1);

  return rows
    .filter((row: any[]) => Array.isArray(row) && row.some((cell: any) => cell !== null && cell !== undefined && cell !== ''))
    .map((row: any[]) => {
      const obj: Record<string, any> = {};
      headers.forEach((header, index) => {
        if (header) {
          const cleanHeader = String(header).trim();
          let key = cleanHeader;
          if (cleanHeader === 'Item Code') key = 'ItemCode';
          else if (cleanHeader === 'Item Name') key = 'ItemName';
          else if (cleanHeader === 'Vending Machine Serial No') key = 'VendingMachineSerialNo';
          else if (cleanHeader === 'Date Time') key = 'DateTime';
          else if (cleanHeader === 'Transaction Status') key = 'TransactionStatus';
          else if (cleanHeader === 'Error Code') key = 'ErrorCode';
          else if (cleanHeader === 'Reason') key = 'Reason';
          else if (cleanHeader === 'Card Label') key = 'CardLabel';
          else if (cleanHeader === 'Entry Type') key = 'EntryType';
          else if (cleanHeader === 'Sale Price') key = 'SalePrice';
          else if (cleanHeader === 'List Price') key = 'ListPrice';
          obj[key] = row[index] !== undefined ? row[index] : '';
        }
      });
      return obj;
    });
}

/**
 * Get sale price from a row
 */
export function getSalePrice(row: any): number {
  const priceColumns = ['SalePrice', 'Sale Price', 'ListPrice', 'List Price', 'Price', 'Amount'];
  
  for (const col of priceColumns) {
    if (row[col] !== undefined && row[col] !== null && row[col] !== '') {
      let value = row[col];
      if (typeof value === 'string') {
        value = value.replace(/[^0-9.]/g, '');
      }
      const price = parseFloat(value);
      if (!isNaN(price) && price > 0) {
        return price;
      }
    }
  }
  return 0;
}

/**
 * Clean and preprocess data
 */
export function preprocessData(data: any[], _dataType: string = 'unknown'): any[] {
  return data.map((row) => {
    if (row.DateTime) {
      const date = new Date(row.DateTime);
      if (!isNaN(date.getTime())) {
        row.DateTime = date;
      } else {
        const parsed = dayjs(row.DateTime);
        if (parsed.isValid()) {
          row.DateTime = parsed.toDate();
        }
      }
    }
    row.SalePrice = getSalePrice(row);
    return row;
  });
}

/**
 * Extract card number from card field
 */
export function extractCardNumber(cardField: any): string | null {
  if (!cardField) return null;
  const cardStr = String(cardField).trim();
  if (cardStr === '' || cardStr === '-' || cardStr === 'CARD') return null;
  return cardStr;
}

/**
 * Check if two card numbers match (handles masked cards)
 */
export function cardsMatch(card1: any, card2: any): boolean {
  if (!card1 || !card2) return false;
  const c1 = String(card1).trim();
  const c2 = String(card2).trim();
  if (c1 === c2) return true;
  
  if (c1.length >= 6 && c2.length >= 6) {
    const prefix1 = c1.substring(0, 6);
    const prefix2 = c2.substring(0, 6);
    const suffix1 = c1.substring(c1.length - 4);
    const suffix2 = c2.substring(c2.length - 4);
    if (prefix1 === prefix2 && suffix1 === suffix2) return true;
  }
  
  return false;
}

/**
 * Calculate total USD for a list of transactions
 */
export function calculateTotalUSD(transactions: any[], label: string = ''): number {
  let total = 0;
  let countWithPrice = 0;
  
  transactions.forEach((tx: any) => {
    const price = tx.SalePrice || tx.salePrice || 0;
    if (typeof price === 'number' && price > 0) {
      total += price;
      countWithPrice++;
    }
  });
  
  if (label && transactions.length > 0) {
    console.log(`[DEBUG] ${label}: ${transactions.length} transactions, ${countWithPrice} with price, total: $${total.toFixed(2)}`);
  }
  
  return parseFloat(total.toFixed(2));
}

/**
 * Check if a transaction is a card read error
 */
export function isCardReadError(row: any): boolean {
  const reason = String(row.Reason || '').toLowerCase().trim();
  return reason === 'card read error' || 
         reason.includes('card read error') ||
         reason === 'card read' ||
         reason === 'read error';
}

/**
 * Check if a transaction has an online connection error
 */
function isOnlineConnectionError(row: any): boolean {
  const reason = String(row.Reason || '').toLowerCase().trim();
  const errorCode = String(row.ErrorCode || '').trim();
  return reason.includes('online connection error') || 
         reason.includes('connection error') ||
         reason.includes('network error') ||
         errorCode === 'Online connection error';
}

/**
 * Categorize a failed transaction
 */
export function categorizeFailedTransaction(row: any): {
  category: string;
  label: string;
  isCardReadError: boolean;
} {
  const reason = String(row.Reason || '').trim();
  const reasonLower = reason.toLowerCase();
  const errorCode = String(row.ErrorCode || '').trim();
  const cardLabel = String(row.CardLabel || '').toLowerCase().trim();
  const entryType = String(row.EntryType || '').toLowerCase().trim();
  const transactionStatus = String(row.TransactionStatus || '').toLowerCase().trim();

  // RULE 1: Card Read Error
  if (isCardReadError(row)) {
    return { category: 'card_read_error', label: 'Card Read Error', isCardReadError: true };
  }

  // RULE 2: Online Connection Error
  if (isOnlineConnectionError(row)) {
    return { category: 'online_connection_error', label: 'Online Connection Error', isCardReadError: false };
  }

  // RULE 3: User Cancelled
  if (reasonLower.includes('user cancelled') || 
      reasonLower.includes('user cancel') ||
      reasonLower === 'cancelled' ||
      reasonLower === 'cancel') {
    return { category: 'user_cancelled', label: 'User Cancelled', isCardReadError: false };
  }

  // RULE 4: Bank Error Codes - Check Reason column
  let cleanedReason = reason.replace(/[^0-9a-zA-Z ]/g, '').trim();
  
  if (cleanedReason === 'TO' || cleanedReason === 'Timeout') {
    return { 
      category: 'bank_error_TO', 
      label: 'TO - Timeout',
      isCardReadError: false 
    };
  }
  
  if (cleanedReason === 'Dup ECR Ref' || cleanedReason.includes('Dup ECR')) {
    return { 
      category: 'bank_error_Dup_ECR_Ref', 
      label: 'Dup ECR Ref - Duplicate ECR Reference',
      isCardReadError: false 
    };
  }
  
  if (cleanedReason && BANK_ERROR_DESCRIPTIONS[cleanedReason]) {
    return { 
      category: `bank_error_${cleanedReason}`, 
      label: `${cleanedReason} - ${BANK_ERROR_DESCRIPTIONS[cleanedReason]}`,
      isCardReadError: false 
    };
  }

  // RULE 5: Bank Error Codes - Check ErrorCode column
  let cleanedErrorCode = errorCode.replace(/[^0-9a-zA-Z ]/g, '').trim();
  
  if (cleanedErrorCode === 'TO' || cleanedErrorCode === 'Timeout') {
    return { 
      category: 'bank_error_TO', 
      label: 'TO - Timeout',
      isCardReadError: false 
    };
  }
  
  if (cleanedErrorCode && BANK_ERROR_DESCRIPTIONS[cleanedErrorCode]) {
    return { 
      category: `bank_error_${cleanedErrorCode}`, 
      label: `${cleanedErrorCode} - ${BANK_ERROR_DESCRIPTIONS[cleanedErrorCode]}`,
      isCardReadError: false 
    };
  }

  // RULE 6: AMEX Card
  if (cardLabel.includes('amex')) {
    return { category: 'amex', label: 'AMEX Card', isCardReadError: false };
  }

  // RULE 7: User Timeout
  if (entryType === 'unknown' && reason === '') {
    return { category: 'timeout', label: 'User Timeout (Not tap any card)', isCardReadError: false };
  }

  // RULE 8: Pending Settlement (sale SP)
  if (transactionStatus === 'settlement_pending' || 
      reasonLower.includes('sale sp') ||
      reasonLower === 'sale sp') {
    return { category: 'sale_sp', label: 'Pending Settlement (sale SP)', isCardReadError: false };
  }

  // RULE 9: Communication failures
  if (entryType === 'unknown' && 
      (reasonLower.includes('sale ack') || 
       reasonLower.includes('sale data receive error-sale-ack') ||
       reasonLower.includes('sale data receive error-ack') ||
       reasonLower.includes('sale data receive error'))) {
    return { category: 'communication_failure', label: 'Communication Failure (App to IM30)', isCardReadError: false };
  }

  // RULE 10: EMV Errors - Blank Reason
  if (reason === '' || reason === '-' || reason === ' ') {
    return { category: 'emv_error', label: 'EMV Error', isCardReadError: false };
  }

  // DEFAULT: Other
  return { category: 'other', label: 'Other', isCardReadError: false };
}

/**
 * Analyze recovery patterns from ALL failed transactions
 */
export function analyzeRecoveryPatterns(salesData: any[], failedData: any[], config: AnalysisConfig): any {
  const highTimeLimit = config.highTimeLimit || 300;
  const mediumTimeLimit = config.mediumTimeLimit || 120;

  const sales = preprocessData(salesData, 'sales');
  const failed = preprocessData(failedData, 'failed');

  const completedSales = sales.filter((row: any) => 
    row.TransactionStatus === 'SALE_COMPLETED'
  );

  const allFailed = failed.filter((row: any) => 
    row.TransactionStatus === 'SALE_FAILED' || 
    row.TransactionStatus === 'SETTLEMENT_PENDING'
  );

  // Categorize ALL failed transactions
  const categoryCounts: Record<string, number> = {};
  const categoryItems: Record<string, any[]> = {};
  const categoryDetails: Record<string, { label: string; items: any[] }> = {};

  allFailed.forEach((row: any) => {
    const result = categorizeFailedTransaction(row);
    const key = result.category;
    
    if (!categoryCounts[key]) {
      categoryCounts[key] = 0;
      categoryItems[key] = [];
      categoryDetails[key] = { label: result.label, items: [] };
    }
    categoryCounts[key]++;
    categoryItems[key].push(row);
    categoryDetails[key].items.push(row);
  });

  // Four categories for recovery
  const highConfidenceCardRead: RecoveryRecord[] = [];
  const highConfidenceOther: RecoveryRecord[] = [];
  const mediumConfidenceCardRead: RecoveryRecord[] = [];
  const mediumConfidenceOther: RecoveryRecord[] = [];
  
  const usedMediumKeysCardRead = new Set<string>();
  const usedMediumKeysOther = new Set<string>();

  // Process ALL failed transactions for recovery patterns
  allFailed.forEach((failedRecord: any) => {
    const failedVm = failedRecord.VendingMachineSerialNo;
    const failedTime = failedRecord.DateTime;
    const failedItem = failedRecord.ItemName;
    const failedCard = extractCardNumber(failedRecord.Card);
    const salePrice = failedRecord.SalePrice || 0;
    const isCardRead = isCardReadError(failedRecord);
    const category = categorizeFailedTransaction(failedRecord);

    if (!failedVm || !failedTime || !failedItem) return;

    // HIGH CONFIDENCE: Same VM, Same Non-Blank Card, within 2-5 minutes
    if (failedCard) {
      const highMatches = completedSales.filter((sale: any) => {
        const saleCard = extractCardNumber(sale.Card);
        const saleTime = sale.DateTime;
        const timeDiff = (saleTime - failedTime) / 1000;
        
        return sale.VendingMachineSerialNo === failedVm &&
               saleCard && cardsMatch(saleCard, failedCard) &&
               saleTime > failedTime &&
               timeDiff > 0 &&
               timeDiff <= highTimeLimit;
      });

      if (highMatches.length > 0) {
        highMatches.sort((a: any, b: any) => a.DateTime - b.DateTime);
        const match = highMatches[0];
        const timeGap = (match.DateTime - failedTime) / 1000;

        if (timeGap > 0 && timeGap <= highTimeLimit) {
          const recoveryRecord: RecoveryRecord = {
            failedTime: dayjs(failedTime).format('YYYY-MM-DD HH:mm:ss'),
            failedVm: failedVm,
            failedItem: failedItem,
            failedCard: failedCard,
            failedCategory: category.label,
            successTime: dayjs(match.DateTime).format('YYYY-MM-DD HH:mm:ss'),
            successItem: match.ItemName,
            successCard: extractCardNumber(match.Card) || '',
            timeGapSeconds: Math.floor(timeGap),
            gapFormatted: formatTimeGap(timeGap),
            SalePrice: salePrice
          };
          
          if (isCardRead) {
            highConfidenceCardRead.push(recoveryRecord);
          } else {
            highConfidenceOther.push(recoveryRecord);
          }
          return;
        }
      }
    }

    // MEDIUM CONFIDENCE: Same VM, Same Item, within 2 minutes
    const mediumMatches = completedSales.filter((sale: any) => {
      const saleCard = extractCardNumber(sale.Card);
      const saleTime = sale.DateTime;
      const timeDiff = (saleTime - failedTime) / 1000;
      
      if (failedCard && saleCard && cardsMatch(saleCard, failedCard)) return false;
      
      return sale.VendingMachineSerialNo === failedVm &&
             sale.ItemName === failedItem &&
             saleTime > failedTime &&
             timeDiff > 0 &&
             timeDiff <= mediumTimeLimit;
    });

    if (mediumMatches.length > 0) {
      mediumMatches.sort((a: any, b: any) => a.DateTime - b.DateTime);
      const match = mediumMatches[0];
      const timeGap = (match.DateTime - failedTime) / 1000;

      if (timeGap > 0 && timeGap <= mediumTimeLimit) {
        const key = `${dayjs(failedTime).format('YYYY-MM-DD HH:mm:ss')}-${failedVm}-${failedItem}`;
        
        if (isCardRead) {
          if (!usedMediumKeysCardRead.has(key)) {
            usedMediumKeysCardRead.add(key);
            mediumConfidenceCardRead.push({
              failedTime: dayjs(failedTime).format('YYYY-MM-DD HH:mm:ss'),
              failedVm: failedVm,
              failedItem: failedItem,
              failedCategory: category.label,
              successTime: dayjs(match.DateTime).format('YYYY-MM-DD HH:mm:ss'),
              successItem: match.ItemName,
              timeGapSeconds: Math.floor(timeGap),
              gapFormatted: formatTimeGap(timeGap),
              SalePrice: salePrice
            });
          }
        } else {
          if (!usedMediumKeysOther.has(key)) {
            usedMediumKeysOther.add(key);
            mediumConfidenceOther.push({
              failedTime: dayjs(failedTime).format('YYYY-MM-DD HH:mm:ss'),
              failedVm: failedVm,
              failedItem: failedItem,
              failedCategory: category.label,
              successTime: dayjs(match.DateTime).format('YYYY-MM-DD HH:mm:ss'),
              successItem: match.ItemName,
              timeGapSeconds: Math.floor(timeGap),
              gapFormatted: formatTimeGap(timeGap),
              SalePrice: salePrice
            });
          }
        }
      }
    }
  });

  // Count genuine failures (not recovered) by category
  const genuineFailures: Record<string, number> = {};
  const genuineItems: Record<string, any[]> = {};

  allFailed.forEach((failed: any) => {
    const category = categorizeFailedTransaction(failed);
    const key = category.category;
    
    const isHighCardRead = highConfidenceCardRead.some((h: RecoveryRecord) => 
      h.failedTime === dayjs(failed.DateTime).format('YYYY-MM-DD HH:mm:ss') &&
      h.failedVm === failed.VendingMachineSerialNo &&
      h.failedItem === failed.ItemName
    );
    const isHighOther = highConfidenceOther.some((h: RecoveryRecord) => 
      h.failedTime === dayjs(failed.DateTime).format('YYYY-MM-DD HH:mm:ss') &&
      h.failedVm === failed.VendingMachineSerialNo &&
      h.failedItem === failed.ItemName
    );
    const isMediumCardRead = mediumConfidenceCardRead.some((m: RecoveryRecord) => 
      m.failedTime === dayjs(failed.DateTime).format('YYYY-MM-DD HH:mm:ss') &&
      m.failedVm === failed.VendingMachineSerialNo &&
      m.failedItem === failed.ItemName
    );
    const isMediumOther = mediumConfidenceOther.some((m: RecoveryRecord) => 
      m.failedTime === dayjs(failed.DateTime).format('YYYY-MM-DD HH:mm:ss') &&
      m.failedVm === failed.VendingMachineSerialNo &&
      m.failedItem === failed.ItemName
    );
    
    const isRecovered = isHighCardRead || isHighOther || isMediumCardRead || isMediumOther;
    
    if (!isRecovered) {
      if (!genuineFailures[key]) {
        genuineFailures[key] = 0;
        genuineItems[key] = [];
      }
      genuineFailures[key]++;
      genuineItems[key].push(failed);
    }
  });

  // Calculate USD totals
  const genuineUSD: Record<string, number> = {};
  Object.keys(genuineItems).forEach(key => {
    genuineUSD[key] = calculateTotalUSD(genuineItems[key], key);
  });

  const totalGenuineUSD = calculateTotalUSD(
    Object.values(genuineItems).flat(), 
    'All Genuine Failures'
  );

  // Calculate USD for each recovery category
  const highCardReadUSD = calculateTotalUSD(highConfidenceCardRead, 'High Confidence - Card Read');
  const highOtherUSD = calculateTotalUSD(highConfidenceOther, 'High Confidence - Other');
  const mediumCardReadUSD = calculateTotalUSD(mediumConfidenceCardRead, 'Medium Confidence - Card Read');
  const mediumOtherUSD = calculateTotalUSD(mediumConfidenceOther, 'Medium Confidence - Other');

  // Calculate category USD totals
  const categoryUSD: Record<string, number> = {};
  Object.keys(categoryItems).forEach(key => {
    categoryUSD[key] = calculateTotalUSD(categoryItems[key], key);
  });

  // Build breakdown
  const allErrorCodes = Object.keys(BANK_ERROR_DESCRIPTIONS);
  
  const breakdown: any = {
    'high_confidence_card_read': { 
      count: highConfidenceCardRead.length, 
      usd: highCardReadUSD 
    },
    'high_confidence_other': { 
      count: highConfidenceOther.length, 
      usd: highOtherUSD 
    },
    'medium_confidence_card_read': { 
      count: mediumConfidenceCardRead.length, 
      usd: mediumCardReadUSD 
    },
    'medium_confidence_other': { 
      count: mediumConfidenceOther.length, 
      usd: mediumOtherUSD 
    },
    'total_recovered': {
      count: highConfidenceCardRead.length + highConfidenceOther.length + 
              mediumConfidenceCardRead.length + mediumConfidenceOther.length,
      usd: highCardReadUSD + highOtherUSD + mediumCardReadUSD + mediumOtherUSD
    },
    'user_cancelled': { count: genuineFailures['user_cancelled'] || 0, usd: genuineUSD['user_cancelled'] || 0 },
    'amex': { count: genuineFailures['amex'] || 0, usd: genuineUSD['amex'] || 0 },
    'timeout': { count: genuineFailures['timeout'] || 0, usd: genuineUSD['timeout'] || 0 },
    'sale_sp': { count: genuineFailures['sale_sp'] || 0, usd: genuineUSD['sale_sp'] || 0 },
    'communication_failure': { count: genuineFailures['communication_failure'] || 0, usd: genuineUSD['communication_failure'] || 0 },
    'emv_error': { count: genuineFailures['emv_error'] || 0, usd: genuineUSD['emv_error'] || 0 },
    'card_read_error': { count: genuineFailures['card_read_error'] || 0, usd: genuineUSD['card_read_error'] || 0 },
    'online_connection_error': { count: genuineFailures['online_connection_error'] || 0, usd: genuineUSD['online_connection_error'] || 0 },
    'other': { count: genuineFailures['other'] || 0, usd: genuineUSD['other'] || 0 },
    'bank_errors': {},
    'total_failures': { count: allFailed.length, usd: calculateTotalUSD(allFailed, 'Total All Failed') },
    'total_genuine_failures': { count: Object.values(genuineFailures).reduce((a, b) => a + b, 0), usd: totalGenuineUSD }
  };

  // Add all error codes to breakdown
  allErrorCodes.forEach(code => {
    let key = `bank_error_${code}`;
    if (code === 'Dup ECR Ref') {
      key = 'bank_error_Dup_ECR_Ref';
    }
    if (code === 'TO') {
      key = 'bank_error_TO';
    }
    
    const count = genuineFailures[key] || 0;
    const usd = genuineUSD[key] || 0;
    
    breakdown[code] = { count, usd };
    
    if (count > 0) {
      breakdown.bank_errors[code] = { count, usd };
    }
  });

  return { 
    highConfidenceCardRead,
    highConfidenceOther,
    mediumConfidenceCardRead,
    mediumConfidenceOther,
    allFailed,
    genuineFailures,
    genuineItems,
    breakdown,
    categoryDetails
  };
}

/**
 * Generate summary statistics
 */
export function generateSummary(analysisResult: any): AnalysisResult {
  const { 
    highConfidenceCardRead, 
    highConfidenceOther, 
    mediumConfidenceCardRead, 
    mediumConfidenceOther, 
    allFailed, 
    breakdown,
    categoryDetails
  } = analysisResult;

  const totalFailures = allFailed.length;
  const totalHighCardRead = highConfidenceCardRead.length;
  const totalHighOther = highConfidenceOther.length;
  const totalMediumCardRead = mediumConfidenceCardRead.length;
  const totalMediumOther = mediumConfidenceOther.length;
  const totalHigh = totalHighCardRead + totalHighOther;
  const totalMedium = totalMediumCardRead + totalMediumOther;
  const totalRecovered = totalHigh + totalMedium;
  const recoveryRate = totalFailures > 0 ? (totalRecovered / totalFailures) * 100 : 0;

  // Calculate TOTAL Card Read Errors
  const genuineCardReadCount = breakdown['card_read_error']?.count || 0;
  const genuineCardReadUSD = breakdown['card_read_error']?.usd || 0;
  const highCardReadCount = totalHighCardRead;
  const highCardReadUSD = breakdown['high_confidence_card_read']?.usd || 0;
  const mediumCardReadCount = totalMediumCardRead;
  const mediumCardReadUSD = breakdown['medium_confidence_card_read']?.usd || 0;
  
  const totalCardReadErrors = genuineCardReadCount + highCardReadCount + mediumCardReadCount;
  const totalCardReadUSD = genuineCardReadUSD + highCardReadUSD + mediumCardReadUSD;
  const totalCardReadRecovered = highCardReadCount + mediumCardReadCount;
  const cardReadRecoveryRate = totalCardReadErrors > 0 ? (totalCardReadRecovered / totalCardReadErrors) * 100 : 0;

  const vmStats: Record<string, VmStats> = {};
  allFailed.forEach((f: any) => {
    const vm = f.VendingMachineSerialNo;
    if (!vm) return;
    if (!vmStats[vm]) vmStats[vm] = { total: 0, highCardRead: 0, highOther: 0, mediumCardRead: 0, mediumOther: 0, recovered: 0, rate: 0 };
    vmStats[vm].total++;
  });

  highConfidenceCardRead.forEach((h: RecoveryRecord) => {
    const vm = h.failedVm;
    if (vm && vmStats[vm]) vmStats[vm].highCardRead++;
  });
  highConfidenceOther.forEach((h: RecoveryRecord) => {
    const vm = h.failedVm;
    if (vm && vmStats[vm]) vmStats[vm].highOther++;
  });
  mediumConfidenceCardRead.forEach((m: RecoveryRecord) => {
    const vm = m.failedVm;
    if (vm && vmStats[vm]) vmStats[vm].mediumCardRead++;
  });
  mediumConfidenceOther.forEach((m: RecoveryRecord) => {
    const vm = m.failedVm;
    if (vm && vmStats[vm]) vmStats[vm].mediumOther++;
  });

  Object.keys(vmStats).forEach(vm => {
    const stats = vmStats[vm];
    stats.recovered = stats.highCardRead + stats.highOther + stats.mediumCardRead + stats.mediumOther;
    stats.rate = stats.total > 0 ? (stats.recovered / stats.total) * 100 : 0;
  });

  const allRecoveries = [...highConfidenceCardRead, ...highConfidenceOther, ...mediumConfidenceCardRead, ...mediumConfidenceOther];
  const timeDistribution = {
    '0-30s': 0, '31-60s': 0, '61-90s': 0, '91-120s': 0, '>120s': 0
  };

  allRecoveries.forEach((r: RecoveryRecord) => {
    const seconds = r.timeGapSeconds;
    if (seconds <= 30) timeDistribution['0-30s']++;
    else if (seconds <= 60) timeDistribution['31-60s']++;
    else if (seconds <= 90) timeDistribution['61-90s']++;
    else if (seconds <= 120) timeDistribution['91-120s']++;
    else timeDistribution['>120s']++;
  });

  return {
    totalFailures,
    totalHighCardRead,
    totalHighOther,
    totalHigh,
    totalMediumCardRead,
    totalMediumOther,
    totalMedium,
    totalRecovered,
    recoveryRate: parseFloat(recoveryRate.toFixed(1)),
    unrecovered: totalFailures - totalRecovered,
    totalCardReadErrors,
    totalCardReadUSD: parseFloat(totalCardReadUSD.toFixed(2)),
    totalCardReadRecovered,
    cardReadRecoveryRate: parseFloat(cardReadRecoveryRate.toFixed(1)),
    vmStats,
    timeDistribution,
    highConfidenceCardRead,
    highConfidenceOther,
    mediumConfidenceCardRead,
    mediumConfidenceOther,
    breakdown,
    categoryDetails,
    totalAllFailures: allFailed.length,
    totalGenuineFailures: breakdown.total_genuine_failures?.count || 0
  };
}

/**
 * Main analysis function
 */
export async function analyzeReports(
  salesBuffer: Buffer, 
  failedBuffer: Buffer, 
  config: AnalysisConfig
): Promise<AnalysisResult> {
  try {
    console.log('========================================');
    console.log('Starting Failed Sales Recovery Analysis...');
    console.log('========================================');
    
    const salesData = parseExcel(salesBuffer);
    const failedData = parseExcel(failedBuffer);
    
    console.log(`[DEBUG] Sales records: ${salesData.length}`);
    console.log(`[DEBUG] Failed records: ${failedData.length}`);
    
    const analysisResult = analyzeRecoveryPatterns(salesData, failedData, config);
    const summary = generateSummary(analysisResult);
    
    const errorCodes = ['05', '12', '13', '14', '25', '30', '31', '41', '43', '45', '51', '54', '55', '57', '65', '77', '78', '94', '96', 'TO', 'Dup ECR Ref'];
    const errorLabels: Record<string, string> = {
      '05': '05 - Bank Declined',
      '12': '12 - Invalid Transaction',
      '13': '13 - Invalid Amount',
      '14': '14 - Invalid Account',
      '25': '25 - Unable to Locate Original Record',
      '30': '30 - Format Error',
      '31': '31 - Bank Not Supported / Issuer Not Supported',
      '41': '41 - Lost Card',
      '43': '43 - Stolen Card',
      '45': '45 - Transaction Not Permitted / Restricted Transaction',
      '51': '51 - Insufficient Funds',
      '54': '54 - Expired Card',
      '55': '55 - Incorrect PIN',
      '57': '57 - Transaction Not Permitted to Cardholder',
      '65': '65 - Activity Limit Exceeded',
      '77': '77 - Reconciling Error',
      '78': '78 - Trace Not Found',
      '94': '94 - Duplicate Transaction',
      '96': '96 - System Error',
      'TO': 'TO - Timeout',
      'Dup ECR Ref': 'Dup ECR Ref - Duplicate ECR Reference'
    };
    
    console.log('========================================');
    console.log('📊 FULL CATEGORIZED BREAKDOWN:');
    console.log('========================================');
    
    errorCodes.forEach(code => {
      let count = 0;
      let usd = 0;
      let data: BreakdownItem | undefined;
      
      if (code === 'Dup ECR Ref') {
        data = summary.breakdown['bank_error_Dup_ECR_Ref'] as BreakdownItem | undefined;
      } else if (code === 'TO') {
        data = summary.breakdown['bank_error_TO'] as BreakdownItem | undefined;
      } else {
        data = summary.breakdown[code] as BreakdownItem | undefined;
      }
      
      count = data?.count || 0;
      usd = data?.usd || 0;
      
      console.log(`  ${errorLabels[code] || code}: ${count} ($${usd.toFixed(2)})`);
    });
    
    console.log(`  ✅ High Confidence - Card Read Errors: ${summary.totalHighCardRead} ($${summary.breakdown['high_confidence_card_read'].usd.toFixed(2)})`);
    console.log(`  ✅ High Confidence - Other Errors: ${summary.totalHighOther} ($${summary.breakdown['high_confidence_other'].usd.toFixed(2)})`);
    console.log(`  ✅ Medium Confidence - Card Read Errors: ${summary.totalMediumCardRead} ($${summary.breakdown['medium_confidence_card_read'].usd.toFixed(2)})`);
    console.log(`  ✅ Medium Confidence - Other Errors: ${summary.totalMediumOther} ($${summary.breakdown['medium_confidence_other'].usd.toFixed(2)})`);
    console.log(`  ⚠️ Genuine Card Read Errors: ${summary.breakdown['card_read_error']?.count || 0} ($${summary.breakdown['card_read_error']?.usd?.toFixed(2) || '0.00'})`);
    console.log(`  🔌 Online Connection Error: ${summary.breakdown['online_connection_error']?.count || 0} ($${summary.breakdown['online_connection_error']?.usd?.toFixed(2) || '0.00'})`);
    console.log(`  User Cancelled: ${summary.breakdown['user_cancelled'].count} ($${summary.breakdown['user_cancelled'].usd.toFixed(2)})`);
    console.log(`  AMEX: ${summary.breakdown['amex'].count} ($${summary.breakdown['amex'].usd.toFixed(2)})`);
    console.log(`  Timeout: ${summary.breakdown['timeout'].count} ($${summary.breakdown['timeout'].usd.toFixed(2)})`);
    console.log(`  Sale SP: ${summary.breakdown['sale_sp'].count} ($${summary.breakdown['sale_sp'].usd.toFixed(2)})`);
    console.log(`  Communication Failure: ${summary.breakdown['communication_failure'].count} ($${summary.breakdown['communication_failure'].usd.toFixed(2)})`);
    console.log(`  EMV Error: ${summary.breakdown['emv_error'].count} ($${summary.breakdown['emv_error'].usd.toFixed(2)})`);
    console.log(`  Other: ${summary.breakdown['other'].count} ($${summary.breakdown['other'].usd.toFixed(2)})`);
    console.log(`  📊 Total Failed Records: ${summary.totalAllFailures} ($${summary.breakdown['total_failures'].usd.toFixed(2)})`);
    console.log('========================================');
    console.log('Analysis Results:');
    console.log(`  Total Failed Records: ${summary.totalFailures}`);
    console.log(`  Total Recovered: ${summary.totalRecovered}`);
    console.log(`    - High Confidence (Card Read): ${summary.totalHighCardRead}`);
    console.log(`    - High Confidence (Other): ${summary.totalHighOther}`);
    console.log(`    - Medium Confidence (Card Read): ${summary.totalMediumCardRead}`);
    console.log(`    - Medium Confidence (Other): ${summary.totalMediumOther}`);
    console.log(`  Recovery Rate: ${summary.recoveryRate}%`);
    console.log(`  Total Card Read Errors: ${summary.totalCardReadErrors}`);
    console.log(`  Total Card Read USD: $${summary.totalCardReadUSD.toFixed(2)}`);
    console.log(`  Card Read Recovered: ${summary.totalCardReadRecovered}`);
    console.log(`  Card Read Recovery Rate: ${summary.cardReadRecoveryRate}%`);
    console.log('========================================');
    
    return summary;
  } catch (error) {
    console.error('Analysis error:', error);
    throw new Error(`Analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}