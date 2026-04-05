import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

/**
 * 資金繰り表 API
 * GET /api/cashflow/plan?from=2026-04&to=2027-03
 * - from/to は YYYY-MM 形式
 * - 月別の入出金集計 + 残高推移 + 警告判定
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from") ?? "";
  const to   = searchParams.get("to")   ?? "";

  if (!from || !to) {
    return NextResponse.json({ error: "from と to（YYYY-MM）は必須です" }, { status: 400 });
  }

  const companyId = session.user.companyId;

  const [transactions, setting] = await Promise.all([
    prisma.cashTransaction.findMany({
      where: {
        companyId,
        date: {
          gte: new Date(`${from}-01T00:00:00Z`),
          lte: new Date(`${to}-31T00:00:00Z`),
        },
      },
      orderBy: { date: "asc" },
    }),
    prisma.cashSetting.findUnique({ where: { companyId } }),
  ]);

  const alertThreshold  = Number(setting?.alertThreshold ?? 0);

  // 対象月リストを生成
  const months: string[] = [];
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  let cy = fy, cm = fm;
  while (cy < ty || (cy === ty && cm <= tm)) {
    months.push(`${cy}-${String(cm).padStart(2, "0")}`);
    cm++;
    if (cm > 12) { cm = 1; cy++; }
  }

  // 月別に transactions をグルーピング
  const txByMonth: Record<string, typeof transactions> = {};
  for (const t of transactions) {
    const ym = t.date.toISOString().slice(0, 7);
    if (!txByMonth[ym]) txByMonth[ym] = [];
    txByMonth[ym].push(t);
  }

  // 月次残高計算
  let runningBalance = Number(setting?.openingBalance ?? 0);

  const planMonths = months.map((ym) => {
    const monthTx = txByMonth[ym] ?? [];

    // カテゴリ別集計（入金/出金分離）
    const inflowByCategory:  Record<string, number> = {};
    const outflowByCategory: Record<string, number> = {};

    for (const t of monthTx) {
      const amt = Number(t.amount);
      const sec  = t.cfSection ?? "OPERATING";
      const key  = `[${sec}] ${t.category}`;
      if (amt >= 0) {
        inflowByCategory[key]  = (inflowByCategory[key]  ?? 0) + amt;
      } else {
        outflowByCategory[key] = (outflowByCategory[key] ?? 0) + Math.abs(amt);
      }
    }

    const totalInflow  = Object.values(inflowByCategory).reduce((s, v) => s + v, 0);
    const totalOutflow = Object.values(outflowByCategory).reduce((s, v) => s + v, 0);
    const netCashFlow  = totalInflow - totalOutflow;
    const closingBalance = runningBalance + netCashFlow;

    const result = {
      yearMonth:       ym,
      openingBalance:  runningBalance,
      inflows: Object.entries(inflowByCategory).map(([category, amount]) => ({ category, amount })),
      outflows: Object.entries(outflowByCategory).map(([category, amount]) => ({ category, amount })),
      totalInflow,
      totalOutflow,
      netCashFlow,
      closingBalance,
      belowThreshold:  alertThreshold > 0 && closingBalance < alertThreshold,
    };

    runningBalance = closingBalance;
    return result;
  });

  const alertMonths   = planMonths.filter((m) => m.belowThreshold);
  const minBalance    = planMonths.reduce((min, m) => Math.min(min, m.closingBalance), Infinity);
  const worstMonth    = planMonths.find((m) => m.closingBalance === minBalance)?.yearMonth ?? null;

  return NextResponse.json({
    from, to,
    alertThreshold,
    months: planMonths,
    alertMonths: alertMonths.map((m) => m.yearMonth),
    worstMonth,
    minBalance: isFinite(minBalance) ? minBalance : 0,
  });
}
