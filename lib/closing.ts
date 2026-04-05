import { prisma } from "@/lib/prisma";

/** "2026-04" → "2026-03"（前月） */
export function prevYearMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  return `${prev.y}-${String(prev.m).padStart(2, "0")}`;
}

/**
 * 月次締め処理メイン
 * - activeな予算・実績・予測をスナップショットとして固定
 * - 前月スナップショットが存在すれば prev_xxx にセット
 * - 既に CLOSEDの場合はエラー（REOPENED は上書き可）
 */
export async function createSnapshot(
  companyId: string,
  yearMonth: string,
  closedBy: string
) {
  // ── 前提チェック ──
  const existingSnap = await prisma.snapshot.findUnique({
    where: { companyId_yearMonth: { companyId, yearMonth } },
  });
  if (existingSnap?.status === "CLOSED") {
    throw new Error(`${yearMonth} はすでに締め済みです。締め戻してから再実行してください。`);
  }

  const activeBudget = await prisma.budget.findFirst({
    where: { companyId, status: "ACTIVE" },
  });
  if (!activeBudget) {
    throw new Error("有効な予算（ACTIVE）が存在しません。先に予算をアクティブ化してください。");
  }

  // ── データ収集 ──
  const [budgetDetails, actuals, forecasts, prevSnapshot] = await Promise.all([
    prisma.budgetDetail.findMany({
      where: { budgetId: activeBudget.id, yearMonth },
    }),
    prisma.actual.findMany({
      where: { companyId, yearMonth },
    }),
    prisma.forecast.findMany({
      where: { companyId, budgetId: activeBudget.id, yearMonth },
    }),
    prisma.snapshot.findUnique({
      where: { companyId_yearMonth: { companyId, yearMonth: prevYearMonth(yearMonth) } },
      include: { details: true },
    }),
  ]);

  // ── キー付きマップ化 ──
  type DeptAccKey = string;
  const key = (deptId: string, accId: string): DeptAccKey => `${deptId}__${accId}`;

  const budgetMap  = new Map<DeptAccKey, number>();
  const actualMap  = new Map<DeptAccKey, number>();
  const forecastMap = new Map<DeptAccKey, number>();

  for (const d of budgetDetails)  budgetMap.set(key(d.departmentId, d.accountId), Number(d.amount));
  for (const a of actuals)        actualMap.set(key(a.departmentId, a.accountId), Number(a.amount));
  for (const f of forecasts)      forecastMap.set(key(f.departmentId, f.accountId), Number(f.amount));

  // 前月スナップショットのマップ
  const prevMap = new Map<DeptAccKey, {
    budget: number; actual: number; forecast: number;
  }>();
  if (prevSnapshot) {
    for (const d of prevSnapshot.details) {
      prevMap.set(key(d.departmentId, d.accountId), {
        budget:   Number(d.budgetAmount),
        actual:   Number(d.actualAmount),
        forecast: Number((d as { forecastAmount?: unknown }).forecastAmount ?? 0),
      });
    }
  }

  // ── 全 dept × account の組み合わせを集める ──
  const pairs = new Set<DeptAccKey>();
  for (const d of budgetDetails) pairs.add(key(d.departmentId, d.accountId));
  for (const a of actuals)       pairs.add(key(a.departmentId, a.accountId));
  for (const f of forecasts)     pairs.add(key(f.departmentId, f.accountId));

  // ── スナップショット作成（トランザクション）──
  const snap = await prisma.$transaction(async (tx) => {
    // 既存スナップショット（REOPENED）があれば詳細を削除して上書き
    if (existingSnap) {
      await tx.snapshotDetail.deleteMany({ where: { snapshotId: existingSnap.id } });
      await tx.snapshot.update({
        where: { id: existingSnap.id },
        data: {
          budgetId: activeBudget.id,
          closedAt: new Date(),
          closedBy,
          status: "CLOSED",
        },
      });
    }

    const snapshot = existingSnap
      ? await tx.snapshot.findUniqueOrThrow({ where: { id: existingSnap.id } })
      : await tx.snapshot.create({
          data: {
            companyId,
            yearMonth,
            budgetId: activeBudget.id,
            closedAt: new Date(),
            closedBy,
            status: "CLOSED",
          },
        });

    // 明細を作成
    const details = Array.from(pairs).map((k) => {
      const [deptId, accId] = k.split("__");
      const budgetAmt   = budgetMap.get(k)   ?? 0;
      const actualAmt   = actualMap.get(k)   ?? 0;
      const forecastAmt = forecastMap.get(k) ?? 0;
      const prev        = prevMap.get(k);

      return {
        snapshotId:         snapshot.id,
        departmentId:       deptId,
        accountId:          accId,
        yearMonth,
        budgetAmount:       budgetAmt,
        actualAmount:       actualAmt,
        forecastAmount:     forecastAmt,
        variance:           budgetAmt - actualAmt,
        forecastVariance:   budgetAmt - forecastAmt,
        prevBudgetAmount:   prev?.budget   ?? null,
        prevActualAmount:   prev?.actual   ?? null,
        prevForecastAmount: prev?.forecast ?? null,
      };
    });

    await tx.snapshotDetail.createMany({ data: details });

    return snapshot;
  });

  return {
    snapshotId: snap.id,
    yearMonth,
    detailCount: pairs.size,
    budgetNumber: activeBudget.budgetNumber,
  };
}

/** 締め戻し：スナップショットを REOPENED に変更 */
export async function reopenSnapshot(companyId: string, yearMonth: string) {
  const snap = await prisma.snapshot.findUnique({
    where: { companyId_yearMonth: { companyId, yearMonth } },
  });
  if (!snap) throw new Error("スナップショットが見つかりません");
  if (snap.status === "REOPENED") throw new Error("すでに締め戻し済みです");

  return prisma.snapshot.update({
    where: { id: snap.id },
    data: { status: "REOPENED" },
  });
}
