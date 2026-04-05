"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  BookOpen,
  TrendingUp,
  Upload,
  Calendar,
  BarChart3,
  Settings,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { UserRole } from "@/app/generated/prisma/client";

interface NavItem {
  label: string;
  href?: string;
  icon: React.ElementType;
  children?: NavItem[];
  adminOnly?: boolean;
}

const navItems: NavItem[] = [
  { label: "ダッシュボード",   href: "/dashboard",          icon: LayoutDashboard },
  {
    label: "予算管理", icon: TrendingUp,
    children: [
      { label: "予算一覧",      href: "/budget",       icon: BookOpen },
      { label: "予算を入力する", href: "/budget/input", icon: BookOpen },
    ],
  },
  {
    label: "実績管理", icon: Upload,
    children: [
      { label: "Excel取込", href: "/actuals/import",  icon: Upload },
      { label: "手動入力",  href: "/actuals/manual",  icon: BookOpen },
      { label: "取込履歴",  href: "/actuals/history", icon: BookOpen },
    ],
  },
  { label: "月次締め", href: "/closing", icon: Calendar, adminOnly: true },
  {
    label: "分析", icon: BarChart3,
    children: [
      { label: "予実対比", href: "/analysis/variance", icon: BarChart3 },
      { label: "前回差異", href: "/analysis/diff",     icon: BarChart3 },
    ],
  },
  { label: "キャッシュフロー", href: "/cashflow", icon: TrendingUp },
  {
    label: "マスタ管理", icon: Settings, adminOnly: true,
    children: [
      { label: "部門マスタ",     href: "/master/departments", icon: Building2 },
      { label: "勘定科目マスタ", href: "/master/accounts",    icon: BookOpen },
    ],
  },
];

interface SidebarProps { userRole: UserRole }

function NavItemComponent({ item, depth = 0, onNavigate }: { item: NavItem; depth?: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(() => {
    if (!item.children) return false;
    return item.children.some((c) => c.href && pathname.startsWith(c.href));
  });
  const isActive = item.href && pathname === item.href;
  const Icon = item.icon;

  if (item.children) {
    return (
      <div>
        <button
          onClick={() => setOpen(!open)}
          className={cn(
            "w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
            "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
            depth > 0 && "pl-9"
          )}
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span className="flex-1 text-left">{item.label}</span>
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </button>
        {open && (
          <div className="mt-1 space-y-1">
            {item.children.map((child) => (
              <NavItemComponent key={child.href ?? child.label} item={child} depth={depth + 1} onNavigate={onNavigate} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <Link
      href={item.href!}
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
        isActive ? "bg-blue-50 text-blue-700" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
        depth > 0 && "pl-9"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {item.label}
    </Link>
  );
}

function NavList({ userRole, onNavigate }: { userRole: UserRole; onNavigate?: () => void }) {
  const isAdmin = userRole === "ADMIN";
  const visible = navItems.filter((item) => !item.adminOnly || isAdmin);
  return (
    <nav className="flex-1 overflow-y-auto p-3 space-y-1">
      {visible.map((item) => (
        <NavItemComponent key={item.href ?? item.label} item={item} onNavigate={onNavigate} />
      ))}
    </nav>
  );
}

const BRAND = (
  <div className="h-14 flex items-center px-4 border-b border-gray-200 shrink-0">
    <span className="text-sm font-bold text-gray-900">管理会計システム</span>
  </div>
);

export function Sidebar({ userRole }: SidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* ── デスクトップ用サイドバー（lg以上） ─────────────── */}
      <aside className="hidden lg:flex w-60 shrink-0 border-r border-gray-200 bg-white flex-col h-screen sticky top-0 no-print">
        {BRAND}
        <NavList userRole={userRole} />
      </aside>

      {/* ── モバイル用ハンバーガーボタン（lg未満） ─────────── */}
      <button
        className="lg:hidden fixed top-3.5 left-4 z-50 p-1.5 rounded-md text-gray-600 hover:bg-gray-100 no-print"
        onClick={() => setMobileOpen(true)}
        aria-label="メニューを開く"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* ── モバイルドロワー ─────────────────────────────── */}
      {mobileOpen && (
        <>
          {/* オーバーレイ */}
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/30"
            onClick={() => setMobileOpen(false)}
          />
          {/* ドロワー本体 */}
          <aside className="lg:hidden fixed inset-y-0 left-0 z-50 w-72 bg-white shadow-xl flex flex-col no-print">
            <div className="h-14 flex items-center justify-between px-4 border-b border-gray-200 shrink-0">
              <span className="text-sm font-bold text-gray-900">管理会計システム</span>
              <button onClick={() => setMobileOpen(false)} className="p-1 text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavList userRole={userRole} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </>
      )}
    </>
  );
}
