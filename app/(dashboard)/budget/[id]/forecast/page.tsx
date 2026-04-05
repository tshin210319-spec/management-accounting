import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { ForecastClient } from "./forecast-client";

export default async function ForecastPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) redirect("/login");

  const { id } = await params;

  const [budget, departments, accounts] = await Promise.all([
    prisma.budget.findFirst({
      where: { id, companyId: session.user.companyId },
      include: { fiscalYear: true, details: true },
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

  // Decimal → number に変換
  const budgetSerialized = {
    ...budget,
    details: budget.details.map((d) => ({ ...d, amount: Number(d.amount) })),
  };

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
        </div>
        <p className="text-sm text-gray-500 mt-1">{budget.fiscalYear.year}年度 着地見込み入力</p>
      </div>
      <ForecastClient
        budget={budgetSerialized}
        departments={visibleDepts}
        accounts={accounts}
        fiscalYear={budget.fiscalYear}
        canEdit={session.user.role !== "VIEWER"}
      />
    </div>
  );
}
