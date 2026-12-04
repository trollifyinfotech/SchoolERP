/* Public configuration. These two values are SAFE to expose (the anon key is protected by Row Level Security).
   NEVER put the Supabase *service* (secret) key or any Razorpay secret here.
   Leave both empty to run in offline mode (LocalStorage only, no login, no subscriptions). */
window.APP_CONFIG = {
  SUPABASE_URL: 'https://urjhqrgcrplsmzxjkmjb.supabase.co',        // e.g. https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVyamhxcmdjcnBsc216eGprbWpiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNDU3NDksImV4cCI6MjExMTkyMTc0OX0.ZhJ4Jf5HI6d5ZEfUGcTEea-InYorLEFnhqGFERLQXDk'    // Project Settings > API > anon public key
};