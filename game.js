'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const startBtn = document.getElementById('start-btn');
const overlayInfo = document.getElementById('overlay-info');
const recordMsg = document.getElementById('record-msg');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const recordsSection = document.getElementById('records');
const recordsBody = document.getElementById('records-body');
const bestStatsEl = document.getElementById('best-stats');
const clearRecordsBtn = document.getElementById('clear-records-btn');

// ---- Records locales (localStorage) ----
const HIGHSCORES_KEY = 'highscores';
const BEST_STATS_KEY = 'bestStats';
const LAST_NAME_KEY = 'lastName';
const MAX_RECORDS = 5;
const NAME_MAX = 12;

const themeToggle = document.getElementById('theme-toggle');
const themeColors = { grid: '#22222e', highlight: 'rgba(255,255,255,0.12)' };

function applyTheme(theme, persist) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  themeToggle.setAttribute('aria-checked', String(theme === 'light'));
  const style = getComputedStyle(root);
  themeColors.grid = style.getPropertyValue('--grid').trim();
  themeColors.highlight = style.getPropertyValue('--block-highlight').trim();
  if (persist) {
    try { localStorage.setItem('theme', theme); } catch (e) { /* ignorar */ }
  }
  // repintar aunque el juego esté en pausa o terminado
  if (current) { draw(); drawNext(); }
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
// combo: piezas fijadas seguidas que limpian al menos una línea
let combo, maxCombo, recordSaved, savedIndex;
let onStartScreen = true;

function toCount(v) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

// lee y valida la tabla guardada; datos corruptos → lista vacía
function loadHighscores() {
  let data;
  try { data = JSON.parse(localStorage.getItem(HIGHSCORES_KEY)); } catch (e) { return []; }
  if (!Array.isArray(data)) return [];
  return data
    .filter(r => r && typeof r === 'object' && typeof r.name === 'string' &&
      Number.isFinite(r.score) && r.score > 0)
    .map(r => ({
      name: r.name.slice(0, NAME_MAX),
      score: Math.floor(r.score),
      lines: toCount(r.lines),
      maxCombo: toCount(r.maxCombo),
      date: typeof r.date === 'string' ? r.date : '',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RECORDS);
}

function loadBestStats() {
  let data;
  try { data = JSON.parse(localStorage.getItem(BEST_STATS_KEY)); } catch (e) { data = null; }
  if (!data || typeof data !== 'object') data = {};
  return { bestCombo: toCount(data.bestCombo), maxLines: toCount(data.maxLines) };
}

function loadLastName() {
  try {
    const n = localStorage.getItem(LAST_NAME_KEY);
    return typeof n === 'string' ? n.slice(0, NAME_MAX) : '';
  } catch (e) { return ''; }
}

function updateBestStats() {
  const s = loadBestStats();
  s.bestCombo = Math.max(s.bestCombo, maxCombo);
  s.maxLines = Math.max(s.maxLines, lines);
  try { localStorage.setItem(BEST_STATS_KEY, JSON.stringify(s)); } catch (e) { /* ignorar */ }
}

// posición (0-based) que ocuparía la puntuación en la tabla, o -1 si no entra
function qualifyingRank(list, s) {
  if (s <= 0) return -1;
  let rank = list.findIndex(r => s > r.score);
  if (rank === -1) rank = list.length;
  return rank < MAX_RECORDS ? rank : -1;
}

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
}

// pinta la tabla con textContent (nunca innerHTML: el nombre lo escribe el usuario)
function renderRecords(list, highlightIdx) {
  recordsBody.replaceChildren();
  if (!list.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'records-empty';
    td.textContent = 'Sin records todavía';
    tr.appendChild(td);
    recordsBody.appendChild(tr);
  }
  list.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (i === highlightIdx) tr.className = 'new-record';
    for (const v of [i + 1, r.name, r.score.toLocaleString(), r.lines, r.maxCombo, formatDate(r.date)]) {
      const td = document.createElement('td');
      td.textContent = String(v);
      tr.appendChild(td);
    }
    recordsBody.appendChild(tr);
  });
  const s = loadBestStats();
  bestStatsEl.textContent = `Mejor combo: ${s.bestCombo} · Máx. líneas en una partida: ${s.maxLines}`;
}

// mode: 'start' | 'pause' | 'gameover'
function setOverlayMode(mode) {
  overlay.dataset.mode = mode;
  overlayInfo.hidden = mode !== 'gameover';
  recordMsg.hidden = mode !== 'gameover';
  if (mode !== 'gameover') nameForm.hidden = true;
  recordsSection.hidden = mode === 'pause';
  startBtn.hidden = mode !== 'start';
  restartBtn.hidden = mode === 'start';
  overlay.classList.remove('hidden');
}

function showStartScreen() {
  onStartScreen = true;
  setOverlayMode('start');
  overlayTitle.textContent = 'TETRIS';
  overlayScore.textContent = 'Pulsa Jugar, Enter o Espacio para empezar';
  renderRecords(loadHighscores(), -1);
}

function renderGameOver() {
  setOverlayMode('gameover');
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlayInfo.textContent = `Líneas: ${lines} · Combo máx.: ${maxCombo}`;
  const list = loadHighscores();
  const rank = recordSaved ? -1 : qualifyingRank(list, score);
  let msg = '';
  if (recordSaved) {
    if (savedIndex >= 0) msg = `¡Récord guardado en el puesto #${savedIndex + 1}!`;
  } else if (rank >= 0) {
    msg = `¡Nuevo récord! Entras en el Top ${MAX_RECORDS} (puesto #${rank + 1})`;
  } else {
    msg = `No entraste en el Top ${MAX_RECORDS}`;
  }
  recordMsg.textContent = msg;
  recordMsg.hidden = !msg;
  recordMsg.classList.toggle('is-top', recordSaved || rank >= 0);
  const showForm = rank >= 0;
  if (showForm && nameForm.hidden) nameInput.value = loadLastName();
  nameForm.hidden = !showForm;
  renderRecords(list, recordSaved ? savedIndex : -1);
}

function saveRecord(e) {
  e.preventDefault();
  if (!gameOver || recordSaved) return;
  const name = nameInput.value.trim().slice(0, NAME_MAX) || 'Anónimo';
  try { localStorage.setItem(LAST_NAME_KEY, name); } catch (err) { /* ignorar */ }
  const list = loadHighscores();
  const entry = { name, score, lines, maxCombo, date: new Date().toISOString() };
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  list.length = Math.min(list.length, MAX_RECORDS);
  savedIndex = list.indexOf(entry);
  try {
    localStorage.setItem(HIGHSCORES_KEY, JSON.stringify(list));
  } catch (err) {
    savedIndex = -1;
  }
  recordSaved = true;
  nameInput.blur();
  renderGameOver();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    combo++;
    maxCombo = Math.max(maxCombo, combo);
  } else {
    combo = 0;
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = themeColors.highlight;
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = themeColors.grid;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  updateBestStats();
  renderGameOver();
  if (!nameForm.hidden) {
    nameInput.focus();
    nameInput.select();
  }
}

function togglePause() {
  if (gameOver || onStartScreen) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    setOverlayMode('pause');
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  // endGame() no puede cancelar el frame en curso: cortar el ciclo aquí
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init() {
  onStartScreen = false;
  // soltar el foco de los botones/campo del overlay para que Espacio no los active
  if (overlay.contains(document.activeElement)) document.activeElement.blur();
  combo = 0;
  maxCombo = 0;
  recordSaved = false;
  savedIndex = -1;
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  const t = e.target;
  // mientras se escribe el nombre, ninguna tecla controla el juego
  if (t instanceof HTMLInputElement) return;
  // Espacio/Enter sobre un botón (tema, Jugar, Guardar...) activan el botón, no el juego
  const isActivate = e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter';
  if (t instanceof HTMLButtonElement && isActivate) return;
  if (onStartScreen) {
    if (isActivate && !e.repeat) { e.preventDefault(); init(); }
    return;
  }
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
startBtn.addEventListener('click', init);
nameForm.addEventListener('submit', saveRecord);
// evitar que un Espacio mantenido desde el hard drop escriba en el nombre
nameInput.addEventListener('keydown', e => {
  if (e.repeat && e.code === 'Space') e.preventDefault();
});
clearRecordsBtn.addEventListener('click', () => {
  if (!confirm('¿Borrar todos los records y estadísticas?')) return;
  try {
    localStorage.removeItem(HIGHSCORES_KEY);
    localStorage.removeItem(BEST_STATS_KEY);
  } catch (e) { /* ignorar */ }
  savedIndex = -1;
  if (gameOver) renderGameOver();
  else renderRecords([], -1);
});

themeToggle.addEventListener('click', () => {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  applyTheme(isLight ? 'dark' : 'light', true);
});

applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark', false);
// el juego no arranca hasta pulsar Jugar: el loop no corre en la pantalla de inicio
showStartScreen();
