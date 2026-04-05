"use client";

import { useState, useRef, useCallback } from "react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Upload, FileSpreadsheet, ChevronRight, CheckCircle2,
  AlertCircle, AlertTriangle, Save, Trash2, RotateCcw,
} from "lucide-react";

// --------- 型 ---------
interface Template {
  id: string;
  name: string;
  columnMapping: Record<string, string>; // { deptCode: "A", accountCode: "B", yearMonth: "C", amount: "D" }
}

interface ParsedRow {
  rowIndex: number;
  deptCode: string;
  accountCode: string;
  yearMonth: string;
  amount: number;
  raw: Record<string, unknown>;
}

interface ValidatedRow extends ParsedRow {
  status: "ok" | "error";
  errors: string[];
  departmentId?: string;
  accountId?: string;
  departmentName?: string;
  accountName?: string;
}

type Step = "upload" | "mapping" | "preview" | "done";

// マッピングフィールド定義
const FIELDS = [
  { key: "deptCode",    label: "部門コード", required: true },
  { key: "accountCode", label: "科目コード",  required: true },
  { key: "yearMonth",   label: "年月",        required: true },
  { key: "amount",      label: "金額",         required: true },
] as const;

type FieldKey = (typeof FIELDS)[number]["key"];

// --------- コンポーネント ---------
export function ImportWizard({ initialTemplates }: { initialTemplates: Template[] }) {
  const [step, setStep] = useState<Step>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<FieldKey, string>>({
    deptCode: "", accountCode: "", yearMonth: "", amount: "",
  });
  const [headerRow, setHeaderRow] = useState(1); // 何行目がヘッダーか
  const [templates, setTemplates] = useState<Template[]>(initialTemplates);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [saveTemplateName, setSaveTemplateName] = useState("");
  const [validated, setValidated] = useState<ValidatedRow[]>([]);
  const [okCount, setOkCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [overwrite, setOverwrite] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ imported: number; skipped: number; batchId: string } | null>(null);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --------- Step 1: ファイル読み込み ---------
  const handleFile = useCallback((f: File) => {
    setFile(f);
    setError("");
    const reader = new FileReader();
    reader.onload = (e) => {
      const data = new Uint8Array(e.target?.result as ArrayBuffer);
      const wb = XLSX.read(data, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: "",
        raw: false,
      });

      if (jsonRows.length === 0) { setError("シートにデータがありません"); return; }

      // ヘッダー行を取り出す（デフォルト1行目）
      const hRow = (jsonRows[headerRow - 1] ?? []) as string[];
      const hdrs = hRow.map((h, i) => String(h || `列${i + 1}`));
      setHeaders(hdrs);

      // データ行
      const dataRows = jsonRows.slice(headerRow).map((row, i) => {
        const rowArr = row as unknown[];
        const obj: Record<string, unknown> = {};
        hdrs.forEach((h, j) => { obj[h] = rowArr[j] ?? ""; });
        obj["__rowIndex"] = i + headerRow + 1;
        return obj;
      }).filter((row) => hdrs.some((h) => String(row[h] ?? "").trim() !== ""));

      setRawRows(dataRows);
    };
    reader.readAsArrayBuffer(f);
  }, [headerRow]);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f && (f.name.endsWith(".xlsx") || f.name.endsWith(".xls") || f.name.endsWith(".csv"))) {
      handleFile(f);
    } else {
      setError("xlsx / xls / csv ファイルを選択してください");
    }
  }

  function applyTemplate(templateId: string) {
    const t = templates.find((t) => t.id === templateId);
    if (!t) return;
    setMapping(t.columnMapping as Record<FieldKey, string>);
    setSelectedTemplateId(templateId);
  }

  // --------- Step 2→3: バリデーション ---------
  async function handleValidate() {
    if (!FIELDS.every((f) => !f.required || mapping[f.key])) {
      setError("必須項目をすべてマッピングしてください");
      return;
    }
    setLoading(true);
    setError("");

    const rows: ParsedRow[] = rawRows.map((row, i) => ({
      rowIndex: (row["__rowIndex"] as number) ?? i + 2,
      deptCode:    String(row[mapping.deptCode]    ?? "").trim(),
      accountCode: String(row[mapping.accountCode] ?? "").trim(),
      yearMonth:   String(row[mapping.yearMonth]   ?? "").trim(),
      amount:      parseFloat(String(row[mapping.amount] ?? "0").replace(/[,，¥￥\s]/g, "")) || 0,
      raw: row,
    }));

    const res = await fetch("/api/actuals/import/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows }),
    });
    setLoading(false);

    if (!res.ok) { setError("バリデーションに失敗しました"); return; }
    const data = await res.json();
    setValidated(data.validated);
    setOkCount(data.okCount);
    setErrorCount(data.errorCount);
    setStep("preview");
  }

  // --------- Step 3→4: 取込実行 ---------
  async function handleExecute() {
    setLoading(true);
    setError("");
    const res = await fetch("/api/actuals/import/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rows: validated.filter((r) => r.status === "ok"),
        fileName: file?.name ?? "unknown.xlsx",
        overwrite,
      }),
    });
    setLoading(false);
    if (!res.ok) { const d = await res.json(); setError(d.error); return; }
    const data = await res.json();
    setResult(data);
    setStep("done");
  }

  // --------- テンプレート保存 ---------
  async function handleSaveTemplate() {
    if (!saveTemplateName.trim()) return;
    const res = await fetch("/api/actuals/import/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: saveTemplateName, columnMapping: mapping }),
    });
    if (res.ok) {
      const t = await res.json();
      setTemplates((p) => [t, ...p]);
      setSaveTemplateName("");
    }
  }

  async function handleDeleteTemplate(id: string) {
    await fetch(`/api/actuals/import/templates/${id}`, { method: "DELETE" });
    setTemplates((p) => p.filter((t) => t.id !== id));
    if (selectedTemplateId === id) setSelectedTemplateId("");
  }

  function reset() {
    setStep("upload");
    setFile(null);
    setHeaders([]);
    setRawRows([]);
    setValidated([]);
    setResult(null);
    setError("");
    setMapping({ deptCode: "", accountCode: "", yearMonth: "", amount: "" });
  }

  // --------- ステップインジケーター ---------
  const STEPS: { key: Step; label: string }[] = [
    { key: "upload",  label: "ファイル選択" },
    { key: "mapping", label: "列マッピング" },
    { key: "preview", label: "プレビュー" },
    { key: "done",    label: "完了" },
  ];
  const stepIdx = STEPS.findIndex((s) => s.key === step);

  return (
    <div className="space-y-6 max-w-5xl">
      {/* ステップインジケーター */}
      <div className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <div key={s.key} className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5 text-sm font-medium ${
              i < stepIdx ? "text-green-600" :
              i === stepIdx ? "text-blue-600" : "text-gray-400"
            }`}>
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                i < stepIdx  ? "bg-green-100 text-green-600" :
                i === stepIdx ? "bg-blue-100 text-blue-700"  : "bg-gray-100 text-gray-400"
              }`}>
                {i < stepIdx ? "✓" : i + 1}
              </div>
              {s.label}
            </div>
            {i < STEPS.length - 1 && <ChevronRight className="h-4 w-4 text-gray-300" />}
          </div>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ========== Step 1: アップロード ========== */}
      {step === "upload" && (
        <div className="space-y-4">
          <div
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-gray-300 rounded-lg p-12 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/30 transition-colors"
          >
            <FileSpreadsheet className="h-10 w-10 mx-auto text-gray-400 mb-3" />
            <p className="text-gray-600 font-medium">ファイルをドロップ、またはクリックして選択</p>
            <p className="text-sm text-gray-400 mt-1">.xlsx / .xls / .csv に対応</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
            />
          </div>

          {file && (
            <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-green-800">{file.name}</p>
                <p className="text-xs text-green-600">{rawRows.length} 行読み込み済み・{headers.length} 列</p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3">
            <Label className="shrink-0">ヘッダー行</Label>
            <Input
              type="number" min={1} max={10}
              value={headerRow}
              onChange={(e) => setHeaderRow(Number(e.target.value))}
              className="w-20"
            />
            <span className="text-sm text-gray-500">行目（通常は1）</span>
          </div>

          <Button
            onClick={() => setStep("mapping")}
            disabled={!file || rawRows.length === 0}
          >
            次へ: 列マッピング <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* ========== Step 2: 列マッピング ========== */}
      {step === "mapping" && (
        <div className="space-y-6">
          {/* テンプレート選択 */}
          <div className="bg-gray-50 rounded-lg border border-gray-200 p-4 space-y-3">
            <p className="text-sm font-medium text-gray-700">保存済みテンプレートを使用</p>
            <div className="flex items-center gap-2">
              <Select value={selectedTemplateId} onValueChange={applyTemplate}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="テンプレートを選択..." />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedTemplateId && (
                <Button
                  variant="ghost" size="sm"
                  onClick={() => handleDeleteTemplate(selectedTemplateId)}
                  className="text-red-500 hover:text-red-700"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {/* 列マッピング */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
            <p className="text-sm font-medium text-gray-700 mb-4">
              Excelの各列を項目に対応させてください
            </p>
            <div className="grid grid-cols-2 gap-4">
              {FIELDS.map((f) => (
                <div key={f.key} className="space-y-1.5">
                  <Label>
                    {f.label}
                    {f.required && <span className="text-red-500 ml-1">*</span>}
                  </Label>
                  <Select
                    value={mapping[f.key]}
                    onValueChange={(v) => setMapping((p) => ({ ...p, [f.key]: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="列を選択..." />
                    </SelectTrigger>
                    <SelectContent>
                      {headers.map((h) => (
                        <SelectItem key={h} value={h}>{h}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </div>

          {/* プレビュー（先頭3行） */}
          {rawRows.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <p className="text-xs text-gray-500 px-3 py-2 bg-gray-50 border-b">先頭3行プレビュー</p>
              <table className="text-xs w-full">
                <thead>
                  <tr className="bg-gray-50">
                    {headers.map((h) => (
                      <th key={h} className={`px-3 py-2 text-left font-medium border-r border-gray-100 ${
                        Object.values(mapping).includes(h) ? "text-blue-600 bg-blue-50" : "text-gray-500"
                      }`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rawRows.slice(0, 3).map((row, i) => (
                    <tr key={i} className="border-t border-gray-100">
                      {headers.map((h) => (
                        <td key={h} className="px-3 py-1.5 border-r border-gray-100 text-gray-700">
                          {String(row[h] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* テンプレート保存 */}
          <div className="flex items-center gap-2">
            <Input
              value={saveTemplateName}
              onChange={(e) => setSaveTemplateName(e.target.value)}
              placeholder="テンプレート名を入力して保存..."
              className="flex-1"
            />
            <Button variant="outline" onClick={handleSaveTemplate} disabled={!saveTemplateName.trim()}>
              <Save className="h-4 w-4 mr-1.5" />保存
            </Button>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep("upload")}>戻る</Button>
            <Button onClick={handleValidate} disabled={loading}>
              {loading ? "検証中..." : "次へ: プレビュー"}
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ========== Step 3: プレビュー ========== */}
      {step === "preview" && (
        <div className="space-y-4">
          {/* サマリー */}
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
              <p className="text-2xl font-bold text-green-700">{okCount}</p>
              <p className="text-sm text-green-600 mt-1">取込可能</p>
            </div>
            <div className={`border rounded-lg p-4 text-center ${errorCount > 0 ? "bg-red-50 border-red-200" : "bg-gray-50 border-gray-200"}`}>
              <p className={`text-2xl font-bold ${errorCount > 0 ? "text-red-600" : "text-gray-400"}`}>{errorCount}</p>
              <p className={`text-sm mt-1 ${errorCount > 0 ? "text-red-500" : "text-gray-400"}`}>エラー（スキップ）</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-center">
              <p className="text-2xl font-bold text-gray-700">{validated.length}</p>
              <p className="text-sm text-gray-500 mt-1">合計行数</p>
            </div>
          </div>

          {/* 上書き設定 */}
          <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
            <input
              type="checkbox"
              id="overwrite"
              checked={overwrite}
              onChange={(e) => setOverwrite(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            <label htmlFor="overwrite" className="text-sm text-amber-800 cursor-pointer">
              既存の実績データを上書きする（オフにすると既存データはスキップ）
            </label>
          </div>

          {/* 明細テーブル */}
          <div className="overflow-auto max-h-96 rounded-lg border border-gray-200">
            <table className="text-xs w-full">
              <thead className="sticky top-0 bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-3 py-2 text-left text-gray-500 w-12">行</th>
                  <th className="px-3 py-2 text-left text-gray-500">状態</th>
                  <th className="px-3 py-2 text-left text-gray-500">部門</th>
                  <th className="px-3 py-2 text-left text-gray-500">科目</th>
                  <th className="px-3 py-2 text-left text-gray-500">年月</th>
                  <th className="px-3 py-2 text-right text-gray-500">金額</th>
                  <th className="px-3 py-2 text-left text-gray-500">エラー内容</th>
                </tr>
              </thead>
              <tbody>
                {validated.map((row) => (
                  <tr
                    key={row.rowIndex}
                    className={`border-b border-gray-100 ${
                      row.status === "error" ? "bg-red-50" : "hover:bg-gray-50"
                    }`}
                  >
                    <td className="px-3 py-1.5 text-gray-400">{row.rowIndex}</td>
                    <td className="px-3 py-1.5">
                      {row.status === "ok" ? (
                        <CheckCircle2 className="h-4 w-4 text-green-500" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-red-500" />
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <span className="text-gray-500 mr-1">{row.deptCode}</span>
                      {row.departmentName && <span className="text-gray-700">{row.departmentName}</span>}
                    </td>
                    <td className="px-3 py-1.5">
                      <span className="text-gray-500 mr-1">{row.accountCode}</span>
                      {row.accountName && <span className="text-gray-700">{row.accountName}</span>}
                    </td>
                    <td className="px-3 py-1.5 text-gray-700">{row.yearMonth}</td>
                    <td className="px-3 py-1.5 text-right text-gray-700">
                      {row.amount.toLocaleString("ja-JP")}
                    </td>
                    <td className="px-3 py-1.5 text-red-600">{row.errors.join(" / ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep("mapping")}>戻る</Button>
            <Button
              onClick={handleExecute}
              disabled={loading || okCount === 0}
              className="bg-green-600 hover:bg-green-700"
            >
              {loading ? "取込中..." : `${okCount} 件を取込実行`}
            </Button>
          </div>
        </div>
      )}

      {/* ========== Step 4: 完了 ========== */}
      {step === "done" && result && (
        <div className="space-y-6">
          <div className="bg-green-50 border border-green-200 rounded-xl p-8 text-center">
            <CheckCircle2 className="h-12 w-12 mx-auto text-green-500 mb-3" />
            <h2 className="text-xl font-bold text-green-800 mb-1">取込完了</h2>
            <p className="text-green-600 text-sm">バッチID: {result.batchId}</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white border border-gray-200 rounded-lg p-5 text-center">
              <p className="text-3xl font-bold text-blue-600">{result.imported}</p>
              <p className="text-sm text-gray-500 mt-1">取込成功</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-5 text-center">
              <p className="text-3xl font-bold text-gray-400">{result.skipped}</p>
              <p className="text-sm text-gray-500 mt-1">スキップ（既存データ）</p>
            </div>
          </div>

          <Button onClick={reset} variant="outline">
            <RotateCcw className="h-4 w-4 mr-1.5" />
            続けて取込む
          </Button>
        </div>
      )}
    </div>
  );
}
