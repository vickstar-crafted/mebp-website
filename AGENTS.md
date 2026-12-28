<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->


<!-- BEGIN:mebp-security-rules -->
# Security rules for this project (apply to every change)

MEBP handles real orders, school records and payments. Treat security as part of every task, not a separate step.

**Never**
- Put a secret (service role key, Paystack key, passwords, tokens) in code, commits, chat or a `NEXT_PUBLIC_*` variable. Secrets live only in `.env.local` and Vercel Environment Variables.
- Show staff or agents any price, discount, receipt or payment. Money is admin-only. Only two narrow exceptions exist: staff see the amounts THEY logged as collected (with status), and staff/agents may open the final receipt of their OWN Completed order, only through `my_final_receipts()` (net prices, total and payments; never the discount, subtotal, notes, price reasons or payment references). Never open the receipts or payments tables to them.
- Give the invoice clerk anything beyond the issued invoice. The `clerk` role only prints invoices and works only through `clerk_list_invoices()`, `clerk_get_invoice()`, `clerk_record_print()` and, for the offline desk (`/clerk/desk`), `clerk_offline_pack()` and `clerk_offline_sync()` (called only from `app/api/clerk/*`, which check the clerk role, the same site and the signed-in user themselves). The offline desk is untrusted: the database re-checks every number, price, discount and total, and an admin reviews flagged counter invoices at `/admin/counter-invoices` (`admin_review_offline_invoice()`). The clerk may type only the customer name, quantities and a discount (capped by `offline_max_discount_percent()`). A clerk sees the invoice as printed (books, quantities, prices, subtotal, discount, total, and the word Cash or Credit). Never amounts paid, balances, payments, debtors, reports, discount rules, notes, reasons, stock or any table.
- Trust the browser: every server action and route handler must call `requireAdmin()` / `requireStaff()` / `requireAgent()` itself. Layouts do NOT protect server actions or route handlers.
- Use the service-role client (`createAdminClient`) before the caller's role has been verified.
- Render user-supplied text as HTML. Use `jsonLd()` from `lib/json-ld.ts` for structured data.
- Put user-supplied text into a CSV without `toCsv()` (it neutralises spreadsheet formulas).

**Database (Supabase)**
- Every new table: enable RLS, add explicit policies, and grant only what is needed (`GRANT SELECT ...`). New tables get no anon/authenticated access by default.
- Every new function: `SET search_path TO ''`, and `REVOKE ALL ... FROM PUBLIC, anon` (then `GRANT EXECUTE` only to the roles that need it). Trigger functions get no EXECUTE grants at all.
- Admin actions are `SECURITY DEFINER` functions that start with `PERFORM public.assert_mebp_admin()`.
- Anything callable without sign-in (like `create_complete_order`) must validate lengths, sizes and quantities and be rate-limited.
- Add a rolled-back test in `supabase/tests/` for every migration. Run the Supabase security advisor after each migration.

**Before finishing any task:** run `tsc --noEmit`, and check what an unauthenticated visitor, a staff user and an agent could do with the new code.
<!-- END:mebp-security-rules -->
