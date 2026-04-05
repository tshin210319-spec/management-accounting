import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { CfSection } from "@/app/generated/prisma/client";

/**
 * GET  /api/cashflow/transactions?from=2026-04-01&to=2026-04-30&cfSection=&departmentId=
 * POST /api/cashflow/transactions
 */

export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const from         = searchParams.get("from");
  const to           = searchParams.get("to");
  const cfSection    = searchParams.get("cfSection") as CfSection | null;
  const departmentId = searchParams.get("departmentId") ?? undefined;
  const companyId    = session.user.companyId;

  const transactions = await prisma.cashTransaction.findMany({
    where: {
      companyId,
      ...(from ? { date: { gte: new Date(from) } } : {}),
      ...(to   ? { date: { lte: new Date(to)   } } : {}),
      ...(cfSection    ? { cfSection }    : {}),
      ...(departmentId ? { departmentId } : {}),
    },
    include: {
      department: { select: { id: true, name: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 500,
  });

  return NextResponse.json(
    transactions.map((t) => ({
      id:           t.id,
      date:         t.date.toISOString().slice(0, 10),
      amount:       Number(t.amount),
      category:     t.category,
      cfSection:    t.cfSection,
      departmentId: t.departmentId,
      departmentName: t.department?.name ?? null,
      description:  t.description,
    }))
  );
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { date, amount, category, cfSection, departmentId, description } = body;

  if (!date || amount == null || !category) {
    return NextResponse.json({ error: "date・amount・categoryは必須です" }, { status: 400 });
  }

  const tx = await prisma.cashTransaction.create({
    data: {
      companyId:    session.user.companyId,
      date:         new Date(date + "T00:00:00Z"),
      amount:       Number(amount),
      category,
      cfSection:    cfSection ?? null,
      departmentId: departmentId || null,
      description:  description || null,
    },
  });

  return NextResponse.json({ id: tx.id }, { status: 201 });
}
