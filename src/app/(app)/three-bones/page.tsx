import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { ThreeBonesTable } from "@/components/three-bones-table";

export default async function ThreeBonesPage() {
  const session = await requireSession();
  const supabase = await createClient();

  // Only one table can be running, and it is always the newest game.
  const { data: games } = await supabase
    .from("three_bones_games")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1);
  const game = games?.[0] ?? null;

  const { data: seats } = game
    ? await supabase.rpc("three_bones_table", { p_game: game.id })
    : { data: [] };

  const { data: characters } = session.isDm
    ? { data: [] }
    : await supabase
        .from("characters")
        .select("id, name, is_dead, gold_pieces, silver_pieces, bronze_pieces")
        .eq("kind", "pc")
        .eq("owner_id", session.user.id)
        .order("name");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Three Bones</h1>
        <p className="text-sm text-muted-foreground">
          A casino dice game. Ante one coin, roll 3d6 under the cup, reroll one
          die if you dare, then fold or stay. Highest total takes the pot.
        </p>
      </div>
      <ThreeBonesTable
        isDm={session.isDm}
        game={game}
        seats={seats ?? []}
        characters={characters ?? []}
      />
    </div>
  );
}
