import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const templates = await prisma.importTemplate.findMany({
    where: { companyId: session.user.companyId },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json(templates);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session || session.user.role === "VIEWER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { name, columnMapping } = body;

  if (!name || !columnMapping) {
    return NextResponse.json({ error: "名前とマッピング設定は必須です" }, { status: 400 });
  }

  const template = await prisma.importTemplate.create({
    data: {
      companyId:     session.user.companyId,
      name,
      columnMapping,
    },
  });

  return NextResponse.json(template, { status: 201 });
}
