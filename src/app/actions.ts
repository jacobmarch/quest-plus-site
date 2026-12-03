"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireDm, requireSession } from "@/lib/auth";
import type { InventoryRow } from "@/lib/database.types";
import {
  catalogKey,
  planAssignment,
  sanitizeDamage,
  sanitizeEffects,
} from "@/lib/items";
import { MAP_BUCKET, validateMapName, validMapStoragePath } from "@/lib/maps";
import { isThreeBonesCoin } from "@/lib/three-bones";

export type ActionResult = { ok: true } | { ok: false; error: string };

function toError(err: unknown): ActionResult {
  return { ok: false, error: err instanceof Error ? err.message : String(err) };
}

// ---------------------------------------------------------------- maps

export async function createMap(input: {
  name: string;
  parentId: string | null;
  storagePath: string;
}): Promise<ActionResult & { id?: string }> {
  try {
    const session = await requireDm();
    const name = validateMapName(input.name);
    if (!validMapStoragePath(input.storagePath, session.user.id)) {
      throw new Error("Invalid map image path.");
    }
    const supabase = await createClient();
    // Check the upload exists before creating a tree entry.
    const { data: object, error: objectError } = await supabase.storage
      .from(MAP_BUCKET).info(input.storagePath);
    if (objectError || !object) throw new Error("Map image upload was not found.");
    const { data, error } = await supabase.from("maps").insert({
      name,
      parent_id: input.parentId,
      storage_path: input.storagePath,
      created_by: session.user.id,
    }).select("id").single();
    if (error) throw new Error(error.message);
    revalidatePath("/maps");
    return { ok: true, id: data.id };
  } catch (err) {
    return toError(err);
  }
}

export async function renameMap(id: string, name: string): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.from("maps")
      .update({ name: validateMapName(name) }).eq("id", id).select("id").single();
    if (error) throw new Error(error.message);
    revalidatePath("/maps");
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function deleteMap(id: string): Promise<ActionResult & { warning?: string }> {
  try {
    await requireDm();
    const supabase = await createClient();
    // Delete metadata first: the FK atomically rejects non-leaf deletion even
    // if another DM adds a child concurrently. Storage refuses referenced files.
    const { data, error } = await supabase.from("maps").delete()
      .eq("id", id).select("storage_path").single();
    if (error) throw new Error(error.code === "23503"
      ? "Delete this map's submaps first." : error.message);
    let warning: string | undefined;
    try {
      const { error: storageError } = await supabase.storage.from(MAP_BUCKET)
        .remove([data.storage_path]);
      if (storageError) throw storageError;
    } catch {
      warning = `Map removed, but its image could not be cleaned up. Ask the DM to remove the unused Storage object: ${data.storage_path}`;
    }
    revalidatePath("/maps");
    return { ok: true, warning };
  } catch (err) {
    return toError(err);
  }
}

// ---------------------------------------------------------------- auth

export async function signUp(
  email: string,
  password: string,
  displayName: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName } },
  });
  if (error) return { ok: false, error: error.message };
  // When email confirmation is required, no session comes back — send the
  // user to login with a "check your inbox" notice instead of the app.
  if (!data.session) {
    redirect("/login?confirm=sent");
  }
  redirect("/");
}

export async function signIn(
  email: string,
  password: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) return { ok: false, error: error.message };
  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

// ------------------------------------------------------------ characters

export async function createCharacter(input: {
  name: string;
  kind: "pc" | "enemy";
  classId?: string | null;
  maxHp?: number;
}): Promise<ActionResult & { id?: string }> {
  try {
    const session = await requireSession();
    if (input.kind === "pc") {
      if (session.isDm) {
        throw new Error("Players create their own characters");
      }
    } else {
      await requireDm();
    }
    const supabase = await createClient();

    const insert = {
      name: input.name.trim(),
      kind: input.kind,
      class_id: input.classId ?? null,
      max_hp: input.maxHp ?? 10,
      current_hp: input.maxHp ?? 10,
      owner_id: session.user.id,
    };

    const { data, error } = await supabase
      .from("characters")
      .insert(insert)
      .select("id")
      .single();

    if (error) throw new Error(error.message);
    if (input.classId) {
      const { error: skillError } = await supabase.rpc("grant_default_skills", {
        p_character: data.id,
      });
      if (skillError) throw new Error(skillError.message);
    }
    revalidatePath("/characters");
    revalidatePath("/party");
    revalidatePath("/bestiary");
    revalidatePath("/");
    return { ok: true, id: data.id };
  } catch (err) {
    return toError(err);
  }
}

export async function updateCharacterFields(
  id: string,
  fields: Record<string, unknown>,
): Promise<ActionResult> {
  try {
    await requireSession();
    const supabase = await createClient();

    // DM-owned fields must go through the validated RPC.
    const dmFields = ["level", "xp", "kind", "owner_id"];
    const hasDmFields = dmFields.some((k) => k in fields);
    if (hasDmFields) {
      const { error } = await supabase.rpc("dm_update_character", {
        p_id: id,
        p_updates: fields,
      });
      if (error) throw new Error(error.message);
    }

    const playerFields = Object.fromEntries(
      Object.entries(fields).filter(([k]) => !dmFields.includes(k)),
    );
    if (Object.keys(playerFields).length > 0) {
      const { error } = await supabase
        .from("characters")
        .update(playerFields)
        .eq("id", id);
      if (error) throw new Error(error.message);
    }

    revalidatePath(`/characters/${id}`);
    revalidatePath("/party");
    revalidatePath("/bestiary");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function deleteCharacter(id: string): Promise<ActionResult> {
  try {
    await requireSession();
    const supabase = await createClient();
    const { error } = await supabase.from("characters").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/characters");
    revalidatePath("/party");
    revalidatePath("/bestiary");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function levelUpCharacter(id: string): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();

    const { data: character, error: fetchErr } = await supabase
      .from("characters")
      .select("level")
      .eq("id", id)
      .single();
    if (fetchErr) throw new Error(fetchErr.message);

    const { error } = await supabase.rpc("dm_update_character", {
      p_id: id,
      p_updates: { level: character.level + 1 },
    });
    if (error) throw new Error(error.message);

    revalidatePath(`/characters/${id}`);
    revalidatePath("/party");
    revalidatePath("/bestiary");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

// ----------------------------------------------------------- skill trees

export async function unlockSkill(
  characterId: string,
  skillId: string,
): Promise<ActionResult> {
  try {
    await requireSession();
    const supabase = await createClient();
    const { error } = await supabase.rpc("unlock_skill", {
      p_character: characterId,
      p_skill: skillId,
    });
    if (error) throw new Error(error.message);
    revalidatePath(`/characters/${characterId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function lockSkill(
  characterId: string,
  skillId: string,
): Promise<ActionResult> {
  try {
    await requireSession();
    const supabase = await createClient();
    const { error } = await supabase.rpc("lock_skill", {
      p_character: characterId,
      p_skill: skillId,
    });
    if (error) throw new Error(error.message);
    revalidatePath(`/characters/${characterId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

/** Shows a hidden ability (and the hidden path above it) to one character. */
export async function revealSkill(
  characterId: string,
  skillId: string,
): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.rpc("reveal_skill", {
      p_character: characterId,
      p_skill: skillId,
    });
    if (error) throw new Error(error.message);
    revalidatePath(`/characters/${characterId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

/** Takes back a reveal. Abilities the character already learned stay. */
export async function unrevealSkill(
  characterId: string,
  skillId: string,
): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase
      .from("skill_reveals")
      .delete()
      .eq("character_id", characterId)
      .eq("skill_id", skillId);
    if (error) throw new Error(error.message);
    revalidatePath(`/characters/${characterId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

// ------------------------------------------------------------- classes

export async function upsertClass(input: {
  id?: string;
  name: string;
  description: string;
  pointsPerLevel: number;
}): Promise<ActionResult & { id?: string }> {
  try {
    await requireDm();
    const supabase = await createClient();

    if (input.id) {
      const { error } = await supabase
        .from("classes")
        .update({
          name: input.name,
          description: input.description,
          points_per_level: input.pointsPerLevel,
        })
        .eq("id", input.id);
      if (error) throw new Error(error.message);
      revalidatePath("/trees");
      revalidatePath(`/trees/${input.id}`);
      return { ok: true, id: input.id };
    }

    const { data, error } = await supabase
      .from("classes")
      .insert({
        name: input.name,
        description: input.description,
        points_per_level: input.pointsPerLevel,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    revalidatePath("/trees");
    return { ok: true, id: data.id };
  } catch (err) {
    return toError(err);
  }
}

export async function deleteClass(id: string): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.from("classes").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/trees");
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

// --------------------------------------------------------------- skills

export async function upsertSkill(input: {
  id?: string;
  classId: string;
  name: string;
  description: string;
  cost: number;
  prereqSkillIds: string[];
  isDefault: boolean;
  /** Drafts sit in the DM's tray: hidden from players, no links. Omit to keep. */
  isDraft?: boolean;
  /** Hidden abilities stay off players' trees until revealed. Omit to keep. */
  isHidden?: boolean;
}): Promise<ActionResult & { id?: string }> {
  try {
    await requireDm();
    const supabase = await createClient();

    const row = {
      class_id: input.classId,
      name: input.name,
      description: input.description,
      cost: input.cost,
      prereq_skill_ids: input.isDraft ? [] : input.prereqSkillIds,
      is_default: input.isDraft ? false : input.isDefault,
      ...(input.isDraft === undefined ? {} : { is_draft: input.isDraft }),
      ...(input.isHidden === undefined ? {} : { is_hidden: input.isHidden }),
    };

    if (input.id) {
      const { error } = await supabase
        .from("skills")
        .update(row)
        .eq("id", input.id);
      if (error) throw new Error(error.message);
      revalidatePath(`/trees/${input.classId}`);
      return { ok: true, id: input.id };
    }

    const { data, error } = await supabase
      .from("skills")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    revalidatePath(`/trees/${input.classId}`);
    return { ok: true, id: data.id };
  } catch (err) {
    return toError(err);
  }
}

/** Moves a draft from the tray onto the tree, under a parent or as Tier 1. */
export async function placeDraftSkill(
  id: string,
  classId: string,
  parentId: string | null,
): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase
      .from("skills")
      .update({ is_draft: false, prereq_skill_ids: parentId ? [parentId] : [] })
      .eq("id", id)
      .eq("class_id", classId);
    if (error) throw new Error(error.message);
    revalidatePath(`/trees/${classId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function deleteSkill(
  id: string,
  classId: string,
): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.from("skills").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath(`/trees/${classId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

// ---------------------------------------------------------------- items

export async function upsertItem(input: {
  id?: string;
  name: string;
  description: string;
  damage: string;
  isUnique: boolean;
  effects: Array<{
    name: string;
    description?: string;
    impact?: string;
    hidden?: boolean;
  }>;
}): Promise<ActionResult & { id?: string }> {
  try {
    await requireDm();
    const name = input.name.trim();
    if (!name || name.length > 200) {
      throw new Error("Item name must be between 1 and 200 characters");
    }
    const damage = sanitizeDamage(input.damage);
    const effects = sanitizeEffects(input.effects).map(
      ({ name, description, impact, hidden }) => ({
        name,
        description,
        impact,
        hidden,
      }),
    );
    const supabase = await createClient();
    const row = {
      name,
      description: input.description.trim(),
      damage,
      effects,
      is_unique: input.isUnique,
    };
    const query = input.id
      ? supabase.from("items").update(row).eq("id", input.id)
      : supabase.from("items").insert(row);
    const { data, error } = await query.select("id").single();
    if (error) throw new Error(error.message);
    revalidatePath("/items");
    return { ok: true, id: data.id };
  } catch (err) {
    return toError(err);
  }
}

export async function deleteItem(id: string): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.from("items").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/items");
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

/** Give a catalog item to a character. A unique item moves from whoever holds it. */
export async function assignItem(input: {
  itemId: string;
  characterId: string;
  quantity: number;
}): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const [itemRes, inventoryRes] = await Promise.all([
      supabase.from("items").select("name, is_unique").eq("id", input.itemId).single(),
      supabase.rpc("list_visible_inventory"),
    ]);
    if (itemRes.error) throw new Error(itemRes.error.message);
    if (inventoryRes.error) throw new Error(inventoryRes.error.message);
    const item = itemRes.data;
    const copies: InventoryRow[] = inventoryRes.data ?? [];
    const holders = copies
      .filter((row) => catalogKey(row.item_name) === catalogKey(item.name))
      .map((row) => ({
        characterId: row.character_id,
        characterName: "That character",
        quantity: row.quantity,
      }));
    const plan = planAssignment({
      isUnique: item.is_unique,
      holders,
      targetCharacterId: input.characterId,
      quantity: input.quantity,
    });
    const { error } =
      plan.kind === "transfer"
        ? await supabase.rpc("transfer_inventory", {
            p_from_character: plan.fromCharacterId,
            p_to_character: input.characterId,
            p_item_name: item.name,
            p_quantity: plan.quantity,
          })
        : await supabase.rpc("adjust_inventory", {
            p_character: input.characterId,
            p_item_name: item.name,
            p_delta: plan.quantity,
          });
    if (error) throw new Error(error.message);
    revalidatePath("/items");
    revalidatePath(`/characters/${input.characterId}`);
    if (plan.kind === "transfer") {
      revalidatePath(`/characters/${plan.fromCharacterId}`);
    }
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

// ------------------------------------------------------------ inventory

export async function adjustInventory(input: {
  characterId: string;
  itemName: string;
  delta: number;
}): Promise<ActionResult> {
  try {
    await requireSession();
    if (
      !input.characterId ||
      !input.itemName.trim() ||
      input.itemName.trim().length > 200 ||
      !Number.isInteger(input.delta) ||
      input.delta === 0
    ) {
      throw new Error("Invalid inventory change");
    }

    const supabase = await createClient();
    const { error } = await supabase.rpc("adjust_inventory", {
      p_character: input.characterId,
      p_item_name: input.itemName,
      p_delta: input.delta,
    });
    if (error) throw new Error(error.message);

    revalidatePath(`/characters/${input.characterId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function transferInventory(input: {
  fromCharacterId: string;
  toCharacterId: string;
  itemName: string;
  quantity: number;
}): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.rpc("transfer_inventory", {
      p_from_character: input.fromCharacterId,
      p_to_character: input.toCharacterId,
      p_item_name: input.itemName,
      p_quantity: input.quantity,
    });
    if (error) throw new Error(error.message);
    revalidatePath(`/characters/${input.fromCharacterId}`);
    revalidatePath(`/characters/${input.toCharacterId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function updateInventoryDetails(input: {
  characterId: string;
  itemName: string;
  damage: string;
  effects: Array<{
    name: string;
    description?: string;
    impact?: string;
    hidden?: boolean;
    revealed?: boolean;
  }>;
}): Promise<ActionResult> {
  try {
    await requireSession();
    const damage = sanitizeDamage(input.damage);
    const effects = sanitizeEffects(input.effects);
    const supabase = await createClient();
    const { error } = await supabase.rpc("update_inventory_details", {
      p_character: input.characterId,
      p_item_name: input.itemName,
      p_damage: damage,
      p_effects: effects,
    });
    if (error) throw new Error(error.message);
    revalidatePath(`/characters/${input.characterId}`);
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

// -------------------------------------------------------- session notes

export async function upsertSessionNote(input: {
  id?: string;
  title: string;
  occurredOn: string;
  contentMd: string;
}): Promise<ActionResult & { id?: string }> {
  try {
    await requireDm();
    const supabase = await createClient();
    const row = {
      title: input.title,
      occurred_on: input.occurredOn,
      content_md: input.contentMd,
    };

    if (input.id) {
      const { error } = await supabase
        .from("session_notes")
        .update(row)
        .eq("id", input.id);
      if (error) throw new Error(error.message);
      revalidatePath("/sessions");
      return { ok: true, id: input.id };
    }

    const { data, error } = await supabase
      .from("session_notes")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    revalidatePath("/sessions");
    return { ok: true, id: data.id };
  } catch (err) {
    return toError(err);
  }
}

export async function deleteSessionNote(id: string): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase
      .from("session_notes")
      .delete()
      .eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/sessions");
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

// ---------------------------------------------------------------- three bones

function revalidateThreeBones() {
  revalidatePath("/three-bones");
}

export async function startThreeBones(coin: string): Promise<ActionResult> {
  try {
    await requireDm();
    if (!isThreeBonesCoin(coin)) throw new Error("Pick gold, silver or bronze.");
    const supabase = await createClient();
    const { error } = await supabase.rpc("three_bones_start", { p_coin: coin });
    if (error) throw new Error(error.message);
    revalidateThreeBones();
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function joinThreeBones(
  gameId: string,
  characterId: string,
): Promise<ActionResult> {
  try {
    await requireSession();
    const supabase = await createClient();
    const { error } = await supabase.rpc("three_bones_join", {
      p_game: gameId,
      p_character: characterId,
    });
    if (error) throw new Error(error.message);
    revalidateThreeBones();
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function rerollThreeBonesDie(
  gameId: string,
  die: number,
): Promise<ActionResult> {
  try {
    await requireSession();
    const supabase = await createClient();
    const { error } = await supabase.rpc("three_bones_reroll", {
      p_game: gameId,
      p_die: die,
    });
    if (error) throw new Error(error.message);
    revalidateThreeBones();
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function decideThreeBones(
  gameId: string,
  stay: boolean,
): Promise<ActionResult> {
  try {
    await requireSession();
    const supabase = await createClient();
    const { error } = await supabase.rpc("three_bones_decide", {
      p_game: gameId,
      p_stay: stay,
    });
    if (error) throw new Error(error.message);
    revalidateThreeBones();
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function closeThreeBones(gameId: string): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.rpc("three_bones_close", { p_game: gameId });
    if (error) throw new Error(error.message);
    revalidateThreeBones();
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}

export async function cancelThreeBones(gameId: string): Promise<ActionResult> {
  try {
    await requireDm();
    const supabase = await createClient();
    const { error } = await supabase.rpc("three_bones_cancel", { p_game: gameId });
    if (error) throw new Error(error.message);
    revalidateThreeBones();
    return { ok: true };
  } catch (err) {
    return toError(err);
  }
}
