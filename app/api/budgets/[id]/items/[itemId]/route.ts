import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { syncBudgetDetail } from "@/lib/budget-item";
import { NextResponse } from "next/server";

type Params = { id: string; itemId: string };

async function getItem(budgetId: string, itemId: string, companyId: string) {
  const item = await prisma.budgetItem.findUnique({
    where: { id: itemId },
    include: { budget: true },
  });
  if (!item || item.budgetId !== budgetId || item.budget.companyId !== companyId) {
    return null;
  }
  return item;
}

// ── PUT: 更新 ─────────────────────────────────────────────

export async function PUT(
  req: Request,
  { params }: { params: Promise<Params> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: budgetId, itemId } = await params;
  const item = await getItem(budgetId, itemId, session.user.companyId);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json();
  const {
    departmentId, accountId, description, vendor, assignedTo, note1, note2,
    months, approvalRefs,
  } = body;

  const prevDeptId = item.departmentId;
  const prevAccId  = item.accountId;

  // メタデータ更新
  await prisma.budgetItem.update({
    where: { id: itemId },
    data: {
      departmentId: departmentId ?? item.departmentId,
      accountId:    accountId    ?? item.accountId,
      description:  description !== undefined ? (description || null) : item.description,
      vendor:       vendor      !== undefined ? (vendor || null)      : item.vendor,
      assignedTo:   assignedTo  !== undefined ? (assignedTo || null)  : item.assignedTo,
      note1:        note1       !== undefined ? (note1 || null)       : item.note1,
      note2:        note2       !== undefined ? (note2 || null)       : item.note2,
    },
  });

  // 月次金額の差分更新
  if (months !== undefined) {
    // 既存を全削除→再作成
    await prisma.budgetItemMonth.deleteMany({ where: { budgetItemId: itemId } });
    const rows = Object.entries(months as Record<string, number>)
      .filter(([, amount]) => Number(amount) !== 0)
      .map(([yearMonth, amount]) => ({ budgetItemId: itemId, yearMonth, amount: Number(amount) }));
    if (rows.length > 0) {
      await prisma.budgetItemMonth.createMany({ data: rows });
    }
  }

  // 稟議番号の差分更新
  if (approvalRefs !== undefined) {
    await prisma.budgetApprovalRef.deleteMany({ where: { budgetItemId: itemId } });
    const refs = (approvalRefs as { refNumber: string; url?: string }[])
      .filter((r) => r.refNumber)
      .map((r, i) => ({
        budgetItemId: itemId,
        refNumber: r.refNumber,
        url: r.url || null,
        sortOrder: i,
      }));
    if (refs.length > 0) {
      await prisma.budgetApprovalRef.createMany({ data: refs });
    }
  }

  // 部門・科目が変わった場合は旧キーも同期
  const newDeptId = departmentId ?? prevDeptId;
  const newAccId  = accountId    ?? prevAccId;
  await syncBudgetDetail(budgetId, newDeptId, newAccId);
  if (prevDeptId !== newDeptId || prevAccId !== newAccId) {
    await syncBudgetDetail(budgetId, prevDeptId, prevAccId);
  }

  return NextResponse.json({ ok: true });
}

// ── DELETE: 削除 ──────────────────────────────────────────

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<Params> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: budgetId, itemId } = await params;
  const item = await getItem(budgetId, itemId, session.user.companyId);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { departmentId, accountId } = item;
  await prisma.budgetItem.delete({ where: { id: itemId } });
  await syncBudgetDetail(budgetId, departmentId, accountId);

  return NextResponse.json({ ok: true });
}
