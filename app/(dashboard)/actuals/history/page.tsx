import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ImportStatus } from "@/app/generated/prisma/client";

const STATUS_LABEL: Record<ImportStatus, string> = {
  SUCCESS: "成功",
  PARTIAL: "一部成功",
  ERROR:   "エラー",
};
const STATUS_COLOR: Record<ImportStatus, string> = {
  SUCCESS: "bg-green-100 text-green-700",
  PARTIAL: "bg-amber-100 text-amber-700",
  ERROR:   "bg-red-100 text-red-600",
};

export default async function HistoryPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const batches = await prisma.importBatch.findMany({
    where: { companyId: session.user.companyId },
    include: { importer: { select: { name: true } } },
    orderBy: { importedAt: "desc" },
    take: 100,
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">取込履歴</h1>
        <p className="text-sm text-gray-500 mt-1">Excelからの実績データ取込履歴</p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-medium text-gray-500">ファイル名</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">取込日時</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">取込者</th>
              <th className="text-right px-4 py-3 font-medium text-gray-500">件数</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500">ステータス</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {batches.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center py-10 text-gray-400">取込履歴がありません</td>
              </tr>
            )}
            {batches.map((b) => (
              <tr key={b.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-gray-900 font-medium">{b.fileName}</td>
                <td className="px-4 py-3 text-gray-600 text-xs">
                  {b.importedAt.toLocaleString("ja-JP")}
                </td>
                <td className="px-4 py-3 text-gray-600">{b.importer.name}</td>
                <td className="px-4 py-3 text-right text-gray-700">{b.rowCount.toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_COLOR[b.status]}`}>
                    {STATUS_LABEL[b.status]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
