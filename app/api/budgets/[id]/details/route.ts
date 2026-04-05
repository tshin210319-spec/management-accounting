import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// 明細取得（部門フィルター付き）
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const departmentId = searchParams.get("departmentId");

  const budget = await prisma.budget.findFirst({
    where: { id, companyId: session.user.companyId },
  });
  if (!budget) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const details = await prisma.budgetDetail.findMany({
    where: {
      budgetId: id,
      ...(departmentId && { departmentId }),
    },
  });

  return NextResponse.json(details);
}

// 明細一括 upsert（部門×科目×月ごとにセル値を保存）
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await req.json();
  // items: { departmentId, accountId, yearMonth, amount }[]
  const { items } = body as {
    items: { departmentId: string; accountId: string; yearMonth: string; amount: number }[];
  };

  const budget = await prisma.budget.findFirst({
    where: { id, companyId: session.user.companyId },
  });
  if (!budget) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (budget.status === "ARCHIVED") {
    return NextResponse.json({ error: "アーカイブ済みの予算は編集できません" }, { status: 409 });
  }

  // dept_manager は自部門のみ編集可
  if (session.user.role === "DEPT_MANAGER") {
    const foreign = items.find((i) => i.departmentId !== session.user.departmentId);
    if (foreign) {
      return NextResponse.json({ error: "自部門以外の予算は編集できません" }, { status: 403 });
    }
  } else if (session.user.role === "VIEWER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // amount=0 のセルは削除、それ以外は upsert
  const toDelete = items.filter((i) => i.amount === 0 || i.amount === null);
  const toUpsert = items.filter((i) => i.amount !== 0 && i.amount !== null);

  await prisma.$transaction([
    ...toDelete.map((i) =>
      prisma.budgetDetail.deleteMany({
        where: {
          budgetId: id,
          departmentId: i.departmentId,
          accountId: i.accountId,
          yearMonth: i.yearMonth,
        },
      })
    ),
    ...toUpsert.map((i) =>
      prisma.budgetDetail.upsert({
        where: {
          budgetId_departmentId_accountId_yearMonth: {
            budgetId: id,
            departmentId: i.departmentId,
            accountId: i.accountId,
            yearMonth: i.yearMonth,
          },
        },
        create: {
          budgetId: id,
          departmentId: i.departmentId,
          accountId: i.accountId,
          yearMonth: i.yearMonth,
          amount: i.amount,
        },
        update: { amount: i.amount },
      })
    ),
  ]);

  return NextResponse.json({ success: true });
}
