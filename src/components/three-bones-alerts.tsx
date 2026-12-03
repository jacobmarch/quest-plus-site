"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { ThreeBonesGameRow } from "@/lib/database.types";

/**
 * Live Three Bones updates. Every move bumps the game row, which carries no
 * secrets, so this refreshes the Three Bones page when someone joins, rerolls
 * or decides, and tells Players when the DM opens a new table.
 */
export function ThreeBonesAlerts({
  userId,
  isDm,
}: {
  userId: string;
  isDm: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const supabase = createClient();
    let disposed = false;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;

    function onThreeBonesPage() {
      return pathnameRef.current.startsWith("/three-bones");
    }

    function refresh() {
      if (disposed || refreshTimer !== undefined || !onThreeBonesPage()) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined;
        router.refresh();
      }, 100);
    }

    async function subscribe() {
      await supabase.realtime.setAuth();
      if (disposed) return;
      channel = supabase
        .channel(`three-bones-${userId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "three_bones_games" },
          (payload) => {
            if (disposed) return;
            refresh();
            if (payload.eventType === "INSERT" && !isDm && !onThreeBonesPage()) {
              const game = payload.new as ThreeBonesGameRow;
              toast("The DM opened a Three Bones table", {
                id: `three-bones-open-${game.id}`,
                description: "Ante one coin and roll your bones.",
                action: {
                  label: "Join",
                  onClick: () => router.push("/three-bones"),
                },
              });
            }
          },
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") refresh();
        });
    }

    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }

    void subscribe().catch((error) =>
      console.warn("Three Bones Realtime connection failed", error),
    );
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      if (refreshTimer !== undefined) clearTimeout(refreshTimer);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [router, userId, isDm]);

  return null;
}
