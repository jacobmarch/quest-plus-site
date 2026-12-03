import type {
  ThreeBonesGameRow,
  ThreeBonesSeatView,
} from "@/lib/database.types";

export const THREE_BONES_COINS = [
  { key: "gold_pieces", label: "Gold", unit: "gp" },
  { key: "silver_pieces", label: "Silver", unit: "sp" },
  { key: "bronze_pieces", label: "Bronze", unit: "bp" },
] as const;

export type ThreeBonesCoin = (typeof THREE_BONES_COINS)[number]["key"];

export function isThreeBonesCoin(value: string): value is ThreeBonesCoin {
  return THREE_BONES_COINS.some((coin) => coin.key === value);
}

export function coinUnit(coin: string): string {
  return THREE_BONES_COINS.find((c) => c.key === coin)?.unit ?? "coins";
}

export function isActive(game: Pick<ThreeBonesGameRow, "status"> | null) {
  return game?.status === "open" || game?.status === "closed";
}

export function diceTotal(dice: readonly number[] | null): number | null {
  return dice ? dice.reduce((sum, face) => sum + face, 0) : null;
}

/**
 * What the DM's screen shows while statuses are hidden: only what any
 * onlooker at the table could know (who sat down and who has decided), plus
 * anything already made public by the showdown.
 */
export function hideFromOnlookers(seat: ThreeBonesSeatView): ThreeBonesSeatView {
  return {
    ...seat,
    dice: seat.dice_public ? seat.dice : null,
    rerolled_index: seat.dice_public ? seat.rerolled_index : null,
    previous_face: seat.dice_public ? seat.previous_face : null,
    rolloff: seat.dice_public ? seat.rolloff : [],
    decision: seat.decision_public ? seat.decision : null,
    payout: seat.decision_public ? seat.payout : 0,
  };
}

export function outcomeSummary(
  game: Pick<ThreeBonesGameRow, "status" | "outcome" | "winner_name" | "coin">,
  seats: Pick<ThreeBonesSeatView, "payout" | "decision">[],
): string | null {
  const unit = coinUnit(game.coin);
  const won = Math.max(0, ...seats.map((s) => s.payout));
  switch (game.outcome) {
    case "showdown":
      return `${game.winner_name ?? "Someone"} wins ${won} ${unit} at the showdown.`;
    case "uncontested":
      return `${game.winner_name ?? "Someone"} was the only one to stay and takes ${won} ${unit} without showing their dice.`;
    case "all_folded":
      return "Everyone folded. The antes went back to their owners.";
    case "cancelled":
      return seats.length
        ? "The DM called the game off. Everyone got their coins back."
        : "The table closed with nobody seated.";
    default:
      return null;
  }
}
