import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSnapshot } from "@/lib/closing";
import { NextResponse } from "next/server";

// スナップショット一覧
export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const snapshots = await prisma.snapshot.findMany({
    where: { companyId: session.user.companyId },
    include: {
      budget: { select: { budgetNumber: true, versionLabel: true } },
      closer: { select: { name: true } },
      _count: { select: { details: true } },
    },
    orderBy: { yearMonth: "desc" },
  });

  return NextResponse.json(snapshots);
}

// 月次締め実行
export async function POST(req: Request) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { yearMonth } = body as { yearMonth: string };

  if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) {
    return NextResponse.json({ error: "yearMonth は YYYY-MM 形式で指定してください" }, { status: 400 });
  }

  try {
    const result = await createSnapshot(session.user.companyId, yearMonth, session.user.id);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "締め処理に失敗しました";
    return NextResponse.json({ error: msg }, { status: 409 });
  }
}
