/**
 * 会計年度の月リストを生成する
 * startMonth=4 の場合: ["2026-04","2026-05",...,"2027-03"]
 */
export function getFiscalMonths(year: number, startMonth: number = 4): string[] {
  const months: string[] = [];
  for (let i = 0; i < 12; i++) {
    const m = ((startMonth - 1 + i) % 12) + 1;
    const y = startMonth + i > 12 ? year + 1 : year;
    months.push(`${y}-${String(m).padStart(2, "0")}`);
  }
  return months;
}

export function formatYearMonth(ym: string): string {
  const [y, m] = ym.split("-");
  return `${y}/${m}`;
}
