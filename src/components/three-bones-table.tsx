"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import {
  Dice1,
  Dice2,
  Dice3,
  Dice4,
  Dice5,
  Dice6,
  Eye,
  EyeOff,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import {
  cancelThreeBones,
  closeThreeBones,
  decideThreeBones,
  joinThreeBones,
  rerollThreeBonesDie,
  startThreeBones,
  type ActionResult,
} from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type {
  CharacterRow,
  ThreeBonesGameRow,
  ThreeBonesSeatView,
} from "@/lib/database.types";
import {
  THREE_BONES_COINS,
  coinUnit,
  diceTotal,
  hideFromOnlookers,
  isActive,
  outcomeSummary,
} from "@/lib/three-bones";
import { cn } from "@/lib/utils";

type PlayerCharacter = Pick<
  CharacterRow,
  "id" | "name" | "is_dead" | "gold_pieces" | "silver_pieces" | "bronze_pieces"
>;

const DICE_ICONS = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6];

const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs";

export function ThreeBonesTable({
  isDm,
  game,
  seats,
  characters,
}: {
  isDm: boolean;
  game: ThreeBonesGameRow | null;
  seats: ThreeBonesSeatView[];
  characters: PlayerCharacter[];
}) {
  return (
    <div className="space-y-6">
      {isDm ? (
        <DmView game={game} seats={seats} />
      ) : (
        <PlayerView game={game} seats={seats} characters={characters} />
      )}
      <Rules />
    </div>
  );
}

// ---------------------------------------------------------------- shared

function useAction() {
  const [pending, startTransition] = useTransition();
  function run(action: () => Promise<ActionResult>, success?: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error);
      else if (success) toast.success(success);
    });
  }
  return { pending, run };
}

function Die({
  face,
  size = "md",
  marked,
  onClick,
  disabled,
  label,
}: {
  face: number | null;
  size?: "sm" | "md" | "lg";
  marked?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  label?: string;
}) {
  const box = { sm: "size-7", md: "size-9", lg: "size-14" }[size];
  const Icon = face ? DICE_ICONS[face - 1] : null;
  const content = Icon ? (
    <Icon className={cn(box, marked && "text-primary")} aria-hidden />
  ) : (
    <span
      className={cn(
        box,
        "inline-flex items-center justify-center rounded-md border border-dashed text-muted-foreground",
      )}
      aria-hidden
    >
      ?
    </span>
  );
  const name = label ?? (face ? `Die showing ${face}` : "Hidden die");
  if (!onClick) {
    return (
      <span role="img" aria-label={name} className="inline-flex">
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={name}
      className="inline-flex rounded-md transition-transform enabled:hover:-translate-y-0.5 enabled:hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
    >
      {content}
    </button>
  );
}

function SeatStatus({ seat }: { seat: ThreeBonesSeatView }) {
  if (seat.decision === "stay") return <Badge>Stayed</Badge>;
  if (seat.decision === "fold") return <Badge variant="secondary">Folded</Badge>;
  if (seat.has_decided) return <Badge variant="outline">Decided</Badge>;
  return (
    <Badge variant="outline" className="text-muted-foreground">
      Thinking…
    </Badge>
  );
}

function SeatList({
  game,
  seats,
}: {
  game: ThreeBonesGameRow;
  seats: ThreeBonesSeatView[];
}) {
  const unit = coinUnit(game.coin);
  if (seats.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nobody has taken a seat yet.
      </p>
    );
  }
  return (
    <ul className="divide-y rounded-lg border">
      {seats.map((seat) => {
        const total = diceTotal(seat.dice);
        const winner = game.winner_seat_id === seat.seat_id;
        return (
          <li
            key={seat.seat_id}
            className={cn(
              "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3",
              winner && "bg-primary/5",
            )}
          >
            <div className="min-w-40 flex-1">
              <p className="flex items-center gap-2 font-medium">
                {winner && <Trophy className="size-4 text-primary" aria-label="Winner" />}
                {seat.character_name}
                {seat.is_mine && (
                  <span className="text-xs font-normal text-muted-foreground">(you)</span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">{seat.player_name}</p>
            </div>
            <div className="flex items-center gap-1">
              {[0, 1, 2].map((i) => (
                <Die
                  key={i}
                  size="sm"
                  face={seat.dice ? seat.dice[i] : null}
                  marked={seat.rerolled_index === i}
                />
              ))}
              <span className="ml-2 w-8 text-right text-sm font-semibold tabular-nums">
                {total ?? ""}
              </span>
            </div>
            <div className="flex min-w-32 flex-col items-end gap-1 text-xs text-muted-foreground">
              <SeatStatus seat={seat} />
              {seat.rerolled_index !== null && seat.previous_face !== null && (
                <span>
                  Rerolled a {seat.previous_face}
                </span>
              )}
              {seat.rolloff.length > 0 && (
                <span>Roll-off: {seat.rolloff.join(", ")}</span>
              )}
              {seat.payout > 0 && (
                <span className="font-medium text-foreground">
                  +{seat.payout} {unit}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function TableSummary({
  game,
  seats,
}: {
  game: ThreeBonesGameRow;
  seats: ThreeBonesSeatView[];
}) {
  const unit = coinUnit(game.coin);
  const waiting = seats.filter((s) => !s.has_decided).length;
  if (!isActive(game)) {
    return <>{outcomeSummary(game, seats)}</>;
  }
  const pot = `Pot: ${game.pot} ${unit}`;
  if (game.status === "open") {
    return (
      <>
        Table open · {seats.length} seated · {pot}
        {seats.length > 0 && waiting === 0 && " · everyone has decided"}
      </>
    );
  }
  return (
    <>
      Table closed · waiting on {waiting} {waiting === 1 ? "player" : "players"} · {pot}
    </>
  );
}

// ---------------------------------------------------------------- DM

const HIDE_KEY = "three-bones:hide-statuses";
let hideFallback = false;

function subscribeHide(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(HIDE_KEY, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(HIDE_KEY, onChange);
  };
}

function readHide(): "hidden" | "shown" {
  try {
    const stored = window.localStorage.getItem(HIDE_KEY);
    if (stored !== null) return stored === "1" ? "hidden" : "shown";
  } catch {
    // Storage can be blocked; fall back to this tab's memory.
  }
  return hideFallback ? "hidden" : "shown";
}

function writeHide(hidden: boolean) {
  hideFallback = hidden;
  try {
    window.localStorage.setItem(HIDE_KEY, hidden ? "1" : "0");
  } catch {
    // Remembered for this tab only.
  }
  window.dispatchEvent(new Event(HIDE_KEY));
}

/**
 * The DM's "hide statuses" switch, remembered per browser. Until the browser
 * has said which it is, treat statuses as hidden so a reload never flashes
 * everyone's dice to someone looking over the DM's shoulder.
 */
function useHideStatuses() {
  const state = useSyncExternalStore(subscribeHide, readHide, () => "unknown");
  return [state !== "shown", (hidden: boolean) => writeHide(hidden)] as const;
}

function DmView({
  game,
  seats,
}: {
  game: ThreeBonesGameRow | null;
  seats: ThreeBonesSeatView[];
}) {
  const [hidden, setHidden] = useHideStatuses();
  const { pending, run } = useAction();
  const [coin, setCoin] = useState<string>("gold_pieces");
  const active = isActive(game);
  const shown = hidden ? seats.map(hideFromOnlookers) : seats;

  const hideToggle = (
    <Button
      variant={hidden ? "secondary" : "outline"}
      size="sm"
      onClick={() => setHidden(!hidden)}
      aria-pressed={hidden}
    >
      {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      {hidden ? "Statuses hidden" : "Hide statuses"}
    </Button>
  );

  return (
    <>
      {!active && (
        <Card>
          <CardHeader>
            <CardTitle>Open a table</CardTitle>
            <CardDescription>
              Players get a heads-up and can join from their Three Bones tab.
              Coins come out of the coin purse of the character they bring.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                run(() => startThreeBones(coin), "The table is open");
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="three-bones-coin">Stakes</Label>
                <select
                  id="three-bones-coin"
                  className={cn(selectClass, "w-40")}
                  value={coin}
                  onChange={(event) => setCoin(event.target.value)}
                  disabled={pending}
                >
                  {THREE_BONES_COINS.map((c) => (
                    <option key={c.key} value={c.key}>
                      1 {c.label.toLowerCase()} piece ({c.unit})
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" disabled={pending}>
                Start a game
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {game && (
        <Card>
          <CardHeader>
            <CardTitle>{active ? "Current game" : "Last game"}</CardTitle>
            <CardDescription>
              <TableSummary game={game} seats={seats} />
            </CardDescription>
            <CardAction>{hideToggle}</CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            {hidden && (
              <p className="text-xs text-muted-foreground">
                Statuses are hidden on this screen. You see only what anyone at
                the table could see.
              </p>
            )}
            <SeatList game={game} seats={shown} />
            {active && (
              <div className="flex flex-wrap gap-2">
                {game.status === "open" && (
                  <Button
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => closeThreeBones(game.id),
                        seats.length && !seats.every((s) => s.has_decided)
                          ? "No more players can join"
                          : undefined,
                      )
                    }
                  >
                    {seats.length === 0
                      ? "Close the empty table"
                      : seats.every((s) => s.has_decided)
                        ? "Close the table and reveal"
                        : "Stop new players joining"}
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    run(() => cancelThreeBones(game.id), "Game called off and coins returned")
                  }
                >
                  Call off the game
                </Button>
              </div>
            )}
            {active && game.status === "open" && seats.length > 0 && (
              <p className="text-xs text-muted-foreground">
                The hand settles once you stop new players joining and every
                seat has folded or stayed.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Player

function PlayerView({
  game,
  seats,
  characters,
}: {
  game: ThreeBonesGameRow | null;
  seats: ThreeBonesSeatView[];
  characters: PlayerCharacter[];
}) {
  const active = isActive(game);
  const mine = seats.find((s) => s.is_mine);

  if (!game || !active) {
    return (
      <>
        <Card>
          <CardHeader>
            <CardTitle>No table is open</CardTitle>
            <CardDescription>
              When the DM opens a game of Three Bones you will get a heads-up,
              and you can take a seat here.
            </CardDescription>
          </CardHeader>
        </Card>
        {game && <LastGame game={game} seats={seats} />}
      </>
    );
  }

  return (
    <>
      {mine ? (
        <MyHand game={game} seat={mine} />
      ) : game.status === "open" ? (
        <JoinTable game={game} characters={characters} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>This table is closed</CardTitle>
            <CardDescription>
              The DM has stopped taking new players for this hand.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>At the table</CardTitle>
          <CardDescription>
            <TableSummary game={game} seats={seats} />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SeatList game={game} seats={seats} />
        </CardContent>
      </Card>
    </>
  );
}

function LastGame({
  game,
  seats,
}: {
  game: ThreeBonesGameRow;
  seats: ThreeBonesSeatView[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Last game</CardTitle>
        <CardDescription>
          <TableSummary game={game} seats={seats} />
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SeatList game={game} seats={seats} />
      </CardContent>
    </Card>
  );
}

function JoinTable({
  game,
  characters,
}: {
  game: ThreeBonesGameRow;
  characters: PlayerCharacter[];
}) {
  const { pending, run } = useAction();
  const coin = game.coin as keyof Pick<
    PlayerCharacter,
    "gold_pieces" | "silver_pieces" | "bronze_pieces"
  >;
  const unit = coinUnit(game.coin);
  const eligible = characters.filter((c) => !c.is_dead && c[coin] > 0);
  const [characterId, setCharacterId] = useState(eligible[0]?.id ?? "");
  const selected = eligible.some((c) => c.id === characterId)
    ? characterId
    : (eligible[0]?.id ?? "");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Take a seat</CardTitle>
        <CardDescription>
          Ante 1 {unit} and roll three dice under the cup. Only you and the DM
          see your dice.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {characters.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You need a character to play. Create one under My Characters.
          </p>
        ) : (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!selected) return;
              run(() => joinThreeBones(game.id, selected));
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="three-bones-character">Play as</Label>
              <select
                id="three-bones-character"
                className={cn(selectClass, "w-64")}
                value={selected}
                onChange={(event) => setCharacterId(event.target.value)}
                disabled={pending || eligible.length === 0}
              >
                {characters.map((c) => (
                  <option
                    key={c.id}
                    value={c.id}
                    disabled={c.is_dead || c[coin] <= 0}
                  >
                    {c.name} ({c[coin]} {unit}
                    {c.is_dead ? ", dead" : ""})
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" disabled={pending || !selected}>
              Ante 1 {unit} and roll
            </Button>
            {eligible.length === 0 && (
              <p className="w-full text-sm text-muted-foreground">
                None of your characters has a {unit} to ante.
              </p>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function MyHand({
  game,
  seat,
}: {
  game: ThreeBonesGameRow;
  seat: ThreeBonesSeatView;
}) {
  const { pending, run } = useAction();
  const unit = coinUnit(game.coin);
  const dice = seat.dice ?? [];
  const canReroll = !seat.has_decided && seat.rerolled_index === null;
  const total = diceTotal(seat.dice);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your cup · {seat.character_name}</CardTitle>
        <CardDescription>
          {canReroll
            ? "Click one die to reroll it. You get one reroll, and you can skip it."
            : seat.has_decided
              ? seat.decision === "stay"
                ? "You stayed. Your dice stay under the cup until everyone has decided."
                : "You folded. Your dice stay hidden."
              : "Reroll used. Fold, or stay for one more coin."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3">
          {dice.map((face, i) => (
            <Die
              key={i}
              face={face}
              size="lg"
              marked={seat.rerolled_index === i}
              onClick={
                canReroll
                  ? () => run(() => rerollThreeBonesDie(game.id, i))
                  : undefined
              }
              disabled={pending}
              label={
                canReroll
                  ? `Reroll die ${i + 1}, showing ${face}`
                  : `Die ${i + 1} showing ${face}`
              }
            />
          ))}
          <span className="ml-2 text-3xl font-bold tabular-nums">{total}</span>
        </div>
        {seat.rerolled_index !== null && seat.previous_face !== null && (
          <p className="text-sm text-muted-foreground">
            Die {seat.rerolled_index + 1} was a {seat.previous_face} before the
            reroll.
          </p>
        )}
        {!seat.has_decided && (
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={pending}
              onClick={() => run(() => decideThreeBones(game.id, true))}
            >
              Stay (+1 {unit})
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => decideThreeBones(game.id, false))}
            >
              Fold
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------- rules

function Rules() {
  return (
    <details className="rounded-lg border px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">How to play</summary>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-muted-foreground">
        <li>Everyone antes one coin and secretly rolls 3d6 under a cup.</li>
        <li>After seeing their roll, each player may reroll one die, once.</li>
        <li>
          Everyone folds or stays. Staying adds one coin to the pot. Dice stay
          hidden until everyone has decided.
        </li>
        <li>
          Highest total wins the pot. If only one player stays, they take it
          without revealing. Ties go to a one-die roll-off. If everyone folds,
          the antes go back.
        </li>
      </ol>
    </details>
  );
}
