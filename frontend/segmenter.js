import {
  FilesetResolver,
  ImageSegmenter
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs";

const PARTICLE_COUNT = 100;

const particles = Array.from({ length: PARTICLE_COUNT }, () => {
  const angle = 65 * Math.PI / 180;
  const speed = 0.0015 + Math.random() * 0.002;

  return {
    x: Math.random(),
    y: Math.random(),

    radius: 1.5 + Math.random() * 2.0,

    // Overall upward-right movement, with individual variation
    speedX: speed * Math.cos(angle) * (0.65 + Math.random() * 0.7),
    speedY: -speed * Math.sin(angle) * (0.65 + Math.random() * 0.7),

    // Individual wandering
    driftX: (Math.random() - 0.5) * 0.0005,
    driftY: (Math.random() - 0.5) * 0.0005,

    // Smoothly changing movement
    wanderSpeed: 0.0005 + Math.random() * 0.001,
    wanderOffset: Math.random() * Math.PI * 2,

    alpha: 0.65 + Math.random() * 0.35,
    twinkleOffset: Math.random() * Math.PI * 2
  };
});

function drawBackground(timestamp = performance.now()) {
  const canvas = document.getElementById("background");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const width = canvas.width;
  const height = canvas.height;

  // Bright icy-blue-white background
  ctx.fillStyle = "#eaf8ff";
  ctx.fillRect(0, 0, width, height);

  // Very subtle variation in brightness
  const breath = Math.sin(timestamp * 0.0007);
  const brightness = 0.96 + breath * 0.025;

  ctx.fillStyle = `rgba(255, 255, 255, ${brightness})`;
  ctx.fillRect(0, 0, width, height);


  requestAnimationFrame(drawBackground);
}

function drawParticles(timestamp = performance.now()) {
  const canvas = document.getElementById("particles");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");

  const width = canvas.width;
  const height = canvas.height;

  ctx.clearRect(0, 0, width, height);

  for (const p of particles) {
    const wander = Math.sin(
      timestamp * p.wanderSpeed + p.wanderOffset
    );

    p.x += p.speedX + p.driftX + wander * 0.0003;
    p.y += p.speedY + p.driftY + wander * 0.0002;

    // Respawn at the bottom after leaving the screen
    if (p.y < 0) {
      p.y = 1;
      p.x = Math.random();
    }

    if (p.x < 0) p.x = 1;
    if (p.x > 1) p.x = 0;

    const twinkle =
      0.85 + 0.15 * Math.sin(
        timestamp * 0.0015 + p.twinkleOffset
      );

    ctx.beginPath();

    ctx.ellipse(
      p.x * width,
      p.y * height,
      p.radius,
      p.radius * 0.65,
      -65 * Math.PI / 180,
      0,
      Math.PI * 2
    );

    ctx.fillStyle =
      `rgba(255, 255, 255, ${p.alpha * twinkle})`;

    ctx.fill();
  }

  requestAnimationFrame(drawParticles);
}

let imageSegmenter = null;

async function initializeSegmenter() {
  try {
    console.log("Loading MediaPipe...");

    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
    );

    imageSegmenter = await ImageSegmenter.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter_landscape/float16/1/selfie_segmenter_landscape.tflite"
      },
      runningMode: "VIDEO",
      outputCategoryMask: false,
      outputConfidenceMasks: true
    });

    console.log("Person segmentation model loaded!");

  } catch (error) {
    console.error("Segmentation initialization failed:", error);
  }
}

const PALM_INDICES = [0, 1, 5, 9, 13, 17];
const FINGER_CHAINS = [
  [1, 2, 3, 4],     // Thumb
  [5, 6, 7, 8],     // Index
  [9, 10, 11, 12],  // Middle
  [13, 14, 15, 16], // Ring
  [17, 18, 19, 20]  // Pinky
];
const FINGERTIP_INDICES = [4, 8, 12, 16, 20];
//for temporal smoothness

let previousMask = null;
let previousMaskWidth = 0;
let previousMaskHeight = 0;

function drawSilhouetteStrips(ctx, pixels, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";

  const spacing = 7;

  for (let y = 5; y < height - 5; y += spacing) {
    for (let x = 5; x < width - 5; x += spacing) {
      const index = (y * width + x) * 4 + 3;

      const alpha = pixels[index];
      if (alpha < 170) continue;

      const left = pixels[(y * width + x - 1) * 4 + 3];
      const right = pixels[(y * width + x + 1) * 4 + 3];
      const top = pixels[((y - 1) * width + x) * 4 + 3];
      const bottom = pixels[((y + 1) * width + x) * 4 + 3];

      // Detect the silhouette boundary.
      const gx = right - left;
      const gy = bottom - top;

      const gradient = Math.hypot(gx, gy);
      if (gradient < 100) continue;

      // Select only some boundary locations.
      const selection = Math.abs(
        Math.sin(x * 12.9898 + y * 78.233)
      );

      if (selection < 0.91) continue;

      // Gradient points inward toward the silhouette.
      const nx = gx / gradient;
      const ny = gy / gradient;

      // Perpendicular direction determines strip width.
      const px = -ny;
      const py = nx;

      const length = 18 + selection * 28;
      const halfWidth = 1.2 + selection * 1.8;

      // Point begins at the silhouette edge.
      const tipX = x;
      const tipY = y;

      // Wider end extends into the silhouette.
      const endX = x + nx * length;
      const endY = y + ny * length;

      ctx.beginPath();
      ctx.moveTo(tipX, tipY);

      ctx.lineTo(
        endX + px * halfWidth,
        endY + py * halfWidth
      );

      ctx.lineTo(
        endX - px * halfWidth,
        endY - py * halfWidth
      );

      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

window.segmentFrame = function(image, data) {
  if (!imageSegmenter) return;

  const canvas = document.getElementById("effects");
  const ctx = canvas.getContext("2d", {
    willReadFrequently: true
  });

  try {
    imageSegmenter.segmentForVideo(
      image,
      performance.now(),
      (result) => {
        const mask = result.confidenceMasks?.[0];
        if (!mask) return;

        const width = mask.width;
        const height = mask.height;
        const confidence = mask.getAsFloat32Array();

        // reset temporal history if the resolution changes
        if (
          !previousMask ||
          previousMaskWidth !== width ||
          previousMaskHeight !== height
        ) {
          previousMask = new Float32Array(confidence.length);
          previousMaskWidth = width;
          previousMaskHeight = height;
        }

        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        // Draw the original webcam image.
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, width, height);

        const frameData = ctx.getImageData(0, 0, width, height);
        const pixels = frameData.data;

        // Create a separate mask for the hands.
        const handCanvas = document.createElement("canvas");
        handCanvas.width = width;
        handCanvas.height = height;

        const handCtx = handCanvas.getContext("2d", {
          willReadFrequently: true
        });

        handCtx.fillStyle = "white";
        handCtx.strokeStyle = "white";
        handCtx.lineCap = "round";
        handCtx.lineJoin = "round";

        // Draw articulated palm + fingers + fingertips for each detected hand.
        for (const hand of data?.hands || []) {
          if (hand.length < 21) continue;

          const pts = hand.map(([x, y]) => ({
            x: x * width,
            y: y * height
          }));

          const palmSize = Math.hypot(
            pts[9].x - pts[0].x,
            pts[9].y - pts[0].y
          );

          console.log("Hand debug:", {
            canvas: [width, height],
            firstPoint: pts[0],
            middleFingerBase: pts[9],
            palmSize: palmSize,
            fingerThickness: Math.max(8, palmSize * 0.28)
          });

          

          // Scale finger thickness proportionally to hand size (wrist 0 -> middle MCP 9)
          const fingerThickness = Math.max(8, palmSize * 0.34);
          const tipRadius = fingerThickness * 0.52;

          // 1. Palm: filled polygon connecting wrist and finger bases
          handCtx.beginPath();
          handCtx.moveTo(pts[PALM_INDICES[0]].x, pts[PALM_INDICES[0]].y);
          handCtx.closePath();
          handCtx.fill();
          handCtx.lineWidth = palmSize * 0.35;
          handCtx.stroke();

          // 2. Fingers: thick, rounded lines connecting each finger's joints
          handCtx.lineWidth = fingerThickness;
          for (const chain of FINGER_CHAINS) {
            handCtx.beginPath();
            handCtx.moveTo(pts[chain[0]].x, pts[chain[0]].y);
            for (let i = 1; i < chain.length; i++) {
              const p = pts[chain[i]];
              handCtx.lineTo(p.x, p.y);
            }
            handCtx.stroke();
          }

          // 3. Fingertips: circles to smooth the ends
          for (const tipIdx of FINGERTIP_INDICES) {
            const tip = pts[tipIdx];
            handCtx.beginPath();
            handCtx.arc(tip.x, tip.y, tipRadius, 0, Math.PI * 2);
            handCtx.fill();
          }
        }

        const handPixels = handCtx.getImageData(
          0, 0, width, height
        ).data;

        // 4. Combine the person confidence mask with the hand mask.
        for (let i = 0; i < confidence.length; i++) {
          const alphaIndex = i * 4 + 3;

          const personAlpha = Math.round(
            Math.max(0, Math.min(1, confidence[i])) * 255
          );

          const handAlpha = handPixels[alphaIndex];

          pixels[alphaIndex] = Math.max(
            personAlpha,
            handAlpha
          );
        }

        ctx.putImageData(frameData, 0, 0);
        // drawSilhouetteStrips(ctx, pixels, width, height);
      }
    );

  } catch (error) {
    console.error("Segmentation failed:", error);
  }
};

requestAnimationFrame(drawBackground);
requestAnimationFrame(drawParticles);
initializeSegmenter();