import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export interface ImportRow {
  rowIndex: number;
  deptCode: string;
  accountCode: string;
  yearMonth: string;
  amount: number;
}

export interface ValidatedRow extends ImportRow {
  status: "ok" | "error" | "warning";
  errors: string[];
  departmentId?: string;
  accountId?: string;
  departmentName?: string;
  accountName?: string;
}

/**
 * 年月フォーマット正規化
 * 受け入れパターン: "2026-04", "2026/04", "202604", "2026年4月"
 */
function normalizeYearMonth(raw: string): string | null {
  if (!raw) return null;
  const s = String(raw).trim();

  // YYYY-MM or YYYY/MM
  const m1 = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m1) return `${m1[1]}-${m1[2].padStart(2, "0")}`;

  // YYYYMM
  const m2 = s.match(/^(\d{4})(\d{2})$/);
  if (m2) return `${m2[1]}-${m2[2]}`;

  // YYYY年M月
  const m3 = s.match(/^(\d{4})年(\d{1,2})月$/);
  if (m3) return `${m3[1]}-${m3[2].padStart(2, "0")}`;

  return null;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { rows } = body as { rows: ImportRow[] };

  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "データがありません" }, { status: 400 });
  }

  // マスタを一括取得
  const [departments, accounts] = await Promise.all([
    prisma.department.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      select: { id: true, code: true, name: true },
    }),
    prisma.account.findMany({
      where: { companyId: session.user.companyId, isActive: true },
      select: { id: true, code: true, name: true },
    }),
  ]);

  const deptMap = new Map(departments.map((d) => [d.code.trim(), d]));
  const accMap  = new Map(accounts.map((a)  => [a.code.trim(), a]));

  const validated: ValidatedRow[] = rows.map((row) => {
    const errors: string[] = [];

    const dept = deptMap.get(String(row.deptCode ?? "").trim());
    if (!dept) errors.push(`部門コード "${row.deptCode}" が見つかりません`);

    const acc = accMap.get(String(row.accountCode ?? "").trim());
    if (!acc) errors.push(`科目コード "${row.accountCode}" が見つかりません`);

    const ym = normalizeYearMonth(String(row.yearMonth ?? ""));
    if (!ym) errors.push(`年月 "${row.yearMonth}" のフォーマットが不正です`);

    const amount = Number(row.amount);
    if (isNaN(amount)) errors.push(`金額 "${row.amount}" が数値ではありません`);

    return {
      ...row,
      yearMonth: ym ?? String(row.yearMonth),
      amount,
      status: errors.length > 0 ? "error" : "ok",
      errors,
      departmentId: dept?.id,
      accountId: acc?.id,
      departmentName: dept?.name,
      accountName: acc?.name,
    };
  });

  const okCount    = validated.filter((r) => r.status === "ok").length;
  const errorCount = validated.filter((r) => r.status === "error").length;

  return NextResponse.json({ validated, okCount, errorCount });
}
