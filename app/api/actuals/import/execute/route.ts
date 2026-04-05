import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import type { ValidatedRow } from "../validate/route";

export async function POST(req: Request) {
  const session = await auth();
  if (!session || session.user.role === "VIEWER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { rows, fileName, overwrite } = body as {
    rows: ValidatedRow[];
    fileName: string;
    overwrite: boolean; // true = 既存実績を上書き, false = スキップ
  };

  const okRows = rows.filter((r) => r.status === "ok" && r.departmentId && r.accountId);
  if (okRows.length === 0) {
    return NextResponse.json({ error: "取込可能な行がありません" }, { status: 400 });
  }

  // ImportBatch 作成
  const batch = await prisma.importBatch.create({
    data: {
      companyId:  session.user.companyId,
      fileName:   fileName || "unknown.xlsx",
      importedBy: session.user.id,
      rowCount:   okRows.length,
      status:     "SUCCESS",
    },
  });

  let imported = 0;
  let skipped  = 0;

  try {
    for (const row of okRows) {
      if (overwrite) {
        await prisma.actual.upsert({
          where: {
            companyId_departmentId_accountId_yearMonth: {
              companyId:    session.user.companyId,
              departmentId: row.departmentId!,
              accountId:    row.accountId!,
              yearMonth:    row.yearMonth,
            },
          },
          create: {
            companyId:    session.user.companyId,
            departmentId: row.departmentId!,
            accountId:    row.accountId!,
            yearMonth:    row.yearMonth,
            amount:       row.amount,
            importBatchId: batch.id,
          },
          update: {
            amount:        row.amount,
            importBatchId: batch.id,
          },
        });
        imported++;
      } else {
        const existing = await prisma.actual.findUnique({
          where: {
            companyId_departmentId_accountId_yearMonth: {
              companyId:    session.user.companyId,
              departmentId: row.departmentId!,
              accountId:    row.accountId!,
              yearMonth:    row.yearMonth,
            },
          },
        });
        if (existing) {
          skipped++;
        } else {
          await prisma.actual.create({
            data: {
              companyId:    session.user.companyId,
              departmentId: row.departmentId!,
              accountId:    row.accountId!,
              yearMonth:    row.yearMonth,
              amount:       row.amount,
              importBatchId: batch.id,
            },
          });
          imported++;
        }
      }
    }

    const finalStatus = skipped > 0 && imported === 0 ? "ERROR" : skipped > 0 ? "PARTIAL" : "SUCCESS";
    await prisma.importBatch.update({
      where: { id: batch.id },
      data:  { status: finalStatus, rowCount: imported },
    });

    return NextResponse.json({ batchId: batch.id, imported, skipped, total: okRows.length });
  } catch (err) {
    await prisma.importBatch.update({
      where: { id: batch.id },
      data:  { status: "ERROR" },
    });
    throw err;
  }
}
