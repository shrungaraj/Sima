const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || '';
const N8N_WEBHOOK_SECRET = process.env.N8N_WEBHOOK_SECRET || '';
const MOCK_LLM = process.env.MOCK_LLM !== 'false';

const DEFAULT_COURSE_PATH = path.join(__dirname, 'course', 'default-course.html');
const defaultCourseHtml = fs.readFileSync(DEFAULT_COURSE_PATH, 'utf8');

/** @type {Map<string, { courseHtml: string, history: Array<{role: string, content: string}> }>} */
const sessions = new Map();

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function getOrCreateSession(sessionId) {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      courseHtml: defaultCourseHtml,
      history: [],
    });
  }
  return sessions.get(sessionId);
}

function extractUpdatedHtml(text, currentHtml) {
  const fenced = text.match(/```html\n([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();

  if (text.includes('<!DOCTYPE html') || text.includes('<html')) {
    const htmlMatch = text.match(/<!DOCTYPE html[\s\S]*<\/html>/i);
    if (htmlMatch) return htmlMatch[0].trim();
  }

  return null;
}

function mockLlmResponse(message, courseHtml, history) {
  const lower = message.toLowerCase();
  let updatedHtml = courseHtml;
  let reply = '';

  const titleMatch = message.match(/(?:rename|change|update|set).*(?:title|course name|heading).*?(?:to|as)\s+["']?([^"'\n]+?)["']?(?:\.|$)/i);
  if (titleMatch) {
    const newTitle = titleMatch[1].trim();
    updatedHtml = updatedHtml.replace(/<title>[\s\S]*?<\/title>/i, `<title>${newTitle}</title>`);
    updatedHtml = updatedHtml.replace(
      /<h1>[\s\S]*?<\/h1>/i,
      `<h1>${newTitle}</h1>`
    );
    reply = `Updated the course title to "${newTitle}".`;
  }

  const moduleTitleMatch = message.match(/(?:rename|change|update|set)\s+module\s+(\d+).*?(?:to|as)\s+["']?([^"'\n]+?)["']?(?:\.|$)/i);
  if (moduleTitleMatch) {
    const moduleNum = moduleTitleMatch[1];
    const newHeading = moduleTitleMatch[2].trim();
    const sectionRegex = new RegExp(
      `(<section id="module-${moduleNum}">\\s*<h2>)[\\s\\S]*?(</h2>)`,
      'i'
    );
    if (sectionRegex.test(updatedHtml)) {
      updatedHtml = updatedHtml.replace(sectionRegex, `$1${newHeading}$2`);
      reply = `Renamed Module ${moduleNum} to "${newHeading}".`;
    } else {
      reply = `Could not find Module ${moduleNum} in the course.`;
    }
  }

  const addModuleMatch = message.match(/add\s+(?:a\s+)?(?:new\s+)?module\s+(?:about|on|for)\s+(.+)/i);
  if (addModuleMatch && !reply) {
    const topic = addModuleMatch[1].replace(/\.$/, '').trim();
    const existingModules = [...updatedHtml.matchAll(/id="module-(\d+)"/g)].map((m) => Number(m[1]));
    const nextModule = existingModules.length ? Math.max(...existingModules) + 1 : 1;
    const section = `
    <section id="module-${nextModule}">
      <h2>Module ${nextModule}: ${topic.charAt(0).toUpperCase() + topic.slice(1)}</h2>
      <p>This module was added by the Sima agent. Expand it with more lessons, examples, and exercises.</p>
    </section>`;
    updatedHtml = updatedHtml.replace('  </main>', `${section}\n  </main>`);
    reply = `Added Module ${nextModule} about "${topic}".`;
  }

  const replaceMatch = message.match(/replace\s+["'](.+?)["']\s+with\s+["'](.+?)["']/i);
  if (replaceMatch && !reply) {
    const [, from, to] = replaceMatch;
    if (updatedHtml.includes(from)) {
      updatedHtml = updatedHtml.replace(from, to);
      reply = `Replaced "${from}" with "${to}" in the course.`;
    } else {
      reply = `Could not find the text "${from}" in the course.`;
    }
  }

  if (!reply) {
    reply = [
      'I can help edit this HTML course. Try requests like:',
      '- Rename the course title to "Advanced JavaScript"',
      '- Change module 2 to "Semantic HTML"',
      '- Add a new module about accessibility',
      '- Replace "Hello, world!" with "Welcome!"',
      '',
      'Connect `N8N_WEBHOOK_URL` for full LLM-powered editing through your n8n workflow.',
    ].join('\n');
  }

  return {
    reply,
    courseHtml: updatedHtml !== courseHtml ? updatedHtml : null,
  };
}

async function callN8nWorkflow(message, courseHtml, history) {
  const headers = { 'Content-Type': 'application/json' };
  if (N8N_WEBHOOK_SECRET) {
    headers['X-Webhook-Secret'] = N8N_WEBHOOK_SECRET;
  }

  const response = await fetch(N8N_WEBHOOK_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message,
      courseHtml,
      history,
      timestamp: new Date().toISOString(),
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`n8n webhook failed (${response.status}): ${body}`);
  }

  const data = await response.json();
  const reply = data.reply || data.message || data.output || 'Update received from n8n.';
  const updatedHtml = data.courseHtml || extractUpdatedHtml(reply, courseHtml);

  return { reply, courseHtml: updatedHtml };
}

async function processChatMessage(message, session) {
  session.history.push({ role: 'user', content: message });

  let result;
  if (N8N_WEBHOOK_URL) {
    result = await callN8nWorkflow(message, session.courseHtml, session.history);
  } else if (MOCK_LLM) {
    result = mockLlmResponse(message, session.courseHtml, session.history);
  } else {
    throw new Error('No LLM backend configured. Set N8N_WEBHOOK_URL or MOCK_LLM=true.');
  }

  if (result.courseHtml) {
    session.courseHtml = result.courseHtml;
  }

  session.history.push({ role: 'assistant', content: result.reply });
  return result;
}

app.post('/api/session', (_req, res) => {
  const sessionId = crypto.randomUUID();
  getOrCreateSession(sessionId);
  res.json({ sessionId });
});

app.get('/api/course', (req, res) => {
  const sessionId = req.query.sessionId;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  const session = getOrCreateSession(String(sessionId));
  res.json({ courseHtml: session.courseHtml });
});

app.put('/api/course', (req, res) => {
  const { sessionId, courseHtml } = req.body;
  if (!sessionId || typeof courseHtml !== 'string') {
    return res.status(400).json({ error: 'sessionId and courseHtml are required' });
  }

  const session = getOrCreateSession(sessionId);
  session.courseHtml = courseHtml;
  res.json({ ok: true });
});

app.get('/api/course/download', (req, res) => {
  const sessionId = req.query.sessionId;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  const session = getOrCreateSession(String(sessionId));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="edited-course.html"');
  res.send(session.courseHtml);
});

app.post('/api/chat', async (req, res) => {
  const { sessionId, message } = req.body;

  if (!sessionId || !message || !String(message).trim()) {
    return res.status(400).json({ error: 'sessionId and message are required' });
  }

  try {
    const session = getOrCreateSession(sessionId);
    const result = await processChatMessage(String(message).trim(), session);

    res.json({
      reply: result.reply,
      courseHtml: session.courseHtml,
      courseUpdated: Boolean(result.courseHtml),
    });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(502).json({ error: error.message || 'Failed to process chat message' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    n8nConfigured: Boolean(N8N_WEBHOOK_URL),
    mockLlm: MOCK_LLM && !N8N_WEBHOOK_URL,
  });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Sima course agent running at http://localhost:${PORT}`);
  console.log(`n8n webhook: ${N8N_WEBHOOK_URL || 'not configured (using mock LLM)'}`);
});
