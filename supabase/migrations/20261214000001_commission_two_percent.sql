-- Default commission: 2% of the ticket price, no fixed part (requested by the platform owner, 12 Dec 2026).
-- Fee versions are immutable, so this appends a new version to the active global and country
-- configurations. Bookings already made keep the fee version they were charged under.
-- Bearer, VAT and processing settings are carried over unchanged. Organiser and event overrides are left alone.
insert into fee_versions (fee_configuration_id, version, percent_bps, fixed_cents, min_cents, max_cents, fee_bearer, exempt,
  apply_to_free_tickets, tax_rate_bps, processing_percent_bps, processing_fixed_cents, notes)
select v.fee_configuration_id, v.version + 1, 200, 0, null, null, v.fee_bearer, v.exempt,
  v.apply_to_free_tickets, v.tax_rate_bps, v.processing_percent_bps, v.processing_fixed_cents, '2% commission'
from fee_configurations c
join lateral (select * from fee_versions x where x.fee_configuration_id = c.id order by x.version desc limit 1) v on true
where c.active and c.scope in ('global', 'country')
  and not (v.percent_bps = 200 and v.fixed_cents = 0);
