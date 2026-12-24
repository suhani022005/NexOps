# NexOps — Engineering Operations Platform

**A full-stack engineering operations platform for managing projects, deployments, infrastructure health, and incidents from one unified workspace.**

NexOps helps software teams organize engineering operations through a centralized dashboard. It brings project and repository management, deployment tracking, infrastructure monitoring, incident lifecycle management, and user administration into a single application.

Built with the **MERN stack** — MongoDB, Express.js, React.js, and Node.js.

---

## 📸 Application Preview

Explore the NexOps interface and its core engineering operations modules.

All application screenshots are available in the [`docs/screenshots`](docs/screenshots/) folder for easy access.

### 1. Login & Authentication

![NexOps Login](docs/screenshots/login.PNG)

### 2. Dashboard Overview

![NexOps Dashboard](docs/screenshots/overview.PNG)

### 3. Project Hub

![Projects](docs/screenshots/projects.PNG)

### 4. Deployment Center

![Deployments](docs/screenshots/deployments.PNG)

### 5. Infrastructure Monitoring

![Infrastructure Monitoring](docs/screenshots/infrastructure.PNG)

### 6. Incident Center

![Incident Management](docs/screenshots/incidents.PNG)

### 7. User Management

![User Management](docs/screenshots/users.PNG)

---

## Why NexOps?

Engineering teams often use separate tools to track projects, deployments, service health, and incidents. This can make operational information difficult to manage in one place.

NexOps brings these workflows together with:

- A centralized engineering dashboard.
- Project and repository organization.
- Deployment status tracking across environments.
- Host-level infrastructure telemetry and independent service health checks.
- Incident creation, assignment, investigation, and resolution.
- Admin-controlled user management.
- Role-based authentication and authorization.

---

## Key Features

### 1. Project Hub

- Create, view, edit, search, and archive projects.
- Filter projects by status.
- Manage repository metadata associated with projects.
- Apply role-based permissions to project operations.

### 2. Deployment Center

- Record deployment activities.
- Track deployments across Development, Staging, and Production.
- Filter deployment history.
- Update deployment statuses.
- Associate deployments with projects.

**Note:** Deployment records are managed within NexOps. The application does not claim to execute an external CI/CD pipeline.

### 3. Infrastructure Monitoring

- Collect genuine CPU, memory, and disk readings using the local collector or a registered standalone monitoring agent.
- Monitor configured service endpoints independently through HTTP health checks.
- Track service health, response time, and monitoring status.
- View historical monitoring readings.
- Associate services with registered monitoring agents.
- Distinguish live host telemetry from legacy manual metric submissions.

NexOps separates host-level metrics from individual service health, avoiding the assumption that a live monitoring agent automatically means every service is healthy.

### 4. Incident Center

- Create and manage incidents.
- Track severity levels: SEV1, SEV2, SEV3, and SEV4.
- Assign incidents and manage their lifecycle.
- Track Open, Investigating, Mitigated, and Resolved states.
- Save resolution notes and retrieve them from MongoDB.

### 5. Authentication and Authorization

- JWT-based authentication.
- Password hashing using bcrypt.
- Role-based access control.
- Server-side authorization for protected operations.
- Admin, Engineer, Operator, and Viewer roles.
- Admin-controlled user creation and management through the User Management dashboard.

The backend is the authorization boundary; frontend visibility alone is not relied upon for security.

### 6. User Management

- Dedicated user management dashboard accessible only to Admin users.
- View registered users and their account information.
- Create user accounts with name, email, password, and assigned role.
- Assign supported roles: Admin, Engineer, Operator, and Viewer.
- Update user roles.
- Activate or deactivate user accounts.
- Display loading, empty, success, and error states.
- Protect user management routes and API operations with role-based authorization.

**Note:** User accounts are currently created by an Admin through the dashboard.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 8 |
| Styling | Tailwind CSS |
| Data Visualization | Recharts |
| HTTP Client | Axios |
| Backend | Node.js, Express 5 |
| Database | MongoDB, Mongoose |
| Authentication | JWT, bcrypt |
| Validation | Zod |
| Host Monitoring | systeminformation |
| Development Tools | Git, GitHub, VS Code, Code0 |

---

## Application Architecture

NexOps follows a modular monolith architecture with separate frontend, backend, and monitoring-agent workspaces.

```text
                    NEXOPS APPLICATION
                           |
             +-------------+-------------+
             |                           |
        React Frontend                Express API
           (Vite)                        |
             |                  +--------+--------+
       Axios API Client         |        |        |
             |                 Auth   Projects  Operations
             |                  |        |        |
             |                Users  Incidents Dashboard
             |                           |
             +-------------+-------------+
                           |
                         MongoDB
                           |
                  Monitoring Workflows
                           |
              +------------+------------+
              |                         |
        Local Collector           Standalone Agent
              |                         |
              +------------+------------+
                           |
                 Central Ingestion API
                           |
                   Metric Persistence
```

---

## Repository Structure

```text
NexOps/
│
├── agent/
│   ├── src/
│   │   └── agent.js
│   ├── test/
│   └── package.json
│
├── client/
│   └── src/
│       ├── app/
│       │   └── AppShell.jsx
│       ├── features/
│       │   ├── auth/
│       │   │   └── UserManagementPage.jsx
│       │   ├── dashboard/
│       │   ├── projects/
│       │   ├── operations/
│       │   └── incidents/
│       └── ...
│
├── server/
│   └── src/
│       ├── config/
│       ├── modules/
│       │   ├── auth/
│       │   ├── dashboard/
│       │   ├── incidents/
│       │   ├── projects/
│       │   └── operations/
│       ├── routes/
│       └── ...
│
├── docs/
│   └── screenshots/
│
├── .env.example
├── package.json
├── package-lock.json
└── README.md
```

---

## Getting Started

### Prerequisites

- Node.js 20.19 or newer.
- npm.
- MongoDB running locally or an accessible MongoDB connection URI.

### 1. Clone the repository

```bash
git clone https://github.com/suhani022005/NexOps.git
cd NexOps
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy the example configuration.

**PowerShell:**

```powershell
Copy-Item .env.example .env
```

Generate a secure JWT secret using PowerShell:

```powershell
[Convert]::ToHexString(
  [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
)
```

Set the generated value as `JWT_SECRET` in `.env`.

Check the MongoDB connection string and other local configuration values before starting the application.

**Important:** Never commit `.env` or expose database credentials, JWT secrets, or monitoring-agent credentials.

### 4. Start the application

```bash
npm run dev
```

Default local addresses:

| Service | URL |
|---|---|
| React Frontend | http://localhost:5173 |
| Express API | http://localhost:5000 |
| API Health | http://localhost:5000/api/v1/health |

### Other useful commands

```bash
npm run dev:client
npm run dev:server
npm test
npm run lint
npm run build
npm audit
npm test --workspace=agent
```

---

## Authentication Workflow

1. Register the first account through `POST /api/v1/auth/register`.
2. The first registered account becomes the initial Admin.
3. Sign in through the application.
4. The backend returns a JWT and safe user profile.
5. The Admin can open the User Management page.
6. Subsequent users are created by an Admin through `POST /api/v1/auth/users`.
7. Admins can update user roles and activate or deactivate accounts.

### Supported Roles

| Role | Access |
|---|---|
| Admin | Administrative and permitted operational actions |
| Engineer | Project and engineering workflows |
| Operator | Permitted deployment, infrastructure, and incident operations |
| Viewer | Read-oriented access and permitted incident creation |

The backend validates roles on protected routes.

---

## Infrastructure Monitoring Design

NexOps distinguishes between two separate monitoring concerns.

### Host Telemetry

- CPU utilization.
- Memory utilization.
- Disk utilization.
- Hostname and monitoring-agent status.

### Service Health

- Configured HTTP/HTTPS endpoint checks.
- HTTP status.
- Response time.
- Persisted service health state.

### Monitoring Modes

- **Local mode:** The embedded collector measures the machine running NexOps.
- **Central mode:** The embedded collector is disabled, and registered standalone agents send host readings to the central ingestion API.

Standalone agents use individual credentials. Credentials are stored hashed on the server, and the raw registration credential is returned only once.

Services can be explicitly assigned to monitoring agents. Services without a real health-check URL or agent assignment remain Not Monitored.

### Multi-Host Testing Limitation

The multi-agent architecture and workflows have been implemented, but acceptance testing across two real physical hosts has not yet been completed. This is an explicitly documented verification limitation.

---

## API Overview

Base path: `/api/v1`

| Module | Example Endpoints |
|---|---|
| Authentication | `/auth/register`, `/auth/login`, `/auth/me` |
| Users | `/auth/users` |
| Projects | `/projects` |
| Repositories | `/projects/:id/repositories` |
| Deployments | `/deployments` |
| Services | `/services` |
| Metrics | `/services/:id/metrics` |
| Monitoring Agents | `/monitoring/agents` |
| Incidents | `/incidents` |
| Dashboard | `/dashboard/overview` |
| Health | `/health` |

Protected endpoints require a bearer JWT and enforce server-side authorization.

---

## Testing and Quality

The project includes automated backend and monitoring-agent tests, input validation, authorization checks, and error-handling coverage.

### Verification Commands

```bash
npm test
npm run lint
npm run build
npm test --workspace=agent
```

The project has undergone iterative debugging and regression testing during development.

Automated tests do not replace live browser testing, MongoDB integration testing, or a two-real-host acceptance test.

---

## Security Considerations

- Passwords are hashed using bcrypt.
- JWT secrets are supplied through environment variables.
- Protected API routes enforce authentication and role authorization.
- User management operations are restricted to Admin users.
- Monitoring-agent credentials are hashed and excluded from ordinary responses.
- Agent ingestion authenticates the sending agent.
- Health-check requests include private-network and redirect protections.
- Environment secrets are excluded from version control.

---

## AI-Assisted Development — Code0

Code0, the required VS Code AI development extension, was used as a development assistant throughout the project.

The following activities document its actual use.

### 1. Application Planning and Modular Development

**How Code0 helped:** Assisted in understanding the application structure, breaking the project into implementation milestones, and organizing frontend and backend modules.

**Independent verification:** Reviewed the generated changes, checked the repository structure, and verified the main application workflows.

**Outcome:** A modular MERN application with separate feature areas.

### 2. Bug Fixing and Regression Testing

**How Code0 helped:** Investigated a deployment payload issue involving an empty repository ID and assisted with a regression test.

**Independent verification:** Reviewed the request payload and tested the validation behavior.

**Outcome:** Improved deployment request handling and regression coverage.

### 3. Incident Resolution Workflow

**How Code0 helped:** Traced the incident UI/API persistence flow and assisted in implementing resolution-note saving and feedback.

**Independent verification:** Checked the API interaction, database persistence behavior, and reload flow.

**Outcome:** Resolution notes can be saved and retrieved through the application workflow.

### 4. Security Review and Hardening

**How Code0 helped:** Assisted with reviewing JWT handling, initial Admin registration, authorization, and malformed-request handling.

**Independent verification:** Reviewed the affected middleware and routes and examined the relevant automated tests.

**Outcome:** Improved authentication and API security handling.

### 5. Centralized Multi-Agent Monitoring

**How Code0 helped:** Assisted with implementing monitoring-agent registration, secure ingestion, service assignment, health checks, and monitoring UI updates. It also helped identify and repair assignment-isolation and SSRF-related issues.

**Independent verification:** Reviewed the changes, regression tests, agent tests, lint results, and production build output.

**Outcome:** Implemented centralized monitoring support with explicit limitations documented for uncompleted two-host acceptance testing.

### 6. Admin User Management

**How Code0 helped:** Assisted with implementing the Admin-only User Management frontend, including user listing, account creation, role updates, and account activation/deactivation controls.

**Independent verification:** Reviewed the frontend route protection, Admin-only navigation visibility, API integration, lint results, and production build output. Live API and browser interaction testing remains to be completed.

**Outcome:** Added a dedicated Admin-only dashboard for managing user accounts while retaining existing backend authorization and role definitions.

**Development approach:** Code0 assisted with implementation and debugging, while code review, testing, workflow verification, and understanding the final implementation remained part of the development process.

---

## Known Limitations

- Two-real-host monitoring acceptance testing is pending.
- NexOps does not directly integrate with AWS, Azure, GCP, or Kubernetes.
- Deployment records do not represent execution of an external CI/CD pipeline.
- Legacy manual metric submission remains available for backward compatibility and is not genuine host telemetry.
- Live incident alert delivery, email notifications, and WebSocket updates are not implemented.
- Automated email invitations and email-based account activation are not implemented.
- The backend follows a modular monolith architecture rather than microservices.
- Automated tests do not replace complete live end-to-end and MongoDB integration testing.

---

## Future Enhancements

- Complete multi-host acceptance testing.
- Add live incident notifications.
- Implement secure email-based user invitations and account activation.
- Integrate external CI/CD providers.
- Expand monitoring integrations.
- Add more comprehensive end-to-end and database integration tests.

---

## Author

**Suhani Nimbalkar**

B.E. Information Technology

GitHub: [suhani022005](https://github.com/suhani022005)

## Project Repository

[https://github.com/suhani022005/NexOps](https://github.com/suhani022005/NexOps)

Built as a practical MERN-stack engineering operations project for the Frigga Cloud Labs Software Developer Intern technical assessment.
