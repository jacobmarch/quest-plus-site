import { describe, expect, it } from "vitest";
import type { ThreeBonesSeatView } from "@/lib/database.types";
import { diceTotal, hideFromOnlookers, outcomeSummary } from "@/lib/three-bones";

const seat = (over: Partial<ThreeBonesSeatView> = {}): ThreeBonesSeatView => ({
  seat_id: "s1",
  player_name: "Bo",
  character_name: "Boris",
  is_mine: false,
  has_decided: true,
  decision: "fold",
  dice: [6, 5, 1],
  rerolled_index: 2,
  previous_face: 3,
  rolloff: [],
  payout: 0,
  dice_public: false,
  decision_public: false,
  ...over,
});

describe("hideFromOnlookers (the DM's hide statuses switch)", () => {
  it("hides dice, rerolls and decisions mid-hand but keeps who has decided", () => {
    const hidden = hideFromOnlookers(seat());
    expect(hidden).toMatchObject({
      dice: null,
      rerolled_index: null,
      previous_face: null,
      decision: null,
      has_decided: true,
      character_name: "Boris",
    });
  });

  it("keeps what the showdown already made public", () => {
    const shown = seat({ decision: "stay", dice_public: true, decision_public: true, payout: 4, rolloff: [5] });
    expect(hideFromOnlookers(shown)).toEqual(shown);
  });

  it("still hides a folded hand after the game ends", () => {
    const hidden = hideFromOnlookers(seat({ decision_public: true }));
    expect(hidden.dice).toBeNull();
    expect(hidden.decision).toBe("fold");
  });
});

describe("outcomeSummary", () => {
  it("names the winner and pot", () => {
    expect(
      outcomeSummary(
        { status: "finished", outcome: "showdown", winner_name: "Avalon", coin: "silver_pieces" },
        [{ payout: 5, decision: "stay" }, { payout: 0, decision: "stay" }],
      ),
    ).toBe("Avalon wins 5 sp at the showdown.");
  });

  it("sums dice", () => {
    expect(diceTotal([6, 5, 1])).toBe(12);
    expect(diceTotal(null)).toBeNull();
  });
});
