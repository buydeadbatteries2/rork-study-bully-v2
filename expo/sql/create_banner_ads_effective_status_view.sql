CREATE OR REPLACE VIEW public.banner_ads_effective_status AS
SELECT
  b.*,
  CASE
    WHEN b.status IN ('paused', 'rejected') THEN b.status
    WHEN b.scheduled_date::date < CURRENT_DATE THEN 'completed'
    WHEN b.scheduled_date::date > CURRENT_DATE THEN 'pending'
    ELSE 'active'
  END AS effective_status,
  CASE
    WHEN b.status IN ('paused', 'rejected') THEN false
    WHEN b.scheduled_date::date = CURRENT_DATE THEN true
    ELSE false
  END AS is_effectively_active,
  CASE
    WHEN b.scheduled_date::date < CURRENT_DATE THEN 'past'
    WHEN b.scheduled_date::date > CURRENT_DATE THEN 'future'
    ELSE 'today'
  END AS effective_date_bucket
FROM public.banner_ads b;
