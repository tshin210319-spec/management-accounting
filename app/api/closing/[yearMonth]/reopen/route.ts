import { auth } from "@/lib/auth";
import { reopenSnapshot } from "@/lib/closing";
import { NextResponse } from "next/server";

export async function POST(_req: Request, { params }: { params: Promise<{ yearMonth: string }> }) {
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { yearMonth } = await params;

  try {
    const snap = await reopenSnapshot(session.user.companyId, yearMonth);
    return NextResponse.json(snap);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "締め戻しに失敗しました";
    return NextResponse.json({ error: msg }, { status: 409 });
  }
}
