"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Lock, Unlock, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { SnapshotStatus } from "@/app/generated/prisma/client";

interface Snapshot {
  id: string;
  yearMonth: string;
  status: SnapshotStatus;
  closedAt: string | null;
  closer: { name: string } | null;
  budget: { budgetNumber: string; versionLabel: string };
  _count: { details: number };
}

interface ActiveBudget {
  budgetNumber: string;
  versionLabel: string;
  fiscalYear: { year: number };
}

// 直近24か月の選択肢を生成
function buildMonthOptions(): string[] {
  const opts: string[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    opts.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return opts;
}

export function ClosingClient({
  snapshots: initial,
  activeBudget,
}: {
  snapshots: Snapshot[];
  activeBudget: ActiveBudget | null;
}) {
  const router = useRouter();
  const [snapshots, setSnapshots] = useState(initial);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
  });
  const [loading, setLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const months = buildMonthOptions();
  const existingSnap = snapshots.find((s) => s.yearMonth === selectedMonth);
  const isClosed = existingSnap?.status === "CLOSED";

  async function handleClose() {
    if (!confirm(`${selectedMonth} の月次締めを実行しますか？\n予算・実績・予測が固定されます。`)) return;
    setLoading("close");
    setMessage(null);
    const res = await fetch("/api/closing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ yearMonth: selectedMonth }),
    });
    setLoading(null);
    if (!res.ok) {
      const d = await res.json();
      setMessage({ type: "error", text: d.error });
      return;
    }
    const data = await res.json();
    setMessage({
      type: "success",
      text: `${selectedMonth} の締め処理が完了しました（${data.detailCount} 件, ${data.budgetNumber}）`,
    });
    router.refresh();
    // 一覧を再取得
    const listRes = await fetch("/api/closing");
    if (listRes.ok) setSnapshots(await listRes.json());
  }

  async function handleReopen(yearMonth: string) {
    if (!confirm(`${yearMonth} の締め戻しを実行しますか？\nスナップショットは保持されますが編集可能な状態に戻ります。`)) return;
    setLoading("reopen-" + yearMonth);
    setMessage(null);
    const res = await fetch(`/api/closing/${yearMonth}/reopen`, { method: "POST" });
    setLoading(null);
    if (!res.ok) {
      const d = await res.json();
      setMessage({ type: "error", text: d.error });
      return;
    }
    setMessage({ type: "success", text: `${yearMonth} を締め戻しました` });
    setSnapshots((p) =>
      p.map((s) => (s.yearMonth === yearMonth ? { ...s, status: "REOPENED" as SnapshotStatus } : s))
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {/* 締め実行パネル */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <h2 className="text-base font-semibold text-gray-800">締め処理を実行</h2>

        {activeBudget && (
          <div className="text-sm text-gray-600 bg-blue-50 border border-blue-100 rounded px-3 py-2">
            使用予算: <span className="font-mono font-medium">{activeBudget.budgetNumber}</span>{" "}
            <span className="text-gray-500">{activeBudget.versionLabel}</span>
          </div>
        )}

        <div className="flex items-end gap-3">
          <div className="space-y-1.5 flex-1">
            <label className="text-sm font-medium text-gray-700">対象年月</label>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => {
                  const snap = snapshots.find((s) => s.yearMonth === m);
                  return (
                    <SelectItem key={m} value={m}>
                      {m}
                      {snap?.status === "CLOSED"   && " ✓ 締め済み"}
                      {snap?.status === "REOPENED" && " ↺ 締め戻し済み"}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          <Button
            onClick={handleClose}
            disabled={!!loading || !activeBudget || isClosed}
            className="bg-blue-700 hover:bg-blue-800"
          >
            {loading === "close" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            {isClosed ? "締め済み" : "月次締めを実行"}
          </Button>
        </div>

        {message && (
          <div className={`flex items-start gap-2 rounded-lg px-4 py-3 text-sm ${
            message.type === "success"
              ? "bg-green-50 border border-green-200 text-green-800"
              : "bg-red-50 border border-red-200 text-red-700"
          }`}>
            {message.type === "success"
              ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              : <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />}
            {message.text}
          </div>
        )}
      </div>

      {/* スナップショット一覧 */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <div className="bg-gray-50 border-b border-gray-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-700">スナップショット一覧</h2>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50">
              <th className="text-left px-4 py-2.5 font-medium text-gray-500">年月</th>
              <th className="text-left px-4 py-2.5 font-medium text-gray-500">ステータス</th>
              <th className="text-left px-4 py-2.5 font-medium text-gray-500">予算番号</th>
              <th className="text-left px-4 py-2.5 font-medium text-gray-500">締め日時</th>
              <th className="text-left px-4 py-2.5 font-medium text-gray-500">実行者</th>
              <th className="text-right px-4 py-2.5 font-medium text-gray-500">明細</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {snapshots.length === 0 && (
              <tr>
                <td colSpan={7} className="text-center py-8 text-gray-400">
                  締め処理の履歴がありません
                </td>
              </tr>
            )}
            {snapshots.map((s) => (
              <tr key={s.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium text-gray-900">{s.yearMonth}</td>
                <td className="px-4 py-3">
                  {s.status === "CLOSED" ? (
                    <span className="inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full bg-blue-100 text-blue-700 font-medium">
                      <Lock className="h-3 w-3" />締め済み
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-medium">
                      <Unlock className="h-3 w-3" />締め戻し
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-gray-600">{s.budget.budgetNumber}</td>
                <td className="px-4 py-3 text-xs text-gray-500">
                  {s.closedAt ? new Date(s.closedAt).toLocaleString("ja-JP") : "-"}
                </td>
                <td className="px-4 py-3 text-gray-600">{s.closer?.name ?? "-"}</td>
                <td className="px-4 py-3 text-right text-gray-600">{s._count.details.toLocaleString()}</td>
                <td className="px-4 py-3 text-right">
                  {s.status === "CLOSED" && (
                    <Button
                      variant="ghost" size="sm"
                      onClick={() => handleReopen(s.yearMonth)}
                      disabled={loading === `reopen-${s.yearMonth}`}
                      className="text-amber-600 hover:text-amber-800 text-xs h-7 px-2"
                    >
                      {loading === `reopen-${s.yearMonth}`
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Unlock className="h-3.5 w-3.5" />}
                      締め戻し
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
