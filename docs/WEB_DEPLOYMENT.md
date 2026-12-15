# BidMotive Web Deployment

## Local web runtime

Run `setup.cmd` once, then run `run_web.cmd`. The FastAPI API starts on `http://127.0.0.1:8765` and the React application starts on `http://127.0.0.1:5173`.

## Hosted environment variables

Build the frontend with the public API URL:

```text
VITE_API_BASE_URL=https://api.example.com
```

Configure the API with the exact frontend origins allowed to send authenticated requests:

```text
BIDMOTIVE_CORS_ORIGINS=https://app.example.com
```

Multiple origins can be supplied as a comma-separated list. Do not use `*` because authenticated requests use credentials.

## Production readiness

The web app uses manual dimensions and SQLite. Readiness checks the API and database. Scanner storage and extraction workers are archived, not deployment dependencies.

Before offering BidMotive as a multi-instance public SaaS:

- Deploy the API behind HTTPS.
- Replace SQLite with managed PostgreSQL.
- Provide private durable storage for exported job documents.
- Configure secrets, monitoring, backups and alerting.

The optional scanner and desktop launcher are stored in local ZIPs under Keep_Safe_Old_launcher/. They are not needed for web deployment.
