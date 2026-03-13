import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://enyhvbzvgfrmyqyuaqlz.supabase.co";
const supabaseKey = "sb_publishable_e2T2a2q9DgjJ0SZlhRihTw_NVBa6UiN";

export const supabase = createClient(supabaseUrl, supabaseKey);