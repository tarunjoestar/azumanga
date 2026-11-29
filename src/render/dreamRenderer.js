/**
 * Cel-shaded HTML5 Canvas 2D renderer for Chiyo's Dad Dreamscape.
 */

export class DreamRenderer {
  constructor() {
    this.spriteLoaded = false;
    this.spriteClean = null;
    this.spriteGremlin = null;
    this.#loadChiyoDadSprite('./assets/chiyos-dad-blank.png');

    this.clouds = Array.from({ length: 8 }, (_, i) => ({
      x: (i / 8) * 1.3 - 0.15,
      y: 0.1 + ((i * 37) % 45) / 100,
      scale: 0.7 + ((i * 23) % 50) / 100,
      speed: 0.015 + ((i * 13) % 10) * 0.0025,
    }));

    this.petals = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 0.073) % 1,
      y: ((i * 0.19) % 1) - 0.2,
      vx: 0.02 + (i % 5) * 0.01,
      vy: 0.09 + (i % 7) * 0.02,
      rot: i * 0.6,
      isCat: i % 6 === 0,
      color: i % 2 === 0 ? '#FFB7D5' : '#FFD4E6',
    }));

    this.feathers = Array.from({ length: 20 }, (_, i) => ({
      x: (i * 0.11) % 1,
      y: (i * 0.17) % 1,
      sway: i * 0.9,
      speed: 0.04 + (i % 4) * 0.015,
    }));

    this.steamPuffs = [];
    this.lastSteamSpawn = 0;
  }

  renderFrame(ctx, width, height, state) {
    const {
      nowMs,
      dtSec,
      blendshapes,
      headPose,
      dreamIntensity,
      activeEvent,
      charging,
      hasTracking,
    } = state;

    const t = nowMs * 0.001;
    const isHallo = activeEvent?.id === 'hallo_everynyan';
    const isOhMyGah = activeEvent?.id === 'oh_my_gah';
    const isBird = activeEvent?.id === 'wish_bird';
    const isGremlin = activeEvent?.id === 'gremlin_mode';
    const isMach10 = activeEvent?.id === 'mach_10';

    const eventProgress = activeEvent
      ? Math.min(1, Math.max(0, (nowMs - activeEvent.startedAt) / activeEvent.durationMs))
      : 0;

    // 1. Background Sky Gradient
    this.#drawSky(ctx, width, height, t, dreamIntensity, isHallo, isBird, isOhMyGah);

    // 2. Retro Perspective Grid & Vaporwave Sun
    this.#drawVaporwaveHorizon(ctx, width, height, t, headPose, dreamIntensity, isHallo);

    // 3. Scrolling Pixel / Cel Clouds
    const cloudSpeedMult = isBird ? 0.15 : 0.6 + dreamIntensity * 1.9;
    this.#drawClouds(ctx, width, height, dtSec, cloudSpeedMult, isHallo);

    // 4. Manga Speed Lines for TR-2 "OH MY GAH!"
    if (isOhMyGah) {
      this.#drawMangaSpeedLines(ctx, width, height, t);
    }

    // 5. Screen shake for dramatic impact
    ctx.save();
    if (isOhMyGah && eventProgress < 0.85) {
      const mag = (1 - eventProgress) * 11;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Compute Chiyo's Dad world position
    const baseSize = Math.min(width, height) * 0.22;
    let cx = width * 0.5 + (headPose.yaw / 60) * width * 0.08;
    let cy =
      height * 0.48 +
      (headPose.pitch / 45) * height * 0.06 +
      Math.sin(t * 2.1) * (8 + dreamIntensity * 10);

    if (isBird) {
      const floatUp = Math.sin(Math.min(1, eventProgress * 1.25) * Math.PI * 0.5);
      cy -= floatUp * height * 0.16;
    }

    let rainbowTrailX = null;
    if (isMach10) {
      const dir = activeEvent.direction >= 0 ? 1 : -1;
      if (eventProgress < 0.45) {
        const p = eventProgress / 0.45;
        const ease = p * p * (3 - 2 * p);
        rainbowTrailX = { startX: cx, dir };
        cx += dir * ease * width * 0.95;
      } else {
        const p = (eventProgress - 0.45) / 0.55;
        const ease = 1 - Math.pow(1 - p, 3);
        cx = cx - dir * width * 0.75 * (1 - ease);
      }
    }

    // 6. Rainbow Motion Trail (TR-5)
    if (isMach10 && rainbowTrailX) {
      this.#drawRainbowTrail(ctx, cx, cy, baseSize, rainbowTrailX.dir, width);
    }

    // 7. Golden Halo Charge Ring (TR-1 charging or any active charge)
    if (charging && charging.progress > 0.02) {
      this.#drawChargeHalo(ctx, cx, cy, baseSize * 1.38, charging);
    }

    // 8. Angel Wings behind Chiyo's Dad (TR-3)
    if (isBird) {
      this.#drawAngelWings(ctx, cx, cy, baseSize, t, eventProgress);
    }

    // 9. Draw Chiyo's Dad (uploaded sprite with live facial mirroring)
    this.#drawChiyosDad(ctx, {
      cx,
      cy,
      radius: baseSize,
      blendshapes,
      headPose,
      t,
      isOhMyGah,
      isGremlin,
      isBird,
      canvasHeight: height,
      hasTracking,
    });

    // 10. Gremlin Mode Effects: Steam puffs from ears & orbiting Sata Andagi
    if (isGremlin) {
      this.#updateAndDrawGremlinEffects(ctx, cx, cy, baseSize, nowMs, dtSec, t);
    } else {
      this.steamPuffs.length = 0;
    }

    // 11. Cherry Blossoms & Mini Cats (TR-1)
    if (isHallo) {
      this.#drawBlossomsAndCats(ctx, width, height, dtSec, t);
    }

    // 12. Bird Feathers (TR-3)
    if (isBird) {
      this.#drawFeathers(ctx, width, height, dtSec, t);
    }

    ctx.restore();

    // 13. Anime Cut-in Banner for TR-1 / Event Captions
    if (activeEvent) {
      this.#drawAnimeBanner(ctx, width, height, activeEvent, eventProgress);
    }

    // 14. Chromatic Aberration & CRT Scanlines (scaled by Dream Intensity)
    this.#drawPostFX(ctx, width, height, dreamIntensity, t, isOhMyGah);
  }

  #drawSky(ctx, width, height, t, intensity, isHallo, isBird, isOhMyGah) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    if (isHallo) {
      grad.addColorStop(0, '#FF7B9C');
      grad.addColorStop(0.45, '#FFB38A');
      grad.addColorStop(1, '#FFE6A7');
    } else if (isOhMyGah) {
      grad.addColorStop(0, '#FFE45E');
      grad.addColorStop(0.5, '#FF9F68');
      grad.addColorStop(1, '#FFF1C9');
    } else if (isBird) {
      grad.addColorStop(0, '#A5E2FF');
      grad.addColorStop(0.55, '#E4D8FF');
      grad.addColorStop(1, '#FFF3FA');
    } else {
      const pulse = Math.sin(t * (0.6 + intensity * 2.2)) * intensity * 12;
      grad.addColorStop(0, `hsl(${206 + pulse}, 92%, 78%)`);
      grad.addColorStop(0.52, `hsl(${292 + pulse * 0.7}, 82%, 86%)`);
      grad.addColorStop(1, `hsl(${336 + pulse * 0.5}, 95%, 88%)`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  #drawVaporwaveHorizon(ctx, width, height, t, headPose, intensity, isHallo) {
    const horizonY = height * 0.74;
    const parallaxX = -(headPose.yaw / 60) * 30;

    // Retro Sun
    const sunR = Math.min(width, height) * 0.17;
    const sunX = width * 0.5 + parallaxX * 0.4;
    const sunY = horizonY - sunR * 0.25;
    const sunGrad = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sunGrad.addColorStop(0, isHallo ? '#FFF48F' : '#FFE084');
    sunGrad.addColorStop(1, isHallo ? '#FF4F81' : '#FF82C4');

    ctx.save();
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = sunGrad;
    ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);

    // Classic horizontal sun scan cuts
    ctx.fillStyle = isHallo ? 'rgba(255, 165, 140, 0.55)' : 'rgba(255, 200, 232, 0.55)';
    for (let i = 0; i < 6; i++) {
      const stripeY = sunY + sunR * (0.1 + i * 0.14);
      const stripeH = 2 + i * 2.2;
      ctx.fillRect(sunX - sunR, stripeY, sunR * 2, stripeH);
    }
    ctx.restore();

    // Horizon Floor
    const floorGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    floorGrad.addColorStop(0, isHallo ? 'rgba(255,140,170,0.45)' : 'rgba(175,135,255,0.35)');
    floorGrad.addColorStop(1, isHallo ? 'rgba(190,65,135,0.65)' : 'rgba(110,85,205,0.58)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // Perspective Grid
    ctx.save();
    ctx.strokeStyle = isHallo
      ? `rgba(255, 240, 180, ${0.35 + intensity * 0.35})`
      : `rgba(255, 255, 255, ${0.28 + intensity * 0.35})`;
    ctx.lineWidth = 1.4;

    const vpX = width * 0.5 + parallaxX;
    for (let i = -12; i <= 12; i++) {
      ctx.beginPath();
      ctx.moveTo(vpX + i * 32, horizonY);
      ctx.lineTo(vpX + i * 220, height);
      ctx.stroke();
    }

    const scroll = (t * (0.4 + intensity * 1.4)) % 1;
    for (let i = 0; i < 10; i++) {
      const p = (i + scroll) / 10;
      const y = horizonY + Math.pow(p, 2.1) * (height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  #drawClouds(ctx, width, height, dtSec, speedMult, isHallo) {
    ctx.save();
    for (const c of this.clouds) {
      c.x += c.speed * speedMult * dtSec;
      if (c.x > 1.25) c.x = -0.25;

      const x = c.x * width;
      const y = c.y * height;
      const s = c.scale * Math.min(width, height) * 0.085;

      ctx.fillStyle = isHallo ? 'rgba(255, 238, 220, 0.85)' : 'rgba(255, 255, 255, 0.86)';
      ctx.strokeStyle = 'rgba(104, 120, 175, 0.35)';
      ctx.lineWidth = 2.5;

      ctx.beginPath();
      ctx.arc(x, y, s * 0.55, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(x + s * 0.5, y - s * 0.32, s * 0.52, Math.PI, Math.PI * 2);
      ctx.arc(x + s * 1.15, y - s * 0.14, s * 0.46, Math.PI * 1.15, Math.PI * 1.95);
      ctx.arc(x + s * 1.45, y + s * 0.15, s * 0.38, Math.PI * 1.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  #drawMangaSpeedLines(ctx, width, height, t) {
    ctx.save();
    const cx = width * 0.5;
    const cy = height * 0.48;
    const maxR = Math.hypot(width, height);
    const count = 64;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.sin(t * 18 + i) * 0.03;
      const inner = maxR * (0.24 + ((i * 17) % 10) * 0.015);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(20, 14, 18, 0.72)' : 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 2 + (i % 4) * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * maxR, cy + Math.sin(angle) * maxR);
      ctx.stroke();
    }
    ctx.restore();
  }

  #drawRainbowTrail(ctx, cx, cy, baseSize, dir, width) {
    const colors = ['#FF4D6D', '#FF9E00', '#FFE600', '#38E54D', '#2EC4FF', '#9B5DE5'];
    const bandH = (baseSize * 1.45) / colors.length;
    const trailLen = width * 0.75;
    ctx.save();
    ctx.globalAlpha = 0.85;
    colors.forEach((col, i) => {
      ctx.fillStyle = col;
      const y = cy - baseSize * 0.72 + i * bandH;
      const x = dir > 0 ? cx - trailLen : cx;
      ctx.fillRect(x, y, trailLen, bandH + 1);
    });
    ctx.restore();
  }

  #drawChargeHalo(ctx, cx, cy, radius, charging) {
    ctx.save();
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + Math.PI * 2 * charging.progress;

    // Soft outer glow ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 240, 160, 0.35)';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Active filling golden halo
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.strokeStyle = '#FFD700';
    ctx.shadowColor = '#FFA800';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Label pill above ring
    ctx.shadowBlur = 0;
    ctx.font = 'bold 14px Tahoma, Verdana, sans-serif';
    ctx.textAlign = 'center';
    const label = `${charging.def.icon} ${charging.def.title} ${Math.round(charging.progress * 100)}%`;
    const pillW = ctx.measureText(label).width + 22;
    ctx.fillStyle = 'rgba(25, 16, 40, 0.78)';
    this.#roundRect(ctx, cx - pillW / 2, cy - radius - 34, pillW, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#FFE875';
    ctx.fillText(label, cx, cy - radius - 17);
    ctx.restore();
  }

  #drawAngelWings(ctx, cx, cy, r, t, progress) {
    const flap = Math.sin(t * 7.5) * 0.16;
    const scale = Math.min(1, progress * 3.5);
    const spriteH = r * 2.55;
    const spriteW = spriteH * (170 / 214);
    ctx.save();
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx + side * spriteW * 0.18, cy - spriteH * 0.32);
      ctx.scale(side * scale, scale);
      ctx.rotate(flap);

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#3A4A6B';
      ctx.lineWidth = Math.max(2.5, r * 0.035);

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(r * 0.65, -r * 0.95, r * 1.45, -r * 0.72, r * 1.55, -r * 0.15);
      ctx.bezierCurveTo(r * 1.25, -r * 0.02, r * 1.38, r * 0.25, r * 1.05, r * 0.34);
      ctx.bezierCurveTo(r * 0.85, r * 0.36, r * 0.95, r * 0.58, r * 0.52, r * 0.52);
      ctx.bezierCurveTo(r * 0.28, r * 0.46, r * 0.12, r * 0.25, 0, r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cel shadow feather ridge
      ctx.fillStyle = 'rgba(182, 210, 255, 0.45)';
      ctx.beginPath();
      ctx.moveTo(r * 0.12, r * 0.06);
      ctx.quadraticCurveTo(r * 0.75, -r * 0.25, r * 1.2, -r * 0.08);
      ctx.quadraticCurveTo(r * 0.6, r * 0.38, r * 0.12, r * 0.06);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  #loadChiyoDadSprite(src) {
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 170;
      const h = img.naturalHeight || 214;

      // 1. Remove exterior white background via border-connected flood fill
      const cleanCanvas = document.createElement('canvas');
      cleanCanvas.width = w;
      cleanCanvas.height = h;
      const cctx = cleanCanvas.getContext('2d');
      cctx.drawImage(img, 0, 0);

      const imgData = cctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const visited = new Uint8Array(w * h);
      const queue = [];

      const isNearWhite = (idx) => {
        const p = idx * 4;
        return data[p] > 232 && data[p + 1] > 232 && data[p + 2] > 232;
      };

      for (let x = 0; x < w; x++) {
        queue.push(x, (h - 1) * w + x);
      }
      for (let y = 0; y < h; y++) {
        queue.push(y * w, y * w + (w - 1));
      }

      let head = 0;
      while (head < queue.length) {
        const idx = queue[head++];
        if (visited[idx]) continue;
        visited[idx] = 1;
        if (!isNearWhite(idx)) continue;

        data[idx * 4 + 3] = 0;
        const x = idx % w;
        const y = (idx / w) | 0;
        if (x > 0) queue.push(idx - 1);
        if (x < w - 1) queue.push(idx + 1);
        if (y > 0) queue.push(idx - w);
        if (y < h - 1) queue.push(idx + w);
      }

      // Soft anti-alias edge pass for pixels touching transparent background
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          const p = idx * 4;
          if (data[p + 3] === 0) continue;
          const touchesTransparent =
            data[(idx - 1) * 4 + 3] === 0 ||
            data[(idx + 1) * 4 + 3] === 0 ||
            data[(idx - w) * 4 + 3] === 0 ||
            data[(idx + w) * 4 + 3] === 0;
          if (touchesTransparent && data[p] > 195 && data[p + 1] > 195 && data[p + 2] > 195) {
            const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
            data[p + 3] = Math.max(0, Math.min(255, Math.round((245 - lum) * 4)));
          }
        }
      }
      cctx.putImageData(imgData, 0, 0);

      // 2. Create Gremlin orange-red flushed variant directly from the clean blank-face sprite
      const gremlinCanvas = document.createElement('canvas');
      gremlinCanvas.width = w;
      gremlinCanvas.height = h;
      const gctx = gremlinCanvas.getContext('2d');
      gctx.drawImage(cleanCanvas, 0, 0);
      gctx.globalCompositeOperation = 'source-atop';
      gctx.fillStyle = 'rgba(255, 72, 36, 0.52)';
      gctx.fillRect(0, 0, w, h);
      gctx.globalCompositeOperation = 'source-over';

      this.spriteClean = cleanCanvas;
      this.spriteGremlin = gremlinCanvas;
      this.spriteLoaded = true;
    };
    img.src = src;
  }

  #drawChiyosDad(ctx, opts) {
    const { cx, cy, radius: r, blendshapes, headPose, isOhMyGah, isGremlin, canvasHeight } = opts;

    const jawOpen = blendshapes.jawOpen ?? 0;
    const mouthFunnel = blendshapes.mouthFunnel ?? 0;
    const smile = ((blendshapes.mouthSmileLeft ?? 0) + (blendshapes.mouthSmileRight ?? 0)) / 2;
    const blink = ((blendshapes.eyeBlinkLeft ?? 0) + (blendshapes.eyeBlinkRight ?? 0)) / 2;
    const squint = ((blendshapes.eyeSquintLeft ?? 0) + (blendshapes.eyeSquintRight ?? 0)) / 2;
    const browInner = blendshapes.browInnerUp ?? 0;
    const browOuter = ((blendshapes.browOuterUpLeft ?? 0) + (blendshapes.browOuterUpRight ?? 0)) / 2;

    const rollRad = (headPose.roll * Math.PI) / 180;
    const yawTiltScale = Math.max(0.82, Math.cos((headPose.yaw * Math.PI) / 180 * 0.45));

    const spriteH = r * 2.55;
    const spriteW = spriteH * (170 / 214);
    const yawShift = (headPose.yaw / 50) * spriteW * 0.065;
    const pitchShift = (headPose.pitch / 45) * spriteH * 0.045;
    const outline = Math.max(2.2, r * 0.032);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rollRad);
    ctx.scale(yawTiltScale, 1);

    // Subtle floating aura shadow below feet
    ctx.fillStyle = 'rgba(65, 35, 95, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, spriteH * 0.51, spriteW * 0.32, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    const eyeSquash = Math.min(1, blink * 0.95 + squint * 0.85);
    const browLift = Math.min(1, browInner * 0.7 + browOuter * 0.5);

    if (this.spriteLoaded) {
      const baseImg = isGremlin ? this.spriteGremlin : this.spriteClean;
      ctx.drawImage(baseImg, -spriteW / 2, -spriteH / 2, spriteW, spriteH);
    } else {
      // Fallback placeholder capsule while sprite decodes
      ctx.fillStyle = isGremlin ? '#FF6A4D' : '#ECB548';
      ctx.strokeStyle = '#2B1B12';
      ctx.lineWidth = outline;
      ctx.beginPath();
      ctx.ellipse(0, 0, spriteW * 0.24, spriteH * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Dynamic facial expression overlay aligned to the uploaded Chiyo's Dad sprite
    const fx = yawShift;
    const fy = pitchShift;
    const pupilShrink = 1 - Math.min(0.68, browLift * 0.65);

    if (isGremlin) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 35, 35, 0.42)';
      ctx.beginPath();
      ctx.ellipse(fx - spriteW * 0.11, fy - spriteH * 0.11, spriteW * 0.04, spriteH * 0.018, 0, 0, Math.PI * 2);
      ctx.ellipse(fx + spriteW * 0.11, fy - spriteH * 0.11, spriteW * 0.04, spriteH * 0.018, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Almond Cat Eyes matching the uploaded sprite
    for (const side of [-1, 1]) {
      const ex = fx + side * spriteW * 0.068;
      const ey = fy - spriteH * 0.18;
      const eyeW = spriteW * 0.056;
      const eyeH = spriteH * 0.042 * Math.max(0.08, 1 - eyeSquash * 0.92);

      if (browLift > 0.12) {
        ctx.save();
        ctx.strokeStyle = '#2B1B12';
        ctx.lineWidth = outline * 0.72;
        ctx.lineCap = 'round';
        const by = ey - spriteH * (0.048 + browLift * 0.025);
        ctx.beginPath();
        ctx.moveTo(ex - eyeW * 0.7, by + side * browInner * r * 0.03);
        ctx.quadraticCurveTo(ex, by - r * 0.05 * browLift, ex + eyeW * 0.7, by);
        ctx.stroke();
        ctx.restore();
      }

      if (eyeSquash > 0.68) {
        ctx.save();
        ctx.strokeStyle = '#2B1B12';
        ctx.lineWidth = outline * 0.95;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - eyeW * 0.9, ey);
        ctx.quadraticCurveTo(ex, ey + (isGremlin ? -r * 0.04 : r * 0.03), ex + eyeW * 0.9, ey);
        ctx.stroke();
        ctx.restore();
      } else {
        // Almond shape sclera
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(ex - eyeW, ey + eyeH * 0.1);
        ctx.quadraticCurveTo(ex, ey - eyeH * 1.15, ex + eyeW, ey + eyeH * 0.1);
        ctx.quadraticCurveTo(ex, ey + eyeH * 1.15, ex - eyeW, ey + eyeH * 0.1);
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = outline * 0.75;
        ctx.strokeStyle = '#2B1B12';
        ctx.stroke();

        ctx.clip();
        const pupilR = spriteW * 0.034 * pupilShrink;
        const lookX = fx * 0.2;
        const lookY = fy * 0.2;
        ctx.beginPath();
        ctx.ellipse(
          ex + lookX,
          ey + lookY,
          Math.max(2, pupilR),
          Math.max(2, pupilR * 1.15),
          0,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = '#181312';
        ctx.fill();
        ctx.restore();
      }
    }

    // Mouth aligned to sprite's `:3` + pink tongue anchor
    const mx = fx;
    const my = fy - spriteH * 0.102;
    const openAmount = Math.min(1.4, jawOpen * 0.95 + mouthFunnel * 0.55);

    if (isOhMyGah || openAmount > 0.16) {
      const mouthW = spriteW * (0.065 + mouthFunnel * 0.035 + smile * 0.025);
      const maxDrop = isOhMyGah
        ? Math.max(spriteH * 0.45, canvasHeight - cy - my + 40)
        : spriteH * (0.04 + openAmount * 0.19);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(mx - mouthW, my);
      ctx.quadraticCurveTo(mx, my - r * 0.04, mx + mouthW, my);
      ctx.bezierCurveTo(
        mx + mouthW * 1.05,
        my + maxDrop,
        mx - mouthW * 1.05,
        my + maxDrop,
        mx - mouthW,
        my
      );
      ctx.closePath();
      ctx.fillStyle = '#8E243B';
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#F28B99';
      ctx.beginPath();
      ctx.ellipse(
        mx,
        my + maxDrop * 0.76,
        mouthW * 0.72,
        Math.min(spriteH * 0.07, maxDrop * 0.35),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();

      ctx.lineWidth = outline * 0.78;
      ctx.strokeStyle = '#2B1B12';
      ctx.stroke();
      ctx.restore();
    } else if (smile > 0.14) {
      const w = spriteW * (0.045 + smile * 0.045);
      const dip = spriteH * (0.018 + smile * 0.015);
      ctx.save();
      // Little pink tongue blep
      ctx.fillStyle = '#E88592';
      ctx.strokeStyle = '#2B1B12';
      ctx.lineWidth = outline * 0.65;
      ctx.beginPath();
      ctx.ellipse(mx, my + dip * 0.95, w * 0.42, dip * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // :3 upper curve
      ctx.strokeStyle = '#2B1B12';
      ctx.lineWidth = outline * 0.75;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mx - w, my - dip * 0.15);
      ctx.quadraticCurveTo(mx - w * 0.5, my + dip * 0.8, mx, my);
      ctx.quadraticCurveTo(mx + w * 0.5, my + dip * 0.8, mx + w, my - dip * 0.15);
      ctx.stroke();
      ctx.restore();
    } else {
      // Iconic :3 + pink tongue matching uploaded artwork even during blinks/squints/tilts
      const w = spriteW * 0.042;
      const dip = spriteH * 0.016;
      ctx.save();
      ctx.fillStyle = '#E88592';
      ctx.strokeStyle = '#2B1B12';
      ctx.lineWidth = outline * 0.6;
      ctx.beginPath();
      ctx.ellipse(mx, my + dip * 1.1, w * 0.38, dip * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#2B1B12';
      ctx.lineWidth = outline * 0.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mx - w, my);
      ctx.quadraticCurveTo(mx - w * 0.48, my + dip * 0.7, mx, my);
      ctx.quadraticCurveTo(mx + w * 0.48, my + dip * 0.7, mx + w, my);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  #updateAndDrawGremlinEffects(ctx, cx, cy, r, nowMs, dtSec, t) {
    const spriteH = r * 2.55;
    const spriteW = spriteH * (170 / 214);
    if (nowMs - this.lastSteamSpawn > 160) {
      this.lastSteamSpawn = nowMs;
      for (const side of [-1, 1]) {
        this.steamPuffs.push({
          x: cx + side * spriteW * 0.13,
          y: cy - spriteH * 0.38,
          vx: side * (28 + Math.random() * 25),
          vy: -(48 + Math.random() * 35),
          size: r * 0.14,
          life: 0,
          maxLife: 0.75,
        });
      }
    }

    ctx.save();
    for (let i = this.steamPuffs.length - 1; i >= 0; i--) {
      const p = this.steamPuffs[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        this.steamPuffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#4A302C';
      ctx.lineWidth = 2;
      const rad = p.size * (1 + p.life * 1.4);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Orbiting golden Sata Andagi pastries!
    const count = 4;
    for (let i = 0; i < count; i++) {
      const angle = t * 3.1 + (i / count) * Math.PI * 2;
      const ox = cx + Math.cos(angle) * r * 1.42;
      const oy = cy - r * 0.15 + Math.sin(angle) * r * 0.45;
      const pr = r * 0.2;

      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = '#D9822B';
      ctx.strokeStyle = '#3D2010';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Crispy golden crack highlight
      ctx.strokeStyle = '#FFE08A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-pr * 0.4, -pr * 0.25);
      ctx.lineTo(0, pr * 0.1);
      ctx.lineTo(pr * 0.45, -pr * 0.2);
      ctx.moveTo(0, pr * 0.1);
      ctx.lineTo(pr * 0.05, pr * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  #drawBlossomsAndCats(ctx, width, height, dtSec, t) {
    ctx.save();
    for (const p of this.petals) {
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.rot += dtSec * 2.2;
      if (p.y > 1.1) {
        p.y = -0.1;
        p.x = Math.random();
      }
      if (p.x > 1.1) p.x = -0.1;

      const px = p.x * width + Math.sin(t * 2 + p.rot) * 14;
      const py = p.y * height;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.sin(p.rot) * 0.4);
      if (p.isCat) {
        // Mini floating Chiyo-cat
        ctx.fillStyle = '#FFF7D6';
        ctx.strokeStyle = '#3B2518';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Tiny ears
        ctx.beginPath();
        ctx.moveTo(-10, -7);
        ctx.lineTo(-12, -16);
        ctx.lineTo(-4, -11);
        ctx.moveTo(10, -7);
        ctx.lineTo(12, -16);
        ctx.lineTo(4, -11);
        ctx.fill();
        ctx.stroke();
        // Tiny :3 face
        ctx.fillStyle = '#3B2518';
        ctx.fillRect(-5, -3, 2, 2);
        ctx.fillRect(3, -3, 2, 2);
      } else {
        // Cherry blossom petal
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#E67DA8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.bezierCurveTo(9, -6, 9, 6, 0, 8);
        ctx.bezierCurveTo(-9, 6, -9, -6, 0, -8);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  #drawFeathers(ctx, width, height, dtSec, t) {
    ctx.save();
    for (const f of this.feathers) {
      f.y -= f.speed * dtSec;
      if (f.y < -0.1) f.y = 1.1;
      const fx = f.x * width + Math.sin(t * 1.5 + f.sway) * 24;
      const fy = f.y * height;

      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(Math.sin(t + f.sway) * 0.35);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = 'rgba(130, 165, 230, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  #drawAnimeBanner(ctx, width, height, activeEvent, progress) {
    const enter = Math.min(1, progress * 6);
    const exit = progress > 0.85 ? (1 - progress) / 0.15 : 1;
    const alpha = Math.min(enter, exit);
    if (alpha <= 0) return;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (activeEvent.id === 'hallo_everynyan') {
      const barH = 74;
      const barY = height * 0.14;
      ctx.fillStyle = 'rgba(25, 12, 48, 0.84)';
      ctx.fillRect(0, barY, width, barH);
      ctx.fillStyle = '#FFD700';
      ctx.fillRect(0, barY, width, 4);
      ctx.fillRect(0, barY + barH - 4, width, 4);

      ctx.font = `900 ${Math.max(18, Math.min(30, width * 0.025))}px "Trebuchet MS", Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#2B0F2E';
      ctx.strokeText(activeEvent.caption, width / 2, barY + barH / 2);
      ctx.fillStyle = '#FFE44D';
      ctx.fillText(activeEvent.caption, width / 2, barY + barH / 2);
    } else {
      // Classic 2002 anime fansub caption at bottom-center above toolbar
      const fontSize = Math.max(20, Math.min(34, width * 0.03));
      ctx.font = `900 ${fontSize}px "Arial Black", Impact, sans-serif`;
      ctx.textAlign = 'center';
      const y = height - 102;
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#111111';
      ctx.strokeText(activeEvent.caption, width / 2, y);
      ctx.fillStyle = '#FFE83B';
      ctx.fillText(activeEvent.caption, width / 2, y);
    }

    ctx.restore();
  }

  #drawPostFX(ctx, width, height, intensity, t, isOhMyGah) {
    // Chromatic aberration subtle color fringe at high intensity
    if (intensity > 0.25 || isOhMyGah) {
      const shift = (intensity * 4 + (isOhMyGah ? 5 : 0)) * (0.8 + 0.2 * Math.sin(t * 25));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = `rgba(255, 0, 128, ${0.06 + intensity * 0.09})`;
      ctx.lineWidth = shift;
      ctx.strokeRect(shift * 0.5, 0, width - shift, height);
      ctx.strokeStyle = `rgba(0, 235, 255, ${0.06 + intensity * 0.09})`;
      ctx.strokeRect(-shift * 0.5, 0, width - shift, height);
      ctx.restore();
    }

    // Subtle CRT scanlines
    const scanAlpha = 0.04 + intensity * 0.14;
    ctx.save();
    ctx.fillStyle = `rgba(18, 12, 32, ${scanAlpha})`;
    for (let y = 0; y < height; y += 4) {
      ctx.fillRect(0, y, width, 1);
    }
    ctx.restore();
  }

  #roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
