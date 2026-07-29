// "YYYY년 MM월 N주차" → 해당 주차의 월요일~uae08요일 (YYYY-MM-DD)
export function getWeekRange(weekLabel: string): { monday: string; friday: string } | null {
  const m = weekLabel.match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*주차/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const weekNum = Number(m[3]);

  const firstDay = new Date(year, month - 1, 1);
  const firstDayWeekday = firstDay.getDay(); // 0=일, 1=월, ..., 6=토

  let firstMonday: Date;
  if (firstDayWeekday === 1) {
    firstMonday = firstDay;
  } else if (firstDayWeekday === 0) {
    firstMonday = new Date(year, month - 1, 2);
  } else {
    firstMonday = new Date(year, month - 1, 1 + (8 - firstDayWeekday));
  }

  const monday = new Date(firstMonday);
  monday.setDate(firstMonday.getDate() + (weekNum - 1) * 7);
  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);

  const fmt = (d: Date) => {
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${mo}-${day}`;
  };

  return { monday: fmt(monday), friday: fmt(friday) };
}

// YYYY-MM-DD 낤짜가 주차 범위(월요일~uae08요일)에 포함되는지
export function isReceiptInWeek(receiptDate: string, weekLabel: string): boolean {
  if (!receiptDate || !weekLabel) return false;
  const range = getWeekRange(weekLabel);
  if (!range) return false;
  return receiptDate >= range.monday && receiptDate <= range.friday;
}
