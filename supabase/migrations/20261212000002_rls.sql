-- Row Level Security.
--
-- The Next.js server talks to Postgres through a privileged connection
-- (DATABASE_URL, table owner) and enforces authorisation in code. These
-- policies are defence in depth: they govern anything reachable through the
-- Supabase Data API with the public anon key or a user's JWT. Default: deny.

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admin_roles where user_id = auth.uid());
$$;

create or replace function public.is_organiser_member(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organiser_members where organiser_id = org and user_id = auth.uid());
$$;

-- Public catalogue ------------------------------------------------------------
grant select on event_categories, countries, subscription_plans to anon, authenticated;
create policy categories_read on event_categories for select using (true);
create policy countries_read on countries for select using (enabled);
create policy plans_read on subscription_plans for select using (active);

-- Organisers: only approved organisers, and only non-sensitive columns.
grant select (id, slug, name, kind, bio, logo_url, website, country, status, created_at) on organisers to anon, authenticated;
create policy organisers_public_read on organisers for select using (status = 'approved' or is_organiser_member(id) or is_admin());

-- Events: published (or member/admin). Online links and private-location notes are
-- not granted to anon/authenticated at all; the server reveals them to ticket holders.
grant select (id, organiser_id, slug, title, summary, description, category_id, tags, lineup, cover_image_url, status,
  starts_at, ends_at, timezone, location_type, venue_id, location_name, address_line, city, postcode, country,
  lat, lng, meeting_point_note, age_restriction, accessibility_info, policies, refund_policy, capacity, seating_mode,
  currency, is_featured, featured_rank, waitlist_enabled, created_at, published_at)
  on events to anon, authenticated;
create policy events_public_read on events for select
  using (status in ('published', 'completed') or is_organiser_member(organiser_id) or is_admin());

grant select on event_images, venues to anon, authenticated;
create policy event_images_read on event_images for select
  using (exists (select 1 from events e where e.id = event_id and e.status in ('published', 'completed')));
create policy venues_read on venues for select using (true);

grant select (id, event_id, name, description, kind, price_cents, currency, admits, min_per_order, max_per_order,
  sales_start, sales_end, visibility, refund_policy, seat_section_id, sort, active) on ticket_types to anon, authenticated;
create policy ticket_types_public_read on ticket_types for select
  using (active and visibility = 'public' and exists (select 1 from events e where e.id = event_id and e.status = 'published'));

grant select on ticket_inventory to anon, authenticated;
create policy ticket_inventory_read on ticket_inventory for select using (true);

grant select on seat_sections, seats, tables to anon, authenticated;
create policy seat_sections_read on seat_sections for select using (true);
create policy seats_read on seats for select using (true);
create policy tables_read on tables for select using (true);

grant select on reviews to anon, authenticated;
create policy reviews_read on reviews for select using (status = 'published');

-- Own data ---------------------------------------------------------------------
grant select, update (full_name, avatar_url, phone, city, country, marketing_consent, analytics_consent, push_consent, notify_email, profile_public)
  on profiles to authenticated;
create policy profiles_own_read on profiles for select using (id = auth.uid());
create policy profiles_own_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());

grant select, insert, delete on saved_events to authenticated;
create policy saved_own on saved_events for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select (id, reference, event_id, status, currency, subtotal_cents, discount_cents, customer_fee_cents, total_cents,
  refunded_cents, created_at, confirmed_at) on bookings to authenticated;
create policy bookings_own_read on bookings for select using (user_id = auth.uid());

-- qr_secret is never granted: QR payloads are produced by the server only.
grant select (id, booking_id, event_id, ticket_type_id, holder_name, holder_email, code, status, checked_in_at, created_at)
  on tickets to authenticated;
create policy tickets_own_read on tickets for select using (owner_user_id = auth.uid());

grant select, update (read_at) on notifications to authenticated;
create policy notifications_own on notifications for select using (user_id = auth.uid());
create policy notifications_own_update on notifications for update using (user_id = auth.uid());

grant select, insert, delete on push_subscriptions to authenticated;
create policy push_own on push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert on waitlists to authenticated;
create policy waitlist_own on waitlists for select using (user_id = auth.uid());
create policy waitlist_insert on waitlists for insert with check (user_id = auth.uid());

-- Everything else (payments, refunds, payouts, fees, commissions, audit logs,
-- admin roles, outbox, webhooks, fraud alerts, analytics) has RLS enabled and
-- no policies for anon/authenticated: it is unreachable through the Data API.

-- Storage bucket for event and profile images (public read, server-side writes).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') and
     exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;
  end if;
end $$;
