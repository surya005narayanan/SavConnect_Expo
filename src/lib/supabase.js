import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ──────────────────────────────────────────────────────────────
//  Dependency Audit Notes (updated 2026-04-24)
//  • @supabase/supabase-js — session persistence via AsyncStorage ✅
//  • @react-native-async-storage/async-storage — must be linked
//    (included in package.json; Expo Managed workflow auto-links it)
//  • persistSession: true  → stores token between app restarts ✅
//  • autoRefreshToken: true → silently refreshes near-expiry tokens ✅
//  • detectSessionInUrl: false → correct for React Native (no URL scheme) ✅
//
//  ⚠️  IMPORTANT: Replace these with your real Supabase credentials.
//      Find them: Supabase Dashboard → Settings → API
//      The ANON KEY must be a JWT — it should start with "eyJ..."
//      If your key starts with "sb_publishable_" it is a legacy/invalid
//      format and auth calls WILL fail. Re-copy it from the dashboard.
// ──────────────────────────────────────────────────────────────
const SUPABASE_URL = 'https://lvybxtusbmpslyvrfmpv.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx2eWJ4dHVzYm1wc2x5dnJmbXB2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQxODQ1NDYsImV4cCI6MjA4OTc2MDU0Nn0.gSwPZXdi8cj5nRZV242jiSVju-xDRqrtLJyfvU4UvAA';

// Runtime key sanity-check (logs once on app start)
if (!SUPABASE_ANON_KEY.startsWith('eyJ')) {
  console.warn(
    '[Supabase] ⚠️  SUPABASE_ANON_KEY does not look like a valid JWT.\n' +
    '  Expected format: "eyJ..."\n' +
    '  Current prefix:  "' + SUPABASE_ANON_KEY.slice(0, 20) + '..."\n' +
    '  → Open Supabase Dashboard → Settings → API and copy the correct anon key.'
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    // Persist the session in React Native's AsyncStorage so the user
    // stays logged in between app restarts.
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false, // not needed in React Native
  },
});

