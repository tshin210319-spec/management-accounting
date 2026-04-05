"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Save, Loader2 } from "lucide-react";

interface Department { id: string; code: string; name: string; parentId: string | null }
interface Account    { id: string; code: string; name: string; parentId: string | null }

type CellMap = Map<string, number>; // `${deptId}__${accId}` → amount

export function ManualActualsClient({
  departments,
  accounts,
  recentMonths,
  canEdit,
}: {
  departments: Department[];
  accounts: Account[];
  recentMonths: string[];
  canEdit: boolean;
}) {
  const [yearMonth, setYearMonth]   = useState(recentMonths[0] ?? "");
  const [activeDeptId, setActiveDeptId] = useState(departments[0]?.id ?? "");
  const [cells, setCells]           = useState<CellMap>(new Map());
  const [dirty, setDirty]           = useState<Set<string>>(new Set());
  const [loading, setLoading]       = useState(false);
  const [saving, setSaving]         = useState(false);
  const [savedAt, setSavedAt]       = useState<Date | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const rootAccounts = accounts.filter((a) => !a.parentId);
  const childAccounts = (pid: string) => accounts.filter((a) => a.parentId === pid);
  const allLeafAccounts = accounts.filter(
    (a) => !a.parentId || accounts.every((b) => b.parentId !== a.id)
  );

  // 年月 or 部門が変わったら実績を再取得
  useEffect(() => {
    if (!yearMonth || !activeDeptId) return;
    setLoading(true);
    fetch(`/api/actuals/manual?yearMonth=${yearMonth}&departmentId=${activeDeptId}`)
      .then((r) => r.json())
      .then((data) => {
        const map: CellMap = new Map();
        if (Array.isArray(data)) {
          data.forEach((a: { accountId: string; amount: number }) => {
            if (a.amount) map.set(a.accountId, a.amount);
          });
        }
        setCells(map);
        setDirty(new Set());
        setSavedAt(null);
      })
      .finally(() => setLoading(false));
  }, [yearMonth, activeDeptId]);

  function handleChange(accId: string, raw: string) {
    const val = raw === "" ? 0 : parseFloat(raw.replace(/,/g, "")) || 0;
    setCells((p) => { const n = new Map(p); val === 0 ? n.delete(accId) : n.set(accId, val); return n; });
    setDirty((p) => new Set(p).add(accId));
  }

  const handleSave = useCallback(async () => {
    if (!dirty.size) return;
    setSaving(true);

    const items = Array.from(dirty).map((accId) => ({
      departmentId: activeDeptId,
      accountId:    accId,
      yearMonth,
      amount:       cells.get(accId) ?? 0,
    }));

    const res = await fetch("/api/actuals/manual", {
      method:  "PUT",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ items }),
    });

    setSaving(false);
    if (res.ok) { setDirty(new Set()); setSavedAt(new Date()); }
  }, [dirty, cells, activeDeptId, yearMonth]);

  const fmt    = (n: number) => n === 0 ? "" : n.toLocaleString("ja-JP");
  const getVal = (accId: string) => cells.get(accId) ?? 0;

  const dept = departments.find((d) => d.id === activeDeptId);

  if (!departments.length) return <p className="text-sm text-gray-500">表示できる部門がありません。</p>;

  return (
    <div className="space-y-4 max-w-3xl">
      {/* コントロール */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-gray-700">年月</span>
          <Select value={yearMonth} onValueChange={(v) => setYearMonth(v)}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {recentMonths.map((ym) => (
                <SelectItem key={ym} value={ym}>{ym}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex gap-2 flex-wrap">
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
        </div>

        <div className="ml-auto flex items-center gap-3">
          {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
          {savedAt && !dirty.size && (
            <span className="text-xs text-gray-400">保存済み {savedAt.toLocaleTimeString("ja-JP")}</span>
          )}
          {dirty.size > 0 && <span className="text-xs text-amber-600">{dirty.size} セル未保存</span>}
          {canEdit && (
            <Button onClick={handleSave} disabled={saving || !dirty.size} size="sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              保存
            </Button>
          )}
        </div>
      </div>

      {/* 入力テーブル */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <div className="bg-gray-50 border-b border-gray-200 px-4 py-2 flex items-center justify-between">
          <span className="text-sm font-medium text-gray-700">
            {dept?.name} ／ {yearMonth}
          </span>
          <span className="text-xs text-gray-400">金額単位: 千円</span>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50">
              <th className="text-left px-4 py-2 font-medium text-gray-500 w-24">コード</th>
              <th className="text-left px-4 py-2 font-medium text-gray-500">科目名</th>
              <th className="text-right px-4 py-2 font-medium text-gray-500 w-44">金額</th>
            </tr>
          </thead>
          <tbody>
            {rootAccounts.map((root) => {
              const children = childAccounts(root.id);
              return [
                // 親行（集計または直接入力）
                <tr key={root.id} className="border-b border-gray-200 bg-blue-50/40">
                  <td className="px-4 py-2 text-xs text-gray-400">{root.code}</td>
                  <td className="px-4 py-2 font-semibold text-gray-700">{root.name}</td>
                  <td className="px-4 py-2 text-right">
                    {children.length > 0 ? (
                      <span className="text-gray-600 font-medium">
                        {(() => {
                          const sum = children.reduce((s, c) => s + getVal(c.id), 0);
                          return sum > 0 ? sum.toLocaleString("ja-JP") : <span className="text-gray-300">-</span>;
                        })()}
                      </span>
                    ) : canEdit ? (
                      <input
                        ref={(el) => { if (el) inputRefs.current.set(root.id, el); }}
                        type="text"
                        inputMode="numeric"
                        defaultValue={fmt(getVal(root.id))}
                        onFocus={(e) => e.target.select()}
                        onBlur={(e) => handleChange(root.id, e.target.value)}
                        className={`w-36 text-right px-2 py-1 rounded border text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 ${
                          dirty.has(root.id) ? "border-amber-300 bg-amber-50" : "border-gray-200 bg-white"
                        }`}
                        placeholder="0"
                      />
                    ) : (
                      <span className="text-gray-700">{fmt(getVal(root.id))}</span>
                    )}
                  </td>
                </tr>,
                // 子行
                ...children.map((acc) => (
                  <tr key={acc.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-2 text-xs text-gray-400 pl-8">{acc.code}</td>
                    <td className="px-4 py-2 text-gray-600 pl-8">{acc.name}</td>
                    <td className="px-4 py-2 text-right">
                      {canEdit ? (
                        <input
                          ref={(el) => { if (el) inputRefs.current.set(acc.id, el); }}
                          type="text"
                          inputMode="numeric"
                          defaultValue={fmt(getVal(acc.id))}
                          onFocus={(e) => e.target.select()}
                          onBlur={(e) => handleChange(acc.id, e.target.value)}
                          className={`w-36 text-right px-2 py-1 rounded border text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 ${
                            dirty.has(acc.id) ? "border-amber-300 bg-amber-50" : "border-gray-200 bg-white"
                          }`}
                          placeholder="0"
                        />
                      ) : (
                        <span className="text-gray-700">{fmt(getVal(acc.id))}</span>
                      )}
                    </td>
                  </tr>
                )),
              ];
            })}

            {/* 合計行 */}
            <tr className="bg-gray-100 border-t-2 border-gray-300">
              <td className="px-4 py-2.5" />
              <td className="px-4 py-2.5 font-bold text-gray-800">合計</td>
              <td className="px-4 py-2.5 text-right font-bold text-gray-800">
                {(() => {
                  const total = Array.from(cells.values()).reduce((s, v) => s + v, 0);
                  return total > 0 ? total.toLocaleString("ja-JP") : "-";
                })()}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-400">
        ※ 0を入力するとそのセルのデータを削除します。「保存」を押すまで確定されません。
      </p>
    </div>
  );
}
