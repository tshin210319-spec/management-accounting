import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AccountCategory } from "@/app/generated/prisma/client";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const accounts = await prisma.account.findMany({
    where: { companyId: session.user.companyId },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });

  return NextResponse.json(accounts);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { code, name, category, parentId, sortOrder } = body;

  if (!code || !name || !category) {
    return NextResponse.json({ error: "コード・名称・カテゴリは必須です" }, { status: 400 });
  }

  if (!Object.values(AccountCategory).includes(category)) {
    return NextResponse.json({ error: "カテゴリが不正です" }, { status: 400 });
  }

  const existing = await prisma.account.findUnique({
    where: { companyId_code: { companyId: session.user.companyId, code } },
  });
  if (existing) {
    return NextResponse.json({ error: "このコードはすでに使用されています" }, { status: 409 });
  }

  const account = await prisma.account.create({
    data: {
      companyId: session.user.companyId,
      code,
      name,
      category,
      parentId: parentId || null,
      sortOrder: sortOrder ?? 0,
    },
  });

  return NextResponse.json(account, { status: 201 });
}
