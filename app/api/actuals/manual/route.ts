import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const yearMonth    = searchParams.get("yearMonth");
  const departmentId = searchParams.get("departmentId");

  const actuals = await prisma.actual.findMany({
    where: {
      companyId: session.user.companyId,
      ...(yearMonth    && { yearMonth }),
      ...(departmentId && { departmentId }),
    },
    include: {
      account:    { select: { code: true, name: true } },
      department: { select: { code: true, name: true } },
    },
    orderBy: [{ departmentId: "asc" }, { accountId: "asc" }],
  });

  return NextResponse.json(actuals.map((a) => ({ ...a, amount: Number(a.amount) })));
}

export async function PUT(req: Request) {
  const session = await auth();
  if (!session || session.user.role === "VIEWER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { items } = body as {
    items: { departmentId: string; accountId: string; yearMonth: string; amount: number }[];
  };

  if (session.user.role === "DEPT_MANAGER") {
    const foreign = items.find((i) => i.departmentId !== session.user.departmentId);
    if (foreign) return NextResponse.json({ error: "自部門以外の実績は編集できません" }, { status: 403 });
  }

  const toDelete = items.filter((i) => i.amount === 0 || i.amount === null);
  const toUpsert = items.filter((i) => i.amount !== 0 && i.amount !== null);

  await prisma.$transaction([
    ...toDelete.map((i) =>
      prisma.actual.deleteMany({
        where: {
          companyId:    session.user.companyId,
          departmentId: i.departmentId,
          accountId:    i.accountId,
          yearMonth:    i.yearMonth,
        },
      })
    ),
    ...toUpsert.map((i) =>
      prisma.actual.upsert({
        where: {
          companyId_departmentId_accountId_yearMonth: {
            companyId:    session.user.companyId,
            departmentId: i.departmentId,
            accountId:    i.accountId,
            yearMonth:    i.yearMonth,
          },
        },
        create: {
          companyId:    session.user.companyId,
          departmentId: i.departmentId,
          accountId:    i.accountId,
          yearMonth:    i.yearMonth,
          amount:       i.amount,
        },
        update: { amount: i.amount },
      })
    ),
  ]);

  return NextResponse.json({ success: true });
}
