import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { DepartmentsClient } from "./departments-client";

export default async function DepartmentsPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const departments = await prisma.department.findMany({
    where: { companyId: session.user.companyId },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">部門マスタ</h1>
        <p className="text-sm text-gray-500 mt-1">部門の登録・編集・無効化を行います</p>
      </div>
      <DepartmentsClient
        initialDepartments={departments}
        isAdmin={session.user.role === "ADMIN"}
      />
    </div>
  );
}
