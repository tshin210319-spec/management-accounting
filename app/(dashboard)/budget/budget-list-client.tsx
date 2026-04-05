"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Copy, FileEdit, CheckCircle, Archive, ChevronRight } from "lucide-react";
import { BudgetStatus } from "@/app/generated/prisma/client";

interface FiscalYear { id: string; year: number }
interface Budget {
  id: string;
  budgetNumber: string;
  versionLabel: string;
  status: BudgetStatus;
  createdAt: string;
  approvedAt: string | null;
  fiscalYear: FiscalYear;
  approver: { name: string } | null;
  _count: { details: number };
}

const STATUS_LABEL: Record<BudgetStatus, string> = {
  DRAFT: "下書き",
  ACTIVE: "有効",
  ARCHIVED: "アーカイブ",
};
const STATUS_COLOR: Record<BudgetStatus, string> = {
  DRAFT: "bg-gray-100 text-gray-600",
  ACTIVE: "bg-green-100 text-green-700",
  ARCHIVED: "bg-orange-100 text-orange-600",
};

export function BudgetListClient({
  initialBudgets,
  fiscalYears,
  isAdmin,
}: {
  initialBudgets: Budget[];
  fiscalYears: FiscalYear[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [budgets, setBudgets] = useState<Budget[]>(initialBudgets);
  const [createOpen, setCreateOpen] = useState(false);
  const [copyTargetId, setCopyTargetId] = useState<string | null>(null);
  const [form, setForm] = useState({ fiscalYearId: "", versionLabel: "" });
  const [copyLabel, setCopyLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleCreate() {
    setLoading(true); setError("");
    const res = await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setLoading(false);
    if (!res.ok) { const d = await res.json(); setError(d.error); return; }
    const created = await res.json();
    setBudgets((p) => [{ ...created, _count: { details: 0 } }, ...p]);
    setCreateOpen(false);
    setForm({ fiscalYearId: "", versionLabel: "" });
  }

  async function handleCopy(id: string) {
    setLoading(true); setError("");
    const res = await fetch(`/api/budgets/${id}/copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ versionLabel: copyLabel }),
    });
    setLoading(false);
    if (!res.ok) { const d = await res.json(); setError(d.error); return; }
    const created = await res.json();
    setBudgets((p) => [{ ...created, _count: { details: budgets.find(b=>b.id===id)?._count.details ?? 0 } }, ...p]);
    setCopyTargetId(null); setCopyLabel("");
  }

  async function handleActivate(id: string) {
    if (!confirm("この予算をアクティブにしますか？現在のアクティブ予算はアーカイブされます。")) return;
    const res = await fetch(`/api/budgets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ACTIVE" }),
    });
    if (!res.ok) return;
    const updated = await res.json();
    setBudgets((p) =>
      p.map((b) => {
        if (b.id === id) return { ...b, ...updated };
        if (b.status === "ACTIVE") return { ...b, status: "ARCHIVED" as BudgetStatus };
        return b;
      })
    );
  }

  async function handleArchive(id: string) {
    if (!confirm("この予算をアーカイブしますか？")) return;
    const res = await fetch(`/api/budgets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ARCHIVED" }),
    });
    if (!res.ok) return;
    setBudgets((p) => p.map((b) => (b.id === id ? { ...b, status: "ARCHIVED" as BudgetStatus } : b)));
  }

  const copyTarget = budgets.find((b) => b.id === copyTargetId);

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div className="flex justify-end">
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4" />新規予算を作成</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>予算を新規作成</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label>会計年度 *</Label>
                  <Select value={form.fiscalYearId} onValueChange={(v) => setForm({ ...form, fiscalYearId: v })}>
                    <SelectTrigger><SelectValue placeholder="選択してください" /></SelectTrigger>
                    <SelectContent>
                      {fiscalYears.map((fy) => (
                        <SelectItem key={fy.id} value={fy.id}>{fy.year}年度</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>バージョン名 *</Label>
                  <Input
                    value={form.versionLabel}
                    onChange={(e) => setForm({ ...form, versionLabel: e.target.value })}
                    placeholder="例: 当初予算、修正予算1"
                  />
                </div>
                {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</p>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setCreateOpen(false)}>キャンセル</Button>
                  <Button onClick={handleCreate} disabled={loading || !form.fiscalYearId || !form.versionLabel}>
                    {loading ? "作成中..." : "作成"}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      )}

      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-medium text-gray-500">予算番号</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">バージョン</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">会計年度</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">ステータス</th>
              <th className="text-right px-4 py-3 font-medium text-gray-500">明細件数</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">承認日時</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {budgets.length === 0 && (
              <tr><td colSpan={7} className="text-center py-8 text-gray-400">予算がありません</td></tr>
            )}
            {budgets.map((b) => (
              <tr key={b.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs">{b.budgetNumber}</td>
                <td className="px-4 py-3 font-medium text-gray-900">{b.versionLabel}</td>
                <td className="px-4 py-3 text-gray-600">{b.fiscalYear.year}年度</td>
                <td className="px-4 py-3">
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_COLOR[b.status]}`}>
                    {STATUS_LABEL[b.status]}
                  </span>
                </td>
                <td className="px-4 py-3 text-right text-gray-600">{b._count.details.toLocaleString()}</td>
                <td className="px-4 py-3 text-gray-500 text-xs">
                  {b.approvedAt ? new Date(b.approvedAt).toLocaleDateString("ja-JP") : "-"}
                  {b.approver && <span className="ml-1 text-gray-400">({b.approver.name})</span>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost" size="sm"
                      onClick={() => router.push(`/budget/${b.id}/input`)}
                      className="h-7 px-2 text-xs"
                    >
                      <FileEdit className="h-3.5 w-3.5 mr-1" />入力
                      <ChevronRight className="h-3 w-3" />
                    </Button>
                    {isAdmin && b.status === "DRAFT" && (
                      <Button variant="ghost" size="sm" onClick={() => handleActivate(b.id)}
                        className="h-7 px-2 text-xs text-green-700">
                        <CheckCircle className="h-3.5 w-3.5 mr-1" />有効化
                      </Button>
                    )}
                    {isAdmin && b.status === "ACTIVE" && (
                      <Button variant="ghost" size="sm" onClick={() => handleArchive(b.id)}
                        className="h-7 px-2 text-xs text-orange-600">
                        <Archive className="h-3.5 w-3.5 mr-1" />ｱｰｶｲﾌﾞ
                      </Button>
                    )}
                    {isAdmin && (
                      <Button variant="ghost" size="sm"
                        onClick={() => { setCopyTargetId(b.id); setCopyLabel(`${b.versionLabel}（コピー）`); }}
                        className="h-7 px-2 text-xs">
                        <Copy className="h-3.5 w-3.5 mr-1" />コピー
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* コピーダイアログ */}
      <Dialog open={!!copyTargetId} onOpenChange={(o) => !o && setCopyTargetId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>予算をコピー</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600">
            <span className="font-mono">{copyTarget?.budgetNumber}</span> の明細をコピーして新しい予算を作成します。
          </p>
          <div className="space-y-1.5">
            <Label>新しいバージョン名 *</Label>
            <Input value={copyLabel} onChange={(e) => setCopyLabel(e.target.value)} />
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCopyTargetId(null)}>キャンセル</Button>
            <Button onClick={() => copyTargetId && handleCopy(copyTargetId)}
              disabled={loading || !copyLabel}>
              {loading ? "コピー中..." : "コピーして作成"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
