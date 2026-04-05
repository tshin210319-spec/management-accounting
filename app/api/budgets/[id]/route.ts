import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const budget = await prisma.budget.findFirst({
    where: { id, companyId: session.user.companyId },
    include: {
      fiscalYear: true,
      approver: { select: { name: true } },
      details: {
        include: {
          department: true,
          account: true,
        },
      },
    },
  });

  if (!budget) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json(budget);
}

// ステータス変更・ラベル更新
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json();
  const { status, versionLabel } = body;

  const budget = await prisma.budget.findFirst({
    where: { id, companyId: session.user.companyId },
  });
  if (!budget) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // ACTIVE にする場合は既存の ACTIVE を ARCHIVED に
  if (status === "ACTIVE") {
    await prisma.budget.updateMany({
      where: { companyId: session.user.companyId, status: "ACTIVE" },
      data: { status: "ARCHIVED" },
    });
  }

  const updated = await prisma.budget.update({
    where: { id },
    data: {
      ...(status !== undefined && { status }),
      ...(versionLabel !== undefined && { versionLabel }),
      ...(status === "ACTIVE" && {
        approvedAt: new Date(),
        approvedBy: session.user.id,
      }),
    },
    include: { fiscalYear: true, approver: { select: { name: true } } },
  });

  return NextResponse.json(updated);
}
