const { createClient } = require("@supabase/supabase-js");

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

// Returns a Supabase client, or null when not configured (the app then falls
// back to the embedded sample dataset instead of crashing).
const supabase = url && key ? createClient(url, key) : null;

module.exports = supabase;
