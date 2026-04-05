import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { prevYearMonth } from "@/lib/closing";
import { NextResponse } from "next/server";

/**
 * 前回差異分析 API
 * 指定月のスナップショットと前月スナップショットの差を返す
 * prev_xxx フィールドを活用
 *
 * クエリ: yearMonth, departmentId?
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const yearMonth    = searchParams.get("yearMonth");
  const departmentId = searchParams.get("departmentId") ?? undefined;

  if (!yearMonth) return NextResponse.json({ error: "yearMonth は必須です" }, { status: 400 });

  const snapshot = await prisma.snapshot.findUnique({
    where: { companyId_yearMonth: { companyId: session.user.companyId, yearMonth } },
    include: {
      details: {
        where: departmentId ? { departmentId } : undefined,
        include: {
          account:    { select: { id: true, code: true, name: true, category: true, parentId: true } },
          department: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  if (!snapshot) {
    return NextResponse.json({ error: `${yearMonth} のスナップショットが見つかりません` }, { status: 404 });
  }

  const prevYM = prevYearMonth(yearMonth);

  type DiffRow = {
    accountId: string;
    accountCode: string;
    accountName: string;
    accountCategory: string;
    parentId: string | null;
    // 今月
    budgetAmount: number;
    actualAmount: number;
    forecastAmount: number;
    // 前月
    prevBudgetAmount: number | null;
    prevActualAmount: number | null;
    prevForecastAmount: number | null;
    // 差異（今月 - 前月）
    budgetDiff: number | null;
    actualDiff: number | null;
    forecastDiff: number | null;
  };

  const rows: DiffRow[] = snapshot.details.map((d) => {
    const budgetAmt   = Number(d.budgetAmount);
    const actualAmt   = Number(d.actualAmount);
    const forecastAmt = Number(d.forecastAmount);
    const prevBudget  = d.prevBudgetAmount   != null ? Number(d.prevBudgetAmount)   : null;
    const prevActual  = d.prevActualAmount   != null ? Number(d.prevActualAmount)   : null;
    const prevForecast = d.prevForecastAmount != null ? Number(d.prevForecastAmount) : null;

    return {
      accountId:       d.account.id,
      accountCode:     d.account.code,
      accountName:     d.account.name,
      accountCategory: d.account.category,
      parentId:        d.account.parentId,
      budgetAmount:    budgetAmt,
      actualAmount:    actualAmt,
      forecastAmount:  forecastAmt,
      prevBudgetAmount:   prevBudget,
      prevActualAmount:   prevActual,
      prevForecastAmount: prevForecast,
      budgetDiff:    prevBudget   != null ? budgetAmt   - prevBudget   : null,
      actualDiff:    prevActual   != null ? actualAmt   - prevActual   : null,
      forecastDiff:  prevForecast != null ? forecastAmt - prevForecast : null,
    };
  });

  return NextResponse.json({
    yearMonth,
    prevYearMonth: prevYM,
    hasPrev: snapshot.details.some((d) => d.prevBudgetAmount != null),
    rows,
  });
}
