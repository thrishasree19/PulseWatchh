PulseWatch | MERN-Based API Availability and Response-Time Tracker
Project Overview
PulseWatch is a self-hosted application for tracking API availability and response performance, developed with the MERN technology stack (MongoDB, Express.js, React, and Node.js). It allows developers and DevOps professionals to add HTTP/HTTPS services, perform automatic health inspections at scheduled intervals, initiate manual checks, and review uptime statistics, response-time patterns, and detailed monitoring records from a single interface.
Key Capabilities
Monitor Configuration: Add, modify, enable, disable, or remove API monitors. Each monitor supports `GET` or `HEAD` requests, an expected HTTP status code from `100–599`, check frequencies of `1`, `5`, or `15` minutes, and timeout settings between `1000–15000ms`.
Status Overview Dashboard: View total monitor counts and their `UP`, `DOWN`, or `PENDING` states. Filter monitors by status, refresh the display manually, or enable automatic updates every 30 seconds. Individual cards show response latency and the most recent check time.
Manual and Automatic Health Checks:
Run an immediate inspection using Check Now from a monitor card or its detail screen.
A `node-cron` background task runs once per minute and processes eligible active monitors. `Promise.allSettled()` ensures that one failed check does not interrupt the remaining checks.
Response-Time Measurement and Failure Detection: Calculate latency in integer milliseconds with `performance.now()`. The application identifies unavailable endpoints caused by unexpected status codes, request timeouts (`ECONNABORTED` / `ETIMEDOUT`), DNS lookup failures (`ENOTFOUND`), refused connections (`ECONNREFUSED`), and TLS/SSL problems.
Statistics and Historical Records: MongoDB aggregation is used to calculate uptime percentage, mean latency, and the number of checks over the previous 24 hours. Recharts presents latency trends, while a responsive table displays individual check records.
Log Cleanup and Data Removal: Removing a monitor also deletes its related `CheckLog` entries. A MongoDB TTL index automatically removes check records after seven days using `expireAfterSeconds: 604800`.
Input Protection and Operational Logging: Zod validates incoming requests. Centralized fail-closed error handling, Helmet, CORS configuration, and structured JSON audit logs support safer and more consistent application behavior.
Technologies Used
Server Side
Area	Tools and Libraries
Runtime and API framework	Node.js (v18+), Express.js
Database and ODM	MongoDB, Mongoose
HTTP requests and scheduling	Axios, `node-cron`
Validation and protection	Zod, Helmet, CORS, Morgan, Dotenv
Automated testing	Jest, Supertest, `mongodb-memory-server`, Nock
Client Side
Area	Tools and Libraries
UI framework and build tool	React 18, Vite, React Router DOM
CSS and icons	Tailwind CSS, Lucide React
API communication and charts	Axios, Recharts
Application Design
Request Processing and Background Monitoring
```text
React Single-Page Application
(Vite + Tailwind CSS + Recharts)
              |
              v
       Axios REST Client
           (/api/*)
              |
              v
     Express API Application
 (Helmet, CORS, Zod, Error Middleware)
              |
       +------+------+
       |             |
       v             v
  Controllers    Ping Service
       |       (Axios + performance.now
       v        + Error Classification)
    MongoDB            ^
 (Monitor and          |
  CheckLog)       node-cron Scheduler
                  (Runs every minute)
                        |
                 Promise.allSettled()
                 for due active monitors
```
Server Startup and Application Separation
`server/src/app.js`: Sets up Express middleware, API routes, and error-handling logic. It exports the configured application without opening a network port or launching scheduled jobs. This separation supports isolated integration testing with Supertest.
`server/src/server.js`: Reads environment configuration, establishes the MongoDB connection, starts the HTTP server, initializes `scheduler.js`, and performs graceful shutdown when it receives `SIGINT` or `SIGTERM`.
Directory Layout
```text
.
├── server/
│   ├── src/
│   │   ├── config/db.js
│   │   ├── controllers/monitorController.js
│   │   ├── middleware/
│   │   │   ├── errorHandler.js
│   │   │   └── validate.js
│   │   ├── models/
│   │   │   ├── CheckLog.js
│   │   │   └── Monitor.js
│   │   ├── routes/monitorRoutes.js
│   │   ├── services/
│   │   │   ├── pingService.js
│   │   │   └── scheduler.js
│   │   ├── validators/monitorValidator.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   ├── monitorRoutes.test.js
│   │   └── pingService.test.js
│   ├── .env.example
│   ├── jest.config.js
│   └── package.json
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   ├── CheckHistoryTable.jsx
│   │   │   ├── LatencyChart.jsx
│   │   │   ├── MonitorCard.jsx
│   │   │   ├── MonitorFormModal.jsx
│   │   │   └── SummaryBar.jsx
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx
│   │   │   └── MonitorDetail.jsx
│   │   ├── services/api.js
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── package.json
├── .gitignore
└── README.md
```
Installation and Execution
Requirements
Before starting, ensure that the following are available:
Node.js version 18 or later
npm version 9 or later
MongoDB running locally or a MongoDB Atlas connection URI
> MongoDB is not needed for the automated Jest test suite because it uses `mongodb-memory-server`.
Step 1: Prepare Environment Settings
Create the backend environment file from the provided example:
```bash
cp server/.env.example server/.env
```
Add the following values to `server/.env`:
```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/pulsewatch
CLIENT_URL=http://localhost:5173
NODE_ENV=development
```
Next, create the frontend environment file:
```bash
cp client/.env.example client/.env
```
Set the API address in `client/.env`:
```env
VITE_API_URL=http://localhost:5000/api
```
Step 2: Download Project Dependencies
Install the packages for both application layers:
```bash
cd server && npm install
cd ../client && npm install
```
Step 3: Launch the Application
Run the backend service and its scheduled monitoring task:
```bash
cd server
npm run dev
```
Open another terminal window and start the React development server:
```bash
cd client
npm run dev
```
Once both services are running, visit:
```text
http://localhost:5173
```
Step 4: Execute Tests and Create a Production Build
To run backend unit and integration tests using the in-memory MongoDB instance and Nock:
```bash
cd server
npm test
```
To compile the frontend for production:
```bash
cd client
npm run build
```
REST API Guide
Every API operation follows a common JSON response structure.
Successful response:
```json
{
  "success": true,
  "data": {}
}
```
Error response:
```json
{
  "success": false,
  "error": {
    "message": "...",
    "details": []
  }
}
```
Available Routes
HTTP Method	Route	Purpose	Input / Parameters	Successful Result
`GET`	`/api/health`	Check API and database availability	None	`200` with `status: "ok"` and `dbState: "connected"`
`GET`	`/api/monitors`	Retrieve monitors and summary totals	Optional `?status=UP|DOWN|PENDING`	`200` with `summary` and `monitors`
`POST`	`/api/monitors`	Register a monitor	`{ name, url, method?, expectedStatus?, intervalMinutes?, timeoutMs?, isActive? }`	`201` with the created monitor
`GET`	`/api/monitors/:id`	Read monitor details and 24-hour metrics	Monitor ObjectId	`200` with `monitor` and `stats24h`
`PATCH`	`/api/monitors/:id`	Change monitor settings or active state	Partial monitor fields	`200` with the updated monitor
`DELETE`	`/api/monitors/:id`	Remove a monitor and its associated logs	Monitor ObjectId	`200` with `deletedId`
`POST`	`/api/monitors/:id/check`	Start an immediate health check	Monitor ObjectId	`200` with `monitor` and `log`
`GET`	`/api/monitors/:id/logs`	Retrieve recent check records, newest first	Optional `?limit=50` (`1–200`)	`200` with `logs[]`
Current Constraints
Scheduler Runs Within One Server Process: The `node-cron` task is initialized inside `server.js`. If multiple backend instances run at the same time without a distributed locking mechanism, the same scheduled checks may be executed more than once.
Authentication Is Not Included: PulseWatch is intended for a self-hosted, single-tenant setup. Authentication or API-key protection should be introduced before making it publicly accessible.
Outbound URL / SSRF Risk: Monitor targets can use valid HTTP or HTTPS URLs. Shared or multi-tenant deployments should prevent requests to private and loopback address ranges, including `127.0.0.1`, `169.254.169.254`, and RFC 1918 ranges.
Seven-Day History Window: MongoDB automatically expires `CheckLog` documents after `604800` seconds. Keeping longer-term reports would require a separate periodic aggregation or rollup process.
AI-Assisted Development Notes (Code0)
While building PulseWatch, I used the Code0 (CodeZero) VS Code extension, including its Code Graph, Feature Mapping, and Planned Mode chat features. These tools helped me inspect relationships between modules, review implementation paths, and identify edge cases across the frontend and backend.
1. Aligning Database Schema and Request Validation
Files involved: `Monitor.js`, `monitorValidator.js`, and `monitorController.js`
Objective: Keep Mongoose field constraints consistent with the Zod rules applied to monitor creation and updates.
Use of Code0: The Code Graph helped trace dependencies between the schema, validator, and controller. Planned Mode was used to review rules for `intervalMinutes` (`1`, `5`, `15`), `timeoutMs` (`1000–15000`), and HTTP/HTTPS URL formats.
Independent checks: Tested `POST /api/monitors` and `PATCH /api/monitors/:id` with an unsupported `ftp://` URL, invalid timeout values, and missing mandatory fields. Supertest and manual API requests were used to verify structured `400 Bad Request` responses.
Result: Validation behavior was brought into alignment between the request layer and database schema, so only permitted HTTP/HTTPS monitor URLs can be stored.
2. Handling Ping Failures and Request Timeouts
File involved: `pingService.js`
Objective: Record unexpected HTTP responses, timeouts, and DNS or network errors as `DOWN` checks without creating unhandled promise rejections.
Use of Code0: Planned Mode supported refinement of error handling for `ECONNABORTED`, `ENOTFOUND`, and `ECONNREFUSED`. Axios was configured with `validateStatus: () => true`, allowing 4xx and 5xx responses to be compared with `expectedStatus` rather than immediately entering the `catch` block.
Independent checks: Ran `pingService.test.js` with Nock scenarios for `200 OK`, `500 Internal Server Error`, timeout behavior, and network failures. Verified the resulting `statusCode`, `latencyMs`, and `errorMessage` values.
Result: The ping service records failure categories and latency information consistently while keeping the cron scheduler operational.
3. Verifying 24-Hour Metrics and Dashboard Updates
Files involved: `monitorController.js` and `MonitorDetail.jsx`
Objective: Follow the calculation and display of 24-hour uptime percentage and average latency, from MongoDB aggregation through to the React detail page and chart.
Use of Code0: Feature Mapping was used to follow `GET /api/monitors/:id` and `POST /api/monitors/:id/check` through the backend controller and frontend components. This review highlighted a case where a new monitor with no check records could produce `NaN` or chart rendering issues.
Independent checks: Compared calculated uptime and average latency with the underlying `CheckLog` documents in MongoDB. Also checked in the browser that selecting Check Now refreshes the status badge, metrics, and Recharts visualization without a full page reload.
Result: Safe fallback behavior was added for `PENDING` monitors without logs, and the interface reflects manual check results smoothly.
4. Creating Repeatable API Integration Tests
File involved: `monitorRoutes.test.js`
Objective: Cover CRUD actions, invalid input, manual health checks, and related-log deletion with a dependable test suite that can run offline.
Use of Code0: Code0 helped organize the Jest test setup around `mongodb-memory-server` and Nock. The separation of `app.js` from `server.js` was reviewed to ensure tests could import the Express app without starting the HTTP listener or background scheduler.
Independent checks: Ran `npm test` locally. Verified cases including `400` responses for malformed ObjectIds, `404` responses for missing monitors, and deletion of all associated `CheckLog` documents when a monitor is removed.
Result: The automated test suite passed without requiring an external database or live network requests.
---
PulseWatch brings API availability checks, response-time tracking, monitoring history, and operational insights together in one MERN-based dashboard.