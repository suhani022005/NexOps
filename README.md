# NexOps

NexOps is an engineering operations platform for software teams. It provides
project and repository management, deployment status tracking across
Development, Staging, and Production, service-health dashboards, and incident
lifecycle management.

## Technology stack

- React 19 and Vite 8
- Tailwind CSS
- Axios and Recharts
- Node.js and Express 5
- MongoDB and Mongoose
- JWT authentication and bcrypt
- Zod request validation

## Architecture

The repository is an npm workspace containing separate `client` and `server`
applications. The React SPA is organized by feature and uses a protected app
shell and shared Axios client. The Express API uses a modular monolith under
`/api/v1`; auth, projects, operations, and incidents have dedicated server
modules with Mongoose models, routes, and Zod validation.

The frontend is not the authorization boundary. Every protected API route
requires a bearer JWT and applies server-side role checks.

## Prerequisites

- Node.js 20.19 or newer
- npm
- MongoDB running locally or a reachable MongoDB connection URI

## Installation and environment setup

1. Install dependencies from the repository root:

   ```powershell
   npm install
   ```

2. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Set a unique JWT secret in `.env`. Generate a local 32-byte secret in
   PowerShell:

   ```powershell
   [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
   ```

4. Use the generated value as `JWT_SECRET` and adjust `MONGODB_URI` if needed.
   Never commit `.env`.

`NODE_ENV`, `PORT`, `MONGODB_URI`, `CLIENT_ORIGIN`, `JWT_SECRET`, and
`JWT_EXPIRES_IN` are read by the server. The example values work for local
development after a real `JWT_SECRET` is supplied.

## Run commands

```powershell
npm run dev          # frontend and backend together
npm run dev:client   # Vite frontend only
npm run dev:server   # Express API only
npm test             # server automated tests
npm run lint         # frontend lint
npm run build        # frontend production build
npm audit            # dependency audit
```

The frontend runs at `http://localhost:5173`; the API runs at
`http://localhost:5000`. The client proxies `/api` requests to the API.

## API health

Check `GET /api/v1/health`:

```powershell
Invoke-RestMethod -Method Get -Uri "http://localhost:5000/api/v1/health"
```

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the client and API in watch mode |
| `npm run dev:client` | Run only the React app |
| `npm run dev:server` | Run only the API |
| `npm run build` | Build the client for production |
| `npm test` | Run API tests |
| `npm run lint` | Lint the client |

## Authentication

The API uses JWT bearer tokens and bcrypt password hashes. Register the first
account with `POST /api/v1/auth/register`; that account becomes the only
initial Admin. Subsequent accounts must be created by an Admin through
`POST /api/v1/auth/users`.

- Sign in at `http://localhost:5173/login`.
- `POST /api/v1/auth/login` returns a token and the safe user profile.
- `GET /api/v1/auth/me` validates the current bearer token.
- `GET /api/v1/auth/users` and `PATCH /api/v1/auth/users/:id` are
  Administrator-only.
- `Admin`, `Engineer`, `Operator`, and `Viewer` roles are validated server-side.

Set `JWT_SECRET` in `.env` to a cryptographically random value of at least
32 characters. The server refuses missing or placeholder JWT secrets outside
test mode.

## Projects and repositories

- `GET /api/v1/projects` lists projects; authenticated users can filter with
  `status=active|archived` or `search=<text>`.
- `POST /api/v1/projects` creates a project for Admin or Engineer users.
- `GET|PATCH /api/v1/projects/:id` reads or updates a project.
- `DELETE /api/v1/projects/:id` archives a project and is Admin-only.
- `GET /api/v1/projects/:id/repositories` lists linked repositories.
- `POST /api/v1/projects/:id/repositories` adds repository metadata for Admin
  or Engineer users.
- `PATCH|DELETE /api/v1/projects/repositories/:id` updates or removes repository
  metadata for Admin or Engineer users.

The Projects page provides API-backed project search, status filtering,
creation, editing, and archiving, plus repository viewing, creation, editing,
and removal according to the signed-in role.

## Deployments and infrastructure

- `GET /api/v1/deployments` lists deployment history and supports
  `project`, `environment`, and `status` query filters.
- `POST /api/v1/deployments` records a deployment for Admin, Engineer, or
  Operator users. Environments are Development, Staging, and Production.
- `GET|PATCH /api/v1/deployments/:id` reads or updates deployment status.
- `GET|POST /api/v1/services` lists or creates services.
- `PATCH /api/v1/services/:id` updates service metadata or health.
- `GET /api/v1/services/:id/metrics` lists bounded metric history.
- `POST /api/v1/services/:id/metrics` records CPU, memory, storage, and
  optional response-time values for Admin or Operator users.

Infrastructure supports genuine host CPU, memory, and disk readings from the
embedded local collector or a registered standalone agent. Central HTTP health
checks monitor each configured service endpoint independently. Legacy manual
metric submissions remain available and must not be presented as host telemetry.
NexOps does not connect directly to a cloud provider.

## Incidents

- `GET /api/v1/incidents` lists incidents and supports `project`, `severity`,
  and `status` query filters.
- `POST /api/v1/incidents` creates an incident for any authenticated user.
  Required fields are `projectId`, `title`, `description`, and `severity`.
- `severity` values are `SEV1`, `SEV2`, `SEV3`, and `SEV4`.
- `GET /api/v1/incidents/:id` reads incident details.
- `PATCH /api/v1/incidents/:id` updates severity, status, assignee, or resolution
  for Admin, Engineer, or Operator users.
- Incident status values are `Open`, `Investigating`, `Mitigated`, and `Resolved`.
- Resolution time is set when status becomes `Resolved` and cleared if moved
  back to a non-resolved state.

Resolved incidents display a resolution-notes field and **Save Resolution**
button in the React UI. Saving sends `{ "status": "Resolved", "resolution":
"..." }` to `PATCH /api/v1/incidents/:id`, persists both values, shows a success
message, and reloads the incident with saved notes populated from MongoDB.
After the notes are saved or loaded from MongoDB, the button changes to
**Update Resolution**.

Engineers can update incidents assigned to or created by them. Admin and Operator
users can triage and assign incidents. Viewer users can read and create incidents
but cannot update lifecycle fields.

## Structure

- `client/` — Vite/React single-page app, routes, shared shell, and API client
- `server/` — Express API, environment validation, MongoDB connection, and API routes
- `.env.example` — local server configuration template; keep real `.env` values private

The frontend is organized by feature. The API is a modular monolith. Live
infrastructure monitoring supports embedded local collection, registered agents,
and centralized endpoint checks. Two-real-host acceptance testing is not yet
verified; see the multi-agent monitoring section.

## Local walkthrough

No screenshots are committed. Capture them locally while following this flow:

1. Start MongoDB and run `npm run dev`.
2. Open `http://localhost:5173/login`.
3. Register the first account as Admin through `POST /api/v1/auth/register`,
   or use an existing local account.
4. Sign in and verify the dashboard.
5. Create or open a project, then add a repository.
6. Record a deployment in Development, Staging, or Production and update its
   status.
7. Open Infrastructure and add a service with a real health-check URL. For
   local host readings, keep `MONITORING_MODE=local`; for a remote host, register
   and assign a standalone agent as described below. Legacy manual metric
   submissions can still be used, but they are not genuine host telemetry.
8. Create an incident, assign it, move it through the lifecycle, and save
   resolution notes. Refresh the page and confirm the notes remain visible.

Suggested screenshots are the dashboard, Projects, Deployments,
Infrastructure, and Incidents views. Do not present manual/demo metrics as live
host monitoring.

## Multi-agent monitoring

NexOps separates host telemetry from service health:

- Host CPU, memory, and disk readings come only from a registered monitoring agent.
- Central NexOps health checks discover each service with a configured HTTP or HTTPS
  URL independently.
- Health-check response time and HTTP status are stored with the service.
- An agent is assigned explicitly by the registered `monitoringAgentId`.
- A service with no real health URL and no assigned agent remains Not Monitored.

### Central mode

Set `MONITORING_MODE=central` on the NexOps server to disable embedded host metric
collection. The central server continues to run service health checks. Generate
an agent from the authenticated Admin/Operator API:

```powershell
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Method Post `
  -Uri "https://nexops.example.com/api/v1/monitoring/agents" `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{"agentId":"api-host-1","hostname":"api-host-1"}'
```

The response contains a credential once. Store it only on that host:

```powershell
$env:NEXOPS_AGENT_ID = "api-host-1"
$env:NEXOPS_AGENT_CREDENTIAL = "<credential-from-registration>"
$env:NEXOPS_INGEST_URL = "https://nexops.example.com"
npm start --workspace=agent
```

Use TLS for the central URL and the ingest endpoint. Rotate or revoke an agent
through `/api/v1/monitoring/agents/:agentId/rotate` or
`/api/v1/monitoring/agents/:agentId/revoke`. Rotation and revocation are
Admin/Operator operations and the raw credential is never returned by list/status
APIs or stored in monitoring records.

Assign a service in the Infrastructure form by selecting a registered agent. The
backend verifies the agent exists and is enabled. Clearing the assignment removes
that service's host-agent mapping; it does not create or delete metrics.

`HEALTH_CHECK_BLOCK_PRIVATE_NETWORKS=true` blocks private, loopback and
link-local destinations unless the exact hostname is listed in
`HEALTH_CHECK_TRUSTED_PRIVATE_HOSTS`. The template explicitly trusts local
loopback hosts for the existing localhost health URL; add only hostnames you
control. Cloud metadata destinations are blocked even when a hostname is trusted.
Each redirect is checked again, DNS is resolved before the request, and the
connection is pinned to the validated IP. Do not disable private-network blocking
for production.

### Troubleshooting

- **Agent authentication fails:** confirm the agent ID and current credential,
  verify the agent is enabled, and rotate its credential if it was lost. A
  rotated credential replaces the previous one and is shown only once.
- **Agent is stale/disconnected:** confirm the agent process is running, its
  collection interval is reasonable, the central URL is reachable over TLS, and
  the host clock is within `AGENT_TIMESTAMP_SKEW_MS`.
- **Health check is blocked:** check the configured URL and redirect targets.
  Add an exact trusted hostname only when it is a legitimate private endpoint;
  metadata destinations remain blocked.
- **Duplicate local host readings:** use one collector per machine. When using a
  standalone agent for a host, keep the central API in `MONITORING_MODE=central`
  if it runs on that same host.

### Two-host acceptance test

1. Start MongoDB and NexOps with `MONITORING_MODE=central`.
2. Register and obtain credentials for two agents on two real hosts.
3. Start the standalone agent package on host A and host B.
4. Assign agent A only to service A and agent B only to service B.
5. Configure real health URLs for both services.
6. Verify each dashboard/latest/history request reports host values and hostname
   from the corresponding agent only.
7. Verify response time and HTTP status differ independently for the two services.
8. Retry the same agent cycle ID and confirm the MongoDB collection contains one
   canonical system reading for that agent/cycle pair.
9. Leave Payment API without a real URL and explicit agent assignment, and verify
   it remains Not Monitored.
10. Stop or revoke an agent and verify Stale/Disconnected behavior without removing
    legacy records or breaking the existing latest/history fallback.

## Honest limitations

- Legacy manual/demo metric submission remains available for backward
  compatibility and is not presented as host telemetry.
- Multi-host operation is implemented but has not yet passed a two-real-host
  acceptance test; do not claim that acceptance test has passed.
- NexOps does not connect to AWS, Azure, GCP, or Kubernetes providers directly.
- No live incident alert delivery, email, web socket updates, or external
  monitoring ingestion is configured.
- The implementation is a modular monolith rather than microservices.
- Automated tests cover route protection and important validation/model cases,
  but do not replace a live end-to-end browser test or a MongoDB integration
  test suite.

## Code0 development activities

Code0 was used in the following genuine development activities:

1. **Implementation task sequence:** It tracked the approved NexOps plan and
   kept each milestone separate, including authentication, projects,
   deployments/infrastructure, and incidents.
2. **Bug-fix regressions:** Code0 identified and fixed the deployment payload
   bug that sent an empty `repositoryId`, then added a no-repository validation
   regression test.
3. **Resolution workflow:** Code0 traced the incident UI/API persistence path,
   added the explicit Save Resolution control and success/error feedback, and
   added model/hydration tests for persisted notes.
4. **Security and hardening:** Code0 performed a focused security review,
   replaced known JWT fallback behavior, protected the first-Admin bootstrap,
   restored Admin-only user listing, and added expired-JWT and malformed-JSON
   tests.
5. **Verification:** Code0 ran the repository test, lint, build, and npm audit
   commands and reported the actual results.

The person using this repository should independently verify the live UI,
MongoDB persistence, role boundaries, and environment startup on their own
machine. Code0 results are implementation assistance, not a substitute for the
manual demo or security review.
