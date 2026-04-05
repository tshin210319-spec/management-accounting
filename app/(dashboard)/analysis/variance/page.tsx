import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { VarianceClient } from "./variance-client";
import { getFiscalMonths } from "@/lib/fiscal-months";

export default async function VariancePage() {
  const session = await auth();
  if (!session) redirect("/login");

  const [departments, snapshots, activeBudget] = await Promise.all([
    prisma.department.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
    prisma.snapshot.findMany({
      where: { companyId: session.user.companyId, status: "CLOSED" },
      select: { yearMonth: true },
      orderBy: { yearMonth: "asc" },
    }),
    prisma.budget.findFirst({
      where: { companyId: session.user.companyId, status: "ACTIVE" },
      include: { fiscalYear: true },
    }),
  ]);

  const closedMonths = snapshots.map((s) => s.yearMonth);
  const fiscalMonths = activeBudget
    ? getFiscalMonths(activeBudget.fiscalYear.year, 4)
    : [];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">予実対比</h1>
        <p className="text-sm text-gray-500 mt-1">
          月次締め済みデータの予算・実績・予測を比較します
        </p>
      </div>
      <VarianceClient
        departments={departments}
        closedMonths={closedMonths}
        fiscalMonths={fiscalMonths}
      />
    </div>
  );
}
