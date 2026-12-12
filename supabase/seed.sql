-- Reference data required in every environment (safe to re-run).

insert into countries (code, name, currency, default_timezone, vat_rate_bps, enabled) values
  ('IE', 'Ireland', 'EUR', 'Europe/Dublin', 2300, true),
  ('GB', 'United Kingdom', 'GBP', 'Europe/London', 2000, true),
  ('FR', 'France', 'EUR', 'Europe/Paris', 2000, false),
  ('DE', 'Germany', 'EUR', 'Europe/Berlin', 1900, false),
  ('NL', 'Netherlands', 'EUR', 'Europe/Amsterdam', 2100, false),
  ('ES', 'Spain', 'EUR', 'Europe/Madrid', 2100, false)
on conflict (code) do nothing;

insert into event_categories (slug, name, icon, sort) values
  ('music', 'Music', 'music', 1),
  ('nightlife', 'Nightlife', 'martini', 2),
  ('food-drink', 'Food & Drink', 'utensils', 3),
  ('arts-culture', 'Arts & Culture', 'palette', 4),
  ('workshops', 'Workshops', 'brush', 5),
  ('networking', 'Networking', 'handshake', 6),
  ('social', 'Social', 'party', 7),
  ('community', 'Community', 'users', 8),
  ('sports', 'Sports', 'trophy', 9),
  ('festivals', 'Festivals', 'tent', 10),
  ('comedy', 'Comedy', 'smile', 11),
  ('corporate', 'Corporate', 'briefcase', 12)
on conflict (slug) do nothing;

insert into subscription_plans (code, name, description, price_cents, features, max_team_members, max_active_events, advanced_analytics, marketing_tools, custom_branding, priority_support, sort) values
  ('free', 'Free', 'Everything you need to run great events.', 0,
   '["Unlimited free events","General admission tickets","Standard reporting","Organiser dashboard","QR check-in"]', 1, null, false, false, false, false, 1),
  ('pro', 'Pro', 'For organisers who want to grow.', 2900,
   '["Everything in Free","Advanced analytics","Promo and referral codes","Advanced attendee management","Custom event branding"]', 3, null, true, true, true, false, 2),
  ('business', 'Business', 'For teams running many events.', 9900,
   '["Everything in Pro","Up to 25 team members","Advanced reports and exports","Priority support"]', 25, null, true, true, true, true, 3)
on conflict (code) do nothing;

insert into platform_settings (key, value) values
  ('branding', '{"name":"Evently","tagline":"Discover and book unforgettable events","accent":"#D7FF3A","supportEmail":"support@example.com"}'),
  ('locale', '{"defaultCountry":"IE","defaultCurrency":"EUR","defaultTimezone":"Europe/Dublin","languages":["en"]}'),
  ('payments', '{"provider":"stripe","chargeModel":"destination","reservationMinutes":15,"payoutSchedule":"daily","payoutDelayDays":7}'),
  ('organisers', '{"requireApproval":true,"allowIndividuals":true,"allowFreeEventsBeforeApproval":false}'),
  ('customers', '{"guestCheckout":true,"maxTicketsPerOrder":20}')
on conflict (key) do nothing;

-- Default commission: 5% + €0.50 per paid ticket, paid by the customer, VAT on the fee.
do $$
declare cfg uuid;
begin
  if not exists (select 1 from fee_configurations where scope = 'global' and active) then
    insert into fee_configurations (name, scope) values ('Standard platform fee', 'global') returning id into cfg;
    insert into fee_versions (fee_configuration_id, version, percent_bps, fixed_cents, min_cents, max_cents, fee_bearer, tax_rate_bps, processing_percent_bps, processing_fixed_cents, notes)
    values (cfg, 1, 500, 50, null, null, 'customer', 2300, 150, 25, 'Launch pricing');
  end if;
  if not exists (select 1 from fee_configurations where scope = 'country' and country = 'GB' and active) then
    insert into fee_configurations (name, scope, country) values ('UK platform fee', 'country', 'GB') returning id into cfg;
    insert into fee_versions (fee_configuration_id, version, percent_bps, fixed_cents, fee_bearer, tax_rate_bps, processing_percent_bps, processing_fixed_cents, notes)
    values (cfg, 1, 500, 40, 'customer', 2000, 150, 20, 'UK launch pricing');
  end if;
end $$;
