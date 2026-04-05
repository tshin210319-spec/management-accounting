import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { AccountsClient } from "./accounts-client";

export default async function AccountsPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const accounts = await prisma.account.findMany({
    where: { companyId: session.user.companyId },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">勘定科目マスタ</h1>
        <p className="text-sm text-gray-500 mt-1">勘定科目の登録・編集・無効化を行います</p>
      </div>
      <AccountsClient
        initialAccounts={accounts}
        isAdmin={session.user.role === "ADMIN"}
      />
    </div>
  );
}
