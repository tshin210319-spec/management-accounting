import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { CashflowClient } from "./cashflow-client";

export default async function CashflowPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const departments = await prisma.department.findMany({
    where: { companyId: session.user.companyId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: { id: true, name: true },
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">キャッシュフロー管理</h1>
        <p className="text-sm text-gray-500 mt-1">
          入出金の記録・CF計算書の自動生成・資金繰り表と残高推移を管理します
        </p>
      </div>
      <CashflowClient departments={departments} />
    </div>
  );
}
