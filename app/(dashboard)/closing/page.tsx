import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ClosingClient } from "./closing-client";

export default async function ClosingPage() {
  const session = await auth();
  if (!session) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const [snapshots, activeBudget] = await Promise.all([
    prisma.snapshot.findMany({
      where: { companyId: session.user.companyId },
      include: {
        budget: { select: { budgetNumber: true, versionLabel: true } },
        closer: { select: { name: true } },
        _count: { select: { details: true } },
      },
      orderBy: { yearMonth: "desc" },
    }),
    prisma.budget.findFirst({
      where: { companyId: session.user.companyId, status: "ACTIVE" },
      include: { fiscalYear: true },
    }),
  ]);

  const serialized = snapshots.map((s) => ({
    ...s,
    closedAt: s.closedAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
  }));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">月次締め処理</h1>
        <p className="text-sm text-gray-500 mt-1">
          月次締めを実行すると、その時点の予算・実績・予測をスナップショットとして固定します
        </p>
      </div>

      {!activeBudget && (
        <div className="mb-4 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800">
          ⚠ アクティブな予算がありません。予算管理画面で予算をアクティブ化してから締め処理を実行してください。
        </div>
      )}

      <ClosingClient
        snapshots={serialized}
        activeBudget={activeBudget ? {
          budgetNumber: activeBudget.budgetNumber,
          versionLabel: activeBudget.versionLabel,
          fiscalYear: { year: activeBudget.fiscalYear.year },
        } : null}
      />
    </div>
  );
}
