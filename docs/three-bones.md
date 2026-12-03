# Three Bones

A casino dice game the **DM** runs and **Players** join from the **Three Bones** tab in the sidebar (both roles).

## Rules

1. Everyone antes one coin and secretly rolls 3d6 under a cup.
2. After seeing their roll, each Player may reroll one die, once.
3. Everyone folds or stays. Staying adds one coin to the pot. Dice stay hidden until everyone has decided.
4. Highest total wins the pot. A lone stayer takes it without revealing. Ties go to one-die roll-offs, repeated until one seat is highest. If everyone folds, the antes go back.

## Flow

- The DM opens a table and picks the stakes (gold, silver or bronze). Only one table can be open or waiting on decisions at a time.
- Players get a toast with a Join button and take a seat with one of their living PCs. The ante comes out of that character's coin purse; a character without a coin of that kind cannot sit.
- Each seat rerolls (optional) and decides on its own pace.
- The DM stops new players joining ("close"). The hand settles the moment the table is closed and every seat has decided, whichever comes last. Winnings go into the winner's coin purse.
- The DM can call the game off at any point before it settles; every seat gets back what it paid.

## Visibility

| Who | Own cup | Other cups mid-hand | Other fold/stay mid-hand | After the showdown |
| --- | --- | --- | --- | --- |
| Player | Yes | No (only "Decided" / "Thinking") | No | Stayers' dice, everyone's fold/stay, payouts. Folded cups and a lone stayer's cup stay hidden. |
| DM | n/a | Yes | Yes | Everything |
| DM with **Hide statuses** on | n/a | Same as a Player | Same as a Player | Same as a Player |

**Hide statuses** is a per-browser switch on the DM's view (localStorage). It masks the screen only, for when someone can see the DM's screen. Until the browser reports the setting, the view renders masked, so a reload never flashes the dice.

## As built

- Migration [`20261203010000_three_bones.sql`](../supabase/migrations/20261203010000_three_bones.sql): `three_bones_games` (table-wide facts: status, stakes, pot, counts, winner) and `three_bones_seats` (one per Player per game, with dice).
- All writes go through `security definer` RPCs: `three_bones_start`, `three_bones_join`, `three_bones_reroll`, `three_bones_decide`, `three_bones_close`, `three_bones_cancel`. Dice are rolled in Postgres (`random()`), unlike **Rolls**, so Players cannot choose faces or reroll twice. Direct insert/update/delete on both tables is revoked.
- Reads go through `three_bones_table(game)`, which masks other seats per the table above. Raw seat rows are selectable only by their Player and the DM.
- Coins move with `private.three_bones_move_coins`, so the existing character audit trigger records them in Game Events.
- Realtime: `three_bones_games` is in `supabase_realtime`. Every move bumps that row, which carries no secrets. [`ThreeBonesAlerts`](../src/components/three-bones-alerts.tsx) in the `(app)` layout refreshes the Three Bones page on any change and toasts Players when a new table opens.
- UI: [`src/app/(app)/three-bones/page.tsx`](../src/app/(app)/three-bones/page.tsx), [`ThreeBonesTable`](../src/components/three-bones-table.tsx), helpers in [`src/lib/three-bones.ts`](../src/lib/three-bones.ts).

## Tests

- [`three-bones-migration.test.ts`](../src/lib/three-bones-migration.test.ts) runs the migration in PGlite: antes, stakes denomination, join guards, one reroll, stay cost, showdown payout and reveal, lone stayer stays hidden, roll-offs, everyone folds, cancel refunds, and per-viewer masking.
- [`three-bones.test.ts`](../src/lib/three-bones.test.ts) covers the DM's hide-statuses masking and the result summary.
