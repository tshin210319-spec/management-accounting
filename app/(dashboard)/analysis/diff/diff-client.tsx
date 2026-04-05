"use client";

import { useState, useEffect } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatYearMonth } from "@/lib/fiscal-months";
import { ArrowUp, ArrowDown, Minus, Loader2 } from "lucide-react";

interface Department { id: string; code: string; name: string }

type DiffRow = {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountCategory: string;
  parentId: string | null;
  budgetAmount: number;
  actualAmount: number;
  forecastAmount: number;
  prevBudgetAmount: number | null;
  prevActualAmount: number | null;
  prevForecastAmount: number | null;
  budgetDiff: number | null;
  actualDiff: number | null;
  forecastDiff: number | null;
};

const CATEGORY_LABEL: Record<string, string> = {
  REVENUE: "収益", EXPENSE: "費用", ASSET: "資産", LIABILITY: "負債",
};
const CATEGORY_COLOR: Record<string, string> = {
  REVENUE: "text-blue-700 bg-blue-50",
  EXPENSE: "text-red-700 bg-red-50",
  ASSET:   "text-green-700 bg-green-50",
  LIABILITY: "text-orange-700 bg-orange-50",
};

const ALL_DEPT = "__all__";

function DiffCell({ current, prev, diff }: { current: number; prev: number | null; diff: number | null }) {
  const fmt = (n: number | null) => n == null ? "-" : n.toLocaleString("ja-JP");
  const diffClass = diff == null ? "text-gray-300" : diff > 0 ? "text-blue-600" : diff < 0 ? "text-red-600" : "text-gray-400";
  const Icon = diff == null || diff === 0 ? Minus : diff > 0 ? ArrowUp : ArrowDown;

  return (
    <td className="px-2 py-2 border-r border-gray-100">
      <div className="text-right space-y-0.5">
        <div className="text-gray-700">{fmt(current)}</div>
        <div className="text-gray-400 text-[10px]">{prev == null ? "（前月なし）" : fmt(prev)}</div>
        <div className={`flex items-center justify-end gap-0.5 font-medium text-xs ${diffClass}`}>
          <Icon className="h-3 w-3" />
          {diff != null && diff !== 0 ? fmt(Math.abs(diff)) : "-"}
        </div>
      </div>
    </td>
  );
}

export function DiffClient({
  departments,
  closedMonths,
}: {
  departments: Department[];
  closedMonths: string[];
}) {
  const [yearMonth, setYearMonth] = useState(closedMonths[0] ?? "");
  const [deptId, setDeptId]       = useState(ALL_DEPT);
  const [data, setData]           = useState<{
    prevYearMonth: string;
    hasPrev: boolean;
    rows: DiffRow[];
  } | null>(null);
  const [loading, setLoading]     = useState(false);
  const [err, setErr]             = useState("");

  useEffect(() => {
    if (!yearMonth) return;
    setLoading(true);
    setErr("");
    const params = new URLSearchParams({ yearMonth });
    if (deptId !== ALL_DEPT) params.set("departmentId", deptId);

    fetch(`/api/analysis/diff?${params}`)
      .then(async (r) => {
        if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
        return r.json();
      })
      .then(setData)
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [yearMonth, deptId]);

  const rootRows = data?.rows.filter((r) => !r.parentId) ?? [];
  const childRows = (parentId: string) => data?.rows.filter((r) => r.parentId === parentId) ?? [];

  if (!closedMonths.length) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-6 text-center text-sm text-amber-700">
        締め済みの月がありません。月次締め処理を実行してからご利用ください。
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* コントロール */}
      <div className="flex items-center gap-3 flex-wrap">
        <Select value={yearMonth} onValueChange={setYearMonth}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {closedMonths.map((m) => (
              <SelectItem key={m} value={m}>{m}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={deptId} onValueChange={setDeptId}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_DEPT}>全部門合計</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
      </div>

      {err && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">{err}</div>
      )}

      {data && !data.hasPrev && (
        <div className="bg-amber-50 border border-amber-200 text-amber-700 rounded-lg px-4 py-3 text-sm">
          前月（{data.prevYearMonth}）のスナップショットがないため差異は表示できません。
        </div>
      )}

      {data && (
        <>
          {/* ヘッダー説明 */}
          <div className="flex items-center gap-4 text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-4 py-2.5">
            <span>比較: <strong>{data.prevYearMonth}</strong> → <strong>{yearMonth}</strong></span>
            <span className="flex items-center gap-1"><ArrowUp className="h-3 w-3 text-blue-600" />増加（青）</span>
            <span className="flex items-center gap-1"><ArrowDown className="h-3 w-3 text-red-600" />減少（赤）</span>
            <span>各セル: 今月 / 前月 / 差異</span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="text-xs border-collapse w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="sticky left-0 z-10 bg-gray-50 text-left px-3 py-2.5 font-medium text-gray-500 min-w-[180px] border-r border-gray-200">
                    科目
                  </th>
                  <th className="px-2 py-2.5 text-center font-medium text-blue-600 min-w-[110px] border-r border-gray-200">
                    予算
                  </th>
                  <th className="px-2 py-2.5 text-center font-medium text-gray-600 min-w-[110px] border-r border-gray-200">
                    実績
                  </th>
                  <th className="px-2 py-2.5 text-center font-medium text-purple-600 min-w-[110px] border-r border-gray-200">
                    予測
                  </th>
                </tr>
              </thead>
              <tbody>
                {rootRows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-gray-400">データがありません</td>
                  </tr>
                )}
                {rootRows.map((root) => {
                  const children = childRows(root.accountId);
                  return [
                    <tr key={root.accountId} className="bg-blue-50/40 border-b border-gray-200">
                      <td className="sticky left-0 z-10 bg-blue-50/40 px-3 py-2 font-semibold text-gray-700 border-r border-gray-200">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded mr-2 font-medium ${CATEGORY_COLOR[root.accountCategory]}`}>
                          {CATEGORY_LABEL[root.accountCategory]}
                        </span>
                        {root.accountCode} {root.accountName}
                      </td>
                      <DiffCell current={root.budgetAmount}   prev={root.prevBudgetAmount}   diff={root.budgetDiff} />
                      <DiffCell current={root.actualAmount}   prev={root.prevActualAmount}   diff={root.actualDiff} />
                      <DiffCell current={root.forecastAmount} prev={root.prevForecastAmount} diff={root.forecastDiff} />
                    </tr>,
                    ...children.map((child) => (
                      <tr key={child.accountId} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="sticky left-0 z-10 bg-white hover:bg-gray-50 px-3 py-1.5 text-gray-600 pl-7 border-r border-gray-200">
                          {child.accountCode} {child.accountName}
                        </td>
                        <DiffCell current={child.budgetAmount}   prev={child.prevBudgetAmount}   diff={child.budgetDiff} />
                        <DiffCell current={child.actualAmount}   prev={child.prevActualAmount}   diff={child.actualDiff} />
                        <DiffCell current={child.forecastAmount} prev={child.prevForecastAmount} diff={child.forecastDiff} />
                      </tr>
                    )),
                  ];
                })}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-gray-400">
            ※ 差異 = 今月 - 前月。各セルは「今月 / 前月 / 差異」の順で表示。
          </p>
        </>
      )}
    </div>
  );
}
