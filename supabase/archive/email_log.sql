-- Every email the platform sends (or would have sent), for the admin's
-- Emails page and to rate-limit password-reset requests. The message body is
-- never stored: some carry a temporary password.
create table if not exists email_log (
  email_id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  template text not null,
  to_email text not null,
  subject text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  detail text,               -- why it failed or was skipped
  provider_id text           -- the email service's id for it
);
create index if not exists idx_email_log_created on email_log (created_at desc);
create index if not exists idx_email_log_to on email_log (to_email, template, created_at desc);

alter table email_log enable row level security;  -- no public policies: service role only
grant all on email_log to service_role;
