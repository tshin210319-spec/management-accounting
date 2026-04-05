import { prisma } from "@/lib/prisma";

/**
 * BudgetItemMonth の変更を BudgetDetail に集計同期する。
 * (dept × account × month) 単位で全 BudgetItem の合計を BudgetDetail に書き戻す。
 */
export async function syncBudgetDetail(
  budgetId: string,
  departmentId: string,
  accountId: string
) {
  const items = await prisma.budgetItem.findMany({
    where: { budgetId, departmentId, accountId },
    include: { monthAmounts: true },
  });

  // yearMonth 別に合算
  const totals: Record<string, number> = {};
  for (const item of items) {
    for (const m of item.monthAmounts) {
      totals[m.yearMonth] = (totals[m.yearMonth] ?? 0) + Number(m.amount);
    }
  }

  // 一度全削除してから再作成（差分更新より単純で確実）
  await prisma.budgetDetail.deleteMany({ where: { budgetId, departmentId, accountId } });

  const rows = Object.entries(totals)
    .filter(([, amount]) => amount !== 0)
    .map(([yearMonth, amount]) => ({ budgetId, departmentId, accountId, yearMonth, amount }));

  if (rows.length > 0) {
    await prisma.budgetDetail.createMany({ data: rows });
  }
}
