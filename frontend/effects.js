// Effects layer: cinematic backlight drawn over the camera canvas.
// app.js uses resizeEffectsLayer(width, height) and renderEffects(data).
const effectsCanvas = document.getElementById("beams");
const effectsCtx = effectsCanvas.getContext("2d");
effectsCanvas.style.mixBlendMode = "normal";

const personCanvas = document.getElementById("effects");

const burstCanvas = document.createElement("canvas");
const burstCtx = burstCanvas.getContext("2d");

Object.assign(burstCanvas.style, {
  position: "absolute",
  top: "0",
  left: "0",
  width: "100%",
  height: "100%",
  pointerEvents: "none",
  zIndex: getComputedStyle(personCanvas).zIndex
});

personCanvas.before(burstCanvas);

// The backdrop is drawn at half size, then enlarged: cheaper and soft
const glowCanvas = document.createElement("canvas");
const glowCtx = glowCanvas.getContext("2d");
const GLOW_SCALE = 0.5;
const FRAME_MS = 1000 / 30; // limit effect drawing to about 30 FPS

let pose = null;      // smoothed head position used for drawing
let goal = null;      // latest head position from the detector
let phase = "idle";
let charge = 0;
let intensity = 0;    // overall brightness, faded in and out
let lastDataAt = 0;
let lastDrawAt = 0;

function resizeEffectsLayer(width, height) {
  effectsCanvas.width = width;
  effectsCanvas.height = height;

  glowCanvas.width = Math.round(width * GLOW_SCALE);
  glowCanvas.height = Math.round(height * GLOW_SCALE);

  burstCanvas.width = width;
  burstCanvas.height = height;
}
resizeEffectsLayer(effectsCanvas.width, effectsCanvas.height);

// Only stores the newest data. Drawing happens in animate()
function renderEffects(data) {
  lastDataAt = performance.now();
  phase = data.phase;
  charge = data.charge_progress || 0;
  goal = data.left_eye && data.right_eye ? { a: data.left_eye, b: data.right_eye } : null;
}

// Head estimate, in glow-canvas pixels, from the two eye points
function headFromEyes({ a, b }) {
  const [l, r] = a[0] < b[0] ? [a, b] : [b, a];
  const w = glowCanvas.width, h = glowCanvas.height;
  const dx = (r[0] - l[0]) * w, dy = (r[1] - l[1]) * h;
  return {
    x: ((l[0] + r[0]) / 2) * w,
    y: ((l[1] + r[1]) / 2) * h,
    size: Math.max(Math.hypot(dx, dy), 4), // distance between the eyes
    angle: Math.atan2(dy, dx),             // head tilt
  };
}

// A feathered ellipse. stops = [[position 0..1, colour], ...]
function softEllipse(c, x, y, rx, ry, stops) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  stops.forEach(([at, colour]) => gradient.addColorStop(at, colour));
  c.fillStyle = gradient;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

// Ray pictures are built once; each frame only rotates them
function makeRays(count, offset) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 512;
  const c = sprite.getContext("2d");
  c.translate(256, 256);
  for (let i = 0; i < count; i++) {
    const vary = Math.abs(Math.sin((i + offset) * 12.9898)); // repeatable "random"
    const angle = ((i + 0.7 * vary) / count) * Math.PI * 2;
    const length = 150 + 106 * Math.abs(Math.sin((i + offset) * 4.1));
    const half = 0.008 + 0.03 * vary * vary;
    const fade = c.createRadialGradient(0, 0, 0, 0, 0, length);
    fade.addColorStop(0.15, "rgba(230,255,255,0.95)");
    fade.addColorStop(0.5, "rgba(80,235,255,0.6)");
    fade.addColorStop(1, "rgba(0,190,230,0)");
    c.fillStyle = fade;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, length, angle - half, angle + half);
    c.fill();
  }
  return sprite;
}
const wideRays = makeRays(22, 1);
const fineRays = makeRays(46, 7);

// ---- Backdrop layers, back to front. (0, 0) is between the eyes ----

// Cools and darkens the room so the light has something to stand out against
function drawShade(c) {
  c.fillStyle = "rgba(24,28,82,0.46)";
  c.fillRect(-2000, -2000, 4000, 4000);
}

// Two dim lobes behind the shoulders give depth
function drawShoulderLight(c, s) {
  for (const side of [-1, 1]) {
    softEllipse(c, side * s.size * 3.2, s.size * 2.3, s.size * 3.4, s.size * 2.7, [
      [0, "rgba(0,215,235,0.75)"],
      [0.5, side < 0 ? "rgba(125,135,245,0.45)" : "rgba(205,140,245,0.4)"],git 
      [1, "rgba(90,80,200,0)"],
    ]);
  }
}

function drawRays(c, s) {
  const spin = s.now * (s.phase === "firing" ? 0.00012 : 0.00004);
  [[wideRays, spin, 8], [fineRays, -spin * 1.6, 6.5]].forEach(([sprite, turn, reach]) => {
    const r = s.size * reach * s.pulse;
    c.save();
    c.globalAlpha = 0.55;
    c.rotate(turn);
    c.drawImage(sprite, -r, -r, r * 2, r * 2);
    c.restore();
  });
}

// The source: a white-hot centre hidden behind the head, with a tight cyan rim
function drawCore(c, s) {
  const r = s.size * 3.5 * s.pulse;
  softEllipse(c, 0, -s.size * 0.35, r, r, [
    [0, "rgba(255,255,255,1)"],
    [0.42, "rgba(225,255,255,1)"],
    [0.6, "rgba(50,235,250,0.8)"],
    [0.8, "rgba(160,170,255,0.4)"],
    [1, "rgba(220,150,240,0)"],
  ]);
}

// Flowing streams that start behind the shoulders. Points are in eye distances:
// [start, bend 1, bend 2, end, colour, thickness]
const streams = [
  [[-0.8, 2.4], [-5, 3.4], [-2.6, -2.6], [-7, -3.4], "50,235,225", 0.55],
  [[0.8, 2.4], [5.4, 2.6], [3, -2], [6.6, -4.4], "70,210,255", 0.55],
  [[-1, 2.8], [-4, 0], [-6.6, 2.6], [-7.6, 0], "140,150,255", 0.35],
  [[1, 2.8], [3.6, 0.4], [6, 3], [8, 0.6], "225,150,245", 0.35],
];

function drawStreams(c, s) {
  const time = s.now * (s.phase === "firing" ? 0.0022 : 0.0009);
  const grow = s.phase === "charging" ? 1 + 0.25 * s.charge : s.phase === "firing" ? 1.25 : 1;
  c.lineCap = "round";
  streams.forEach(([a, b, d, e, colour, width], i) => {
    const sway = (k) => Math.sin(time + i * 1.7 + k) * 0.6;
    const at = ([x, y], k) => [(x + sway(k)) * s.size * grow, (y + sway(k + 2)) * s.size * grow];
    c.beginPath();
    c.moveTo(a[0] * s.size, a[1] * s.size);
    c.bezierCurveTo(...at(b, 0), ...at(d, 1), ...at(e, 2));
    // Three strokes on one path: soft glow, coloured body, bright centre
    [[2.4, `rgba(${colour},0.2)`], [1, `rgba(${colour},0.75)`], [0.18, "rgba(240,255,255,0.9)"]]
      .forEach(([scale, stroke]) => {
        c.lineWidth = width * s.size * scale;
        c.strokeStyle = stroke;
        c.stroke();
      });
  });
}

// ---- Front layer: small stars, placed well away from the face ----
const stars = [[-3.6, -2.2], [3.9, -1.4], [-5.2, 0.8], [5.4, 1.9], [-2.6, -3.6],
  [2.4, -3.3], [-6.4, -2], [6.6, -2.8], [0.6, -4.2]];

function drawStars(c, s) {
  c.save();
  c.translate(s.x / GLOW_SCALE, s.y / GLOW_SCALE);
  c.rotate(s.angle);
  const unit = s.size / GLOW_SCALE;
  stars.forEach(([x, y], i) => {
    const twinkle = 0.5 + 0.5 * Math.sin(s.now * 0.003 + i * 2.3);
    const r = unit * (0.12 + 0.2 * twinkle);
    const cx = x * unit, cy = y * unit;
    c.globalAlpha = s.alpha * twinkle;
    c.fillStyle = i % 3 ? "#e8ffff" : "#ffd9fb";
    c.beginPath();
    c.moveTo(cx, cy - r);
    c.quadraticCurveTo(cx, cy, cx + r, cy);
    c.quadraticCurveTo(cx, cy, cx, cy + r);
    c.quadraticCurveTo(cx, cy, cx - r, cy);
    c.quadraticCurveTo(cx, cy, cx, cy - r);
    c.fill();
  });
  c.restore();
}

// Add future backdrop effects here, or particles and stars to frontLayers
const backLayers = [];
const frontLayers = [];

// ---- Face-safe cinematic beams ----

const BEAM_COUNT = 1;
const beams = Array(BEAM_COUNT).fill(null);

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;

  const lengthSq = dx * dx + dy * dy;

  const t = Math.max(0, Math.min(1,
    ((px - x1) * dx + (py - y1) * dy) / lengthSq
  ));

  const nearestX = x1 + t * dx;
  const nearestY = y1 + t * dy;

  return Math.hypot(px - nearestX, py - nearestY);
}

function createBeam(width, height, faceX, faceY, faceSize) {
  const diagonal = Math.hypot(width, height);

  // Keep the entire face area clear.
  const safeRadius = faceSize * 3.2;

  for (let attempt = 0; attempt < 60; attempt++) {
    let startX, startY, endX, endY;

    // Horizontal or vertical edge-to-edge trajectory.
    if (Math.random() < 0.5) {
      startX = Math.random() < 0.5 ? 0 : width;
      endX = width - startX;

      startY = Math.random() * height;
      endY = Math.random() * height;
    } else {
      startY = Math.random() < 0.5 ? 0 : height;
      endY = height - startY;

      startX = Math.random() * width;
      endX = Math.random() * width;
    }

    // Reject paths that cross the face protection zone.
    const distance = distanceToSegment(
      faceX, faceY,
      startX, startY,
      endX, endY
    );

    if (distance < safeRadius) continue;

    const length = Math.hypot(endX - startX, endY - startY);
    const speed = width * 0.0055;

    return {
      startX,
      startY,
      endX,
      endY,
      age: 0,
      duration: length / speed,
      tailLength: 1.0
    };
  }

  return null;
}

function drawEdgeStreaks(
  ctx, now, elapsed, phase, charge,
  width, height, faceX, faceY, faceSize
) {
  if (phase !== "firing") {
    beams.fill(null);
    return;
  }

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";

  for (let i = 0; i < BEAM_COUNT; i++) {
    let beam = beams[i];

    if (!beam || beam.age >= beam.duration) {
      beam = createBeam(
        width, height,
        faceX, faceY, faceSize
      );

      beams[i] = beam;
    }

    if (!beam) continue;

    beam.age += elapsed;

    const progress = Math.min(1, beam.age / beam.duration);
    const tailProgress = Math.max(0, progress - beam.tailLength);

    const x1 = beam.startX +
      (beam.endX - beam.startX) * tailProgress;
    const y1 = beam.startY +
      (beam.endY - beam.startY) * tailProgress;

    const x2 = beam.startX +
      (beam.endX - beam.startX) * progress;
    const y2 = beam.startY +
      (beam.endY - beam.startY) * progress;

    const fade = Math.min(
      1,
      progress * 5,
      (1 - progress) * 5
    );

    const thickness = width * 0.025;

    // One solid white beam. No glow, no extra layers.
    // Faint icy-blue glow
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);

    ctx.strokeStyle = `rgba(255, 225, 255, ${fade * 0.25})`;
    ctx.lineWidth = thickness * 1.2;
    ctx.shadowColor = "rgba(255, 215, 255, 0.5)";
    ctx.shadowBlur = 18;
    ctx.stroke();

    // Bright beam core
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);

    ctx.strokeStyle = `rgba(255, 255, 255, ${fade})`;
    ctx.lineWidth = thickness;
    ctx.stroke();
  }
  ctx.restore();
}

function wedge(from, to, startWidth, endWidth, colour) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;

  const length = Math.hypot(dx, dy) || 1;

  const nx = -dy / length;
  const ny = dx / length;

  effectsCtx.fillStyle = colour;
  effectsCtx.beginPath();

  effectsCtx.moveTo(
    from.x + nx * startWidth,
    from.y + ny * startWidth
  );

  effectsCtx.lineTo(
    to.x + nx * endWidth,
    to.y + ny * endWidth
  );

  effectsCtx.lineTo(
    to.x - nx * endWidth,
    to.y - ny * endWidth
  );

  effectsCtx.lineTo(
    from.x - nx * startWidth,
    from.y - ny * startWidth
  );

  effectsCtx.closePath();
  effectsCtx.fill();
}

function drawSpeedLines(f, now) {
    const w = effectsCanvas.width;
    const h = effectsCanvas.height;

    const COUNT = 55;
    const CHANGE_INTERVAL = 45; // milliseconds
    const beat = Math.floor(now / CHANGE_INTERVAL);

    const pulse = 0.85 + 0.15 * Math.sin(now * 0.06);

    for (let i = 0; i < COUNT; i++) {
        // Each line gets its own changing position
        const seed = Math.sin(i * 127.1 + beat * 311.7);

        const angle =
            (i / COUNT) * Math.PI * 2 +
            seed * 0.22;

        const far = {
            x: f.x + Math.cos(angle) * w,
            y: f.y + Math.sin(angle) * w
        };

        // Randomize how close each line starts to the subject
        const start = 0.25 + Math.abs(
            Math.sin(i * 73.3 + beat * 91.7)
        ) * 0.35;

        const inner = {
            x: f.x + (far.x - f.x) * start,
            y: f.y + (far.y - f.y) * start
        };

        // Vary thickness so some lines overlap and dominate
        const thickness = w * (
            0.004 + Math.abs(Math.sin(i * 43.1 + beat)) * 0.012
        );

        wedge(
            inner,
            far,
            0,
            thickness * pulse,
            "rgba(255,255,255,0.92)"
        );
    }
}

// Removes shade and light where the head, neck and body probably are.
// This is an ESTIMATE, not segmentation. A real person mask would replace it.
function protectPerson(c, s) {
  const cut = (solid) => [
    [0, "rgba(0,0,0,1)"],
    [solid, "rgba(0,0,0,0.96)"],
    [1, "rgba(0,0,0,0)"],
  ];
  c.globalCompositeOperation = "destination-out";
  softEllipse(c, 0, s.size * 0.1, s.size * 1.95, s.size * 2.35, cut(0.72)); // head
  softEllipse(c, 0, s.size * 2.2, s.size * 1.15, s.size * 1.7, cut(0.6));   // neck
  softEllipse(c, 0, s.size * 5.4, s.size * 4.8, s.size * 3.8, cut(0.68));   // body
}

function drawBackBurst(f, now, strength) {
  const w = burstCanvas.width;
  const h = burstCanvas.height;

  burstCtx.clearRect(0, 0, w, h);

  if (strength <= 0) return;

  const breath = Math.sin(now * 0.004);

  const glow = burstCtx.createRadialGradient(
    f.x, f.y, 0,
    f.x, f.y,
    w * (0.66 + 0.05 * breath)
  );

  glow.addColorStop(0, "#ffffff");
  glow.addColorStop(0.42 + 0.04 * breath, "#ffffff");
  glow.addColorStop(0.65, "#eef9ff");
  glow.addColorStop(0.85, "#bfe3ff");
  glow.addColorStop(1, "#86c6f8");

  burstCtx.globalAlpha = strength;
  burstCtx.fillStyle = glow;
  burstCtx.fillRect(0, 0, w, h);
  burstCtx.globalAlpha = 1;
}

function animate(now) {
  requestAnimationFrame(animate);
  const elapsed = now - lastDrawAt;
  if (elapsed < FRAME_MS - 2) return;
  lastDrawAt = now;

  // Fade out if the face is lost or data stops arriving
  const visible = goal && now - lastDataAt < 1000;
  const brightness = { idle: 0.8, charging: 0.82 + 0.18 * charge, firing: 1 };
  const wanted = visible ? brightness[phase] ?? 0.8 : 0;
  const ease = 1 - Math.exp(-Math.min(elapsed, 200) / 140);
  intensity += (wanted - intensity) * ease;

  // Glide towards the detected position to hide jitter and low detection FPS
  if (visible) {
    const next = headFromEyes(goal);
    if (!pose) pose = next;
    for (const key in next) pose[key] += (next[key] - pose[key]) * ease;
  }

  effectsCtx.clearRect(0, 0, effectsCanvas.width, effectsCanvas.height);

  const fullFace = pose
    ? {
        x: pose.x / GLOW_SCALE,
        y: pose.y / GLOW_SCALE
      }
    : {
        x: effectsCanvas.width / 2,
        y: effectsCanvas.height * 0.38
      };

  // Background illumination: charging and firing only.
  const burstStrength =
    phase === "firing"
      ? intensity
      : phase === "charging"
        ? intensity * charge * 0.6
        : 0;

  drawBackBurst(fullFace, now, burstStrength);

  if (!pose || intensity < 0.01) return;

  const speed = { idle: 0.0016, charging: 0.0016 + 0.006 * charge, firing: 0.009 }[phase] ?? 0.0016;
  const scene = { x: pose.x, y: pose.y, angle: pose.angle, alpha: intensity, size: pose.size, phase, charge, now, pulse: 1 + 0.04 * Math.sin(now * speed) };

  glowCtx.globalCompositeOperation = "source-over";
  glowCtx.clearRect(0, 0, glowCanvas.width, glowCanvas.height);
  glowCtx.save();
  glowCtx.translate(pose.x, pose.y);
  glowCtx.rotate(pose.angle);
  glowCtx.globalCompositeOperation = "source-over"; // keeps cyan visible on bright walls
  backLayers.forEach((layer) => layer(glowCtx, scene));
  glowCtx.restore();

  effectsCtx.globalAlpha = intensity;
  effectsCtx.drawImage(glowCanvas, 0, 0, effectsCanvas.width, effectsCanvas.height);
  effectsCtx.globalAlpha = 1;

  // Radial impact lines appear together when firing begins.
   if (phase === "firing") {
    effectsCtx.save();
    effectsCtx.globalAlpha = intensity;
    drawSpeedLines(fullFace, now);
    effectsCtx.restore();
  }

  frontLayers.forEach((layer) => layer(effectsCtx, scene));
}
requestAnimationFrame(animate);
