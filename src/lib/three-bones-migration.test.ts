import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Run the Three Bones migration against real PostgreSQL (PGlite) so the
// rules, coin movement and per-viewer masking are exercised as written.
const dm = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ava = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const bo = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const cy = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const avaPc = "b1111111-1111-1111-1111-111111111111";
const boPc = "c1111111-1111-1111-1111-111111111111";
const cyPc = "d1111111-1111-1111-1111-111111111111";
let db: PGlite;

type Seat = {
  seat_id: string;
  character_name: string;
  is_mine: boolean;
  has_decided: boolean;
  decision: string | null;
  dice: number[] | null;
  rerolled_index: number | null;
  previous_face: number | null;
  rolloff: number[];
  payout: number;
  dice_public: boolean;
  decision_public: boolean;
};

async function as<T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

async function start(coin = "gold_pieces") {
  const [row] = await as<{ id: string }>(dm, "select public.three_bones_start($1) as id", [coin]);
  return row.id;
}

const join = (user: string, game: string, pc: string) =>
  as(user, "select public.three_bones_join($1, $2)", [game, pc]);
const decide = (user: string, game: string, stay: boolean) =>
  as(user, "select public.three_bones_decide($1, $2)", [game, stay]);
const table = (user: string, game: string) =>
  as<Seat>(user, "select * from public.three_bones_table($1)", [game]);

async function gold(pc: string) {
  const { rows } = await db.query<{ gold_pieces: number }>(
    "select gold_pieces from public.characters where id = $1",
    [pc],
  );
  return rows[0].gold_pieces;
}

async function game(id: string) {
  const { rows } = await db.query<{
    status: string;
    pot: number;
    outcome: string | null;
    winner_name: string | null;
  }>("select status, pot, outcome, winner_name from public.three_bones_games where id = $1", [id]);
  return rows[0];
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth; create schema private;
    create publication supabase_realtime;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.profiles(id uuid primary key, role text, display_name text);
    insert into public.profiles values
      ('${dm}', 'dm', 'Dana'), ('${ava}', 'player', 'Ava'),
      ('${bo}', 'player', 'Bo'), ('${cy}', 'player', 'Cy');
    create function private.is_dm() returns boolean language sql stable security definer set search_path = '' as
      $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'dm') $$;
    create table public.characters(
      id uuid primary key, kind text not null default 'pc', name text not null,
      owner_id uuid references public.profiles(id), is_dead boolean not null default false,
      gold_pieces integer not null default 0 check (gold_pieces >= 0),
      silver_pieces integer not null default 0 check (silver_pieces >= 0),
      bronze_pieces integer not null default 0 check (bronze_pieces >= 0)
    );
    grant usage on schema public, auth, private to authenticated, anon;
  `);
  await db.exec(readFileSync(resolve("supabase/migrations/20261203010000_three_bones.sql"), "utf8"));
}, 20000);

beforeEach(async () => {
  await db.exec(`
    delete from public.three_bones_games;
    delete from public.characters;
    insert into public.characters(id, name, owner_id, gold_pieces, silver_pieces) values
      ('${avaPc}', 'Avalon', '${ava}', 10, 1),
      ('${boPc}', 'Boris', '${bo}', 10, 0),
      ('${cyPc}', 'Cyra', '${cy}', 10, 0);
  `);
});

afterAll(async () => {
  await db?.close();
});

describe.sequential("Three Bones migration", () => {
  it("lets only the DM start one table at a time", async () => {
    await expect(as(ava, "select public.three_bones_start('gold_pieces')")).rejects.toThrow("Only the DM");
    await start();
    await expect(start()).rejects.toThrow("already running");
  });

  it("antes one coin and rolls 3d6 on join", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    expect(await gold(avaPc)).toBe(9);
    expect((await game(id)).pot).toBe(1);
    const [seat] = await table(ava, id);
    expect(seat.is_mine).toBe(true);
    expect(seat.dice).toHaveLength(3);
    for (const face of seat.dice!) expect(face).toBeGreaterThanOrEqual(1);
    for (const face of seat.dice!) expect(face).toBeLessThanOrEqual(6);
  });

  it("rejects joining twice, with someone else's character, as the DM, or without coins", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    await expect(join(ava, id, avaPc)).rejects.toThrow("already have a seat");
    await expect(join(bo, id, avaPc)).rejects.toThrow("your own characters");
    await expect(join(dm, id, avaPc)).rejects.toThrow("cannot take a seat");
    await db.exec(`update public.characters set gold_pieces = 0 where id = '${boPc}'`);
    await expect(join(bo, id, boPc)).rejects.toThrow("Not enough gold");
    expect((await game(id)).pot).toBe(1);
  });

  it("uses the denomination the DM picked", async () => {
    const id = await start("silver_pieces");
    await join(ava, id, avaPc);
    const { rows } = await db.query<{ silver_pieces: number; gold_pieces: number }>(
      `select silver_pieces, gold_pieces from public.characters where id = '${avaPc}'`,
    );
    expect(rows[0]).toEqual({ silver_pieces: 0, gold_pieces: 10 });
  });

  it("shows Players only their own dice and decision, and the DM everything", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    await join(bo, id, boPc);
    await decide(bo, id, true);

    const avaView = await table(ava, id);
    const boSeen = avaView.find((s) => !s.is_mine)!;
    expect(boSeen.character_name).toBe("Boris");
    expect(boSeen.has_decided).toBe(true);
    expect(boSeen.decision).toBeNull();
    expect(boSeen.dice).toBeNull();
    expect(boSeen.payout).toBe(0);

    const dmView = await table(dm, id);
    expect(dmView.every((s) => s.dice?.length === 3)).toBe(true);
    expect(dmView.find((s) => s.character_name === "Boris")!.decision).toBe("stay");

    // Raw seat rows are not a side door.
    const raw = await as(ava, "select * from public.three_bones_seats");
    expect(raw).toHaveLength(1);
    await expect(as(ava, "update public.three_bones_seats set dice = '{6,6,6}'")).rejects.toThrow();
    await expect(as(ava, "update public.three_bones_games set pot = 0")).rejects.toThrow();
  });

  it("allows exactly one reroll of one die before deciding", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    const [before] = await table(ava, id);
    await as(ava, "select public.three_bones_reroll($1, 1)", [id]);
    const [after] = await table(ava, id);
    expect(after.rerolled_index).toBe(1);
    expect(after.previous_face).toBe(before.dice![1]);
    expect(after.dice![0]).toBe(before.dice![0]);
    expect(after.dice![2]).toBe(before.dice![2]);
    await expect(as(ava, "select public.three_bones_reroll($1, 0)", [id])).rejects.toThrow("already rerolled");

    await join(bo, id, boPc);
    await decide(bo, id, false);
    await expect(as(bo, "select public.three_bones_reroll($1, 0)", [id])).rejects.toThrow("already decided");
    await expect(decide(bo, id, true)).rejects.toThrow("already decided");
  });

  it("charges a coin to stay and settles once the table is closed and all decided", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    await join(bo, id, boPc);
    await join(cy, id, cyPc);
    await db.exec(`
      update public.three_bones_seats set dice = '{6,6,5}' where character_id = '${avaPc}';
      update public.three_bones_seats set dice = '{1,2,3}' where character_id = '${boPc}';
      update public.three_bones_seats set dice = '{6,6,6}' where character_id = '${cyPc}';
    `);
    await decide(ava, id, true);
    await decide(bo, id, true);
    await decide(cy, id, false);
    expect((await game(id)).status).toBe("open");

    await as(dm, "select public.three_bones_close($1)", [id]);
    const result = await game(id);
    expect(result).toMatchObject({ status: "finished", outcome: "showdown", winner_name: "Avalon", pot: 5 });
    expect(await gold(avaPc)).toBe(10 - 2 + 5);
    expect(await gold(boPc)).toBe(8);
    expect(await gold(cyPc)).toBe(9);

    // Stayers are revealed to everyone; the folded hand stays hidden.
    const cyView = await table(cy, id);
    expect(cyView.find((s) => s.character_name === "Boris")!.dice).toEqual([1, 2, 3]);
    expect(cyView.find((s) => s.character_name === "Avalon")!.decision).toBe("stay");
    const boView = await table(bo, id);
    const cySeen = boView.find((s) => s.character_name === "Cyra")!;
    expect(cySeen.dice).toBeNull();
    expect(cySeen.decision).toBe("fold");
  });

  it("pays a lone stayer without revealing their dice", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    await join(bo, id, boPc);
    await as(dm, "select public.three_bones_close($1)", [id]);
    await decide(bo, id, false);
    expect((await game(id)).status).toBe("closed");
    await decide(ava, id, true);
    expect(await game(id)).toMatchObject({ status: "finished", outcome: "uncontested", winner_name: "Avalon" });
    expect(await gold(avaPc)).toBe(11);
    const boView = await table(bo, id);
    expect(boView.find((s) => s.character_name === "Avalon")!.dice).toBeNull();
  });

  it("breaks ties with one-die roll-offs", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    await join(bo, id, boPc);
    await db.exec(`update public.three_bones_seats set dice = '{4,4,4}'`);
    await as(dm, "select public.three_bones_close($1)", [id]);
    await decide(ava, id, true);
    await decide(bo, id, true);
    const seats = await table(dm, id);
    const rounds = seats[0].rolloff.length;
    expect(rounds).toBeGreaterThan(0);
    expect(seats[1].rolloff).toHaveLength(rounds);
    const winner = seats.find((s) => s.payout === 4)!;
    const loser = seats.find((s) => s.payout === 0)!;
    expect(winner.rolloff[rounds - 1]).toBeGreaterThan(loser.rolloff[rounds - 1]);
    for (let i = 0; i < rounds - 1; i++) expect(winner.rolloff[i]).toBe(loser.rolloff[i]);
  });

  it("returns the antes when everyone folds", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    await join(bo, id, boPc);
    await decide(ava, id, false);
    await decide(bo, id, false);
    await as(dm, "select public.three_bones_close($1)", [id]);
    expect(await game(id)).toMatchObject({ status: "finished", outcome: "all_folded", pot: 0 });
    expect(await gold(avaPc)).toBe(10);
    expect(await gold(boPc)).toBe(10);
  });

  it("lets the DM cancel and refund everything paid", async () => {
    const id = await start();
    await join(ava, id, avaPc);
    await join(bo, id, boPc);
    await decide(ava, id, true);
    await expect(as(ava, "select public.three_bones_cancel($1)", [id])).rejects.toThrow("Only the DM");
    await as(dm, "select public.three_bones_cancel($1)", [id]);
    expect(await game(id)).toMatchObject({ status: "cancelled", pot: 0 });
    expect(await gold(avaPc)).toBe(10);
    expect(await gold(boPc)).toBe(10);
    // A new table can open after the last one ends.
    await start();
  });

  it("cancels an empty table on close", async () => {
    const id = await start();
    await as(dm, "select public.three_bones_close($1)", [id]);
    expect((await game(id)).status).toBe("cancelled");
  });
});
