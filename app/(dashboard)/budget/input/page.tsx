import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ItemsClient } from "./items-client";

export default async function BudgetInputPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const companyId = session.user.companyId;

  const [budgets, departments, accounts, company] = await Promise.all([
    prisma.budget.findMany({
      where: { companyId },
      include: { fiscalYear: true },
      orderBy: [{ fiscalYear: { year: "desc" } }, { createdAt: "desc" }],
    }),
    prisma.department.findMany({
      where: { companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      select: { id: true, code: true, name: true },
    }),
    prisma.account.findMany({
      where: { companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      select: { id: true, code: true, name: true, category: true, parentId: true },
    }),
    prisma.company.findUnique({
      where: { id: companyId },
      select: { fiscalYearStartMonth: true },
    }),
  ]);

  const serializedBudgets = budgets.map((b) => ({
    id:           b.id,
    budgetNumber: b.budgetNumber,
    versionLabel: b.versionLabel,
    status:       b.status as string,
    fiscalYear:   b.fiscalYear.year,
  }));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">予算を入力する</h1>
        <p className="text-sm text-gray-500 mt-1">
          バージョン・部門・案件単位で予算額（百万円）を管理します
        </p>
      </div>
      <ItemsClient
        budgets={serializedBudgets}
        departments={departments}
        accounts={accounts}
        fiscalYearStartMonth={company?.fiscalYearStartMonth ?? 4}
      />
    </div>
  );
}
