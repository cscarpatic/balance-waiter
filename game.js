(() => {
  // ============================================================
  // BALANCE WAITER – Browser game with Device Orientation
  // ============================================================

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // UI elements
  const overlay = document.getElementById('overlay');
  const gameOverEl = document.getElementById('game-over');
  const btnStart = document.getElementById('btn-start');
  const btnPermission = document.getElementById('btn-permission');
  const btnRetry = document.getElementById('btn-retry');
  const timerEl = document.getElementById('timer');
  const statusEl = document.getElementById('status');
  const itemsLeftEl = document.getElementById('items-left');
  const bestTimeEl = document.getElementById('best-time');
  const resultTitle = document.getElementById('result-title');
  const resultTime = document.getElementById('result-time');
  const resultMessage = document.getElementById('result-message');

  // Game state
  let W = 0, H = 0;
  let running = false;
  let startTime = 0;
  let elapsed = 0;
  let phase = 'toTable'; // 'toTable' | 'toKitchen'
  let dropped = 0;
  let bestTime = localStorage.getItem('bw_best') ? parseFloat(localStorage.getItem('bw_best')) : null;

  // Tilt (normalized -1 … 1)
  let tiltX = 0; // left-right
  let tiltY = 0; // forward-back
  let hasOrientation = false;
  let orientationGranted = false;

  // Mouse simulation (desktop)
  let mouseX = 0.5, mouseY = 0.5;

  // Tray
  const TRAY_W = 280;
  const TRAY_H = 180;
  const TRAY_MARGIN = 18; // border thickness

  // Items on the tray
  let items = [];

  // Path progress (0 → 1 for each leg)
  let progress = 0;
  const SPEED = 0.085; // units per second (normalized path)

  // Visual feedback
  let shake = 0;
  let flash = 0;

  // Restaurant visual elements
  const tables = [
    { x: 0.75, y: 0.35, r: 38 },
    { x: 0.78, y: 0.68, r: 32 }
  ];

  // ----------------------------------------------------------
  // Resize
  // ----------------------------------------------------------
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * devicePixelRatio;
    canvas.height = H * devicePixelRatio;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ----------------------------------------------------------
  // Device Orientation
  // ----------------------------------------------------------
  function handleOrientation(e) {
    // beta: front-back (-180…180), gamma: left-right (-90…90)
    // Improved calibration + higher sensitivity for both axes
    let gx = (e.gamma || 0) / 28;                // left-right (more sensitive)
    let gy = ((e.beta || 45) - 45) / 28;         // front-back (neutral ~45° when held normally)

    // Clamp
    gx = Math.max(-1.6, Math.min(1.6, gx));
    gy = Math.max(-1.6, Math.min(1.6, gy));

    // Smaller dead zone → more responsive
    if (Math.abs(gx) < 0.06) gx = 0;
    if (Math.abs(gy) < 0.06) gy = 0;

    tiltX = gx;
    tiltY = gy;
    hasOrientation = true;
  }

  async function requestOrientationPermission() {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const state = await DeviceOrientationEvent.requestPermission();
        if (state === 'granted') {
          orientationGranted = true;
          window.addEventListener('deviceorientation', handleOrientation);
          btnPermission.style.display = 'none';
          btnStart.style.display = 'block';
        } else {
          alert('Permesso inclinazione negato. Puoi comunque giocare con il mouse.');
        }
      } catch (err) {
        console.warn(err);
        alert('Impossibile richiedere il permesso. Usa il mouse.');
      }
    } else {
      // Android / desktop – just add listener
      window.addEventListener('deviceorientation', handleOrientation);
      orientationGranted = true;
    }
  }

  // Detect if we need the permission button (iOS 13+)
  if (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function') {
    btnPermission.style.display = 'block';
    btnStart.style.display = 'none';
  } else {
    // Non-iOS: try to listen immediately
    window.addEventListener('deviceorientation', handleOrientation);
  }

  btnPermission.addEventListener('click', requestOrientationPermission);

  // Desktop mouse tilt simulation (both axes)
  canvas.addEventListener('mousemove', (e) => {
    if (hasOrientation) return; // prefer real sensor
    const rect = canvas.getBoundingClientRect();
    mouseX = (e.clientX - rect.left) / rect.width;
    mouseY = (e.clientY - rect.top) / rect.height;
    // Map center = neutral, edges = max tilt (both axes)
    tiltX = (mouseX - 0.5) * 2.4;
    tiltY = (mouseY - 0.5) * 2.4;
  });

  // Touch: also allow tilt simulation on touch devices without sensor
  canvas.addEventListener('touchmove', (e) => {
    if (hasOrientation) return;
    e.preventDefault();
    const t = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    mouseX = (t.clientX - rect.left) / rect.width;
    mouseY = (t.clientY - rect.top) / rect.height;
    tiltX = (mouseX - 0.5) * 2.4;
    tiltY = (mouseY - 0.5) * 2.4;
  }, { passive: false });

  // ----------------------------------------------------------
  // Items
  // ----------------------------------------------------------
  const ITEM_TYPES = [
    { emoji: '🍷', r: 16, mass: 1.1, color: '#c0392b' },
    { emoji: '🍸', r: 14, mass: 0.9, color: '#27ae60' },
    { emoji: '☕', r: 15, mass: 1.0, color: '#8e44ad' },
    { emoji: '🍽️', r: 20, mass: 1.4, color: '#ecf0f1' },
    { emoji: '🥗', r: 18, mass: 1.2, color: '#2ecc71' },
    { emoji: '🍾', r: 13, mass: 1.3, color: '#f1c40f' }
  ];

  function spawnItems(count = 4) {
    items = [];
    const trayLeft = -TRAY_W / 2 + TRAY_MARGIN + 20;
    const trayRight = TRAY_W / 2 - TRAY_MARGIN - 20;
    const trayTop = -TRAY_H / 2 + TRAY_MARGIN + 20;
    const trayBottom = TRAY_H / 2 - TRAY_MARGIN - 20;

    for (let i = 0; i < count; i++) {
      const type = ITEM_TYPES[i % ITEM_TYPES.length];
      items.push({
        x: trayLeft + Math.random() * (trayRight - trayLeft),
        y: trayTop + Math.random() * (trayBottom - trayTop),
        vx: 0,
        vy: 0,
        r: type.r,
        mass: type.mass,
        emoji: type.emoji,
        color: type.color,
        alive: true
      });
    }
  }

  // ----------------------------------------------------------
  // Physics
  // ----------------------------------------------------------
  function updatePhysics(dt) {
    const gravity = 980; // px/s² scaled feel
    const friction = 2.8;
    const bounce = 0.35;

    // Effective gravity from tilt (both axes, slightly stronger)
    const gx = tiltX * gravity * 0.68;
    const gy = tiltY * gravity * 0.68;

    const halfW = TRAY_W / 2 - TRAY_MARGIN;
    const halfH = TRAY_H / 2 - TRAY_MARGIN;

    for (const it of items) {
      if (!it.alive) continue;

      // Acceleration
      it.vx += (gx / it.mass) * dt;
      it.vy += (gy / it.mass) * dt;

      // Friction (linear damping)
      const speed = Math.hypot(it.vx, it.vy);
      if (speed > 0) {
        const drag = Math.min(friction * dt, 1);
        it.vx *= (1 - drag);
        it.vy *= (1 - drag);
      }

      // Integrate
      it.x += it.vx * dt;
      it.y += it.vy * dt;

      // Collision with tray walls
      if (it.x - it.r < -halfW) {
        it.x = -halfW + it.r;
        it.vx = -it.vx * bounce;
      } else if (it.x + it.r > halfW) {
        it.x = halfW - it.r;
        it.vx = -it.vx * bounce;
      }

      if (it.y - it.r < -halfH) {
        it.y = -halfH + it.r;
        it.vy = -it.vy * bounce;
      } else if (it.y + it.r > halfH) {
        it.y = halfH - it.r;
        it.vy = -it.vy * bounce;
      }

      // Soft item-item collision
      for (const other of items) {
        if (other === it || !other.alive) continue;
        const dx = other.x - it.x;
        const dy = other.y - it.y;
        const dist = Math.hypot(dx, dy);
        const minDist = it.r + other.r;
        if (dist < minDist && dist > 0) {
          const overlap = (minDist - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          it.x -= nx * overlap;
          it.y -= ny * overlap;
          other.x += nx * overlap;
          other.y += ny * overlap;

          // Simple velocity exchange along normal
          const dvx = it.vx - other.vx;
          const dvy = it.vy - other.vy;
          const rel = dvx * nx + dvy * ny;
          if (rel > 0) {
            const impulse = rel * 0.5;
            it.vx -= impulse * nx;
            it.vy -= impulse * ny;
            other.vx += impulse * nx;
            other.vy += impulse * ny;
          }
        }
      }

      // Fall off the tray?
      // If the item is outside a slightly larger area → dropped
      const fallMargin = 8;
      if (it.x - it.r < -halfW - fallMargin ||
          it.x + it.r > halfW + fallMargin ||
          it.y - it.r < -halfH - fallMargin ||
          it.y + it.r > halfH + fallMargin) {
        it.alive = false;
        dropped++;
        shake = 12;
        flash = 0.45;
      }
    }
  }

  // ----------------------------------------------------------
  // Game flow
  // ----------------------------------------------------------
  function startGame() {
    running = true;
    startTime = performance.now();
    elapsed = 0;
    phase = 'toTable';
    progress = 0;
    dropped = 0;
    shake = 0;
    flash = 0;
    spawnItems(4);
    overlay.classList.add('hidden');
    gameOverEl.classList.add('hidden');
    statusEl.textContent = 'Cucina → Tavolo';
    updateHUD();
  }

  function endGame(success) {
    running = false;
    const timeSec = elapsed / 1000;

    if (success) {
      resultTitle.textContent = '🎉 Missione completata!';
      resultTime.textContent = formatTime(timeSec);
      resultMessage.textContent = dropped === 0
        ? 'Perfetto! Nessun oggetto caduto.'
        : `Hai perso ${dropped} oggetti, ma ce l’hai fatta.`;

      if (bestTime === null || timeSec < bestTime) {
        bestTime = timeSec;
        localStorage.setItem('bw_best', bestTime);
        resultMessage.textContent += ' 🏆 Nuovo record!';
      }
    } else {
      resultTitle.textContent = '💥 Vassoio vuoto!';
      resultTime.textContent = formatTime(timeSec);
      resultMessage.textContent = 'Hai fatto cadere tutti gli oggetti. Riprova!';
    }

    gameOverEl.classList.remove('hidden');
    updateBestDisplay();
  }

  function updateHUD() {
    timerEl.textContent = formatTime(elapsed / 1000);
    const alive = items.filter(i => i.alive).length;
    itemsLeftEl.textContent = `Oggetti: ${alive}`;
    if (alive === 0 && running) {
      endGame(false);
    }
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(1);
    return `${m.toString().padStart(2, '0')}:${s.padStart(4, '0')}`;
  }

  function updateBestDisplay() {
    if (bestTime !== null) {
      bestTimeEl.textContent = `Miglior tempo: ${formatTime(bestTime)}`;
    }
  }
  updateBestDisplay();

  btnStart.addEventListener('click', startGame);
  btnRetry.addEventListener('click', startGame);

  // ----------------------------------------------------------
  // Rendering
  // ----------------------------------------------------------
  function drawRestaurant() {
    // Floor
    ctx.fillStyle = '#1e2a44';
    ctx.fillRect(0, 0, W, H);

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1;
    const grid = 40;
    for (let x = 0; x < W; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += grid) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Kitchen zone (left)
    ctx.fillStyle = 'rgba(230, 126, 34, 0.15)';
    ctx.fillRect(0, 0, W * 0.22, H);
    ctx.fillStyle = 'rgba(230, 126, 34, 0.6)';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CUCINA', W * 0.11, 36);

    // Tables
    tables.forEach((t, i) => {
      const tx = t.x * W;
      const ty = t.y * H;
      // Shadow
      ctx.beginPath();
      ctx.ellipse(tx + 4, ty + 6, t.r * 1.1, t.r * 0.55, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fill();
      // Table
      ctx.beginPath();
      ctx.arc(tx, ty, t.r, 0, Math.PI * 2);
      ctx.fillStyle = '#8B5A2B';
      ctx.fill();
      ctx.strokeStyle = '#5D4037';
      ctx.lineWidth = 3;
      ctx.stroke();
      // Label
      ctx.fillStyle = '#fff';
      ctx.font = '13px sans-serif';
      ctx.fillText(`Tavolo ${i + 1}`, tx, ty + 5);
    });

    // Path indicator
    const pathY = H * 0.55;
    ctx.strokeStyle = 'rgba(0, 255, 204, 0.25)';
    ctx.lineWidth = 6;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(W * 0.12, pathY);
    ctx.lineTo(W * 0.72, pathY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Progress marker (waiter position on path)
    const pathStart = W * 0.12;
    const pathEnd = W * 0.72;
    let px;
    if (phase === 'toTable') {
      px = pathStart + progress * (pathEnd - pathStart);
    } else {
      px = pathEnd - progress * (pathEnd - pathStart);
    }
    const py = pathY;

    // Waiter body
    ctx.save();
    ctx.translate(px, py);
    // Legs
    ctx.fillStyle = '#2c3e50';
    ctx.fillRect(-8, 10, 6, 16);
    ctx.fillRect(2, 10, 6, 16);
    // Body
    ctx.fillStyle = '#3498db';
    ctx.beginPath();
    ctx.roundRect(-14, -18, 28, 30, 6);
    ctx.fill();
    // Head
    ctx.fillStyle = '#f5cba7';
    ctx.beginPath();
    ctx.arc(0, -28, 12, 0, Math.PI * 2);
    ctx.fill();
    // Eyes
    ctx.fillStyle = '#2c3e50';
    ctx.beginPath();
    ctx.arc(-4, -29, 2, 0, Math.PI * 2);
    ctx.arc(4, -29, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTray() {
    const cx = W / 2;
    const cy = H * 0.42;

    // Apply screen shake
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;

    ctx.save();
    ctx.translate(cx + sx, cy + sy);

    // Slight 3D tilt visual (perspective hint)
    const skewX = tiltX * 0.08;
    const skewY = tiltY * 0.06;
    ctx.transform(1, skewY, skewX, 1, 0, 0);

    // Tray shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(-TRAY_W / 2 + 8, -TRAY_H / 2 + 12, TRAY_W, TRAY_H, 14);
    ctx.fill();

    // Tray body
    const grad = ctx.createLinearGradient(-TRAY_W / 2, -TRAY_H / 2, TRAY_W / 2, TRAY_H / 2);
    grad.addColorStop(0, '#d4a574');
    grad.addColorStop(0.5, '#c68642');
    grad.addColorStop(1, '#a86b32');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(-TRAY_W / 2, -TRAY_H / 2, TRAY_W, TRAY_H, 12);
    ctx.fill();

    // Inner surface
    ctx.fillStyle = '#e8c9a0';
    ctx.beginPath();
    ctx.roundRect(
      -TRAY_W / 2 + TRAY_MARGIN,
      -TRAY_H / 2 + TRAY_MARGIN,
      TRAY_W - TRAY_MARGIN * 2,
      TRAY_H - TRAY_MARGIN * 2,
      8
    );
    ctx.fill();

    // Rim highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Items
    for (const it of items) {
      if (!it.alive) continue;

      // Shadow under item
      ctx.beginPath();
      ctx.ellipse(it.x + 3, it.y + 5, it.r * 0.9, it.r * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fill();

      // Item circle (plate / glass base)
      ctx.beginPath();
      ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2);
      ctx.fillStyle = it.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.15)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Emoji
      ctx.font = `${it.r * 1.4}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.emoji, it.x, it.y + 1);
    }

    // Tilt indicator (small bubble level)
    ctx.restore();

    // Level indicator (outside transform)
    drawLevelIndicator(cx, cy + TRAY_H / 2 + 38);
  }

  function drawLevelIndicator(x, y) {
    const size = 54;
    ctx.save();
    ctx.translate(x, y);

    // Background circle
    ctx.beginPath();
    ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Crosshair
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.moveTo(-size / 2 + 4, 0);
    ctx.lineTo(size / 2 - 4, 0);
    ctx.moveTo(0, -size / 2 + 4);
    ctx.lineTo(0, size / 2 - 4);
    ctx.stroke();

    // Bubble
    const bx = tiltX * (size / 2 - 10);
    const by = tiltY * (size / 2 - 10);
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fillStyle = Math.hypot(tiltX, tiltY) > 0.55 ? '#e74c3c' : '#00ffcc';
    ctx.fill();

    ctx.restore();
  }

  function drawFlash() {
    if (flash <= 0) return;
    ctx.fillStyle = `rgba(231, 76, 60, ${flash * 0.35})`;
    ctx.fillRect(0, 0, W, H);
  }

  // ----------------------------------------------------------
  // Main loop
  // ----------------------------------------------------------
  let last = performance.now();

  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05); // clamp
    last = now;

    if (running) {
      elapsed = now - startTime;
      progress += SPEED * dt;

      if (progress >= 1) {
        progress = 0;
        if (phase === 'toTable') {
          phase = 'toKitchen';
          statusEl.textContent = 'Tavolo → Cucina';
          // Optional: add a new item when arriving at table
          // (kept simple for now)
        } else {
          // Completed full round trip
          endGame(true);
        }
      }

      updatePhysics(dt);
      updateHUD();

      // Decay effects
      if (shake > 0) shake *= 0.88;
      if (flash > 0) flash -= dt * 1.8;
    }

    // Draw
    ctx.clearRect(0, 0, W, H);
    drawRestaurant();
    drawTray();
    drawFlash();

    // Debug tilt (optional)
    // ctx.fillStyle = '#fff';
    // ctx.font = '12px monospace';
    // ctx.fillText(`tilt ${tiltX.toFixed(2)} ${tiltY.toFixed(2)}`, 10, H - 20);

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);

  // Prevent scroll / bounce on mobile
  document.body.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
})();
