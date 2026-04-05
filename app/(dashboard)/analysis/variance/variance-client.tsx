"use client";

import { useState, useEffect } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { formatYearMonth } from "@/lib/fiscal-months";
import { TrendingDown, TrendingUp, Loader2 } from "lucide-react";
import { PrintButton } from "@/components/ui/print-button";

interface Department { id: string; code: string; name: string }

type MonthData = {
  budgetAmount: number;
  actualAmount: number;
  forecastAmount: number;
  variance: number;
  forecastVariance: number;
};

interface AccountRow {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountCategory: string;
  parentId: string | null;
  byMonth: Record<string, MonthData>;
  cumulative: MonthData;
}

const CATEGORY_LABEL: Record<string, string> = {
  REVENUE: "収益", EXPENSE: "費用", ASSET: "資産", LIABILITY: "負債",
};
const CATEGORY_COLOR: Record<string, string> = {
  REVENUE: "text-blue-700", EXPENSE: "text-red-700", ASSET: "text-green-700", LIABILITY: "text-orange-700",
};

const ALL_DEPT = "__all__";

export function VarianceClient({
  departments, closedMonths, fiscalMonths,
}: {
  departments: Department[];
  closedMonths: string[];
  fiscalMonths: string[];
}) {
  const [deptId, setDeptId]       = useState(ALL_DEPT);
  const [viewMode, setViewMode]   = useState<"monthly" | "cumulative">("monthly");
  const [showCols, setShowCols]   = useState<("budget"|"actual"|"forecast"|"variance")[]>(["budget","actual","variance"]);
  const [rows, setRows]           = useState<AccountRow[]>([]);
  const [months, setMonths]       = useState<string[]>([]);
  const [loading, setLoading]     = useState(false);

  // 表示月：締め済みかつ会計年度内
  const displayMonths = fiscalMonths.filter((m) => closedMonths.includes(m));

  useEffect(() => {
    if (!displayMonths.length) return;
    setLoading(true);

    const params = new URLSearchParams();
    if (deptId !== ALL_DEPT) params.set("departmentId", deptId);
    displayMonths.forEach((m) => params.append("months", m));

    fetch(`/api/analysis/variance?${params}`)
      .then((r) => r.json())
      .then((data) => { setRows(data.rows ?? []); setMonths(data.months ?? []); })
      .finally(() => setLoading(false));
  }, [deptId, displayMonths.join(",")]);

  const fmtN = (n: number) => n === 0 ? "-" : n.toLocaleString("ja-JP");
  const varClass = (v: number) => v > 0 ? "text-green-700" : v < 0 ? "text-red-600" : "text-gray-400";

  function getData(row: AccountRow, ym: string): MonthData {
    if (viewMode === "monthly") return row.byMonth[ym] ?? { budgetAmount: 0, actualAmount: 0, forecastAmount: 0, variance: 0, forecastVariance: 0 };
    // 累計は渡されたymまでのbyMonthを合計
    const relevantMonths = months.filter((m) => m <= ym);
    return relevantMonths.reduce<MonthData>((acc, m) => {
      const d = row.byMonth[m];
      if (!d) return acc;
      return {
        budgetAmount:    acc.budgetAmount    + d.budgetAmount,
        actualAmount:    acc.actualAmount    + d.actualAmount,
        forecastAmount:  acc.forecastAmount  + d.forecastAmount,
        variance:        acc.variance        + d.variance,
        forecastVariance: acc.forecastVariance + d.forecastVariance,
      };
    }, { budgetAmount: 0, actualAmount: 0, forecastAmount: 0, variance: 0, forecastVariance: 0 });
  }

  const colCount = months.length * showCols.length + (viewMode === "cumulative" ? 0 : 1);

  const rootRows = rows.filter((r) => !r.parentId);
  const childRows = (parentId: string) => rows.filter((r) => r.parentId === parentId);

  function renderDataCells(row: AccountRow, ym: string) {
    const d = getData(row, ym);
    return showCols.map((col) => {
      if (col === "budget")   return <td key={`${ym}-b`} className="px-2 py-2 text-right text-blue-700">{fmtN(d.budgetAmount)}</td>;
      if (col === "actual")   return <td key={`${ym}-a`} className="px-2 py-2 text-right text-gray-700">{fmtN(d.actualAmount)}</td>;
      if (col === "forecast") return <td key={`${ym}-f`} className="px-2 py-2 text-right text-purple-700">{fmtN(d.forecastAmount)}</td>;
      if (col === "variance") return (
        <td key={`${ym}-v`} className={`px-2 py-2 text-right font-medium ${varClass(d.variance)}`}>
          <span className="flex items-center justify-end gap-0.5">
            {d.variance < 0 ? <TrendingDown className="h-3 w-3" /> : d.variance > 0 ? <TrendingUp className="h-3 w-3" /> : null}
            {fmtN(d.variance)}
          </span>
        </td>
      );
      return null;
    });
  }

  const toggleCol = (col: "budget"|"actual"|"forecast"|"variance") => {
    setShowCols((p) => p.includes(col) ? p.filter((c) => c !== col) : [...p, col]);
  };

  if (!displayMonths.length) {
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
        <Select value={deptId} onValueChange={setDeptId}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="部門を選択" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_DEPT}>全部門合計</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex gap-1 rounded-md border border-gray-200 p-0.5 bg-gray-50">
          {(["monthly","cumulative"] as const).map((m) => (
            <button key={m} onClick={() => setViewMode(m)}
              className={`px-3 py-1.5 text-xs rounded transition-colors ${viewMode === m ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>
              {m === "monthly" ? "月次" : "累計"}
            </button>
          ))}
        </div>

        <div className="flex gap-1">
          {(["budget","actual","forecast","variance"] as const).map((col) => {
            const labels = { budget:"予算", actual:"実績", forecast:"予測", variance:"差異" };
            const colors = { budget:"border-blue-300 text-blue-700 bg-blue-50", actual:"border-gray-300 text-gray-700", forecast:"border-purple-300 text-purple-700 bg-purple-50", variance:"border-green-300 text-green-700 bg-green-50" };
            return (
              <button key={col} onClick={() => toggleCol(col)}
                className={`px-2.5 py-1 text-xs rounded border transition-all ${
                  showCols.includes(col) ? colors[col] : "border-gray-200 text-gray-400 bg-white"}`}>
                {labels[col]}
              </button>
            );
          })}
        </div>

        {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
        <div className="flex-1" />
        <PrintButton label="PDF出力" />
      </div>

      {/* テーブル */}
      {rows.length === 0 && !loading ? (
        <div className="bg-gray-50 border border-gray-200 rounded-lg py-10 text-center text-sm text-gray-400">
          データがありません
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="text-xs border-collapse w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="sticky left-0 z-10 bg-gray-50 text-left px-3 py-2.5 font-medium text-gray-500 min-w-[180px] border-r border-gray-200">
                  科目
                </th>
                {months.map((ym) => (
                  <th key={ym} colSpan={showCols.length}
                    className="px-2 py-2 text-center font-medium text-gray-600 border-r border-gray-200">
                    {viewMode === "cumulative" ? `〜${formatYearMonth(ym)}累計` : formatYearMonth(ym)}
                  </th>
                ))}
              </tr>
              {showCols.length > 1 && (
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="sticky left-0 z-10 bg-gray-50 border-r border-gray-200" />
                  {months.map((ym) =>
                    showCols.map((col) => {
                      const labels = { budget:"予算", actual:"実績", forecast:"予測", variance:"差異" };
                      const cls = { budget:"text-blue-600", actual:"text-gray-500", forecast:"text-purple-600", variance:"text-green-700" };
                      return (
                        <th key={`${ym}-${col}`}
                          className={`px-2 py-1.5 text-right font-normal min-w-[80px] ${cls[col]} ${col === showCols[showCols.length-1] ? "border-r border-gray-200" : ""}`}>
                          {labels[col]}
                        </th>
                      );
                    })
                  )}
                </tr>
              )}
            </thead>
            <tbody>
              {rootRows.map((root) => {
                const children = childRows(root.accountId);
                return [
                  <tr key={root.accountId} className="bg-blue-50/40 border-b border-gray-200">
                    <td className="sticky left-0 z-10 bg-blue-50/40 px-3 py-2 font-semibold text-gray-700 border-r border-gray-200">
                      <span className={`text-xs mr-1.5 ${CATEGORY_COLOR[root.accountCategory]}`}>
                        [{CATEGORY_LABEL[root.accountCategory]}]
                      </span>
                      {root.accountCode} {root.accountName}
                    </td>
                    {months.map((ym) => renderDataCells(root, ym))}
                  </tr>,
                  ...children.map((child) => (
                    <tr key={child.accountId} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="sticky left-0 z-10 bg-white hover:bg-gray-50 px-3 py-1.5 text-gray-600 pl-7 border-r border-gray-200">
                        {child.accountCode} {child.accountName}
                      </td>
                      {months.map((ym) => renderDataCells(child, ym))}
                    </tr>
                  )),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-gray-400">※ 差異 = 予算 - 実績（プラスが予算超過、マイナスが未達）</p>
    </div>
  );
}
