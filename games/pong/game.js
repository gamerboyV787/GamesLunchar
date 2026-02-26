// ===== Pong =====
const params = new URLSearchParams(window.location.search);
const MODE = params.get('mode') || 'bot';
const DIFFICULTY = params.get('diff') || 'medium';
const ROOM_CODE = params.get('room') || '';
const ROLE = params.get('role') || 'guest';

document.getElementById('modeLabel').textContent =
  MODE === 'bot' ? `🤖 vs KI (${DIFFICULTY})` : MODE === 'local' ? '👥 Lokal' : '🌐 Online';

const canvas = document.getElementById('pongCanvas');
const ctx = canvas.getContext('2d');
const W = 900, H = 500;
const PADDLE_W = 14, PADDLE_H = 90, PADDLE_SPEED = 7;
const BALL_SIZE = 10;
const WIN_SCORE = 7;

if (MODE === 'bot') {
  document.getElementById('p1Name').textContent = 'Du';
  document.getElementById('p2Name').textContent = 'KI';
  document.getElementById('p1CtrlLabel').textContent = 'Du';
  document.getElementById('p2ctrl').style.display = 'none';
}
if (MODE === 'online') {
  document.getElementById('p2ctrl').style.display = 'none';
}

let p1 = { x: 20, y: H/2 - PADDLE_H/2, score: 0, vy: 0 };
let p2 = { x: W - 20 - PADDLE_W, y: H/2 - PADDLE_H/2, score: 0, vy: 0 };
let ball = { x: W/2, y: H/2, vx: 0, vy: 0, speed: 6 };
let gameRunning = false;
let particles = [];

// Online (PeerJS)
let peer = null, conn = null;
let myPlayer = ROLE === 'host' ? 1 : 2;
let online = MODE === 'online';

if (online) {
  document.getElementById('connectingScreen').classList.remove('hidden');
  document.getElementById('connectCode').textContent = ROOM_CODE;
  document.getElementById('startOverlay').classList.add('hidden');
  const PEER_ID = 'gameslu-' + ROOM_CODE;

  if (ROLE === 'host') {
    document.getElementById('connectMsg').textContent = 'Warte auf Mitspieler…';
    peer = new Peer(PEER_ID);
    peer.on('connection', (c) => {
      conn = c;
      conn.on('open', () => {
        conn.send({ type: 'start' });
        document.getElementById('connectingScreen').classList.add('hidden');
        document.getElementById('startOverlay').classList.remove('hidden');
      });
      conn.on('data', handlePeerData);
      conn.on('close', () => { document.getElementById('startSub').textContent = 'Gegner getrennt!'; });
    });
    peer.on('error', (err) => { document.getElementById('connectMsg').textContent = `Fehler: ${err.type}`; });
  } else {
    document.getElementById('connectMsg').textContent = 'Verbinde mit Host…';
    peer = new Peer();
    peer.on('open', () => {
      conn = peer.connect(PEER_ID, { reliable: false }); // unreliable = lower latency for pong
      conn.on('data', (data) => {
        if (data.type === 'start') {
          document.getElementById('connectingScreen').classList.add('hidden');
          document.getElementById('startOverlay').classList.remove('hidden');
          document.getElementById('p1CtrlLabel').textContent = 'Gegner';
          document.getElementById('p2ctrl').style.display = 'flex';
          document.getElementById('p2CtrlLabel').textContent = 'Du';
        } else { handlePeerData(data); }
      });
      conn.on('close', () => { document.getElementById('startSub').textContent = 'Gegner getrennt!'; });
    });
    peer.on('error', (err) => { document.getElementById('connectMsg').textContent = `Fehler: ${err.type}. Code richtig?`; });
  }
} else {
  document.getElementById('startOverlay').classList.remove('hidden');
}

function handlePeerData(data) {
  if (data.paddleY !== undefined) {
    const opp = myPlayer === 1 ? p2 : p1;
    opp.y = data.paddleY;
  }
  if (data.ballState && myPlayer === 2) {
    ball.x = W - data.ballState.x;
    ball.y = data.ballState.y;
    ball.vx = -data.ballState.vx;
    ball.vy = data.ballState.vy;
  }
}

const keys = {};
document.addEventListener('keydown', e => { keys[e.code] = true; if (['KeyW','KeyS','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault(); });
document.addEventListener('keyup', e => keys[e.code] = false);
document.addEventListener('keydown', e => { if (!gameRunning && ['KeyW','KeyS','ArrowUp','ArrowDown'].includes(e.code)) startGame(); });

function startGame() {
  document.getElementById('startOverlay').classList.add('hidden');
  document.getElementById('resultOverlay').classList.add('hidden');
  resetBall();
  gameRunning = true;
}

function resetBall(winner = 0) {
  ball.x = W / 2; ball.y = H / 2;
  ball.speed = 6;
  const dir = winner === 2 ? -1 : 1;
  const angle = (Math.random() * 0.6 - 0.3);
  ball.vx = dir * ball.speed * Math.cos(angle);
  ball.vy = ball.speed * Math.sin(angle);
}

function resetGame() {
  p1.score = 0; p2.score = 0;
  p1.y = H/2 - PADDLE_H/2; p2.y = H/2 - PADDLE_H/2;
  document.getElementById('p1Score').textContent = '0';
  document.getElementById('p2Score').textContent = '0';
  document.getElementById('resultOverlay').classList.add('hidden');
  document.getElementById('startOverlay').classList.remove('hidden');
  gameRunning = false;
}

function showResult(player) {
  gameRunning = false;
  const name = player === 1 ? (MODE === 'bot' ? 'Du gewinnst' : 'Spieler 1 gewinnt') :
                               (MODE === 'bot' ? 'KI gewinnt' : 'Spieler 2 gewinnt');
  document.getElementById('resultText').textContent = `🏆 ${name}!`;
  document.getElementById('resultOverlay').classList.remove('hidden');
}

function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }

function addParticle(x, y, color) {
  for (let i = 0; i < 8; i++) {
    particles.push({
      x, y, color,
      vx: (Math.random() - 0.5) * 8,
      vy: (Math.random() - 0.5) * 8,
      life: 1,
      size: Math.random() * 5 + 2,
    });
  }
}

function updateGame() {
  if (!gameRunning) return;

  // P1 input
  if (!online || myPlayer === 1) {
    if (keys['KeyW']) p1.y -= PADDLE_SPEED;
    if (keys['KeyS']) p1.y += PADDLE_SPEED;
  }
  if (online && myPlayer === 2) {
    if (keys['ArrowUp']) p2.y -= PADDLE_SPEED;
    if (keys['ArrowDown']) p2.y += PADDLE_SPEED;
  }

  // P2 input (local)
  if (MODE === 'local') {
    if (keys['ArrowUp']) p2.y -= PADDLE_SPEED;
    if (keys['ArrowDown']) p2.y += PADDLE_SPEED;
  }

  // Bot AI
  if (MODE === 'bot') {
    const speed = DIFFICULTY === 'easy' ? 3 : DIFFICULTY === 'medium' ? 5.5 : 7.5;
    const errFactor = DIFFICULTY === 'easy' ? 60 : DIFFICULTY === 'medium' ? 25 : 5;
    const targetY = ball.y - PADDLE_H / 2 + (Math.random() - 0.5) * errFactor;
    if (p2.y + PADDLE_H / 2 < targetY) p2.y += Math.min(speed, targetY - p2.y - PADDLE_H / 2);
    else if (p2.y + PADDLE_H / 2 > targetY) p2.y -= Math.min(speed, p2.y + PADDLE_H / 2 - targetY);
  }

  p1.y = clamp(p1.y, 0, H - PADDLE_H);
  p2.y = clamp(p2.y, 0, H - PADDLE_H);

  // Send paddle position online
  if (online && gameRunning && conn && conn.open) {
    const myPaddle = myPlayer === 1 ? p1 : p2;
    conn.send({ paddleY: myPaddle.y });
    if (myPlayer === 1) {
      conn.send({ ballState: { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy } });
    }
  }

  // Ball movement
  ball.x += ball.vx;
  ball.y += ball.vy;

  // Top/bottom wall
  if (ball.y - BALL_SIZE < 0) { ball.y = BALL_SIZE; ball.vy *= -1; addParticle(ball.x, 0, '#ffffff'); }
  if (ball.y + BALL_SIZE > H) { ball.y = H - BALL_SIZE; ball.vy *= -1; addParticle(ball.x, H, '#ffffff'); }

  // P1 paddle
  if (ball.x - BALL_SIZE < p1.x + PADDLE_W && ball.x + BALL_SIZE > p1.x &&
      ball.y > p1.y && ball.y < p1.y + PADDLE_H && ball.vx < 0) {
    const relHit = (ball.y - (p1.y + PADDLE_H / 2)) / (PADDLE_H / 2);
    const angle = relHit * (Math.PI / 3.5);
    ball.speed = Math.min(ball.speed + 0.3, 16);
    ball.vx = ball.speed * Math.cos(angle);
    ball.vy = ball.speed * Math.sin(angle);
    ball.x = p1.x + PADDLE_W + BALL_SIZE;
    addParticle(ball.x, ball.y, '#00ff88');
  }

  // P2 paddle
  if (ball.x + BALL_SIZE > p2.x && ball.x - BALL_SIZE < p2.x + PADDLE_W &&
      ball.y > p2.y && ball.y < p2.y + PADDLE_H && ball.vx > 0) {
    const relHit = (ball.y - (p2.y + PADDLE_H / 2)) / (PADDLE_H / 2);
    const angle = Math.PI - relHit * (Math.PI / 3.5);
    ball.speed = Math.min(ball.speed + 0.3, 16);
    ball.vx = -ball.speed * Math.cos(relHit * (Math.PI / 3.5));
    ball.vy = ball.speed * Math.sin(relHit * (Math.PI / 3.5));
    ball.x = p2.x - BALL_SIZE;
    addParticle(ball.x, ball.y, '#ff4466');
  }

  // Scoring
  if (ball.x < 0) {
    p2.score++;
    document.getElementById('p2Score').textContent = p2.score;
    addParticle(0, ball.y, '#ff4466');
    if (p2.score >= WIN_SCORE) { showResult(2); return; }
    gameRunning = false;
    setTimeout(() => { resetBall(2); gameRunning = true; }, 1000);
  }
  if (ball.x > W) {
    p1.score++;
    document.getElementById('p1Score').textContent = p1.score;
    addParticle(W, ball.y, '#00ff88');
    if (p1.score >= WIN_SCORE) { showResult(1); return; }
    gameRunning = false;
    setTimeout(() => { resetBall(1); gameRunning = true; }, 1000);
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);

  // Background
  ctx.fillStyle = '#0a0a1a';
  ctx.fillRect(0, 0, W, H);

  // Center line
  ctx.setLineDash([12, 12]);
  ctx.strokeStyle = '#1a1a3a';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(W/2, 0); ctx.lineTo(W/2, H); ctx.stroke();
  ctx.setLineDash([]);

  // Paddles
  drawPaddle(p1.x, p1.y, '#00ff88');
  drawPaddle(p2.x, p2.y, '#ff4466');

  // Ball
  if (gameRunning) {
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 20;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_SIZE, 0, Math.PI * 2); ctx.fill();
    // Ball trail
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(ball.x - ball.vx, ball.y - ball.vy, BALL_SIZE * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath(); ctx.arc(ball.x - ball.vx*2, ball.y - ball.vy*2, BALL_SIZE * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy;
    p.vx *= 0.93; p.vy *= 0.93;
    p.life -= 0.04;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color; ctx.shadowBlur = 5;
    const s = p.size * p.life;
    ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  }

  updateGame();
  requestAnimationFrame(draw);
}

function drawPaddle(x, y, color) {
  const grad = ctx.createLinearGradient(x, y, x + PADDLE_W, y + PADDLE_H);
  grad.addColorStop(0, color);
  grad.addColorStop(1, `${color}88`);
  ctx.fillStyle = grad;
  ctx.shadowColor = color; ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.roundRect(x, y, PADDLE_W, PADDLE_H, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
}

draw();
