import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { BudgetListClient } from "./budget-list-client";

export default async function BudgetPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const [budgets, fiscalYears] = await Promise.all([
    prisma.budget.findMany({
      where: { companyId: session.user.companyId },
      include: {
        fiscalYear: true,
        approver: { select: { name: true } },
        _count: { select: { details: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.fiscalYear.findMany({
      where: { companyId: session.user.companyId },
      orderBy: { year: "desc" },
    }),
  ]);

  // Date → ISO string に変換してクライアントに渡す
  const serialized = budgets.map((b) => ({
    ...b,
    createdAt: b.createdAt.toISOString(),
    approvedAt: b.approvedAt?.toISOString() ?? null,
    fiscalYear: { id: b.fiscalYear.id, year: b.fiscalYear.year },
  }));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">予算管理</h1>
        <p className="text-sm text-gray-500 mt-1">予算番号の発番・ステータス管理を行います</p>
      </div>
      <BudgetListClient
        initialBudgets={serialized}
        fiscalYears={fiscalYears}
        isAdmin={session.user.role === "ADMIN"}
      />
    </div>
  );
}
