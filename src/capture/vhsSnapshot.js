/**
 * Captures the live dreamscape canvas into a 2002 anime broadcast VHS Polaroid screenshot.
 */
export function captureVhsPolaroid(sourceCanvas, { triggerId = 'manual', caption = '' } = {}) {
  const outW = 960;
  const outH = 600;
  const off = document.createElement('canvas');
  off.width = outW;
  off.height = outH;
  const ctx = off.getContext('2d');

  // White Polaroid / CRT broadcast matte frame
  ctx.fillStyle = '#F3EFE4';
  ctx.fillRect(0, 0, outW, outH);

  const padX = 24;
  const padTop = 22;
  const frameW = outW - padX * 2;
  const frameH = outH - 96;

  // Draw scaled source canvas preserving cover crop
  const srcRatio = sourceCanvas.width / Math.max(1, sourceCanvas.height);
  const dstRatio = frameW / frameH;
  let sx = 0;
  let sy = 0;
  let sw = sourceCanvas.width;
  let sh = sourceCanvas.height;

  if (srcRatio > dstRatio) {
    sw = sourceCanvas.height * dstRatio;
    sx = (sourceCanvas.width - sw) / 2;
  } else {
    sh = sourceCanvas.width / dstRatio;
    sy = (sourceCanvas.height - sh) / 2;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padTop, frameW, frameH);
  ctx.clip();

  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, padX, padTop, frameW, frameH);

  // VHS horizontal tracking noise bar + CRT scanlines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  for (let y = padTop; y < padTop + frameH; y += 3) {
    ctx.fillRect(padX, y, frameW, 1);
  }
  const glitchY = padTop + frameH * 0.78;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(padX, glitchY, frameW, 4);

  // CRT corner vignette
  const vig = ctx.createRadialGradient(
    outW / 2,
    padTop + frameH / 2,
    frameW * 0.28,
    outW / 2,
    padTop + frameH / 2,
    frameW * 0.65
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(18,10,28,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(padX, padTop, frameW, frameH);

  // Amber VHS OSD timestamp (`2002.04.08 PM 11:42`)
  const timestampLabel = '2002.04.08 PM 11:42';
  ctx.font = 'bold 20px "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.fillText('PLAY ▶   SP', padX + 20, padTop + 34);
  ctx.fillStyle = '#FFB347';
  ctx.fillText('PLAY ▶   SP', padX + 18, padTop + 32);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.fillText(timestampLabel, padX + frameW - 18, padTop + 34);
  ctx.fillStyle = '#FFB347';
  ctx.fillText(timestampLabel, padX + frameW - 20, padTop + 32);

  // Yellow English fansub caption
  const subText = caption || 'HALLO EVERYNYAN! HOW ARE YOU? FINE, THANK YOU.';
  ctx.font = '900 24px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#111111';
  ctx.strokeText(subText, outW / 2, padTop + frameH - 26);
  ctx.fillStyle = '#FFE938';
  ctx.fillText(subText, outW / 2, padTop + frameH - 26);
  ctx.restore();

  // Inner Polaroid bezel outline
  ctx.strokeStyle = '#CFC8B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, padTop, frameW, frameH);

  // Polaroid bottom handwriting label
  ctx.fillStyle = '#3B3442';
  ctx.font = 'bold 18px "Comic Sans MS", "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`AZUMANGA DREAMSCAPE // ${triggerId.toUpperCase()}`, padX + 6, outH - 30);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#7E7287';
  ctx.font = '14px "Courier New", monospace';
  ctx.fillText('TV TOKYO VHS RIP [CH-03]', outW - padX - 6, outH - 30);

  return {
    dataUrl: off.toDataURL('image/png'),
    filename: `chiyos-dad-${triggerId}-2002.png`,
    timestampLabel,
    caption: subText,
    triggerId,
  };
}
