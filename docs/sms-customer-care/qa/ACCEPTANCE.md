# Explicit Development Customer Care tenant

Only approved Development identity `user_3DtieiME67vmIjG2ydql23Q1PiK` can be selected. It remains its own tenant. No session or owner impersonation, email allowlist, arbitrary owner override, or change to requireUserId.

The server requires Preview, exact isolated QA Vercel project, staging Supabase, Development Clerk key prefixes, immutable test identity, synthetic AC, disabled dedicated/global sending, and the actual QA deployment HTTPS hostname. Mixed bindings deny storage; Production never selects the Development identity. QA review cannot issue a live-send confirmation or reach a provider.

`identity-binding.STAGING-ONLY.sql` changes only staging's existing Customer Care owner literals to the Development tenant. Never include it in Production migrations. Production's canonical SQL and owner restriction are unchanged. RLS, restricted grants, signatures, suppressions and review RPC semantics remain intact. Fixtures are clearly synthetic and sending disabled; the signing credential is random synthetic data, not a provider credential. General managed SMS flags stay false.

Dedicated QA receive flag permits signed synthetic callbacks only with the synthetic credential/account binding; no Twilio routing changes. Turn CUSTOMER_CARE_833_WEBHOOKS_ENABLED off for emergency503 acceptance, then restore receive-only QA configuration. Turn QA off to remove Development authorization. No live review token is available in Preview.

Browser acceptance requires a real Development Clerk login. A Vercel share link only crosses Deployment Protection, not Clerk. Never count a stubbed session or isolated component as authenticated hosted acceptance. Injected runner Clerk credentials may be placeholders; sensitive Vercel variables cannot be retrieved through the connector and must not be exposed.
