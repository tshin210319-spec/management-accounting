import {
  PrismaClient,
  AccountCategory,
  UserRole,
  BudgetStatus,
  SnapshotStatus,
  CfSection,
} from "../app/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import "dotenv/config";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const M = (m: number) => Math.round(m * 1_000_000);
const D = (s: string) => new Date(s + "T00:00:00Z");

function monthList(from: string, to: string): string[] {
  const result: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    result.push(`${y}-${String(m).padStart(2, "0")}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return result;
}

async function main() {
  console.log("🌱 Seeding demo data...");

  // ── 会社 ───────────────────────────────────────────────
  const company = await prisma.company.upsert({
    where: { id: "seed-company-001" },
    update: {},
    create: { id: "seed-company-001", name: "サンプル株式会社", fiscalYearStartMonth: 4 },
  });
  const cid = company.id;

  // ── 会計年度 ────────────────────────────────────────────
  const fy = await prisma.fiscalYear.upsert({
    where: { companyId_year: { companyId: cid, year: 2026 } },
    update: {},
    create: { companyId: cid, year: 2026, startDate: D("2026-04-01"), endDate: D("2027-03-31") },
  });

  // ── 部門 ────────────────────────────────────────────────
  const dHead  = await prisma.department.upsert({ where: { companyId_code: { companyId: cid, code: "00" } }, update: {}, create: { companyId: cid, code: "00", name: "全社",       sortOrder: 0 } });
  const dSales = await prisma.department.upsert({ where: { companyId_code: { companyId: cid, code: "10" } }, update: {}, create: { companyId: cid, code: "10", name: "営業部",     parentId: dHead.id,  sortOrder: 1 } });
  const dAdmin = await prisma.department.upsert({ where: { companyId_code: { companyId: cid, code: "20" } }, update: {}, create: { companyId: cid, code: "20", name: "管理部",     parentId: dHead.id,  sortOrder: 2 } });
  const dDev   = await prisma.department.upsert({ where: { companyId_code: { companyId: cid, code: "30" } }, update: {}, create: { companyId: cid, code: "30", name: "開発部",     parentId: dHead.id,  sortOrder: 3 } });
  const dTokyo = await prisma.department.upsert({ where: { companyId_code: { companyId: cid, code: "11" } }, update: {}, create: { companyId: cid, code: "11", name: "東京営業所", parentId: dSales.id, sortOrder: 4 } });

  // ── 勘定科目 ────────────────────────────────────────────
  const aRev  = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "4000" } }, update: {}, create: { companyId: cid, code: "4000", name: "売上高",     category: AccountCategory.REVENUE,  sortOrder: 1 } });
  const a4100 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "4100" } }, update: {}, create: { companyId: cid, code: "4100", name: "商品売上",   category: AccountCategory.REVENUE,  parentId: aRev.id,  sortOrder: 2 } });
  const a4200 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "4200" } }, update: {}, create: { companyId: cid, code: "4200", name: "サービス売上", category: AccountCategory.REVENUE, parentId: aRev.id,  sortOrder: 3 } });
  const aCogs = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "5000" } }, update: {}, create: { companyId: cid, code: "5000", name: "売上原価",   category: AccountCategory.EXPENSE,  sortOrder: 4 } });
  const a5100 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "5100" } }, update: {}, create: { companyId: cid, code: "5100", name: "仕入原価",   category: AccountCategory.EXPENSE,  parentId: aCogs.id, sortOrder: 5 } });
  const aSGA  = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "6000" } }, update: {}, create: { companyId: cid, code: "6000", name: "販管費",     category: AccountCategory.EXPENSE,  sortOrder: 6 } });
  const a6100 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "6100" } }, update: {}, create: { companyId: cid, code: "6100", name: "人件費",     category: AccountCategory.EXPENSE,  parentId: aSGA.id,  sortOrder: 7 } });
  const a6200 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "6200" } }, update: {}, create: { companyId: cid, code: "6200", name: "地代家賃",   category: AccountCategory.EXPENSE,  parentId: aSGA.id,  sortOrder: 8 } });
  const a6300 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "6300" } }, update: {}, create: { companyId: cid, code: "6300", name: "通信費",     category: AccountCategory.EXPENSE,  parentId: aSGA.id,  sortOrder: 9 } });
  const a6400 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "6400" } }, update: {}, create: { companyId: cid, code: "6400", name: "広告宣伝費", category: AccountCategory.EXPENSE,  parentId: aSGA.id,  sortOrder: 10 } });
  const a6500 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "6500" } }, update: {}, create: { companyId: cid, code: "6500", name: "旅費交通費", category: AccountCategory.EXPENSE,  parentId: aSGA.id,  sortOrder: 11 } });
  const a6600 = await prisma.account.upsert({ where: { companyId_code: { companyId: cid, code: "6600" } }, update: {}, create: { companyId: cid, code: "6600", name: "消耗品費",   category: AccountCategory.EXPENSE,  parentId: aSGA.id,  sortOrder: 12 } });

  // ── ユーザー ────────────────────────────────────────────
  const hash = await bcrypt.hash("admin1234", 12);
  const adminUser = await prisma.user.upsert({
    where: { email: "admin@example.com" }, update: {},
    create: { companyId: cid, email: "admin@example.com", passwordHash: hash, name: "管理者",   role: UserRole.ADMIN },
  });
  await prisma.user.upsert({
    where: { email: "sales@example.com" }, update: {},
    create: { companyId: cid, email: "sales@example.com", passwordHash: hash, name: "営業太郎", role: UserRole.DEPT_MANAGER, departmentId: dSales.id },
  });

  // ── 既存データクリア（削除順序: Snapshot → Budget → Actual） ─
  await prisma.snapshotDetail.deleteMany({ where: { snapshot: { companyId: cid } } });
  await prisma.snapshot.deleteMany({ where: { companyId: cid } });
  await prisma.actual.deleteMany({ where: { companyId: cid } });
  await prisma.forecast.deleteMany({ where: { companyId: cid } });
  await prisma.cashTransaction.deleteMany({ where: { companyId: cid } });
  await prisma.budget.deleteMany({ where: { companyId: cid } });

  // ── 予算 BUD-2026-001（当初予算・ACTIVE） ───────────────
  const budget = await prisma.budget.create({
    data: {
      companyId: cid, fiscalYearId: fy.id,
      budgetNumber: "BUD-2026-001", versionLabel: "当初予算",
      status: BudgetStatus.ACTIVE,
      approvedAt: D("2026-03-25"), approvedBy: adminUser.id,
    },
  });

  // 月リスト
  const FY = monthList("2026-04", "2027-03");

  // 季節係数（12ヶ月: Apr〜Mar）
  const saleSeasonSales  = [1.00, 1.05, 1.15, 1.08, 0.95, 1.22, 1.10, 1.12, 1.35, 1.00, 0.95, 1.08];
  const saleSeasonTokyo  = [1.00, 1.04, 1.12, 1.06, 0.93, 1.20, 1.08, 1.10, 1.30, 0.98, 0.93, 1.05];

  // [部門, 科目, base月次(円), 季節係数]
  type BudRow = { dept: {id:string}; acc: {id:string}; base: number; s?: number[] };
  const budRows: BudRow[] = [
    { dept: dSales, acc: a4100, base: M(25),    s: saleSeasonSales },
    { dept: dSales, acc: a4200, base: M(5) },
    { dept: dSales, acc: a5100, base: M(12.5),  s: saleSeasonSales },
    { dept: dSales, acc: a6100, base: M(4) },
    { dept: dSales, acc: a6400, base: M(0.8) },
    { dept: dSales, acc: a6500, base: M(0.6) },
    { dept: dTokyo, acc: a4100, base: M(12),    s: saleSeasonTokyo },
    { dept: dTokyo, acc: a4200, base: M(3) },
    { dept: dTokyo, acc: a5100, base: M(6),     s: saleSeasonTokyo },
    { dept: dTokyo, acc: a6100, base: M(2) },
    { dept: dTokyo, acc: a6500, base: M(0.3) },
    { dept: dAdmin, acc: a6100, base: M(3) },
    { dept: dAdmin, acc: a6200, base: M(2) },
    { dept: dAdmin, acc: a6300, base: M(0.3) },
    { dept: dAdmin, acc: a6400, base: M(0.5) },
    { dept: dDev,   acc: a6100, base: M(4) },
    { dept: dDev,   acc: a6600, base: M(0.4) },
  ];

  const budAmt = (row: BudRow, idx: number) =>
    Math.round(row.base * (row.s ? row.s[idx] : 1));

  // BudgetDetail upsert（全12ヶ月）
  for (const row of budRows) {
    for (let i = 0; i < FY.length; i++) {
      const amt = budAmt(row, i);
      await prisma.budgetDetail.upsert({
        where: { budgetId_departmentId_accountId_yearMonth: { budgetId: budget.id, departmentId: row.dept.id, accountId: row.acc.id, yearMonth: FY[i] } },
        update: { amount: amt },
        create: { budgetId: budget.id, departmentId: row.dept.id, accountId: row.acc.id, yearMonth: FY[i], amount: amt },
      });
    }
  }
  console.log("✓ Budget details (17行 × 12ヶ月)");

  // ── 実績 (2026-04〜09) ────────────────────────────────
  // 月ごとの乗数 [収益, 費用]
  const actMult: Record<string, [number, number]> = {
    "2026-04": [0.93, 1.03], "2026-05": [0.97, 1.01],
    "2026-06": [1.09, 1.02], "2026-07": [1.03, 1.06],
    "2026-08": [0.91, 0.97], "2026-09": [1.14, 1.04],
  };
  const revenueIds = new Set([a4100.id, a4200.id]);

  const batch = await prisma.importBatch.upsert({
    where: { id: "seed-batch-001" }, update: {},
    create: { id: "seed-batch-001", companyId: cid, fileName: "実績_2026H1.xlsx", importedBy: adminUser.id, importedAt: D("2026-10-05"), rowCount: 102, status: "SUCCESS" },
  });

  for (const row of budRows) {
    for (const ym of monthList("2026-04", "2026-09")) {
      const idx = FY.indexOf(ym);
      const base = budAmt(row, idx);
      const [rm, em] = actMult[ym];
      const amt = Math.round(base * (revenueIds.has(row.acc.id) ? rm : em));
      await prisma.actual.create({
        data: { companyId: cid, departmentId: row.dept.id, accountId: row.acc.id, yearMonth: ym, amount: amt, importBatchId: batch.id },
      });
    }
  }
  console.log("✓ Actuals (Apr–Sep 2026)");

  // ── フォーキャスト (2026-10〜2027-03) ────────────────────
  for (const row of budRows) {
    for (const ym of monthList("2026-10", "2027-03")) {
      const idx = FY.indexOf(ym);
      const base = budAmt(row, idx);
      const amt = Math.round(base * (revenueIds.has(row.acc.id) ? 1.03 : 0.98));
      await prisma.forecast.create({
        data: { companyId: cid, budgetId: budget.id, departmentId: row.dept.id, accountId: row.acc.id, yearMonth: ym, amount: amt, createdBy: adminUser.id },
      });
    }
  }
  console.log("✓ Forecasts (Oct 2026–Mar 2027)");

  // ── スナップショット (2026-04〜09) ─────────────────────
  let prevDetails: Map<string, { b: number; a: number; f: number }> | null = null;

  for (const ym of monthList("2026-04", "2026-09")) {
    const snap = await prisma.snapshot.create({
      data: {
        companyId: cid, yearMonth: ym, budgetId: budget.id,
        status: SnapshotStatus.CLOSED,
        closedAt: new Date(`${ym}-28T09:00:00Z`), closedBy: adminUser.id,
      },
    });

    const thisDetails = new Map<string, { b: number; a: number; f: number }>();

    for (const row of budRows) {
      const key = `${row.dept.id}:${row.acc.id}`;
      const idx = FY.indexOf(ym);
      const b = budAmt(row, idx);

      const actRec = await prisma.actual.findUnique({
        where: { companyId_departmentId_accountId_yearMonth: { companyId: cid, departmentId: row.dept.id, accountId: row.acc.id, yearMonth: ym } },
      });
      const a = actRec ? Number(actRec.amount) : 0;
      const f = a; // 実績月はforecast = actual（締め時点）

      const prev = prevDetails?.get(key);

      await prisma.snapshotDetail.create({
        data: {
          snapshotId: snap.id,
          departmentId: row.dept.id, accountId: row.acc.id, yearMonth: ym,
          budgetAmount: b, actualAmount: a, forecastAmount: f,
          variance: b - a, forecastVariance: b - f,
          prevBudgetAmount:   prev?.b ?? null,
          prevActualAmount:   prev?.a ?? null,
          prevForecastAmount: prev?.f ?? null,
        },
      });
      thisDetails.set(key, { b, a, f });
    }
    prevDetails = thisDetails;
    console.log(`✓ Snapshot ${ym}`);
  }

  // ── 資金設定 ─────────────────────────────────────────────
  await prisma.cashSetting.upsert({
    where: { companyId: cid }, update: {},
    create: { companyId: cid, openingBalance: M(50), alertThreshold: M(20) },
  });

  // ── 入出金データ ─────────────────────────────────────────
  const txs: { date: string; amt: number; cat: string; sec: CfSection; dept?: {id:string}; desc?: string }[] = [
    // 4月
    { date:"2026-04-05", amt: M(22),    cat:"売上入金",        sec:"OPERATING", dept:dSales, desc:"A商事 3月分" },
    { date:"2026-04-08", amt: M(11),    cat:"売上入金",        sec:"OPERATING", dept:dTokyo, desc:"B商会 3月分" },
    { date:"2026-04-10", amt:-M(11.5),  cat:"仕入代金支払",    sec:"OPERATING", dept:dSales },
    { date:"2026-04-15", amt: M(4.5),   cat:"サービス売上入金", sec:"OPERATING", dept:dSales },
    { date:"2026-04-25", amt:-M(13),    cat:"給与・人件費支払", sec:"OPERATING", desc:"4月給与" },
    { date:"2026-04-28", amt:-M(2),     cat:"賃借料支払",      sec:"OPERATING", dept:dAdmin },
    { date:"2026-04-30", amt:-M(0.3),   cat:"通信費支払",      sec:"OPERATING", dept:dAdmin },
    // 5月
    { date:"2026-05-02", amt: M(23.5),  cat:"売上入金",        sec:"OPERATING", dept:dSales, desc:"A商事 4月分" },
    { date:"2026-05-07", amt: M(11.5),  cat:"売上入金",        sec:"OPERATING", dept:dTokyo },
    { date:"2026-05-10", amt:-M(12),    cat:"仕入代金支払",    sec:"OPERATING", dept:dSales },
    { date:"2026-05-12", amt:-M(1.2),   cat:"広告宣伝費支払",  sec:"OPERATING", dept:dAdmin, desc:"Web広告5月" },
    { date:"2026-05-15", amt: M(4.8),   cat:"サービス売上入金", sec:"OPERATING", dept:dSales },
    { date:"2026-05-25", amt:-M(13),    cat:"給与・人件費支払", sec:"OPERATING", desc:"5月給与" },
    { date:"2026-05-28", amt:-M(2),     cat:"賃借料支払",      sec:"OPERATING", dept:dAdmin },
    { date:"2026-05-30", amt:-M(0.5),   cat:"旅費交通費支払",  sec:"OPERATING", dept:dSales, desc:"営業出張費" },
    // 6月
    { date:"2026-06-03", amt: M(28.5),  cat:"売上入金",        sec:"OPERATING", dept:dSales, desc:"A商事 5月分（大口）" },
    { date:"2026-06-05", amt: M(13),    cat:"売上入金",        sec:"OPERATING", dept:dTokyo },
    { date:"2026-06-10", amt:-M(14),    cat:"仕入代金支払",    sec:"OPERATING", dept:dSales },
    { date:"2026-06-15", amt: M(5.5),   cat:"サービス売上入金", sec:"OPERATING", dept:dSales },
    { date:"2026-06-20", amt:-M(5),     cat:"設備・機器購入",  sec:"INVESTING",  dept:dDev,   desc:"開発サーバー増設" },
    { date:"2026-06-25", amt:-M(13),    cat:"給与・人件費支払", sec:"OPERATING", desc:"6月給与" },
    { date:"2026-06-28", amt:-M(2),     cat:"賃借料支払",      sec:"OPERATING", dept:dAdmin },
    { date:"2026-06-30", amt:-M(0.3),   cat:"通信費支払",      sec:"OPERATING", dept:dAdmin },
    // 7月
    { date:"2026-07-04", amt: M(26),    cat:"売上入金",        sec:"OPERATING", dept:dSales, desc:"A商事 6月分" },
    { date:"2026-07-08", amt: M(14),    cat:"売上入金",        sec:"OPERATING", dept:dTokyo },
    { date:"2026-07-10", amt:-M(13),    cat:"仕入代金支払",    sec:"OPERATING", dept:dSales },
    { date:"2026-07-15", amt: M(5),     cat:"サービス売上入金", sec:"OPERATING" },
    { date:"2026-07-18", amt:-M(1.5),   cat:"旅費交通費支払",  sec:"OPERATING", dept:dSales, desc:"展示会・出張費" },
    { date:"2026-07-22", amt:-M(0.8),   cat:"広告宣伝費支払",  sec:"OPERATING", dept:dAdmin, desc:"夏季キャンペーン" },
    { date:"2026-07-25", amt:-M(13),    cat:"給与・人件費支払", sec:"OPERATING", desc:"7月給与" },
    { date:"2026-07-28", amt:-M(2),     cat:"賃借料支払",      sec:"OPERATING", dept:dAdmin },
    // 8月
    { date:"2026-08-05", amt: M(21),    cat:"売上入金",        sec:"OPERATING", dept:dSales, desc:"A商事 7月分（夏季低調）" },
    { date:"2026-08-07", amt: M(10),    cat:"売上入金",        sec:"OPERATING", dept:dTokyo },
    { date:"2026-08-12", amt:-M(11),    cat:"仕入代金支払",    sec:"OPERATING", dept:dSales },
    { date:"2026-08-15", amt: M(4.5),   cat:"サービス売上入金", sec:"OPERATING" },
    { date:"2026-08-20", amt: M(10),    cat:"借入金受取",      sec:"FINANCING",  desc:"運転資金融資（〇〇銀行）" },
    { date:"2026-08-25", amt:-M(13),    cat:"給与・人件費支払", sec:"OPERATING", desc:"8月給与" },
    { date:"2026-08-28", amt:-M(2),     cat:"賃借料支払",      sec:"OPERATING", dept:dAdmin },
    { date:"2026-08-30", amt:-M(0.3),   cat:"通信費支払",      sec:"OPERATING", dept:dAdmin },
    // 9月
    { date:"2026-09-03", amt: M(35),    cat:"売上入金",        sec:"OPERATING", dept:dSales, desc:"A商事 8月分 + 追加受注" },
    { date:"2026-09-05", amt: M(16),    cat:"売上入金",        sec:"OPERATING", dept:dTokyo, desc:"B商会 大口" },
    { date:"2026-09-08", amt:-M(17),    cat:"仕入代金支払",    sec:"OPERATING", dept:dSales },
    { date:"2026-09-10", amt: M(6),     cat:"サービス売上入金", sec:"OPERATING" },
    { date:"2026-09-12", amt:-M(1),     cat:"借入金返済",      sec:"FINANCING",  desc:"〇〇銀行 元金返済" },
    { date:"2026-09-15", amt:-M(1.2),   cat:"広告宣伝費支払",  sec:"OPERATING", dept:dAdmin, desc:"秋季キャンペーン" },
    { date:"2026-09-22", amt:-M(3),     cat:"設備・機器購入",  sec:"INVESTING",  dept:dDev,   desc:"ソフトウェアライセンス年間" },
    { date:"2026-09-25", amt:-M(13.5),  cat:"給与・人件費支払", sec:"OPERATING", desc:"9月給与（残業増）" },
    { date:"2026-09-28", amt:-M(2),     cat:"賃借料支払",      sec:"OPERATING", dept:dAdmin },
    { date:"2026-09-30", amt:-M(2.5),   cat:"税金支払",        sec:"OPERATING", desc:"中間納税（法人税）" },
  ];

  for (const tx of txs) {
    await prisma.cashTransaction.create({
      data: {
        companyId: cid,
        date: D(tx.date), amount: tx.amt,
        category: tx.cat, cfSection: tx.sec,
        departmentId: tx.dept?.id ?? null,
        description: tx.desc ?? null,
      },
    });
  }
  console.log(`✓ Cash transactions (${txs.length}件)`);

  console.log("\n✅ Seed completed!");
  console.log("   ログイン: admin@example.com / admin1234");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
