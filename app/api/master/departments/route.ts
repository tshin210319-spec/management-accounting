import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const departments = await prisma.department.findMany({
    where: { companyId: session.user.companyId },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });

  return NextResponse.json(departments);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { code, name, parentId, sortOrder } = body;

  if (!code || !name) {
    return NextResponse.json({ error: "コードと名称は必須です" }, { status: 400 });
  }

  const existing = await prisma.department.findUnique({
    where: { companyId_code: { companyId: session.user.companyId, code } },
  });
  if (existing) {
    return NextResponse.json({ error: "このコードはすでに使用されています" }, { status: 409 });
  }

  const department = await prisma.department.create({
    data: {
      companyId: session.user.companyId,
      code,
      name,
      parentId: parentId || null,
      sortOrder: sortOrder ?? 0,
    },
  });

  return NextResponse.json(department, { status: 201 });
}
