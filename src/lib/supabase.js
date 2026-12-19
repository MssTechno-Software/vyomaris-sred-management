import { createClient } from '@supabase/supabase-js';
import { env } from '@/config';

/** Holds the publishable key only, which is safe to ship. The database decides what each signed-in person may do. */
export const supabase = !env.demoMode && env.supabaseUrl && env.supabaseKey ? createClient(env.supabaseUrl, env.supabaseKey) : null;
