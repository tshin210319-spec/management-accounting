import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { syncBudgetDetail } from "@/lib/budget-item";
import { getFiscalMonths } from "@/lib/fiscal-months";
import { NextResponse } from "next/server";

/**
 * 予算案件明細 API
 *
 * GET  /api/budgets/[id]/items?departmentId=&vendor=&assignedTo=&refNumber=
 *   → BudgetItem 一覧 + 比較データ（スナップショット実績・前回予算）
 *
 * POST /api/budgets/[id]/items
 *   → BudgetItem 新規作成 + BudgetDetail 同期
 */

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: budgetId } = await params;
  const { searchParams } = new URL(req.url);
  const departmentId = searchParams.get("departmentId") ?? undefined;
  const vendor       = searchParams.get("vendor")       ?? undefined;
  const assignedTo   = searchParams.get("assignedTo")   ?? undefined;
  const refNumber    = searchParams.get("refNumber")    ?? undefined;

  const companyId = session.user.companyId;

  const budget = await prisma.budget.findUnique({
    where: { id: budgetId },
    include: { fiscalYear: true },
  });
  if (!budget || budget.companyId !== companyId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const items = await prisma.budgetItem.findMany({
    where: {
      budgetId,
      ...(departmentId ? { departmentId } : {}),
      ...(vendor ? { vendor: { contains: vendor, mode: "insensitive" } } : {}),
      ...(assignedTo ? { assignedTo: { contains: assignedTo, mode: "insensitive" } } : {}),
      ...(refNumber
        ? { approvalRefs: { some: { refNumber: { contains: refNumber } } } }
        : {}),
    },
    include: {
      department: { select: { id: true, code: true, name: true } },
      account: {
        select: { id: true, code: true, name: true, category: true, parentId: true },
      },
      monthAmounts: { orderBy: { yearMonth: "asc" } },
      approvalRefs: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: [
      { department: { sortOrder: "asc" } },
      { account: { sortOrder: "asc" } },
      { sortOrder: "asc" },
    ],
  });

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { fiscalYearStartMonth: true },
  });
  const fiscalMonths = getFiscalMonths(
    budget.fiscalYear.year,
    company?.fiscalYearStartMonth ?? 4
  );

  // シリアライズ
  const serializedItems = items.map((item) => ({
    id:             item.id,
    budgetId:       item.budgetId,
    departmentId:   item.department.id,
    departmentCode: item.department.code,
    departmentName: item.department.name,
    accountId:      item.account.id,
    accountCode:    item.account.code,
    accountName:    item.account.name,
    accountCategory: item.account.category,
    accountParentId: item.account.parentId,
    description:    item.description,
    vendor:         item.vendor,
    assignedTo:     item.assignedTo,
    note1:          item.note1,
    note2:          item.note2,
    sortOrder:      item.sortOrder,
    monthAmounts: Object.fromEntries(
      item.monthAmounts.map((m) => [m.yearMonth, Number(m.amount)])
    ),
    approvalRefs: item.approvalRefs.map((r) => ({
      id:        r.id,
      refNumber: r.refNumber,
      url:       r.url ?? "",
      sortOrder: r.sortOrder,
    })),
  }));

  // 対象科目セット
  const accountIds = [...new Set(items.map((i) => i.accountId))];

  // ── スナップショット実績 ────────────────────────────────
  type MonthMap = Record<string, Record<string, Record<string, number>>>;
  const snapshotActuals: MonthMap = {};

  if (accountIds.length > 0) {
    const latestSnapshot = await prisma.snapshot.findFirst({
      where: { companyId, status: "CLOSED" },
      orderBy: { yearMonth: "desc" },
      include: {
        details: {
          where: {
            accountId: { in: accountIds },
            ...(departmentId ? { departmentId } : {}),
          },
          select: {
            accountId: true, departmentId: true, yearMonth: true, actualAmount: true,
          },
        },
      },
    });
    if (latestSnapshot) {
      for (const d of latestSnapshot.details) {
        if (!snapshotActuals[d.accountId]) snapshotActuals[d.accountId] = {};
        if (!snapshotActuals[d.accountId][d.departmentId])
          snapshotActuals[d.accountId][d.departmentId] = {};
        snapshotActuals[d.accountId][d.departmentId][d.yearMonth] = Number(d.actualAmount);
      }
    }
  }

  // ── 前回予算（BudgetDetail） ───────────────────────────
  const prevBudgetAmounts: MonthMap = {};

  const prevBudget = await prisma.budget.findFirst({
    where: {
      companyId,
      fiscalYearId: budget.fiscalYearId,
      id: { not: budgetId },
    },
    orderBy: { createdAt: "desc" },
  });

  if (prevBudget && accountIds.length > 0) {
    const prevDetails = await prisma.budgetDetail.findMany({
      where: {
        budgetId: prevBudget.id,
        accountId: { in: accountIds },
        ...(departmentId ? { departmentId } : {}),
      },
      select: { accountId: true, departmentId: true, yearMonth: true, amount: true },
    });
    for (const d of prevDetails) {
      if (!prevBudgetAmounts[d.accountId]) prevBudgetAmounts[d.accountId] = {};
      if (!prevBudgetAmounts[d.accountId][d.departmentId])
        prevBudgetAmounts[d.accountId][d.departmentId] = {};
      prevBudgetAmounts[d.accountId][d.departmentId][d.yearMonth] = Number(d.amount);
    }
  }

  return NextResponse.json({
    budget: {
      id:           budget.id,
      budgetNumber: budget.budgetNumber,
      versionLabel: budget.versionLabel,
      status:       budget.status,
      fiscalYear:   budget.fiscalYear.year,
    },
    prevBudget: prevBudget
      ? { id: prevBudget.id, budgetNumber: prevBudget.budgetNumber, versionLabel: prevBudget.versionLabel }
      : null,
    fiscalMonths,
    items: serializedItems,
    snapshotActuals,
    prevBudgetAmounts,
  });
}

// ── POST: 新規作成 ────────────────────────────────────────

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: budgetId } = await params;
  const companyId = session.user.companyId;

  const budget = await prisma.budget.findUnique({ where: { id: budgetId } });
  if (!budget || budget.companyId !== companyId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json();
  const {
    departmentId, accountId, description, vendor, assignedTo, note1, note2,
    months, approvalRefs,
  } = body;

  if (!departmentId || !accountId) {
    return NextResponse.json({ error: "departmentId と accountId は必須です" }, { status: 400 });
  }

  const item = await prisma.budgetItem.create({
    data: {
      budgetId,
      departmentId,
      accountId,
      description: description || null,
      vendor:      vendor || null,
      assignedTo:  assignedTo || null,
      note1:       note1 || null,
      note2:       note2 || null,
      monthAmounts: {
        create: Object.entries(months ?? {})
          .filter(([, amount]) => Number(amount) !== 0)
          .map(([yearMonth, amount]) => ({ yearMonth, amount: Number(amount) })),
      },
      approvalRefs: {
        create: (approvalRefs ?? [])
          .filter((r: { refNumber: string }) => r.refNumber)
          .map((r: { refNumber: string; url?: string }, i: number) => ({
            refNumber: r.refNumber,
            url:       r.url || null,
            sortOrder: i,
          })),
      },
    },
  });

  await syncBudgetDetail(budgetId, departmentId, accountId);

  return NextResponse.json({ id: item.id }, { status: 201 });
}
