# DayNest recovery runbook

Verified 2026-12-23: GitHub Actions run 51245597751 restored 32 tables from a synthetic PostgreSQL 17 custom-format dump, compared counts and content digests, started the application and authenticated a synthetic user. This is not a backup of live data.

## Independent backups
Use PostgreSQL 17 pg_dump -Fc with a securely supplied connection string. Store the encrypted dump outside Neon in a private, access-controlled destination. Keep APP_SECRET separately in a secure password manager: it is needed to decrypt stored application settings. Never commit either secret or dump to GitHub or upload real data as a public CI artifact. Target daily backups and seven daily copies; verify available storage and free quotas before enabling scheduling. No live backup automation is configured yet.

## Restore
Restore into a new isolated PostgreSQL database using pg_restore --exit-on-error. Do not overwrite the live database. Start the same tested application revision with its original APP_SECRET and isolated DATABASE_URL. Disable external integrations and notifications for recovery tests. Verify login, counts, sample records, access isolation and browser behavior before approving a switch. Retain the original database until acceptance. Never log credentials or record contents.

## Current limitations
Neon history retention is six hours. A separate same-provider recovery branch exists but is not an independent backup. Free Render may sleep; background reminder delivery is not guaranteed. Use native device reminders for critical events. Calendar feed URLs are bearer credentials and must remain private. No paid services or production switch authorized.
