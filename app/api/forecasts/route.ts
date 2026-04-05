import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// フォーキャスト取得（budgetId + departmentId でフィルター）
export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const budgetId    = searchParams.get("budgetId");
  const departmentId = searchParams.get("departmentId");

  if (!budgetId) return NextResponse.json({ error: "budgetId は必須です" }, { status: 400 });

  const forecasts = await prisma.forecast.findMany({
    where: {
      companyId: session.user.companyId,
      budgetId,
      ...(departmentId && { departmentId }),
    },
  });

  return NextResponse.json(forecasts);
}

// フォーキャスト一括 upsert
export async function PUT(req: Request) {
  const session = await auth();
  if (!session || session.user.role === "VIEWER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { budgetId, items } = body as {
    budgetId: string;
    items: { departmentId: string; accountId: string; yearMonth: string; amount: number }[];
  };

  if (!budgetId || !items?.length) {
    return NextResponse.json({ error: "budgetId と items は必須です" }, { status: 400 });
  }

  const budget = await prisma.budget.findFirst({
    where: { id: budgetId, companyId: session.user.companyId },
  });
  if (!budget) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // dept_manager は自部門のみ
  if (session.user.role === "DEPT_MANAGER") {
    const foreign = items.find((i) => i.departmentId !== session.user.departmentId);
    if (foreign) return NextResponse.json({ error: "自部門以外の予測は編集できません" }, { status: 403 });
  }

  const toDelete = items.filter((i) => i.amount === 0 || i.amount === null);
  const toUpsert = items.filter((i) => i.amount !== 0 && i.amount !== null);

  await prisma.$transaction([
    ...toDelete.map((i) =>
      prisma.forecast.deleteMany({
        where: {
          companyId: session.user.companyId,
          budgetId,
          departmentId: i.departmentId,
          accountId: i.accountId,
          yearMonth: i.yearMonth,
        },
      })
    ),
    ...toUpsert.map((i) =>
      prisma.forecast.upsert({
        where: {
          companyId_budgetId_departmentId_accountId_yearMonth: {
            companyId: session.user.companyId,
            budgetId,
            departmentId: i.departmentId,
            accountId: i.accountId,
            yearMonth: i.yearMonth,
          },
        },
        create: {
          companyId: session.user.companyId,
          budgetId,
          departmentId: i.departmentId,
          accountId: i.accountId,
          yearMonth: i.yearMonth,
          amount: i.amount,
          createdBy: session.user.id,
        },
        update: {
          amount: i.amount,
          createdBy: session.user.id,
        },
      })
    ),
  ]);

  return NextResponse.json({ success: true });
}
