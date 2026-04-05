import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// 予算・実績・予測の3way比較データを返す
export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const budgetId    = searchParams.get("budgetId");
  const departmentId = searchParams.get("departmentId");
  const yearMonth   = searchParams.get("yearMonth"); // 単月フィルター（任意）

  if (!budgetId) return NextResponse.json({ error: "budgetId は必須です" }, { status: 400 });

  const [budgetDetails, actuals, forecasts] = await Promise.all([
    prisma.budgetDetail.findMany({
      where: {
        budgetId,
        ...(departmentId && { departmentId }),
        ...(yearMonth && { yearMonth }),
      },
      include: { account: true, department: true },
    }),
    prisma.actual.findMany({
      where: {
        companyId: session.user.companyId,
        ...(departmentId && { departmentId }),
        ...(yearMonth && { yearMonth }),
      },
      include: { account: true, department: true },
    }),
    prisma.forecast.findMany({
      where: {
        companyId: session.user.companyId,
        budgetId,
        ...(departmentId && { departmentId }),
        ...(yearMonth && { yearMonth }),
      },
      include: { account: true, department: true },
    }),
  ]);

  // account × department × yearMonth でマージ
  type Row = {
    accountId: string;
    accountCode: string;
    accountName: string;
    accountCategory: string;
    departmentId: string;
    departmentCode: string;
    departmentName: string;
    yearMonth: string;
    budgetAmount: number;
    actualAmount: number;
    forecastAmount: number;
    variance: number;        // 予算 - 実績
    forecastVariance: number; // 予算 - 予測
  };

  const rowMap = new Map<string, Row>();

  const getOrCreate = (
    accountId: string,
    departmentId: string,
    ym: string,
    account: { code: string; name: string; category: string },
    department: { code: string; name: string }
  ): Row => {
    const key = `${accountId}__${departmentId}__${ym}`;
    if (!rowMap.has(key)) {
      rowMap.set(key, {
        accountId, accountCode: account.code, accountName: account.name, accountCategory: account.category,
        departmentId, departmentCode: department.code, departmentName: department.name,
        yearMonth: ym,
        budgetAmount: 0, actualAmount: 0, forecastAmount: 0,
        variance: 0, forecastVariance: 0,
      });
    }
    return rowMap.get(key)!;
  };

  for (const d of budgetDetails) {
    const row = getOrCreate(d.accountId, d.departmentId, d.yearMonth, d.account, d.department);
    row.budgetAmount = Number(d.amount);
  }
  for (const a of actuals) {
    const row = getOrCreate(a.accountId, a.departmentId, a.yearMonth, a.account, a.department);
    row.actualAmount = Number(a.amount);
  }
  for (const f of forecasts) {
    const row = getOrCreate(f.accountId, f.departmentId, f.yearMonth, f.account, f.department);
    row.forecastAmount = Number(f.amount);
  }

  rowMap.forEach((row) => {
    row.variance = row.budgetAmount - row.actualAmount;
    row.forecastVariance = row.budgetAmount - row.forecastAmount;
  });

  return NextResponse.json(Array.from(rowMap.values()));
}
