// ===== Tic-Tac-Toe =====
const params = new URLSearchParams(window.location.search);
const MODE = params.get('mode') || 'bot';
const DIFFICULTY = params.get('diff') || 'medium';
const ROOM_CODE = params.get('room') || '';
const ROLE = params.get('role') || 'guest';

document.getElementById('modeLabel').textContent =
  MODE === 'bot' ? `🤖 vs KI (${DIFFICULTY})` : MODE === 'local' ? '👥 Lokal' : '🌐 Online';
if (MODE === 'bot') { document.getElementById('p1Name').textContent = 'Du (✖)'; document.getElementById('p2Name').textContent = 'KI (○)'; }

const canvas = document.getElementById('tttCanvas');
const ctx = canvas.getContext('2d');
const SIZE = 420;
const CELL = SIZE / 3;

let board = Array(9).fill(null); // null | 'X' | 'O'
let currentPlayer = 'X'; // X = player1, O = player2
let gameActive = true;
let scores = { X: 0, O: 0, D: 0 };
let winLine = null;
let animFrame = 0;

// Online (PeerJS – no server needed)
let peer = null, conn = null;
let mySymbol = ROLE === 'host' ? 'X' : 'O';
let online = MODE === 'online';

if (online) {
  const cs = document.getElementById('connectingScreen');
  cs.classList.remove('hidden');
  document.getElementById('connectCode').textContent = ROOM_CODE;
  const PEER_ID = 'gameslu-' + ROOM_CODE;

  if (ROLE === 'host') {
    document.getElementById('connectMsg').textContent = 'Warte auf Mitspieler…';
    peer = new Peer(PEER_ID);
    peer.on('open', () => {});
    peer.on('connection', (c) => {
      conn = c;
      conn.on('open', () => {
        conn.send({ type: 'start' });
        cs.classList.add('hidden');
        resetGame();
      });
      conn.on('data', (data) => { if (data.index !== undefined) makeMove(data.index, false); });
      conn.on('close', () => { document.getElementById('turnInfo').textContent = 'Gegner getrennt!'; });
    });
    peer.on('error', (err) => { document.getElementById('connectMsg').textContent = `Fehler: ${err.type}`; });
  } else {
    document.getElementById('connectMsg').textContent = 'Verbinde mit Host…';
    peer = new Peer();
    peer.on('open', () => {
      conn = peer.connect(PEER_ID, { reliable: true });
      conn.on('open', () => { document.getElementById('connectMsg').textContent = 'Verbunden…'; });
      conn.on('data', (data) => {
        if (data.type === 'start') { cs.classList.add('hidden'); resetGame(); }
        else if (data.index !== undefined) makeMove(data.index, false);
      });
      conn.on('close', () => { document.getElementById('turnInfo').textContent = 'Gegner getrennt!'; });
    });
    peer.on('error', (err) => { document.getElementById('connectMsg').textContent = `Fehler: ${err.type}. Code richtig?`; });
  }
}

const WINS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

function checkWinner() {
  for (const line of WINS) {
    const [a,b,c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { symbol: board[a], line };
  }
  if (board.every(c => c !== null)) return { symbol: 'D', line: null };
  return null;
}

function makeMove(index, isLocal = true) {
  if (!gameActive || board[index] !== null) return;
  if (online && isLocal && currentPlayer !== mySymbol) return;
  if (MODE === 'bot' && !isLocal) { /* bot move, always valid */ }

  board[index] = currentPlayer;
  if (online && isLocal && conn && conn.open) conn.send({ index });

  const result = checkWinner();
  if (result) {
    gameActive = false;
    if (result.symbol !== 'D') winLine = result.line;
    setTimeout(() => showResult(result), 600);
  } else {
    currentPlayer = currentPlayer === 'X' ? 'O' : 'X';
    updateTurnInfo();
    if (MODE === 'bot' && currentPlayer === 'O') setTimeout(botMove, 500);
  }
}

function botMove() {
  if (!gameActive) return;
  let idx;
  if (DIFFICULTY === 'easy') {
    const empty = board.map((v,i) => v === null ? i : -1).filter(i => i >= 0);
    idx = empty[Math.floor(Math.random() * empty.length)];
  } else {
    idx = getBotMove(DIFFICULTY === 'hard' ? 9 : 4);
  }
  if (idx !== undefined) makeMove(idx, false);
}

function minimax(b, isMax, depth, maxDepth) {
  const result = checkWinnerFor(b);
  if (result === 'O') return 10 - depth;
  if (result === 'X') return depth - 10;
  if (b.every(c => c !== null) || depth >= maxDepth) return 0;
  const sym = isMax ? 'O' : 'X';
  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (b[i] !== null) continue;
    b[i] = sym;
    const score = minimax(b, !isMax, depth + 1, maxDepth);
    b[i] = null;
    best = isMax ? Math.max(best, score) : Math.min(best, score);
  }
  return best;
}

function checkWinnerFor(b) {
  for (const [a,c,d] of WINS) {
    if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  }
  return null;
}

function getBotMove(maxDepth) {
  let best = -Infinity, bestIdx = -1;
  for (let i = 0; i < 9; i++) {
    if (board[i] !== null) continue;
    board[i] = 'O';
    const score = minimax([...board], false, 0, maxDepth);
    board[i] = null;
    if (score > best) { best = score; bestIdx = i; }
  }
  return bestIdx;
}

function showResult(result) {
  if (result.symbol === 'D') {
    scores.D++;
    document.getElementById('resultText').textContent = 'Unentschieden!';
    document.getElementById('drawScore').textContent = scores.D;
  } else if (result.symbol === 'X') {
    scores.X++;
    document.getElementById('resultText').textContent = MODE === 'bot' ? '🏆 Du gewinnst!' : '🏆 Spieler 1 gewinnt!';
    document.getElementById('p1Score').textContent = scores.X;
  } else {
    scores.O++;
    document.getElementById('resultText').textContent = MODE === 'bot' ? '🤖 KI gewinnt!' : '🏆 Spieler 2 gewinnt!';
    document.getElementById('p2Score').textContent = scores.O;
  }
  document.getElementById('resultOverlay').classList.remove('hidden');
}

function resetGame() {
  board = Array(9).fill(null);
  currentPlayer = 'X';
  gameActive = true;
  winLine = null;
  document.getElementById('resultOverlay').classList.add('hidden');
  updateTurnInfo();
  if (online && mySymbol === 'O') {
    document.getElementById('turnInfo').textContent = 'Warte auf Gegner...';
  }
}

function updateTurnInfo() {
  if (online) {
    document.getElementById('turnInfo').textContent =
      currentPlayer === mySymbol ? 'Du bist dran!' : 'Gegner ist dran...';
  } else if (MODE === 'bot') {
    document.getElementById('turnInfo').textContent =
      currentPlayer === 'X' ? 'Du bist dran!' : '🤖 KI denkt...';
  } else {
    document.getElementById('turnInfo').textContent =
      `Spieler ${currentPlayer === 'X' ? 1 : 2} ist dran`;
  }
}

canvas.addEventListener('click', (e) => {
  if (!gameActive) return;
  if (MODE === 'bot' && currentPlayer === 'O') return;
  if (online && currentPlayer !== mySymbol) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const col = Math.floor(x / CELL);
  const row = Math.floor(y / CELL);
  makeMove(row * 3 + col, true);
});

canvas.addEventListener('mousemove', (e) => {
  if (!gameActive) return;
  if (MODE === 'bot' && currentPlayer === 'O') { canvas.style.cursor = 'default'; return; }
  if (online && currentPlayer !== mySymbol) { canvas.style.cursor = 'default'; return; }
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const col = Math.floor(x / CELL);
  const row = Math.floor(y / CELL);
  const idx = row * 3 + col;
  canvas.style.cursor = board[idx] === null ? 'pointer' : 'default';
});

// ===== Drawing =====
function draw() {
  animFrame++;
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Background
  ctx.fillStyle = '#0a0a1a';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Hover highlight
  if (gameActive) {
    const rect = canvas.getBoundingClientRect();
    // (hover drawn separately on mousemove event for performance)
  }

  // Grid lines
  ctx.strokeStyle = '#2a2a5a';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(i * CELL, 15); ctx.lineTo(i * CELL, SIZE - 15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(15, i * CELL); ctx.lineTo(SIZE - 15, i * CELL); ctx.stroke();
  }

  // Symbols
  for (let i = 0; i < 9; i++) {
    if (!board[i]) continue;
    const row = Math.floor(i / 3), col = i % 3;
    const cx = col * CELL + CELL / 2, cy = row * CELL + CELL / 2;
    const r = CELL * 0.3;
    if (board[i] === 'X') {
      ctx.strokeStyle = '#00ff88'; ctx.lineWidth = 8;
      ctx.shadowColor = '#00ff88'; ctx.shadowBlur = 20;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke();
    } else {
      ctx.strokeStyle = '#ff4466'; ctx.lineWidth = 8;
      ctx.shadowColor = '#ff4466'; ctx.shadowBlur = 20;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  // Win line
  if (winLine) {
    const [a, c, d] = winLine;
    const ar = Math.floor(a / 3), ac = a % 3;
    const dr = Math.floor(d / 3), dc = d % 3;
    const x1 = ac * CELL + CELL / 2, y1 = ar * CELL + CELL / 2;
    const x2 = dc * CELL + CELL / 2, y2 = dr * CELL + CELL / 2;
    const prog = Math.min(1, (animFrame % 30) / 20);
    ctx.strokeStyle = '#ffcc00'; ctx.lineWidth = 6;
    ctx.shadowColor = '#ffcc00'; ctx.shadowBlur = 20;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + (x2 - x1), y1 + (y2 - y1));
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  requestAnimationFrame(draw);
}

draw();
resetGame();
