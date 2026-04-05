import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { BudgetMatrixClient } from "./budget-matrix-client";

export default async function BudgetInputPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) redirect("/login");

  const { id } = await params;

  const [budget, departments, accounts] = await Promise.all([
    prisma.budget.findFirst({
      where: { id, companyId: session.user.companyId },
      include: {
        fiscalYear: true,
        details: true,
      },
    }),
    prisma.department.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
    prisma.account.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
  ]);

  if (!budget) notFound();

  const budgetSerialized = {
    ...budget,
    details: budget.details.map((d) => ({ ...d, amount: Number(d.amount) })),
  };

  // dept_manager は自部門のみ
  const visibleDepts =
    session.user.role === "DEPT_MANAGER"
      ? departments.filter((d) => d.id === session.user.departmentId)
      : departments;

  return (
    <div>
      <div className="mb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-gray-900">{budget.budgetNumber}</h1>
          <span className="text-sm text-gray-500">{budget.versionLabel}</span>
          <span className={`text-xs px-2 py-1 rounded-full font-medium ${
            budget.status === "ACTIVE" ? "bg-green-100 text-green-700" :
            budget.status === "DRAFT"  ? "bg-gray-100 text-gray-600"  :
                                         "bg-orange-100 text-orange-600"
          }`}>
            {budget.status === "ACTIVE" ? "有効" : budget.status === "DRAFT" ? "下書き" : "アーカイブ"}
          </span>
        </div>
        <p className="text-sm text-gray-500 mt-1">{budget.fiscalYear.year}年度 予算入力</p>
      </div>

      <BudgetMatrixClient
        budget={budgetSerialized}
        departments={visibleDepts}
        accounts={accounts}
        fiscalYear={budget.fiscalYear}
        canEdit={budget.status !== "ARCHIVED" && session.user.role !== "VIEWER"}
        userId={session.user.id}
      />
    </div>
  );
}
