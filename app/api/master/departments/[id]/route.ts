import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json();
  const { code, name, parentId, isActive, sortOrder } = body;

  const dept = await prisma.department.findFirst({
    where: { id, companyId: session.user.companyId },
  });
  if (!dept) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (code && code !== dept.code) {
    const existing = await prisma.department.findUnique({
      where: { companyId_code: { companyId: session.user.companyId, code } },
    });
    if (existing) {
      return NextResponse.json({ error: "このコードはすでに使用されています" }, { status: 409 });
    }
  }

  // 循環参照チェック
  if (parentId && parentId === id) {
    return NextResponse.json({ error: "自分自身を親部門に設定できません" }, { status: 400 });
  }

  const updated = await prisma.department.update({
    where: { id },
    data: {
      ...(code !== undefined && { code }),
      ...(name !== undefined && { name }),
      ...(parentId !== undefined && { parentId: parentId || null }),
      ...(isActive !== undefined && { isActive }),
      ...(sortOrder !== undefined && { sortOrder }),
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  const dept = await prisma.department.findFirst({
    where: { id, companyId: session.user.companyId },
  });
  if (!dept) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const hasChildren = await prisma.department.count({ where: { parentId: id } });
  if (hasChildren > 0) {
    return NextResponse.json({ error: "子部門が存在するため削除できません" }, { status: 409 });
  }

  const hasBudgets = await prisma.budgetDetail.count({ where: { departmentId: id } });
  if (hasBudgets > 0) {
    return NextResponse.json({ error: "予算データが存在するため削除できません。無効化してください" }, { status: 409 });
  }

  await prisma.department.delete({ where: { id } });

  return NextResponse.json({ success: true });
}
