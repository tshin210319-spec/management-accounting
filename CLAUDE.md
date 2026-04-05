# 管理会計システム - CLAUDE.md

## プロジェクト概要

小規模企業（数人〜数十人）向けの管理会計Webアプリケーション。
予算番号制による予算管理、部門別の予実対比・前回差異分析、キャッシュフロー管理を行う。

## 技術スタック

- フレームワーク: Next.js (App Router) + TypeScript
- UI: Tailwind CSS + shadcn/ui
- グラフ: Recharts
- テーブル: TanStack Table（予算入力のマトリクス表示）
- Excel処理: SheetJS (xlsx)
- DB: PostgreSQL
- ORM: Prisma
- 認証: NextAuth.js（ロールベース権限管理）

## 業務フロー

```
① 予算登録（予算番号を発番、部門×科目×月で入力）
     ↓
② 実績取込（経理がExcelで出力 → アップロード → 列マッピング → 取込実行）
     ↓
③ 月次締め処理（その時点の予算・実績をスナップショットとして保存）
     ↓
④ 分析（予実対比 + 前回差異をダッシュボードで確認）
```

- 予算は予算番号で管理（BUD-2026-001等）。修正のたびに新しい番号を発番
- 常に「有効（active）」な予算が1つ存在し、予実対比にはこれを使用
- 月次締めでスナップショットを作成し、前月スナップショットとの差異も自動計算
- スナップショットはimmutable（変更不可）

## データモデル

### companies（会社情報）
- id, name, fiscal_year_start_month

### fiscal_years（会計年度）
- id, company_id, year, start_date, end_date

### departments（部門マスタ・階層構造）
- id, company_id, code, name, parent_id, is_active

### accounts（勘定科目マスタ・階層構造）
- id, company_id, code, name, category(収益/費用/資産/負債), parent_id, is_active

### users
- id, company_id, email, password_hash, role(admin/dept_manager/viewer), department_id

### budgets（予算ヘッダ・予算番号単位）
- id, company_id, fiscal_year_id
- budget_number（例: BUD-2026-001）
- version_label（当初予算、修正予算1 等）
- status（draft / active / archived）
- created_at, approved_at, approved_by

### budget_details（予算明細・部門×科目×月）
- id, budget_id, department_id, account_id
- year_month（2026-04等）
- amount

### actuals（実績データ・部門×科目×月）
- id, company_id, department_id, account_id
- year_month
- amount
- import_batch_id

### import_batches（Excel取込履歴）
- id, company_id, file_name, imported_by, imported_at, row_count, status(success/partial/error)

### import_templates（Excel取込テンプレート・列マッピング定義）
- id, company_id, name, column_mapping(JSON)

### snapshots（月次スナップショット・ヘッダ）
- id, company_id, year_month, budget_id
- closed_at, closed_by, status(closed/reopened)

### snapshot_details（スナップショット明細）
- id, snapshot_id, department_id, account_id, year_month
- budget_amount, actual_amount, forecast_amount（予算・実績・予測の3Way）
- variance（予算 - 実績）, forecast_variance（予算 - 予測）
- prev_budget_amount, prev_actual_amount, prev_forecast_amount（前月スナップショットの各値）

### cash_transactions（入出金明細）
- id, company_id, date, amount（正=入金/負=出金）, category, cf_section(OPERATING/INVESTING/FINANCING), department_id, description

### cash_settings（資金設定・会社単位）
- id, company_id（unique）, opening_balance（期首残高）, alert_threshold（警告閾値）

### forecasts（着地見込み・フォーキャスト）
- id, company_id, budget_id, department_id, account_id, year_month, amount, created_by, created_at, updated_at
- 予算・実績と同じ粒度（部門×科目×月）で着地見込み額を登録
- budget_idで特定の予算バージョンに紐付け

### budget_items（予算明細・案件単位）
- id, budget_id, department_id, account_id
- description（案件内容）, vendor（取引先）, assigned_to（予算担当者）, note1, note2, sort_order
- `budget_item_months`（月次金額: item_id, year_month, amount Decimal(15,2) ・単位は円）
- `budget_approval_refs`（稟議番号: item_id, ref_number, url, sort_order）
- `lib/budget-item.ts` の `syncBudgetDetail()` で月次金額を集計して `budget_details` に反映（スナップショット互換）

### audit_logs（操作ログ）
- id, company_id, user_id, action, target_table, target_id, details(JSON), created_at

## スナップショットの仕組み（重要）

月次締め処理の流れ（`lib/closing.ts` の `createSnapshot`）:
1. 対象月を指定して「月次締め」を実行
2. activeな予算（budget_details）・実績（actuals）・予測（forecasts）をsnapshot_detailsにコピー
3. 前月のスナップショットが存在すれば、prev_budget_amount/prev_actual_amount/prev_forecast_amountに前月の値をセット
4. スナップショットをCLOSEDとしてロック（REOPENED → 再締め可）

これにより:
- 予実対比 = snapshot_details の budget_amount / actual_amount / forecast_amount を月次・累計で集計
- 前回差異 = snapshot_details の prev_xxx との差（budgetDiff / actualDiff / forecastDiff）
- 過去の任意時点の状態を正確に再現可能

締め戻し: CLOSED → REOPENED（`lib/closing.ts` の `reopenSnapshot`）。詳細は保持したまま再締め処理で上書き可能。

## 権限ロール

- admin: 全機能 + マスタ管理 + 月次締め処理
- dept_manager: 自部門の予算入力 + 全体閲覧
- viewer: 閲覧のみ

## 開発コマンド

```bash
npm run dev          # 開発サーバー起動 (http://localhost:3000)
npm run build        # 本番ビルド
npm run lint         # ESLint実行

npm run db:migrate   # DBマイグレーション実行（開発サーバー停止中に実行すること）
# 注意: 開発サーバー起動中は `prisma migrate dev` がアドバイザリロックでタイムアウトする場合がある
# その場合は `npx prisma db push` でスキーマ変更を適用する（マイグレーション履歴なし）
npm run db:generate  # Prismaクライアント再生成
npm run db:seed      # デモデータ投入（予算・実績・スナップショット・CF取引・ユーザー一式）
npm run db:studio    # Prisma Studio起動
```

初回セットアップ:
1. `.env` の `DATABASE_URL` をローカルPostgreSQLに合わせて変更
2. `.env` の `AUTH_SECRET` をランダム文字列に変更（`openssl rand -base64 32`）
3. `npm run db:migrate` でテーブル作成
4. `npm run db:seed` でサンプルデータ投入
5. `npm run dev` で起動 → http://localhost:3000

シード後の初期ログイン: `admin@example.com` / `admin1234`

## コードの構造

```
app/
  (dashboard)/                    # 認証済みレイアウトグループ
    layout.tsx                    # Sidebar + Header
    dashboard/                    # トップページ
    budget/
      page.tsx                    # 予算一覧（発番・ステータス管理）
      [id]/input/                 # 予算マトリクス入力（部門×科目×月）
      [id]/forecast/              # 着地見込み入力（予算・実績・予測3way）
    actuals/
      import/                     # Excel取込ウィザード（4ステップ）
      manual/                     # 手動実績入力・修正（年月×部門マトリクス）
      history/                    # 取込履歴一覧
    dashboard/                      # ダッシュボード（予実サマリ・グラフ・アラート）
    cashflow/                       # キャッシュフロー管理（3タブ）
    budget/
      input/                      # 予算案件入力UI（BudgetItem管理）
    closing/                        # 月次締め処理
    master/
      departments/                # 部門マスタCRUD
      accounts/                   # 勘定科目マスタCRUD
    analysis/
      variance/                   # 予実対比表
      diff/                       # 前回差異分析
  api/
    auth/[...nextauth]/           # NextAuth ハンドラ
    budgets/                      # 予算CRUD・発番・コピー
      [id]/details/               # 予算明細一括upsert (PUT)
      [id]/copy/                  # 予算コピー (POST)
      [id]/items/                 # 予算案件CRUD (GET/POST)
      [id]/items/[itemId]/        # 案件更新・削除 (PUT/DELETE)
    forecasts/                    # フォーキャスト一括upsert (PUT)
    actuals/
      import/validate/            # 行バリデーション（部門・科目コード照合）(POST)
      import/execute/             # 取込実行・ImportBatch作成 (POST)
      import/templates/           # 列マッピングテンプレートCRUD
      history/                    # ImportBatch一覧 (GET)
      manual/                     # 手動実績upsert (GET/PUT)
    analysis/
      three-way/                  # 予算・実績・予測3way集計 (GET)
      variance/                   # 予実対比（スナップショット集計）(GET)
      diff/                       # 前回差異（prev_xxx活用）(GET)
    dashboard/                    # ダッシュボード集計（予実サマリ/差異/トップ5/グラフ/アラート）(GET)
    cashflow/
      transactions/               # 入出金CRUD (GET/POST)
      transactions/[id]/          # 入出金更新・削除 (PUT/DELETE)
      statement/                  # CF計算書（3区分集計）(GET)
      plan/                       # 資金繰り表（月次残高推移）(GET)
      settings/                   # 期首残高・警告閾値 (GET/PUT)
    closing/                      # 月次締め (GET/POST)
      [yearMonth]/reopen/         # 締め戻し (POST)
    master/                       # マスタ系API
  login/                          # ログインページ（認証不要）
  generated/prisma/               # Prismaが自動生成（手動編集禁止）

components/
  layout/                         # Sidebar, Header
  ui/                             # Button, Input, Dialog等の共通UI

lib/
  prisma.ts                       # PrismaClientシングルトン
  auth.ts                         # NextAuth設定・セッション型
  budget-number.ts                # BUD-YYYY-NNN 発番ロジック
  fiscal-months.ts                # 会計年度の月リスト生成
  closing.ts                      # 月次締め・締め戻しロジック（prevYearMonth, createSnapshot, reopenSnapshot）
  utils.ts                        # cn()ユーティリティ

auth.config.ts                    # Edge-compatible 認証設定（Prisma不使用）
middleware.ts                     # 未認証→/loginリダイレクト
types/next-auth.d.ts              # SessionにroleとcompanyIdを追加
```

## 実装パターン

### Server Component + Client Component分割
ページ（`page.tsx`）はServer Componentでセッション確認・DB取得を行い、インタラクティブな部分を`*-client.tsx`として分離する。Prisma の `Decimal` や `Date` はクライアントに渡す前に `Number()` / `.toISOString()` で変換する。

### companyIdによるマルチテナント分離
全DBクエリに `where: { companyId: session.user.companyId }` を必須とする。APIルートでも同様。

### 予算番号の発番
`lib/budget-number.ts` の `generateBudgetNumber(companyId, year)` が `BUD-{year}-{3桁連番}` を返す。同年度の最大番号+1を採番する。

### 予算マトリクスの保存方式
`PUT /api/budgets/[id]/details` に `items[]` を送る。amount=0は削除、それ以外はupsert。変更セルのみ `dirty` Setで管理して差分送信する。フォーキャストも同じパターン（`PUT /api/forecasts`）。

### 3Way比較API
`GET /api/analysis/three-way?budgetId=&departmentId=` が予算・実績・予測を account×department×yearMonth キーでマージして返す。

### Prisma生成物の場所
`app/generated/prisma/client.ts` に生成される。`PrismaClient` も enum も **`@/app/generated/prisma/client`** からimportする。

### Prisma v7 のDB接続方式
`lib/prisma.ts` では `@prisma/adapter-pg` を使ってアダプター経由で接続する。`schema.prisma` の datasource に `url` は不要で、`prisma.config.ts` で接続先を管理する。

### NextAuth ミドルウェアのEdge対応
`auth.config.ts` はEdge-compatible（Prisma不使用）で `authorized` コールバックだけ定義する。`middleware.ts` はこれを使う。`lib/auth.ts` はPrismaを使う完全版でServer Component・API Routeのみで使用。

### 年月フォーマット
`year_month` は `"2026-04"` 形式の文字列（Date型ではない）。`lib/fiscal-months.ts` の `getFiscalMonths(year, startMonth)` で年度の12ヶ月リストを生成する。

### Excel取込の処理方式
SheetJS（xlsx）はクライアント側（ブラウザ）で実行してヘッダー読み取り・行パースを行う。サーバーにはファイルではなくJSONで行データを送る。
- `header:1` オプションで1行目をヘッダーとして使用
- `/api/actuals/import/validate` で部門コード・科目コードをDBと照合し `ValidatedRow[]` を返す
- `/api/actuals/import/execute` で `status === "ok"` の行のみ実際にupsert

### 年月フォーマットの正規化
`app/api/actuals/import/validate/route.ts` の `normalizeYearMonth()` が以下を受け入れる:
`"2026-04"`, `"2026/04"`, `"202604"`, `"2026年4月"` → 全て `"2026-04"` に正規化する。

### 手動実績入力のデータ取得
`/api/actuals/manual?yearMonth=&departmentId=` で該当月・部門の実績を取得し、科目IDをキーとして CellMap に格納する。金額0でのupsertは削除扱い（予算マトリクスと同じパターン）。

### 月次締め処理
`lib/closing.ts` の `createSnapshot(companyId, yearMonth, closedBy)` がコアロジック:
- 全dept×account組み合わせ（予算・実績・予測のunion）でSnapshotDetailを生成
- 前月スナップショットが存在すれば prev_budget_amount / prev_actual_amount / prev_forecast_amount をセット
- CLOSED → 再締め不可、REOPENED → 再締め可（`reopenSnapshot` でCLOSED→REOPENEDへ変更）
- トランザクション内で既存詳細削除→再作成する

### 予実対比API（`/api/analysis/variance`）
締め済みスナップショットのDetailをaccount×yearMonthでピボットし、`byMonth` と `cumulative` を返す。クライアント側（variance-client.tsx）で月次/累計トグルと列表示トグル（予算/実績/予測/差異）を提供。

### 前回差異API（`/api/analysis/diff`）
スナップショットDetailの `prev_xxx` フィールドを使って差異を計算（diff = 今月 - 前月）。`DiffCell` コンポーネントが「今月 / 前月 / 差異（ArrowUp/Down）」の3行表示を担当。

### 予算案件入力（BudgetItem）
`/budget/input` は `BudgetItem` を案件（行）単位で管理するUI。`items-client.tsx` が以下を担当:
- 科目グループ行（折りたたみ可）に案件行を表示、月次金額をインライン編集（AmountCell）
- 百万円単位で入力・表示（内部はyenで保存: `Math.round(million * 1_000_000)`）
- 実績比較行（snapshotActuals）と前回予算行（prevBudgetAmounts）を展開時に表示
- dirty Set で変更追跡 → グローバル保存ボタンで一括PUT

`syncBudgetDetail()` は BudgetItemMonth を yearMonth でグループ集計して BudgetDetail へ書き込む（スナップショットシステムとの互換維持）。

### ダッシュボードAPI（`/api/dashboard`）
`GET /api/dashboard?departmentId=` で全社または部門別の集計を返す。1リクエストで以下を全て返す:
- `summary`: 最新締め月の収益・費用・純利益（予算/実績/予測/差異）
- `diffSummary`: 前月比（budgetDiff/actualDiff/forecastDiff）
- `top5Variances`: 費用差異上位5件（|variance|降順）
- `monthlyTrend`: 全締め月の費用合計推移（Recharts折れ線グラフ用）
- `alerts`: アラート一覧（予算超過・前月比30%超変動・未締め月・有効予算なし）
- `departments`: 部門セレクター用リスト

`DashboardClient` が部門セレクターで再フェッチし、KPIカード・前回差異カード・Recharts折れ線グラフ・差異トップ5・アラートバナーを表示。

### キャッシュフロー管理（`/cashflow`）
3タブ構成の `cashflow-client.tsx` がすべてのUIを担当。

**Tab 0 入出金登録**: TxModal で日付/入金出金切替/金額/カテゴリ/CFセクション/部門/摘要を入力。金額は入金を正値・出金を負値で保存。サマリカードで期間の入金合計/出金合計/純CFを表示。

**Tab 1 CF計算書**: `GET /api/cashflow/statement?from=&to=` で営業/投資/財務の3セクションに集計し表示。期首残高（CashSetting.openingBalance）+ 純CF = 期末残高。

**Tab 2 資金繰り表**: `GET /api/cashflow/plan?from=YYYY-MM&to=YYYY-MM` で月次ループ計算。Recharts `ComposedChart` でBar（入金/出金）+ Line（残高）+ ReferenceLine（警告閾値）を表示。残高が閾値を下回る月は `belowThreshold: true` となりアラートバナーに表示。

**SettingsModal**: `PUT /api/cashflow/settings` で期首残高と警告閾値を保存。

### CFセクション（CfSection enum）
`OPERATING`（営業）/ `INVESTING`（投資）/ `FINANCING`（財務）の3区分。取引登録時に選択し、CF計算書の3区分分類に使用。

### 資金繰り表の残高計算
`/api/cashflow/plan` は `openingBalance`（CashSetting）を期首残高として月次ループで累積する。各月の `closingBalance = openingBalance + Σ入金 - Σ出金`。月をまたいで残高が繰り越される（`runningBalance` で追跡）。

### PDF出力
`@media print` グローバルCSS（`app/globals.css`）でサイドバー・ヘッダー・操作ボタン（`.no-print`, `[data-print="hide"]`）を非表示にする。`components/ui/print-button.tsx` の `PrintButton` コンポーネントが `window.print()` を呼び出す。CF計算書・資金繰り表・予実対比に配置済み。

### レスポンシブ対応
- `lg`（1024px）以上: 通常の固定サイドバー表示
- `lg`未満: ハンバーガーボタン + オーバーレイドロワー（`sidebar.tsx` の `mobileOpen` state管理）
- メインコンテンツは `pt-14 lg:pt-6` でモバイル時のヘッダー領域を確保

### パフォーマンス最適化
以下のモデルに `@@index` を追加済み:
- `BudgetDetail`: `(budgetId)`, `(budgetId, departmentId)`
- `Actual`: `(companyId, yearMonth)`, `(companyId, departmentId, yearMonth)`
- `SnapshotDetail`: `(snapshotId)`, `(snapshotId, accountId)`
- `CashTransaction`: `(companyId, date)`, `(companyId, cfSection)`
- `Forecast`: `(companyId, budgetId, yearMonth)`

### デモデータ（seed.ts）
`prisma/seed.ts` で以下を一括投入:
- 部門: 全社・営業部・管理部・開発部・東京営業所（5部門）
- 科目: 売上高（商品売上/サービス売上）・売上原価・販管費7科目（計12科目）
- 予算: BUD-2026-001（当初予算・ACTIVE）全部門×科目×12ヶ月
- 実績: 2026-04〜09（月別乗数で予算比±15%のリアルなズレ）
- フォーキャスト: 2026-10〜2027-03（売上103%/費用98%見込み）
- スナップショット: 2026-04〜09の6ヶ月分（CLOSED・prev_xxx連鎖）
- CF取引: 49件（売上入金・仕入支払・給与・賃借料・設備投資・借入等）
- 資金設定: 期首残高5000万円・警告閾値2000万円
