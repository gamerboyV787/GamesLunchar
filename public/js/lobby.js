// ===== GamesLunchar – Lobby Logic =====

let pendingGame = null;
let pendingMode = null;
let socket = null;

function openGame(game, mode) {
  pendingGame = game;
  pendingMode = mode;

  if (mode === 'bot') {
    document.getElementById('diffModal').classList.remove('hidden');
  } else if (mode === 'local') {
    navigateToGame(game, 'local', null, null);
  } else if (mode === 'online') {
    initSocket();
    document.getElementById('onlineModal').classList.remove('hidden');
  }
}

function closeDiffModal() {
  document.getElementById('diffModal').classList.add('hidden');
  pendingGame = null; pendingMode = null;
}

function startWithDiff(diff) {
  document.getElementById('diffModal').classList.add('hidden');
  navigateToGame(pendingGame, 'bot', null, diff);
}

function navigateToGame(game, mode, roomCode, difficulty) {
  let params = `?mode=${mode}`;
  if (roomCode) params += `&room=${roomCode}`;
  if (difficulty) params += `&diff=${difficulty}`;
  window.location.href = `/games/${game}/index.html${params}`;
}

// ===== Online Modal =====
function initSocket() {
  if (socket && socket.connected) return;
  socket = io();

  socket.on('room-created', ({ code }) => {
    document.getElementById('codeText').textContent = code;
    document.getElementById('roomCodeDisplay').classList.remove('hidden');
  });

  socket.on('game-start', () => {
    const code = document.getElementById('codeText').textContent;
    closeOnlineModal();
    navigateToGame(pendingGame, 'online', code, null);
  });

  socket.on('room-joined', ({ code }) => {
    closeOnlineModal();
    navigateToGame(pendingGame, 'online', code, null);
  });

  socket.on('join-error', ({ message }) => {
    const el = document.getElementById('joinError');
    el.textContent = message;
    el.classList.remove('hidden');
  });
}

function closeOnlineModal() {
  document.getElementById('onlineModal').classList.add('hidden');
  document.getElementById('roomCodeDisplay').classList.add('hidden');
  document.getElementById('joinError').classList.add('hidden');
  document.getElementById('joinCodeInput').value = '';
  switchTab('create');
}

function switchTab(tab) {
  document.querySelectorAll('.tab').forEach((t, i) => {
    t.classList.toggle('active', (i === 0 && tab === 'create') || (i === 1 && tab === 'join'));
  });
  document.getElementById('tab-create').classList.toggle('hidden', tab !== 'create');
  document.getElementById('tab-join').classList.toggle('hidden', tab !== 'join');
}

function createOnlineRoom() {
  if (!socket) initSocket();
  socket.emit('create-room', { game: pendingGame });
}

function joinOnlineRoom() {
  const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
  if (code.length < 4) {
    const el = document.getElementById('joinError');
    el.textContent = 'Bitte gib einen gültigen Code ein.';
    el.classList.remove('hidden');
    return;
  }
  socket.emit('join-room', { code, game: pendingGame });
}

function copyCode() {
  const code = document.getElementById('codeText').textContent;
  navigator.clipboard.writeText(code).catch(() => {});
  const btn = document.querySelector('.btn-copy');
  btn.textContent = '✅ Kopiert!';
  setTimeout(() => btn.textContent = '📋 Code kopieren', 2000);
}

// ===== Thumbnail Drawings =====
function drawThumbnails() {
  drawStickmanThumb();
  drawTTTThumb();
  drawC4Thumb();
  drawPongThumb();
}

function mkCanvas(id, w = 180, h = 160) {
  const container = document.getElementById(id);
  if (!container) return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  container.appendChild(c);
  return c.getContext('2d');
}

function drawStickmanThumb() {
  const ctx = mkCanvas('thumb-stickman');
  if (!ctx) return;
  ctx.fillStyle = '#0a0a1a';
  ctx.fillRect(0, 0, 180, 160);
  // Ground
  ctx.fillStyle = '#1a1a3a';
  ctx.fillRect(0, 130, 180, 30);
  // Draw two stickmen
  drawMiniStick(ctx, 55, 128, '#00ff88', 1);
  drawMiniStick(ctx, 125, 128, '#ff4466', -1);
  // VS text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VS', 90, 100);
}

function drawMiniStick(ctx, x, y, color, dir) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  // head
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y - 35, 8, 0, Math.PI*2); ctx.fill();
  // body
  ctx.beginPath(); ctx.moveTo(x, y-27); ctx.lineTo(x, y-10); ctx.stroke();
  // arms
  ctx.beginPath(); ctx.moveTo(x, y-24); ctx.lineTo(x + dir*18, y-15); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y-24); ctx.lineTo(x - dir*10, y-18); ctx.stroke();
  // legs
  ctx.beginPath(); ctx.moveTo(x, y-10); ctx.lineTo(x-8, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y-10); ctx.lineTo(x+8, y); ctx.stroke();
  ctx.shadowBlur = 0;
}

function drawTTTThumb() {
  const ctx = mkCanvas('thumb-ttt');
  if (!ctx) return;
  ctx.fillStyle = '#0a0a1a';
  ctx.fillRect(0, 0, 180, 160);
  ctx.strokeStyle = '#2a2a4a';
  ctx.lineWidth = 3;
  // Grid
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(20 + i*46, 20); ctx.lineTo(20 + i*46, 140); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, 20 + i*40); ctx.lineTo(160, 20 + i*40); ctx.stroke();
  }
  // Symbols
  const cells = ['X','O','X','','O','','O','','X'];
  cells.forEach((s, i) => {
    const cx = 20 + (i % 3) * 46 + 23;
    const cy = 20 + Math.floor(i / 3) * 40 + 20;
    if (s === 'X') {
      ctx.strokeStyle = '#00ff88'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx-12,cy-12); ctx.lineTo(cx+12,cy+12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx+12,cy-12); ctx.lineTo(cx-12,cy+12); ctx.stroke();
    } else if (s === 'O') {
      ctx.strokeStyle = '#ff4466'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI*2); ctx.stroke();
    }
  });
}

function drawC4Thumb() {
  const ctx = mkCanvas('thumb-c4');
  if (!ctx) return;
  ctx.fillStyle = '#0a0a1a';
  ctx.fillRect(0, 0, 180, 160);
  // Board
  ctx.fillStyle = '#0033aa';
  ctx.roundRect(10, 20, 160, 120, 6);
  ctx.fill();
  // Holes
  const colors = [
    [0,0,0,0,0,0,0],
    [0,1,0,2,0,0,0],
    [0,1,2,1,2,0,0],
    [0,2,1,2,1,2,0],
    [0,1,2,1,2,1,0],
  ];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 7; c++) {
      const v = colors[r] ? colors[r][c] : 0;
      ctx.fillStyle = v === 1 ? '#ff4466' : v === 2 ? '#ffcc00' : '#0a0a2a';
      ctx.beginPath();
      ctx.arc(22 + c * 21, 38 + r * 21, 8, 0, Math.PI*2);
      ctx.fill();
    }
  }
}

function drawPongThumb() {
  const ctx = mkCanvas('thumb-pong');
  if (!ctx) return;
  ctx.fillStyle = '#0a0a1a';
  ctx.fillRect(0, 0, 180, 160);
  ctx.setLineDash([6,6]);
  ctx.strokeStyle = '#2a2a4a';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(90, 0); ctx.lineTo(90, 160); ctx.stroke();
  ctx.setLineDash([]);
  // Paddles
  ctx.fillStyle = '#00ff88';
  ctx.fillRect(10, 55, 8, 50);
  ctx.fillStyle = '#ff4466';
  ctx.fillRect(162, 55, 8, 50);
  // Ball
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(75, 80, 7, 0, Math.PI*2); ctx.fill();
  // Score
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('3  :  2', 90, 155);
}
