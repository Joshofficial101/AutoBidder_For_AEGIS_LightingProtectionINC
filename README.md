# BidMotive

Run **setup.cmd** once with Python 3.10+ and Node.js LTS installed, then open **run_web.cmd**. The website runs at http://127.0.0.1:5173 and the API at http://127.0.0.1:8765.

## Where to make changes

| Task | Location |
| --- | --- |
| Navigation, session and screen switching | web_app/src/App.tsx |
| Login, dashboard, bidding, jobs, job files, settings, calendar and reports | web_app/src/screens/ (one file per screen) |
| Shared preferences, session, dates and downloads | web_app/src/shared/ |
| Browser API requests and types | web_app/src/api/ |
| Request handlers and application services | api_local/app/routers/ and api_local/app/services/ |
| Import prices → calculate quantities → price a bid | src/adapters/excel_loader.py → src/compliance/ → src/calculator/bid_calc.py |
| PDF and Excel output | src/exporters/ |
| Database, backups and migrations | src/database/ |
| Checks and operational scripts | tests/ and tools/ |

The web app uses uploaded prices and manual dimensions. The scanner and desktop launcher are archived, not installed. See [archive notes](Keep_Safe_Old_launcher/README.md). Older design notes in docs describe past versions; see [deployment](docs/WEB_DEPLOYMENT.md) for current setup.

## Local files

Keep data/, src/database/app.db and its backups. Do not share live data or local archives. The .venv and web_app/node_modules directories contain installed dependencies, not application source.

## Verify

Run the two verify scripts listed in .github/workflows/verify.yml with the project Python environment. Run npm run build inside web_app. Interactive API docs: http://127.0.0.1:8765/api/v1/docs.
