// ===== Vier Gewinnt (Connect 4) =====
const params = new URLSearchParams(window.location.search);
const MODE = params.get('mode') || 'bot';
const DIFFICULTY = params.get('diff') || 'medium';
const ROOM_CODE = params.get('room') || '';
const ROLE = params.get('role') || 'guest';

document.getElementById('modeLabel').textContent =
  MODE === 'bot' ? `🤖 vs KI (${DIFFICULTY})` : MODE === 'local' ? '👥 Lokal' : '🌐 Online';
if (MODE === 'bot') { document.getElementById('p1Name').textContent = 'Du 🔴'; document.getElementById('p2Name').textContent = 'KI 🟡'; }

const canvas = document.getElementById('c4Canvas');
const ctx = canvas.getContext('2d');

const ROWS = 6, COLS = 7;
const CELL = 60, PAD = 35;
const W = canvas.width, H = canvas.height;
const P1_COLOR = '#ff4466', P2_COLOR = '#ffcc00';

let board = []; // [row][col] = 0|1|2
let currentPlayer = 1;
let gameActive = true;
let scores = { 1: 0, 2: 0, D: 0 };
let winCells = null;
let hoverCol = -1;
let dropAnim = null; // { col, row, player, y, targetY }

// Online (PeerJS)
let peer = null, conn = null;
let myPlayer = ROLE === 'host' ? 1 : 2;
let online = MODE === 'online';

if (online) {
  document.getElementById('connectingScreen').classList.remove('hidden');
  document.getElementById('connectCode').textContent = ROOM_CODE;
  const PEER_ID = 'gameslu-' + ROOM_CODE;

  if (ROLE === 'host') {
    document.getElementById('connectMsg').textContent = 'Warte auf Mitspieler…';
    peer = new Peer(PEER_ID);
    peer.on('connection', (c) => {
      conn = c;
      conn.on('open', () => {
        conn.send({ type: 'start' });
        document.getElementById('connectingScreen').classList.add('hidden');
        resetGame();
      });
      conn.on('data', (data) => { if (data.col !== undefined) dropPiece(data.col, false); });
      conn.on('close', () => { document.getElementById('turnInfo').textContent = 'Gegner getrennt!'; });
    });
    peer.on('error', (err) => { document.getElementById('connectMsg').textContent = `Fehler: ${err.type}`; });
  } else {
    document.getElementById('connectMsg').textContent = 'Verbinde mit Host…';
    peer = new Peer();
    peer.on('open', () => {
      conn = peer.connect(PEER_ID, { reliable: true });
      conn.on('data', (data) => {
        if (data.type === 'start') { document.getElementById('connectingScreen').classList.add('hidden'); resetGame(); }
        else if (data.col !== undefined) dropPiece(data.col, false);
      });
      conn.on('close', () => { document.getElementById('turnInfo').textContent = 'Gegner getrennt!'; });
    });
    peer.on('error', (err) => { document.getElementById('connectMsg').textContent = `Fehler: ${err.type}. Code richtig?`; });
  }
}

function resetBoard() {
  board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
}

function getRow(col) {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function dropPiece(col, isLocal = true) {
  if (!gameActive) return;
  if (online && isLocal && currentPlayer !== myPlayer) return;
  const row = getRow(col);
  if (row === -1) return;

  board[row][col] = currentPlayer;
  if (online && isLocal && conn && conn.open) conn.send({ col });

  // Animate
  const cx = PAD + col * CELL + CELL / 2;
  dropAnim = { col, row, player: currentPlayer, y: -CELL, targetY: PAD + row * CELL + CELL / 2 };

  setTimeout(() => {
    dropAnim = null;
    const result = checkWinner();
    if (result) {
      gameActive = false;
      winCells = result.cells;
      setTimeout(() => showResult(result.player), 400);
    } else if (board[0].every((_, c) => getRow(c) === -1)) {
      gameActive = false;
      setTimeout(() => showResult(0), 400);
    } else {
      currentPlayer = currentPlayer === 1 ? 2 : 1;
      updateTurnInfo();
      if (MODE === 'bot' && currentPlayer === 2) setTimeout(botMove, 600);
    }
  }, 350);
}

function checkWinner() {
  const dirs = [[0,1],[1,0],[1,1],[1,-1]];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!board[r][c]) continue;
      for (const [dr, dc] of dirs) {
        const cells = [[r,c]];
        for (let i = 1; i < 4; i++) {
          const nr = r + dr * i, nc = c + dc * i;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== board[r][c]) break;
          cells.push([nr, nc]);
        }
        if (cells.length === 4) return { player: board[r][c], cells };
      }
    }
  }
  return null;
}

// AI with minimax
function scoreWindow(window, player) {
  const opp = player === 1 ? 2 : 1;
  const pCount = window.filter(c => c === player).length;
  const oCount = window.filter(c => c === opp).length;
  const empty = window.filter(c => c === 0).length;
  if (pCount === 4) return 100;
  if (oCount === 4) return -100;
  if (pCount === 3 && empty === 1) return 5;
  if (pCount === 2 && empty === 2) return 2;
  if (oCount === 3 && empty === 1) return -4;
  return 0;
}

function scoreBoard(b, player) {
  let score = 0;
  // Center column preference
  const center = b.map(r => r[3]);
  score += center.filter(c => c === player).length * 3;
  // Horizontal
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS - 3; c++)
    score += scoreWindow([b[r][c],b[r][c+1],b[r][c+2],b[r][c+3]], player);
  // Vertical
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS - 3; r++)
    score += scoreWindow([b[r][c],b[r+1][c],b[r+2][c],b[r+3][c]], player);
  // Diag
  for (let r = 0; r < ROWS - 3; r++) for (let c = 0; c < COLS - 3; c++)
    score += scoreWindow([b[r][c],b[r+1][c+1],b[r+2][c+2],b[r+3][c+3]], player);
  for (let r = 3; r < ROWS; r++) for (let c = 0; c < COLS - 3; c++)
    score += scoreWindow([b[r][c],b[r-1][c+1],b[r-2][c+2],b[r-3][c+3]], player);
  return score;
}

function getValidCols(b) {
  return [...Array(COLS).keys()].filter(c => b[0][c] === 0);
}

function cloneBoard(b) { return b.map(r => [...r]); }

function minmax(b, depth, alpha, beta, isMax) {
  const validCols = getValidCols(b);
  const winResult = checkWinnerOnBoard(b);
  if (winResult === 2) return { score: 1000 + depth };
  if (winResult === 1) return { score: -(1000 + depth) };
  if (validCols.length === 0 || depth === 0) return { score: scoreBoard(b, 2) };

  if (isMax) {
    let best = { score: -Infinity, col: validCols[Math.floor(validCols.length/2)] };
    for (const col of validCols) {
      const nb = cloneBoard(b);
      const row = [...nb].reverse().findIndex(r => r[col] === 0);
      nb[ROWS - 1 - row][col] = 2;
      const result = minmax(nb, depth - 1, alpha, beta, false);
      if (result.score > best.score) { best = { score: result.score, col }; }
      alpha = Math.max(alpha, best.score);
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = { score: Infinity, col: validCols[Math.floor(validCols.length/2)] };
    for (const col of validCols) {
      const nb = cloneBoard(b);
      const row = [...nb].reverse().findIndex(r => r[col] === 0);
      nb[ROWS - 1 - row][col] = 1;
      const result = minmax(nb, depth - 1, alpha, beta, true);
      if (result.score < best.score) { best = { score: result.score, col }; }
      beta = Math.min(beta, best.score);
      if (alpha >= beta) break;
    }
    return best;
  }
}

function checkWinnerOnBoard(b) {
  const dirs = [[0,1],[1,0],[1,1],[1,-1]];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!b[r][c]) continue;
    for (const [dr, dc] of dirs) {
      let count = 1;
      for (let i = 1; i < 4; i++) {
        const nr = r + dr*i, nc = c + dc*i;
        if (nr<0||nr>=ROWS||nc<0||nc>=COLS||b[nr][nc]!==b[r][c]) break;
        count++;
      }
      if (count === 4) return b[r][c];
    }
  }
  return null;
}

function botMove() {
  if (!gameActive) return;
  const valid = getValidCols(board);
  if (valid.length === 0) return;

  let col;
  if (DIFFICULTY === 'easy') {
    col = valid[Math.floor(Math.random() * valid.length)];
  } else {
    const depth = DIFFICULTY === 'hard' ? 6 : 3;
    const result = minmax(board, depth, -Infinity, Infinity, true);
    col = result.col;
  }
  dropPiece(col, false);
}

function showResult(player) {
  let text;
  if (player === 0) {
    scores.D++;
    document.getElementById('drawScore').textContent = scores.D;
    text = 'Unentschieden!';
  } else if (player === 1) {
    scores[1]++;
    document.getElementById('p1Score').textContent = scores[1];
    text = MODE === 'bot' ? '🏆 Du gewinnst!' : '🏆 Spieler 1 gewinnt!';
  } else {
    scores[2]++;
    document.getElementById('p2Score').textContent = scores[2];
    text = MODE === 'bot' ? '🤖 KI gewinnt!' : '🏆 Spieler 2 gewinnt!';
  }
  document.getElementById('resultText').textContent = text;
  document.getElementById('resultOverlay').classList.remove('hidden');
}

function resetGame() {
  resetBoard();
  currentPlayer = 1;
  gameActive = true;
  winCells = null;
  dropAnim = null;
  hoverCol = -1;
  document.getElementById('resultOverlay').classList.add('hidden');
  updateTurnInfo();
  if (MODE === 'bot' && currentPlayer === 2) setTimeout(botMove, 600);
}

function updateTurnInfo() {
  if (online) {
    document.getElementById('turnInfo').textContent = currentPlayer === myPlayer ? 'Du bist dran!' : 'Gegner ist dran...';
  } else if (MODE === 'bot') {
    document.getElementById('turnInfo').textContent = currentPlayer === 1 ? 'Du bist dran!' : '🤖 KI denkt...';
  } else {
    document.getElementById('turnInfo').textContent = `Spieler ${currentPlayer} ist dran`;
  }
}

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  hoverCol = Math.floor((x - PAD / 2) / CELL);
  if (hoverCol < 0 || hoverCol >= COLS) hoverCol = -1;
});
canvas.addEventListener('mouseleave', () => hoverCol = -1);
canvas.addEventListener('click', (e) => {
  if (!gameActive || dropAnim) return;
  if (MODE === 'bot' && currentPlayer === 2) return;
  if (online && currentPlayer !== myPlayer) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const col = Math.floor((x - PAD / 2) / CELL);
  if (col >= 0 && col < COLS) dropPiece(col, true);
});

// ===== Drawing =====
let animTick = 0;
function draw() {
  animTick++;
  ctx.clearRect(0, 0, W, H);

  // Background
  ctx.fillStyle = '#0a0a1a';
  ctx.fillRect(0, 0, W, H);

  // Hover column highlight
  if (hoverCol >= 0 && gameActive && !dropAnim) {
    const x = PAD + hoverCol * CELL;
    const color = currentPlayer === 1 ? P1_COLOR : P2_COLOR;
    ctx.fillStyle = `${color}22`;
    ctx.fillRect(x, 0, CELL, H);

    // Preview piece at top
    ctx.fillStyle = `${color}88`;
    ctx.shadowColor = color; ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(x + CELL / 2, 20, CELL * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Board frame
  ctx.fillStyle = '#0033bb';
  ctx.shadowColor = '#0044ff'; ctx.shadowBlur = 20;
  roundRect(ctx, PAD - 10, PAD - 10, COLS * CELL + 20, ROWS * CELL + 20, 12);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Cells (empty holes)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cx = PAD + c * CELL + CELL / 2;
      const cy = PAD + r * CELL + CELL / 2;
      const val = board[r][c];

      if (val === 0) {
        ctx.fillStyle = '#0a0a2a';
        ctx.beginPath(); ctx.arc(cx, cy, CELL * 0.4, 0, Math.PI * 2); ctx.fill();
      } else {
        const color = val === 1 ? P1_COLOR : P2_COLOR;
        const isWin = winCells && winCells.some(([wr,wc]) => wr === r && wc === c);
        if (isWin) {
          const pulse = 0.7 + 0.3 * Math.sin(animTick * 0.15);
          ctx.shadowColor = color; ctx.shadowBlur = 25 * pulse;
        } else {
          ctx.shadowColor = color; ctx.shadowBlur = 8;
        }
        const grad = ctx.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, CELL * 0.42);
        grad.addColorStop(0, lighten(color, 40));
        grad.addColorStop(1, color);
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(cx, cy, CELL * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
  }

  // Drop animation
  if (dropAnim) {
    const da = dropAnim;
    da.y = Math.min(da.y + 22, da.targetY);
    const cx = PAD + da.col * CELL + CELL / 2;
    const color = da.player === 1 ? P1_COLOR : P2_COLOR;
    const grad = ctx.createRadialGradient(cx - 5, da.y - 5, 2, cx, da.y, CELL * 0.42);
    grad.addColorStop(0, lighten(color, 40));
    grad.addColorStop(1, color);
    ctx.fillStyle = grad;
    ctx.shadowColor = color; ctx.shadowBlur = 15;
    ctx.beginPath(); ctx.arc(cx, da.y, CELL * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  requestAnimationFrame(draw);
}

function lighten(hex, amount) {
  const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  return `rgb(${Math.min(255,r+amount)},${Math.min(255,g+amount)},${Math.min(255,b+amount)})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arcTo(x+w, y, x+w, y+r, r);
  ctx.lineTo(x+w, y+h-r); ctx.arcTo(x+w, y+h, x+w-r, y+h, r);
  ctx.lineTo(x+r, y+h); ctx.arcTo(x, y+h, x, y+h-r, r);
  ctx.lineTo(x, y+r); ctx.arcTo(x, y, x+r, y, r);
  ctx.closePath();
}

draw();
resetGame();
