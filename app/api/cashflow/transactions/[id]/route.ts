import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { CfSection } from "@/app/generated/prisma/client";

type Params = { id: string };

export async function PUT(
  req: Request,
  { params }: { params: Promise<Params> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const tx = await prisma.cashTransaction.findUnique({ where: { id } });
  if (!tx || tx.companyId !== session.user.companyId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json();
  const { date, amount, category, cfSection, departmentId, description } = body;

  await prisma.cashTransaction.update({
    where: { id },
    data: {
      ...(date        ? { date: new Date(date + "T00:00:00Z") } : {}),
      ...(amount != null ? { amount: Number(amount) } : {}),
      ...(category    !== undefined ? { category }                              : {}),
      ...(cfSection   !== undefined ? { cfSection: cfSection as CfSection | null } : {}),
      ...(departmentId !== undefined ? { departmentId: departmentId || null }   : {}),
      ...(description !== undefined ? { description: description || null }      : {}),
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<Params> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const tx = await prisma.cashTransaction.findUnique({ where: { id } });
  if (!tx || tx.companyId !== session.user.companyId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await prisma.cashTransaction.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
