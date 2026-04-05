import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { UserRole } from "@/app/generated/prisma/client";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session) redirect("/login");

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar userRole={session.user.role as UserRole} />
      <div className="flex flex-col flex-1 overflow-hidden min-w-0">
        <Header userName={session.user.name} userRole={session.user.role as UserRole} />
        <main className="flex-1 overflow-y-auto p-4 lg:p-6 pt-14 lg:pt-6">{children}</main>
      </div>
    </div>
  );
}
