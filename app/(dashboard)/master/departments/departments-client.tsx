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

interface Department {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  isActive: boolean;
  sortOrder: number;
}

interface DepartmentsClientProps {
  initialDepartments: Department[];
  isAdmin: boolean;
}

const NONE_VALUE = "__none__";

function buildTree(departments: Department[]) {
  const map = new Map<string, Department & { children: Department[] }>();
  departments.forEach((d) => map.set(d.id, { ...d, children: [] }));
  const roots: (Department & { children: Department[] })[] = [];
  map.forEach((d) => {
    if (d.parentId && map.has(d.parentId)) {
      map.get(d.parentId)!.children.push(d);
    } else {
      roots.push(d);
    }
  });
  return roots;
}

interface DeptFormData {
  code: string;
  name: string;
  parentId: string;
  sortOrder: string;
}

const emptyForm: DeptFormData = { code: "", name: "", parentId: NONE_VALUE, sortOrder: "0" };

export function DepartmentsClient({ initialDepartments, isAdmin }: DepartmentsClientProps) {
  const [departments, setDepartments] = useState<Department[]>(initialDepartments);
  const [form, setForm] = useState<DeptFormData>(emptyForm);
  const [editTarget, setEditTarget] = useState<Department | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const tree = buildTree(departments);

  function openCreate() {
    setEditTarget(null);
    setForm(emptyForm);
    setError("");
    setDialogOpen(true);
  }

  function openEdit(dept: Department) {
    setEditTarget(dept);
    setForm({
      code: dept.code,
      name: dept.name,
      parentId: dept.parentId ?? NONE_VALUE,
      sortOrder: String(dept.sortOrder),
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
      parentId: form.parentId === NONE_VALUE ? null : form.parentId,
      sortOrder: Number(form.sortOrder),
    };

    try {
      if (editTarget) {
        const res = await fetch(`/api/master/departments/${editTarget.id}`, {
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
        setDepartments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      } else {
        const res = await fetch("/api/master/departments", {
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
        setDepartments((prev) => [...prev, created]);
      }
      setDialogOpen(false);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleActive(dept: Department) {
    const res = await fetch(`/api/master/departments/${dept.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !dept.isActive }),
    });
    if (res.ok) {
      const updated = await res.json();
      setDepartments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/master/departments/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error ?? "削除に失敗しました");
      return;
    }
    setDepartments((prev) => prev.filter((d) => d.id !== id));
    setDeleteTargetId(null);
  }

  const parentOptions = departments.filter((d) => !editTarget || d.id !== editTarget.id);

  function renderTree(
    nodes: (Department & { children: Department[] })[],
    depth = 0
  ) {
    return nodes.map((dept) => (
      <div key={dept.id}>
        <div
          className={`flex items-center gap-2 py-2.5 px-3 border-b border-gray-100 hover:bg-gray-50 ${
            !dept.isActive ? "opacity-50" : ""
          }`}
        >
          {depth > 0 && (
            <span style={{ marginLeft: depth * 16 }} className="flex items-center">
              <ChevronRight className="h-3 w-3 text-gray-300" />
            </span>
          )}
          <span className="text-xs text-gray-400 w-16 shrink-0">{dept.code}</span>
          <span className="text-sm text-gray-900 flex-1">{dept.name}</span>
          {!dept.isActive && (
            <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded">無効</span>
          )}
          {isAdmin && (
            <div className="flex items-center gap-1 shrink-0">
              <Button variant="ghost" size="sm" onClick={() => openEdit(dept)} className="h-7 px-2">
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleToggleActive(dept)}
                className="h-7 px-2 text-xs"
              >
                {dept.isActive ? "無効化" : "有効化"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDeleteTargetId(dept.id)}
                className="h-7 px-2 text-red-500 hover:text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
        {dept.children.length > 0 && renderTree(dept.children as (Department & { children: Department[] })[], depth + 1)}
      </div>
    ));
  }

  return (
    <div>
      <div className="flex justify-end mb-4">
        {isAdmin && (
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                部門を追加
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editTarget ? "部門を編集" : "部門を追加"}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="code">部門コード *</Label>
                    <Input
                      id="code"
                      value={form.code}
                      onChange={(e) => setForm({ ...form, code: e.target.value })}
                      placeholder="例: 10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sortOrder">表示順</Label>
                    <Input
                      id="sortOrder"
                      type="number"
                      value={form.sortOrder}
                      onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="name">部門名 *</Label>
                  <Input
                    id="name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="例: 営業部"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>親部門</Label>
                  <Select
                    value={form.parentId}
                    onValueChange={(v) => setForm({ ...form, parentId: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="（なし）" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_VALUE}>（なし）</SelectItem>
                      {parentOptions.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.code} - {d.name}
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
                  <Button onClick={handleSave} disabled={loading || !form.code || !form.name}>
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
          <span className="flex-1">部門名</span>
        </div>
        {tree.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">部門が登録されていません</p>
        ) : (
          renderTree(tree)
        )}
      </div>

      {/* 削除確認ダイアログ */}
      <Dialog open={!!deleteTargetId} onOpenChange={(o) => !o && setDeleteTargetId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>部門を削除しますか？</DialogTitle>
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
