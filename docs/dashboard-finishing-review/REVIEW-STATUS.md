# Combined Dashboard review

Preview: https://myari-clerk-auth-isolated-736wdgav3-magnificent-soless-projects.vercel.app/dashboard
Deployment: dpl_H7xPT4dzFXK3mAdT2vUd39saR3Hn
Commit: faf35cc18191445b4e334bb5ae97d8e7338f7c92

Combined Preview branch includes PR79 (Business Studio/signature), PR80 (Growth compact UX), PR81 (cached Marketing Pulse). Each PR has passing final-head CI. The combined branch was typechecked and linted, built through the existing Development-Clerk/staging-Supabase isolation guard, and passed the synthetic full-Dashboard browser suite in Signature and Parisian at five widths. The Preview is READY. No Production migration, environment change, deployment or merge was performed.

Authenticated hosted review is outstanding: this runner has no Development browser session. Use the existing authorized Development account, not Production identities. Existing staging goal/transaction fixtures remain available; no production data was copied. Screenshots in docs/dashboard-combined-review and docs/dashboard-combined-parisian are explicitly synthetic local browser evidence, not hosted authenticated screenshots.

Marketing Pulse remains disabled pending real publisher availability/permission checks and observed scheduled refresh. Its Preview fallback is explicitly evergreen education; no current-news or automated-refresh success is claimed. No new paid service or AI generation is introduced. See docs/marketing-pulse-refresh.md for flags, cost bounds, source limitations and rollback.

Unrelated Dashboard components (briefing, recent campaigns, recommendations, shell) are source-identical to main. The Operational Dashboard file has only three insertion lines: import, Business Studio below Recent Campaigns, closing signature below both columns. Financial calculations, billing, Twilio restrictions and contact override are unchanged.
