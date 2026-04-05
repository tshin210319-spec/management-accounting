"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input }  from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ItemModal, type ItemFormData } from "./item-modal";
import { Loader2, Plus, Pencil, Trash2, ChevronDown, ChevronRight, ExternalLink } from "lucide-react";

// ── 型定義 ──────────────────────────────────────────────

interface BudgetMeta {
  id: string; budgetNumber: string; versionLabel: string; status: string; fiscalYear: number;
}
interface Dept { id: string; code: string; name: string }
interface Account { id: string; code: string; name: string; category: string; parentId: string | null }

interface BudgetItem {
  id: string; budgetId: string;
  departmentId: string; departmentCode: string; departmentName: string;
  accountId: string; accountCode: string; accountName: string;
  accountCategory: string; accountParentId: string | null;
  description: string | null; vendor: string | null; assignedTo: string | null;
  note1: string | null; note2: string | null; sortOrder: number;
  monthAmounts: Record<string, number>;
  approvalRefs: { id?: string; refNumber: string; url: string }[];
}

type MonthMap = Record<string, Record<string, Record<string, number>>>; // acctId→deptId→ym→amount

interface ApiResponse {
  budget: { id: string; budgetNumber: string; versionLabel: string; status: string; fiscalYear: number };
  prevBudget: { id: string; budgetNumber: string; versionLabel: string } | null;
  fiscalMonths: string[];
  items: BudgetItem[];
  snapshotActuals: MonthMap;
  prevBudgetAmounts: MonthMap;
}

interface Props {
  budgets:              BudgetMeta[];
  departments:          Dept[];
  accounts:             Account[];
  fiscalYearStartMonth: number;
}

// ── ユーティリティ ──────────────────────────────────────

const ALL = "__all__";

const yenToMillion = (yen: number) => {
  if (yen === 0) return "-";
  const m = yen / 1_000_000;
  const s = m.toFixed(6).replace(/\.?0+$/, "");
  return s;
};

const parseMillion = (s: string): number => {
  const v = parseFloat(s);
  return isNaN(v) ? 0 : Math.round(v * 1_000_000);
};

const fmtMil = (yen: number) => {
  if (yen === 0) return <span className="text-gray-300">-</span>;
  const m = yen / 1_000_000;
  const s = Math.abs(m) < 0.0001 ? m.toFixed(6) : m.toFixed(2).replace(/\.?0+$/, "");
  return <span>{s}</span>;
};

const monthLabel = (ym: string) => `${parseInt(ym.split("-")[1])}月`;

const STATUS_LABEL: Record<string, string> = { DRAFT: "下書", ACTIVE: "有効", ARCHIVED: "保管" };
const STATUS_COLOR: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-600", ACTIVE: "bg-blue-100 text-blue-700", ARCHIVED: "bg-orange-100 text-orange-600",
};
const CATEGORY_LABEL: Record<string, string> = {
  REVENUE: "収益", EXPENSE: "費用", ASSET: "資産", LIABILITY: "負債",
};

// ── 集計ヘルパー ────────────────────────────────────────

function sumMonths(amounts: Record<string, number>, months: string[]): number {
  return months.reduce((s, ym) => s + (amounts[ym] ?? 0), 0);
}

function fiscalHalves(months: string[]): { h1: string[]; h2: string[] } {
  return { h1: months.slice(0, 6), h2: months.slice(6, 12) };
}

function fiscalQuarters(months: string[]): [string[], string[], string[], string[]] {
  return [months.slice(0, 3), months.slice(3, 6), months.slice(6, 9), months.slice(9, 12)];
}

// ── アマウントセル ──────────────────────────────────────

function AmountCell({
  value, onChange, readOnly,
}: {
  value: number; onChange: (v: number) => void; readOnly: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft]     = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const commit = () => {
    setEditing(false);
    onChange(parseMillion(draft));
  };

  if (readOnly) {
    return (
      <td className="px-1 py-0.5 text-right text-gray-600 whitespace-nowrap border-r border-gray-100">
        {fmtMil(value)}
      </td>
    );
  }

  return (
    <td
      className="px-0 py-0 border-r border-gray-100 min-w-[68px]"
      onClick={() => {
        if (!editing) {
          setDraft(value ? yenToMillion(value) : "");
          setEditing(true);
          setTimeout(() => ref.current?.select(), 0);
        }
      }}
    >
      {editing ? (
        <input
          ref={ref}
          type="number"
          step="0.000001"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); commit(); } }}
          className="w-full text-right text-xs px-1 py-1 border-0 focus:outline-none focus:ring-1 focus:ring-blue-400 bg-blue-50"
          autoFocus
        />
      ) : (
        <div className="text-right text-xs px-1 py-1 cursor-text text-gray-700 hover:bg-gray-50">
          {fmtMil(value)}
        </div>
      )}
    </td>
  );
}

// ── メインコンポーネント ────────────────────────────────

export function ItemsClient({ budgets, departments, accounts, fiscalYearStartMonth }: Props) {
  const [budgetId,      setBudgetId]      = useState(budgets[0]?.id ?? "");
  const [deptFilter,    setDeptFilter]    = useState(ALL);
  const [vendorFilter,  setVendorFilter]  = useState("");
  const [assignedFilter,setAssignedFilter]= useState("");
  const [refFilter,     setRefFilter]     = useState("");

  const [apiData,   setApiData]   = useState<ApiResponse | null>(null);
  const [loading,   setLoading]   = useState(false);
  const [saving,    setSaving]    = useState(false);

  // インライン編集用のローカルアマウント overrides
  const [localAmounts, setLocalAmounts] = useState<Record<string, Record<string, number>>>({});
  const [dirty, setDirty]               = useState<Set<string>>(new Set());

  // モーダル
  const [modalOpen,  setModalOpen]  = useState(false);
  const [editTarget, setEditTarget] = useState<BudgetItem | null>(null);

  // 展開行
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // ── データ取得 ──────────────────────────────────────

  const loadItems = useCallback(async () => {
    if (!budgetId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (deptFilter    !== ALL) params.set("departmentId", deptFilter);
      if (vendorFilter)           params.set("vendor",       vendorFilter);
      if (assignedFilter)         params.set("assignedTo",   assignedFilter);
      if (refFilter)              params.set("refNumber",    refFilter);

      const res = await fetch(`/api/budgets/${budgetId}/items?${params}`);
      if (!res.ok) throw new Error("取得失敗");
      const data: ApiResponse = await res.json();
      setApiData(data);
      setLocalAmounts({});
      setDirty(new Set());
    } finally {
      setLoading(false);
    }
  }, [budgetId, deptFilter, vendorFilter, assignedFilter, refFilter]);

  useEffect(() => { loadItems(); }, [loadItems]);

  // ── ローカル金額更新 ────────────────────────────────

  const handleAmountChange = (itemId: string, ym: string, yen: number) => {
    setLocalAmounts((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? {}), [ym]: yen },
    }));
    setDirty((prev) => new Set([...prev, itemId]));
  };

  const getAmount = (item: BudgetItem, ym: string): number =>
    localAmounts[item.id]?.[ym] ?? item.monthAmounts[ym] ?? 0;

  const getItemMonths = (item: BudgetItem): Record<string, number> => {
    const base = { ...item.monthAmounts };
    if (localAmounts[item.id]) Object.assign(base, localAmounts[item.id]);
    return base;
  };

  // ── 保存 ─────────────────────────────────────────────

  const saveAll = async () => {
    if (!dirty.size) return;
    setSaving(true);
    try {
      const targets = [...dirty];
      await Promise.all(
        targets.map(async (itemId) => {
          const item = apiData!.items.find((i) => i.id === itemId);
          if (!item) return;
          const months: Record<string, number> = {
            ...item.monthAmounts,
            ...(localAmounts[itemId] ?? {}),
          };
          await fetch(`/api/budgets/${budgetId}/items/${itemId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ months }),
          });
        })
      );
      await loadItems();
    } finally {
      setSaving(false);
    }
  };

  // ── 削除 ─────────────────────────────────────────────

  const deleteItem = async (itemId: string) => {
    if (!confirm("この案件を削除しますか？")) return;
    await fetch(`/api/budgets/${budgetId}/items/${itemId}`, { method: "DELETE" });
    await loadItems();
  };

  // ── モーダル保存（新規/更新） ─────────────────────────

  const handleModalSave = async (form: ItemFormData) => {
    const months: Record<string, number> = {};
    for (const [ym, v] of Object.entries(form.months)) {
      const yen = parseMillion(v);
      if (yen !== 0) months[ym] = yen;
    }
    const body = { ...form, months };

    if (editTarget) {
      await fetch(`/api/budgets/${budgetId}/items/${editTarget.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } else {
      await fetch(`/api/budgets/${budgetId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    }
    await loadItems();
  };

  // ── 表示データ ───────────────────────────────────────

  const fiscalMonths  = apiData?.fiscalMonths ?? [];
  const items         = apiData?.items        ?? [];
  const snapshotAct   = apiData?.snapshotActuals  ?? {};
  const prevBudgetAmt = apiData?.prevBudgetAmounts ?? {};
  const budget        = apiData?.budget;
  const prevBudget    = apiData?.prevBudget;
  const isReadOnly    = budget?.status === "ARCHIVED";

  const { h1, h2 } = fiscalHalves(fiscalMonths);
  const [q1, q2, q3, q4] = fiscalQuarters(fiscalMonths);

  // accountId+deptId でグルーピング
  const groups = useMemo(() => {
    const map = new Map<string, BudgetItem[]>();
    for (const item of items) {
      const key = `${item.departmentId}|${item.accountId}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return map;
  }, [items]);

  // 比較データ（月次アクセス用）
  const getActual = (accountId: string, departmentId: string, ym: string): number =>
    snapshotAct[accountId]?.[departmentId]?.[ym] ?? 0;

  const getPrev = (accountId: string, departmentId: string, ym: string): number =>
    prevBudgetAmt[accountId]?.[departmentId]?.[ym] ?? 0;

  // ── 列幅設定 ────────────────────────────────────────

  const COL_ACCOUNT  = 160;
  const COL_DESC     = 190;
  const COL_MONTH    = 72;
  const COL_AGG      = 82;
  const COL_DIFF     = 82;
  const COL_ACT      = 80;

  const totalWidth = COL_ACCOUNT + COL_DESC
    + fiscalMonths.length * COL_MONTH
    + COL_AGG * 3        // 年/H1/H2
    + COL_DIFF * 2       // 予算差異/前回差異
    + COL_ACT            // 操作
    + 16;                // padding

  // ── レンダリング ────────────────────────────────────

  if (!budgets.length) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-6 text-center text-sm text-amber-700">
        予算が登録されていません。まず「予算一覧」から予算を発番してください。
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── フィルターバー ────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap gap-3 items-end">
          {/* バージョン */}
          <div className="space-y-1">
            <p className="text-[10px] text-gray-500 font-medium">バージョン</p>
            <Select value={budgetId} onValueChange={(v) => { setBudgetId(v); setDeptFilter(ALL); }}>
              <SelectTrigger className="w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {budgets.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    <span className="flex items-center gap-2">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${STATUS_COLOR[b.status]}`}>
                        {STATUS_LABEL[b.status]}
                      </span>
                      {b.budgetNumber}（{b.versionLabel}）FY{b.fiscalYear}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 部門 */}
          <div className="space-y-1">
            <p className="text-[10px] text-gray-500 font-medium">部門</p>
            <Select value={deptFilter} onValueChange={setDeptFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>全部門</SelectItem>
                {departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* テキストフィルター */}
          <div className="space-y-1">
            <p className="text-[10px] text-gray-500 font-medium">取引先</p>
            <Input value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)}
              placeholder="取引先で絞込" className="w-36 h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <p className="text-[10px] text-gray-500 font-medium">予算担当者</p>
            <Input value={assignedFilter} onChange={(e) => setAssignedFilter(e.target.value)}
              placeholder="担当者で絞込" className="w-32 h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <p className="text-[10px] text-gray-500 font-medium">稟議番号</p>
            <Input value={refFilter} onChange={(e) => setRefFilter(e.target.value)}
              placeholder="稟議番号で絞込" className="w-32 h-9 text-xs" />
          </div>

          <div className="flex-1" />

          {/* アクション */}
          {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-400 self-center" />}
          {dirty.size > 0 && !isReadOnly && (
            <Button onClick={saveAll} disabled={saving} size="sm" className="h-9">
              {saving ? "保存中..." : `保存（${dirty.size}件変更）`}
            </Button>
          )}
          {!isReadOnly && (
            <Button
              size="sm"
              variant="outline"
              className="h-9 gap-1"
              onClick={() => { setEditTarget(null); setModalOpen(true); }}
            >
              <Plus className="h-3.5 w-3.5" /> 案件追加
            </Button>
          )}
        </div>

        {/* ステータス情報 */}
        {budget && (
          <div className="flex items-center gap-4 text-xs text-gray-500 border-t border-gray-100 pt-2">
            <span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium mr-1 ${STATUS_COLOR[budget.status]}`}>
                {STATUS_LABEL[budget.status]}
              </span>
              {budget.budgetNumber}（{budget.versionLabel}）FY{budget.fiscalYear}
            </span>
            <span>件数: <strong>{items.length}</strong> 件</span>
            {prevBudget && (
              <span className="text-gray-400">
                比較前回: {prevBudget.budgetNumber}（{prevBudget.versionLabel}）
              </span>
            )}
            {isReadOnly && (
              <span className="text-orange-600 font-medium">※ 保管済みのため閲覧のみ</span>
            )}
          </div>
        )}
      </div>

      {/* ── テーブル ───────────────────────────────────── */}
      {items.length === 0 && !loading ? (
        <div className="bg-gray-50 border border-gray-200 rounded-lg py-12 text-center text-sm text-gray-400">
          {isReadOnly ? "案件が登録されていません。" : "案件がありません。「案件追加」から入力してください。"}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table
            className="text-xs border-collapse"
            style={{ minWidth: `${totalWidth}px` }}
          >
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {/* 固定列ヘッダー */}
                <th
                  className="sticky left-0 z-20 bg-gray-50 text-left px-2 py-2 font-medium text-gray-500 border-r border-gray-200"
                  style={{ minWidth: COL_ACCOUNT, width: COL_ACCOUNT }}
                >
                  科目
                </th>
                <th
                  className="sticky z-20 bg-gray-50 text-left px-2 py-2 font-medium text-gray-500 border-r border-gray-200"
                  style={{ left: COL_ACCOUNT, minWidth: COL_DESC, width: COL_DESC }}
                >
                  案件内容
                </th>
                {/* 月次列 */}
                {fiscalMonths.map((ym) => (
                  <th key={ym} className="px-1 py-2 text-center font-medium text-gray-500 border-r border-gray-100 whitespace-nowrap"
                    style={{ minWidth: COL_MONTH }}>
                    {monthLabel(ym)}
                  </th>
                ))}
                {/* 集計列 */}
                <th className="px-1 py-2 text-center font-medium text-gray-600 border-r border-gray-200 whitespace-nowrap" style={{ minWidth: COL_AGG }}>年合計</th>
                <th className="px-1 py-2 text-center font-medium text-gray-500 border-r border-gray-100 whitespace-nowrap" style={{ minWidth: COL_AGG }}>上期</th>
                <th className="px-1 py-2 text-center font-medium text-gray-500 border-r border-gray-200 whitespace-nowrap" style={{ minWidth: COL_AGG }}>下期</th>
                {/* 比較列 */}
                <th className="px-1 py-2 text-center font-medium text-green-700 border-r border-gray-200 whitespace-nowrap" style={{ minWidth: COL_DIFF }}>予算差異</th>
                <th className="px-1 py-2 text-center font-medium text-blue-600 border-r border-gray-200 whitespace-nowrap" style={{ minWidth: COL_DIFF }}>前回差異</th>
                {/* 操作 */}
                <th className="px-1 py-2 text-center font-medium text-gray-400 whitespace-nowrap" style={{ minWidth: COL_ACT }}>操作</th>
              </tr>
              {/* Q行 */}
              <tr className="bg-gray-50 border-b border-gray-100 text-[10px] text-gray-400">
                <th className="sticky left-0 z-20 bg-gray-50 border-r border-gray-200" style={{ minWidth: COL_ACCOUNT }}></th>
                <th className="sticky z-20 bg-gray-50 border-r border-gray-200" style={{ left: COL_ACCOUNT, minWidth: COL_DESC }}></th>
                {fiscalMonths.map((ym, i) => (
                  <th key={ym} className="text-center border-r border-gray-100 py-0.5" style={{ minWidth: COL_MONTH }}>
                    Q{Math.floor(i / 3) + 1}
                  </th>
                ))}
                <th className="border-r border-gray-200"></th>
                <th className="text-center border-r border-gray-100 py-0.5">Q1+Q2</th>
                <th className="text-center border-r border-gray-200 py-0.5">Q3+Q4</th>
                <th className="border-r border-gray-200 text-center py-0.5">vs実績</th>
                <th className="border-r border-gray-200 text-center py-0.5">vs前回</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              {[...groups.entries()].map(([key, groupItems]) => {
                const first = groupItems[0];
                const { accountId, departmentId, accountCode, accountName, accountCategory, departmentName } = first;
                const isExpanded = expanded.has(key);

                // 当グループのアマウント合計（インライン編集反映）
                const groupMonthTotals: Record<string, number> = {};
                for (const ym of fiscalMonths) {
                  groupMonthTotals[ym] = groupItems.reduce((s, item) => s + getAmount(item, ym), 0);
                }
                const groupYearTotal = sumMonths(groupMonthTotals, fiscalMonths);
                const groupH1       = sumMonths(groupMonthTotals, h1);
                const groupH2       = sumMonths(groupMonthTotals, h2);

                // 比較データ（アカウント+部門単位）
                const actualByMonth: Record<string, number> = {};
                const prevByMonth:   Record<string, number> = {};
                for (const ym of fiscalMonths) {
                  actualByMonth[ym] = getActual(accountId, departmentId, ym);
                  prevByMonth[ym]   = getPrev(accountId, departmentId, ym);
                }
                const actualTotal  = sumMonths(actualByMonth, fiscalMonths);
                const prevTotal    = sumMonths(prevByMonth,   fiscalMonths);
                const varianceTot  = groupYearTotal - actualTotal;
                const prevDiffTot  = groupYearTotal - prevTotal;

                return [
                  // ── 科目グループヘッダー ─────────────────
                  <tr key={`hdr-${key}`} className="bg-blue-50/50 border-y border-blue-100">
                    <td
                      className="sticky left-0 z-10 bg-blue-50 px-2 py-1.5 font-semibold text-gray-700 border-r border-gray-200"
                      style={{ minWidth: COL_ACCOUNT }}
                    >
                      <button
                        className="flex items-center gap-1 w-full text-left"
                        onClick={() => setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key); else next.add(key);
                          return next;
                        })}
                      >
                        {isExpanded ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
                        <span className={`text-[9px] px-1 py-0.5 rounded mr-1 font-medium ${accountCategory === "REVENUE" ? "bg-blue-200 text-blue-800" : "bg-red-100 text-red-700"}`}>
                          {CATEGORY_LABEL[accountCategory]}
                        </span>
                        {accountCode} {accountName}
                      </button>
                    </td>
                    <td
                      className="sticky z-10 bg-blue-50 px-2 py-1.5 text-gray-400 text-[10px] border-r border-gray-200"
                      style={{ left: COL_ACCOUNT, minWidth: COL_DESC }}
                    >
                      {departmentName} · {groupItems.length}件
                    </td>
                    {/* 月次合計 */}
                    {fiscalMonths.map((ym) => (
                      <td key={ym} className="px-1 py-1.5 text-right font-medium text-gray-700 border-r border-gray-100 whitespace-nowrap">
                        {fmtMil(groupMonthTotals[ym])}
                      </td>
                    ))}
                    {/* 集計 */}
                    <td className="px-1 py-1.5 text-right font-semibold text-gray-800 border-r border-gray-200">{fmtMil(groupYearTotal)}</td>
                    <td className="px-1 py-1.5 text-right text-gray-600 border-r border-gray-100">{fmtMil(groupH1)}</td>
                    <td className="px-1 py-1.5 text-right text-gray-600 border-r border-gray-200">{fmtMil(groupH2)}</td>
                    {/* 予算差異 */}
                    <td className={`px-1 py-1.5 text-right font-medium border-r border-gray-200 ${varianceTot >= 0 ? "text-green-700" : "text-red-600"}`}>
                      {actualTotal > 0 ? fmtMil(varianceTot) : <span className="text-gray-300">-</span>}
                    </td>
                    {/* 前回差異 */}
                    <td className={`px-1 py-1.5 text-right font-medium border-r border-gray-200 ${prevDiffTot >= 0 ? "text-blue-700" : "text-orange-600"}`}>
                      {prevTotal > 0 ? fmtMil(prevDiffTot) : <span className="text-gray-300">-</span>}
                    </td>
                    <td></td>
                  </tr>,

                  // ── 案件行（展開時） ─────────────────────
                  ...(isExpanded ? groupItems.map((item) => {
                    const months = getItemMonths(item);
                    const yearTotal = sumMonths(months, fiscalMonths);
                    const itemH1    = sumMonths(months, h1);
                    const itemH2    = sumMonths(months, h2);
                    const itemQ1    = sumMonths(months, q1);
                    const itemQ2    = sumMonths(months, q2);
                    const itemQ3    = sumMonths(months, q3);
                    const itemQ4    = sumMonths(months, q4);

                    return (
                      <tr key={item.id} className="border-b border-gray-100 hover:bg-gray-50/50">
                        {/* 科目（インデント） */}
                        <td
                          className="sticky left-0 z-10 bg-white hover:bg-gray-50 px-2 py-1 border-r border-gray-200"
                          style={{ minWidth: COL_ACCOUNT }}
                        >
                          <div className="pl-5 space-y-0.5">
                            {item.vendor && (
                              <p className="text-[10px] text-gray-400 truncate">{item.vendor}</p>
                            )}
                            {item.approvalRefs.length > 0 && (
                              <div className="flex gap-1 flex-wrap">
                                {item.approvalRefs.map((r, i) => (
                                  <span key={i} className="inline-flex items-center gap-0.5">
                                    <span className="text-[9px] bg-gray-100 text-gray-600 px-1 py-0.5 rounded">{r.refNumber}</span>
                                    {r.url && (
                                      <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-600">
                                        <ExternalLink className="h-2.5 w-2.5" />
                                      </a>
                                    )}
                                  </span>
                                ))}
                              </div>
                            )}
                            {item.assignedTo && (
                              <p className="text-[9px] text-gray-400">{item.assignedTo}</p>
                            )}
                          </div>
                        </td>
                        {/* 案件内容 */}
                        <td
                          className="sticky z-10 bg-white hover:bg-gray-50 px-2 py-1 border-r border-gray-200"
                          style={{ left: COL_ACCOUNT, minWidth: COL_DESC }}
                        >
                          <p className="truncate text-gray-700">{item.description ?? ""}</p>
                          {(item.note1 || item.note2) && (
                            <p className="text-[9px] text-gray-400 truncate mt-0.5">
                              {[item.note1, item.note2].filter(Boolean).join(" / ")}
                            </p>
                          )}
                        </td>
                        {/* 月次金額セル */}
                        {fiscalMonths.map((ym) => (
                          <AmountCell
                            key={ym}
                            value={getAmount(item, ym)}
                            onChange={(v) => handleAmountChange(item.id, ym, v)}
                            readOnly={isReadOnly}
                          />
                        ))}
                        {/* 集計 */}
                        <td className="px-1 py-1 text-right font-semibold text-gray-700 border-r border-gray-200 whitespace-nowrap">{fmtMil(yearTotal)}</td>
                        <td className="px-1 py-1 text-right text-gray-500 border-r border-gray-100 whitespace-nowrap">{fmtMil(itemH1)}</td>
                        <td className="px-1 py-1 text-right text-gray-500 border-r border-gray-200 whitespace-nowrap">{fmtMil(itemH2)}</td>
                        {/* Q差異（行レベルは空） */}
                        <td className="px-1 py-1 text-right text-[10px] text-gray-300 border-r border-gray-200">
                          Q{itemQ1 ? fmtMil(itemQ1) : ""}{itemQ2 ? `/Q${itemQ2}` : ""}
                        </td>
                        <td className="px-1 py-1 border-r border-gray-200"></td>
                        {/* 操作 */}
                        <td className="px-1 py-1 text-center whitespace-nowrap">
                          {!isReadOnly && (
                            <span className="flex justify-center gap-1">
                              <button
                                onClick={() => { setEditTarget(item); setModalOpen(true); }}
                                className="p-1 text-gray-400 hover:text-blue-600"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => deleteItem(item.id)}
                                className="p-1 text-gray-400 hover:text-red-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  }) : []),

                  // ── 実績比較行（展開時） ─────────────────
                  ...(isExpanded && actualTotal > 0 ? [
                    <tr key={`act-${key}`} className="bg-gray-50 border-b border-gray-100 text-[10px]">
                      <td className="sticky left-0 z-10 bg-gray-50 px-2 py-1 text-gray-400 border-r border-gray-200 pl-6" style={{ minWidth: COL_ACCOUNT }}>
                        実績（最新締め）
                      </td>
                      <td className="sticky z-10 bg-gray-50 border-r border-gray-200" style={{ left: COL_ACCOUNT, minWidth: COL_DESC }}></td>
                      {fiscalMonths.map((ym) => {
                        const act = getActual(accountId, departmentId, ym);
                        return (
                          <td key={ym} className="px-1 py-1 text-right text-gray-500 border-r border-gray-100 whitespace-nowrap">
                            {act > 0 ? fmtMil(act) : <span className="text-gray-200">-</span>}
                          </td>
                        );
                      })}
                      <td className="px-1 py-1 text-right text-gray-600 font-medium border-r border-gray-200">{fmtMil(actualTotal)}</td>
                      <td className="border-r border-gray-100"></td>
                      <td className="border-r border-gray-200"></td>
                      <td className={`px-1 py-1 text-right font-medium border-r border-gray-200 ${varianceTot >= 0 ? "text-green-700" : "text-red-600"}`}>{fmtMil(varianceTot)}</td>
                      <td className="border-r border-gray-200"></td>
                      <td></td>
                    </tr>,
                  ] : []),

                  // ── 前回予算比較行（展開時） ─────────────
                  ...(isExpanded && prevTotal > 0 ? [
                    <tr key={`prev-${key}`} className="bg-blue-50/30 border-b border-gray-100 text-[10px]">
                      <td className="sticky left-0 z-10 bg-blue-50/30 px-2 py-1 text-gray-400 border-r border-gray-200 pl-6" style={{ minWidth: COL_ACCOUNT }}>
                        前回予算（{prevBudget?.budgetNumber}）
                      </td>
                      <td className="sticky z-10 bg-blue-50/30 border-r border-gray-200" style={{ left: COL_ACCOUNT, minWidth: COL_DESC }}></td>
                      {fiscalMonths.map((ym) => {
                        const p = getPrev(accountId, departmentId, ym);
                        return (
                          <td key={ym} className="px-1 py-1 text-right text-blue-600 border-r border-gray-100 whitespace-nowrap">
                            {p > 0 ? fmtMil(p) : <span className="text-gray-200">-</span>}
                          </td>
                        );
                      })}
                      <td className="px-1 py-1 text-right text-blue-600 font-medium border-r border-gray-200">{fmtMil(prevTotal)}</td>
                      <td className="border-r border-gray-100"></td>
                      <td className="border-r border-gray-200"></td>
                      <td className="border-r border-gray-200"></td>
                      <td className={`px-1 py-1 text-right font-medium border-r border-gray-200 ${prevDiffTot >= 0 ? "text-blue-700" : "text-orange-600"}`}>{fmtMil(prevDiffTot)}</td>
                      <td></td>
                    </tr>,
                  ] : []),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[10px] text-gray-400">
        ※ グループ行クリックで案件一覧を展開。月次セルをクリックして百万円単位で入力。
        予算差異 = 予算 − 実績（プラス = 節約）。前回差異 = 今回 − 前回予算。
      </p>

      {/* ── モーダル ──────────────────────────────────── */}
      <ItemModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleModalSave}
        item={editTarget}
        departments={departments}
        accounts={accounts}
        fiscalMonths={fiscalMonths.length ? fiscalMonths : (() => {
          const { getFiscalMonths } = require("@/lib/fiscal-months");
          return getFiscalMonths(new Date().getFullYear(), fiscalYearStartMonth);
        })()}
      />
    </div>
  );
}
