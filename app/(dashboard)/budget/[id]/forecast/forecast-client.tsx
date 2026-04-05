"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { getFiscalMonths, formatYearMonth } from "@/lib/fiscal-months";
import { Save, Loader2 } from "lucide-react";

interface Department { id: string; code: string; name: string }
interface Account    { id: string; code: string; name: string; parentId: string | null; category: string }
interface BudgetDetail { departmentId: string; accountId: string; yearMonth: string; amount: string | number }
interface FiscalYear  { year: number }
interface Budget { id: string; details: BudgetDetail[] }

type CellMap = Map<string, number>;
function cellKey(deptId: string, accId: string, ym: string) { return `${deptId}__${accId}__${ym}`; }

export function ForecastClient({
  budget, departments, accounts, fiscalYear, canEdit,
}: {
  budget: Budget;
  departments: Department[];
  accounts: Account[];
  fiscalYear: FiscalYear;
  canEdit: boolean;
}) {
  const months = getFiscalMonths(fiscalYear.year, 4);
  const [activeDeptId, setActiveDeptId] = useState(departments[0]?.id ?? "");
  const [budgetCells, setBudgetCells] = useState<CellMap>(new Map());
  const [actualCells, setActualCells] = useState<CellMap>(new Map());
  const [forecastCells, setForecastCells] = useState<CellMap>(new Map());
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // 予算明細を初期化
  useEffect(() => {
    const map: CellMap = new Map();
    budget.details.forEach((d) => {
      const amt = typeof d.amount === "string" ? parseFloat(d.amount) : d.amount;
      if (amt) map.set(cellKey(d.departmentId, d.accountId, d.yearMonth), amt);
    });
    setBudgetCells(map);
  }, [budget.details]);

  // 実績・フォーキャストをAPIから取得
  useEffect(() => {
    if (!activeDeptId) return;

    Promise.all([
      fetch(`/api/analysis/three-way?budgetId=${budget.id}&departmentId=${activeDeptId}`).then(r => r.json()),
      fetch(`/api/forecasts?budgetId=${budget.id}&departmentId=${activeDeptId}`).then(r => r.json()),
    ]).then(([threeWay, forecasts]) => {
      const actMap: CellMap = new Map();
      const fcMap: CellMap = new Map();
      if (Array.isArray(threeWay)) {
        threeWay.forEach((row: { accountId: string; departmentId: string; yearMonth: string; actualAmount: number }) => {
          if (row.actualAmount) actMap.set(cellKey(row.departmentId, row.accountId, row.yearMonth), row.actualAmount);
        });
      }
      if (Array.isArray(forecasts)) {
        forecasts.forEach((f: { accountId: string; departmentId: string; yearMonth: string; amount: string | number }) => {
          const amt = typeof f.amount === "string" ? parseFloat(f.amount) : f.amount;
          if (amt) fcMap.set(cellKey(f.departmentId, f.accountId, f.yearMonth), amt);
        });
      }
      setActualCells(actMap);
      setForecastCells(fcMap);
      setDirty(new Set());
    });
  }, [activeDeptId, budget.id]);

  const rootAccounts = accounts.filter((a) => !a.parentId);
  const childAccounts = (parentId: string) => accounts.filter((a) => a.parentId === parentId);

  const getBudget   = (deptId: string, accId: string, ym: string) => budgetCells.get(cellKey(deptId, accId, ym)) ?? 0;
  const getActual   = (deptId: string, accId: string, ym: string) => actualCells.get(cellKey(deptId, accId, ym)) ?? 0;
  const getForecast = (deptId: string, accId: string, ym: string) => forecastCells.get(cellKey(deptId, accId, ym)) ?? 0;

  function handleForecastChange(deptId: string, accId: string, ym: string, raw: string) {
    const key = cellKey(deptId, accId, ym);
    const val = raw === "" ? 0 : parseFloat(raw.replace(/,/g, "")) || 0;
    setForecastCells((p) => { const n = new Map(p); val === 0 ? n.delete(key) : n.set(key, val); return n; });
    setDirty((p) => new Set(p).add(key));
  }

  const handleSave = useCallback(async () => {
    if (!dirty.size) return;
    setSaving(true);
    const items = Array.from(dirty).map((key) => {
      const [deptId, accId, ym] = key.split("__");
      return { departmentId: deptId, accountId: accId, yearMonth: ym, amount: forecastCells.get(key) ?? 0 };
    });
    const res = await fetch("/api/forecasts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ budgetId: budget.id, items }),
    });
    setSaving(false);
    if (res.ok) { setDirty(new Set()); setSavedAt(new Date()); }
  }, [dirty, forecastCells, budget.id]);

  const fmt = (n: number) => n === 0 ? "-" : n.toLocaleString("ja-JP");
  const varClass = (v: number) => v < 0 ? "text-red-600" : v > 0 ? "text-green-700" : "text-gray-400";

  if (!departments.length) return <p className="text-sm text-gray-500">表示できる部門がありません。</p>;

  const dept = departments.find((d) => d.id === activeDeptId) ?? departments[0];

  // 表示する科目（子が付いていても親は集計として扱う）
  const leafAccounts: Account[] = [];
  rootAccounts.forEach((r) => {
    const children = childAccounts(r.id);
    if (children.length > 0) leafAccounts.push(...children);
    else leafAccounts.push(r);
  });

  return (
    <div className="space-y-4">
      {/* 部門タブ */}
      <div className="flex items-center gap-2 flex-wrap">
        {departments.map((d) => (
          <button key={d.id} onClick={() => setActiveDeptId(d.id)}
            className={`px-3 py-1.5 text-sm rounded-md border transition-colors ${
              activeDeptId === d.id ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
            }`}>
            {d.name}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-3">
          {savedAt && !dirty.size && <span className="text-xs text-gray-400">保存済み {savedAt.toLocaleTimeString("ja-JP")}</span>}
          {dirty.size > 0 && <span className="text-xs text-amber-600">{dirty.size} セル未保存</span>}
          {canEdit && (
            <Button onClick={handleSave} disabled={saving || !dirty.size} size="sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              保存
            </Button>
          )}
        </div>
      </div>

      {/* 3Way マトリクス */}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="text-xs border-collapse w-full">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="sticky left-0 z-10 bg-gray-50 text-left px-3 py-2 font-medium text-gray-500 min-w-[160px] border-r border-gray-200" rowSpan={2}>
                勘定科目
              </th>
              {months.map((ym) => (
                <th key={ym} colSpan={3} className="px-2 py-1.5 text-center font-medium text-gray-500 border-r border-gray-200 border-b border-gray-100">
                  {formatYearMonth(ym)}
                </th>
              ))}
            </tr>
            <tr className="bg-gray-50 border-b border-gray-200">
              {months.map((ym) => (
                ["予算", "実績", "予測"].map((label, i) => (
                  <th key={`${ym}-${i}`} className={`px-1.5 py-1 text-center font-normal min-w-[70px] ${
                    label === "予算" ? "text-blue-600" : label === "実績" ? "text-gray-600" : "text-purple-600"
                  } ${i === 2 ? "border-r border-gray-200" : ""}`}>
                    {label}
                  </th>
                ))
              ))}
            </tr>
          </thead>
          <tbody>
            {leafAccounts.map((acc) => (
              <tr key={acc.id} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="sticky left-0 z-10 bg-white hover:bg-gray-50 px-3 py-1.5 text-gray-700 border-r border-gray-200">
                  {acc.code} {acc.name}
                </td>
                {months.map((ym, ymIdx) => {
                  const budget  = getBudget(dept.id, acc.id, ym);
                  const actual  = getActual(dept.id, acc.id, ym);
                  const fcKey   = cellKey(dept.id, acc.id, ym);
                  const fcVal   = forecastCells.get(fcKey) ?? 0;
                  const variance = budget - fcVal;
                  return [
                    <td key={`${ym}-b`} className="px-1.5 py-1.5 text-right text-blue-700">{fmt(budget)}</td>,
                    <td key={`${ym}-a`} className={`px-1.5 py-1.5 text-right ${varClass(budget - actual)}`}>{fmt(actual)}</td>,
                    <td key={`${ym}-f`} className="px-1 py-1 border-r border-gray-200">
                      {canEdit ? (
                        <input
                          ref={(el) => { if (el) inputRefs.current.set(fcKey, el); }}
                          type="text" inputMode="numeric"
                          defaultValue={fcVal !== 0 ? fcVal.toLocaleString("ja-JP") : ""}
                          onFocus={(e) => e.target.select()}
                          onBlur={(e) => handleForecastChange(dept.id, acc.id, ym, e.target.value)}
                          className={`w-full text-right px-1 py-0.5 rounded text-xs bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-purple-400 ${
                            dirty.has(fcKey) ? "bg-amber-50" : ""
                          } ${variance < 0 ? "text-red-600" : "text-purple-700"}`}
                          placeholder="-"
                        />
                      ) : (
                        <span className={`block text-right px-1 py-0.5 ${variance < 0 ? "text-red-600" : "text-purple-700"}`}>{fmt(fcVal)}</span>
                      )}
                    </td>,
                  ];
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex gap-6 text-xs text-gray-500">
        <span><span className="text-blue-600 font-medium">予算</span>：確定した予算額</span>
        <span><span className="text-gray-600 font-medium">実績</span>：取込済みの実績（赤=未達）</span>
        <span><span className="text-purple-600 font-medium">予測</span>：着地見込み入力欄（赤=予算未達見込み）</span>
      </div>
    </div>
  );
}
