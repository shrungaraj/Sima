# Sima

Cursor-style web agent for editing HTML courses through chat. The backend forwards messages to an **n8n workflow** that calls your LLM, returns updated course HTML, and lets users download the final result.

## Features

- Split UI: live course preview + agent chat panel
- Session-based course editing with in-memory state
- n8n webhook integration for LLM-powered edits
- Built-in mock LLM for local development without n8n
- One-click download of the edited HTML course

## Quick start

```bash
npm install
cp .env.example .env
npm start
```

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

| Variable | Description |
|---|---|
| `PORT` | Server port (default `3000`) |
| `N8N_WEBHOOK_URL` | Production n8n webhook URL |
| `N8N_WEBHOOK_SECRET` | Optional secret sent as `X-Webhook-Secret` |
| `MOCK_LLM` | Use local mock editor when no n8n URL is set (default `true`) |

## n8n workflow contract

`POST` your webhook with:

```json
{
  "message": "Rename module 2 to Semantic HTML",
  "courseHtml": "<!DOCTYPE html>...",
  "history": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ]
}
```

Respond with:

```json
{
  "reply": "Updated module 2 heading.",
  "courseHtml": "<!DOCTYPE html>...full updated course..."
}
```

Import `n8n/workflow-example.json` as a starting point, connect your OpenAI (or other) credentials, activate the workflow, then set `N8N_WEBHOOK_URL` to the production webhook URL.

## Mock mode examples

Without n8n configured, try chat prompts like:

- `Rename the course title to Advanced JavaScript`
- `Change module 2 to Semantic HTML`
- `Add a new module about accessibility`
- `Replace "Hello, world!" with "Welcome!"`

## API

- `POST /api/session` — create a session
- `GET /api/course?sessionId=...` — fetch current course HTML
- `PUT /api/course` — manually set course HTML
- `POST /api/chat` — send an edit request
- `GET /api/course/download?sessionId=...` — download edited course
- `GET /api/health` — backend status
