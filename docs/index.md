# Documentation index

Documentation for the JGEC Internship Management Portal. These files describe the current repository implementation; source code is authoritative when behavior changes.

| Document | Path | Audience |
|---|---|---|
| Repository overview and quick start | [`readme.md`](../readme.md) | Contributors and operators |
| Product and API reference | [`prd.md`](prd.md) | Product users and API/client developers |
| Architecture | [`architecture.md`](architecture.md) | Developers maintaining client, server, and data flows |
| Deployment and setup | [`deployment.md`](deployment.md) | Local developers and deployment operators |

## Suggested reading

- To run the portal locally, begin with the README and deployment guide.
- To understand application review, send-back, resubmission, notification, or NOC flows, see the product/API reference and architecture guide.
- Workflow diagrams and the role-by-role dashboard chart catalog are in [`prd.md`](prd.md#application-lifecycle) and [`architecture.md`](architecture.md#dashboard-chart-data).
- For exact current routes, check `Server/routes/`, `Server/app.js`, and `Client/src/main.jsx`.
- For configuration, check the environment variable table in the deployment guide and the corresponding source references. Do not copy secrets into documentation.

## Repository facts

- The client is a Vite/React application; the API is an Express application backed by MongoDB/Mongoose.
- User-facing roles are Student, TPO, SPOC, and Admin.
- No Docker or Compose configuration is present in the repository.
- The server root route is a welcome response; there is no dedicated health-check route.
- Environment files are private configuration and are not reproduced here.
