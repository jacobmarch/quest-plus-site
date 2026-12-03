-- Three Bones: a casino dice game the DM opens and Players join.
--
-- Rules
--   1. Everyone antes one coin and secretly rolls 3d6.
--   2. After seeing their roll, each Player may reroll one die once.
--   3. Everyone folds or stays. Staying adds one coin to the pot. Dice stay
--      hidden until everyone has decided.
--   4. Highest total wins. A lone stayer takes the pot without revealing.
--      Ties go to one-die roll-offs. If everyone folds, the antes go back.
--
-- Dice are rolled in Postgres so a Player cannot pick their faces or reroll
-- twice, and other Players' dice never leave the database: Players read the
-- table through three_bones_table(), which masks every seat but their own
-- until the showdown. Coins come out of (and go back into) the character's
-- coin purse in the denomination the DM picked for the table.

create table public.three_bones_games (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'open'
    check (status in ('open', 'closed', 'finished', 'cancelled')),
  coin text not null default 'gold_pieces'
    check (coin in ('gold_pieces', 'silver_pieces', 'bronze_pieces')),
  pot integer not null default 0 check (pot >= 0),
  seat_count integer not null default 0 check (seat_count >= 0),
  decided_count integer not null default 0 check (decided_count >= 0),
  outcome text
    check (outcome in ('showdown', 'uncontested', 'all_folded', 'cancelled')),
  winner_seat_id uuid,
  winner_name text,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

-- At most one table is taking players or waiting on decisions at a time.
create unique index three_bones_games_one_active_idx
  on public.three_bones_games ((true))
  where status in ('open', 'closed');
create index three_bones_games_created_at_idx
  on public.three_bones_games (created_at desc);

create table public.three_bones_seats (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.three_bones_games (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  player_name text not null,
  character_id uuid references public.characters (id) on delete set null,
  character_name text not null,
  dice integer[] not null
    check (cardinality(dice) = 3 and dice <@ array[1, 2, 3, 4, 5, 6]),
  rerolled_index integer check (rerolled_index between 0 and 2),
  previous_face integer check (previous_face between 1 and 6),
  decision text check (decision in ('fold', 'stay')),
  revealed boolean not null default false,
  rolloff integer[] not null default '{}',
  paid integer not null default 1 check (paid >= 0),
  payout integer not null default 0 check (payout >= 0),
  joined_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (game_id, player_id)
);

create index three_bones_seats_game_idx on public.three_bones_seats (game_id);

alter table public.three_bones_games
  add constraint three_bones_games_winner_seat_fkey
  foreign key (winner_seat_id) references public.three_bones_seats (id)
  on delete set null;

-- ---------------------------------------------------------------- access

alter table public.three_bones_games enable row level security;
alter table public.three_bones_seats enable row level security;

-- The game row holds only table-wide facts (status, pot, counts, winner).
create policy "three_bones_games_select_all"
  on public.three_bones_games for select
  to authenticated
  using (true);

-- Raw seats (with dice) are the Player's own or the DM's. Everyone else goes
-- through three_bones_table(), which masks what they may not see.
create policy "three_bones_seats_select_own_or_dm"
  on public.three_bones_seats for select
  to authenticated
  using (player_id = (select auth.uid()) or private.is_dm());

revoke all on public.three_bones_games from anon;
revoke all on public.three_bones_seats from anon;
revoke insert, update, delete on public.three_bones_games from authenticated;
revoke insert, update, delete on public.three_bones_seats from authenticated;
grant select on public.three_bones_games to authenticated;
grant select on public.three_bones_seats to authenticated;

-- ---------------------------------------------------------------- helpers

create or replace function private.three_bones_die()
returns integer
language sql
volatile
set search_path = ''
as $$
  select 1 + floor(random() * 6)::integer
$$;

-- Add (or with a negative delta, take) coins from a character's purse.
create or replace function private.three_bones_move_coins(
  p_character uuid,
  p_coin text,
  p_delta integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_coin not in ('gold_pieces', 'silver_pieces', 'bronze_pieces') then
    raise exception 'Unknown coin %', p_coin;
  end if;
  if p_delta = 0 then
    return;
  end if;
  if p_character is null then
    if p_delta < 0 then
      raise exception 'That character has left the table';
    end if;
    -- A payout to a deleted character has nowhere to go.
    return;
  end if;

  execute format(
    'update public.characters set %1$I = %1$I + $1 where id = $2 and %1$I + $1 >= 0',
    p_coin
  ) using p_delta, p_character;
  get diagnostics v_rows = row_count;

  if v_rows = 0 and p_delta < 0 then
    raise exception 'Not enough % pieces', replace(p_coin, '_pieces', '');
  end if;
end;
$$;

-- Settle the hand once the table is closed and every seat has decided.
create or replace function private.three_bones_try_resolve(p_game uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.three_bones_games;
  v_seat record;
  v_stayers integer;
  v_best integer;
  v_tied uuid[];
  v_winner uuid;
  v_winner_character uuid;
  v_winner_name text;
  v_outcome text;
begin
  select * into v_game
  from public.three_bones_games
  where id = p_game
  for update;

  if not found
    or v_game.status <> 'closed'
    or v_game.decided_count < v_game.seat_count then
    return;
  end if;

  select count(*) into v_stayers
  from public.three_bones_seats
  where game_id = p_game and decision = 'stay';

  if v_stayers = 0 then
    -- Everyone folded: the hand is void and each ante goes back.
    for v_seat in
      select * from public.three_bones_seats where game_id = p_game
    loop
      perform private.three_bones_move_coins(v_seat.character_id, v_game.coin, v_seat.paid);
    end loop;
    update public.three_bones_seats set payout = paid where game_id = p_game;
    update public.three_bones_games
    set status = 'finished', outcome = 'all_folded', pot = 0,
        finished_at = now(), updated_at = now()
    where id = p_game;
    return;
  end if;

  if v_stayers = 1 then
    -- A lone stayer takes the pot without showing their dice.
    select id into v_winner
    from public.three_bones_seats
    where game_id = p_game and decision = 'stay';
    v_outcome := 'uncontested';
  else
    update public.three_bones_seats
    set revealed = true
    where game_id = p_game and decision = 'stay';

    select max(dice[1] + dice[2] + dice[3]) into v_best
    from public.three_bones_seats
    where game_id = p_game and decision = 'stay';

    select array_agg(id) into v_tied
    from public.three_bones_seats
    where game_id = p_game
      and decision = 'stay'
      and dice[1] + dice[2] + dice[3] = v_best;

    -- Ties go to a one-die roll-off, repeated until one seat is highest.
    while cardinality(v_tied) > 1 loop
      update public.three_bones_seats
      set rolloff = rolloff || private.three_bones_die()
      where id = any (v_tied);

      select max(rolloff[cardinality(rolloff)]) into v_best
      from public.three_bones_seats
      where id = any (v_tied);

      select array_agg(id) into v_tied
      from public.three_bones_seats
      where id = any (v_tied)
        and rolloff[cardinality(rolloff)] = v_best;
    end loop;

    v_winner := v_tied[1];
    v_outcome := 'showdown';
  end if;

  update public.three_bones_seats
  set payout = v_game.pot
  where id = v_winner
  returning character_id, character_name into v_winner_character, v_winner_name;

  perform private.three_bones_move_coins(v_winner_character, v_game.coin, v_game.pot);

  update public.three_bones_games
  set status = 'finished', outcome = v_outcome,
      winner_seat_id = v_winner, winner_name = v_winner_name,
      finished_at = now(), updated_at = now()
  where id = p_game;
end;
$$;

-- ---------------------------------------------------------------- RPCs

create or replace function public.three_bones_start(p_coin text default 'gold_pieces')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.is_dm() then
    raise exception 'Only the DM can start Three Bones';
  end if;
  if exists (
    select 1 from public.three_bones_games where status in ('open', 'closed')
  ) then
    raise exception 'A game of Three Bones is already running';
  end if;

  insert into public.three_bones_games (coin, created_by)
  values (coalesce(p_coin, 'gold_pieces'), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.three_bones_join(p_game uuid, p_character uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.three_bones_games;
  v_character public.characters;
  v_player_name text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if private.is_dm() then
    raise exception 'The DM runs the table and cannot take a seat';
  end if;

  select * into v_game
  from public.three_bones_games
  where id = p_game
  for update;
  if not found or v_game.status <> 'open' then
    raise exception 'This table is not taking new players';
  end if;

  if exists (
    select 1 from public.three_bones_seats
    where game_id = p_game and player_id = auth.uid()
  ) then
    raise exception 'You already have a seat at this table';
  end if;

  select * into v_character
  from public.characters
  where id = p_character and kind = 'pc' and owner_id = auth.uid();
  if not found then
    raise exception 'Choose one of your own characters';
  end if;
  if v_character.is_dead then
    raise exception 'The dead cannot gamble';
  end if;

  -- Ante one coin.
  perform private.three_bones_move_coins(v_character.id, v_game.coin, -1);

  select display_name into v_player_name
  from public.profiles
  where id = auth.uid();

  insert into public.three_bones_seats (
    game_id, player_id, player_name, character_id, character_name, dice
  )
  values (
    p_game,
    auth.uid(),
    coalesce(v_player_name, 'Player'),
    v_character.id,
    v_character.name,
    array[
      private.three_bones_die(),
      private.three_bones_die(),
      private.three_bones_die()
    ]
  );

  update public.three_bones_games
  set pot = pot + 1, seat_count = seat_count + 1, updated_at = now()
  where id = p_game;
end;
$$;

create or replace function public.three_bones_reroll(p_game uuid, p_die integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.three_bones_games;
  v_seat public.three_bones_seats;
begin
  select * into v_game
  from public.three_bones_games
  where id = p_game
  for update;
  if not found or v_game.status not in ('open', 'closed') then
    raise exception 'This game is over';
  end if;

  select * into v_seat
  from public.three_bones_seats
  where game_id = p_game and player_id = auth.uid()
  for update;
  if not found then
    raise exception 'You are not seated at this table';
  end if;
  if v_seat.decision is not null then
    raise exception 'You already decided this hand';
  end if;
  if v_seat.rerolled_index is not null then
    raise exception 'You already rerolled a die';
  end if;
  if p_die is null or p_die not between 0 and 2 then
    raise exception 'Pick one of your three dice';
  end if;

  update public.three_bones_seats
  set previous_face = dice[p_die + 1],
      rerolled_index = p_die,
      dice[p_die + 1] = private.three_bones_die()
  where id = v_seat.id;

  -- Bump the game so live views refresh (the DM watches rerolls).
  update public.three_bones_games set updated_at = now() where id = p_game;
end;
$$;

create or replace function public.three_bones_decide(p_game uuid, p_stay boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.three_bones_games;
  v_seat public.three_bones_seats;
  v_cost integer := case when p_stay then 1 else 0 end;
begin
  if p_stay is null then
    raise exception 'Choose to fold or stay';
  end if;

  select * into v_game
  from public.three_bones_games
  where id = p_game
  for update;
  if not found or v_game.status not in ('open', 'closed') then
    raise exception 'This game is over';
  end if;

  select * into v_seat
  from public.three_bones_seats
  where game_id = p_game and player_id = auth.uid()
  for update;
  if not found then
    raise exception 'You are not seated at this table';
  end if;
  if v_seat.decision is not null then
    raise exception 'You already decided this hand';
  end if;

  -- Staying puts one more coin in the pot.
  perform private.three_bones_move_coins(v_seat.character_id, v_game.coin, -v_cost);

  update public.three_bones_seats
  set decision = case when p_stay then 'stay' else 'fold' end,
      decided_at = now(),
      paid = paid + v_cost
  where id = v_seat.id;

  update public.three_bones_games
  set pot = pot + v_cost, decided_count = decided_count + 1, updated_at = now()
  where id = p_game;

  perform private.three_bones_try_resolve(p_game);
end;
$$;

-- Stop taking players. The hand settles as soon as every seat has decided.
create or replace function public.three_bones_close(p_game uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.three_bones_games;
begin
  if not private.is_dm() then
    raise exception 'Only the DM can close the table';
  end if;

  select * into v_game
  from public.three_bones_games
  where id = p_game
  for update;
  if not found or v_game.status <> 'open' then
    raise exception 'This table is not open';
  end if;

  if v_game.seat_count = 0 then
    update public.three_bones_games
    set status = 'cancelled', outcome = 'cancelled',
        finished_at = now(), updated_at = now()
    where id = p_game;
    return;
  end if;

  update public.three_bones_games
  set status = 'closed', updated_at = now()
  where id = p_game;

  perform private.three_bones_try_resolve(p_game);
end;
$$;

-- Call the game off and give every seat back what it paid.
create or replace function public.three_bones_cancel(p_game uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.three_bones_games;
  v_seat record;
begin
  if not private.is_dm() then
    raise exception 'Only the DM can cancel the game';
  end if;

  select * into v_game
  from public.three_bones_games
  where id = p_game
  for update;
  if not found or v_game.status not in ('open', 'closed') then
    raise exception 'This game is already over';
  end if;

  for v_seat in
    select * from public.three_bones_seats where game_id = p_game
  loop
    perform private.three_bones_move_coins(v_seat.character_id, v_game.coin, v_seat.paid);
  end loop;
  update public.three_bones_seats set payout = paid where game_id = p_game;

  update public.three_bones_games
  set status = 'cancelled', outcome = 'cancelled', pot = 0,
      finished_at = now(), updated_at = now()
  where id = p_game;
end;
$$;

-- The table as the caller may see it. Dice show for your own seat, for the DM,
-- and for stayers revealed at a showdown. Fold/stay choices and payouts show
-- for your own seat, for the DM, and for everyone once the game is over.
create or replace function public.three_bones_table(p_game uuid)
returns table (
  seat_id uuid,
  player_name text,
  character_name text,
  is_mine boolean,
  has_decided boolean,
  decision text,
  dice integer[],
  rerolled_index integer,
  previous_face integer,
  rolloff integer[],
  payout integer,
  dice_public boolean,
  decision_public boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with viewer as (
    select auth.uid() as uid, private.is_dm() as is_dm
  ),
  game as (
    select status in ('finished', 'cancelled') as over
    from public.three_bones_games
    where id = p_game
  )
  select
    s.id,
    s.player_name,
    s.character_name,
    s.player_id = v.uid,
    s.decision is not null,
    case when v.is_dm or s.player_id = v.uid or g.over then s.decision end,
    case when v.is_dm or s.player_id = v.uid or s.revealed then s.dice end,
    case when v.is_dm or s.player_id = v.uid or s.revealed then s.rerolled_index end,
    case when v.is_dm or s.player_id = v.uid or s.revealed then s.previous_face end,
    case when v.is_dm or s.player_id = v.uid or s.revealed then s.rolloff
      else '{}'::integer[] end,
    case when v.is_dm or s.player_id = v.uid or g.over then s.payout else 0 end,
    s.revealed,
    g.over
  from public.three_bones_seats s
  cross join viewer v
  cross join game g
  where s.game_id = p_game
    and v.uid is not null
  order by s.joined_at, s.id
$$;

revoke all on function private.three_bones_die() from public, anon, authenticated;
revoke all on function private.three_bones_move_coins(uuid, text, integer) from public, anon, authenticated;
revoke all on function private.three_bones_try_resolve(uuid) from public, anon, authenticated;

revoke all on function public.three_bones_start(text) from public, anon;
revoke all on function public.three_bones_join(uuid, uuid) from public, anon;
revoke all on function public.three_bones_reroll(uuid, integer) from public, anon;
revoke all on function public.three_bones_decide(uuid, boolean) from public, anon;
revoke all on function public.three_bones_close(uuid) from public, anon;
revoke all on function public.three_bones_cancel(uuid) from public, anon;
revoke all on function public.three_bones_table(uuid) from public, anon;
grant execute on function public.three_bones_start(text) to authenticated;
grant execute on function public.three_bones_join(uuid, uuid) to authenticated;
grant execute on function public.three_bones_reroll(uuid, integer) to authenticated;
grant execute on function public.three_bones_decide(uuid, boolean) to authenticated;
grant execute on function public.three_bones_close(uuid) to authenticated;
grant execute on function public.three_bones_cancel(uuid) to authenticated;
grant execute on function public.three_bones_table(uuid) to authenticated;

-- Live updates: every move bumps the game row, which holds no secrets.
alter publication supabase_realtime add table public.three_bones_games;
