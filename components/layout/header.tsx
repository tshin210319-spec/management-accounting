"use client";

import { signOut } from "next-auth/react";
import { LogOut, User } from "lucide-react";
import { UserRole } from "@/app/generated/prisma/client";

const roleLabels: Record<UserRole, string> = {
  ADMIN: "管理者",
  DEPT_MANAGER: "部門マネージャー",
  VIEWER: "閲覧者",
};

interface HeaderProps {
  userName: string;
  userRole: UserRole;
}

export function Header({ userName, userRole }: HeaderProps) {
  return (
    <header className="h-14 border-b border-gray-200 bg-white flex items-center justify-between px-4 lg:px-6 shrink-0 no-print">
      <div />
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <User className="h-4 w-4" />
          <span>{userName}</span>
          <span className="text-xs text-gray-400">({roleLabels[userRole]})</span>
        </div>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          ログアウト
        </button>
      </div>
    </header>
  );
}
