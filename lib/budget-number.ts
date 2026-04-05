import { prisma } from "@/lib/prisma";

/**
 * BUD-{year}-{3桁連番} 形式の予算番号を発番する
 * 例: BUD-2026-001, BUD-2026-002, ...
 */
export async function generateBudgetNumber(companyId: string, year: number): Promise<string> {
  const prefix = `BUD-${year}-`;

  const latest = await prisma.budget.findFirst({
    where: {
      companyId,
      budgetNumber: { startsWith: prefix },
    },
    orderBy: { budgetNumber: "desc" },
  });

  let seq = 1;
  if (latest) {
    const parts = latest.budgetNumber.split("-");
    seq = parseInt(parts[2], 10) + 1;
  }

  return `${prefix}${String(seq).padStart(3, "0")}`;
}
