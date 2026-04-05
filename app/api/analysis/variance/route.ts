import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

/**
 * 予実対比 API
 * スナップショットを使って確定済みデータを集計する
 * クエリ: fiscalYearId, departmentId?, months[]（対象月リスト）
 *
 * 返すデータ:
 *   accountId ごとに { month → { budget, actual, forecast, variance, forecastVariance } }
 *   + cumulative（月次累計）
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const departmentId = searchParams.get("departmentId") ?? undefined;
  const monthsParam  = searchParams.getAll("months");

  if (!monthsParam.length) {
    return NextResponse.json({ error: "months は必須です" }, { status: 400 });
  }

  // 指定月のスナップショットを取得
  const snapshots = await prisma.snapshot.findMany({
    where: {
      companyId: session.user.companyId,
      yearMonth: { in: monthsParam },
      status: "CLOSED",
    },
    include: {
      details: {
        where: departmentId ? { departmentId } : undefined,
        include: {
          account:    { select: { id: true, code: true, name: true, category: true, parentId: true } },
          department: { select: { id: true, code: true, name: true } },
        },
      },
    },
    orderBy: { yearMonth: "asc" },
  });

  // account × month でピボット
  type MonthData = {
    budgetAmount: number;
    actualAmount: number;
    forecastAmount: number;
    variance: number;
    forecastVariance: number;
  };

  type AccountRow = {
    accountId: string;
    accountCode: string;
    accountName: string;
    accountCategory: string;
    parentId: string | null;
    byMonth: Record<string, MonthData>;
    cumulative: MonthData;
  };

  const accountMap = new Map<string, AccountRow>();

  for (const snap of snapshots) {
    for (const d of snap.details) {
      if (!accountMap.has(d.accountId)) {
        accountMap.set(d.accountId, {
          accountId:       d.account.id,
          accountCode:     d.account.code,
          accountName:     d.account.name,
          accountCategory: d.account.category,
          parentId:        d.account.parentId,
          byMonth:         {},
          cumulative:      { budgetAmount: 0, actualAmount: 0, forecastAmount: 0, variance: 0, forecastVariance: 0 },
        });
      }
      const row = accountMap.get(d.accountId)!;

      const md: MonthData = {
        budgetAmount:    Number(d.budgetAmount),
        actualAmount:    Number(d.actualAmount),
        forecastAmount:  Number(d.forecastAmount),
        variance:        Number(d.variance),
        forecastVariance: Number(d.forecastVariance),
      };
      row.byMonth[snap.yearMonth] = md;

      row.cumulative.budgetAmount    += md.budgetAmount;
      row.cumulative.actualAmount    += md.actualAmount;
      row.cumulative.forecastAmount  += md.forecastAmount;
      row.cumulative.variance        += md.variance;
      row.cumulative.forecastVariance += md.forecastVariance;
    }
  }

  // 月一覧（スナップショットが存在する月のみ）
  const closedMonths = snapshots.map((s) => s.yearMonth);

  return NextResponse.json({
    months: closedMonths,
    rows: Array.from(accountMap.values()),
  });
}
