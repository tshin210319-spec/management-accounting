"use client";

import { useState, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { getFiscalMonths, formatYearMonth } from "@/lib/fiscal-months";
import { Save, Loader2 } from "lucide-react";

interface Department { id: string; code: string; name: string; parentId: string | null }
interface Account    { id: string; code: string; name: string; parentId: string | null; category: string }
interface BudgetDetail { departmentId: string; accountId: string; yearMonth: string; amount: string | number }
interface FiscalYear  { year: number; startDate: string | Date }
interface Budget { id: string; status: string; details: BudgetDetail[] }

type CellKey = string; // `${departmentId}__${accountId}__${yearMonth}`
type CellMap = Map<CellKey, number>;

function cellKey(deptId: string, accId: string, ym: string): CellKey {
  return `${deptId}__${accId}__${ym}`;
}

export function BudgetMatrixClient({
  budget,
  departments,
  accounts,
  fiscalYear,
  canEdit,
}: {
  budget: Budget;
  departments: Department[];
  accounts: Account[];
  fiscalYear: FiscalYear;
  canEdit: boolean;
  userId: string;
}) {
  const months = getFiscalMonths(fiscalYear.year, 4);

  // 初期データをCellMapに変換
  const initCells = (): CellMap => {
    const map: CellMap = new Map();
    budget.details.forEach((d) => {
      const amt = typeof d.amount === "string" ? parseFloat(d.amount) : d.amount;
      if (amt !== 0) map.set(cellKey(d.departmentId, d.accountId, d.yearMonth), amt);
    });
    return map;
  };

  const [cells, setCells] = useState<CellMap>(initCells);
  const [dirty, setDirty] = useState<Set<CellKey>>(new Set());
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [activeDeptId, setActiveDeptId] = useState<string>(departments[0]?.id ?? "");
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // 勘定科目を表示順に（親→子でグループ化）
  const rootAccounts = accounts.filter((a) => !a.parentId);
  const childAccounts = (parentId: string) => accounts.filter((a) => a.parentId === parentId);

  function getCellValue(deptId: string, accId: string, ym: string): number {
    return cells.get(cellKey(deptId, accId, ym)) ?? 0;
  }

  function getRowTotal(deptId: string, accId: string): number {
    return months.reduce((s, ym) => s + getCellValue(deptId, accId, ym), 0);
  }

  function getColTotal(deptId: string, ym: string): number {
    return accounts.reduce((s, a) => s + getCellValue(deptId, a.id, ym), 0);
  }

  function getGrandTotal(deptId: string): number {
    return months.reduce((s, ym) => s + getColTotal(deptId, ym), 0);
  }

  function handleCellChange(deptId: string, accId: string, ym: string, raw: string) {
    const key = cellKey(deptId, accId, ym);
    const val = raw === "" ? 0 : parseFloat(raw.replace(/,/g, "")) || 0;
    setCells((prev) => {
      const next = new Map(prev);
      if (val === 0) next.delete(key); else next.set(key, val);
      return next;
    });
    setDirty((prev) => new Set(prev).add(key));
  }

  // Tab/Enter で次のセルへ移動
  function handleKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    deptId: string,
    accId: string,
    ymIdx: number
  ) {
    if (e.key === "Tab" || e.key === "Enter") {
      e.preventDefault();
      const nextYmIdx = ymIdx + 1;
      if (nextYmIdx < months.length) {
        const nextKey = `${deptId}__${accId}__${months[nextYmIdx]}`;
        inputRefs.current.get(nextKey)?.focus();
      }
    }
  }

  const handleSave = useCallback(async () => {
    if (dirty.size === 0) return;
    setSaving(true);

    const items = Array.from(dirty).map((key) => {
      const [deptId, accId, ym] = key.split("__");
      return { departmentId: deptId, accountId: accId, yearMonth: ym, amount: cells.get(key) ?? 0 };
    });

    const res = await fetch(`/api/budgets/${budget.id}/details`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });

    setSaving(false);
    if (res.ok) {
      setDirty(new Set());
      setSavedAt(new Date());
    }
  }, [dirty, cells, budget.id]);

  const fmtNum = (n: number) => n === 0 ? "" : n.toLocaleString("ja-JP");

  if (departments.length === 0) {
    return <p className="text-gray-500 text-sm">表示できる部門がありません。</p>;
  }

  const activeDept = departments.find((d) => d.id === activeDeptId) ?? departments[0];

  return (
    <div className="space-y-4">
      {/* 部門タブ */}
      <div className="flex items-center gap-2 flex-wrap">
        {departments.map((d) => (
          <button
            key={d.id}
            onClick={() => setActiveDeptId(d.id)}
            className={`px-3 py-1.5 text-sm rounded-md border transition-colors ${
              activeDeptId === d.id
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
            }`}
          >
            {d.name}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-3">
          {savedAt && !dirty.size && (
            <span className="text-xs text-gray-400">
              保存済み {savedAt.toLocaleTimeString("ja-JP")}
            </span>
          )}
          {dirty.size > 0 && (
            <span className="text-xs text-amber-600">{dirty.size} セル未保存</span>
          )}
          {canEdit && (
            <Button onClick={handleSave} disabled={saving || dirty.size === 0} size="sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              保存
            </Button>
          )}
        </div>
      </div>

      {/* マトリクス */}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="text-xs border-collapse w-full">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="sticky left-0 z-10 bg-gray-50 text-left px-3 py-2 font-medium text-gray-500 min-w-[180px] border-r border-gray-200">
                勘定科目
              </th>
              {months.map((ym) => (
                <th key={ym} className="px-2 py-2 text-right font-medium text-gray-500 min-w-[90px] border-r border-gray-100">
                  {formatYearMonth(ym)}
                </th>
              ))}
              <th className="px-2 py-2 text-right font-medium text-gray-600 min-w-[100px] bg-gray-100">
                年計
              </th>
            </tr>
          </thead>
          <tbody>
            {rootAccounts.map((rootAcc) => {
              const children = childAccounts(rootAcc.id);
              return [
                // 親行（集計行）
                <tr key={rootAcc.id} className="bg-blue-50/50 border-b border-gray-200">
                  <td className="sticky left-0 z-10 bg-blue-50/50 px-3 py-2 font-semibold text-gray-700 border-r border-gray-200">
                    {rootAcc.code} {rootAcc.name}
                  </td>
                  {months.map((ym) => {
                    const v = children.length > 0
                      ? children.reduce((s, c) => s + getCellValue(activeDept.id, c.id, ym), 0)
                      : getCellValue(activeDept.id, rootAcc.id, ym);
                    return (
                      <td key={ym} className="px-2 py-2 text-right font-medium text-gray-700 border-r border-gray-100">
                        {v !== 0 ? v.toLocaleString("ja-JP") : <span className="text-gray-300">-</span>}
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 text-right font-semibold text-gray-700 bg-blue-50">
                    {(() => {
                      const accs = children.length > 0 ? children : [rootAcc];
                      const t = accs.reduce((s, a) => s + getRowTotal(activeDept.id, a.id), 0);
                      return t !== 0 ? t.toLocaleString("ja-JP") : <span className="text-gray-300">-</span>;
                    })()}
                  </td>
                </tr>,
                // 子行（入力行）
                ...children.map((acc) => (
                  <tr key={acc.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="sticky left-0 z-10 bg-white hover:bg-gray-50 px-3 py-1.5 text-gray-600 border-r border-gray-200 pl-6">
                      {acc.code} {acc.name}
                    </td>
                    {months.map((ym, ymIdx) => {
                      const key = cellKey(activeDept.id, acc.id, ym);
                      const val = cells.get(key) ?? 0;
                      const isDirtyCell = dirty.has(key);
                      return (
                        <td key={ym} className={`px-1 py-1 border-r border-gray-100 ${isDirtyCell ? "bg-amber-50" : ""}`}>
                          {canEdit ? (
                            <input
                              ref={(el) => { if (el) inputRefs.current.set(key, el); }}
                              type="text"
                              inputMode="numeric"
                              defaultValue={val !== 0 ? val.toLocaleString("ja-JP") : ""}
                              onFocus={(e) => e.target.select()}
                              onBlur={(e) => handleCellChange(activeDept.id, acc.id, ym, e.target.value)}
                              onKeyDown={(e) => handleKeyDown(e, activeDept.id, acc.id, ymIdx)}
                              className="w-full text-right px-1 py-0.5 rounded text-xs bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                              placeholder="0"
                            />
                          ) : (
                            <span className="block text-right px-1 py-0.5 text-gray-700">
                              {fmtNum(val)}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-2 py-1.5 text-right text-gray-700 font-medium bg-gray-50">
                      {fmtNum(getRowTotal(activeDept.id, acc.id))}
                    </td>
                  </tr>
                )),
                // 子なし科目は直接入力
                ...(children.length === 0
                  ? [
                    <tr key={`${rootAcc.id}-input`} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="sticky left-0 z-10 bg-white hover:bg-gray-50 px-3 py-1.5 text-gray-600 border-r border-gray-200 pl-6">
                        （直接入力）
                      </td>
                      {months.map((ym, ymIdx) => {
                        const key = cellKey(activeDept.id, rootAcc.id, ym);
                        const val = cells.get(key) ?? 0;
                        return (
                          <td key={ym} className={`px-1 py-1 border-r border-gray-100 ${dirty.has(key) ? "bg-amber-50" : ""}`}>
                            {canEdit ? (
                              <input
                                ref={(el) => { if (el) inputRefs.current.set(key, el); }}
                                type="text"
                                inputMode="numeric"
                                defaultValue={val !== 0 ? val.toLocaleString("ja-JP") : ""}
                                onFocus={(e) => e.target.select()}
                                onBlur={(e) => handleCellChange(activeDept.id, rootAcc.id, ym, e.target.value)}
                                onKeyDown={(e) => handleKeyDown(e, activeDept.id, rootAcc.id, ymIdx)}
                                className="w-full text-right px-1 py-0.5 rounded text-xs bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                                placeholder="0"
                              />
                            ) : (
                              <span className="block text-right px-1 py-0.5 text-gray-700">
                                {fmtNum(val)}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 py-1.5 text-right text-gray-700 font-medium bg-gray-50">
                        {fmtNum(getRowTotal(activeDept.id, rootAcc.id))}
                      </td>
                    </tr>,
                  ]
                  : []),
              ];
            })}

            {/* 合計行 */}
            <tr className="bg-gray-100 border-t-2 border-gray-300 font-semibold">
              <td className="sticky left-0 z-10 bg-gray-100 px-3 py-2 text-gray-800 border-r border-gray-200">
                合計
              </td>
              {months.map((ym) => (
                <td key={ym} className="px-2 py-2 text-right text-gray-800 border-r border-gray-200">
                  {fmtNum(getColTotal(activeDept.id, ym))}
                </td>
              ))}
              <td className="px-2 py-2 text-right text-gray-900 font-bold bg-gray-200">
                {fmtNum(getGrandTotal(activeDept.id))}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-400">
        ※ 金額はすべて千円単位。Tab / Enter で右のセルへ移動。変更後「保存」を押してください。
      </p>
    </div>
  );
}
