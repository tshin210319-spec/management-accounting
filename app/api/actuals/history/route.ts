import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const batches = await prisma.importBatch.findMany({
    where: { companyId: session.user.companyId },
    include: {
      importer: { select: { name: true } },
    },
    orderBy: { importedAt: "desc" },
    take: 100,
  });

  return NextResponse.json(batches);
}
