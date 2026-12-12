-- Seat map builder: accessible seats, standing areas and tables drawn on the map,
-- the editable layout kept on the event, and reusable layouts per organiser.
alter table seats add column if not exists accessible boolean not null default false;

alter table seat_sections
  add column if not exists ticket_type_id uuid references ticket_types (id) on delete set null,
  add column if not exists capacity int check (capacity is null or capacity >= 0),
  add column if not exists x int, add column if not exists y int,
  add column if not exists w int, add column if not exists h int;

alter table events add column if not exists seating_layout jsonb;

create table if not exists seating_layouts (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references organisers (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  layout jsonb not null,
  capacity int not null default 0,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (organiser_id, name)
);
-- Only the server reads and writes layouts (no public policies).
alter table seating_layouts enable row level security;
