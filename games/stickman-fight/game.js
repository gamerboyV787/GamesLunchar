// ===== Stickman Fight – Game Engine =====

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Parse URL params
const params = new URLSearchParams(window.location.search);
const MODE = params.get('mode') || 'bot';        // bot | local | online
const DIFFICULTY = params.get('diff') || 'medium'; // easy | medium | hard
const ROOM_CODE = params.get('room') || '';
const ROLE = params.get('role') || 'guest';       // host | guest

// Update UI labels
document.getElementById('modeLabel').textContent =
  MODE === 'bot' ? `🤖 vs KI (${DIFFICULTY})` : MODE === 'local' ? '👥 Lokal' : '🌐 Online';
if (MODE !== 'local') document.getElementById('p2Controls').style.display = 'none';
if (MODE === 'bot') document.getElementById('p1Name').textContent = 'Du';
if (MODE === 'bot') document.getElementById('p2Name').textContent = `KI (${DIFFICULTY})`;

// === Physics constants ===
const GRAVITY = 0.55;
const JUMP_FORCE = -14.5;
const SPEED = 5.5;
const FRICTION = 0.78;
const GROUND_Y = 455;
const W = 1000, H = 500;

// === Platforms ===
const PLATFORMS = [
  { x: 200, y: 330, w: 180, h: 16 },
  { x: 610, y: 330, w: 180, h: 16 },
  { x: 400, y: 240, w: 200, h: 16 },
];

// === Particle system ===
const particles = [];
class Particle {
  constructor(x, y, color, vx = 0, vy = 0, size = 4, life = 1) {
    this.x = x; this.y = y; this.color = color;
    this.vx = vx + (Math.random() - 0.5) * 5;
    this.vy = vy + (Math.random() - 0.5) * 5;
    this.size = size; this.life = life; this.maxLife = life;
  }
  update() {
    this.x += this.vx; this.y += this.vy;
    this.vy += 0.15; this.vx *= 0.95;
    this.life -= 0.035;
  }
  draw() {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
    ctx.fillStyle = this.color;
    ctx.shadowColor = this.color; ctx.shadowBlur = 6;
    const s = this.size * (this.life / this.maxLife);
    ctx.beginPath(); ctx.arc(this.x, this.y, s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
function burst(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count;
    particles.push(new Particle(x, y, color,
      Math.cos(angle) * (Math.random() * 4 + 2),
      Math.sin(angle) * (Math.random() * 4 + 2),
      Math.random() * 5 + 2, Math.random() * 0.6 + 0.4));
  }
}

// === Stickman class ===
class Stickman {
  constructor(x, y, color, name) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.onGround = false;
    this.health = 100; this.maxHealth = 100;
    this.stamina = 100; this.maxStamina = 100;
    this.color = color; this.name = name;
    this.facing = 1;
    this.roundWins = 0;

    // Attack state
    this.attackType = null; // null | 'light' | 'heavy' | 'special'
    this.attackFrame = 0;
    this.attackCooldown = 0;
    this.attackHit = false; // prevent multi-hit

    // Defense
    this.isBlocking = false;
    this.blockCooldown = 0;

    // Hit reaction
    this.isHit = false; this.hitTimer = 0;

    // Animation
    this.walkCycle = 0;
    this.animTick = 0;

    // Combo
    this.comboCount = 0; this.comboTimer = 0;
  }

  get hitbox() {
    return { x: this.x - 20, y: this.y - 80, w: 40, h: 80 };
  }

  get attackHitbox() {
    if (!this.attackType) return null;
    const f = this.facing;
    switch (this.attackType) {
      case 'light':
        if (this.attackFrame < 6 || this.attackFrame > 16) return null;
        return { x: this.x + f * 15, y: this.y - 65, w: 55 * f, h: 30, damage: 10 + this.comboCount * 2, kb: 4, type: 'light' };
      case 'heavy':
        if (this.attackFrame < 14 || this.attackFrame > 26) return null;
        return { x: this.x + f * 10, y: this.y - 75, w: 70 * f, h: 55, damage: 26, kb: 11, type: 'heavy' };
      case 'special':
        if (this.attackFrame < 12 || this.attackFrame > 32) return null;
        return { x: this.x - 90, y: this.y - 85, w: 180, h: 85, damage: 32, kb: 9, type: 'special' };
      default: return null;
    }
  }

  update(opponent) {
    this.animTick++;
    this.vy += GRAVITY;
    this.x += this.vx;
    this.y += this.vy;
    this.vx *= FRICTION;

    // Ground
    this.onGround = false;
    if (this.y >= GROUND_Y) {
      this.y = GROUND_Y; this.vy = 0; this.onGround = true;
    }

    // Platforms
    for (const p of PLATFORMS) {
      if (this.vy > 0 && this.y - this.vy <= p.y && this.y >= p.y &&
          this.x + 18 > p.x && this.x - 18 < p.x + p.w) {
        this.y = p.y; this.vy = 0; this.onGround = true;
      }
    }

    // Bounds
    if (this.x < 22) { this.x = 22; this.vx = 0; }
    if (this.x > W - 22) { this.x = W - 22; this.vx = 0; }

    // Timers
    if (this.attackCooldown > 0) this.attackCooldown--;
    if (this.blockCooldown > 0) this.blockCooldown--;
    if (this.isHit) { this.hitTimer++; if (this.hitTimer > 16) { this.isHit = false; this.hitTimer = 0; } }
    if (this.comboTimer > 0) { this.comboTimer--; if (this.comboTimer <= 0) this.comboCount = 0; }

    // Attack advance
    if (this.attackType) {
      this.attackFrame++;
      const maxF = this.attackType === 'light' ? 24 : this.attackType === 'heavy' ? 34 : 50;
      if (this.attackFrame >= maxF) {
        this.attackType = null; this.attackFrame = 0; this.attackHit = false;
      }
    }

    // Stamina regen
    if (!this.isBlocking && this.stamina < 100) this.stamina = Math.min(100, this.stamina + 0.4);

    // Walk animation
    if (Math.abs(this.vx) > 0.5) this.walkCycle += 0.13; else this.walkCycle *= 0.88;

    // Face opponent
    if (opponent && !this.attackType) {
      if (Math.abs(opponent.x - this.x) > 3)
        this.facing = opponent.x > this.x ? 1 : -1;
    }
  }

  lightAttack() {
    if (this.attackType || this.attackCooldown > 0) return;
    this.attackType = 'light'; this.attackFrame = 0; this.attackHit = false;
    this.attackCooldown = 20; this.comboTimer = 60; this.comboCount++;
    if (this.comboCount > 5) this.comboCount = 5;
  }
  heavyAttack() {
    if (this.attackType || this.attackCooldown > 0) return;
    this.attackType = 'heavy'; this.attackFrame = 0; this.attackHit = false;
    this.attackCooldown = 38; this.comboCount = 0;
  }
  specialAttack() {
    if (this.attackType || this.attackCooldown > 0) return;
    this.attackType = 'special'; this.attackFrame = 0; this.attackHit = false;
    this.attackCooldown = 72; this.comboCount = 0;
  }
  jump() {
    if (this.onGround) { this.vy = JUMP_FORCE; }
  }
  moveLeft() { this.vx -= SPEED; this.facing = -1; }
  moveRight() { this.vx += SPEED; this.facing = 1; }
  block(on) { this.isBlocking = on && this.blockCooldown === 0; }

  takeDamage(dmg, kb, dir, type) {
    if (this.isBlocking && this.stamina > 0) {
      const staminaCost = dmg * 2;
      this.stamina = Math.max(0, this.stamina - staminaCost);
      dmg = Math.floor(dmg * 0.15);
      this.blockCooldown = 8;
      burst(this.x + dir * 30, this.y - 40, '#00aaff', 6);
    } else {
      this.isHit = true; this.hitTimer = 0;
      burst(this.x, this.y - 40, this.color, 8);
    }
    this.health = Math.max(0, this.health - dmg);
    this.vx = dir * kb;
    this.vy -= 2;
    return dmg;
  }

  draw() {
    const x = this.x, y = this.y;
    const f = this.facing;

    // Flash on hit
    const flashOn = this.isHit && this.hitTimer % 4 < 2;
    const drawColor = flashOn ? '#ffffff' : this.color;

    ctx.save();
    ctx.strokeStyle = drawColor;
    ctx.fillStyle = drawColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = this.color;
    ctx.shadowBlur = flashOn ? 30 : 14;

    const breathe = Math.sin(this.animTick * 0.06) * 1.5;
    const walk = Math.sin(this.walkCycle) * 15;
    const headY = y - 73 + breathe;
    const shoulderY = y - 57;
    const hipY = y - 28;

    // Arm angles
    let la = { x: 0, y: 0 }, ra = { x: 0, y: 0 };
    if (this.attackType === 'light' && this.attackFrame > 5) {
      const ext = Math.min(1, (this.attackFrame - 5) / 8);
      la = { x: x + f * 58 * ext, y: shoulderY + 5 };
      ra = { x: x - f * 15, y: shoulderY + 18 };
    } else if (this.attackType === 'heavy' && this.attackFrame > 12) {
      const ext = Math.min(1, (this.attackFrame - 12) / 10);
      la = { x: x + f * 68 * ext, y: shoulderY - 15 + 30 * ext };
      ra = { x: x + f * 52 * ext, y: shoulderY + 20 * ext };
    } else if (this.attackType === 'special') {
      const ang = (this.attackFrame / 50) * Math.PI * 5;
      la = { x: x + Math.cos(ang) * 42, y: shoulderY + Math.sin(ang) * 28 };
      ra = { x: x - Math.cos(ang) * 42, y: shoulderY - Math.sin(ang) * 28 };
    } else if (this.isBlocking) {
      la = { x: x + f * 26, y: y - 65 };
      ra = { x: x + f * 16, y: y - 48 };
    } else {
      const sw = Math.sin(this.walkCycle);
      la = { x: x + sw * 22 * f, y: shoulderY + Math.cos(this.walkCycle) * 10 + 10 };
      ra = { x: x - sw * 22 * f, y: shoulderY - Math.cos(this.walkCycle) * 10 + 10 };
    }

    // Leg positions
    const ll = { x: x + Math.sin(this.walkCycle) * 18, y: this.onGround ? y : y - 8 };
    const rl = { x: x - Math.sin(this.walkCycle) * 18, y: this.onGround ? y : y - 3 };

    // Draw legs
    ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(ll.x, ll.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(rl.x, rl.y); ctx.stroke();
    // Body
    ctx.beginPath(); ctx.moveTo(x, shoulderY); ctx.lineTo(x, hipY); ctx.stroke();
    // Arms
    ctx.beginPath(); ctx.moveTo(x, shoulderY); ctx.lineTo(la.x, la.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, shoulderY); ctx.lineTo(ra.x, ra.y); ctx.stroke();
    // Head
    ctx.beginPath(); ctx.arc(x, headY, 15, 0, Math.PI * 2); ctx.fill();

    // Face
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#08081a'; ctx.lineWidth = 2;
    // Eye
    ctx.fillStyle = '#08081a';
    ctx.beginPath(); ctx.arc(x + f * 5, headY - 3, 3.5, 0, Math.PI * 2); ctx.fill();
    // Angry brow
    ctx.beginPath(); ctx.moveTo(x + f * 2, headY - 8); ctx.lineTo(x + f * 10, headY - 11); ctx.stroke();
    // Mouth
    ctx.beginPath(); ctx.moveTo(x + f * 3, headY + 6); ctx.lineTo(x + f * 9, headY + 4); ctx.stroke();

    // Block shield
    if (this.isBlocking) {
      ctx.strokeStyle = '#00aaff'; ctx.lineWidth = 3;
      ctx.shadowColor = '#00aaff'; ctx.shadowBlur = 20;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(x + f * 22, y - 48, 38, -Math.PI * 0.55, Math.PI * 0.55, f < 0);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Special effect – spinning aura
    if (this.attackType === 'special') {
      const ang = (this.attackFrame / 50) * Math.PI * 5;
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      ctx.globalAlpha = 0.5;
      ctx.shadowColor = this.color; ctx.shadowBlur = 25;
      ctx.beginPath();
      ctx.arc(x, y - 40, 50 + Math.sin(ang * 2) * 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // Combo counter above head
    if (this.comboCount > 1) {
      ctx.save();
      ctx.font = `bold ${14 + this.comboCount}px sans-serif`;
      ctx.fillStyle = '#ffcc00';
      ctx.shadowColor = '#ffcc00'; ctx.shadowBlur = 10;
      ctx.textAlign = 'center';
      ctx.fillText(`${this.comboCount}x COMBO!`, x, y - 100);
      ctx.restore();
    }
  }
}

// ========== Game State ==========
let p1, p2;
let gameTimer = 60;
let timerInterval = null;
let currentRound = 1;
let maxRounds = 3; // first to 2 wins
let gamePhase = 'countdown'; // countdown | fighting | round_end | game_over
let countdownVal = 3;

const keys = {};
document.addEventListener('keydown', e => { keys[e.code] = true; });
document.addEventListener('keyup',   e => { keys[e.code] = false; });

// ========== Online Multiplayer (PeerJS – no server needed) ==========
let peer = null;
let conn = null;
let myPlayerNum = ROLE === 'host' ? 1 : 2;
let online = MODE === 'online';

if (online) {
  const connectScreen = document.getElementById('connectingScreen');
  const connectMsg = document.getElementById('connectMsg');
  const connectCode = document.getElementById('connectCode');
  connectScreen.classList.remove('hidden');

  const PEER_ID = 'gameslu-' + ROOM_CODE;

  if (ROLE === 'host') {
    connectCode.textContent = ROOM_CODE;
    connectMsg.textContent = 'Warte auf Mitspieler…';
    peer = new Peer(PEER_ID);
    peer.on('open', () => {
      connectMsg.textContent = 'Bereit! Teile den Code mit deinem Freund.';
    });
    peer.on('connection', (c) => {
      conn = c;
      conn.on('open', () => {
        conn.send({ type: 'start', playerNum: 2 });
        connectScreen.classList.add('hidden');
        initGame();
      });
      conn.on('data', (data) => handleOpponentInput(data));
      conn.on('close', () => showMessage('Gegner hat die Verbindung getrennt!'));
    });
    peer.on('error', (err) => {
      connectMsg.textContent = `Fehler: ${err.type} – bitte Seite neu laden.`;
    });
  } else {
    // Guest
    connectCode.textContent = ROOM_CODE;
    connectMsg.textContent = 'Verbinde mit Host…';
    peer = new Peer();
    peer.on('open', () => {
      conn = peer.connect(PEER_ID, { reliable: true });
      conn.on('open', () => {
        connectMsg.textContent = 'Verbunden!';
      });
      conn.on('data', (data) => {
        if (data.type === 'start') {
          connectScreen.classList.add('hidden');
          initGame();
        } else {
          handleOpponentInput(data);
        }
      });
      conn.on('close', () => showMessage('Gegner hat die Verbindung getrennt!'));
      conn.on('error', (err) => { connectMsg.textContent = `Verbindungsfehler: ${err}`; });
    });
    peer.on('error', (err) => {
      connectMsg.textContent = `Fehler: ${err.type}. Ist der Code richtig?`;
    });
  }
} else {
  initGame();
}

function handleOpponentInput(data) {
  const opp = myPlayerNum === 1 ? p2 : p1;
  if (!opp) return;
  if (data.left)  opp.moveLeft();
  if (data.right) opp.moveRight();
  if (data.jump)  opp.jump();
  if (data.light) opp.lightAttack();
  if (data.heavy) opp.heavyAttack();
  if (data.special) opp.specialAttack();
  opp.block(data.block);
  // Sync position for accuracy
  if (data.x !== undefined) { opp.x = data.x; opp.y = data.y; opp.vx = data.vx; opp.vy = data.vy; }
}

function sendInput(inputObj) {
  if (online && conn && conn.open) conn.send(inputObj);
}

// ========== Init / Restart ==========
function initGame() {
  p1 = new Stickman(200, GROUND_Y, '#00ff88', MODE === 'bot' ? 'Du' : 'Spieler 1');
  p2 = new Stickman(800, GROUND_Y, '#ff4466', MODE === 'bot' ? 'KI' : 'Spieler 2');
  p1.facing = 1; p2.facing = -1;
  document.getElementById('p1Name').textContent = p1.name;
  document.getElementById('p2Name').textContent = p2.name;
  currentRound = 1;
  p1.roundWins = 0; p2.roundWins = 0;
  updateRoundDots();
  startRound();
}

function startRound() {
  p1.health = 100; p2.health = 100;
  p1.stamina = 100; p2.stamina = 100;
  p1.x = 200; p1.y = GROUND_Y; p1.vx = 0; p1.vy = 0; p1.attackType = null;
  p2.x = 800; p2.y = GROUND_Y; p2.vx = 0; p2.vy = 0; p2.attackType = null;
  p1.facing = 1; p2.facing = -1;
  particles.length = 0;
  gamePhase = 'countdown';
  countdownVal = 3;
  gameTimer = 60;
  document.getElementById('roundInfo').textContent = `Runde ${currentRound}`;
  document.getElementById('fightInfo').textContent = '';
  stopTimer();
  runCountdown();
}

function runCountdown() {
  const overlay = document.getElementById('countdownOverlay');
  const text = document.getElementById('countdownText');
  overlay.classList.remove('hidden');

  const doCount = (val) => {
    if (val === 0) {
      text.textContent = 'FIGHT!';
      text.style.color = '#00ff88';
      setTimeout(() => {
        overlay.classList.add('hidden');
        gamePhase = 'fighting';
        startTimer();
      }, 700);
    } else {
      text.textContent = val;
      text.style.color = '#ffffff';
      setTimeout(() => doCount(val - 1), 900);
    }
  };
  doCount(countdownVal);
}

function startTimer() {
  stopTimer();
  timerInterval = setInterval(() => {
    if (gamePhase !== 'fighting') return;
    gameTimer--;
    document.getElementById('timerDisplay').textContent = gameTimer;
    if (gameTimer <= 0) endRoundByTime();
  }, 1000);
}
function stopTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

function endRoundByTime() {
  const winner = p1.health >= p2.health ? 'p1' : 'p2';
  endRound(winner, 'Zeit abgelaufen!');
}

function endRound(winner, reason = '') {
  gamePhase = 'round_end';
  stopTimer();

  if (winner === 'p1') { p1.roundWins++; } else { p2.roundWins++; }
  updateRoundDots();

  const winnerName = winner === 'p1' ? p1.name : p2.name;
  document.getElementById('roundWinner').textContent = `${winnerName} gewinnt Runde ${currentRound}!`;
  document.getElementById('roundSub').textContent = reason || 'K.O.!';

  const overlay = document.getElementById('roundOverlay');
  overlay.classList.remove('hidden');

  burst(winner === 'p1' ? p1.x : p2.x, (winner === 'p1' ? p1.y : p2.y) - 40,
        winner === 'p1' ? '#00ff88' : '#ff4466', 20);

  setTimeout(() => {
    overlay.classList.add('hidden');
    if (p1.roundWins >= 2 || p2.roundWins >= 2 || currentRound >= maxRounds) {
      endGame();
    } else {
      currentRound++;
      startRound();
    }
  }, 2200);
}

function endGame() {
  gamePhase = 'game_over';
  const winner = p1.roundWins > p2.roundWins ? p1 : p2;
  document.getElementById('gameWinner').textContent = `🏆 ${winner.name} gewinnt!`;
  document.getElementById('gameOverOverlay').classList.remove('hidden');
}

function restartGame() {
  document.getElementById('gameOverOverlay').classList.add('hidden');
  initGame();
}

function updateRoundDots() {
  ['p1r1','p1r2'].forEach((id, i) => {
    document.getElementById(id).classList.toggle('won', i < p1.roundWins);
  });
  ['p2r1','p2r2'].forEach((id, i) => {
    document.getElementById(id).classList.toggle('won', i < p2.roundWins);
  });
}

function showMessage(msg) {
  document.getElementById('fightInfo').textContent = msg;
}

// ========== Input Handling ==========
function handleP1Input() {
  if (gamePhase !== 'fighting') return;
  const inp = {
    left: keys['KeyA'], right: keys['KeyD'],
    jump: false, light: false, heavy: false, special: false,
    block: keys['Space'],
    x: p1.x, y: p1.y, vx: p1.vx, vy: p1.vy
  };

  if (keys['KeyA']) p1.moveLeft();
  if (keys['KeyD']) p1.moveRight();
  if (keys['KeyW'] && !prevKeys['KeyW']) { p1.jump(); inp.jump = true; }
  if (keys['KeyJ'] && !prevKeys['KeyJ']) { p1.lightAttack(); inp.light = true; }
  if (keys['KeyK'] && !prevKeys['KeyK']) { p1.heavyAttack(); inp.heavy = true; }
  if (keys['KeyL'] && !prevKeys['KeyL']) { p1.specialAttack(); inp.special = true; }
  p1.block(keys['Space']);

  if (online && myPlayerNum === 1) sendInput(inp);
}

function handleP2Input() {
  if (gamePhase !== 'fighting') return;
  const inp = {
    left: keys['ArrowLeft'], right: keys['ArrowRight'],
    jump: false, light: false, heavy: false, special: false,
    block: keys['Numpad0'],
    x: p2.x, y: p2.y, vx: p2.vx, vy: p2.vy
  };

  if (keys['ArrowLeft']) p2.moveLeft();
  if (keys['ArrowRight']) p2.moveRight();
  if (keys['ArrowUp'] && !prevKeys['ArrowUp']) { p2.jump(); inp.jump = true; }
  if (keys['Numpad1'] && !prevKeys['Numpad1']) { p2.lightAttack(); inp.light = true; }
  if (keys['Numpad2'] && !prevKeys['Numpad2']) { p2.heavyAttack(); inp.heavy = true; }
  if (keys['Numpad3'] && !prevKeys['Numpad3']) { p2.specialAttack(); inp.special = true; }
  p2.block(keys['Numpad0']);

  if (online && myPlayerNum === 2) sendInput(inp);
}

// ========== Bot AI ==========
const botState = { jumpTimer: 0, attackTimer: 0, blockTimer: 0, retreatTimer: 0 };

function updateBot() {
  if (gamePhase !== 'fighting') return;
  const bot = p2, player = p1;
  const dist = player.x - bot.x;
  const absDist = Math.abs(dist);
  const dir = Math.sign(dist);

  botState.attackTimer = Math.max(0, botState.attackTimer - 1);
  botState.jumpTimer = Math.max(0, botState.jumpTimer - 1);
  botState.blockTimer = Math.max(0, botState.blockTimer - 1);
  botState.retreatTimer = Math.max(0, botState.retreatTimer - 1);

  // Difficulty settings
  const reactionSpeed = DIFFICULTY === 'easy' ? 0.25 : DIFFICULTY === 'medium' ? 0.55 : 0.85;
  const attackRange = DIFFICULTY === 'easy' ? 70 : 90;
  const blockChance = DIFFICULTY === 'easy' ? 0.01 : DIFFICULTY === 'medium' ? 0.04 : 0.08;
  const jumpChance = DIFFICULTY === 'easy' ? 0.004 : 0.012;
  const specialChance = DIFFICULTY === 'hard' ? 0.015 : 0.005;

  // Blocking when being attacked
  if (player.attackType && absDist < 120 && Math.random() < blockChance && botState.blockTimer <= 0) {
    bot.block(true);
    botState.blockTimer = 20;
  } else {
    bot.block(false);
  }

  // Random jump
  if (Math.random() < jumpChance && bot.onGround && botState.jumpTimer <= 0) {
    bot.jump(); botState.jumpTimer = 60;
  }

  // Movement
  if (Math.random() < reactionSpeed) {
    if (absDist > attackRange + 20) {
      dir > 0 ? bot.moveRight() : bot.moveLeft();
    } else if (absDist < attackRange - 20 && DIFFICULTY !== 'easy') {
      dir > 0 ? bot.moveLeft() : bot.moveRight();
    }
  }

  // Attack
  if (absDist < attackRange && botState.attackTimer <= 0 && Math.random() < reactionSpeed * 0.6) {
    const r = Math.random();
    if (r < specialChance && DIFFICULTY === 'hard') {
      bot.specialAttack(); botState.attackTimer = 80;
    } else if (r < 0.2) {
      bot.heavyAttack(); botState.attackTimer = 40;
    } else {
      bot.lightAttack(); botState.attackTimer = 22;
    }
  }

  // Hard: use platforms
  if (DIFFICULTY === 'hard' && Math.random() < 0.008 && bot.onGround && botState.jumpTimer <= 0) {
    const closePlatform = PLATFORMS.find(p => Math.abs(p.x + p.w / 2 - bot.x) < 200);
    if (closePlatform) { bot.jump(); botState.jumpTimer = 90; }
  }
}

// ========== Collision Detection ==========
function checkAttacks() {
  checkAttack(p1, p2);
  checkAttack(p2, p1);
}

function checkAttack(attacker, defender) {
  if (!attacker.attackType || attacker.attackHit) return;
  const ah = attacker.attackHitbox;
  if (!ah) return;
  const dh = defender.hitbox;

  // AABB overlap (handle negative widths)
  const ax1 = Math.min(ah.x, ah.x + ah.w), ax2 = Math.max(ah.x, ah.x + ah.w);
  const dx1 = dh.x, dx2 = dh.x + dh.w;
  const ay1 = ah.y, ay2 = ah.y + ah.h;
  const dy1 = dh.y, dy2 = dh.y + dh.h;

  if (ax2 > dx1 && ax1 < dx2 && ay2 > dy1 && ay1 < dy2) {
    const dir = attacker.x < defender.x ? 1 : -1;
    const dealtDmg = defender.takeDamage(ah.damage, ah.kb, dir, ah.type);
    attacker.attackHit = true;

    // Hit stop effect
    attacker.vx *= 0.3;

    // Show damage number
    showDamageNumber(defender.x, defender.y - 80, dealtDmg);
  }
}

const dmgNumbers = [];
function showDamageNumber(x, y, val) {
  dmgNumbers.push({ x, y, val, life: 1, vy: -2 });
}

// ========== Drawing ==========
function drawBackground() {
  // Sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#060614');
  grad.addColorStop(1, '#0d0d28');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Stars
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  for (let i = 0; i < 80; i++) {
    const sx = ((i * 137 + 7) % W);
    const sy = ((i * 89 + 13) % (H * 0.7));
    const s = 0.5 + (i % 3) * 0.5;
    ctx.beginPath(); ctx.arc(sx, sy, s, 0, Math.PI * 2); ctx.fill();
  }

  // Ground
  const groundGrad = ctx.createLinearGradient(0, GROUND_Y, 0, H);
  groundGrad.addColorStop(0, '#1a1a40');
  groundGrad.addColorStop(1, '#0d0d20');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

  // Ground glow line
  ctx.strokeStyle = 'rgba(0,255,136,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, GROUND_Y); ctx.lineTo(W, GROUND_Y); ctx.stroke();

  // Grid lines on ground
  ctx.strokeStyle = 'rgba(50,50,120,0.3)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < W; gx += 60) {
    ctx.beginPath();
    ctx.moveTo(gx, GROUND_Y);
    ctx.lineTo(gx - 20, H);
    ctx.stroke();
  }
}

function drawPlatforms() {
  for (const p of PLATFORMS) {
    // Glow
    ctx.shadowColor = '#00aaff'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#1a1a40';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = '#2a2a60';
    ctx.fillRect(p.x, p.y, p.w, 4);
    ctx.strokeStyle = '#00aaff';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.w, p.y); ctx.stroke();
    ctx.shadowBlur = 0;
  }
}

function drawHUD() {
  // Health / stamina bars via DOM
  document.getElementById('p1Health').style.width = p1.health + '%';
  document.getElementById('p2Health').style.width = p2.health + '%';
  document.getElementById('p1Stamina').style.width = p1.stamina + '%';
  document.getElementById('p2Stamina').style.width = p2.stamina + '%';

  // Health bar color
  const p1h = document.getElementById('p1Health');
  p1h.style.background = p1.health > 50 ? 'linear-gradient(90deg,#00ff88,#00cc66)' :
                          p1.health > 25 ? 'linear-gradient(90deg,#ffcc00,#ff8800)' :
                          'linear-gradient(90deg,#ff6688,#ff2244)';
  const p2h = document.getElementById('p2Health');
  p2h.style.background = p2.health > 50 ? 'linear-gradient(90deg,#ff6688,#ff4466)' :
                          p2.health > 25 ? 'linear-gradient(90deg,#ffcc00,#ff8800)' :
                          'linear-gradient(90deg,#ff2244,#cc0022)';
}

function drawDamageNumbers() {
  for (let i = dmgNumbers.length - 1; i >= 0; i--) {
    const d = dmgNumbers[i];
    d.y += d.vy;
    d.vy += 0.05;
    d.life -= 0.03;
    if (d.life <= 0) { dmgNumbers.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = d.life;
    ctx.font = `bold ${16 + d.val}px sans-serif`;
    ctx.fillStyle = '#ffcc00';
    ctx.shadowColor = '#ffcc00'; ctx.shadowBlur = 8;
    ctx.textAlign = 'center';
    ctx.fillText(`-${d.val}`, d.x, d.y);
    ctx.restore();
  }
}

// ========== Previous keys (for one-shot detection) ==========
let prevKeys = {};

// ========== Main Loop ==========
let lastTime = 0;
function gameLoop(ts) {
  const dt = Math.min(ts - lastTime, 50);
  lastTime = ts;

  // Clear
  ctx.clearRect(0, 0, W, H);
  drawBackground();
  drawPlatforms();

  if (p1 && p2) {
    // Input
    if (!online || myPlayerNum === 1) handleP1Input();
    if (MODE === 'local') handleP2Input();
    if (MODE === 'bot') updateBot();

    // Physics
    p1.update(p2);
    p2.update(p1);

    // Collision
    if (gamePhase === 'fighting') {
      checkAttacks();
      // Check KO
      if (p1.health <= 0) endRound('p2', 'K.O.!');
      else if (p2.health <= 0) endRound('p1', 'K.O.!');
    }

    // Draw
    p1.draw();
    p2.draw();
    drawHUD();
  }

  // Particles
  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].update();
    particles[i].draw();
    if (particles[i].life <= 0) particles.splice(i, 1);
  }

  drawDamageNumbers();

  // Update prevKeys
  prevKeys = { ...keys };

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
