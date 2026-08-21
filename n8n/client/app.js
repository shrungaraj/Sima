const API_URL = window.location.href.split('?')[0].replace(/\/$/, '');

const chatMessages = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const downloadBtn = document.getElementById('download-btn');
const courseFrame = document.getElementById('course-frame');
const backendStatus = document.getElementById('backend-status');

const HISTORY_KEY = 'simaChatHistory';
const COURSE_KEY = 'simaCourseHtml';

function getDefaultCourseHtml() {
  const el = document.getElementById('default-course');
  if (el) return JSON.parse(el.textContent);
  return '<!DOCTYPE html><html><body><h1>Empty course</h1></body></html>';
}

function getCourseHtml() {
  return localStorage.getItem(COURSE_KEY) || getDefaultCourseHtml();
}

function setCourseHtml(html) {
  localStorage.setItem(COURSE_KEY, html);
  courseFrame.srcdoc = html;
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

function setHistory(history) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

function appendMessage(role, content, extraClass = '') {
  const el = document.createElement('div');
  el.className = `message ${role} ${extraClass}`.trim();
  el.textContent = content;
  chatMessages.appendChild(el);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return el;
}

async function sendMessage(message) {
  appendMessage('user', message);

  const loadingEl = appendMessage('assistant', 'Thinking…', 'loading');
  sendBtn.disabled = true;
  chatInput.disabled = true;

  const courseHtml = getCourseHtml();
  const history = getHistory();

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, courseHtml, history }),
    });

    const raw = await response.text();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      loadingEl.remove();
      appendMessage('assistant', 'Invalid response from n8n workflow. Check that POST is routed to the LLM branch.');
      return;
    }

    loadingEl.remove();

    if (!response.ok) {
      appendMessage('assistant', data.error || data.message || 'Something went wrong.');
      return;
    }

    const reply = data.reply || data.message || data.output || 'Done.';
    appendMessage('assistant', reply);

    if (data.courseHtml) {
      setCourseHtml(data.courseHtml);
    }

    const updatedHistory = [...history, { role: 'user', content: message }, { role: 'assistant', content: reply }];
    setHistory(updatedHistory);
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

downloadBtn.addEventListener('click', () => {
  const html = getCourseHtml();
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'edited-course.html';
  a.click();
  URL.revokeObjectURL(url);
});

function init() {
  backendStatus.textContent = 'n8n workflow';
  backendStatus.className = 'status-pill live';

  appendMessage(
    'system',
    'Welcome to Sima. Ask me to edit the HTML course — rename modules, add sections, or rewrite content. Download the final version anytime.'
  );

  setCourseHtml(getCourseHtml());
  chatInput.focus();
}

init();
