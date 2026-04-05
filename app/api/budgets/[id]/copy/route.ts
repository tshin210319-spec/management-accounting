import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateBudgetNumber } from "@/lib/budget-number";
import { NextResponse } from "next/server";

// 予算コピー: 既存予算の明細を新しい予算番号で複製
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json();
  const { versionLabel } = body;

  if (!versionLabel) {
    return NextResponse.json({ error: "バージョン名は必須です" }, { status: 400 });
  }

  const source = await prisma.budget.findFirst({
    where: { id, companyId: session.user.companyId },
    include: { details: true, fiscalYear: true },
  });
  if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const budgetNumber = await generateBudgetNumber(
    session.user.companyId,
    source.fiscalYear.year
  );

  const newBudget = await prisma.budget.create({
    data: {
      companyId: session.user.companyId,
      fiscalYearId: source.fiscalYearId,
      budgetNumber,
      versionLabel,
      status: "DRAFT",
      details: {
        createMany: {
          data: source.details.map((d) => ({
            departmentId: d.departmentId,
            accountId: d.accountId,
            yearMonth: d.yearMonth,
            amount: d.amount,
          })),
        },
      },
    },
    include: { fiscalYear: true },
  });

  return NextResponse.json(newBudget, { status: 201 });
}
