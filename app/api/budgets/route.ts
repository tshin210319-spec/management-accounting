import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateBudgetNumber } from "@/lib/budget-number";
import { NextResponse } from "next/server";

// 予算一覧取得
export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const budgets = await prisma.budget.findMany({
    where: { companyId: session.user.companyId },
    include: {
      fiscalYear: true,
      approver: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(budgets);
}

// 予算新規作成
export async function POST(req: Request) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { fiscalYearId, versionLabel } = body;

  if (!fiscalYearId || !versionLabel) {
    return NextResponse.json({ error: "会計年度とバージョン名は必須です" }, { status: 400 });
  }

  const fiscalYear = await prisma.fiscalYear.findFirst({
    where: { id: fiscalYearId, companyId: session.user.companyId },
  });
  if (!fiscalYear) {
    return NextResponse.json({ error: "会計年度が見つかりません" }, { status: 404 });
  }

  const budgetNumber = await generateBudgetNumber(session.user.companyId, fiscalYear.year);

  const budget = await prisma.budget.create({
    data: {
      companyId: session.user.companyId,
      fiscalYearId,
      budgetNumber,
      versionLabel,
      status: "DRAFT",
    },
    include: { fiscalYear: true },
  });

  return NextResponse.json(budget, { status: 201 });
}
