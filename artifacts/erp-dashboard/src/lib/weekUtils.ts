// "2026.07.20~07.24" 기간 내 날짜인지 확인
export function isReceiptInWeek(
  receiptDate: string,
  weekLabel: string
): boolean {
  if (!receiptDate || !weekLabel) return false;

  const range = weekLabel.split("~");

  if (range.length !== 2) return false;

  const startText = range[0].trim();
  const endText = range[1].trim();

  // 시작일 : 2026.07.20 → 2026-07-20
  const startDate = startText.replace(/\./g, "-");

  // 종료일 : 07.24 → 2026-07-24
  const year = startText.substring(0, 4);
  const endDate = `${year}-${endText.replace(/\./g, "-")}`;

  return receiptDate >= startDate && receiptDate <= endDate;
}
