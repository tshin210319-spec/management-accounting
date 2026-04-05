import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AccountCategory } from "@/app/generated/prisma/client";
import { NextResponse } from "next/server";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json();
  const { code, name, category, parentId, isActive, sortOrder } = body;

  const account = await prisma.account.findFirst({
    where: { id, companyId: session.user.companyId },
  });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (code && code !== account.code) {
    const existing = await prisma.account.findUnique({
      where: { companyId_code: { companyId: session.user.companyId, code } },
    });
    if (existing) {
      return NextResponse.json({ error: "このコードはすでに使用されています" }, { status: 409 });
    }
  }

  if (category && !Object.values(AccountCategory).includes(category)) {
    return NextResponse.json({ error: "カテゴリが不正です" }, { status: 400 });
  }

  if (parentId && parentId === id) {
    return NextResponse.json({ error: "自分自身を親科目に設定できません" }, { status: 400 });
  }

  const updated = await prisma.account.update({
    where: { id },
    data: {
      ...(code !== undefined && { code }),
      ...(name !== undefined && { name }),
      ...(category !== undefined && { category }),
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

  const account = await prisma.account.findFirst({
    where: { id, companyId: session.user.companyId },
  });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const hasChildren = await prisma.account.count({ where: { parentId: id } });
  if (hasChildren > 0) {
    return NextResponse.json({ error: "子科目が存在するため削除できません" }, { status: 409 });
  }

  const hasBudgets = await prisma.budgetDetail.count({ where: { accountId: id } });
  if (hasBudgets > 0) {
    return NextResponse.json({ error: "予算データが存在するため削除できません。無効化してください" }, { status: 409 });
  }

  await prisma.account.delete({ where: { id } });

  return NextResponse.json({ success: true });
}
