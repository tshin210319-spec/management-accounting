import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ManualActualsClient } from "./manual-actuals-client";
import { getFiscalMonths } from "@/lib/fiscal-months";

export default async function ManualActualsPage() {
  const session = await auth();
  if (!session) redirect("/login");
  if (session.user.role === "VIEWER") redirect("/dashboard");

  const company = await prisma.company.findFirst({
    where: { id: session.user.companyId },
  });

  const [departments, accounts] = await Promise.all([
    prisma.department.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
    prisma.account.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
  ]);

  const visibleDepts =
    session.user.role === "DEPT_MANAGER"
      ? departments.filter((d) => d.id === session.user.departmentId)
      : departments;

  // 直近24ヶ月の年月リスト（現在月から逆順）
  const now = new Date();
  const recentMonths: string[] = [];
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    recentMonths.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">手動実績入力</h1>
        <p className="text-sm text-gray-500 mt-1">
          年月・部門を選択して実績金額を直接入力・修正できます
        </p>
      </div>
      <ManualActualsClient
        departments={visibleDepts}
        accounts={accounts}
        recentMonths={recentMonths}
        canEdit
      />
    </div>
  );
}
