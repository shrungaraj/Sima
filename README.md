# Sima

Cursor-style web agent for editing HTML courses through chat — **hosted entirely on n8n**.

Open your n8n **production webhook URL** in a browser to get the chat UI, course preview, and download. No separate Node.js server required.

## n8n-only setup (recommended)

### 1. Import the workflow

1. In n8n, go to **Workflows → Import from File**
2. Import `n8n/workflow-full-app.json`
3. Open the **OpenAI Chat Model** node and connect your credentials (or swap for another LLM)
4. **Activate** the workflow

### 2. Open the web app

Use the **Production URL** from either webhook node (both share path `sima`):

```
https://your-n8n-instance.com/webhook/sima
```

| Request | What happens |
|---|---|
| **GET** `/webhook/sima` | Serves the full Sima web app (chat UI + course preview) |
| **POST** `/webhook/sima` | Chat API — LLM edits the course HTML |

That single URL is your entire application.

### 3. How it works

```mermaid
flowchart LR
  Browser -->|"GET"| N8N["n8n /webhook/sima"]
  N8N -->|"HTML app"| Browser
  Browser -->|"POST chat + course HTML"| N8N
  N8N --> LLM["OpenAI / LLM"]
  LLM --> N8N
  N8N -->|"reply + updated HTML"| Browser
```

- Course HTML and chat history are stored in **browser localStorage** (no server-side session)
- Download is handled client-side as `edited-course.html`

### Rebuild after UI changes

If you edit the app source files, regenerate the workflow:

```bash
node scripts/build-n8n-workflow.js
```

This updates `n8n/sima-standalone.html` and embeds the latest UI into `n8n/workflow-full-app.json`.

---

## Optional: local Node.js server

For local development without n8n, you can still run the Express server:

```bash
npm install
cp .env.example .env
npm start
```

Open http://localhost:3000. Set `N8N_WEBHOOK_URL` to your n8n POST endpoint for LLM edits, or use `MOCK_LLM=true` for basic offline edits.

## Files

| File | Purpose |
|---|---|
| `n8n/workflow-full-app.json` | **Import this** — full app on n8n (GET UI + POST chat) |
| `n8n/workflow-example.json` | API-only workflow (POST chat, no UI) |
| `n8n/sima-standalone.html` | Standalone HTML reference copy |
| `scripts/build-n8n-workflow.js` | Rebuilds workflow from source |
| `server.js` | Optional local Express server |

## POST body (chat)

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

## Response

```json
{
  "reply": "Updated module 2 heading.",
  "courseHtml": "<!DOCTYPE html>...full updated course..."
}
```
