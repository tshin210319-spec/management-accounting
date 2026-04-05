import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role === "VIEWER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  await prisma.importTemplate.deleteMany({
    where: { id, companyId: session.user.companyId },
  });

  return NextResponse.json({ success: true });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session || session.user.role === "VIEWER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const { name, columnMapping } = await req.json();

  const updated = await prisma.importTemplate.updateMany({
    where: { id, companyId: session.user.companyId },
    data: {
      ...(name && { name }),
      ...(columnMapping && { columnMapping }),
    },
  });

  return NextResponse.json(updated);
}
