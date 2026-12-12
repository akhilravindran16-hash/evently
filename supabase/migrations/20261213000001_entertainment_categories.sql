-- TIVIO.ie lists live entertainment only. Six customer-facing categories replace the
-- old general-events list. Retired categories stay (inactive) so past bookings,
-- reports and audit history keep their references; nothing is deleted.
alter table event_categories add column if not exists active boolean not null default true;

insert into event_categories (slug, name, icon, sort) values
  ('concerts', 'Concerts', 'music', 1),
  ('festivals', 'Festivals', 'tent', 2),
  ('theatre', 'Theatre', 'drama', 3),
  ('comedy', 'Comedy', 'smile', 4),
  ('live-shows', 'Live Shows', 'sparkles', 5),
  ('sports', 'Sports', 'trophy', 6)
on conflict (slug) do update set name = excluded.name, icon = excluded.icon, sort = excluded.sort, active = true;

-- Music and nightlife performances are concerts; stage arts become live shows.
update events set category_id = (select id from event_categories where slug = 'concerts')
where category_id in (select id from event_categories where slug in ('music', 'nightlife'));
update events set category_id = (select id from event_categories where slug = 'live-shows')
where category_id in (select id from event_categories where slug = 'arts-culture');

update event_categories set active = false, sort = 100 + sort
where slug not in ('concerts', 'festivals', 'theatre', 'comedy', 'live-shows', 'sports') and active;
