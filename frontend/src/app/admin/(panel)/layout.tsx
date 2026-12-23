"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Flag, FolderTree, LayoutDashboard, LogOut, Map, MapPin, Upload, UserRound } from "lucide-react";
import { adminFetch, logout } from "@/lib/adminAuth";
import { Wordmark } from "@/components/ui/Logo";
import type { Stats } from "@/lib/adminTypes";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/services", label: "Services", icon: MapPin },
  { href: "/admin/categories", label: "Categories", icon: FolderTree },
  { href: "/admin/reports", label: "Reports", icon: Flag },
  { href: "/admin/upload", label: "Bulk upload", icon: Upload },
  { href: "/admin/account", label: "Account", icon: UserRound },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const me = useQuery({ queryKey: ["me"], queryFn: () => adminFetch<{ username: string }>("/auth/me/"), staleTime: 600_000 });
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: () => adminFetch<Stats>("/admin/stats/"), staleTime: 30_000 });
  const open = stats.data?.open_reports ?? 0;
  return (
    <div className="min-h-dvh flex flex-col md:flex-row surface">
      <aside className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-line page md:min-h-dvh md:sticky md:top-0 md:h-dvh flex md:flex-col">
        <div className="hidden md:flex items-center gap-2 px-4 h-14 border-b border-line">
          <Wordmark />
          <span className="ml-1 rounded-full fill-surface px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">Admin</span>
        </div>
        <nav className="flex md:flex-col gap-0.5 p-2 overflow-x-auto flex-1" aria-label="Admin">
          {NAV.map(({ href, label, icon: Icon, exact }) => {
            const active = exact ? path === href : path.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={clsx("flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap", active ? "fill-surface font-medium" : "hover:bg-[var(--surface)]")}>
                <Icon size={16} /> {label}
                {href === "/admin/reports" && open > 0 ? <span className="ml-auto rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">{open}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div className="p-2 md:border-t border-line flex md:flex-col gap-0.5">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-[var(--surface)]"><Map size={16} /> <span className="hidden md:inline">View map</span></Link>
          <button onClick={logout} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-[var(--surface)]">
            <LogOut size={16} /> <span className="hidden md:inline">Sign out{me.data ? ` (${me.data.username})` : ""}</span>
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-8 max-w-6xl">{children}</main>
    </div>
  );
}
