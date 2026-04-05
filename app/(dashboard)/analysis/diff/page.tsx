import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { DiffClient } from "./diff-client";

export default async function DiffPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const [departments, snapshots] = await Promise.all([
    prisma.department.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
    prisma.snapshot.findMany({
      where: { companyId: session.user.companyId, status: "CLOSED" },
      select: { yearMonth: true },
      orderBy: { yearMonth: "desc" },
    }),
  ]);

  const closedMonths = snapshots.map((s) => s.yearMonth);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">前回差異分析</h1>
        <p className="text-sm text-gray-500 mt-1">
          今月と前月のスナップショットを比較し、予算・実績・予測の変化を確認します
        </p>
      </div>
      <DiffClient departments={departments} closedMonths={closedMonths} />
    </div>
  );
}
