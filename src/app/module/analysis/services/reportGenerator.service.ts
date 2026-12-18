import * as ExcelJS from 'exceljs';
import dayjs from 'dayjs';
import { AnalysisResult, BreakdownItem } from '../types/analysis.types';

/**
 * Helper to safely get USD value from BreakdownItem or number
 */
function getUsdValue(item: BreakdownItem | number | undefined): number {
  if (typeof item === 'number') {
    return item;
  }
  if (item && typeof item === 'object' && 'usd' in item) {
    return item.usd || 0;
  }
  return 0;
}

/**
 * Helper to safely get count value from BreakdownItem or number
 */
function getCountValue(item: BreakdownItem | number | undefined): number {
  if (typeof item === 'number') {
    return item;
  }
  if (item && typeof item === 'object' && 'count' in item) {
    return item.count || 0;
  }
  return 0;
}

/**
 * Generate Excel report from analysis results
 */
export async function generateExcelReport(results: AnalysisResult): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Card Read Error Recovery Analyzer';
  workbook.created = new Date();

  // ==================== Executive Summary Sheet ====================
  const summarySheet = workbook.addWorksheet('Executive Summary', {
    properties: { tabColor: { argb: 'FF2E75B6' } }
  });

  summarySheet.columns = [
    { header: 'Category', key: 'metric', width: 45 },
    { header: 'Count', key: 'count', width: 12 },
    { header: '% of Total', key: 'percentage', width: 12 },
    { header: 'Total USD', key: 'usd', width: 15 }
  ];

  const totalFailed = results.breakdown['total_failures']?.count || results.totalAllFailures || 0;

  const allErrorCodes = ['05', '12', '13', '14', '25', '30', '31', '41', '43', '45', '51', '54', '55', '57', '65', '77', '78', '94', '96', 'TO', 'Dup ECR Ref'];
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

  const breakdownRows: any[] = [];

  // Add all error codes (only if count > 0)
  allErrorCodes.forEach(code => {
    let data: BreakdownItem | undefined;
    if (code === 'Dup ECR Ref') {
      data = results.breakdown['bank_error_Dup_ECR_Ref'] as BreakdownItem || { count: 0, usd: 0 };
    } else if (code === 'TO') {
      data = results.breakdown['bank_error_TO'] as BreakdownItem || { count: 0, usd: 0 };
    } else {
      data = results.breakdown[code] as BreakdownItem || { count: 0, usd: 0 };
    }
    
    const count = getCountValue(data);
    const usd = getUsdValue(data);
    
    if (count > 0) {
      const percentage = totalFailed > 0 ? ((count / totalFailed) * 100).toFixed(1) : '0.0';
      breakdownRows.push({
        metric: errorLabels[code] || `${code} - Error`,
        count: count,
        percentage: `${percentage}%`,
        usd: `$${usd.toFixed(2)}`
      });
    }
  });

  // Recovery Categories
  const highCardRead = results.breakdown['high_confidence_card_read'] as BreakdownItem || { count: 0, usd: 0 };
  const highCardReadCount = getCountValue(highCardRead);
  const highCardReadUsd = getUsdValue(highCardRead);
  
  if (highCardReadCount > 0) {
    breakdownRows.push({
      metric: '✅ High Confidence - Card Read Errors',
      count: highCardReadCount,
      percentage: totalFailed > 0 ? ((highCardReadCount / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
      usd: `$${highCardReadUsd.toFixed(2)}`
    });
  }

  const highOther = results.breakdown['high_confidence_other'] as BreakdownItem || { count: 0, usd: 0 };
  const highOtherCount = getCountValue(highOther);
  const highOtherUsd = getUsdValue(highOther);
  
  if (highOtherCount > 0) {
    breakdownRows.push({
      metric: '✅ High Confidence - Other Errors',
      count: highOtherCount,
      percentage: totalFailed > 0 ? ((highOtherCount / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
      usd: `$${highOtherUsd.toFixed(2)}`
    });
  }

  const mediumCardRead = results.breakdown['medium_confidence_card_read'] as BreakdownItem || { count: 0, usd: 0 };
  const mediumCardReadCount = getCountValue(mediumCardRead);
  const mediumCardReadUsd = getUsdValue(mediumCardRead);
  
  if (mediumCardReadCount > 0) {
    breakdownRows.push({
      metric: '✅ Medium Confidence - Card Read Errors',
      count: mediumCardReadCount,
      percentage: totalFailed > 0 ? ((mediumCardReadCount / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
      usd: `$${mediumCardReadUsd.toFixed(2)}`
    });
  }

  const mediumOther = results.breakdown['medium_confidence_other'] as BreakdownItem || { count: 0, usd: 0 };
  const mediumOtherCount = getCountValue(mediumOther);
  const mediumOtherUsd = getUsdValue(mediumOther);
  
  if (mediumOtherCount > 0) {
    breakdownRows.push({
      metric: '✅ Medium Confidence - Other Errors',
      count: mediumOtherCount,
      percentage: totalFailed > 0 ? ((mediumOtherCount / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
      usd: `$${mediumOtherUsd.toFixed(2)}`
    });
  }

  // Total Recovered
  const totalRecoveredData = results.breakdown['total_recovered'] as BreakdownItem || { count: 0, usd: 0 };
  const totalRecoveredCount = getCountValue(totalRecoveredData);
  const totalRecoveredUsd = getUsdValue(totalRecoveredData);
  
  if (totalRecoveredCount > 0) {
    breakdownRows.push({
      metric: '📊 Total Recovered',
      count: totalRecoveredCount,
      percentage: totalFailed > 0 ? ((totalRecoveredCount / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
      usd: `$${totalRecoveredUsd.toFixed(2)}`
    });
  }

  // Genuine Failures
  const genuineCardRead = results.breakdown['card_read_error'] as BreakdownItem || { count: 0, usd: 0 };
  const genuineCardReadCount = getCountValue(genuineCardRead);
  const genuineCardReadUsd = getUsdValue(genuineCardRead);
  
  if (genuineCardReadCount > 0) {
    breakdownRows.push({
      metric: '⚠️ Genuine Card Read Errors (unrecovered)',
      count: genuineCardReadCount,
      percentage: totalFailed > 0 ? ((genuineCardReadCount / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
      usd: `$${genuineCardReadUsd.toFixed(2)}`
    });
  }

  const onlineConnection = results.breakdown['online_connection_error'] as BreakdownItem || { count: 0, usd: 0 };
  const onlineConnectionCount = getCountValue(onlineConnection);
  const onlineConnectionUsd = getUsdValue(onlineConnection);
  
  if (onlineConnectionCount > 0) {
    breakdownRows.push({
      metric: '🔌 Online Connection Error',
      count: onlineConnectionCount,
      percentage: totalFailed > 0 ? ((onlineConnectionCount / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
      usd: `$${onlineConnectionUsd.toFixed(2)}`
    });
  }

  // Other categories (only if count > 0)
  const categories = [
    { key: 'user_cancelled', label: 'User Cancelled' },
    { key: 'amex', label: 'AMEX Card' },
    { key: 'timeout', label: 'User Timeout (Not tap any card)' },
    { key: 'sale_sp', label: 'Pending Settlement (sale SP)' },
    { key: 'communication_failure', label: 'Communication Failure (App to IM30)' },
    { key: 'emv_error', label: 'EMV Error' },
    { key: 'other', label: 'Other' }
  ];

  categories.forEach(({ key, label }) => {
    const data = results.breakdown[key] as BreakdownItem || { count: 0, usd: 0 };
    const count = getCountValue(data);
    const usd = getUsdValue(data);
    
    if (count > 0) {
      breakdownRows.push({
        metric: label,
        count: count,
        percentage: totalFailed > 0 ? ((count / totalFailed) * 100).toFixed(1) + '%' : '0.0%',
        usd: `$${usd.toFixed(2)}`
      });
    }
  });

  // Total row
  const total = results.breakdown['total_failures'] as BreakdownItem || { count: totalFailed, usd: 0 };
  const totalUsd = getUsdValue(total);
  
  breakdownRows.push({
    metric: '📊 Total Failed Records',
    count: totalFailed,
    percentage: '100.0%',
    usd: `$${totalUsd.toFixed(2)}`
  });

  summarySheet.addRows(breakdownRows);

  // Apply Styling
  const headerRow = summarySheet.getRow(1);
  headerRow.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E75B6' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.height = 30;

  summarySheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      row.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
      row.height = 25;
    }
  });

  const lastRow = summarySheet.lastRow;
  if (lastRow) {
    lastRow.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    lastRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } };
    lastRow.alignment = { vertical: 'middle', horizontal: 'center' };
    lastRow.height = 30;
    lastRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
  }

  // ==================== High Confidence - Card Read Sheet ====================
  if (results.highConfidenceCardRead && results.highConfidenceCardRead.length > 0) {
    const sheet = workbook.addWorksheet('High Conf - Card Read', {
      properties: { tabColor: { argb: 'FF00B050' } }
    });

    sheet.columns = [
      { header: 'Failed Time', key: 'failedTime', width: 20 },
      { header: 'VM', key: 'failedVm', width: 18 },
      { header: 'Failed Item', key: 'failedItem', width: 30 },
      { header: 'Failed Card', key: 'failedCard', width: 18 },
      { header: 'Success Time', key: 'successTime', width: 20 },
      { header: 'Success Item', key: 'successItem', width: 30 },
      { header: 'Success Card', key: 'successCard', width: 18 },
      { header: 'Gap', key: 'gapFormatted', width: 12 },
      { header: 'Amount (USD)', key: 'amount', width: 15 }
    ];

    results.highConfidenceCardRead.forEach(row => {
      sheet.addRow({
        failedTime: row.failedTime,
        failedVm: row.failedVm,
        failedItem: row.failedItem,
        failedCard: row.failedCard || '-',
        successTime: row.successTime,
        successItem: row.successItem,
        successCard: row.successCard || '-',
        gapFormatted: row.gapFormatted,
        amount: `$${(row.SalePrice || 0).toFixed(2)}`
      });
    });

    const headerRow2 = sheet.getRow(1);
    headerRow2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00B050' } };
    headerRow2.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    headerRow2.height = 30;
  }

  // ==================== High Confidence - Other Sheet ====================
  if (results.highConfidenceOther && results.highConfidenceOther.length > 0) {
    const sheet = workbook.addWorksheet('High Conf - Other', {
      properties: { tabColor: { argb: 'FF00B050' } }
    });

    sheet.columns = [
      { header: 'Failed Time', key: 'failedTime', width: 20 },
      { header: 'VM', key: 'failedVm', width: 18 },
      { header: 'Failed Item', key: 'failedItem', width: 30 },
      { header: 'Failed Card', key: 'failedCard', width: 18 },
      { header: 'Failed Category', key: 'failedCategory', width: 25 },
      { header: 'Success Time', key: 'successTime', width: 20 },
      { header: 'Success Item', key: 'successItem', width: 30 },
      { header: 'Success Card', key: 'successCard', width: 18 },
      { header: 'Gap', key: 'gapFormatted', width: 12 },
      { header: 'Amount (USD)', key: 'amount', width: 15 }
    ];

    results.highConfidenceOther.forEach(row => {
      sheet.addRow({
        failedTime: row.failedTime,
        failedVm: row.failedVm,
        failedItem: row.failedItem,
        failedCard: row.failedCard || '-',
        failedCategory: row.failedCategory || '-',
        successTime: row.successTime,
        successItem: row.successItem,
        successCard: row.successCard || '-',
        gapFormatted: row.gapFormatted,
        amount: `$${(row.SalePrice || 0).toFixed(2)}`
      });
    });

    const headerRow2 = sheet.getRow(1);
    headerRow2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00B050' } };
    headerRow2.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    headerRow2.height = 30;
  }

  // ==================== Medium Confidence - Card Read Sheet ====================
  if (results.mediumConfidenceCardRead && results.mediumConfidenceCardRead.length > 0) {
    const sheet = workbook.addWorksheet('Medium Conf - Card Read', {
      properties: { tabColor: { argb: 'FFFFC000' } }
    });

    sheet.columns = [
      { header: 'Failed Time', key: 'failedTime', width: 20 },
      { header: 'VM', key: 'failedVm', width: 18 },
      { header: 'Failed Item', key: 'failedItem', width: 30 },
      { header: 'Success Time', key: 'successTime', width: 20 },
      { header: 'Success Item', key: 'successItem', width: 30 },
      { header: 'Gap', key: 'gapFormatted', width: 12 },
      { header: 'Amount (USD)', key: 'amount', width: 15 }
    ];

    results.mediumConfidenceCardRead.forEach(row => {
      sheet.addRow({
        failedTime: row.failedTime,
        failedVm: row.failedVm,
        failedItem: row.failedItem,
        successTime: row.successTime,
        successItem: row.successItem,
        gapFormatted: row.gapFormatted,
        amount: `$${(row.SalePrice || 0).toFixed(2)}`
      });
    });

    const headerRow2 = sheet.getRow(1);
    headerRow2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC000' } };
    headerRow2.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    headerRow2.height = 30;
  }

  // ==================== Medium Confidence - Other Sheet ====================
  if (results.mediumConfidenceOther && results.mediumConfidenceOther.length > 0) {
    const sheet = workbook.addWorksheet('Medium Conf - Other', {
      properties: { tabColor: { argb: 'FFFFC000' } }
    });

    sheet.columns = [
      { header: 'Failed Time', key: 'failedTime', width: 20 },
      { header: 'VM', key: 'failedVm', width: 18 },
      { header: 'Failed Item', key: 'failedItem', width: 30 },
      { header: 'Failed Category', key: 'failedCategory', width: 25 },
      { header: 'Success Time', key: 'successTime', width: 20 },
      { header: 'Success Item', key: 'successItem', width: 30 },
      { header: 'Gap', key: 'gapFormatted', width: 12 },
      { header: 'Amount (USD)', key: 'amount', width: 15 }
    ];

    results.mediumConfidenceOther.forEach(row => {
      sheet.addRow({
        failedTime: row.failedTime,
        failedVm: row.failedVm,
        failedItem: row.failedItem,
        failedCategory: row.failedCategory || '-',
        successTime: row.successTime,
        successItem: row.successItem,
        gapFormatted: row.gapFormatted,
        amount: `$${(row.SalePrice || 0).toFixed(2)}`
      });
    });

    const headerRow2 = sheet.getRow(1);
    headerRow2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC000' } };
    headerRow2.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    headerRow2.height = 30;
  }

  // ==================== VM Analysis Sheet ====================
  const vmSheet = workbook.addWorksheet('VM Analysis', {
    properties: { tabColor: { argb: 'FF4472C4' } }
  });

  vmSheet.columns = [
    { header: 'Vending Machine', key: 'vm', width: 25 },
    { header: 'Total Errors', key: 'total', width: 15 },
    { header: 'High - Card Read', key: 'highCardRead', width: 18 },
    { header: 'High - Other', key: 'highOther', width: 15 },
    { header: 'Medium - Card Read', key: 'mediumCardRead', width: 18 },
    { header: 'Medium - Other', key: 'mediumOther', width: 15 },
    { header: 'Total Recovered', key: 'recovered', width: 18 },
    { header: 'Recovery Rate', key: 'rate', width: 15 }
  ];

  if (results.vmStats && Object.keys(results.vmStats).length > 0) {
    Object.keys(results.vmStats).forEach(vm => {
      const stats = results.vmStats[vm];
      vmSheet.addRow({
        vm: vm,
        total: stats.total,
        highCardRead: stats.highCardRead || 0,
        highOther: stats.highOther || 0,
        mediumCardRead: stats.mediumCardRead || 0,
        mediumOther: stats.mediumOther || 0,
        recovered: stats.recovered,
        rate: `${stats.rate.toFixed(1)}%`
      });
    });
  }

  const vmHeaderRow = vmSheet.getRow(1);
  vmHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  vmHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } };
  vmHeaderRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  vmHeaderRow.height = 30;

  // ==================== Time Distribution Sheet ====================
  const timeSheet = workbook.addWorksheet('Time Distribution', {
    properties: { tabColor: { argb: 'FFED7D31' } }
  });

  timeSheet.columns = [
    { header: 'Time Gap', key: 'gap', width: 20 },
    { header: 'Count', key: 'count', width: 15 },
    { header: 'Percentage', key: 'percentage', width: 15 }
  ];

  const timeData = results.timeDistribution;
  const timeDistributionTotalRecoveredCount = results.totalRecovered;

  if (timeData) {
    Object.keys(timeData).forEach(gap => {
      const count = timeData[gap as keyof typeof timeData];
      const percentage = timeDistributionTotalRecoveredCount > 0
        ? (count / timeDistributionTotalRecoveredCount * 100).toFixed(1)
        : 0;
      timeSheet.addRow({
        gap: gap,
        count: count,
        percentage: `${percentage}%`
      });
    });
  }

  const timeHeaderRow = timeSheet.getRow(1);
  timeHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  timeHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFED7D31' } };
  timeHeaderRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  timeHeaderRow.height = 30;

  // ==================== Other Records Sheet ====================
  const otherRecords = results.categoryDetails?.other?.items || [];
  const otherGenuineRecords = (results as any).genuineItems?.other || [];
  
  const allOtherRecords = [...otherRecords];
  
  otherGenuineRecords.forEach((record: any) => {
    const exists = allOtherRecords.some((r: any) => 
      r.DateTime === record.DateTime && 
      r.VendingMachineSerialNo === record.VendingMachineSerialNo &&
      r.ItemName === record.ItemName
    );
    if (!exists) {
      allOtherRecords.push(record);
    }
  });

  if (allOtherRecords.length > 0) {
    const otherSheet = workbook.addWorksheet('Other Records', {
      properties: { tabColor: { argb: 'FF9E9E9E' } }
    });

    otherSheet.columns = [
      { header: 'Date Time', key: 'dateTime', width: 22 },
      { header: 'VM Serial No', key: 'vm', width: 20 },
      { header: 'Item Code', key: 'itemCode', width: 15 },
      { header: 'Item Name', key: 'itemName', width: 30 },
      { header: 'Transaction Status', key: 'status', width: 20 },
      { header: 'Error Code', key: 'errorCode', width: 15 },
      { header: 'Reason', key: 'reason', width: 40 },
      { header: 'Card Label', key: 'cardLabel', width: 15 },
      { header: 'Entry Type', key: 'entryType', width: 15 },
      { header: 'Amount (USD)', key: 'amount', width: 15 }
    ];

    allOtherRecords.forEach((row: any) => {
      const dateTime = row.DateTime ? dayjs(row.DateTime).format('YYYY-MM-DD HH:mm:ss') : '';
      otherSheet.addRow({
        dateTime: dateTime,
        vm: row.VendingMachineSerialNo || '',
        itemCode: row.ItemCode || '',
        itemName: row.ItemName || '',
        status: row.TransactionStatus || '',
        errorCode: row.ErrorCode || '',
        reason: row.Reason || '',
        cardLabel: row.CardLabel || '',
        entryType: row.EntryType || '',
        amount: `$${(row.SalePrice || 0).toFixed(2)}`
      });
    });

    const otherHeaderRow = otherSheet.getRow(1);
    otherHeaderRow.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
    otherHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9E9E9E' } };
    otherHeaderRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    otherHeaderRow.height = 30;

    otherSheet.autoFilter = {
      from: 'A1',
      to: `J${otherSheet.rowCount}`
    };
  }

  // ==================== Key Findings Sheet ====================
  const findingsSheet = workbook.addWorksheet('Key Findings', {
    properties: { tabColor: { argb: 'FF70AD47' } }
  });

  findingsSheet.columns = [
    { header: 'Finding', key: 'finding', width: 35 },
    { header: 'Detail', key: 'detail', width: 55 }
  ];

  const vmEntries = Object.entries(results.vmStats || {});
  if (vmEntries.length > 0) {
    const bestVm = vmEntries.reduce((a, b) => a[1].rate > b[1].rate ? a : b);
    const worstVm = vmEntries.reduce((a, b) => a[1].rate < b[1].rate ? a : b);

    findingsSheet.addRows([
      { finding: 'Overall Recovery Rate', detail: `${results.recoveryRate}% (${results.totalRecovered}/${results.totalFailures} transactions)` },
      { finding: 'Best Performing VM', detail: `${bestVm[0]} - ${results.vmStats[bestVm[0]].rate.toFixed(1)}% recovery rate` },
      { finding: 'Worst Performing VM', detail: `${worstVm[0]} - ${results.vmStats[worstVm[0]].rate.toFixed(1)}% recovery rate` },
      { finding: 'High Confidence - Card Read', detail: `${results.totalHighCardRead} records - ${(results.totalHighCardRead/results.totalFailures*100).toFixed(1)}% of all errors` },
      { finding: 'High Confidence - Other', detail: `${results.totalHighOther} records - ${(results.totalHighOther/results.totalFailures*100).toFixed(1)}% of all errors` },
      { finding: 'Medium Confidence - Card Read', detail: `${results.totalMediumCardRead} records - ${(results.totalMediumCardRead/results.totalFailures*100).toFixed(1)}% of all errors` },
      { finding: 'Medium Confidence - Other', detail: `${results.totalMediumOther} records - ${(results.totalMediumOther/results.totalFailures*100).toFixed(1)}% of all errors` }
    ]);
  }

  const findingsHeaderRow = findingsSheet.getRow(1);
  findingsHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  findingsHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF70AD47' } };
  findingsHeaderRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  findingsHeaderRow.height = 30;

  summarySheet.autoFilter = {
    from: 'A1',
    to: `D${summarySheet.rowCount}`
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}