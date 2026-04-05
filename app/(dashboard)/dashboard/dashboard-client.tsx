"use client";

import { useState, useEffect } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatYearMonth } from "@/lib/fiscal-months";
import {
  TrendingUp, TrendingDown, Minus, AlertTriangle, AlertCircle, Info, Loader2,
} from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";

// ── 型定義 ──────────────────────────────────────────────

interface Department { id: string; name: string }

interface CategoryAgg { budget: number; actual: number; forecast: number; variance: number }

interface DashboardData {
  latestYearMonth: string | null;
  departments: Department[];
  summary: {
    revenue: CategoryAgg;
    expense: CategoryAgg;
    net: { budget: number; actual: number; forecast: number };
  } | null;
  diffSummary: {
    hasPrev: boolean;
    prevYearMonth: string;
    budgetDiff: number;
    actualDiff: number;
    forecastDiff: number;
  } | null;
  top5Variances: {
    accountId: string; accountCode: string; accountName: string; accountCategory: string;
    budgetAmount: number; actualAmount: number; variance: number;
  }[];
  monthlyTrend: { yearMonth: string; budgetAmount: number; actualAmount: number; forecastAmount: number }[];
  alerts: { type: string; message: string; severity: "error" | "warning" | "info" }[];
  activeBudget: { budgetNumber: string; versionLabel: string } | null;
  lastImportedAt: string | null;
}

const ALL_DEPT = "__all__";

// ── ユーティリティ ──────────────────────────────────────

const fmt = (n: number) => n.toLocaleString("ja-JP");
const fmtMan = (n: number) => {
  const man = Math.round(n / 10000);
  return man.toLocaleString("ja-JP") + "万円";
};

function DiffBadge({ value }: { value: number }) {
  if (value === 0) return <span className="text-gray-400 text-xs flex items-center gap-0.5"><Minus className="h-3 w-3" />0</span>;
  const positive = value > 0;
  return (
    <span className={`text-xs flex items-center gap-0.5 font-medium ${positive ? "text-blue-600" : "text-red-600"}`}>
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? "+" : ""}{fmt(value)}
    </span>
  );
}

// ── KPIカード ───────────────────────────────────────────

function KpiCard({
  label, actual, budget, forecast, variance, color,
}: {
  label: string; actual: number; budget: number; forecast: number; variance: number;
  color: "blue" | "red" | "green";
}) {
  const colorMap = {
    blue:  { bg: "bg-blue-50",  border: "border-blue-100",  text: "text-blue-700",  val: "text-blue-900" },
    red:   { bg: "bg-red-50",   border: "border-red-100",   text: "text-red-700",   val: "text-red-900" },
    green: { bg: "bg-green-50", border: "border-green-100", text: "text-green-700", val: "text-green-900" },
  };
  const c = colorMap[color];
  const pct = budget !== 0 ? Math.round((actual / budget) * 100) : null;
  const varPositive = variance >= 0;

  return (
    <div className={`rounded-xl border ${c.border} ${c.bg} p-4 space-y-2`}>
      <p className={`text-xs font-medium ${c.text}`}>{label}</p>
      <p className={`text-2xl font-bold ${c.val}`}>{fmtMan(actual)}</p>
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>予算 {fmtMan(budget)}</span>
        {pct != null && <span className="font-medium">{pct}%</span>}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-gray-400">予測 {fmtMan(forecast)}</span>
        <span className={`font-medium ${varPositive ? "text-green-600" : "text-red-600"}`}>
          差異 {varPositive ? "+" : ""}{fmt(variance)}
        </span>
      </div>
    </div>
  );
}

// ── 差異サマリカード ────────────────────────────────────

function DiffCard({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-3">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <DiffBadge value={value} />
      <p className="text-[10px] text-gray-400 mt-1">{sub}</p>
    </div>
  );
}

// ── アラートバナー ──────────────────────────────────────

function AlertBanner({ alerts }: { alerts: DashboardData["alerts"] }) {
  if (!alerts.length) return null;
  const icons = {
    error:   <AlertCircle   className="h-4 w-4 shrink-0 text-red-500" />,
    warning: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />,
    info:    <Info          className="h-4 w-4 shrink-0 text-blue-500" />,
  };
  const bgMap = {
    error: "bg-red-50 border-red-200 text-red-700",
    warning: "bg-amber-50 border-amber-200 text-amber-700",
    info: "bg-blue-50 border-blue-200 text-blue-700",
  };
  return (
    <div className="space-y-2">
      {alerts.map((a, i) => (
        <div key={i} className={`flex items-start gap-2 border rounded-lg px-3 py-2 text-xs ${bgMap[a.severity]}`}>
          {icons[a.severity]}
          <span>{a.message}</span>
        </div>
      ))}
    </div>
  );
}

// ── カスタムTooltip ─────────────────────────────────────

function ChartTooltip({ active, payload, label }: {
  active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-sm px-3 py-2 text-xs space-y-1">
      <p className="font-medium text-gray-700">{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }}>{p.name}: {fmt(p.value)}</p>
      ))}
    </div>
  );
}

// ── メインコンポーネント ────────────────────────────────

export function DashboardClient({ userName }: { userName: string }) {
  const [deptId, setDeptId]   = useState(ALL_DEPT);
  const [data, setData]       = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (deptId !== ALL_DEPT) params.set("departmentId", deptId);
    fetch(`/api/dashboard?${params}`)
      .then(async (r) => {
        const text = await r.text();
        if (!text) throw new Error(`Empty response (status ${r.status})`);
        const json = JSON.parse(text);
        if (!r.ok) throw new Error(json.error ?? `HTTP ${r.status}`);
        return json;
      })
      .then(setData)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [deptId]);

  const departments = data?.departments ?? [];

  return (
    <div className="space-y-6">
      {/* ヘッダー */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">ダッシュボード</h1>
          <p className="text-sm text-gray-500 mt-0.5">ようこそ、{userName} さん</p>
        </div>
        <div className="flex items-center gap-3">
          {data?.activeBudget && (
            <span className="text-xs text-gray-500 bg-gray-100 rounded-full px-3 py-1">
              有効予算: {data.activeBudget.budgetNumber}（{data.activeBudget.versionLabel}）
            </span>
          )}
          <Select value={deptId} onValueChange={setDeptId}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_DEPT}>全社合計</SelectItem>
              {departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
        </div>
      </div>

      {/* エラー表示 */}
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          データの取得に失敗しました: {error}
        </div>
      )}

      {/* アラート */}
      {data && <AlertBanner alerts={data.alerts} />}

      {/* 対象月ラベル */}
      {data?.latestYearMonth && (
        <p className="text-xs text-gray-400">
          対象月: <strong className="text-gray-600">{formatYearMonth(data.latestYearMonth)}</strong>
          {data.lastImportedAt && (
            <span className="ml-3">最終取込: {new Date(data.lastImportedAt).toLocaleDateString("ja-JP")}</span>
          )}
        </p>
      )}

      {/* 予実サマリカード */}
      {data?.summary ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiCard
            label="収益合計"
            actual={data.summary.revenue.actual}
            budget={data.summary.revenue.budget}
            forecast={data.summary.revenue.forecast}
            variance={data.summary.revenue.variance}
            color="blue"
          />
          <KpiCard
            label="費用合計"
            actual={data.summary.expense.actual}
            budget={data.summary.expense.budget}
            forecast={data.summary.expense.forecast}
            variance={data.summary.expense.variance}
            color="red"
          />
          <KpiCard
            label="純利益（収益 - 費用）"
            actual={data.summary.net.actual}
            budget={data.summary.net.budget}
            forecast={data.summary.net.forecast}
            variance={data.summary.net.actual - data.summary.net.budget}
            color="green"
          />
        </div>
      ) : (
        !loading && (
          <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-8 text-center text-sm text-gray-400">
            締め済みスナップショットがありません
          </div>
        )
      )}

      {/* 前回差異サマリ */}
      {data?.diffSummary && data.diffSummary.hasPrev && (
        <div>
          <p className="text-xs font-medium text-gray-500 mb-2">
            前回差異（{formatYearMonth(data.diffSummary.prevYearMonth)} → {formatYearMonth(data.latestYearMonth!)}）
          </p>
          <div className="grid grid-cols-3 gap-3">
            <DiffCard label="予算変化" value={data.diffSummary.budgetDiff} sub="今月予算 − 前月予算" />
            <DiffCard label="実績変化" value={data.diffSummary.actualDiff} sub="今月実績 − 前月実績" />
            <DiffCard label="予測変化" value={data.diffSummary.forecastDiff} sub="今月予測 − 前月予測" />
          </div>
        </div>
      )}

      {/* 月別推移グラフ + 差異トップ5 */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* 月別推移グラフ */}
          <div className="lg:col-span-3 bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm font-medium text-gray-700 mb-4">月別費用推移</p>
            {data.monthlyTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={data.monthlyTrend} margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis
                    dataKey="yearMonth"
                    tickFormatter={formatYearMonth}
                    tick={{ fontSize: 11, fill: "#9ca3af" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `${Math.round(v / 10000)}万`}
                    tick={{ fontSize: 11, fill: "#9ca3af" }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend
                    formatter={(val: string) => {
                      const labels: Record<string, string> = { budgetAmount: "予算", actualAmount: "実績", forecastAmount: "予測" };
                      return labels[val] ?? val;
                    }}
                    wrapperStyle={{ fontSize: 11 }}
                  />
                  <Line
                    type="monotone" dataKey="budgetAmount" name="budgetAmount"
                    stroke="#3b82f6" strokeWidth={1.5} strokeDasharray="5 3"
                    dot={false} activeDot={{ r: 4 }}
                  />
                  <Line
                    type="monotone" dataKey="actualAmount" name="actualAmount"
                    stroke="#374151" strokeWidth={2}
                    dot={{ r: 3, fill: "#374151" }} activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone" dataKey="forecastAmount" name="forecastAmount"
                    stroke="#7c3aed" strokeWidth={1.5} strokeDasharray="3 2"
                    dot={false} activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[240px] flex items-center justify-center text-sm text-gray-400">
                データがありません
              </div>
            )}
          </div>

          {/* 差異トップ5 */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm font-medium text-gray-700 mb-3">費用差異トップ5</p>
            {data.top5Variances.length > 0 ? (
              <div className="space-y-2">
                {data.top5Variances.map((row) => {
                  const isOver = row.variance < 0;
                  const pct = row.budgetAmount !== 0
                    ? Math.round((row.actualAmount / row.budgetAmount) * 100)
                    : null;
                  return (
                    <div key={row.accountId} className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-gray-700 truncate">
                          {row.accountCode} {row.accountName}
                        </p>
                        <div className="mt-0.5 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isOver ? "bg-red-400" : "bg-green-400"}`}
                            style={{ width: `${Math.min(pct ?? 0, 150)}%` }}
                          />
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-xs font-semibold ${isOver ? "text-red-600" : "text-green-600"}`}>
                          {isOver ? "" : "+"}{fmt(row.variance)}
                        </p>
                        {pct != null && (
                          <p className="text-[10px] text-gray-400">{pct}%</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-400 text-center py-8">データがありません</p>
            )}
            <p className="text-[10px] text-gray-400 mt-3">※ 差異 = 予算 − 実績（マイナス = 超過）</p>
          </div>
        </div>
      )}
    </div>
  );
}
