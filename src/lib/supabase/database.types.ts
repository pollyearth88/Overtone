/**
 * GENERATED FILE — do not edit by hand.
 *
 * Regenerate after every migration:
 *
 *   pnpm db:types        # needs `supabase link` first
 *
 * This is the contract between the migrations in supabase/ and the TypeScript
 * in src/lib/data/SupabaseStore.ts. If a column is renamed in a migration and
 * this file is not regenerated, the store keeps compiling against the old
 * shape — so regenerating is part of writing a migration, not an afterthought.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '14.17';
  };
  public: {
    Tables: {
      active_days: {
        Row: {
          created_at: string;
          day: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          day: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          day?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      answers: {
        Row: {
          answered_at: string;
          chosen_id: string;
          correct: boolean;
          correct_id: string;
          id: string;
          instrument: string;
          item_key: string;
          key_id: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          octave: number;
          response_ms: number;
          session_id: string;
          user_id: string;
        };
        Insert: {
          answered_at?: string;
          chosen_id: string;
          correct: boolean;
          correct_id: string;
          id?: string;
          instrument: string;
          item_key: string;
          key_id: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          octave: number;
          response_ms: number;
          session_id: string;
          user_id: string;
        };
        Update: {
          answered_at?: string;
          chosen_id?: string;
          correct?: boolean;
          correct_id?: string;
          id?: string;
          instrument?: string;
          item_key?: string;
          key_id?: string;
          level?: number;
          mode?: Database['public']['Enums']['mode_id'];
          octave?: number;
          response_ms?: number;
          session_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'answers_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      challenge_results: {
        Row: {
          accuracy: number;
          challenge_id: string;
          created_at: string;
          median_ms: number;
          score: number;
          session_id: string | null;
          user_id: string;
        };
        Insert: {
          accuracy: number;
          challenge_id: string;
          created_at?: string;
          median_ms: number;
          score: number;
          session_id?: string | null;
          user_id: string;
        };
        Update: {
          accuracy?: number;
          challenge_id?: string;
          created_at?: string;
          median_ms?: number;
          score?: number;
          session_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'challenge_results_challenge_id_fkey';
            columns: ['challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenge_results_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      challenges: {
        Row: {
          created_at: string;
          creator_id: string;
          creator_score: number | null;
          expires_at: string;
          id: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          question_count: number;
          seed: string;
        };
        Insert: {
          created_at?: string;
          creator_id: string;
          creator_score?: number | null;
          expires_at?: string;
          id?: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          question_count?: number;
          seed: string;
        };
        Update: {
          created_at?: string;
          creator_id?: string;
          creator_score?: number | null;
          expires_at?: string;
          id?: string;
          level?: number;
          mode?: Database['public']['Enums']['mode_id'];
          question_count?: number;
          seed?: string;
        };
        Relationships: [];
      };
      daily_challenges: {
        Row: {
          created_at: string;
          date: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          question_count: number;
          seed: string;
        };
        Insert: {
          created_at?: string;
          date: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          question_count?: number;
          seed: string;
        };
        Update: {
          created_at?: string;
          date?: string;
          level?: number;
          mode?: Database['public']['Enums']['mode_id'];
          question_count?: number;
          seed?: string;
        };
        Relationships: [];
      };
      daily_results: {
        Row: {
          accuracy: number;
          answers: Json;
          created_at: string;
          date: string;
          median_ms: number;
          score: number;
          session_id: string | null;
          user_id: string;
        };
        Insert: {
          accuracy: number;
          answers?: Json;
          created_at?: string;
          date: string;
          median_ms: number;
          score: number;
          session_id?: string | null;
          user_id: string;
        };
        Update: {
          accuracy?: number;
          answers?: Json;
          created_at?: string;
          date?: string;
          median_ms?: number;
          score?: number;
          session_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'daily_results_date_fkey';
            columns: ['date'];
            isOneToOne: false;
            referencedRelation: 'daily_challenges';
            referencedColumns: ['date'];
          },
          {
            foreignKeyName: 'daily_results_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      friendships: {
        Row: {
          created_at: string;
          friend_id: string;
          status: Database['public']['Enums']['friendship_status'];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          friend_id: string;
          status?: Database['public']['Enums']['friendship_status'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          friend_id?: string;
          status?: Database['public']['Enums']['friendship_status'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      item_stats: {
        Row: {
          box: number;
          correct: number;
          due_at: string;
          item_key: string;
          last_seen_at: string;
          mode: Database['public']['Enums']['mode_id'];
          seen: number;
          user_id: string;
        };
        Insert: {
          box?: number;
          correct?: number;
          due_at?: string;
          item_key: string;
          last_seen_at?: string;
          mode: Database['public']['Enums']['mode_id'];
          seen?: number;
          user_id: string;
        };
        Update: {
          box?: number;
          correct?: number;
          due_at?: string;
          item_key?: string;
          last_seen_at?: string;
          mode?: Database['public']['Enums']['mode_id'];
          seen?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          hide_from_leaderboards: boolean;
          id: string;
          plan: Database['public']['Enums']['user_plan'];
          settings: Json;
          updated_at: string;
          username: string | null;
        };
        Insert: {
          created_at?: string;
          display_name?: string | null;
          hide_from_leaderboards?: boolean;
          id: string;
          plan?: Database['public']['Enums']['user_plan'];
          settings?: Json;
          updated_at?: string;
          username?: string | null;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          hide_from_leaderboards?: boolean;
          id?: string;
          plan?: Database['public']['Enums']['user_plan'];
          settings?: Json;
          updated_at?: string;
          username?: string | null;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          last_sent_on: string | null;
          p256dh: string;
          remind_hour: number;
          time_zone: string;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          last_sent_on?: string | null;
          p256dh: string;
          remind_hour: number;
          time_zone: string;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          last_sent_on?: string | null;
          p256dh?: string;
          remind_hour?: number;
          time_zone?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      sessions: {
        Row: {
          accuracy: number | null;
          best_combo: number | null;
          correct_count: number | null;
          ended_at: string | null;
          id: string;
          kind: Database['public']['Enums']['session_kind'];
          level: number;
          median_ms: number | null;
          mode: Database['public']['Enums']['mode_id'];
          passed: boolean | null;
          question_count: number;
          score: number | null;
          seed: string;
          started_at: string;
          user_id: string;
        };
        Insert: {
          accuracy?: number | null;
          best_combo?: number | null;
          correct_count?: number | null;
          ended_at?: string | null;
          id?: string;
          kind: Database['public']['Enums']['session_kind'];
          level: number;
          median_ms?: number | null;
          mode: Database['public']['Enums']['mode_id'];
          passed?: boolean | null;
          question_count: number;
          score?: number | null;
          seed: string;
          started_at?: string;
          user_id: string;
        };
        Update: {
          accuracy?: number | null;
          best_combo?: number | null;
          correct_count?: number | null;
          ended_at?: string | null;
          id?: string;
          kind?: Database['public']['Enums']['session_kind'];
          level?: number;
          median_ms?: number | null;
          mode?: Database['public']['Enums']['mode_id'];
          passed?: boolean | null;
          question_count?: number;
          score?: number | null;
          seed?: string;
          started_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      skill_progress: {
        Row: {
          choices_unlocked_at: string;
          highest_unlocked_level: number;
          level: number;
          mastered_levels: number[];
          mode: Database['public']['Enums']['mode_id'];
          unlocked_choices: Json;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          choices_unlocked_at?: string;
          highest_unlocked_level?: number;
          level?: number;
          mastered_levels?: number[];
          mode: Database['public']['Enums']['mode_id'];
          unlocked_choices?: Json;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          choices_unlocked_at?: string;
          highest_unlocked_level?: number;
          level?: number;
          mastered_levels?: number[];
          mode?: Database['public']['Enums']['mode_id'];
          unlocked_choices?: Json;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      streaks: {
        Row: {
          best: number;
          current: number;
          freezes_left: number;
          freezes_reset_week: string | null;
          last_active_date: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          best?: number;
          current?: number;
          freezes_left?: number;
          freezes_reset_week?: string | null;
          last_active_date?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          best?: number;
          current?: number;
          freezes_left?: number;
          freezes_reset_week?: string | null;
          last_active_date?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      challenge_by_id: {
        Args: { challenge: string };
        Returns: {
          created_at: string;
          creator_display_name: string;
          creator_score: number;
          creator_username: string;
          expires_at: string;
          id: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          question_count: number;
          seed: string;
        }[];
      };
      claim_due_reminders: {
        Args: never;
        Returns: {
          auth: string;
          endpoint: string;
          p256dh: string;
        }[];
      };
      claim_username: {
        Args: { candidate: string };
        Returns: {
          created_at: string;
          display_name: string | null;
          hide_from_leaderboards: boolean;
          id: string;
          plan: Database['public']['Enums']['user_plan'];
          settings: Json;
          updated_at: string;
          username: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'profiles';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      daily_challenge_spec: {
        Args: { day: string };
        Returns: Record<string, unknown>;
      };
      daily_standing: {
        Args: { day: string };
        Returns: {
          accuracy: number;
          median_ms: number;
          players: number;
          rank: number;
          score: number;
        }[];
      };
      delete_account: { Args: never; Returns: undefined };
      ensure_daily_challenge: {
        Args: never;
        Returns: {
          created_at: string;
          date: string;
          level: number;
          mode: Database['public']['Enums']['mode_id'];
          question_count: number;
          seed: string;
        };
        SetofOptions: {
          from: '*';
          to: 'daily_challenges';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      has_challenge_result: { Args: { challenge: string }; Returns: boolean };
      is_challenge_creator: { Args: { challenge: string }; Returns: boolean };
      save_push_subscription: {
        Args: {
          p_auth: string;
          p_endpoint: string;
          p_p256dh: string;
          p_remind_hour: number;
          p_time_zone: string;
        };
        Returns: undefined;
      };
      username_available: { Args: { candidate: string }; Returns: boolean };
    };
    Enums: {
      friendship_status: 'pending' | 'accepted';
      mode_id:
        'scaleDegrees' | 'intervals' | 'chords' | 'progressions' | 'dictation' | 'chord-flashcards';
      session_kind: 'practice' | 'test' | 'daily' | 'challenge' | 'placement' | 'listen';
      user_plan: 'free' | 'pro';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      friendship_status: ['pending', 'accepted'],
      mode_id: [
        'scaleDegrees',
        'intervals',
        'chords',
        'progressions',
        'dictation',
        'chord-flashcards',
      ],
      session_kind: ['practice', 'test', 'daily', 'challenge', 'placement', 'listen'],
      user_plan: ['free', 'pro'],
    },
  },
} as const;
