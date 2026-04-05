"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input }  from "@/components/ui/input";
import { Label }  from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ReferenceLine, ResponsiveContainer,
} from "recharts";
import { AlertTriangle, Plus, Pencil, Trash2, Settings, Loader2, TrendingUp, TrendingDown } from "lucide-react";
import { formatYearMonth } from "@/lib/fiscal-months";
import { PrintButton } from "@/components/ui/print-button";

// ── 型定義 ──────────────────────────────────────────────

interface Dept { id: string; name: string }

interface CashTx {
  id: string; date: string; amount: number; category: string;
  cfSection: string | null; departmentId: string | null; departmentName: string | null;
  description: string | null;
}

interface StatementSection {
  cfSection: string; label: string;
  items: { category: string; amount: number }[];
  total: number;
}

interface StatementData {
  from: string; to: string;
  openingBalance: number; sections: StatementSection[];
  netCashFlow: number; closingBalance: number;
}

interface PlanMonth {
  yearMonth: string; openingBalance: number;
  inflows:  { category: string; amount: number }[];
  outflows: { category: string; amount: number }[];
  totalInflow: number; totalOutflow: number;
  netCashFlow: number; closingBalance: number;
  belowThreshold: boolean;
}

interface PlanData {
  from: string; to: string;
  alertThreshold: number;
  months: PlanMonth[];
  alertMonths: string[];
  worstMonth: string | null;
  minBalance: number;
}

// ── 定数 ────────────────────────────────────────────────

const CF_SECTIONS = [
  { value: "OPERATING", label: "営業活動" },
  { value: "INVESTING", label: "投資活動" },
  { value: "FINANCING", label: "財務活動" },
];
const CF_SECTION_COLOR: Record<string, string> = {
  OPERATING: "text-blue-700 bg-blue-50",
  INVESTING: "text-green-700 bg-green-50",
  FINANCING: "text-purple-700 bg-purple-50",
};

const CATEGORY_SUGGESTIONS: Record<string, string[]> = {
  OPERATING: ["売上入金", "仕入代金支払", "給与・人件費支払", "経費支払", "税金支払", "社会保険料支払", "その他営業"],
  INVESTING: ["設備・機器購入", "資産売却収入", "有価証券購入", "有価証券売却", "関係会社投資"],
  FINANCING: ["借入金受取", "借入金返済", "増資", "配当金支払"],
};

const ALL = "__all__";

const fmt = (n: number) => n.toLocaleString("ja-JP");
const fmtAmt = (n: number) => (n >= 0 ? `+${fmt(n)}` : fmt(n));

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function prevMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
function nextMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}
function monthRange(from: string, months: number): string {
  let ym = from;
  for (let i = 1; i < months; i++) ym = nextMonth(ym);
  return ym;
}

// ── 設定モーダル ─────────────────────────────────────────

function SettingsModal({
  open, onClose,
  openingBalance, alertThreshold,
  onSave,
}: {
  open: boolean; onClose: () => void;
  openingBalance: number; alertThreshold: number;
  onSave: (ob: number, at: number) => Promise<void>;
}) {
  const [ob, setOb] = useState(String(openingBalance));
  const [at, setAt] = useState(String(alertThreshold));
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) { setOb(String(openingBalance)); setAt(String(alertThreshold)); } }, [open, openingBalance, alertThreshold]);

  const save = async () => {
    setSaving(true);
    try { await onSave(Number(ob) || 0, Number(at) || 0); onClose(); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>資金設定</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <Label>期首残高（円）</Label>
            <Input type="number" value={ob} onChange={(e) => setOb(e.target.value)} placeholder="0" />
            <p className="text-[10px] text-gray-400">資金繰り表の起算となる残高</p>
          </div>
          <div className="space-y-1">
            <Label>資金ショート警告閾値（円）</Label>
            <Input type="number" value={at} onChange={(e) => setAt(e.target.value)} placeholder="0" />
            <p className="text-[10px] text-gray-400">月末残高がこれを下回るとアラート表示（0 = 無効）</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>キャンセル</Button>
          <Button onClick={save} disabled={saving}>{saving ? "保存中..." : "保存"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 入出金モーダル ────────────────────────────────────────

function TxModal({
  open, onClose, onSave,
  tx, departments,
}: {
  open: boolean; onClose: () => void;
  onSave: (data: Omit<CashTx, "id" | "departmentName">) => Promise<void>;
  tx: CashTx | null; departments: Dept[];
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    date: today, type: "inflow" as "inflow" | "outflow",
    amount: "", category: "", cfSection: "OPERATING",
    departmentId: "", description: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (tx) {
      setForm({
        date: tx.date, type: tx.amount >= 0 ? "inflow" : "outflow",
        amount: String(Math.abs(tx.amount)),
        category: tx.category, cfSection: tx.cfSection ?? "OPERATING",
        departmentId: tx.departmentId ?? "", description: tx.description ?? "",
      });
    } else {
      setForm({ date: today, type: "inflow", amount: "", category: "", cfSection: "OPERATING", departmentId: "", description: "" });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tx]);

  const suggestions = CATEGORY_SUGGESTIONS[form.cfSection] ?? [];

  const save = async () => {
    if (!form.date || !form.amount || !form.category) return;
    setSaving(true);
    const signedAmount = form.type === "inflow" ? Number(form.amount) : -Number(form.amount);
    try {
      await onSave({
        date: form.date, amount: signedAmount, category: form.category,
        cfSection: form.cfSection || null, departmentId: form.departmentId || null,
        description: form.description || null,
      });
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{tx ? "入出金編集" : "入出金登録"}</DialogTitle></DialogHeader>
        <div className="space-y-3 py-2">
          {/* 日付・種別 */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>日付 <span className="text-red-500">*</span></Label>
              <Input type="date" value={form.date} onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>種別 <span className="text-red-500">*</span></Label>
              <div className="flex border border-gray-200 rounded-md overflow-hidden">
                {(["inflow", "outflow"] as const).map((t) => (
                  <button key={t} type="button"
                    className={`flex-1 py-2 text-sm font-medium transition-colors ${form.type === t ? (t === "inflow" ? "bg-green-600 text-white" : "bg-red-600 text-white") : "bg-white text-gray-500 hover:bg-gray-50"}`}
                    onClick={() => setForm((p) => ({ ...p, type: t }))}>
                    {t === "inflow" ? "入金" : "出金"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 金額 */}
          <div className="space-y-1">
            <Label>金額（円） <span className="text-red-500">*</span></Label>
            <Input type="number" min="0" step="1" value={form.amount}
              onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
              placeholder="例: 1000000" />
          </div>

          {/* CF区分・カテゴリ */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>CF区分</Label>
              <Select value={form.cfSection} onValueChange={(v) => setForm((p) => ({ ...p, cfSection: v, category: "" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CF_SECTIONS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>カテゴリ <span className="text-red-500">*</span></Label>
              <div className="relative">
                <input
                  list="cat-suggestions"
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  placeholder="カテゴリ名"
                  className="flex h-9 w-full rounded-md border border-gray-200 bg-white px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <datalist id="cat-suggestions">
                  {suggestions.map((s) => <option key={s} value={s} />)}
                </datalist>
              </div>
            </div>
          </div>

          {/* 部門・摘要 */}
          <div className="space-y-1">
            <Label>部門（任意）</Label>
            <Select value={form.departmentId || ALL} onValueChange={(v) => setForm((p) => ({ ...p, departmentId: v === ALL ? "" : v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>指定なし</SelectItem>
                {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>摘要</Label>
            <Textarea value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="取引の詳細・メモ" className="min-h-[56px]" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>キャンセル</Button>
          <Button onClick={save} disabled={saving || !form.date || !form.amount || !form.category}>
            {saving ? "保存中..." : "保存"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── メインコンポーネント ────────────────────────────────

export function CashflowClient({ departments }: { departments: Dept[] }) {
  const [tab, setTab] = useState(0);

  // 設定
  const [openingBalance, setOpeningBalance] = useState(0);
  const [alertThreshold, setAlertThreshold] = useState(0);
  const [settingsOpen, setSettingsOpen]     = useState(false);

  // 入出金
  const [txList, setTxList]       = useState<CashTx[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [txModal, setTxModal]     = useState<{ open: boolean; tx: CashTx | null }>({ open: false, tx: null });
  const [txFrom, setTxFrom]       = useState("");
  const [txTo, setTxTo]           = useState("");
  const [txSection, setTxSection] = useState(ALL);
  const [txDept,    setTxDept]    = useState(ALL);

  // CF計算書
  const [stmtFrom,  setStmtFrom]  = useState("");
  const [stmtTo,    setStmtTo]    = useState("");
  const [stmtData,  setStmtData]  = useState<StatementData | null>(null);
  const [stmtLoad,  setStmtLoad]  = useState(false);

  // 資金繰り表
  const [planFrom,  setPlanFrom]  = useState("");
  const [planTo,    setPlanTo]    = useState("");
  const [planData,  setPlanData]  = useState<PlanData | null>(null);
  const [planLoad,  setPlanLoad]  = useState(false);

  // ── 日付初期値をクライアント側でのみ設定（ハイドレーションミスマッチ防止）──

  useEffect(() => {
    const d = new Date();
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const lastDayStr = `${lastDay.getFullYear()}-${String(lastDay.getMonth() + 1).padStart(2, "0")}-${String(lastDay.getDate()).padStart(2, "0")}`;
    const fiscalEndYear = d.getFullYear() + (d.getMonth() >= 3 ? 1 : 0);

    setTxFrom(`${ym}-01`);
    setTxTo(lastDayStr);
    setStmtFrom(`${d.getFullYear()}-04-01`);
    setStmtTo(`${fiscalEndYear}-03-31`);
    setPlanFrom(ym);
    setPlanTo(monthRange(ym, 12));
  }, []);

  // ── 設定ロード ──────────────────────────────────────

  useEffect(() => {
    fetch("/api/cashflow/settings").then((r) => r.json()).then((d) => {
      setOpeningBalance(d.openingBalance ?? 0);
      setAlertThreshold(d.alertThreshold ?? 0);
    });
  }, []);

  const saveSettings = async (ob: number, at: number) => {
    await fetch("/api/cashflow/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openingBalance: ob, alertThreshold: at }),
    });
    setOpeningBalance(ob); setAlertThreshold(at);
    if (tab === 2) loadPlan(planFrom, planTo);
  };

  // ── 入出金取得 ──────────────────────────────────────

  const loadTx = useCallback(async () => {
    setTxLoading(true);
    const p = new URLSearchParams({ from: txFrom, to: txTo });
    if (txSection !== ALL) p.set("cfSection", txSection);
    if (txDept    !== ALL) p.set("departmentId", txDept);
    const res = await fetch(`/api/cashflow/transactions?${p}`);
    setTxList(await res.json());
    setTxLoading(false);
  }, [txFrom, txTo, txSection, txDept]);

  useEffect(() => { if (tab === 0) loadTx(); }, [loadTx, tab]);

  const saveTx = async (data: Omit<CashTx, "id" | "departmentName">) => {
    if (txModal.tx) {
      await fetch(`/api/cashflow/transactions/${txModal.tx.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
    } else {
      await fetch("/api/cashflow/transactions", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
    }
    loadTx();
  };

  const deleteTx = async (id: string) => {
    if (!confirm("この取引を削除しますか？")) return;
    await fetch(`/api/cashflow/transactions/${id}`, { method: "DELETE" });
    loadTx();
  };

  // ── CF計算書取得 ────────────────────────────────────

  const loadStmt = useCallback(async () => {
    setStmtLoad(true);
    const p = new URLSearchParams({ from: stmtFrom, to: stmtTo });
    const res = await fetch(`/api/cashflow/statement?${p}`);
    setStmtData(await res.json());
    setStmtLoad(false);
  }, [stmtFrom, stmtTo]);

  useEffect(() => { if (tab === 1) loadStmt(); }, [loadStmt, tab]);

  // ── 資金繰り表取得 ──────────────────────────────────

  const loadPlan = useCallback(async (from: string, to: string) => {
    setPlanLoad(true);
    const p = new URLSearchParams({ from, to });
    const res = await fetch(`/api/cashflow/plan?${p}`);
    setPlanData(await res.json());
    setPlanLoad(false);
  }, []);

  useEffect(() => { if (tab === 2) loadPlan(planFrom, planTo); }, [loadPlan, planFrom, planTo, tab]);

  // ── チャートデータ ──────────────────────────────────

  const chartData = planData?.months.map((m) => ({
    month:      formatYearMonth(m.yearMonth),
    入金:       m.totalInflow,
    出金:       m.totalOutflow,
    残高:       m.closingBalance,
    belowAlert: m.belowThreshold,
  })) ?? [];

  // ── タブボタン ──────────────────────────────────────

  const tabs = ["入出金登録", "CF計算書", "資金繰り表"];

  return (
    <div className="space-y-4">
      {/* タブ + 設定 */}
      <div className="flex items-center justify-between">
        <div className="flex gap-1 rounded-lg border border-gray-200 p-1 bg-gray-50">
          {tabs.map((t, i) => (
            <button key={i} onClick={() => setTab(i)}
              className={`px-4 py-1.5 text-sm rounded-md font-medium transition-colors ${tab === i ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>
              {t}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setSettingsOpen(true)}>
          <Settings className="h-3.5 w-3.5" /> 資金設定
        </Button>
      </div>

      {/* 設定モーダル */}
      <SettingsModal
        open={settingsOpen} onClose={() => setSettingsOpen(false)}
        openingBalance={openingBalance} alertThreshold={alertThreshold}
        onSave={saveSettings}
      />

      {/* ── タブ0: 入出金登録 ──────────────────────────── */}
      {tab === 0 && (
        <div className="space-y-4">
          {/* フィルターバー */}
          <div className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap gap-3 items-end">
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">開始日</p>
              <Input type="date" value={txFrom} onChange={(e) => setTxFrom(e.target.value)} className="h-8 text-xs w-36" />
            </div>
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">終了日</p>
              <Input type="date" value={txTo} onChange={(e) => setTxTo(e.target.value)} className="h-8 text-xs w-36" />
            </div>
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">CF区分</p>
              <Select value={txSection} onValueChange={setTxSection}>
                <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>全て</SelectItem>
                  {CF_SECTIONS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">部門</p>
              <Select value={txDept} onValueChange={setTxDept}>
                <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>全部門</SelectItem>
                  {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex-1" />
            {txLoading && <Loader2 className="h-4 w-4 animate-spin text-gray-400 self-center" />}
            <Button size="sm" className="h-8 gap-1" onClick={() => setTxModal({ open: true, tx: null })}>
              <Plus className="h-3.5 w-3.5" /> 登録
            </Button>
          </div>

          {/* サマリー */}
          {txList.length > 0 && (() => {
            const totalIn  = txList.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
            const totalOut = txList.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
            return (
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "入金合計", value: totalIn,  color: "text-green-700 bg-green-50 border-green-100" },
                  { label: "出金合計", value: totalOut, color: "text-red-700 bg-red-50 border-red-100" },
                  { label: "純CF",    value: totalIn - totalOut, color: "text-blue-700 bg-blue-50 border-blue-100" },
                ].map((c) => (
                  <div key={c.label} className={`rounded-lg border px-4 py-3 ${c.color}`}>
                    <p className="text-xs font-medium opacity-70">{c.label}</p>
                    <p className="text-xl font-bold mt-0.5">{fmt(c.value)}<span className="text-xs font-normal ml-1">円</span></p>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* 取引テーブル */}
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <table className="text-xs w-full border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="px-3 py-2.5 text-left text-gray-500 font-medium w-28">日付</th>
                  <th className="px-3 py-2.5 text-left text-gray-500 font-medium w-20">CF区分</th>
                  <th className="px-3 py-2.5 text-left text-gray-500 font-medium">カテゴリ</th>
                  <th className="px-3 py-2.5 text-left text-gray-500 font-medium">摘要</th>
                  <th className="px-3 py-2.5 text-left text-gray-500 font-medium w-24">部門</th>
                  <th className="px-3 py-2.5 text-right text-gray-500 font-medium w-32">金額（円）</th>
                  <th className="px-2 py-2.5 text-center text-gray-400 font-medium w-16">操作</th>
                </tr>
              </thead>
              <tbody>
                {txList.length === 0 && !txLoading && (
                  <tr><td colSpan={7} className="py-10 text-center text-gray-400">取引がありません</td></tr>
                )}
                {txList.map((t) => (
                  <tr key={t.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2 text-gray-600">{t.date}</td>
                    <td className="px-3 py-2">
                      {t.cfSection ? (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${CF_SECTION_COLOR[t.cfSection]}`}>
                          {CF_SECTIONS.find((s) => s.value === t.cfSection)?.label}
                        </span>
                      ) : <span className="text-gray-300">-</span>}
                    </td>
                    <td className="px-3 py-2 text-gray-700 font-medium">{t.category}</td>
                    <td className="px-3 py-2 text-gray-500 max-w-[200px] truncate">{t.description ?? "-"}</td>
                    <td className="px-3 py-2 text-gray-500">{t.departmentName ?? "-"}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${t.amount >= 0 ? "text-green-700" : "text-red-600"}`}>
                      {fmtAmt(t.amount)}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <span className="flex justify-center gap-1">
                        <button onClick={() => setTxModal({ open: true, tx: t })} className="p-1 text-gray-400 hover:text-blue-600">
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button onClick={() => deleteTx(t.id)} className="p-1 text-gray-400 hover:text-red-600">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── タブ1: CF計算書 ────────────────────────────── */}
      {tab === 1 && (
        <div className="space-y-4">
          {/* 期間選択 */}
          <div className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap gap-3 items-end">
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">開始日</p>
              <Input type="date" value={stmtFrom} onChange={(e) => setStmtFrom(e.target.value)} className="h-8 text-xs w-36" />
            </div>
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">終了日</p>
              <Input type="date" value={stmtTo} onChange={(e) => setStmtTo(e.target.value)} className="h-8 text-xs w-36" />
            </div>
            {stmtLoad && <Loader2 className="h-4 w-4 animate-spin text-gray-400 self-center" />}
            <Button size="sm" className="h-8" onClick={loadStmt}>表示</Button>
            <div className="flex-1" />
            {stmtData && <PrintButton label="PDF出力" />}
          </div>

          {stmtData && (
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              {/* ヘッダー */}
              <div className="bg-gray-50 border-b border-gray-200 px-5 py-3">
                <p className="text-sm font-semibold text-gray-700">キャッシュフロー計算書</p>
                <p className="text-xs text-gray-400">{stmtData.from} 〜 {stmtData.to}</p>
              </div>

              <div className="divide-y divide-gray-100">
                {/* 期首残高 */}
                <div className="px-5 py-3 flex items-center justify-between bg-blue-50/40">
                  <span className="text-sm font-medium text-gray-700">期首残高</span>
                  <span className="font-semibold text-gray-800">{fmt(stmtData.openingBalance)} 円</span>
                </div>

                {/* 各CF区分 */}
                {stmtData.sections.map((sec) => (
                  <div key={sec.cfSection} className="px-5 py-3 space-y-1.5">
                    <p className="text-xs font-semibold text-gray-600 flex items-center gap-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] ${CF_SECTION_COLOR[sec.cfSection]}`}>{sec.label}</span>
                      キャッシュフロー
                    </p>
                    {sec.items.map((item) => (
                      <div key={item.category} className="flex items-center justify-between pl-4 text-xs">
                        <span className="text-gray-600">{item.category}</span>
                        <span className={`font-medium ${item.amount >= 0 ? "text-green-700" : "text-red-600"}`}>
                          {item.amount >= 0 ? "" : "（"}{fmt(Math.abs(item.amount))}{item.amount < 0 ? "）" : ""} 円
                        </span>
                      </div>
                    ))}
                    {sec.items.length === 0 && (
                      <p className="pl-4 text-xs text-gray-300">取引なし</p>
                    )}
                    <div className="flex items-center justify-between pl-4 pt-1 border-t border-gray-100 text-xs font-semibold">
                      <span className="text-gray-700">{sec.label}CF 小計</span>
                      <span className={sec.total >= 0 ? "text-green-700" : "text-red-600"}>
                        {fmtAmt(sec.total)} 円
                      </span>
                    </div>
                  </div>
                ))}

                {/* 合計 */}
                <div className="px-5 py-3 space-y-2 bg-gray-50">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span className="text-gray-700">当期CF合計</span>
                    <span className={stmtData.netCashFlow >= 0 ? "text-green-700" : "text-red-600"}>
                      {fmtAmt(stmtData.netCashFlow)} 円
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-base font-bold border-t border-gray-200 pt-2">
                    <span className="text-gray-800">期末残高</span>
                    <span className={stmtData.closingBalance >= 0 ? "text-blue-700" : "text-red-700"}>
                      {fmt(stmtData.closingBalance)} 円
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── タブ2: 資金繰り表 ──────────────────────────── */}
      {tab === 2 && (
        <div className="space-y-4">
          {/* 期間選択 */}
          <div className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap gap-3 items-end">
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">開始月</p>
              <Input type="month" value={planFrom} onChange={(e) => setPlanFrom(e.target.value)} className="h-8 text-xs w-36" />
            </div>
            <div className="space-y-0.5">
              <p className="text-[10px] text-gray-500">終了月</p>
              <Input type="month" value={planTo} onChange={(e) => setPlanTo(e.target.value)} className="h-8 text-xs w-36" />
            </div>
            {planLoad && <Loader2 className="h-4 w-4 animate-spin text-gray-400 self-center" />}
            <Button size="sm" className="h-8" onClick={() => loadPlan(planFrom, planTo)}>表示</Button>
            <div className="flex-1" />
            <div className="text-xs text-gray-500 self-center space-x-3">
              <span>期首残高: <strong>{fmt(openingBalance)}</strong> 円</span>
              {alertThreshold > 0 && (
                <span>警告閾値: <strong className="text-red-600">{fmt(alertThreshold)}</strong> 円</span>
              )}
            </div>
            {planData && <PrintButton label="PDF出力" />}
          </div>

          {/* アラートバナー */}
          {planData && planData.alertMonths.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-red-700">資金ショートの危険があります</p>
                <p className="text-xs text-red-600 mt-0.5">
                  {planData.alertMonths.map(formatYearMonth).join("、")} の期末残高が警告閾値（{fmt(planData.alertThreshold)}円）を下回ります。
                  最低残高: {fmt(planData.minBalance)}円（{planData.worstMonth ? formatYearMonth(planData.worstMonth) : "-"}）
                </p>
              </div>
            </div>
          )}

          {/* 残高推移グラフ */}
          {planData && planData.months.length > 0 && (
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <p className="text-sm font-medium text-gray-700 mb-4">残高推移・入出金グラフ</p>
              <ResponsiveContainer width="100%" height={260}>
                <ComposedChart data={chartData} margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#9ca3af" }} axisLine={false} tickLine={false} />
                  <YAxis
                    yAxisId="bar" orientation="left"
                    tickFormatter={(v) => `${(v / 10000).toFixed(0)}万`}
                    tick={{ fontSize: 10, fill: "#9ca3af" }} axisLine={false} tickLine={false} width={48}
                  />
                  <YAxis
                    yAxisId="line" orientation="right"
                    tickFormatter={(v) => `${(v / 10000).toFixed(0)}万`}
                    tick={{ fontSize: 10, fill: "#9ca3af" }} axisLine={false} tickLine={false} width={52}
                  />
                  <Tooltip
                    formatter={(value, name) => [`${fmt(Number(value))}円`, name as string]}
                    contentStyle={{ fontSize: 11, borderRadius: 8 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="bar" dataKey="入金" fill="#22c55e" opacity={0.8} radius={[2, 2, 0, 0]} />
                  <Bar yAxisId="bar" dataKey="出金" fill="#ef4444" opacity={0.8} radius={[2, 2, 0, 0]} />
                  <Line
                    yAxisId="line" type="monotone" dataKey="残高" stroke="#3b82f6" strokeWidth={2}
                    dot={(props) => {
                      const { cx, cy, payload } = props as { cx: number; cy: number; payload: { belowAlert: boolean } };
                      return <circle key={`dot-${cx}-${cy}`} cx={cx} cy={cy} r={4} fill={payload.belowAlert ? "#ef4444" : "#3b82f6"} />;
                    }}
                    activeDot={{ r: 6 }}
                  />
                  {alertThreshold > 0 && (
                    <ReferenceLine
                      yAxisId="line" y={alertThreshold}
                      stroke="#ef4444" strokeDasharray="6 3"
                      label={{ value: "警告閾値", position: "insideTopRight", fontSize: 10, fill: "#ef4444" }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* 資金繰り表グリッド */}
          {planData && planData.months.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
              <table className="text-xs border-collapse" style={{ minWidth: `${180 + planData.months.length * 90}px` }}>
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="sticky left-0 z-10 bg-gray-50 text-left px-3 py-2.5 font-medium text-gray-500 min-w-[180px] border-r border-gray-200">
                      項目
                    </th>
                    {planData.months.map((m) => (
                      <th key={m.yearMonth}
                        className={`px-2 py-2.5 text-center font-medium min-w-[90px] border-r border-gray-100 ${m.belowThreshold ? "bg-red-50 text-red-700" : "text-gray-600"}`}>
                        {formatYearMonth(m.yearMonth)}
                        {m.belowThreshold && <AlertTriangle className="h-3 w-3 inline ml-1" />}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {/* 期初残高 */}
                  <tr className="bg-blue-50/40 border-b border-gray-200">
                    <td className="sticky left-0 z-10 bg-blue-50/40 px-3 py-2 font-semibold text-gray-700 border-r border-gray-200">期初残高</td>
                    {planData.months.map((m) => (
                      <td key={m.yearMonth} className="px-2 py-2 text-right font-medium text-blue-700 border-r border-gray-100">
                        {fmt(m.openingBalance)}
                      </td>
                    ))}
                  </tr>
                  {/* 入金合計 */}
                  <tr className="border-b border-gray-100">
                    <td className="sticky left-0 z-10 bg-green-50 px-3 py-2 text-green-700 font-medium border-r border-gray-200">入金合計</td>
                    {planData.months.map((m) => (
                      <td key={m.yearMonth} className="px-2 py-2 text-right text-green-700 border-r border-gray-100">
                        {m.totalInflow > 0 ? fmt(m.totalInflow) : <span className="text-gray-300">-</span>}
                      </td>
                    ))}
                  </tr>
                  {/* 出金合計 */}
                  <tr className="border-b border-gray-100">
                    <td className="sticky left-0 z-10 bg-red-50/60 px-3 py-2 text-red-700 font-medium border-r border-gray-200">出金合計</td>
                    {planData.months.map((m) => (
                      <td key={m.yearMonth} className="px-2 py-2 text-right text-red-600 border-r border-gray-100">
                        {m.totalOutflow > 0 ? fmt(m.totalOutflow) : <span className="text-gray-300">-</span>}
                      </td>
                    ))}
                  </tr>
                  {/* 純CF */}
                  <tr className="border-b border-gray-200 bg-gray-50/50">
                    <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-gray-600 font-medium border-r border-gray-200">純キャッシュフロー</td>
                    {planData.months.map((m) => (
                      <td key={m.yearMonth} className={`px-2 py-2 text-right font-medium border-r border-gray-100 ${m.netCashFlow >= 0 ? "text-green-700" : "text-red-600"}`}>
                        {m.netCashFlow !== 0 ? fmtAmt(m.netCashFlow) : <span className="text-gray-300">-</span>}
                      </td>
                    ))}
                  </tr>
                  {/* 期末残高 */}
                  <tr className="border-b border-gray-200">
                    <td className="sticky left-0 z-10 bg-blue-50 px-3 py-2 font-bold text-blue-800 border-r border-gray-200">期末残高</td>
                    {planData.months.map((m) => (
                      <td key={m.yearMonth}
                        className={`px-2 py-2 text-right font-bold border-r border-gray-100 ${m.belowThreshold ? "bg-red-50 text-red-700" : "text-blue-700"}`}>
                        {fmt(m.closingBalance)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {planData && planData.months.length === 0 && !planLoad && (
            <div className="bg-gray-50 border border-gray-200 rounded-lg py-10 text-center text-sm text-gray-400">
              指定期間にデータがありません
            </div>
          )}
        </div>
      )}

      {/* 入出金モーダル */}
      <TxModal
        open={txModal.open}
        onClose={() => setTxModal({ open: false, tx: null })}
        onSave={saveTx}
        tx={txModal.tx}
        departments={departments}
      />
    </div>
  );
}
