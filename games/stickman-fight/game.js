// ===== STICKMAN CLASH – Complete Clone =====
// Ragdoll physics · Mouse-aimed attacks · Weapon pickups · Shield system
'use strict';

// ── Canvas ──────────────────────────────────────────────────────────────────
const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;

// ── URL params ───────────────────────────────────────────────────────────────
const params     = new URLSearchParams(window.location.search);
const MODE       = params.get('mode') || 'bot';
const DIFFICULTY = params.get('diff') || 'medium';
const ROOM_CODE  = params.get('room') || '';
const ROLE       = params.get('role') || 'guest';

// ── UI labels ────────────────────────────────────────────────────────────────
document.getElementById('modeLabel').textContent =
  MODE === 'bot' ? `🤖 vs KI (${DIFFICULTY})` :
  MODE === 'local' ? '👥 Lokal' : '🌐 Online';
if (MODE !== 'local') document.getElementById('p2ctrl').style.display = 'none';
if (MODE === 'bot')   { document.getElementById('p1Name').textContent = 'Du'; document.getElementById('p2Name').textContent = 'KI'; }

// ── Physics constants ─────────────────────────────────────────────────────────
const GRAVITY    = 0.58;
const JUMP_VEL   = -15;
const MOVE_SPD   = 5.2;
const FRIC_GND   = 0.80;
const FRIC_AIR   = 0.92;
const MAX_FALL   = 18;
const GROUND_Y   = 430;

// ── Arena platforms ───────────────────────────────────────────────────────────
const PLATS = [
  { x: 0,   y: GROUND_Y, w: W,   h: 40 },   // Main ground
  { x: 220, y: 315,      w: 175, h: 14 },   // Left mid
  { x: 605, y: 315,      w: 175, h: 14 },   // Right mid
  { x: 415, y: 210,      w: 170, h: 14 },   // Top center
];

// ── Weapons database ─────────────────────────────────────────────────────────
const WDATA = {
  fist:   { name:'Fäuste',       icon:'✊', color:'#ffaa32', range:58,  dmg:10, kb:5,  cd:18,  shakeR:8  },
  sword:  { name:'Schwert',      icon:'⚔️', color:'#aabbff', range:100, dmg:20, kb:7,  cd:28,  shakeR:12 },
  dagger: { name:'Dolch',        icon:'🗡️', color:'#ff8844', range:52,  dmg:13, kb:4,  cd:13,  shakeR:6  },
  hammer: { name:'Hammer',       icon:'🔨', color:'#aaaaaa', range:58,  dmg:35, kb:18, cd:45,  shakeR:18 },
  spear:  { name:'Speer',        icon:'↑',  color:'#ddaa44', range:118, dmg:18, kb:9,  cd:32,  shakeR:10 },
  scythe: { name:'Sense',        icon:'⚰️', color:'#8855ff', range:95,  dmg:22, kb:10, cd:35,  shakeR:12 },
  guitar: { name:'Gitarre',      icon:'🎸', color:'#ff6699', range:75,  dmg:16, kb:12, cd:30,  shakeR:14 },
  bomb:   { name:'Bombe',        icon:'💣', color:'#444444', range:0,   dmg:50, kb:22, cd:100, shakeR:20, thrown:true },
  gloves: { name:'Boxhandschuhe',icon:'🥊', color:'#ff4400', range:65,  dmg:28, kb:14, cd:38,  shakeR:15 },
};

// Pickup spawn positions (cycle, respawn after 20 s)
const PICKUP_DEFS = [
  { x:130,  y:GROUND_Y - 2, type:'sword'  },
  { x:870,  y:GROUND_Y - 2, type:'hammer' },
  { x:310,  y:308,          type:'dagger' },
  { x:690,  y:308,          type:'spear'  },
  { x:500,  y:203,          type:'scythe' },
  { x:380,  y:GROUND_Y - 2, type:'gloves' },
  { x:620,  y:GROUND_Y - 2, type:'guitar' },
  { x:500,  y:GROUND_Y - 2, type:'bomb'   },
];

let pickups = [];
function respawnPickups() {
  pickups = PICKUP_DEFS.map(d => ({ ...d, alive:true, bobT:Math.random()*Math.PI*2 }));
}
respawnPickups();

// ── Particles ─────────────────────────────────────────────────────────────────
const particles = [];
function burst(x, y, color, count=10, speed=6, big=false) {
  for (let i=0;i<count;i++) {
    const a = Math.random()*Math.PI*2;
    const s = speed * (0.5 + Math.random()*0.8);
    particles.push({
      x, y, vx: Math.cos(a)*s, vy: Math.sin(a)*s - 2,
      color, life:1, size: big ? 5+Math.random()*5 : 2+Math.random()*4
    });
  }
}
function ringBurst(x, y, color) {
  for (let i=0;i<16;i++) {
    const a = (Math.PI*2*i)/16;
    particles.push({ x, y, vx:Math.cos(a)*8, vy:Math.sin(a)*8-1, color, life:1, size:3 });
  }
}

// ── Screen shake ──────────────────────────────────────────────────────────────
let shakeAmt = 0;

// ── Spring point (ragdoll) ────────────────────────────────────────────────────
class SpringPt {
  constructor(x, y, stiff=0.24, damp=0.70) {
    this.x=x; this.y=y; this.vx=0; this.vy=0; this.s=stiff; this.d=damp;
  }
  moveTo(tx, ty) {
    this.vx = (this.vx + (tx-this.x)*this.s) * this.d;
    this.vy = (this.vy + (ty-this.y)*this.s) * this.d;
    this.x += this.vx; this.y += this.vy;
  }
  impulse(ix,iy) { this.vx+=ix; this.vy+=iy; }
  warp(x,y)      { this.x=x; this.y=y; this.vx=0; this.vy=0; }
}

// ── Stickman class ────────────────────────────────────────────────────────────
class Stickman {
  constructor(startX, name, isP2) {
    this.name  = name;
    this.isP2  = isP2;
    this.color = isP2 ? '#cc2222' : '#225522'; // tint for color variations (not body)
    this.reset(startX);
  }

  reset(x) {
    this.x = x; this.y = GROUND_Y;
    this.vx = 0; this.vy = 0;
    this.onGround = true;
    this.facing   = this.isP2 ? -1 : 1;

    this.hp  = 100; this.maxHp  = 100;
    this.sh  = 100; this.maxSh  = 100;
    this.blocking = false;

    this.weapon   = 'fist';
    this.atkCd    = 0;
    this.atkPhase = 0;   // 0=none, >0=frames into attack
    this.atkDir   = { x: this.facing, y: -0.1 };
    this.atkHit   = false;

    this.hurtTimer  = 0;
    this.roundWins  = 0;
    this.dead       = false;
    this.deadFrames = 0;

    this.walkPhase = 0;
    this.tick      = 0;

    // Ragdoll spring points
    const sp = (dx, dy, s=0.24, d=0.70) => new SpringPt(x+dx, GROUND_Y+dy, s, d);
    this.spHead  = sp(0, -70, 0.30, 0.68);
    this.spLHand = sp(-28, -44);
    this.spRHand = sp( 28, -44);
    this.spLFoot = sp(-12,  0,  0.28, 0.65);
    this.spRFoot = sp( 12,  0,  0.28, 0.65);
  }

  // ── Derived body anchors (no spring, rigid to root) ──
  get neck() { return { x: this.x, y: this.y - 58 }; }
  get shldr(){ return { x: this.x, y: this.y - 46 }; }
  get hip()  { return { x: this.x, y: this.y - 22 }; }

  // ── Input API ────────────────────────────────────────
  moveLeft()  { this.vx -= MOVE_SPD; this.facing = -1; }
  moveRight() { this.vx += MOVE_SPD; this.facing =  1; }
  jump() {
    if (!this.onGround) return;
    this.vy = JUMP_VEL; this.onGround = false;
    this.spLFoot.impulse(0, -9); this.spRFoot.impulse(0, -9);
  }
  doAttack(dirX, dirY) {
    if (this.atkCd > 0 || this.atkPhase > 0 || this.dead) return;
    const len = Math.hypot(dirX, dirY) || 1;
    this.atkDir  = { x: dirX/len, y: dirY/len };
    this.atkPhase = 1;
    this.atkCd    = WDATA[this.weapon].cd;
    this.atkHit   = false;
    if (dirX !== 0) this.facing = Math.sign(dirX);
  }
  pickUpWeapon(pickups) {
    if (this.weapon !== 'fist') return;
    for (const p of pickups) {
      if (!p.alive) continue;
      if (Math.abs(this.x-p.x)<48 && Math.abs(this.y-p.y)<52) {
        this.weapon = p.type; p.alive = false;
        burst(p.x, p.y, WDATA[p.type].color, 12, 5);
        return;
      }
    }
  }
  dropWeapon() {
    if (this.weapon === 'fist') return;
    pickups.push({ x:this.x+this.facing*35, y:this.y-5, type:this.weapon, alive:true, bobT:0, respawnIn:0 });
    this.weapon = 'fist';
  }
  setBlock(on) { this.blocking = on && this.sh > 0; }

  // ── Attack hitbox ────────────────────────────────────
  get atkHitbox() {
    if (!this.atkPhase) return null;
    const wd  = WDATA[this.weapon];
    const tot = wd.cd * 0.9;
    const t   = Math.min(1, this.atkPhase / (tot * 0.45));
    const prog = Math.sin(Math.PI * t);
    if (prog < 0.28) return null;
    const r = wd.range * 0.65 * prog;
    return {
      x: this.x + this.atkDir.x * r,
      y: this.y - 48 + this.atkDir.y * r * 0.6,
      radius: wd.shakeR * 0.9,
      dmg: wd.dmg, kb: wd.kb
    };
  }

  // ── Take damage ──────────────────────────────────────
  takeDamage(dmg, kbx, kby) {
    if (this.dead) return 0;
    if (this.blocking && this.sh > 0) {
      const reduced = Math.max(1, Math.floor(dmg * 0.12));
      this.sh = Math.max(0, this.sh - dmg * 2.5);
      burst(this.x, this.y-50, '#4488ff', 6, 4);
      dmg = reduced;
    } else {
      this.hurtTimer = 22;
      burst(this.x, this.y-40, '#ffcc00', 8, 6);
    }
    this.hp = Math.max(0, this.hp - dmg);
    this.vx += kbx; this.vy = Math.min(this.vy, kby);
    // Ragdoll impulse on all spring points
    [this.spHead, this.spLHand, this.spRHand, this.spLFoot, this.spRFoot].forEach(sp => {
      sp.impulse(kbx*0.7, kby*0.6 - 2);
    });
    if (this.hp <= 0) { this.dead = true; this.deadFrames = 0; }
    return dmg;
  }

  // ── Update ───────────────────────────────────────────
  update() {
    this.tick++;
    if (this.dead) { this._updateDead(); return; }

    // Physics
    this.vy += GRAVITY;
    if (this.vy > MAX_FALL) this.vy = MAX_FALL;
    this.x += this.vx; this.y += this.vy;

    // Platform collisions (falling onto top surface)
    this.onGround = false;
    for (const p of PLATS) {
      if (this.vy >= 0 &&
          this.y >= p.y && this.y - this.vy < p.y + 2 &&
          this.x >= p.x + 10 && this.x <= p.x + p.w - 10) {
        this.y = p.y; this.vy = 0; this.onGround = true; break;
      }
    }

    // Horizontal bounds
    if (this.x < 15)    { this.x = 15;    this.vx = 0; }
    if (this.x > W-15)  { this.x = W-15;  this.vx = 0; }

    // Friction
    this.vx *= this.onGround ? FRIC_GND : FRIC_AIR;

    // Timers
    if (this.atkCd    > 0) this.atkCd--;
    if (this.hurtTimer > 0) this.hurtTimer--;

    // Attack animation advance
    if (this.atkPhase > 0) {
      this.atkPhase++;
      if (this.atkPhase >= Math.floor(WDATA[this.weapon].cd * 0.92)) {
        this.atkPhase = 0; this.atkHit = false;
      }
    }

    // Shield regen
    if (!this.blocking && this.sh < this.maxSh) this.sh = Math.min(this.maxSh, this.sh + 0.38);

    // Walk animation
    this.walkPhase += Math.abs(this.vx) > 0.5 ? 0.13 : 0;
    this.walkPhase *= 0.98;

    // Update ragdoll springs
    this._updateSprings();
  }

  _updateSprings() {
    const wobble = this.hurtTimer > 0 ? 0.06 : 0.24;
    const damp   = this.hurtTimer > 0 ? 0.55 : 0.70;
    [this.spHead, this.spLHand, this.spRHand, this.spLFoot, this.spRFoot].forEach(sp => {
      sp.s = wobble; sp.d = damp;
    });

    const breathe = Math.sin(this.tick * 0.055) * 2;
    const leg     = Math.sin(this.walkPhase * Math.PI) * 20;
    const arm     = -leg * 0.55;

    // Head
    this.spHead.moveTo(this.x, this.y - 72 + breathe);

    // Hands
    let lhx, lhy, rhx, rhy;
    const wd  = WDATA[this.weapon];
    const tot = wd.cd * 0.9;
    const prog = this.atkPhase > 0 ?
      Math.sin(Math.PI * Math.min(1, this.atkPhase / (tot * 0.45))) : 0;
    const strikeLen = wd.range * 0.62 * prog;

    if (this.atkPhase > 0) {
      const hx = this.x + this.atkDir.x * strikeLen;
      const hy = this.y - 48 + this.atkDir.y * strikeLen * 0.55;
      if (this.facing >= 0) {
        rhx=hx; rhy=hy; lhx=this.x-22+arm; lhy=this.y-42;
      } else {
        lhx=hx; lhy=hy; rhx=this.x+22-arm; rhy=this.y-42;
      }
    } else if (this.blocking) {
      const bx = this.x + this.facing * 18;
      lhx=bx-14; lhy=this.y-64; rhx=bx+14; rhy=this.y-60;
    } else {
      lhx=this.x-22+arm; lhy=this.y-42+Math.abs(arm)*0.15;
      rhx=this.x+22-arm; rhy=this.y-42+Math.abs(arm)*0.15;
    }
    const atkStiff = this.atkPhase > 0 ? 0.55 : wobble;
    this.spLHand.s = atkStiff; this.spRHand.s = atkStiff;
    this.spLHand.moveTo(lhx, lhy); this.spRHand.moveTo(rhx, rhy);

    // Feet
    const fy = this.onGround ? this.y : this.y - 4;
    this.spLFoot.moveTo(this.x - 12 + leg, fy);
    this.spRFoot.moveTo(this.x + 12 - leg, fy);
  }

  _updateDead() {
    this.deadFrames++;
    // Go limp – all springs are very loose
    [this.spHead, this.spLHand, this.spRHand, this.spLFoot, this.spRFoot].forEach(sp => {
      sp.s = 0.04; sp.d = 0.75;
      sp.vy += GRAVITY * 0.5;
      sp.x += sp.vx; sp.y += sp.vy;
      if (sp.y > GROUND_Y + 15) { sp.y = GROUND_Y + 15; sp.vy *= -0.25; sp.vx *= 0.88; }
    });
    // Root also falls
    this.vy += GRAVITY * 0.4; this.y += this.vy;
    if (this.y >= GROUND_Y) { this.y = GROUND_Y; this.vy *= -0.15; }
    this.vx *= 0.9; this.x += this.vx;
    if (this.x < 15)   this.x = 15;
    if (this.x > W-15) this.x = W-15;
  }

  // ── Draw ─────────────────────────────────────────────
  draw() {
    const hurt  = this.hurtTimer > 0 && this.hurtTimer % 4 < 2;
    const bclr  = hurt ? '#dd2222' : '#111111';
    const lw    = 4.5;

    ctx.save();
    ctx.strokeStyle = bclr; ctx.fillStyle = bclr;
    ctx.lineWidth   = lw;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    const neck = this.neck, shldr = this.shldr, hip = this.hip;
    const sp = { h:this.spHead, lh:this.spLHand, rh:this.spRHand, lf:this.spLFoot, rf:this.spRFoot };

    // Legs (hip → knee → foot)
    const lkx = hip.x + (sp.lf.x - hip.x) * 0.52;
    const lky = hip.y + (sp.lf.y - hip.y) * 0.52 - 4;
    const rkx = hip.x + (sp.rf.x - hip.x) * 0.52;
    const rky = hip.y + (sp.rf.y - hip.y) * 0.52 - 4;
    ctx.beginPath(); ctx.moveTo(hip.x,hip.y); ctx.lineTo(lkx,lky); ctx.lineTo(sp.lf.x,sp.lf.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hip.x,hip.y); ctx.lineTo(rkx,rky); ctx.lineTo(sp.rf.x,sp.rf.y); ctx.stroke();

    // Body (neck → hip)
    ctx.beginPath(); ctx.moveTo(neck.x,neck.y); ctx.lineTo(hip.x,hip.y); ctx.stroke();

    // Arms (shoulder → elbow → hand)
    const lelx = shldr.x + (sp.lh.x - shldr.x)*0.50;
    const lely = shldr.y + (sp.lh.y - shldr.y)*0.50 - 3;
    const relx = shldr.x + (sp.rh.x - shldr.x)*0.50;
    const rely = shldr.y + (sp.rh.y - shldr.y)*0.50 - 3;
    ctx.beginPath(); ctx.moveTo(shldr.x,shldr.y); ctx.lineTo(lelx,lely); ctx.lineTo(sp.lh.x,sp.lh.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(shldr.x,shldr.y); ctx.lineTo(relx,rely); ctx.lineTo(sp.rh.x,sp.rh.y); ctx.stroke();

    // Head
    ctx.beginPath(); ctx.arc(sp.h.x, sp.h.y, 13, 0, Math.PI*2); ctx.fill();
    // Eyes
    ctx.fillStyle = hurt ? '#ff8888' : '#ffffff';
    ctx.beginPath(); ctx.arc(sp.h.x + this.facing*4.5, sp.h.y - 2, 3, 0, Math.PI*2); ctx.fill();
    // Eyebrow (angry)
    ctx.strokeStyle = bclr; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sp.h.x + this.facing*1.5, sp.h.y - 7.5);
    ctx.lineTo(sp.h.x + this.facing*8,   sp.h.y - 10);
    ctx.stroke();

    // Draw weapon
    this._drawWeapon(sp, lw);

    // Block shield arc
    if (this.blocking) {
      ctx.strokeStyle = 'rgba(68,170,255,0.65)';
      ctx.lineWidth = 5;
      ctx.shadowColor = '#44aaff'; ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(this.x + this.facing*20, this.y-46, 42, -Math.PI*0.6, Math.PI*0.6, this.facing < 0);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.restore();
  }

  _drawWeapon(sp, lw) {
    if (this.weapon === 'fist') {
      // Boxing fist – circle at hand
      const hand = this.facing >= 0 ? sp.rh : sp.lh;
      ctx.fillStyle = '#111'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hand.x, hand.y, 7, 0, Math.PI*2); ctx.fill();
      return;
    }
    const wd   = WDATA[this.weapon];
    const hand = this.facing >= 0 ? sp.rh : sp.lh;
    const ang  = Math.atan2(this.atkDir.y, this.atkDir.x * this.facing) + (this.facing < 0 ? Math.PI : 0);

    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(ang - Math.PI/2);
    ctx.strokeStyle = wd.color; ctx.fillStyle = wd.color;
    ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.shadowColor = wd.color; ctx.shadowBlur = 8;

    switch (this.weapon) {
      case 'sword':
        // Blade
        ctx.fillRect(-3, -wd.range*0.62, 6, wd.range*0.62);
        // Guard crosspiece
        ctx.fillStyle = '#8888cc'; ctx.fillRect(-13, -5, 26, 6);
        // Pommel
        ctx.fillStyle = wd.color; ctx.beginPath(); ctx.arc(0, 4, 4, 0, Math.PI*2); ctx.fill();
        break;
      case 'dagger':
        ctx.fillRect(-2.5, -wd.range*0.55, 5, wd.range*0.55);
        ctx.fillStyle = '#886655'; ctx.fillRect(-8, 0, 16, 5);
        break;
      case 'hammer':
        // Handle
        ctx.fillRect(-2.5, -48, 5, 48);
        // Head
        ctx.fillStyle = '#999'; ctx.fillRect(-15, -60, 30, 14);
        ctx.fillStyle = '#666'; ctx.fillRect(-15, -60, 30, 4);
        break;
      case 'spear':
        ctx.fillRect(-2, -wd.range*0.7, 4, wd.range*0.7);
        ctx.beginPath();
        ctx.moveTo(0, -wd.range*0.7); ctx.lineTo(-8, -wd.range*0.7+18); ctx.lineTo(8, -wd.range*0.7+18);
        ctx.closePath(); ctx.fill();
        break;
      case 'scythe': {
        // Shaft
        ctx.fillRect(-2.5, -50, 5, 50);
        // Blade (curved)
        ctx.beginPath();
        ctx.moveTo(0, -50); ctx.bezierCurveTo(55, -65, 70, -20, 10, 0);
        ctx.bezierCurveTo(60, -18, 48, -60, 0, -50);
        ctx.fill();
        break;
      }
      case 'guitar': {
        // Body
        ctx.beginPath();
        ctx.ellipse(0, -20, 18, 24, 0, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#cc3366';
        ctx.beginPath(); ctx.ellipse(0, -20, 11, 15, 0, 0, Math.PI*2); ctx.fill();
        // Neck
        ctx.fillStyle = wd.color; ctx.fillRect(-4, -60, 8, 40);
        // Strings
        ctx.strokeStyle = '#ffffff44'; ctx.lineWidth = 1;
        for (let i=-2; i<=2; i++) {
          ctx.beginPath(); ctx.moveTo(i*2, -40); ctx.lineTo(i*2, -5); ctx.stroke();
        }
        break;
      }
      case 'gloves':
        ctx.beginPath(); ctx.arc(0, -16, 16, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#cc2200';
        ctx.beginPath(); ctx.arc(0, -16, 10, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#ffffff44';
        ctx.fillRect(-12, -5, 24, 5);
        break;
      case 'bomb':
        ctx.beginPath(); ctx.arc(0, -2, 17, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = '#995500'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(0, -19); ctx.bezierCurveTo(12,-34, -6,-44, 6,-52); ctx.stroke();
        if (this.tick % 8 < 4) {
          ctx.fillStyle = '#ffff44'; ctx.shadowColor='#ffff00'; ctx.shadowBlur=12;
          ctx.beginPath(); ctx.arc(6,-52, 4, 0, Math.PI*2); ctx.fill();
        }
        break;
    }
    ctx.shadowBlur = 0;
    ctx.restore();
  }
}

// ── Game state ────────────────────────────────────────────────────────────────
let p1, p2;
let phase      = 'countdown'; // countdown | fight | roundEnd | over
let round      = 1;
let timer      = 90;
let timerTick  = 0;
let pickupTick = 0;

// ── Mouse tracking ────────────────────────────────────────────────────────────
let mouseX = 500, mouseY = 300;
let mouseDown = false;
let prevMouseDown = false;
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  const sx = canvas.width / r.width;
  mouseX = (e.clientX - r.left) * sx;
  mouseY = (e.clientY - r.top)  * sx;
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouseDown = true; });
canvas.addEventListener('mouseup',   e => { if (e.button === 0) mouseDown = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ── Keyboard ──────────────────────────────────────────────────────────────────
const K = {};
document.addEventListener('keydown', e => {
  K[e.code] = true;
  // Prevent page scroll for game keys
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
});
document.addEventListener('keyup', e => { K[e.code] = false; });
let prevK = {};

// ── Online (PeerJS) ───────────────────────────────────────────────────────────
let peer=null, conn=null, myPN=ROLE==='host'?1:2, online=MODE==='online';

if (online) {
  const cs   = document.getElementById('connecting');
  const msg  = document.getElementById('connMsg');
  const code = document.getElementById('connCode');
  cs.classList.remove('hidden');
  code.textContent = ROOM_CODE;
  const PID = 'gameslu2-' + ROOM_CODE;
  if (ROLE === 'host') {
    msg.textContent = 'Warte auf Mitspieler…';
    peer = new Peer(PID);
    peer.on('open', () => {});
    peer.on('connection', c => {
      conn = c;
      conn.on('open', () => { conn.send({type:'start'}); cs.classList.add('hidden'); initGame(); });
      conn.on('data', handlePeerData);
      conn.on('close', () => setFightMsg('Gegner getrennt!'));
    });
    peer.on('error', err => { msg.textContent = `Fehler: ${err.type}. Seite neu laden.`; });
  } else {
    msg.textContent = 'Verbinde mit Host…';
    peer = new Peer();
    peer.on('open', () => {
      conn = peer.connect(PID, {reliable:true});
      conn.on('open', () => {});
      conn.on('data', d => { if (d.type==='start') { cs.classList.add('hidden'); initGame(); } else handlePeerData(d); });
      conn.on('close', () => setFightMsg('Gegner getrennt!'));
    });
    peer.on('error', err => { msg.textContent = `Fehler: ${err.type}. Code korrekt?`; });
  }
} else {
  initGame();
}

function handlePeerData(d) {
  const opp = myPN===1 ? p2 : p1;
  if (!opp) return;
  if (d.left)   opp.moveLeft();
  if (d.right)  opp.moveRight();
  if (d.jump)   opp.jump();
  if (d.atk)    opp.doAttack(d.ax, d.ay);
  if (d.pickup) opp.pickUpWeapon(pickups);
  if (d.drop)   opp.dropWeapon();
  opp.setBlock(d.block);
  // Position sync
  if (d.px !== undefined) { opp.x=d.px; opp.y=d.py; opp.vx=d.pvx; opp.vy=d.pvy; }
}

function sendOnline(obj) {
  if (online && conn && conn.open) conn.send(obj);
}

// ── Game Init ─────────────────────────────────────────────────────────────────
function initGame() {
  p1 = new Stickman(180, MODE==='bot'?'Du':'Spieler 1', false);
  p2 = new Stickman(820, MODE==='bot'?'KI':'Spieler 2', true);
  p1.facing=1; p2.facing=-1;
  round = 1; p1.roundWins = 0; p2.roundWins = 0;
  document.getElementById('p1Name').textContent = p1.name;
  document.getElementById('p2Name').textContent = p2.name;
  updateRoundDots();
  respawnPickups();
  startRound();
}

function startRound() {
  p1.reset(180); p2.reset(820);
  p1.facing=1; p2.facing=-1;
  particles.length = 0;
  timer = 90; timerTick = 0; pickupTick = 0;
  respawnPickups();
  document.getElementById('roundLabel').textContent = `Runde ${round}`;
  document.getElementById('roundOverlay').classList.add('hidden');
  countdown();
}

function countdown() {
  phase = 'countdown';
  const overlay = document.getElementById('cdOverlay');
  const text    = document.getElementById('cdText');
  const sub     = document.getElementById('cdSub');
  overlay.classList.remove('hidden');
  sub.textContent = '';

  const steps = [
    { t:3, txt:'3', col:'#ffffff' },
    { t:2, txt:'2', col:'#ffcc00' },
    { t:1, txt:'1', col:'#ff6644' },
    { t:0, txt:'FIGHT!', col:'#00ff88' },
  ];
  let i=0;
  function step() {
    const s = steps[i++];
    text.textContent = s.txt;
    text.style.color = s.col;
    text.style.textShadow = `0 0 40px ${s.col}`;
    if (i < steps.length) setTimeout(step, 900);
    else setTimeout(() => {
      overlay.classList.add('hidden');
      phase = 'fight';
    }, 700);
  }
  step();
}

function endRound(winner) {
  phase = 'roundEnd';
  if (winner === 'p1') p1.roundWins++;
  else if (winner === 'p2') p2.roundWins++;
  updateRoundDots();

  const name = winner==='p1'?p1.name:winner==='p2'?p2.name:'Unentschieden';
  document.getElementById('roundWinnerText').textContent =
    winner === 'draw' ? '⏱ UNENTSCHIEDEN' : `🏆 ${name}!`;
  document.getElementById('roundWinnerSub').textContent =
    winner === 'draw' ? 'Zeit abgelaufen' : 'K.O.!';
  document.getElementById('roundOverlay').classList.remove('hidden');

  if (winner !== 'draw') {
    const w = winner==='p1'?p1:p2;
    ringBurst(w.x, w.y-50, '#ffcc00');
    shakeAmt = 12;
  }

  setTimeout(() => {
    document.getElementById('roundOverlay').classList.add('hidden');
    if (p1.roundWins>=2 || p2.roundWins>=2 || round>=3) {
      endGame();
    } else {
      round++;
      startRound();
    }
  }, 2400);
}

function endGame() {
  phase = 'over';
  const winner = p1.roundWins > p2.roundWins ? p1 : p2.roundWins > p1.roundWins ? p2 : null;
  document.getElementById('gameWinnerText').textContent =
    winner ? `🏆 ${winner.name} gewinnt!` : '🤝 Unentschieden!';
  document.getElementById('gameOverOverlay').classList.remove('hidden');
}

function restartGame() {
  document.getElementById('gameOverOverlay').classList.add('hidden');
  initGame();
}

function updateRoundDots() {
  for (let i=0;i<2;i++) {
    const d1 = document.getElementById(`p1r${i}`);
    const d2 = document.getElementById(`p2r${i}`);
    d1.className = 'sc-round-dot' + (i < p1.roundWins ? ' won-p1' : '');
    d2.className = 'sc-round-dot' + (i < p2.roundWins ? ' won-p2' : '');
  }
}

function setFightMsg(t) { document.getElementById('fightMsg').textContent = t; }
function updateHUD() {
  // HP bars
  const p1hp = p1.hp/p1.maxHp*100;
  const p2hp = p2.hp/p2.maxHp*100;
  const b1 = document.getElementById('p1HpBar');
  const b2 = document.getElementById('p2HpBar');
  b1.style.width = p1hp+'%';
  b2.style.width = p2hp+'%';
  b1.className = 'sc-bar '+(p1hp>50?'sc-hp1':p1hp>25?'sc-bar-warn':'sc-bar-danger');
  if (p1hp<=50) b1.style.background = p1hp>25?'linear-gradient(90deg,#ffcc00,#ff8800)':'linear-gradient(90deg,#ff4466,#cc0022)';
  else b1.style.background='';
  b2.style.width = p2hp+'%';
  // Shield bars
  document.getElementById('p1ShBar').style.width = (p1.sh/p1.maxSh*100)+'%';
  document.getElementById('p2ShBar').style.width = (p2.sh/p2.maxSh*100)+'%';
  // Weapon tags
  const w1 = WDATA[p1.weapon]; const w2 = WDATA[p2.weapon];
  const wt1 = document.getElementById('p1WeaponTag');
  const wt2 = document.getElementById('p2WeaponTag');
  wt1.textContent = w1.icon+' '+w1.name; wt1.style.color = w1.color;
  wt1.style.background = w1.color+'28';
  wt2.textContent = w2.icon+' '+w2.name; wt2.style.color = w2.color;
  wt2.style.background = w2.color+'28';
  // Timer
  const tel = document.getElementById('timerEl');
  tel.textContent = timer;
  tel.className = 'sc-timer' + (timer<=10?' low':'');
}

// ── Player 1 input ────────────────────────────────────────────────────────────
function handleP1Input() {
  if (phase!=='fight' || p1.dead) return;
  const inp = { left:K['KeyA'], right:K['KeyD'], jump:false, atk:false, ax:0, ay:0, pickup:false, drop:false, block:K['ShiftLeft']||K['ShiftRight'], px:p1.x, py:p1.y, pvx:p1.vx, pvy:p1.vy };

  if (K['KeyA']) p1.moveLeft();
  if (K['KeyD']) p1.moveRight();
  if (K['KeyW']&&!prevK['KeyW'] || K['Space']&&!prevK['Space']) { p1.jump(); inp.jump=true; }
  // Mouse attack
  if (mouseDown && !prevMouseDown) {
    const dx=mouseX-p1.x, dy=mouseY-(p1.y-48);
    p1.doAttack(dx, dy); inp.atk=true; inp.ax=dx; inp.ay=dy;
  }
  if (K['KeyE']&&!prevK['KeyE']) { p1.pickUpWeapon(pickups); inp.pickup=true; }
  if (K['KeyQ']&&!prevK['KeyQ']) { p1.dropWeapon(); inp.drop=true; }
  p1.setBlock(K['ShiftLeft']||K['ShiftRight']);

  if (online && myPN===1) sendOnline(inp);
}

// ── Player 2 input ────────────────────────────────────────────────────────────
function handleP2Input() {
  if (phase!=='fight' || p2.dead || MODE!=='local') return;
  if (K['ArrowLeft'])  p2.moveLeft();
  if (K['ArrowRight']) p2.moveRight();
  if (K['ArrowUp']&&!prevK['ArrowUp']) p2.jump();
  if (K['Numpad1']&&!prevK['Numpad1']) {
    const dx=p1.x-p2.x, dy=(p1.y-48)-(p2.y-48);
    p2.doAttack(dx, dy);
  }
  if (K['Numpad2']&&!prevK['Numpad2']) p2.pickUpWeapon(pickups);
  if (K['Numpad3']&&!prevK['Numpad3']) p2.dropWeapon();
  p2.setBlock(K['Numpad0']);
  if (online && myPN===2) {
    const dx=p1.x-p2.x, dy=(p1.y-48)-(p2.y-48);
    sendOnline({ px:p2.x, py:p2.y, pvx:p2.vx, pvy:p2.vy, block:K['Numpad0'] });
  }
}

// ── Bot AI ───────────────────────────────────────────────────────────────────
const bot = { jumpTimer:0, atkTimer:0, blockTimer:0, retreatTimer:0, targetPickup:null };

function updateBot() {
  if (phase!=='fight' || p2.dead || MODE!=='bot') return;
  const dist = p1.x - p2.x;
  const absd = Math.abs(dist);

  bot.jumpTimer   = Math.max(0, bot.jumpTimer-1);
  bot.atkTimer    = Math.max(0, bot.atkTimer-1);
  bot.blockTimer  = Math.max(0, bot.blockTimer-1);

  const react  = DIFFICULTY==='easy'?0.22:DIFFICULTY==='medium'?0.52:0.88;
  const atkRng = WDATA[p2.weapon].range + 10;
  const blkCh  = DIFFICULTY==='easy'?0.008:DIFFICULTY==='medium'?0.03:0.065;
  const jmpCh  = DIFFICULTY==='easy'?0.003:0.010;

  // Block when player attacks close
  if (p1.atkPhase>0 && absd<atkRng*1.4 && Math.random()<blkCh && bot.blockTimer<=0) {
    p2.setBlock(true); bot.blockTimer=25;
  } else { p2.setBlock(false); }

  // Pick up weapon
  if (p2.weapon==='fist' && DIFFICULTY!=='easy') {
    let bestPu=null, bestD=Infinity;
    for (const pu of pickups) {
      if (!pu.alive) continue;
      const d=Math.abs(p2.x-pu.x);
      if (d<bestD) { bestD=d; bestPu=pu; }
    }
    if (bestPu && bestD < 120) {
      const tdx = bestPu.x - p2.x;
      if (tdx > 5) p2.moveRight(); else if (tdx < -5) p2.moveLeft();
      p2.pickUpWeapon(pickups);
      return;
    }
  }

  // Movement toward/away player
  if (Math.random()<react) {
    if (absd > atkRng+25) {
      dist>0 ? p2.moveLeft() : p2.moveRight();
    } else if (absd < atkRng-22 && DIFFICULTY!=='easy') {
      dist>0 ? p2.moveRight() : p2.moveLeft();
    }
  }

  // Jump occasionally or to reach platforms
  if (Math.random()<jmpCh && p2.onGround && bot.jumpTimer<=0) {
    p2.jump(); bot.jumpTimer=50;
  }

  // Attack when in range
  if (absd < atkRng && bot.atkTimer<=0 && Math.random()<react*0.8) {
    const dx=p1.x-p2.x, dy=(p1.y-48)-(p2.y-48);
    p2.doAttack(dx, dy);
    bot.atkTimer=WDATA[p2.weapon].cd+8;
  }

  // Hard: use bomb if picked up
  if (DIFFICULTY==='hard' && p2.weapon==='bomb' && absd<200) {
    const dx=p1.x-p2.x, dy=(p1.y-48)-(p2.y-48);
    p2.doAttack(dx, dy);
  }
}

// ── Attack resolution ─────────────────────────────────────────────────────────
function resolveAttacks() {
  checkHit(p1, p2);
  checkHit(p2, p1);
}

function checkHit(atk, def) {
  if (!atk.atkPhase || atk.atkHit || def.dead) return;
  const hb = atk.atkHitbox;
  if (!hb) return;
  const dh = { x:def.x-22, y:def.y-80, w:44, h:80 };
  if (hb.x+hb.radius > dh.x && hb.x-hb.radius < dh.x+dh.w &&
      hb.y+hb.radius > dh.y && hb.y-hb.radius < dh.y+dh.h) {
    const dir   = atk.x < def.x ? 1 : -1;
    const wd    = WDATA[atk.weapon];
    const dmg   = def.takeDamage(wd.dmg, dir*wd.kb, -5);
    atk.atkHit  = true;
    shakeAmt    = Math.max(shakeAmt, wd.shakeR * 0.6);
    burst(hb.x, hb.y, wd.color, 12, 6);
    showDmgNumber(def.x, def.y-80, dmg);
  }
}

// ── Damage numbers ────────────────────────────────────────────────────────────
const dmgNums = [];
function showDmgNumber(x, y, val) {
  dmgNums.push({ x, y, val, life:1, vy:-2.2 });
}

// ── Background drawing ────────────────────────────────────────────────────────
let cloudT = 0;
function drawBackground() {
  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0,   '#5baae8');
  sky.addColorStop(0.5, '#85c8f0');
  sky.addColorStop(1,   '#b8e0f7');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

  // Mountain silhouettes
  ctx.fillStyle = '#4a799e';
  drawMountain(0,   H, 240, 200);
  drawMountain(180, H, 200, 240);
  drawMountain(380, H, 260, 180);
  drawMountain(560, H, 220, 210);
  drawMountain(760, H, 250, 195);
  ctx.fillStyle = '#5c8fad';
  drawMountain(80,  H, 180, 170);
  drawMountain(300, H, 210, 155);
  drawMountain(660, H, 190, 165);
  drawMountain(880, H, 200, 175);

  // Clouds
  cloudT += 0.002;
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  drawCloud(((80 + cloudT*40)  % (W+200)) - 100, 55,  90, 30);
  drawCloud(((300+ cloudT*25)  % (W+200)) - 100, 80,  130,38);
  drawCloud(((620+ cloudT*35)  % (W+200)) - 100, 40,  100,28);
  drawCloud(((820+ cloudT*20)  % (W+200)) - 100, 70,  80, 22);
}

function drawMountain(bx, by, w, h) {
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx+w/2, by-h);
  ctx.lineTo(bx+w, by);
  ctx.closePath(); ctx.fill();
}

function drawCloud(x, y, w, h) {
  ctx.beginPath();
  ctx.ellipse(x+w*0.3, y,     w*0.3, h*0.7, 0, 0, Math.PI*2);
  ctx.ellipse(x+w*0.5, y-h*0.15, w*0.35, h*0.85, 0, 0, Math.PI*2);
  ctx.ellipse(x+w*0.72,y,    w*0.28, h*0.65, 0, 0, Math.PI*2);
  ctx.fill();
}

function drawPlatforms() {
  for (let i=0; i<PLATS.length; i++) {
    const p = PLATS[i];
    // Stone texture
    const g = ctx.createLinearGradient(0, p.y, 0, p.y+p.h);
    g.addColorStop(0, '#5a5552');
    g.addColorStop(1, '#3a3330');
    ctx.fillStyle = g;
    if (i===0) {
      // Ground: full width, beveled
      ctx.fillRect(p.x, p.y, p.w, p.h);
      // Stone cracks (decorative)
      ctx.strokeStyle='rgba(0,0,0,0.15)'; ctx.lineWidth=1.5;
      for (let cx=80; cx<W; cx+=140) {
        ctx.beginPath(); ctx.moveTo(cx, p.y+2); ctx.lineTo(cx+20, p.y+12); ctx.lineTo(cx+8, p.y+22); ctx.stroke();
      }
      // Top bright edge
      ctx.fillStyle = '#7a7572'; ctx.fillRect(0, p.y, W, 4);
      // Grass tufts
      ctx.fillStyle = '#4a8a3a';
      for (let gx=30; gx<W; gx+=60) {
        ctx.beginPath(); ctx.ellipse(gx, p.y, 12, 5, 0, 0, Math.PI*2); ctx.fill();
      }
    } else {
      // Floating platform
      ctx.beginPath(); ctx.roundRect(p.x, p.y, p.w, p.h, 4); ctx.fill();
      // Top bright line + grass
      ctx.fillStyle = '#7a7572'; ctx.fillRect(p.x, p.y, p.w, 3);
      ctx.fillStyle = '#4a8a3a';
      for (let gx=p.x+20; gx<p.x+p.w-10; gx+=28) {
        ctx.beginPath(); ctx.ellipse(gx, p.y, 7, 3, 0, 0, Math.PI*2); ctx.fill();
      }
      // Underside dark edge
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(p.x, p.y+p.h-3, p.w, 3);
    }
  }
}

function drawPickups() {
  for (const pu of pickups) {
    if (!pu.alive) continue;
    pu.bobT = (pu.bobT || 0) + 0.06;
    const bobY = Math.sin(pu.bobT) * 5;
    const wd = WDATA[pu.type];
    const py = pu.y - 22 + bobY;

    // Glow
    ctx.save();
    ctx.shadowColor = wd.color; ctx.shadowBlur = 16;
    ctx.strokeStyle = wd.color; ctx.fillStyle = wd.color;
    ctx.lineWidth = 2;
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(wd.icon, pu.x, py);
    ctx.restore();

    // Name label
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(wd.name, pu.x, py + 16);
  }
}

// ── Main loop ─────────────────────────────────────────────────────────────────
let lastTs = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min(ts - lastTs, 50); lastTs = ts;

  // Timer countdown
  if (phase==='fight') {
    timerTick++;
    if (timerTick >= 60) { timerTick=0; timer--; if (timer<=0) endRound('draw'); }
    pickupTick++;
    // Respawn pickups periodically
    if (pickupTick % 1200 === 0) respawnPickups();
  }

  // Shake decay
  if (shakeAmt>0) shakeAmt *= 0.8;

  // Screen shake transform
  ctx.save();
  if (shakeAmt > 0.3) {
    ctx.translate(
      (Math.random()-0.5)*shakeAmt,
      (Math.random()-0.5)*shakeAmt
    );
  }

  // Clear & background
  ctx.clearRect(-20,-20,W+40,H+40);
  drawBackground();
  drawPickups();
  drawPlatforms();

  // Inputs & physics
  if (p1 && p2) {
    if (!online || myPN===1) handleP1Input();
    if (MODE==='local')      handleP2Input();
    if (MODE==='bot')        updateBot();

    p1.update(); p2.update();

    if (phase==='fight') {
      resolveAttacks();
      if (!p1.dead && !p2.dead) {
        // Auto-pickup when walking over
        if (p1.weapon==='fist') p1.pickUpWeapon(pickups);
        if (p2.weapon==='fist' && MODE!=='online') p2.pickUpWeapon(pickups);
      }
      if (p1.dead && p2.dead) endRound('draw');
      else if (p1.dead)       endRound('p2');
      else if (p2.dead)       endRound('p1');
    }

    p2.draw(); p1.draw(); // draw p2 first so p1 is on top
    updateHUD();
  }

  // Particles
  for (let i=particles.length-1; i>=0; i--) {
    const p=particles[i];
    p.x+=p.vx; p.y+=p.vy; p.vy+=0.18; p.vx*=0.94;
    p.life-=0.035;
    if (p.life<=0) { particles.splice(i,1); continue; }
    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size*p.life, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  // Damage numbers
  for (let i=dmgNums.length-1; i>=0; i--) {
    const d=dmgNums[i];
    d.y+=d.vy; d.vy*=0.94; d.life-=0.025;
    if (d.life<=0) { dmgNums.splice(i,1); continue; }
    ctx.save();
    ctx.globalAlpha = d.life;
    ctx.font=`bold ${14+d.val*0.3}px sans-serif`;
    ctx.fillStyle='#ffcc00'; ctx.shadowColor='#ff8800'; ctx.shadowBlur=8;
    ctx.textAlign='center';
    ctx.fillText(`-${d.val}`, d.x, d.y);
    ctx.restore();
  }

  ctx.restore(); // end shake

  // Track prev keys & mouse
  prevK = { ...K };
  prevMouseDown = mouseDown;
}

requestAnimationFrame(loop);
