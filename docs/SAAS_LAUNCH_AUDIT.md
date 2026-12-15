# BidMotive SaaS launch audit

Historical audit: 2026-10-28. The December cleanup supersedes the scanner flags, dependency filenames and frontend layout below. See the [current project guide](../README.md).

## Outcome

The repository can run as a local web MVP, but it should not yet be marketed as a durable multi-tenant public SaaS. This pass removed or gated the highest-risk desktop assumptions and preserved the deferred PDF work. PostgreSQL, production identity/session handling, durable object storage, and a real deployment environment remain public-launch requirements.

## Decisions and fixes

### 1. PDF plan scanning was expanding the critical path

Options considered:

1. Finish and harden scan/vector extraction before launch.
2. Delete the feature and simplify the codebase.
3. Preserve it behind disabled frontend and backend feature flags.

Chosen: option 3. It keeps the investment without exposing unfinished endpoints, background workers, local file storage, or a complex editor in the MVP. The code is labeled `DEFERRED FEATURE` and defaults off through `VITE_ENABLE_PLAN_SCANNER=false` and `BIDMOTIVE_ENABLE_PLAN_SCANNER=false`.

The launch runtime uses `requirements-mvp.txt`; OCR/computer-vision packages are isolated in `requirements-plan-scanner.txt` so the deferred feature does not enlarge or destabilize the MVP deployment.

### 2. Browser requests could tell the API to read server-local files

Options considered:

1. Restrict paths to one server directory.
2. Remove path endpoints permanently.
3. Default path endpoints off and use bounded file uploads, retaining an explicit local-only compatibility switch.

Chosen: option 3. Upload endpoints are the SaaS contract. Legacy routes return 404 unless `BIDMOTIVE_ALLOW_SERVER_FILE_PATHS=true`; request validation no longer reveals whether arbitrary server paths exist. The web form requires a selected upload by default.

### 3. Runtime account/business data was tracked in Git

Options considered:

1. Keep a sample database in Git and periodically scrub it.
2. Encrypt the checked-in database.
3. Ignore/untrack runtime databases and create schema through migrations.

Chosen: option 3. `src/database/*.db` is ignored, `app.db` is removed from the Git index but retained locally, and `BIDMOTIVE_DATABASE_PATH` controls its development location.

### 4. Bid persistence could leave partial quotes

Options considered:

1. Add cleanup code after every failed insert.
2. Queue every write through a background worker.
3. Write bid settings, workers, sections, and line items in one database transaction.

Chosen: option 3. `BidRepository.create_bid` is now atomic. The broader project + bid + job confirmation boundary should become one PostgreSQL transaction during the database migration.

### 5. Material markup was modeled but not calculated or persisted

Options considered:

1. Remove material markup and always assume imported prices are sell prices.
2. Infer markup automatically from vendor column names.
3. Make the price basis explicit and provide a profile-level material markup input.

Chosen: option 3. Profiles now include material markup, the API calculation receives it, previews show it in the existing breakdown, and a migration persists it. Use 0% for list/sell/customer columns; use cost/net pricing with the intended markup when building from purchase cost.

### 6. Frontend dependencies contained known high-severity advisories

Options considered:

1. Accept the findings because most involved build tooling.
2. Force major upgrades across React and the entire toolchain.
3. Apply compatible upgrades and remove vulnerable spreadsheet libraries from the browser bundle.

Chosen: option 3. Vite and related packages were upgraded, SheetJS was removed, and the master report was changed to dependency-free CSV. `npm audit` now reports zero vulnerabilities.

### 7. SQLite and in-process work are not horizontally scalable

Options considered:

1. Continue with SQLite and one server indefinitely.
2. Move directly to AWS Aurora plus a full queue architecture.
3. Launch internal/limited beta on one instance, then move core records to managed PostgreSQL before public customer data.

Chosen: option 3. SQLite stays for local testing only. Before a public launch, introduce a database URL/repository adapter for PostgreSQL and move durable background work to SQS/Celery or an equivalent managed queue. The disabled PDF feature means a queue is not required for the first quoting MVP.

### 8. Authentication is custom and the bearer token is JavaScript-accessible

Options considered:

1. Keep the current scheme and add more custom account features.
2. Move the existing opaque session token into Secure, HttpOnly, SameSite cookies with CSRF protection.
3. Adopt managed identity such as AWS Cognito, Auth0, or Clerk and map users into BidMotive organizations.

Chosen for public launch: option 3. Managed identity is the fastest reliable route to email verification, password reset, MFA, session security, and future team membership. The existing auth is acceptable only for local/closed beta until that migration is complete.

### 9. The React application is a 7,000+ line monolith

Options considered:

1. Rewrite the frontend before shipping.
2. Leave it indefinitely.
3. Extract one domain at a time behind existing behavior and add route/component tests.

Chosen: option 3. A rewrite would delay launch and create regression risk. Start with Bidding Workspace, Settings, and Reports after the MVP behavior is locked. The production build warning about the large main chunk confirms this is performance/maintainability work, not a reason to stop the local MVP.

## Competitive product check

Current category leaders cover much more than estimating:

| Capability | BidMotive now | Roofr / JobNimbus / AccuLynx pattern | Priority |
|---|---|---|---|
| Flexible vendor price import | Strong and differentiating | Usually supplier/integration centric | Keep as core differentiator |
| Lightning-protection quantity/compliance logic | Strong niche capability | Roofing-first systems are broader but less specialized | Keep and explain calculations |
| CRM contacts, properties, activity history | Minimal database support; no complete UI | Core workflow | MVP gap |
| Proposal delivery, view tracking, e-sign | Export only | Core workflow | MVP gap |
| Pipeline, jobs, calendar, reports | Present | Core workflow | Harden, do not rewrite |
| Invoices, deposits, card/ACH payments | Status fields only | Common/expected | Post-MVP, integrate rather than build payments |
| Supplier catalog/order integration | Workbook import only | Common in mature platforms | Later partner integration |
| QuickBooks/accounting sync | Missing | Common | Early post-MVP |
| Team organizations, roles, permissions | Missing | Common | Required before multi-user company accounts |
| Customer portal and messaging | Missing | Common | Post-MVP |
| Mobile photo/field workflow | Missing | Common | Later unless field crews are initial buyers |
| Aerial/roof measurement | Deferred PDF scanner only | Common via native or partner tools | Integrate later; do not block launch |

Sources: [Roofr CRM](https://roofr.com/crm), [Roofr products](https://roofr.com/products), [JobNimbus product](https://www.jobnimbus.com/product), [AccuLynx features](https://acculynx.com/features/), and [AccuLynx integrations](https://acculynx.com/integrations/).

## Recommended launch scope

BidMotive should initially win on one promise: **turn almost any vendor pricing workbook plus manually entered project dimensions into an explainable, profitable quote quickly**.

Build next, in this order:

1. Customer/contact/property records linked to every project and quote.
2. A polished proposal page with email delivery, view status, acceptance, and e-signature.
3. Managed identity plus organization membership and owner/member roles.
4. PostgreSQL migration, staging/production environments, backups, error monitoring, and CI.
5. Invoice/accounting integration after accepted proposals work end to end.

Do not make the PDF/CAD scanner, native payment processing, a full accounting ledger, aerial measurement, or a field-mobile suite part of the first launch milestone.

## Verification from this pass

- React/TypeScript production build: passed.
- Adaptive pricing import regression: passed.
- Phase 4 persistence/tenant isolation regression: passed.
- Python compile check: passed.
- Production npm dependency audit: zero vulnerabilities.

