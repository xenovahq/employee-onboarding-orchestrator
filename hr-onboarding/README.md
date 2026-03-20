# HR Onboarding Orchestrator

> **8 hours of admin per hire → 20 minutes.**
> Every new hire generates an instant checklist, fires notification emails, and
> gives the hire a personal portal to track their own progress — all from a
> single form submission.

---

## Problem Statement

Traditional employee onboarding is a manual, error-prone process:

| Before                                      | After (this system)                        |
|---------------------------------------------|--------------------------------------------|
| HR manually tracks tasks in spreadsheets    | Auto-generated 8-task checklist per hire   |
| Welcome emails drafted and sent by hand     | Welcome + manager notification sent on submit |
| No visibility into hire-side progress       | Hire gets a personal portal with live checklist |
| Reminders sent manually or forgotten        | `/hr/send-reminders` endpoint dispatches reminders in bulk |
| ~8 hours of admin effort per onboarding     | ~20 minutes: fill the form, done           |

---

## Architecture

```
hr-onboarding/
├── server.js          — Express app, port 3003
├── database.js        — SQLite (better-sqlite3), schema + query helpers
├── email.js           — Resend SDK wrapper (test/log mode if no API key)
├── routes/
│   ├── hr.js          — All /hr/* routes (form, dashboard, detail, reminders)
│   └── onboarding.js  — /onboarding/:token (hire portal + task completion API)
├── onboarding.db      — SQLite file (auto-created on first run)
└── package.json
```

### Data model

**`hires`** — one row per onboarding
`id · name · email · role · department · start_date · manager_name · manager_email · token (UUID) · created_at`

**`tasks`** — 8 rows per hire, auto-generated from a hardcoded template
`id · hire_id · title · assigned_to · due_date · status · completed_by · completed_at`

### Request flow

```
POST /hr/submit
  └─ createOnboarding() (SQLite transaction)
      ├─ INSERT hire row
      └─ INSERT 8 task rows (due dates relative to start_date)
  └─ sendWelcomeEmail()       (fire-and-forget)
  └─ sendManagerNotification() (fire-and-forget)
  └─ redirect → /hr/dashboard

GET /onboarding/:token
  └─ render hire portal (server-side HTML)

POST /onboarding/:token/complete/:taskId
  └─ UPDATE task status → 'complete'
  └─ return JSON { ok, complete, pct }
```

---

## Setup

**Requirements:** Node.js 18+

```bash
# 1. Install dependencies
cd hr-onboarding
npm install

# 2. (Optional) Set Resend API key for real email delivery
#    Without it, email payloads are logged to stdout — perfect for testing.
export RESEND_API_KEY=re_your_key_here

# 3. Start
node server.js
```

Open **http://localhost:3003** — you'll be redirected to the HR portal.

---

## Routes

| Method | Path | Description |
|--------|------|-------------|
| `GET`  | `/hr` | New hire form |
| `POST` | `/hr/submit` | Create onboarding + send emails |
| `GET`  | `/hr/dashboard` | All active onboardings |
| `GET`  | `/hr/onboarding/:id` | Detail: full task list + completion history |
| `GET`  | `/hr/send-reminders` | Dispatch reminders for overdue tasks |
| `GET`  | `/onboarding/:token` | Hire's personal onboarding portal |
| `POST` | `/onboarding/:token/complete/:taskId` | Mark a task complete (JSON API) |

---

## Checklist tasks

| Day | Task | Assigned To |
|-----|------|-------------|
| 0 | IT setup request | IT |
| 0 | System access provisioned | IT |
| 1 | Welcome email sent | HR |
| 1 | Handbook sign-off | Hire |
| 1 | 1:1 with manager scheduled | Manager |
| 3 | Benefits enrollment | Hire |
| 5 | Security training completed | Hire |
| 14 | 30-day goal document submitted | Hire |

Due dates are calculated as `start_date + N days` at the time the onboarding is created.

---

## Reminder endpoint

`GET /hr/send-reminders` simulates what would be a scheduled cron job in production.

```
# Production equivalent:
0 9 * * * curl -s http://localhost:3003/hr/send-reminders
```

The endpoint:
1. Queries all tasks where `due_date < today` AND `status != 'complete'`
2. Groups overdue tasks by hire
3. Logs (or sends via Resend) one summary email per affected hire
4. Returns an HTML summary page of what was dispatched

Without `RESEND_API_KEY`, all email payloads are printed to the Node.js console — no real emails are sent.

---

## Design tokens

| Token | Value | Used for |
|-------|-------|----------|
| Navy | `#1B3C53` | HR portal header, hire portal hero |
| Ember | `#FF6233` | Accents, CTAs, progress bar |
| Background | `#f5f5f5` | HR portal page background |
| Fonts | Neue Machina + Montserrat | Headings + body |

Task status badges: `not-started` (gray) · `in-progress` (blue) · `complete` (green) · `overdue` (red)
