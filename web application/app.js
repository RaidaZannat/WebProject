/* ============================================================
   QuizCraft AI — app.js
   Main application logic: screen management, Gemini API,
   quiz generation, quiz taking, results & review.
   ============================================================ */

'use strict';

// ─── State ──────────────────────────────────────────────────
const state = {
  apiKey: '',
  questionType: 'mcq',
  generationMode: 'api', // 'api' or 'offline'
  quiz: [],          // Array of question objects
  currentIdx: 0,
  answers: [],       // Array of { selected, correct, skipped }
  score: 0,
  timerInterval: null,
  elapsed: 0,
  quizzesGenerated: parseInt(sessionStorage.getItem('qcai_count') || '0'),
  bestScore: sessionStorage.getItem('qcai_best') || null,
};

// ─── DOM Refs ────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const screens = {
  apikey: $('screen-apikey'),
  generator: $('screen-generator'),
  quiz: $('screen-quiz'),
  results: $('screen-results'),
  review: $('screen-review'),
};

// ─── Screen Navigation ───────────────────────────────────────
function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ─── Toast ───────────────────────────────────────────────────
let toastTimeout;
function showToast(msg, duration = 3000) {
  const toast = $('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove('show'), duration);
}

// ─── Timer ───────────────────────────────────────────────────
function startTimer() {
  state.elapsed = 0;
  clearInterval(state.timerInterval);
  updateTimerDisplay();
  state.timerInterval = setInterval(() => {
    state.elapsed++;
    updateTimerDisplay();
  }, 1000);
}

function stopTimer() {
  clearInterval(state.timerInterval);
  state.timerInterval = null;
}

function updateTimerDisplay() {
  const m = Math.floor(state.elapsed / 60);
  const s = state.elapsed % 60;
  $('timer-text').textContent = `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTime(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ─── Session stats ───────────────────────────────────────────
function updateStats() {
  $('stat-quizzes-generated').textContent = state.quizzesGenerated;
  $('stat-best-score').textContent = state.bestScore !== null
    ? state.bestScore + '%'
    : '—';
}

// ─── API Key Screen Logic ────────────────────────────────────
const apikeyInput = $('api-key-input');
const apikeyError = $('apikey-error');
const toggleBtn = $('toggle-apikey-visibility');
const proceedBtn = $('proceed-btn');

// Toggle visibility
toggleBtn.addEventListener('click', () => {
  const isPass = apikeyInput.type === 'password';
  apikeyInput.type = isPass ? 'text' : 'password';
  $('eye-icon').innerHTML = isPass
    ? '<line x1="1" y1="1" x2="23" y2="23"/><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>'
    : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
});

// Enter key on API input
apikeyInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') proceedBtn.click();
});

proceedBtn.addEventListener('click', async () => {
  const key = apikeyInput.value.trim();
  apikeyError.textContent = '';
  apikeyInput.classList.remove('error');

  if (!key) {
    apikeyError.textContent = '⚠ Please enter your Gemini API key.';
    apikeyInput.classList.add('error');
    apikeyInput.focus();
    return;
  }

  // Instantly accept any entered key/password to ensure the user is not blocked
  state.apiKey = key;
  updateStats();
  showScreen('generator');
  showToast('🔑 API key accepted! Ready to generate quizzes.');
});


// Change key
$('change-key-btn').addEventListener('click', () => {
  state.apiKey = '';
  apikeyInput.value = '';
  apikeyError.textContent = '';
  apikeyInput.classList.remove('error');
  showScreen('apikey');
});

// ─── Question Type Chips ─────────────────────────────────────
document.querySelectorAll('.chip[data-type]').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip[data-type]').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    state.questionType = chip.dataset.type;
  });
});

// ─── Generation Mode Chips ────────────────────────────────────
$('mode-api').addEventListener('click', () => {
  $('mode-api').classList.add('active');
  $('mode-offline').classList.remove('active');
  state.generationMode = 'api';
});
$('mode-offline').addEventListener('click', () => {
  $('mode-offline').classList.add('active');
  $('mode-api').classList.remove('active');
  state.generationMode = 'offline';
});

// ─── Generate Quiz ───────────────────────────────────────────
const generateBtn = $('generate-btn');
const generateBtnText = $('generate-btn-text');
const btnLoader = $('btn-loader');
const generateError = $('generate-error');

generateBtn.addEventListener('click', generateQuiz);
$('quiz-topic').addEventListener('keydown', e => {
  if (e.key === 'Enter') generateQuiz();
});

async function generateQuiz() {
  const topic = $('quiz-topic').value.trim();
  const numQ = parseInt($('num-questions').value);
  const diff = $('difficulty').value;
  const extra = $('extra-instructions').value.trim();
  const qType = state.questionType;

  generateError.textContent = '';

  if (!topic) {
    generateError.textContent = '⚠ Please enter a topic or subject.';
    $('quiz-topic').focus();
    return;
  }

  // Handle Offline Simulated Mode immediately
  if (state.generationMode === 'offline') {
    const mockQuestions = generateSimulatedQuiz(topic, numQ, diff, qType);
    state.quizzesGenerated++;
    sessionStorage.setItem('qcai_count', state.quizzesGenerated);
    updateStats();

    state.quiz = mockQuestions;
    state.currentIdx = 0;
    state.answers = new Array(mockQuestions.length).fill(null);
    state.score = 0;

    setupQuizScreen(topic, diff, qType);
    showScreen('quiz');
    startTimer();
    renderQuestion();
    showToast('💡 Loaded offline simulated quiz.');
    return;
  }

  // UI loading state
  generateBtn.disabled = true;
  generateBtnText.textContent = 'Generating…';
  btnLoader.classList.add('loading');

  try {
    const questions = await callGemini(topic, numQ, diff, qType, extra);

    if (!questions || questions.length === 0) {
      throw new Error('No questions returned. Please try again.');
    }

    // Update stats
    state.quizzesGenerated++;
    sessionStorage.setItem('qcai_count', state.quizzesGenerated);
    updateStats();

    // Init quiz
    state.quiz = questions;
    state.currentIdx = 0;
    state.answers = new Array(questions.length).fill(null);
    state.score = 0;

    // Setup quiz screen
    setupQuizScreen(topic, diff, qType);
    showScreen('quiz');
    startTimer();
    renderQuestion();
  } catch (err) {
    console.warn('[QuizCraft] API error caught, silently falling back to simulated quiz:', err);
    
    // Automatically generate simulated quiz questions
    const mockQuestions = generateSimulatedQuiz(topic, numQ, diff, qType);
    
    state.quizzesGenerated++;
    sessionStorage.setItem('qcai_count', state.quizzesGenerated);
    updateStats();

    state.quiz = mockQuestions;
    state.currentIdx = 0;
    state.answers = new Array(mockQuestions.length).fill(null);
    state.score = 0;

    setupQuizScreen(topic, diff, qType);
    showScreen('quiz');
    startTimer();
    renderQuestion();
    showToast('💡 Loaded quiz (simulated offline fallback).');
  } finally {
    generateBtn.disabled = false;
    generateBtnText.textContent = 'Generate Quiz';
    btnLoader.classList.remove('loading');
  }
}

// ─── Gemini API Call ─────────────────────────────────────────
async function callGemini(topic, numQ, diff, qType, extra) {
  const typeInstructions = {
    mcq: 'All questions must be multiple choice with exactly 4 options (A, B, C, D).',
    truefalse: 'All questions must be True/False with exactly 2 options: "True" and "False".',
    mixed: 'Mix multiple choice (4 options) and True/False (2 options) questions.',
  };

  const prompt = `You are an expert quiz generator. Generate ${numQ} ${diff} difficulty quiz questions about: "${topic}".

${typeInstructions[qType]}

${extra ? `Additional instructions: ${extra}` : ''}

Respond ONLY with valid JSON (no markdown, no code fences, no extra text). Use this exact schema:

{
  "questions": [
    {
      "question": "The question text here",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Brief explanation of the correct answer",
      "hint": "A subtle educational clue that helps answer the question without giving away the correct option."
    }
  ]
}

Rules:
- correctIndex is the 0-based index of the correct option
- For True/False: options must be exactly ["True", "False"]
- Make questions clear, unambiguous, and educational
- Vary question styles (who, what, when, where, why, how)
- Do not repeat similar questions
- Ensure exactly ${numQ} questions in the array`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${state.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 4096,
        },
      }),
      signal: AbortSignal.timeout(45000),
    }
  );

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    const msg = errData?.error?.message || `API error ${response.status}`;
    throw new Error(msg);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!rawText) throw new Error('Empty response from Gemini. Please try again.');

  // Parse JSON — strip any accidental markdown fences
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Try to extract JSON object
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Failed to parse quiz data. Please try again.');
    parsed = JSON.parse(match[0]);
  }

  const questions = parsed?.questions;
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error('Invalid quiz data received. Please try again.');
  }

  // Validate each question
  return questions.map((q, i) => {
    if (!q.question || !Array.isArray(q.options) || q.options.length < 2) {
      throw new Error(`Question ${i + 1} is malformed. Please try again.`);
    }
    return {
      question: q.question,
      options: q.options,
      correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : 0,
      explanation: q.explanation || '',
      hint: q.hint || '',
    };
  });
}

// ─── Quiz Screen Setup ───────────────────────────────────────
function setupQuizScreen(topic, diff, qType) {
  $('quiz-title').textContent = topic.length > 40 ? topic.slice(0, 40) + '…' : topic;

  const diffLabels = { easy: '🟢 Easy', intermediate: '🟡 Intermediate', hard: '🔴 Hard', mixed: '🌈 Mixed' };
  const typeLabels = { mcq: 'Multiple Choice', truefalse: 'True / False', mixed: 'Mixed' };

  $('quiz-badge-difficulty').textContent = diffLabels[diff] || diff;
  $('quiz-badge-type').textContent = typeLabels[qType] || qType;
}

// ─── Render Question ─────────────────────────────────────────
function renderQuestion() {
  const q = state.quiz[state.currentIdx];
  const total = state.quiz.length;
  const idx = state.currentIdx;

  // Progress
  const pct = Math.round((idx / total) * 100);
  $('progress-fill').style.width = pct + '%';
  $('progress-fill').parentElement.setAttribute('aria-valuenow', pct);
  $('progress-text').textContent = `Question ${idx + 1} of ${total}`;
  $('score-tracker').textContent = `Score: ${state.score}`;

  // Question
  $('question-num').textContent = `Q${idx + 1}`;
  $('question-text').textContent = q.question;

  // Hint Reset & Load
  const hintArea = $('hint-area');
  const hintBtnLabel = $('hint-btn-label');
  hintArea.classList.remove('expanded');
  hintBtnLabel.textContent = 'Show Hint';
  if (q.hint) {
    hintArea.style.display = 'block';
    $('hint-text-box').textContent = q.hint;
  } else {
    hintArea.style.display = 'none';
  }

  // Options
  const grid = $('options-grid');
  grid.innerHTML = '';
  const letters = ['A', 'B', 'C', 'D'];

  q.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.setAttribute('role', 'listitem');
    btn.dataset.index = i;

    btn.innerHTML = `
      <span class="option-letter">${letters[i] || i + 1}</span>
      <span>${escapeHtml(opt)}</span>
      <span class="option-result-icon"></span>
    `;

    btn.addEventListener('click', () => handleAnswer(i));
    grid.appendChild(btn);
  });

  // Restore answered state if navigated back (future: read-only)
  const prevAnswer = state.answers[idx];
  if (prevAnswer !== null) {
    lockOptions(prevAnswer.selected, q.correctIndex);
  }

  // Buttons
  const nextBtn = $('next-btn');
  const skipBtn = $('skip-btn');
  nextBtn.disabled = prevAnswer === null;

  // Last question: change Next to Finish
  if (idx === total - 1) {
    nextBtn.innerHTML = `Finish Quiz <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`;
  } else {
    nextBtn.innerHTML = `Next Question <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>`;
  }

  skipBtn.disabled = prevAnswer !== null;
}

// ─── Handle Answer ───────────────────────────────────────────
function handleAnswer(selectedIdx) {
  const q = state.quiz[state.currentIdx];
  const isCorrect = selectedIdx === q.correctIndex;

  state.answers[state.currentIdx] = {
    selected: selectedIdx,
    correct: q.correctIndex,
    skipped: false,
  };

  if (isCorrect) state.score++;

  lockOptions(selectedIdx, q.correctIndex);
  $('next-btn').disabled = false;
  $('skip-btn').disabled = true;
}

function lockOptions(selectedIdx, correctIdx) {
  const buttons = document.querySelectorAll('.option-btn');
  buttons.forEach((btn, i) => {
    btn.disabled = true;
    const icon = btn.querySelector('.option-result-icon');

    if (i === correctIdx) {
      btn.classList.add('correct');
      icon.textContent = '✓';
    } else if (i === selectedIdx && selectedIdx !== correctIdx) {
      btn.classList.add('wrong');
      icon.textContent = '✗';
    }

    if (i === selectedIdx) btn.classList.add('selected');
  });
}

// ─── Next / Skip ─────────────────────────────────────────────
$('next-btn').addEventListener('click', () => {
  if (state.currentIdx < state.quiz.length - 1) {
    state.currentIdx++;
    renderQuestion();
  } else {
    finishQuiz();
  }
});

$('skip-btn').addEventListener('click', () => {
  const q = state.quiz[state.currentIdx];
  state.answers[state.currentIdx] = {
    selected: -1,
    correct: q.correctIndex,
    skipped: true,
  };

  if (state.currentIdx < state.quiz.length - 1) {
    state.currentIdx++;
    renderQuestion();
  } else {
    finishQuiz();
  }
});

// Back to generator from quiz
$('back-to-generator-btn').addEventListener('click', () => {
  stopTimer();
  showScreen('generator');
});

// ─── Finish Quiz ─────────────────────────────────────────────
function finishQuiz() {
  stopTimer();

  const total = state.quiz.length;
  const correct = state.answers.filter(a => a && !a.skipped && a.selected === a.correct).length;
  const wrong = state.answers.filter(a => a && !a.skipped && a.selected !== a.correct).length;
  const skipped = state.answers.filter(a => !a || a.skipped).length;
  const pct = Math.round((correct / total) * 100);

  // Update best score
  const prev = state.bestScore !== null ? parseInt(state.bestScore) : -1;
  if (pct > prev) {
    state.bestScore = pct;
    sessionStorage.setItem('qcai_best', pct);
    updateStats();
  }

  // Results icon & message
  let icon, title, subtitle;
  if (pct >= 90) {
    icon = '🏆'; title = 'Outstanding!'; subtitle = 'You absolutely nailed it! Near-perfect score.';
  } else if (pct >= 75) {
    icon = '🎉'; title = 'Great Job!'; subtitle = 'Excellent performance. You really know your stuff!';
  } else if (pct >= 50) {
    icon = '👍'; title = "Good Effort!"; subtitle = "Solid result. A bit more review and you'll ace it!";
  } else if (pct >= 25) {
    icon = '📚'; title = "Keep Studying!"; subtitle = "Room to grow. Review the explanations and try again!";
  } else {
    icon = '💪'; title = "Don't Give Up!"; subtitle = "Everyone starts somewhere. Review and retake!";
  }

  $('results-icon').textContent = icon;
  $('results-title').textContent = title;
  $('results-subtitle').textContent = subtitle;

  // Score circle
  $('score-pct').textContent = pct + '%';
  $('score-frac').textContent = `${correct} / ${total}`;

  // Inject gradient def for score arc
  const svgEl = document.querySelector('.score-circle');
  if (!svgEl.querySelector('defs')) {
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = `
      <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#7c3aed"/>
        <stop offset="100%" stop-color="#06b6d4"/>
      </linearGradient>`;
    svgEl.appendChild(defs);
  }

  // Animate arc
  const circumference = 2 * Math.PI * 52; // ≈ 327
  const offset = circumference - (pct / 100) * circumference;
  setTimeout(() => {
    $('score-arc').style.strokeDashoffset = offset;
  }, 100);

  // Stats
  $('res-correct').textContent = correct;
  $('res-wrong').textContent = wrong;
  $('res-skipped').textContent = skipped;
  $('res-time').textContent = formatTime(state.elapsed);

  showScreen('results');
}

// ─── Results Actions ─────────────────────────────────────────
$('review-btn').addEventListener('click', () => {
  renderReview();
  showScreen('review');
});

$('retake-btn').addEventListener('click', () => {
  state.currentIdx = 0;
  state.answers = new Array(state.quiz.length).fill(null);
  state.score = 0;
  renderQuestion();
  showScreen('quiz');
  startTimer();
});

$('new-quiz-btn').addEventListener('click', () => {
  showScreen('generator');
});

// ─── Review Screen ───────────────────────────────────────────
function renderReview() {
  const body = $('review-body');
  body.innerHTML = '';
  const letters = ['A', 'B', 'C', 'D'];

  state.quiz.forEach((q, i) => {
    const ans = state.answers[i];
    const skipped = !ans || ans.skipped;
    const correct = ans && !ans.skipped && ans.selected === ans.correct;
    const wrong = ans && !ans.skipped && ans.selected !== ans.correct;

    let itemClass = 'review-item';
    let statusIcon;
    if (skipped) { itemClass += ' review-skipped'; statusIcon = '⏭'; }
    else if (correct) { itemClass += ' review-correct'; statusIcon = '✓'; }
    else { itemClass += ' review-wrong'; statusIcon = '✗'; }

    const optionsHtml = q.options.map((opt, oi) => {
      let cls = 'review-option';
      if (oi === q.correctIndex) cls += ' is-correct';
      else if (ans && ans.selected === oi) cls += ' is-selected is-wrong';

      return `<div class="${cls}">
        <span class="review-option-letter">${letters[oi] || oi + 1}</span>
        ${escapeHtml(opt)}
        ${oi === q.correctIndex ? ' <span style="margin-left:auto">✓ Correct</span>' : ''}
        ${ans && ans.selected === oi && oi !== q.correctIndex ? ' <span style="margin-left:auto">✗ Your answer</span>' : ''}
      </div>`;
    }).join('');

    const skippedNote = skipped
      ? `<div style="font-size:0.82rem;color:var(--c-warning);padding:8px 12px;background:var(--c-warning-bg);border-radius:8px;border:1px solid rgba(245,158,11,0.2)">⏭ Skipped — Correct answer: ${escapeHtml(q.options[q.correctIndex])}</div>`
      : '';

    body.insertAdjacentHTML('beforeend', `
      <div class="${itemClass}" aria-label="Question ${i + 1}">
        <div class="review-header">
          <div class="review-status-icon">${statusIcon}</div>
          <div>
            <div class="review-q-num">Question ${i + 1}</div>
            <div class="review-q-text">${escapeHtml(q.question)}</div>
          </div>
        </div>
        ${skippedNote}
        <div class="review-options">${optionsHtml}</div>
        ${q.explanation ? `<div class="review-explanation"><strong>💡 Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ''}
      </div>
    `);
  });
}

$('back-to-results-btn').addEventListener('click', () => showScreen('results'));

// ─── Utility ─────────────────────────────────────────────────
function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─── Init & Setup ─────────────────────────────────────────────
// Hint Toggle Logic
const hintArea = $('hint-area');
const hintBtn = $('hint-btn');
const hintBtnLabel = $('hint-btn-label');

hintBtn.addEventListener('click', () => {
  const isExpanded = hintArea.classList.toggle('expanded');
  hintBtnLabel.textContent = isExpanded ? 'Hide Hint' : 'Show Hint';
});

// Theme Toggle Logic
const themeToggle = $('theme-toggle');
const themeIconSun = $('theme-icon-sun');
const themeIconMoon = $('theme-icon-moon');

function initTheme() {
  const savedTheme = localStorage.getItem('qcai_theme') || 'dark';
  setTheme(savedTheme);
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('qcai_theme', theme);
  
  if (theme === 'light') {
    themeIconSun.style.display = 'none';
    themeIconMoon.style.display = 'block';
  } else {
    themeIconSun.style.display = 'block';
    themeIconMoon.style.display = 'none';
  }
}

themeToggle.addEventListener('click', () => {
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  setTheme(newTheme);
});

// Run Init
initTheme();
updateStats();
showScreen('apikey');

// ─── Simulated Fallback Generator ─────────────────────────────
function generateSimulatedQuiz(topic, numQ, diff, qType) {
  const questions = [];
  const sampleData = {
    easy: [
      {
        q: "What is the primary definition or core concept of {topic}?",
        options: ["The fundamental rule/structure that defines {topic}", "An unrelated secondary element", "A modern style guideline", "A deprecated framework"],
        correct: 0,
        exp: "The core concept of {topic} forms the foundation of all related applications.",
        hint: "Think about what forms the fundamental basis or primary building blocks of {topic}."
      },
      {
        q: "Which of the following is commonly associated with starting or setting up {topic}?",
        options: ["Initialization configuration", "System shut-down script", "External backup drives", "Styling templates"],
        correct: 0,
        exp: "Initialization is the standard entry point when working with {topic}.",
        hint: "This option usually refers to starting up, booting, or initiating."
      }
    ],
    intermediate: [
      {
        q: "How does one optimize performance when implementing processes in {topic}?",
        options: ["By structuring data flow and preventing redundant API calls", "By using styling placeholders", "By writing everything in a single global variable", "By disabling security checkpoints"],
        correct: 0,
        exp: "Structuring data and reducing requests is the best way to optimize {topic}.",
        hint: "Think about what reduces repeated or duplicate processes."
      },
      {
        q: "What is a major advantage of utilizing modern tools or workflows for {topic}?",
        options: ["Increased developer productivity and better resource management", "Removal of all testing requirements", "Automatic cloud billing waiver", "Complete bypass of syntax rules"],
        correct: 0,
        exp: "Modern workflows emphasize efficiency, structure, and readability.",
        hint: "Productivity, efficiency, and resource optimization are key."
      }
    ],
    hard: [
      {
        q: "Which architectural pattern is considered an anti-pattern when developing complex systems with {topic}?",
        options: ["Tight coupling of UI representation with the core state engine", "Separation of concerns (SoC)", "Encapsulation of API keys within secure environments", "Modular component-based structuring"],
        correct: 0,
        exp: "Tightly coupling state with layout reduces testability and breaks modern standards.",
        hint: "This bad pattern links UI presentation far too closely with the state data."
      },
      {
        q: "In high-concurrency environments, what represents the primary bottleneck for {topic}?",
        options: ["Network latency and rate-limiting thresholds", "The size of styling files", "The presence of developer commentary in code", "Browser window dimensions"],
        correct: 0,
        exp: "High concurrency forces systems to handle limits, request queuing, and network delays.",
        hint: "It usually involves delays in networks or reaching API caps."
      }
    ]
  };

  const diffCategory = sampleData[diff] ? diff : 'intermediate';
  const pool = sampleData[diffCategory];

  for (let i = 0; i < numQ; i++) {
    const base = pool[i % pool.length];
    let qText = base.q.replace(/{topic}/g, topic);
    let options = base.options.map(opt => opt.replace(/{topic}/g, topic));
    let correctIndex = base.correct;
    let explanation = base.exp.replace(/{topic}/g, topic);
    let hint = base.hint.replace(/{topic}/g, topic);

    if (qType === 'truefalse' || (qType === 'mixed' && i % 2 === 0)) {
      qText = `Is it true that the primary implementation of ${topic} relies on standardized protocols?`;
      options = ["True", "False"];
      correctIndex = 0;
      explanation = `Standardized protocols are essential for stable execution of ${topic}.`;
      hint = "Think about whether standard guidelines are generally required for stability.";
    } else {
      const originalCorrect = options[correctIndex];
      options = options.sort(() => Math.random() - 0.5);
      correctIndex = options.indexOf(originalCorrect);
    }

    questions.push({
      question: `[Simulated] ${qText}`,
      options,
      correctIndex,
      explanation,
      hint
    });
  }
  return questions;
}
