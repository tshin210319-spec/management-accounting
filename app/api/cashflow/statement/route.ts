import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

const CF_SECTION_LABEL: Record<string, string> = {
  OPERATING: "営業活動",
  INVESTING: "投資活動",
  FINANCING: "財務活動",
};
const CF_SECTION_ORDER = ["OPERATING", "INVESTING", "FINANCING"];

/**
 * CF計算書 API
 * GET /api/cashflow/statement?from=2026-04-01&to=2026-09-30
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from");
  const to   = searchParams.get("to");

  const companyId = session.user.companyId;

  const [transactions, setting] = await Promise.all([
    prisma.cashTransaction.findMany({
      where: {
        companyId,
        ...(from ? { date: { gte: new Date(from) } } : {}),
        ...(to   ? { date: { lte: new Date(to)   } } : {}),
      },
      orderBy: [{ cfSection: "asc" }, { category: "asc" }],
    }),
    prisma.cashSetting.findUnique({ where: { companyId } }),
  ]);

  // cfSection ごと × category でグルーピング
  const sectionMap: Record<string, Record<string, number>> = {};
  for (const t of transactions) {
    const sec = t.cfSection ?? "OPERATING";
    const cat = t.category;
    if (!sectionMap[sec]) sectionMap[sec] = {};
    sectionMap[sec][cat] = (sectionMap[sec][cat] ?? 0) + Number(t.amount);
  }

  const sections = CF_SECTION_ORDER.map((sec) => {
    const items = Object.entries(sectionMap[sec] ?? {})
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
    const total = items.reduce((s, i) => s + i.amount, 0);
    return { cfSection: sec, label: CF_SECTION_LABEL[sec], items, total };
  });

  const netCashFlow     = sections.reduce((s, sec) => s + sec.total, 0);
  const openingBalance  = Number(setting?.openingBalance ?? 0);
  const closingBalance  = openingBalance + netCashFlow;

  return NextResponse.json({
    from, to,
    openingBalance,
    sections,
    netCashFlow,
    closingBalance,
  });
}
