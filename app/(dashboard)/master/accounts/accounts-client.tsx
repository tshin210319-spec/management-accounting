"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil, Trash2, ChevronRight } from "lucide-react";
import { AccountCategory } from "@/app/generated/prisma/client";

interface Account {
  id: string;
  code: string;
  name: string;
  category: AccountCategory;
  parentId: string | null;
  isActive: boolean;
  sortOrder: number;
}

const CATEGORY_LABELS: Record<AccountCategory, string> = {
  REVENUE: "収益",
  EXPENSE: "費用",
  ASSET: "資産",
  LIABILITY: "負債",
};

const CATEGORY_COLORS: Record<AccountCategory, string> = {
  REVENUE: "bg-blue-50 text-blue-700",
  EXPENSE: "bg-red-50 text-red-700",
  ASSET: "bg-green-50 text-green-700",
  LIABILITY: "bg-orange-50 text-orange-700",
};

const NONE_VALUE = "__none__";

function buildTree(accounts: Account[]) {
  const map = new Map<string, Account & { children: Account[] }>();
  accounts.forEach((a) => map.set(a.id, { ...a, children: [] }));
  const roots: (Account & { children: Account[] })[] = [];
  map.forEach((a) => {
    if (a.parentId && map.has(a.parentId)) {
      map.get(a.parentId)!.children.push(a);
    } else {
      roots.push(a);
    }
  });
  return roots;
}

interface AccountFormData {
  code: string;
  name: string;
  category: string;
  parentId: string;
  sortOrder: string;
}

const emptyForm: AccountFormData = {
  code: "",
  name: "",
  category: "",
  parentId: NONE_VALUE,
  sortOrder: "0",
};

export function AccountsClient({ initialAccounts, isAdmin }: { initialAccounts: Account[]; isAdmin: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>(initialAccounts);
  const [form, setForm] = useState<AccountFormData>(emptyForm);
  const [editTarget, setEditTarget] = useState<Account | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const filteredAccounts =
    filterCategory === "ALL" ? accounts : accounts.filter((a) => a.category === filterCategory);

  const tree = buildTree(filteredAccounts);

  function openCreate() {
    setEditTarget(null);
    setForm(emptyForm);
    setError("");
    setDialogOpen(true);
  }

  function openEdit(account: Account) {
    setEditTarget(account);
    setForm({
      code: account.code,
      name: account.name,
      category: account.category,
      parentId: account.parentId ?? NONE_VALUE,
      sortOrder: String(account.sortOrder),
    });
    setError("");
    setDialogOpen(true);
  }

  async function handleSave() {
    setLoading(true);
    setError("");

    const payload = {
      code: form.code.trim(),
      name: form.name.trim(),
      category: form.category,
      parentId: form.parentId === NONE_VALUE ? null : form.parentId,
      sortOrder: Number(form.sortOrder),
    };

    try {
      if (editTarget) {
        const res = await fetch(`/api/master/accounts/${editTarget.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = await res.json();
          setError(data.error ?? "更新に失敗しました");
          return;
        }
        const updated = await res.json();
        setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      } else {
        const res = await fetch("/api/master/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = await res.json();
          setError(data.error ?? "登録に失敗しました");
          return;
        }
        const created = await res.json();
        setAccounts((prev) => [...prev, created]);
      }
      setDialogOpen(false);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleActive(account: Account) {
    const res = await fetch(`/api/master/accounts/${account.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !account.isActive }),
    });
    if (res.ok) {
      const updated = await res.json();
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/master/accounts/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error ?? "削除に失敗しました");
      return;
    }
    setAccounts((prev) => prev.filter((a) => a.id !== id));
    setDeleteTargetId(null);
  }

  const parentOptions = accounts.filter((a) => !editTarget || a.id !== editTarget.id);

  function renderTree(nodes: (Account & { children: Account[] })[], depth = 0) {
    return nodes.map((account) => (
      <div key={account.id}>
        <div
          className={`flex items-center gap-2 py-2.5 px-3 border-b border-gray-100 hover:bg-gray-50 ${
            !account.isActive ? "opacity-50" : ""
          }`}
        >
          {depth > 0 && (
            <span style={{ marginLeft: depth * 16 }} className="flex items-center">
              <ChevronRight className="h-3 w-3 text-gray-300" />
            </span>
          )}
          <span className="text-xs text-gray-400 w-16 shrink-0">{account.code}</span>
          <span className="text-sm text-gray-900 flex-1">{account.name}</span>
          <span className={`text-xs px-2 py-0.5 rounded shrink-0 ${CATEGORY_COLORS[account.category]}`}>
            {CATEGORY_LABELS[account.category]}
          </span>
          {!account.isActive && (
            <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded">無効</span>
          )}
          {isAdmin && (
            <div className="flex items-center gap-1 shrink-0">
              <Button variant="ghost" size="sm" onClick={() => openEdit(account)} className="h-7 px-2">
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleToggleActive(account)}
                className="h-7 px-2 text-xs"
              >
                {account.isActive ? "無効化" : "有効化"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDeleteTargetId(account.id)}
                className="h-7 px-2 text-red-500 hover:text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
        {account.children.length > 0 && renderTree(account.children as (Account & { children: Account[] })[], depth + 1)}
      </div>
    ));
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        {/* カテゴリフィルター */}
        <div className="flex gap-2">
          {["ALL", ...Object.keys(CATEGORY_LABELS)].map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCategory(cat)}
              className={`text-xs px-3 py-1.5 rounded-md border transition-colors ${
                filterCategory === cat
                  ? "border-blue-500 bg-blue-50 text-blue-700"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              {cat === "ALL" ? "すべて" : CATEGORY_LABELS[cat as AccountCategory]}
            </button>
          ))}
        </div>

        {isAdmin && (
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                科目を追加
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editTarget ? "科目を編集" : "科目を追加"}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="acc-code">科目コード *</Label>
                    <Input
                      id="acc-code"
                      value={form.code}
                      onChange={(e) => setForm({ ...form, code: e.target.value })}
                      placeholder="例: 4000"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="acc-sort">表示順</Label>
                    <Input
                      id="acc-sort"
                      type="number"
                      value={form.sortOrder}
                      onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="acc-name">科目名 *</Label>
                  <Input
                    id="acc-name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="例: 売上高"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>カテゴリ *</Label>
                  <Select
                    value={form.category}
                    onValueChange={(v) => setForm({ ...form, category: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="カテゴリを選択" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>親科目</Label>
                  <Select
                    value={form.parentId}
                    onValueChange={(v) => setForm({ ...form, parentId: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="（なし）" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_VALUE}>（なし）</SelectItem>
                      {parentOptions.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.code} - {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</p>}
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setDialogOpen(false)}>
                    キャンセル
                  </Button>
                  <Button
                    onClick={handleSave}
                    disabled={loading || !form.code || !form.name || !form.category}
                  >
                    {loading ? "保存中..." : "保存"}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="bg-white rounded-lg border border-gray-200">
        <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-gray-200 text-xs text-gray-500 font-medium rounded-t-lg">
          <span className="w-16 shrink-0">コード</span>
          <span className="flex-1">科目名</span>
          <span className="shrink-0 pr-2">カテゴリ</span>
        </div>
        {tree.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">勘定科目が登録されていません</p>
        ) : (
          renderTree(tree)
        )}
      </div>

      {/* 削除確認ダイアログ */}
      <Dialog open={!!deleteTargetId} onOpenChange={(o) => !o && setDeleteTargetId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>科目を削除しますか？</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600">この操作は取り消せません。予算データが存在する場合は削除できません。</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTargetId(null)}>
              キャンセル
            </Button>
            <Button variant="destructive" onClick={() => deleteTargetId && handleDelete(deleteTargetId)}>
              削除する
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
