"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Bone,
  ClipboardList,
  Coins,
  Dices,
  LayoutDashboard,
  Map,
  Network,
  ScrollText,
  Swords,
  Users,
} from "lucide-react";
import { signOut } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { RollTrigger } from "@/components/roll-trigger";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

const PLAYER_NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/characters", label: "My Characters", icon: Users },
  { href: "/rolls", label: "Rolls", icon: Dices },
  { href: "/sessions", label: "Sessions", icon: ScrollText },
  { href: "/maps", label: "Maps", icon: Map },
  { href: "/three-bones", label: "Three Bones", icon: Bone },
];

const DM_NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/party", label: "Party", icon: Users },
  { href: "/bestiary", label: "Bestiary", icon: Swords },
  { href: "/trees", label: "Skill Trees", icon: Network },
  { href: "/items", label: "Items", icon: Coins },
  { href: "/events", label: "Game Events", icon: ClipboardList },
  { href: "/rolls", label: "Rolls", icon: Dices },
  { href: "/sessions", label: "Sessions", icon: ScrollText },
  { href: "/maps", label: "Maps", icon: Map },
  { href: "/three-bones", label: "Three Bones", icon: Bone },
];

export function Sidebar({
  userId,
  displayName,
  role,
}: {
  userId: string;
  displayName: string;
  role: string;
}) {
  const pathname = usePathname();
  const items = role === "dm" ? DM_NAV : PLAYER_NAV;

  return (
    <aside className="sticky top-0 flex h-svh w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center gap-2 border-b px-4">
        <BookOpen className="size-5" />
        <span className="text-lg font-bold tracking-tight">Quest Plus</span>
        <ThemeToggle className="ml-auto text-muted-foreground" />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <RollTrigger userId={userId} displayName={displayName} />
      <div className="border-t p-3">
        <p className="truncate px-3 text-sm font-medium">{displayName}</p>
        <p className="px-3 pb-2 text-xs uppercase tracking-wide text-muted-foreground">
          {role}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => void signOut()}
        >
          Sign out
        </Button>
      </div>
    </aside>
  );
}
