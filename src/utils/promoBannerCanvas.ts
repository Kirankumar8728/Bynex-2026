import type { PromoCampaign } from '../data/promoCampaigns';

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const wrapLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] => {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) {
        break;
      }
    } else {
      current = test;
    }
  }
  if (current) {
    const remaining = words.slice(lines.join(' ').split(/\s+/).filter(Boolean).length);
    const tail = lines.length === maxLines - 1 ? remaining.join(' ') : current;
    let finalLine = tail;
    while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 4) {
      finalLine = `${finalLine.slice(0, -4)}...`;
    }
    lines.push(finalLine);
  }
  return lines;
};

const drawDeterministicBadgeMatrix = (
  ctx: CanvasRenderingContext2D,
  seedStr: string,
  x: number,
  y: number,
  size: number,
  accent: string
) => {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, x, y, size, size, 14);
  ctx.fill();

  const pad = 12;
  const cells = 9;
  const cellSize = (size - pad * 2) / cells;
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const isCorner =
        (r < 3 && c < 3) ||
        (r < 3 && c >= cells - 3) ||
        (r >= cells - 3 && c < 3);
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      const fill = isCorner
        ? (r === 1 && c === 1) ||
          (r === 1 && c === cells - 2) ||
          (r === cells - 2 && c === 1) ||
          r === 0 ||
          r === 2 ||
          r === cells - 1 ||
          r === cells - 3 ||
          c === 0 ||
          c === 2 ||
          c === cells - 1 ||
          c === cells - 3
        : (Math.abs(hash) % 10) < 5;
      if (fill) {
        ctx.fillStyle = isCorner ? accent : '#0b0e14';
        ctx.fillRect(x + pad + c * cellSize, y + pad + r * cellSize, cellSize - 1, cellSize - 1);
      }
    }
  }
  ctx.restore();
};

const loadImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

export async function renderPromoBannerDataUrl(
  campaign: PromoCampaign,
  referralCode: string,
  shareUrl: string
): Promise<string> {
  const width = 1200;
  const height = 628;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Base dark canvas
  ctx.fillStyle = '#07090e';
  ctx.fillRect(0, 0, width, height);

  // Full-bleed campaign visual
  const img = await loadImage(campaign.imageUrl);
  if (img) {
    const scale = Math.max(width / img.width, height / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const offsetX = (width - drawW) / 2;
    const offsetY = (height - drawH) / 2;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  }

  // Directional contrast scrim
  const horizGrad = ctx.createLinearGradient(0, 0, width, 0);
  horizGrad.addColorStop(0, 'rgba(7, 9, 14, 0.94)');
  horizGrad.addColorStop(0.55, 'rgba(7, 9, 14, 0.78)');
  horizGrad.addColorStop(1, 'rgba(7, 9, 14, 0.42)');
  ctx.fillStyle = horizGrad;
  ctx.fillRect(0, 0, width, height);

  const vertGrad = ctx.createLinearGradient(0, 0, 0, height);
  vertGrad.addColorStop(0, 'rgba(7, 9, 14, 0.35)');
  vertGrad.addColorStop(0.6, 'rgba(7, 9, 14, 0.15)');
  vertGrad.addColorStop(1, 'rgba(7, 9, 14, 0.95)');
  ctx.fillStyle = vertGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle top accent bar
  ctx.fillStyle = campaign.accentHex;
  ctx.fillRect(0, 0, width, 6);

  // Top brand & kicker
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('BYNEX TRADER', 64, 72);

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(`  ·  ${campaign.kicker}`, 232, 72);

  // Headline
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 48px system-ui, -apple-system, sans-serif';
  const headlineLines = wrapLines(ctx, campaign.headline, 760, 3);
  let yCursor = 165;
  for (const line of headlineLines) {
    ctx.fillText(line, 64, yCursor);
    yCursor += 58;
  }

  // Subheadline
  ctx.fillStyle = '#d1d5db';
  ctx.font = '400 22px system-ui, -apple-system, sans-serif';
  const subLines = wrapLines(ctx, campaign.subheadline, 720, 2);
  yCursor += 14;
  for (const line of subLines) {
    ctx.fillText(line, 64, yCursor);
    yCursor += 32;
  }

  // Key spec strip
  const specY = 415;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  drawRoundedRect(ctx, 64, specY, 740, 74, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  campaign.proofMetrics.slice(0, 3).forEach((m, idx) => {
    const colX = 88 + idx * 244;
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(m.value, colX, specY + 32);
    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(m.label, colX, specY + 55);
  });

  // Bottom bar with CTA + exact referral URL
  ctx.fillStyle = campaign.accentHex;
  drawRoundedRect(ctx, 64, 520, 290, 56, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(campaign.ctaLabel.slice(0, 28), 84, 555);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  drawRoundedRect(ctx, 372, 520, 764, 56, 12);
  ctx.fill();
  ctx.fillStyle = '#9ca3af';
  ctx.font = '700 12px monospace';
  ctx.fillText(`PARTNER CODE: ${referralCode}`, 392, 540);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px monospace';
  const truncatedUrl = shareUrl.length > 64 ? `${shareUrl.slice(0, 61)}...` : shareUrl;
  ctx.fillText(truncatedUrl, 392, 563);

  // Right visual partner badge matrix
  drawDeterministicBadgeMatrix(ctx, shareUrl, width - 196, 355, 132, campaign.accentHex);
  ctx.fillStyle = '#d1d5db';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('OFFICIAL DERIV OAUTH', width - 198, 505);

  return canvas.toDataURL('image/png');
}

export async function downloadPromoBannerPng(
  campaign: PromoCampaign,
  referralCode: string,
  shareUrl: string
): Promise<boolean> {
  const dataUrl = await renderPromoBannerDataUrl(campaign, referralCode, shareUrl);
  if (!dataUrl) return false;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `bynex-${campaign.slug}-${referralCode || 'partner'}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}
