let sessionId = localStorage.getItem('simaSessionId');

const chatMessages = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const downloadBtn = document.getElementById('download-btn');
const courseFrame = document.getElementById('course-frame');
const backendStatus = document.getElementById('backend-status');

function appendMessage(role, content, extraClass = '') {
  const el = document.createElement('div');
  el.className = `message ${role} ${extraClass}`.trim();
  el.textContent = content;
  chatMessages.appendChild(el);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return el;
}

function setCoursePreview(html) {
  courseFrame.srcdoc = html;
}

async function ensureSession() {
  if (sessionId) return sessionId;

  const response = await fetch('/api/session', { method: 'POST' });
  const data = await response.json();
  sessionId = data.sessionId;
  localStorage.setItem('simaSessionId', sessionId);
  return sessionId;
}

async function loadCourse() {
  await ensureSession();
  const response = await fetch(`/api/course?sessionId=${encodeURIComponent(sessionId)}`);
  const data = await response.json();
  setCoursePreview(data.courseHtml);
}

async function loadHealth() {
  const response = await fetch('/api/health');
  const data = await response.json();

  if (data.n8nConfigured) {
    backendStatus.textContent = 'n8n connected';
    backendStatus.className = 'status-pill live';
  } else if (data.mockLlm) {
    backendStatus.textContent = 'Mock LLM (set N8N_WEBHOOK_URL)';
    backendStatus.className = 'status-pill mock';
  } else {
    backendStatus.textContent = 'No LLM configured';
    backendStatus.className = 'status-pill';
  }
}

async function sendMessage(message) {
  await ensureSession();
  appendMessage('user', message);

  const loadingEl = appendMessage('assistant', 'Thinking…', 'loading');
  sendBtn.disabled = true;
  chatInput.disabled = true;

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, message }),
    });

    const data = await response.json();
    loadingEl.remove();

    if (!response.ok) {
      appendMessage('assistant', data.error || 'Something went wrong.');
      return;
    }

    appendMessage('assistant', data.reply);
    if (data.courseHtml) {
      setCoursePreview(data.courseHtml);
    }
  } catch (error) {
    loadingEl.remove();
    appendMessage('assistant', `Network error: ${error.message}`);
  } finally {
    sendBtn.disabled = false;
    chatInput.disabled = false;
    chatInput.focus();
  }
}

chatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = chatInput.value.trim();
  if (!message) return;

  chatInput.value = '';
  chatInput.style.height = 'auto';
  await sendMessage(message);
});

chatInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 160)}px`;
});

downloadBtn.addEventListener('click', async () => {
  await ensureSession();
  window.location.href = `/api/course/download?sessionId=${encodeURIComponent(sessionId)}`;
});

async function init() {
  appendMessage(
    'system',
    'Welcome to Sima. Ask me to edit the HTML course — rename modules, add sections, or rewrite content. Download the final version anytime.'
  );

  await Promise.all([loadHealth(), loadCourse()]);
  chatInput.focus();
}

init();
