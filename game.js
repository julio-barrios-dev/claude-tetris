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

// ---- Skins: controlan el aspecto del canvas (el tema controla la página) ----

// trazado de rectángulo redondeado; usa ctx.roundRect si existe, si no arcTo
function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  if (typeof context.roundRect === 'function') {
    context.roundRect(x, y, w, h, r);
    return;
  }
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

// Cada skin: name, colors[8] (índice 0 = vacío), bg (null = clearRect para
// que se vea el --surface del CSS), grid (null = color del tema) y
// drawBlock(ctx, x, y, color, size, alpha) con x/y en píxeles.
// El llamador fija globalAlpha antes y lo restaura después.
const SKINS = {
  retro: {
    name: 'Retro',
    colors: COLORS,
    bg: null,
    grid: null,
    drawBlock(context, x, y, color, size) {
      context.fillStyle = color;
      context.fillRect(x + 1, y + 1, size - 2, size - 2);
      // brillo superior según el tema claro/oscuro
      context.fillStyle = themeColors.highlight;
      context.fillRect(x + 1, y + 1, size - 2, 4);
    },
  },
  neon: {
    name: 'Neón',
    colors: [null, '#00f0ff', '#fff200', '#d24dff', '#39ff6a', '#ff2e63', '#4d8dff', '#ff9a1f'],
    bg: '#000000',
    grid: '#12121c',
    drawBlock(context, x, y, color, size) {
      context.shadowColor = color;
      context.shadowBlur = size * 0.5;
      context.fillStyle = color;
      context.fillRect(x + 3, y + 3, size - 6, size - 6);
      // resetear el glow para que no afecte a la grilla ni a otros trazos
      context.shadowBlur = 0;
      context.shadowColor = 'transparent';
      // núcleo oscuro: efecto de tubo de neón
      context.fillStyle = 'rgba(0,0,0,0.45)';
      context.fillRect(x + 7, y + 7, size - 14, size - 14);
    },
  },
  pastel: {
    name: 'Pastel',
    colors: [null, '#a8e6ef', '#fff0a8', '#d9b8f0', '#bde6bd', '#f7b5b5', '#b8d4f5', '#ffd3a8'],
    bg: '#fbf6ef',
    grid: '#ede4d8',
    drawBlock(context, x, y, color, size) {
      const r = size * 0.25;
      roundRectPath(context, x + 2, y + 2, size - 4, size - 4, r);
      context.fillStyle = color;
      context.fill();
      context.lineWidth = 1;
      context.strokeStyle = 'rgba(90,70,60,0.18)';
      context.stroke();
      // brillo suave
      roundRectPath(context, x + 6, y + 5, size - 12, size * 0.22, size * 0.11);
      context.fillStyle = 'rgba(255,255,255,0.45)';
      context.fill();
    },
  },
  pixel: {
    name: 'Pixel art',
    colors: [null, '#3cbcfc', '#f8b800', '#b53cfc', '#58d854', '#e40058', '#0058f8', '#fc7460'],
    bg: '#14141f',
    grid: '#232336',
    drawBlock(context, x, y, color, size) {
      const p = 3; // tamaño del "pixel" de la textura
      const n = Math.floor(size / p); // pixels por lado
      const ox = x + Math.floor((size - n * p) / 2);
      const oy = y + Math.floor((size - n * p) / 2);
      context.fillStyle = color;
      context.fillRect(ox, oy, n * p, n * p);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          let shade = null;
          if (i === 0 || j === 0) shade = 'rgba(0,0,0,0.55)';                  // contorno
          else if (i === n - 1 || j === n - 1) shade = 'rgba(0,0,0,0.55)';
          else if (i === 1 || j === 1) shade = 'rgba(255,255,255,0.45)';       // bisel claro
          else if (i === n - 2 || j === n - 2) shade = 'rgba(0,0,0,0.3)';      // bisel oscuro
          else if (i === 2 && j === 2) shade = 'rgba(255,255,255,0.7)';        // reflejo
          else if ((i + j) % 2 === 0) shade = 'rgba(0,0,0,0.08)';              // tramado
          if (shade) {
            context.fillStyle = shade;
            context.fillRect(ox + i * p, oy + j * p, p, p);
          }
        }
      }
    },
  },
};

const skinSelect = document.getElementById('skin-select');
let currentSkin = 'retro';

function applySkin(key, persist) {
  if (!Object.prototype.hasOwnProperty.call(SKINS, key)) key = 'retro';
  currentSkin = key;
  skinSelect.value = key;
  if (persist) {
    try { localStorage.setItem('skin', key); } catch (e) { /* ignorar */ }
  }
  if (current) { draw(); drawNext(); }
}

// pinta el fondo del canvas según la skin activa
function paintBackground(context, w, h) {
  const skin = SKINS[currentSkin];
  if (skin.bg) {
    context.fillStyle = skin.bg;
    context.fillRect(0, 0, w, h);
  } else {
    context.clearRect(0, 0, w, h);
  }
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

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
  // delega en la skin activa, con su propia paleta
  const skin = SKINS[currentSkin];
  const a = alpha ?? 1;
  context.globalAlpha = a;
  skin.drawBlock(context, x * size, y * size, skin.colors[colorIndex], size, a);
  context.globalAlpha = 1;
  context.shadowBlur = 0;
}

function drawGrid() {
  ctx.strokeStyle = SKINS[currentSkin].grid || themeColors.grid;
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
  paintBackground(ctx, canvas.width, canvas.height);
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
  paintBackground(nextCtx, nextCanvas.width, nextCanvas.height);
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
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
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
  // dejar que el switch de tema use Espacio/Enter sin afectar el juego
  if (e.target === themeToggle && (e.code === 'Space' || e.code === 'Enter')) return;
  // con el selector de skin enfocado, las flechas son del <select>, no del juego
  if (e.target === skinSelect) {
    if (e.code === 'KeyP') {
      // evitar que P salte a "Pastel"/"Pixel art" y permitir pausar igual
      e.preventDefault();
      skinSelect.blur();
      togglePause();
    } else if (e.code === 'Escape' || e.code === 'Enter') {
      // salir del selector sin cambiar de skin (no dispara "change")
      skinSelect.blur();
    }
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

themeToggle.addEventListener('click', () => {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  applyTheme(isLight ? 'dark' : 'light', true);
});

for (const [key, skin] of Object.entries(SKINS)) skinSelect.add(new Option(skin.name, key));

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value, true);
  // devolver las flechas al juego
  skinSelect.blur();
});

applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark', false);
let savedSkin = 'retro';
try { savedSkin = localStorage.getItem('skin') || 'retro'; } catch (e) { /* ignorar */ }
applySkin(savedSkin, false);
init();
