-- Applied 2 Dec 2026 (migration memorial_approval_alerts): "approved" phone alerts.
-- reviewed_on = the alert address of the device that approved, so that device is skipped.
alter table public.memorial_tributes add column if not exists reviewed_on text;
alter table public.memorial_gallery add column if not exists reviewed_on text;
-- trigger function memorial_private.notify_approved() posts {type:'approved', kind, id, name, excerpt, skip}
-- to the memorial-push edge function on every pending/hidden -> approved change.
