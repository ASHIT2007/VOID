# VOID reliability, security and tool audit

Date: 23 October 2026. Scope: the supported Next.js frontend, Express agent backend, shared orchestration and browser workspace. Changes are local and uncommitted.

## Implemented fixes

### Model orchestration

- Forward specialist browser tool requests, calls and results to the signed-in workspace. Previously file/Python specialists could wait for an operation the browser never received.
- Deliver actual tool output alongside specialist reports to the assigned answer writer. Interrupted reports with real evidence are explicitly partial. Model-authored URLs cannot become retrieved citations without tool evidence.
- Serialize complete evidence records within a shared budget, preserving every role, failure and truncation notice. The old character slices could cut JSON halfway through a record or silently remove later roles.
- Preserve the current request and its tool results as a unit when pruning conversation history. Context-fit checks now include stage evidence, personalization and tool instructions; an undersized fallback is skipped instead of discarding evidence.
- Keep configured answer-writer identity/model and model restrictions during recovery. The writer retains permitted tools so it can recover a failed specialist's work.
- Extend worker/turn deadlines when an actual browser operation is awaiting approval or execution, up to its bounded expiry. Parent cancellation remains authoritative. Release transient specialist sessions after each stage.

### Account and backend security

- Bind agent sessions, local uploads, generated images and infographic files to their verified account. Another account knowing a file UUID receives 404. Downloads use private/no-store caching.
- Use a verified HttpOnly, SameSite=Strict, production-Secure cookie only for read-only media tags/downloads. Other APIs continue to require the Supabase token header. Cookie updates are serialized, expire, revalidate with Supabase, and cannot authorize cross-site media requests or mutations. Account changes clear UI conversation caches; failed cookie synchronization does not display a new account under an old media session.
- Namespace cached usage by account. It remains display data, not a billing or quota authority.
- Add per-account minute limits: chat 30, image generation 12, workspace/voice calls 90, provider management 40, uploads 20. Bound rate-limit bookkeeping. Limit chat to 3 simultaneous turns/account and 32 total, with one writer per conversation; bound retained sessions to 100/account and 1,000 total.
- Keep service-key authorization, constant-time secret comparisons, owner-scoped provider queries and production host-execution retirement. Browser result tokens are account-bound, one-use, expire, and now use constant-time comparison; pending operations are bounded per account.
- Verify AES-256-GCM nonce uniqueness and authenticated-decryption failures for altered ciphertext, tag and encryption key. Redact the exact decrypted credential from provider failures before logging/returning health evidence.
- Upgrade Next.js to 16.4.3 and apply compatible dependency security fixes, including image processing and sanitization. The [official Next.js advisory](https://nextjs.org/blog/nextjs-security-update-october-14-2026) explains the patched vulnerabilities. Five low-severity audit entries remain in the KaTeX dependency chain; a coordinated major-version math-rendering upgrade remains separate work.

### Real tool results

- Web page reading uses DNS-pinned public HTTP(S) downloads, validates redirects, caps downloads at 2 MiB and 15 seconds, strips scripts without execution, returns actual source metadata, marks truncation, and reports HTTP/empty/binary-page failures honestly. Private-network targets are blocked. The unbounded external page-proxy request was removed.
- Restrict calculator input to bounded finite scalar math. Assignments, imports, arrays, ranges, allocation functions and oversized expressions are rejected; array/program work belongs in approved browser execution.
- Python uses the shipped WASM standard library. JavaScript uses QuickJS with a 64 MiB heap and execution interrupt. Browser workers have no server filesystem; browser network restrictions and execution timeouts remain enabled. Python does not support arbitrary package installation. Its worker timeout is not a hard per-process memory quota.
- Office exports produce real DOCX/PPTX/XLSX/PDF content. Tests inspect document text, tables, formulas, chart parts, relationships, notes and read-back behavior, rather than trusting a filename or success message.
- Infographic export now renders the complete preview to a real PNG and a PDF containing the same design across pages. The old PDF dropped charts, images and sections after the fifth. Infographic PDFs are raster designs; native editable charts remain available in PowerPoint and Excel exports.
- Infographic image retrieval now carries the verified account's provider/search context.
- Production builds use Webpack, honor PptxGenJS's browser-disabled Node modules, resolve Three.js assets without bundled module IDs, and exclude development caches/private runtime files from dependency tracing. A post-build check also filters and verifies actual release trace metadata, including on Windows where the framework glob exclusions did not remove those paths. Development-only tool checks live at `/dev-tool-check` and return 404 in production.

## Validation and limits

The validation run covers backend/frontend regression suites, actual local Python and JavaScript WASM execution, real Office exports/native charts, image byte round-trip and cross-account denial, complete infographic PNG/PDF files, embedded Postgres migrations/RLS, TypeScript/production builds and production API smoke checks. A live web-fetch check read example.com and rejected 127.0.0.1. Final results:

| Check | Result |
| --- | --- |
| Backend suite | 640 passing tests in the full run; 24 targeted tests passed after the final recovery change, including one additional regression |
| Frontend suite | 318 passing tests across 43 files |
| Database | Migration, ownership/RLS, anonymous denial, provider-key access and cascade checks passed |
| Production build | Frontend and backend compile/type checks passed |
| Production API smoke | Supervision/restart, authentication, account-private files, image-network rejection, voice ticket rejection, development-route removal and Three.js module serving passed |
| Release metadata | 49 dependency traces checked; 532 private/cache references removed; runtime files retained |
| Dependency audit | No moderate/high/critical advisories; five low-severity KaTeX-chain entries remain |
| Scoped frontend lint | Passed without warnings |

Production smoke does not call hosted Supabase or paid model/image providers.

Browser UI verification was blocked by the in-app browser policy; the user chose to finish code and API checks. The Node WASM checks do not establish browser approval/CSP behavior. Hosted Supabase settings and quota-bearing chat/image providers were not exercised live. Provider credentials, quotas and provider-specific behavior still need a signed-in staging check. No deployment or public exposure was performed.

The supported deployment remains a private, single-instance service. Limits, session state and voice tickets are process-local; multiple replicas need shared counters/state and storage routing. Keep the deployment gate enabled. This audit is not a public-SaaS security certification or billing implementation.

## Storage upgrade

Set `VOID_STORAGE_DIR` to an absolute persistent directory on a native host; Docker uses `/app/data` in the existing generated-images volume. New account-specific subdirectories hold `attachments`, `generated-images` and `posters`. `ATTACHMENT_STORAGE_DIR` can independently override attachments.

Old flat assets have no trustworthy ownership metadata. They are retained but not served across accounts: legacy flat uploads/images return 404 and `/generated_posters/` returns 410, including encoded/case variants and same-origin image-optimizer requests. Re-upload/regenerate while signed in, or migrate only after independently verifying the owner. Preserve legacy volumes and backups; this upgrade does not delete those assets. See [deployment-release.md](deployment-release.md).
