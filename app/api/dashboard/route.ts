import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { prevYearMonth } from "@/lib/closing";
import { getFiscalMonths } from "@/lib/fiscal-months";
import { NextResponse } from "next/server";

/**
 * ダッシュボード集計API
 * クエリ: departmentId?
 */
export async function GET(req: Request) {
  try {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const departmentId = searchParams.get("departmentId") ?? undefined;
  const companyId = session.user.companyId;

  const [latestSnapshot, activeBudget, lastImport, allSnapshots, departments] =
    await Promise.all([
      // 最新の締め済みスナップショット（全フィールド）
      prisma.snapshot.findFirst({
        where: { companyId, status: "CLOSED" },
        orderBy: { yearMonth: "desc" },
        include: {
          details: {
            where: departmentId ? { departmentId } : undefined,
            include: {
              account: {
                select: { id: true, code: true, name: true, category: true, parentId: true },
              },
            },
          },
        },
      }),
      // 有効予算
      prisma.budget.findFirst({
        where: { companyId, status: "ACTIVE" },
        include: { fiscalYear: true },
      }),
      // 最終取込
      prisma.importBatch.findFirst({
        where: { companyId, status: "SUCCESS" },
        orderBy: { importedAt: "desc" },
        select: { importedAt: true },
      }),
      // 全締め済みスナップショット（月別推移用）
      prisma.snapshot.findMany({
        where: { companyId, status: "CLOSED" },
        orderBy: { yearMonth: "asc" },
        include: {
          details: {
            where: departmentId ? { departmentId } : undefined,
            select: {
              budgetAmount: true,
              actualAmount: true,
              forecastAmount: true,
              account: { select: { category: true } },
            },
          },
        },
      }),
      // 部門一覧
      prisma.department.findMany({
        where: { companyId, isActive: true },
        orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
        select: { id: true, name: true },
      }),
    ]);

  // ── 予実サマリ（最新月） ──────────────────────────────
  type CategoryAgg = { budget: number; actual: number; forecast: number };
  let summary: {
    revenue: CategoryAgg & { variance: number };
    expense: CategoryAgg & { variance: number };
    net: { budget: number; actual: number; forecast: number };
  } | null = null;

  if (latestSnapshot) {
    const agg: Record<"REVENUE" | "EXPENSE", CategoryAgg> = {
      REVENUE: { budget: 0, actual: 0, forecast: 0 },
      EXPENSE: { budget: 0, actual: 0, forecast: 0 },
    };
    for (const d of latestSnapshot.details) {
      const cat = d.account.category;
      if (cat !== "REVENUE" && cat !== "EXPENSE") continue;
      agg[cat].budget   += Number(d.budgetAmount);
      agg[cat].actual   += Number(d.actualAmount);
      agg[cat].forecast += Number(d.forecastAmount);
    }
    summary = {
      revenue: { ...agg.REVENUE, variance: agg.REVENUE.budget - agg.REVENUE.actual },
      expense: { ...agg.EXPENSE, variance: agg.EXPENSE.budget - agg.EXPENSE.actual },
      net: {
        budget:   agg.REVENUE.budget   - agg.EXPENSE.budget,
        actual:   agg.REVENUE.actual   - agg.EXPENSE.actual,
        forecast: agg.REVENUE.forecast - agg.EXPENSE.forecast,
      },
    };
  }

  // ── 前回差異サマリ ─────────────────────────────────────
  let diffSummary: {
    hasPrev: boolean;
    prevYearMonth: string;
    budgetDiff: number;
    actualDiff: number;
    forecastDiff: number;
  } | null = null;

  if (latestSnapshot) {
    const prevYM = prevYearMonth(latestSnapshot.yearMonth);
    const hasPrev = latestSnapshot.details.some((d) => d.prevBudgetAmount != null);
    let bDiff = 0, aDiff = 0, fDiff = 0;
    for (const d of latestSnapshot.details) {
      if (d.prevBudgetAmount == null) continue;
      bDiff += Number(d.budgetAmount)   - Number(d.prevBudgetAmount);
      aDiff += Number(d.actualAmount)   - Number(d.prevActualAmount   ?? 0);
      fDiff += Number(d.forecastAmount) - Number(d.prevForecastAmount ?? 0);
    }
    diffSummary = { hasPrev, prevYearMonth: prevYM, budgetDiff: bDiff, actualDiff: aDiff, forecastDiff: fDiff };
  }

  // ── 差異トップ5（費用・親科目） ──────────────────────────
  type Top5Row = {
    accountId: string; accountCode: string; accountName: string; accountCategory: string;
    budgetAmount: number; actualAmount: number; variance: number;
  };
  const top5: Top5Row[] = [];

  if (latestSnapshot) {
    const map = new Map<string, Top5Row>();
    for (const d of latestSnapshot.details) {
      if (d.account.category !== "EXPENSE") continue;
      const existing = map.get(d.account.id);
      if (existing) {
        existing.budgetAmount += Number(d.budgetAmount);
        existing.actualAmount += Number(d.actualAmount);
        existing.variance     += Number(d.budgetAmount) - Number(d.actualAmount);
      } else {
        map.set(d.account.id, {
          accountId:       d.account.id,
          accountCode:     d.account.code,
          accountName:     d.account.name,
          accountCategory: d.account.category,
          budgetAmount:    Number(d.budgetAmount),
          actualAmount:    Number(d.actualAmount),
          variance:        Number(d.budgetAmount) - Number(d.actualAmount),
        });
      }
    }
    top5.push(
      ...[...map.values()]
        .sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance))
        .slice(0, 5)
    );
  }

  // ── 月別推移（費用合計） ────────────────────────────────
  const monthlyTrend = allSnapshots.map((snap) => {
    let budget = 0, actual = 0, forecast = 0;
    for (const d of snap.details) {
      if (d.account.category !== "EXPENSE") continue;
      budget   += Number(d.budgetAmount);
      actual   += Number(d.actualAmount);
      forecast += Number(d.forecastAmount);
    }
    return { yearMonth: snap.yearMonth, budgetAmount: budget, actualAmount: actual, forecastAmount: forecast };
  });

  // ── アラート生成 ──────────────────────────────────────
  type Alert = { type: string; message: string; severity: "error" | "warning" | "info" };
  const alerts: Alert[] = [];

  if (!activeBudget) {
    alerts.push({ type: "no_budget", message: "有効な予算が設定されていません", severity: "error" });
  }

  if (!latestSnapshot) {
    alerts.push({ type: "no_snapshot", message: "締め済みのスナップショットがありません", severity: "warning" });
  }

  if (latestSnapshot && activeBudget) {
    // 予算超過（費用）
    const overBudget = latestSnapshot.details.filter(
      (d) =>
        d.account.category === "EXPENSE" &&
        Number(d.budgetAmount) > 0 &&
        Number(d.actualAmount) > Number(d.budgetAmount)
    );
    if (overBudget.length > 0) {
      const worst = overBudget.sort(
        (a, b) => (Number(b.actualAmount) - Number(b.budgetAmount)) - (Number(a.actualAmount) - Number(a.budgetAmount))
      )[0];
      alerts.push({
        type: "over_budget",
        message: `費用が予算超過している科目が ${overBudget.length} 件あります（最大超過: ${worst.account.name}）`,
        severity: "warning",
      });
    }

    // 前月比30%超の変動
    const bigChange = latestSnapshot.details.filter((d) => {
      const prev = Number(d.prevActualAmount);
      if (!d.prevActualAmount || prev === 0) return false;
      return Math.abs(Number(d.actualAmount) - prev) / Math.abs(prev) > 0.3;
    });
    if (bigChange.length > 0) {
      alerts.push({
        type: "big_change",
        message: `前月比30%超の変動科目が ${bigChange.length} 件あります`,
        severity: "info",
      });
    }

    // 未締め月チェック（会計年度の過去月）
    const fiscalMonths = getFiscalMonths(activeBudget.fiscalYear.year, 4);
    const closedSet = new Set(allSnapshots.map((s) => s.yearMonth));
    const today = new Date();
    const currentYM = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
    const pastUnclosed = fiscalMonths.filter((m) => m < currentYM && !closedSet.has(m));
    if (pastUnclosed.length > 0) {
      alerts.push({
        type: "unclosed",
        message: `未締め月が ${pastUnclosed.length} ヶ月あります（${pastUnclosed[0]} 〜）`,
        severity: "warning",
      });
    }
  }

  return NextResponse.json({
    latestYearMonth: latestSnapshot?.yearMonth ?? null,
    departments,
    summary,
    diffSummary,
    top5Variances: top5,
    monthlyTrend,
    alerts,
    activeBudget: activeBudget
      ? { budgetNumber: activeBudget.budgetNumber, versionLabel: activeBudget.versionLabel }
      : null,
    lastImportedAt: lastImport?.importedAt.toISOString() ?? null,
  });
  } catch (err) {
    console.error("[dashboard] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
