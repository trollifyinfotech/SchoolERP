# Easy setup – no Node.js, no terminal (sirf browser)

Razorpay ka **secret key kabhi website files me nahi daalte**. Isliye 5 chhote server-files Supabase dashboard me paste karni hoti hain (ek baar). Uske baad Razorpay keys sirf Super Admin panel me daalni hain.

## 1. Database (1 minute)
Supabase → **SQL Editor** → New query → `RUN_THIS_SQL_FIRST.sql` ka poora text paste → **Run**. (Pehle Database → Extensions me `supabase_vault` ON kar do.)

(Agar pehle SQL chala chuke ho to sirf `supabase/migrations/0005_service_role_grants.sql` ka text bhi ek baar Run kar do.)

## 2. 5 Functions paste karo (5 minute)
Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**. Folder `paste-in-dashboard/` ki har file ke liye:
1. Function name bilkul wahi likho jo file ka naam hai: `create-order`, `verify-payment`, `razorpay-webhook`, `admin-razorpay`, `admin-delete-school`
2. Editor ka purana code hata ke file ka poora text paste karo → **Deploy**
3. **Saari 5 functions me** function settings me **Verify JWT = OFF** karo (login ki jaanch function ke andar khud hoti hai; ON rakhne par browser me "Failed to send a request to the Edge Function" aa sakta hai).

Koi secret/environment variable set karne ki zaroorat nahi (CORS default sab allow hai).

## 3. Website settings
`web/config.js` me Supabase **Project URL** aur **anon public key** daalo (Project Settings → API). `service_role` key kabhi nahi.

## 4. Website host karo (https chahiye)
`web` folder ko Netlify Drop (app.netlify.com/drop) ya Cloudflare Pages par drag-drop karo. Supabase → Authentication → URL Configuration me wahi link *Site URL* me daalo.

## 5. Super Admin banao
App me us email se register karo, phir SQL Editor me:
`select public.make_super_admin('aapka@email.com');`  → phir `admin.html` kholo.

## 6. Razorpay keys (sirf yahi karna hai)
Razorpay Dashboard (Test Mode) → Settings → API Keys → Generate. Webhooks → Add: URL `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook`, apna ek secret likho, events: payment.captured, payment.failed, order.paid, refund.created, refund.processed.
`admin.html` → **Razorpay Settings** → Key ID, Key Secret, Webhook secret paste → *Test connection* → mode Test, Payments Enabled → Save. Ho gaya.
Live jaane ke liye Razorpay KYC ke baad Live keys + live webhook isi tarah LIVE block me daalo aur mode Live karo.

Detail, security aur testing checklist ke liye `README.md` dekho.

## Error: "Failed to send a request to the Edge Function"
1. Edge Functions list me paanchon naam bilkul sahi hain? (`create-order`, `verify-payment`, `razorpay-webhook`, `admin-razorpay`, `admin-delete-school`) – ek bhi spelling galat to yehi error aata hai.
2. Har function: **Verify JWT = OFF**, phir dobara Deploy.
3. Function ke **Logs** tab me dekho; wahan asli error likha hota hai (jaise missing import / typo).
4. Page reload karke (Ctrl+F5) dobara try karo.
