const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'public/css/styles.css'), 'utf8');
const js = fs.readFileSync(path.join(root, 'n8n/client/app.js'), 'utf8');
const courseHtml = fs.readFileSync(path.join(root, 'course/default-course.html'), 'utf8');

const appShell = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sima — Course Agent</title>
  <style>${css}</style>
</head>
<body>
  <div class="app">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark">S</div>
        <div>
          <div class="brand-title">Sima</div>
          <div class="brand-subtitle">Course editing agent</div>
        </div>
      </div>
      <div class="topbar-actions">
        <span id="backend-status" class="status-pill">Connecting…</span>
        <button id="download-btn" class="btn btn-primary" type="button">Download course</button>
      </div>
    </header>
    <div class="workspace">
      <section class="course-panel">
        <div class="panel-header">
          <h2>Course preview</h2>
          <p>Live HTML course — updates as the agent edits content.</p>
        </div>
        <div class="course-frame-wrap">
          <iframe id="course-frame" title="Course preview" sandbox="allow-same-origin"></iframe>
        </div>
      </section>
      <aside class="chat-panel">
        <div class="panel-header">
          <h2>Agent chat</h2>
          <p>Ask the agent to edit the course. Changes appear in the preview.</p>
        </div>
        <div id="chat-messages" class="chat-messages" aria-live="polite"></div>
        <form id="chat-form" class="chat-form">
          <div class="input-shell">
            <textarea id="chat-input" rows="1" placeholder="Ask Sima to edit the course…" aria-label="Chat message"></textarea>
            <button id="send-btn" class="send-btn" type="submit" aria-label="Send message">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 19V5M5 12l7-7 7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>
          <div class="input-hint">Press Enter to send, Shift+Enter for a new line</div>
        </form>
      </aside>
    </div>
  </div>
  <script id="default-course" type="application/json">${JSON.stringify(courseHtml)}</script>
  <script>${js}</script>
</body>
</html>`;

const standalonePath = path.join(root, 'n8n/sima-standalone.html');
fs.writeFileSync(standalonePath, appShell);

const serveHtmlCode = `const html = ${JSON.stringify(appShell)};
return [{ json: { html } }];`;

const parseCode = [
  "const reply = $input.first().json.output || $input.first().json.text || '';",
  "const match = reply.match(/```html\\n([\\s\\S]*?)```/i);",
  "const courseHtml = match ? match[1].trim() : null;",
  "return [{ json: { reply, courseHtml } }];",
].join('\n');

const workflow = {
  name: 'Sima — Full Web App',
  nodes: [
    {
      parameters: {
        httpMethod: 'GET',
        path: 'sima',
        responseMode: 'responseNode',
        options: {},
      },
      id: 'webhook-get',
      name: 'Webhook GET',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2,
      position: [200, 200],
      webhookId: 'sima-get',
    },
    {
      parameters: {
        httpMethod: 'POST',
        path: 'sima',
        responseMode: 'responseNode',
        options: {},
      },
      id: 'webhook-post',
      name: 'Webhook POST',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2,
      position: [200, 420],
      webhookId: 'sima-post',
    },
    {
      parameters: {
        jsCode: serveHtmlCode,
      },
      id: 'serve-html',
      name: 'Serve Web App HTML',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [480, 200],
    },
    {
      parameters: {
        respondWith: 'text',
        responseBody: '={{ $json.html }}',
        options: {
          responseHeaders: {
            entries: [
              { name: 'Content-Type', value: 'text/html; charset=utf-8' },
            ],
          },
        },
      },
      id: 'respond-html',
      name: 'Respond HTML',
      type: 'n8n-nodes-base.respondToWebhook',
      typeVersion: 1.1,
      position: [760, 200],
    },
    {
      parameters: {
        promptType: 'define',
        text: "=You are Sima, an AI course editor.\n\nThe user wants to edit an HTML course. Read their request and the current course HTML, then respond with:\n1. A concise explanation of what you changed\n2. The full updated HTML course inside a ```html fenced block\n\nRules:\n- Preserve valid HTML structure\n- Only change what the user asked for\n- Keep embedded CSS unless asked to change styling\n- Return the COMPLETE HTML document in the fenced block\n\nUser request:\n{{ $json.body.message }}\n\nConversation history:\n{{ JSON.stringify($json.body.history || []) }}\n\nCurrent course HTML:\n{{ $json.body.courseHtml }}",
        options: {},
      },
      id: 'llm-agent',
      name: 'AI Agent',
      type: '@n8n/n8n-nodes-langchain.agent',
      typeVersion: 1.7,
      position: [480, 420],
    },
    {
      parameters: {
        model: 'gpt-4o-mini',
        options: {},
      },
      id: 'openai-model',
      name: 'OpenAI Chat Model',
      type: '@n8n/n8n-nodes-langchain.lmChatOpenAi',
      typeVersion: 1,
      position: [480, 300],
    },
    {
      parameters: {
        jsCode: parseCode,
      },
      id: 'parse-response',
      name: 'Parse HTML Response',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [760, 420],
    },
    {
      parameters: {
        respondWith: 'json',
        responseBody: '={{ $json }}',
        options: {},
      },
      id: 'respond-json',
      name: 'Respond JSON',
      type: 'n8n-nodes-base.respondToWebhook',
      typeVersion: 1.1,
      position: [1040, 420],
    },
  ],
  connections: {
    'Webhook GET': {
      main: [[{ node: 'Serve Web App HTML', type: 'main', index: 0 }]],
    },
    'Serve Web App HTML': {
      main: [[{ node: 'Respond HTML', type: 'main', index: 0 }]],
    },
    'Webhook POST': {
      main: [[{ node: 'AI Agent', type: 'main', index: 0 }]],
    },
    'OpenAI Chat Model': {
      ai_languageModel: [[{ node: 'AI Agent', type: 'ai_languageModel', index: 0 }]],
    },
    'AI Agent': {
      main: [[{ node: 'Parse HTML Response', type: 'main', index: 0 }]],
    },
    'Parse HTML Response': {
      main: [[{ node: 'Respond JSON', type: 'main', index: 0 }]],
    },
  },
  active: false,
  settings: { executionOrder: 'v1' },
  meta: { templateCredsSetupCompleted: false },
};

const workflowPath = path.join(root, 'n8n/workflow-full-app.json');
fs.writeFileSync(workflowPath, JSON.stringify(workflow, null, 2));

console.log('Built:', standalonePath);
console.log('Built:', workflowPath);
