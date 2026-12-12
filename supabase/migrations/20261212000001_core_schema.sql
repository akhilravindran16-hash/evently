-- Evently core schema
-- Money is stored as integer minor units (cents). Currency is ISO-4217.
-- All timestamps are timestamptz (UTC). Event-local time zone is stored separately.

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type admin_role as enum ('super_admin', 'finance_admin', 'support_admin');
create type organiser_kind as enum ('individual', 'business');
create type organiser_status as enum ('pending', 'approved', 'suspended', 'rejected');
create type member_role as enum ('owner', 'admin', 'staff', 'scanner');
create type event_status as enum ('draft', 'scheduled', 'published', 'cancelled', 'removed', 'completed');
create type location_type as enum ('venue', 'address', 'online', 'private', 'meeting_point');
create type seating_mode as enum ('general_admission', 'reserved', 'tables', 'mixed');
create type ticket_kind as enum ('general_admission', 'early_bird', 'standard', 'vip', 'group', 'free');
create type ticket_visibility as enum ('public', 'hidden', 'code_only');
create type refund_rule as enum ('no_refunds', 'until_7_days', 'until_24_hours', 'any_time');
create type seat_status as enum ('available', 'held', 'sold', 'blocked');
create type booking_status as enum ('pending', 'awaiting_payment', 'confirmed', 'expired', 'cancelled', 'refunded', 'partially_refunded', 'failed');
create type ticket_status as enum ('valid', 'checked_in', 'cancelled', 'refunded', 'transferred', 'void');
create type transfer_status as enum ('pending', 'accepted', 'cancelled', 'expired');
create type checkin_result as enum ('accepted', 'duplicate', 'invalid', 'wrong_event', 'not_valid');
create type payment_status as enum ('requires_payment', 'processing', 'succeeded', 'failed', 'cancelled', 'refunded', 'partially_refunded', 'disputed');
create type refund_status as enum ('requested', 'approved', 'processing', 'succeeded', 'failed', 'rejected');
create type fee_scope as enum ('global', 'country', 'organiser', 'event', 'promotional');
create type fee_bearer as enum ('customer', 'organiser', 'platform');
create type promo_kind as enum ('percent', 'fixed');
create type waitlist_status as enum ('waiting', 'notified', 'converted', 'removed');
create type notification_audience as enum ('customer', 'organiser', 'admin');

-- ---------------------------------------------------------------------------
-- Platform configuration
-- ---------------------------------------------------------------------------
create table countries (
  code char(2) primary key,
  name text not null,
  currency char(3) not null,
  default_timezone text not null,
  vat_rate_bps int not null default 0 check (vat_rate_bps between 0 and 10000),
  enabled boolean not null default true
);

create table platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  price_cents int not null default 0 check (price_cents >= 0),
  currency char(3) not null default 'EUR',
  billing_interval text not null default 'month' check (billing_interval in ('month', 'year')),
  provider_price_id text, -- Stripe Price id used for subscription checkout; set by an admin
  features jsonb not null default '[]'::jsonb,
  max_team_members int not null default 1 check (max_team_members >= 1),
  max_active_events int,
  advanced_analytics boolean not null default false,
  marketing_tools boolean not null default false,
  custom_branding boolean not null default false,
  priority_support boolean not null default false,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
-- auth.users is owned by Supabase Auth. "users" in the spec maps to auth.users.
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email citext not null,
  full_name text,
  avatar_url text,
  phone text,
  city text,
  country char(2) references countries (code),
  marketing_consent boolean not null default false,
  analytics_consent boolean not null default false,
  push_consent boolean not null default false,
  notify_email boolean not null default true,
  profile_public boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on profiles (email);

create table admin_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role admin_role not null,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- ---------------------------------------------------------------------------
-- Organisers
-- ---------------------------------------------------------------------------
create table organisers (
  id uuid primary key default gen_random_uuid(),
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 2 and 120),
  kind organiser_kind not null,
  legal_name text,
  company_number text,
  vat_number text,
  contact_email citext not null,
  contact_phone text,
  website text,
  bio text not null default '',
  logo_url text,
  country char(2) not null references countries (code),
  status organiser_status not null default 'pending',
  status_reason text,
  plan_id uuid references subscription_plans (id),
  verified_at timestamptz,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index organisers_status_idx on organisers (status);

create table organiser_members (
  organiser_id uuid not null references organisers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role member_role not null default 'staff',
  created_at timestamptz not null default now(),
  primary key (organiser_id, user_id)
);
create index organiser_members_user_idx on organiser_members (user_id);

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references organisers (id) on delete cascade,
  plan_id uuid not null references subscription_plans (id),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'cancelled')),
  provider text,
  provider_subscription_id text unique,
  provider_customer_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);
create unique index subscriptions_one_active on subscriptions (organiser_id) where status in ('active', 'trialing', 'past_due');

create table payment_accounts (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references organisers (id) on delete cascade,
  provider text not null default 'stripe' check (provider in ('stripe', 'mollie')),
  provider_account_id text not null unique,
  transfers_status text not null default 'pending',
  details_submitted boolean not null default false,
  requirements jsonb not null default '{}'::jsonb,
  country char(2),
  default_currency char(3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organiser_id, provider)
);

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create table event_categories (
  id serial primary key,
  slug text not null unique,
  name text not null,
  icon text not null default 'sparkles',
  sort int not null default 0
);

create table venues (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid references organisers (id) on delete set null,
  name text not null,
  address_line text,
  city text,
  postcode text,
  country char(2) references countries (code),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  accessibility_info text,
  created_at timestamptz not null default now()
);

create table events (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references organisers (id) on delete restrict,
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 3 and 140),
  summary text not null default '' check (length(summary) <= 280),
  description text not null default '',
  category_id int references event_categories (id),
  tags text[] not null default '{}',
  lineup jsonb not null default '[]'::jsonb check (jsonb_typeof(lineup) = 'array'), -- [{name, role, image_url, time}]
  cover_image_url text,
  status event_status not null default 'draft',
  publish_at timestamptz,
  published_at timestamptz,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null default 'Europe/Dublin',
  recurrence_rule text,
  parent_event_id uuid references events (id) on delete cascade,
  -- Location. A formal venue is optional: any of these location types is valid.
  location_type location_type not null default 'address',
  venue_id uuid references venues (id) on delete set null,
  location_name text,
  address_line text,
  city text,
  postcode text,
  country char(2) not null default 'IE' references countries (code),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  online_url text,              -- only revealed to confirmed ticket holders
  private_location_note text,   -- only revealed to confirmed ticket holders
  meeting_point_note text,
  age_restriction int check (age_restriction between 0 and 25),
  accessibility_info text,
  policies text,
  refund_policy refund_rule not null default 'until_7_days',
  capacity int check (capacity > 0),
  seating_mode seating_mode not null default 'general_admission',
  currency char(3) not null default 'EUR',
  is_featured boolean not null default false,
  featured_rank int,
  waitlist_enabled boolean not null default true,
  transfers_enabled boolean not null default true,
  view_count bigint not null default 0,
  removed_reason text,
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(summary, '') || ' ' || coalesce(location_name, '') || ' ' || coalesce(city, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (location_type <> 'online' or online_url is not null or status = 'draft')
);
create index events_status_starts_idx on events (status, starts_at);
create index events_organiser_idx on events (organiser_id);
create index events_category_idx on events (category_id);
create index events_city_idx on events (lower(city));
create index events_search_idx on events using gin (search);
create index events_title_trgm_idx on events using gin (title gin_trgm_ops);
create index events_geo_idx on events (lat, lng) where lat is not null;
create index events_featured_idx on events (featured_rank) where is_featured;

create table event_images (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  url text not null,
  alt text not null default '',
  sort int not null default 0
);
create index event_images_event_idx on event_images (event_id, sort);

-- ---------------------------------------------------------------------------
-- Seating (optional; never required for General Admission)
-- ---------------------------------------------------------------------------
create table seat_sections (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  name text not null,
  kind text not null default 'seated' check (kind in ('seated', 'standing', 'vip_area', 'tables')),
  sort int not null default 0
);

create table ticket_types (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  description text not null default '',
  kind ticket_kind not null default 'general_admission',
  price_cents int not null check (price_cents >= 0),
  currency char(3) not null default 'EUR',
  admits int not null default 1 check (admits between 1 and 50), -- group tickets admit several people
  min_per_order int not null default 1 check (min_per_order >= 1),
  max_per_order int not null default 10 check (max_per_order >= 1),
  sales_start timestamptz,
  sales_end timestamptz,
  visibility ticket_visibility not null default 'public',
  access_code citext,
  refund_policy refund_rule,
  seat_section_id uuid references seat_sections (id) on delete set null,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (max_per_order >= min_per_order),
  check (sales_end is null or sales_start is null or sales_end > sales_start),
  check (kind <> 'free' or price_cents = 0),
  check (visibility <> 'code_only' or access_code is not null)
);
create index ticket_types_event_idx on ticket_types (event_id, sort);

-- Inventory lives in its own row so the hot counter is isolated and the
-- constraint makes overselling impossible at the database level.
create table ticket_inventory (
  ticket_type_id uuid primary key references ticket_types (id) on delete cascade,
  total int not null check (total >= 0),
  sold int not null default 0 check (sold >= 0),
  held int not null default 0 check (held >= 0),
  updated_at timestamptz not null default now(),
  check (sold + held <= total)
);

create table seats (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  section_id uuid not null references seat_sections (id) on delete cascade,
  ticket_type_id uuid references ticket_types (id) on delete set null,
  row_label text not null,
  seat_number int not null,
  x int, y int,
  status seat_status not null default 'available',
  held_by_booking uuid,
  unique (section_id, row_label, seat_number)
);
create index seats_event_idx on seats (event_id, status);

create table tables (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  section_id uuid references seat_sections (id) on delete set null,
  ticket_type_id uuid references ticket_types (id) on delete set null,
  label text not null,
  seats int not null check (seats between 1 and 50),
  x int, y int,
  status seat_status not null default 'available',
  held_by_booking uuid,
  unique (event_id, label)
);

-- ---------------------------------------------------------------------------
-- Fees and commissions
-- ---------------------------------------------------------------------------
create table fee_configurations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  scope fee_scope not null,
  country char(2) references countries (code),
  organiser_id uuid references organisers (id) on delete cascade,
  event_id uuid references events (id) on delete cascade,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (scope <> 'country' or country is not null),
  check (scope <> 'organiser' or organiser_id is not null),
  check (scope <> 'event' or event_id is not null),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create unique index fee_config_one_global on fee_configurations (scope) where scope = 'global' and active;
create index fee_config_lookup on fee_configurations (scope, country, organiser_id, event_id) where active;

-- Fee versions are immutable. Editing a configuration appends a version.
create table fee_versions (
  id uuid primary key default gen_random_uuid(),
  fee_configuration_id uuid not null references fee_configurations (id) on delete restrict,
  version int not null,
  percent_bps int not null default 0 check (percent_bps between 0 and 10000),
  fixed_cents int not null default 0 check (fixed_cents >= 0),
  min_cents int check (min_cents >= 0),
  max_cents int check (max_cents >= 0),
  fee_bearer fee_bearer not null default 'customer',
  exempt boolean not null default false,
  apply_to_free_tickets boolean not null default false,
  tax_rate_bps int not null default 0 check (tax_rate_bps between 0 and 10000),
  processing_percent_bps int not null default 150 check (processing_percent_bps between 0 and 10000),
  processing_fixed_cents int not null default 25 check (processing_fixed_cents >= 0),
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (fee_configuration_id, version),
  check (max_cents is null or min_cents is null or max_cents >= min_cents)
);

-- ---------------------------------------------------------------------------
-- Promotions
-- ---------------------------------------------------------------------------
create table promo_codes (
  id uuid primary key default gen_random_uuid(),
  code citext not null,
  organiser_id uuid references organisers (id) on delete cascade, -- null = platform-funded
  event_id uuid references events (id) on delete cascade,
  kind promo_kind not null,
  percent_bps int check (percent_bps between 1 and 10000),
  amount_cents int check (amount_cents > 0),
  max_redemptions int check (max_redemptions > 0),
  redeemed_count int not null default 0,
  per_customer_limit int not null default 1 check (per_customer_limit > 0),
  starts_at timestamptz,
  ends_at timestamptz,
  campaign text,
  is_referral boolean not null default false,
  referrer_user_id uuid references auth.users (id) on delete set null,
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'percent' and percent_bps is not null) or (kind = 'fixed' and amount_cents is not null)),
  check (max_redemptions is null or redeemed_count <= max_redemptions)
);
create unique index promo_codes_code_scope on promo_codes (code, coalesce(organiser_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Bookings, tickets, payments
-- ---------------------------------------------------------------------------
create table bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  event_id uuid not null references events (id) on delete restrict,
  organiser_id uuid not null references organisers (id) on delete restrict,
  user_id uuid references auth.users (id) on delete set null,
  email citext not null,
  full_name text not null,
  phone text,
  status booking_status not null default 'pending',
  currency char(3) not null,
  subtotal_cents int not null check (subtotal_cents >= 0),
  discount_cents int not null default 0 check (discount_cents >= 0),
  platform_fee_cents int not null default 0 check (platform_fee_cents >= 0),
  platform_fee_tax_cents int not null default 0 check (platform_fee_tax_cents >= 0),
  customer_fee_cents int not null default 0 check (customer_fee_cents >= 0),
  total_cents int not null check (total_cents >= 0),
  organiser_net_cents int not null,
  platform_net_cents int not null default 0,
  processing_fee_estimate_cents int not null default 0,
  processing_fee_actual_cents int,
  refunded_cents int not null default 0 check (refunded_cents >= 0),
  fee_version_id uuid references fee_versions (id),
  fee_snapshot jsonb not null,
  promo_code_id uuid references promo_codes (id),
  idempotency_key text not null unique,
  guest_token_hash text,
  expires_at timestamptz,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  source jsonb not null default '{}'::jsonb,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (refunded_cents <= total_cents)
);
create index bookings_event_idx on bookings (event_id, status);
create index bookings_user_idx on bookings (user_id, created_at desc);
create index bookings_email_idx on bookings (email);
create index bookings_organiser_idx on bookings (organiser_id, created_at desc);
create index bookings_expiry_idx on bookings (expires_at) where status in ('pending', 'awaiting_payment');

create table booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete cascade,
  ticket_type_id uuid not null references ticket_types (id) on delete restrict,
  quantity int not null check (quantity > 0),
  unit_price_cents int not null check (unit_price_cents >= 0),
  line_subtotal_cents int not null check (line_subtotal_cents >= 0),
  line_fee_cents int not null default 0,
  seat_id uuid references seats (id),
  table_id uuid references tables (id)
);
create index booking_items_booking_idx on booking_items (booking_id);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete cascade,
  booking_item_id uuid not null references booking_items (id) on delete cascade,
  event_id uuid not null references events (id) on delete restrict,
  ticket_type_id uuid not null references ticket_types (id) on delete restrict,
  owner_user_id uuid references auth.users (id) on delete set null,
  holder_name text not null,
  holder_email citext not null,
  net_price_cents int not null default 0 check (net_price_cents >= 0),
  code text not null unique,
  qr_secret text not null,
  status ticket_status not null default 'valid',
  seat_id uuid references seats (id),
  table_id uuid references tables (id),
  checked_in_at timestamptz,
  checked_in_by uuid references auth.users (id) on delete set null,
  transferred_from uuid references tickets (id),
  created_at timestamptz not null default now(),
  check ((status = 'checked_in') = (checked_in_at is not null))
);
create index tickets_event_idx on tickets (event_id, status);
create index tickets_owner_idx on tickets (owner_user_id);
create index tickets_email_idx on tickets (holder_email);
create index tickets_booking_idx on tickets (booking_id);

create table ticket_transfers (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets (id) on delete cascade,
  from_user_id uuid references auth.users (id) on delete set null,
  to_email citext not null,
  to_name text not null,
  token_hash text not null unique,
  status transfer_status not null default 'pending',
  new_ticket_id uuid references tickets (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create unique index ticket_transfers_one_pending on ticket_transfers (ticket_id) where status = 'pending';

create table check_ins (
  id bigserial primary key,
  ticket_id uuid references tickets (id) on delete set null,
  event_id uuid not null references events (id) on delete cascade,
  scanned_by uuid references auth.users (id) on delete set null,
  result checkin_result not null,
  detail text,
  device text,
  created_at timestamptz not null default now()
);
create index check_ins_event_idx on check_ins (event_id, created_at desc);

create table payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete restrict,
  provider text not null default 'stripe',
  provider_payment_id text not null unique,
  provider_charge_id text,
  amount_cents int not null check (amount_cents >= 0),
  currency char(3) not null,
  status payment_status not null default 'requires_payment',
  application_fee_cents int not null default 0,
  destination_account_id text,
  processing_fee_cents int,
  net_cents int,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payments_one_live_per_booking on payments (booking_id) where status in ('requires_payment', 'processing', 'succeeded');

create table refunds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete restrict,
  payment_id uuid references payments (id),
  amount_cents int not null check (amount_cents >= 0),
  platform_fee_refunded_cents int not null default 0,
  organiser_reversal_cents int not null default 0,
  ticket_ids uuid[] not null default '{}',
  include_fees boolean not null default false,
  reason text not null,
  status refund_status not null default 'requested',
  provider_refund_id text unique,
  requested_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index refunds_booking_idx on refunds (booking_id);

create table disputes (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references payments (id),
  booking_id uuid references bookings (id),
  provider_dispute_id text not null unique,
  amount_cents int not null,
  currency char(3) not null,
  reason text,
  status text not null,
  evidence_due_by timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table payouts (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references organisers (id) on delete restrict,
  payment_account_id uuid references payment_accounts (id),
  provider_payout_id text not null unique,
  amount_cents int not null,
  currency char(3) not null,
  status text not null,
  arrival_date date,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payouts_organiser_idx on payouts (organiser_id, created_at desc);

-- Commission ledger: one row per booking, plus negative rows for refund adjustments.
create table platform_commissions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings (id) on delete restrict,
  refund_id uuid references refunds (id),
  fee_version_id uuid references fee_versions (id),
  organiser_id uuid not null references organisers (id),
  event_id uuid not null references events (id),
  country char(2),
  currency char(3) not null,
  commission_cents int not null,
  tax_cents int not null default 0,
  processing_cents int not null default 0,
  bearer fee_bearer not null,
  created_at timestamptz not null default now()
);
create index platform_commissions_booking_idx on platform_commissions (booking_id);
create index platform_commissions_created_idx on platform_commissions (created_at);

create table promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_code_id uuid not null references promo_codes (id) on delete restrict,
  booking_id uuid not null unique references bookings (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  email citext not null,
  discount_cents int not null,
  status text not null default 'held' check (status in ('held', 'redeemed', 'released')),
  created_at timestamptz not null default now()
);

create table waitlists (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  ticket_type_id uuid references ticket_types (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  email citext not null,
  name text,
  status waitlist_status not null default 'waiting',
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, email)
);

-- ---------------------------------------------------------------------------
-- Engagement, notifications, analytics
-- ---------------------------------------------------------------------------
create table saved_events (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  booking_id uuid references bookings (id) on delete set null,
  rating int not null check (rating between 1 and 5),
  body text not null default '' check (length(body) <= 2000),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  audience notification_audience not null,
  user_id uuid references auth.users (id) on delete cascade,
  organiser_id uuid references organisers (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  link text,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  pushed_at timestamptz, -- set once the web-push fan-out has handled this row
  created_at timestamptz not null default now()
);
create index notifications_push_idx on notifications (created_at) where pushed_at is null and audience = 'customer';
create index notifications_user_idx on notifications (user_id, created_at desc);
create index notifications_org_idx on notifications (organiser_id, created_at desc);
create index notifications_admin_idx on notifications (audience, created_at desc) where audience = 'admin';

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email citext not null,
  template text not null,
  subject text not null,
  html text not null,
  text_body text,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'not_configured')),
  provider_message_id text,
  error text,
  attempts int not null default 0,
  related_booking_id uuid references bookings (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_outbox_status_idx on email_outbox (status, created_at);

create table analytics_events (
  id bigserial primary key,
  kind text not null check (kind in ('view', 'checkout_start', 'checkout_abandon', 'purchase', 'share', 'search', 'save')),
  event_id uuid references events (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  anon_id text,
  channel text,
  utm jsonb not null default '{}'::jsonb,
  value_cents int,
  created_at timestamptz not null default now()
);
create index analytics_events_event_idx on analytics_events (event_id, kind, created_at);
create index analytics_events_created_idx on analytics_events (created_at);

create table search_queries (
  query citext not null,
  day date not null default current_date,
  count int not null default 1,
  primary key (query, day)
);

create table consent_records (
  id bigserial primary key,
  user_id uuid references auth.users (id) on delete cascade,
  anon_id text,
  kind text not null,
  granted boolean not null,
  created_at timestamptz not null default now()
);

create table fraud_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  severity text not null check (severity in ('low', 'medium', 'high')),
  booking_id uuid references bookings (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  email citext,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  resolved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table webhook_events (
  id text primary key,          -- provider event id; makes duplicate deliveries a no-op
  provider text not null,
  type text not null,
  account text,
  status text not null default 'received' check (status in ('received', 'processed', 'ignored', 'failed')),
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create table rate_limits (
  bucket text primary key,
  tokens int not null,
  reset_at timestamptz not null
);

create table audit_logs (
  id bigserial primary key,
  actor_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on audit_logs (entity_type, entity_id);
create index audit_logs_created_idx on audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------------
create or replace function forbid_mutation() returns trigger language plpgsql as $$
begin
  raise exception '% rows are immutable', tg_table_name using errcode = 'P0001';
end $$;

create trigger fee_versions_immutable before update or delete on fee_versions
  for each row execute function forbid_mutation();
create trigger audit_logs_immutable before update or delete on audit_logs
  for each row execute function forbid_mutation();
create trigger platform_commissions_immutable before update or delete on platform_commissions
  for each row execute function forbid_mutation();

-- Once a booking is confirmed, its money columns and fee snapshot never change.
-- Refunds are recorded through refunded_cents and the refunds/commission ledger.
create or replace function protect_booking_financials() returns trigger language plpgsql as $$
begin
  if old.status not in ('pending', 'awaiting_payment') and (
     new.subtotal_cents <> old.subtotal_cents or new.discount_cents <> old.discount_cents or
     new.platform_fee_cents <> old.platform_fee_cents or new.customer_fee_cents <> old.customer_fee_cents or
     new.total_cents <> old.total_cents or new.organiser_net_cents <> old.organiser_net_cents or
     new.fee_snapshot <> old.fee_snapshot or new.fee_version_id is distinct from old.fee_version_id) then
    raise exception 'booking % financials are frozen', old.reference using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger bookings_protect_financials before update on bookings
  for each row execute function protect_booking_financials();

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger events_touch before update on events for each row execute function touch_updated_at();
create trigger organisers_touch before update on organisers for each row execute function touch_updated_at();
create trigger profiles_touch before update on profiles for each row execute function touch_updated_at();
create trigger payments_touch before update on payments for each row execute function touch_updated_at();
create trigger refunds_touch before update on refunds for each row execute function touch_updated_at();

-- Create a profile row for every new auth user.
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', null))
  on conflict (id) do nothing;
  -- Link earlier guest bookings and tickets made with the same email.
  update public.bookings set user_id = new.id where user_id is null and email = new.email;
  update public.tickets set owner_user_id = new.id where owner_user_id is null and holder_email = new.email;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Release expired reservations. Safe to call concurrently.
create or replace function expire_reservations() returns int language plpgsql as $$
declare
  n int := 0;
  b record;
begin
  for b in
    select id from bookings
    where status in ('pending', 'awaiting_payment') and expires_at < now()
    order by expires_at
    for update skip locked
  loop
    update ticket_inventory ti set held = ti.held - x.q, updated_at = now()
      from (select ticket_type_id, sum(quantity)::int q from booking_items where booking_id = b.id group by 1) x
      where ti.ticket_type_id = x.ticket_type_id;
    update seats set status = 'available', held_by_booking = null where held_by_booking = b.id and status = 'held';
    update tables set status = 'available', held_by_booking = null where held_by_booking = b.id and status = 'held';
    update promo_codes p set redeemed_count = greatest(p.redeemed_count - 1, 0)
      from promo_redemptions r where r.booking_id = b.id and r.promo_code_id = p.id and r.status = 'held';
    update promo_redemptions set status = 'released' where booking_id = b.id and status = 'held';
    update bookings set status = 'expired' where id = b.id;
    n := n + 1;
  end loop;
  return n;
end $$;
