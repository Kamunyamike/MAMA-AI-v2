# REST API (v1)

Base path `/api/v1`. Auth: `POST /auth/login` (form fields `username`, `password`) returns a bearer JWT. Interactive docs at `/docs`.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | /auth/login | public | Obtain token (audited, failures included) |
| GET | /auth/me | any | Current user |
| GET/POST | /users, PATCH /users/{id} | user:admin | User management |
| GET/POST | /facilities | any / user:admin | Facility registry (MFL codes) |
| GET/POST | /patients | patient:read / patient:write | List (facility-scoped, `q`, `risk` filters) / register (consent required) |
| GET | /patients/{id}, /patients/{id}/history | patient:read | Record (audited read) and full timeline |
| POST | /patients/{id}/visits | visit:write | ANC visit; idempotent with `client_uuid` |
| POST | /visits/{id}/scans | scan:upload | Multipart image upload (PNG/JPEG/DICOM, size-limited, verified) |
| GET | /scans/{id}/image | scan:read | Stored image (audited) |
| POST | /visits/{id}/analyses | analysis:run | Run AI engine on latest or given scan |
| GET | /analyses/{id} | patient:read | Full result |
| POST | /analyses/{id}/review | analysis:review | Clinician agree/disagree + note |
| GET/POST | /referrals | referral:read / referral:create | Role-scoped list / create |
| PATCH | /referrals/{id} | referral:update | Status workflow (receiving or sending facility) |
| GET | /dashboard/summary | dashboard:read | Counts, risk mix, referral states, model in use |
| GET | /audit, /audit/verify | audit:read | Audit log and hash-chain verification |
| GET | /admin/models, POST /admin/models/{id}/activate | model:admin | Model registry, hot swap |
| GET | /research/export | research:export | De-identified CSV |
| GET | /health | public | Liveness + model mode |

## Research management and analytics (v2)

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | /research/studies | research:manage or research:enrol | Studies with live enrolment counts |
| POST | /research/studies, PATCH /research/studies/{id} | research:manage | Register a study (code, PI, ethics ref, sites, consent version); status planning → approved → recruiting → closed |
| GET/POST | /research/studies/{id}/enrolments | research:enrol / research:manage | Enrol a consented mother; consent version must match the study's current version; duplicates rejected (409); responses carry the pseudonymous study ID only |
| PATCH | /research/enrolments/{id} | research:enrol | Withdraw, complete, lost to follow-up; record the delivery outcome label (histology none/active/chronic/past) |
| GET/POST | /research/datasets, PATCH /research/datasets/{id} | research:manage | Ranked dataset registry (seeded from `datasets/registry.json`); approving a dataset whose licence is "Not specified" is refused (422) |
| GET/POST | /research/annotations, PATCH /research/annotations/{id} | research:manage | Annotation tasks on stored scans (placenta mask, quality label, finding label); adjudication requires an inter-rater agreement value |
| GET/POST | /research/evaluations | research:manage | Model evaluation records (synthetic runs are flagged `synthetic: true`) |
| GET | /analytics/summary | analytics:read (clinician, admin, researcher) | Aggregates only: weekly activity, county mix, quality distribution, care funnel, risk mix, referral turnaround, image-use rate |

Every write in this group is written to the hash-chained audit log.
