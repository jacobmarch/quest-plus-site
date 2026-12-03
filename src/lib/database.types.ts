export type MapRow = Database["public"]["Tables"]["maps"]["Row"];

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15";
  };
  public: {
    Tables: {
      maps: {
        Row: {
          id: string;
          name: string;
          parent_id: string | null;
          storage_path: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          parent_id?: string | null;
          storage_path: string;
          created_by: string;
          created_at?: string;
        };
        Update: {
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "maps_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "maps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maps_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      character_skills: {
        Row: {
          character_id: string;
          skill_id: string;
        };
        Insert: {
          character_id: string;
          skill_id: string;
        };
        Update: {
          character_id?: string;
          skill_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "character_skills_character_id_fkey";
            columns: ["character_id"];
            isOneToOne: false;
            referencedRelation: "characters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "character_skills_skill_id_fkey";
            columns: ["skill_id"];
            isOneToOne: false;
            referencedRelation: "skills";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_events: {
        Row: {
          action: string;
          actor_id: string | null;
          after_data: Json | null;
          before_data: Json | null;
          created_at: string;
          description: string;
          entity_type: string;
          id: string;
          target_character_id: string | null;
          target_owner_id: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          description: string;
          entity_type: string;
          id?: string;
          target_character_id?: string | null;
          target_owner_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          description?: string;
          entity_type?: string;
          id?: string;
          target_character_id?: string | null;
          target_owner_id?: string | null;
        };
        Relationships: [];
      };
      characters: {
        Row: {
          bronze_pieces: number;
          class_id: string | null;
          created_at: string;
          current_hp: number;
          gold_pieces: number;
          id: string;
          is_dead: boolean;
          kind: string;
          level: number;
          max_hp: number;
          name: string;
          notes: string;
          owner_id: string | null;
          silver_pieces: number;
          stats: Json;
          updated_at: string;
          xp: number;
        };
        Insert: {
          bronze_pieces?: number;
          class_id?: string | null;
          created_at?: string;
          current_hp?: number;
          gold_pieces?: number;
          id?: string;
          is_dead?: boolean;
          kind?: string;
          level?: number;
          max_hp?: number;
          name: string;
          notes?: string;
          owner_id?: string | null;
          silver_pieces?: number;
          stats?: Json;
          updated_at?: string;
          xp?: number;
        };
        Update: {
          bronze_pieces?: number;
          class_id?: string | null;
          created_at?: string;
          current_hp?: number;
          gold_pieces?: number;
          id?: string;
          is_dead?: boolean;
          kind?: string;
          level?: number;
          max_hp?: number;
          name?: string;
          notes?: string;
          owner_id?: string | null;
          silver_pieces?: number;
          stats?: Json;
          updated_at?: string;
          xp?: number;
        };
        Relationships: [
          {
            foreignKeyName: "characters_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "classes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "characters_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      classes: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          name: string;
          points_per_level: number;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          name: string;
          points_per_level?: number;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          name?: string;
          points_per_level?: number;
        };
        Relationships: [];
      };
      inventory: {
        Row: {
          character_id: string;
          created_at: string;
          damage: string;
          id: string;
          effects: Json;
          item_id: string | null;
          item_name: string;
          quantity: number;
        };
        Insert: {
          character_id: string;
          created_at?: string;
          damage?: string;
          id?: string;
          effects?: Json;
          item_id?: string | null;
          item_name: string;
          quantity?: number;
        };
        Update: {
          character_id?: string;
          created_at?: string;
          damage?: string;
          id?: string;
          effects?: Json;
          item_id?: string | null;
          item_name?: string;
          quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_character_id_fkey";
            columns: ["character_id"];
            isOneToOne: false;
            referencedRelation: "characters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      items: {
        Row: {
          created_at: string;
          damage: string;
          description: string;
          effects: Json;
          id: string;
          is_unique: boolean;
          name: string;
        };
        Insert: {
          created_at?: string;
          damage?: string;
          description?: string;
          effects?: Json;
          id?: string;
          is_unique?: boolean;
          name: string;
        };
        Update: {
          created_at?: string;
          damage?: string;
          description?: string;
          effects?: Json;
          id?: string;
          is_unique?: boolean;
          name?: string;
        };
        Relationships: [];
      };
      three_bones_games: {
        Row: {
          coin: string;
          created_at: string;
          created_by: string;
          decided_count: number;
          finished_at: string | null;
          id: string;
          outcome: string | null;
          pot: number;
          seat_count: number;
          status: string;
          updated_at: string;
          winner_name: string | null;
          winner_seat_id: string | null;
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      three_bones_seats: {
        Row: {
          character_id: string | null;
          character_name: string;
          decided_at: string | null;
          decision: string | null;
          dice: number[];
          game_id: string;
          id: string;
          joined_at: string;
          paid: number;
          payout: number;
          player_id: string;
          player_name: string;
          previous_face: number | null;
          rerolled_index: number | null;
          revealed: boolean;
          rolloff: number[];
        };
        Insert: { [_ in never]: never };
        Update: { [_ in never]: never };
        Relationships: [];
      };
      rolls: {
        Row: {
          constant: number;
          created_at: string;
          expression: string;
          faces: number[];
          id: string;
          is_private: boolean;
          roller_display_name: string;
          roller_id: string;
          total: number;
        };
        Insert: {
          constant: number;
          created_at?: string;
          expression: string;
          faces: number[];
          id?: string;
          is_private?: boolean;
          roller_display_name: string;
          roller_id: string;
          total: number;
        };
        Update: {
          constant?: number;
          created_at?: string;
          expression?: string;
          faces?: number[];
          id?: string;
          is_private?: boolean;
          roller_display_name?: string;
          roller_id?: string;
          total?: number;
        };
        Relationships: [
          {
            foreignKeyName: "rolls_roller_id_fkey";
            columns: ["roller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          role: string;
        };
        Insert: {
          created_at?: string;
          display_name?: string;
          id: string;
          role?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id: string;
          role?: string;
        };
        Relationships: [];
      };
      session_notes: {
        Row: {
          content_md: string;
          created_at: string;
          id: string;
          occurred_on: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          content_md?: string;
          created_at?: string;
          id?: string;
          occurred_on?: string;
          title?: string;
          updated_at?: string;
        };
        Update: {
          content_md?: string;
          created_at?: string;
          id?: string;
          occurred_on?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      skill_reveals: {
        Row: {
          character_id: string;
          created_at: string;
          skill_id: string;
        };
        Insert: {
          character_id: string;
          created_at?: string;
          skill_id: string;
        };
        Update: {
          character_id?: string;
          created_at?: string;
          skill_id?: string;
        };
        Relationships: [];
      };
      skills: {
        Row: {
          class_id: string;
          cost: number;
          created_at: string;
          description: string;
          id: string;
          is_default: boolean;
          is_draft: boolean;
          is_hidden: boolean;
          name: string;
          prereq_skill_ids: string[];
        };
        Insert: {
          class_id: string;
          cost?: number;
          created_at?: string;
          description?: string;
          id?: string;
          is_default?: boolean;
          is_draft?: boolean;
          is_hidden?: boolean;
          name: string;
          prereq_skill_ids?: string[];
        };
        Update: {
          class_id?: string;
          cost?: number;
          created_at?: string;
          description?: string;
          id?: string;
          is_default?: boolean;
          is_draft?: boolean;
          is_hidden?: boolean;
          name?: string;
          prereq_skill_ids?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "skills_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "classes";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      inventory_visible: {
        Row: {
          character_id: string;
          created_at: string;
          damage: string;
          effects: Json;
          id: string;
          item_id: string | null;
          item_name: string;
          quantity: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      adjust_inventory: {
        Args: { p_character: string; p_delta: number; p_item_name: string };
        Returns: undefined;
      };
      dm_update_character: {
        Args: { p_id: string; p_updates: Json };
        Returns: undefined;
      };
      grant_default_skills: {
        Args: { p_character: string };
        Returns: undefined;
      };
      lock_skill: {
        Args: { p_character: string; p_skill: string };
        Returns: undefined;
      };
      list_inventory: {
        Args: { p_character: string };
        Returns: {
          character_id: string;
          created_at: string;
          damage: string;
          effects: Json;
          id: string;
          item_id: string | null;
          item_name: string;
          quantity: number;
        }[];
      };
      list_visible_inventory: {
        Args: Record<PropertyKey, never>;
        Returns: {
          character_id: string;
          created_at: string;
          damage: string;
          effects: Json;
          id: string;
          item_id: string | null;
          item_name: string;
          quantity: number;
        }[];
      };
      transfer_inventory: {
        Args: {
          p_from_character: string;
          p_item_name: string;
          p_quantity: number;
          p_to_character: string;
        };
        Returns: undefined;
      };
      update_inventory_details: {
        Args: {
          p_character: string;
          p_damage: string;
          p_effects: Json;
          p_item_name: string;
        };
        Returns: undefined;
      };
      reveal_skill: {
        Args: { p_character: string; p_skill: string };
        Returns: undefined;
      };
      three_bones_cancel: {
        Args: { p_game: string };
        Returns: undefined;
      };
      three_bones_close: {
        Args: { p_game: string };
        Returns: undefined;
      };
      three_bones_decide: {
        Args: { p_game: string; p_stay: boolean };
        Returns: undefined;
      };
      three_bones_join: {
        Args: { p_character: string; p_game: string };
        Returns: undefined;
      };
      three_bones_reroll: {
        Args: { p_die: number; p_game: string };
        Returns: undefined;
      };
      three_bones_start: {
        Args: { p_coin?: string };
        Returns: string;
      };
      three_bones_table: {
        Args: { p_game: string };
        Returns: {
          character_name: string;
          decision: string | null;
          decision_public: boolean;
          dice_public: boolean;
          dice: number[] | null;
          has_decided: boolean;
          is_mine: boolean;
          payout: number;
          player_name: string;
          previous_face: number | null;
          rerolled_index: number | null;
          rolloff: number[];
          seat_id: string;
        }[];
      };
      unlock_skill: {
        Args: { p_character: string; p_skill: string };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type CharacterRow = Database["public"]["Tables"]["characters"]["Row"];
export type CharacterInsert =
  Database["public"]["Tables"]["characters"]["Insert"];
export type CharacterUpdate =
  Database["public"]["Tables"]["characters"]["Update"];
export type ClassRow = Database["public"]["Tables"]["classes"]["Row"];
export type SkillRow = Database["public"]["Tables"]["skills"]["Row"];
export type ItemRow = Database["public"]["Tables"]["items"]["Row"];
export type InventoryRow = Database["public"]["Tables"]["inventory"]["Row"];
export type AuditEventRow = Database["public"]["Tables"]["audit_events"]["Row"];
export type SessionNoteRow =
  Database["public"]["Tables"]["session_notes"]["Row"];
export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type RollRow = Database["public"]["Tables"]["rolls"]["Row"];
export type ThreeBonesGameRow =
  Database["public"]["Tables"]["three_bones_games"]["Row"];
export type ThreeBonesSeatView =
  Database["public"]["Functions"]["three_bones_table"]["Returns"][number];
