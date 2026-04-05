"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button }   from "@/components/ui/button";
import { Input }    from "@/components/ui/input";
import { Label }    from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, ExternalLink } from "lucide-react";

// ── 型定義 ──────────────────────────────────────────────

export interface ApprovalRef { id?: string; refNumber: string; url: string }

export interface ItemFormData {
  departmentId: string;
  accountId:    string;
  description:  string;
  vendor:       string;
  assignedTo:   string;
  note1:        string;
  note2:        string;
  months:       Record<string, string>; // yearMonth → 百万円文字列
  approvalRefs: ApprovalRef[];
}

interface BudgetItemSummary {
  id:          string;
  departmentId: string;
  accountId:    string;
  description:  string | null;
  vendor:       string | null;
  assignedTo:   string | null;
  note1:        string | null;
  note2:        string | null;
  monthAmounts: Record<string, number>; // yearMonth → yen
  approvalRefs: ApprovalRef[];
}

interface Props {
  open:        boolean;
  onClose:     () => void;
  onSave:      (data: ItemFormData) => Promise<void>;
  item:        BudgetItemSummary | null; // null = 新規
  departments: { id: string; code: string; name: string }[];
  accounts:    { id: string; code: string; name: string; category: string; parentId: string | null }[];
  fiscalMonths: string[];
}

const CATEGORY_LABEL: Record<string, string> = {
  REVENUE: "収益", EXPENSE: "費用", ASSET: "資産", LIABILITY: "負債",
};

const yenToMillion = (yen: number) => {
  if (yen === 0) return "";
  const m = yen / 1_000_000;
  return m.toFixed(6).replace(/\.?0+$/, "");
};

const monthLabel = (ym: string) => {
  const m = parseInt(ym.split("-")[1]);
  return `${m}月`;
};

// ── コンポーネント ──────────────────────────────────────

export function ItemModal({ open, onClose, onSave, item, departments, accounts, fiscalMonths }: Props) {
  const isNew = item === null;

  const blank = (): ItemFormData => ({
    departmentId: departments[0]?.id ?? "",
    accountId:    "",
    description:  "",
    vendor:       "",
    assignedTo:   "",
    note1:        "",
    note2:        "",
    months:       {},
    approvalRefs: [],
  });

  const [form, setForm] = useState<ItemFormData>(blank());
  const [saving, setSaving] = useState(false);

  // item が変わったらフォームを初期化
  useEffect(() => {
    if (!open) return;
    if (isNew) {
      setForm(blank());
    } else {
      setForm({
        departmentId: item.departmentId,
        accountId:    item.accountId,
        description:  item.description  ?? "",
        vendor:       item.vendor       ?? "",
        assignedTo:   item.assignedTo   ?? "",
        note1:        item.note1        ?? "",
        note2:        item.note2        ?? "",
        months: Object.fromEntries(
          Object.entries(item.monthAmounts).map(([ym, yen]) => [ym, yenToMillion(yen)])
        ),
        approvalRefs: item.approvalRefs.map((r) => ({ ...r })),
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item]);

  const set = <K extends keyof ItemFormData>(key: K, value: ItemFormData[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const setMonth = (ym: string, v: string) =>
    setForm((prev) => ({ ...prev, months: { ...prev.months, [ym]: v } }));

  const addRef = () =>
    set("approvalRefs", [...form.approvalRefs, { refNumber: "", url: "" }]);

  const updateRef = (i: number, field: keyof ApprovalRef, v: string) =>
    set(
      "approvalRefs",
      form.approvalRefs.map((r, idx) => (idx === i ? { ...r, [field]: v } : r))
    );

  const removeRef = (i: number) =>
    set("approvalRefs", form.approvalRefs.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    if (!form.departmentId || !form.accountId) return;
    setSaving(true);
    try { await onSave(form); onClose(); }
    finally { setSaving(false); }
  };

  // 年度合計（フォーム内）
  const yearTotal = fiscalMonths.reduce((sum, ym) => {
    const v = parseFloat(form.months[ym] ?? "0");
    return sum + (isNaN(v) ? 0 : v);
  }, 0);

  // account group for select
  const groupedAccounts = accounts.reduce<Record<string, typeof accounts>>(
    (acc, a) => {
      const cat = a.category;
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(a);
      return acc;
    },
    {}
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "案件追加" : "案件編集"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* 部門・科目 */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>部門 <span className="text-red-500">*</span></Label>
              <Select value={form.departmentId} onValueChange={(v) => set("departmentId", v)}>
                <SelectTrigger>
                  <SelectValue placeholder="部門を選択" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.code} {d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>勘定科目 <span className="text-red-500">*</span></Label>
              <Select value={form.accountId} onValueChange={(v) => set("accountId", v)}>
                <SelectTrigger>
                  <SelectValue placeholder="科目を選択" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(groupedAccounts).map(([cat, accs]) => (
                    <div key={cat}>
                      <div className="px-2 py-1.5 text-[10px] font-semibold text-gray-400 uppercase">
                        {CATEGORY_LABEL[cat]}
                      </div>
                      {accs.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.code} {a.name}
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 案件内容・取引先・担当者 */}
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-3 space-y-1">
              <Label>案件内容</Label>
              <Input
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="案件の概要・目的を入力"
              />
            </div>
            <div className="space-y-1">
              <Label>取引先</Label>
              <Input
                value={form.vendor}
                onChange={(e) => set("vendor", e.target.value)}
                placeholder="取引先名"
              />
            </div>
            <div className="space-y-1">
              <Label>予算担当者</Label>
              <Input
                value={form.assignedTo}
                onChange={(e) => set("assignedTo", e.target.value)}
                placeholder="担当者名"
              />
            </div>
          </div>

          {/* 稟議番号 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>稟議番号</Label>
              <button
                type="button"
                onClick={addRef}
                className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1"
              >
                <Plus className="h-3 w-3" /> 追加
              </button>
            </div>
            {form.approvalRefs.length === 0 && (
              <p className="text-xs text-gray-400">稟議番号が未登録です。「追加」ボタンで入力できます。</p>
            )}
            {form.approvalRefs.map((ref, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  value={ref.refNumber}
                  onChange={(e) => updateRef(i, "refNumber", e.target.value)}
                  placeholder="稟議番号（例: 2026-A-001）"
                  className="w-44"
                />
                <Input
                  value={ref.url}
                  onChange={(e) => updateRef(i, "url", e.target.value)}
                  placeholder="リンクURL（任意）"
                  className="flex-1"
                />
                {ref.url && (
                  <a href={ref.url} target="_blank" rel="noopener noreferrer" className="text-blue-500">
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
                <button type="button" onClick={() => removeRef(i)} className="text-red-400 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* 月次金額（百万円） */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>月次予算額（百万円）</Label>
              <span className="text-xs text-gray-500">
                年度合計: <strong>{yearTotal.toFixed(2)} 百万円</strong>
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {fiscalMonths.map((ym) => (
                <div key={ym} className="space-y-0.5">
                  <p className="text-[10px] text-gray-500 text-center">{monthLabel(ym)}</p>
                  <input
                    type="number"
                    step="0.000001"
                    min="0"
                    value={form.months[ym] ?? ""}
                    onChange={(e) => setMonth(ym, e.target.value)}
                    placeholder="0"
                    className="w-full text-right text-xs border border-gray-200 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                </div>
              ))}
            </div>
            <p className="text-[10px] text-gray-400">※ 百万円単位で入力（例: 1.5 = 150万円、小数点以下6桁まで入力可）</p>
          </div>

          {/* 特記事項 */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>特記事項1</Label>
              <Textarea
                value={form.note1}
                onChange={(e) => set("note1", e.target.value)}
                placeholder="特記事項・備考を入力"
              />
            </div>
            <div className="space-y-1">
              <Label>特記事項2</Label>
              <Textarea
                value={form.note2}
                onChange={(e) => set("note2", e.target.value)}
                placeholder="特記事項・備考を入力"
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>キャンセル</Button>
          <Button
            onClick={handleSave}
            disabled={saving || !form.departmentId || !form.accountId}
          >
            {saving ? "保存中..." : "保存"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
