import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ImportWizard } from "./import-wizard";

export default async function ImportPage() {
  const session = await auth();
  if (!session) redirect("/login");
  if (session.user.role === "VIEWER") redirect("/dashboard");

  const templates = await prisma.importTemplate.findMany({
    where: { companyId: session.user.companyId },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">実績取込</h1>
        <p className="text-sm text-gray-500 mt-1">
          ExcelファイルをアップロードしてActualsデータを取込みます
        </p>
      </div>
      <ImportWizard
        initialTemplates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          columnMapping: t.columnMapping as Record<string, string>,
        }))}
      />
    </div>
  );
}
