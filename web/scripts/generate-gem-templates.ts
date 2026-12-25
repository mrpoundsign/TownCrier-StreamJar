import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

async function buildBrowserBundle(): Promise<string> {
  const browserSource = `
    import { GEM_3X3_V1_COLS, GEM_3X3_V1_ROWS, GEM_3X3_V1_SLOTS } from './src/gems';
    import {
      drawBezelSkinGrayscale,
      drawCrystalSkinGrayscale,
      drawDefaultTemplateGrayscale,
      drawPixelSkinGrayscale,
    } from './src/skins';
    import {
      buildProceduralTokenSprite,
      createPaletteMappedCanvas,
      drawGiftBowBadge,
      drawGlyph,
    } from './src/sprites';
    import { resolveTokenPalette } from './src/palette';
    import type { DropToken, GemShapeSlotKey } from './src/types';

    function render3x3Sheet(
      totalSize: number,
      drawFn: (c: CanvasRenderingContext2D, key: GemShapeSlotKey, r: number) => void,
    ): string {
      const cw = totalSize / GEM_3X3_V1_COLS;
      const ch = totalSize / GEM_3X3_V1_ROWS;
      const radius = Math.min(cw, ch) * 0.36;
      const canvas = document.createElement('canvas');
      canvas.width = totalSize;
      canvas.height = totalSize;
      const c = canvas.getContext('2d')!;
      c.clearRect(0, 0, totalSize, totalSize);
      for (const slot of GEM_3X3_V1_SLOTS) {
        c.save();
        c.translate(slot.col * cw + cw / 2, slot.row * ch + ch / 2);
        drawFn(c, slot.key, radius);
        c.restore();
      }
      return canvas.toDataURL('image/png');
    }

    function render3x3Guide(): string {
      const totalSize = 1024;
      const headerH = 112;
      const legendH = 84;
      const footerH = 44;
      const cw = totalSize / GEM_3X3_V1_COLS;
      const ch = totalSize / GEM_3X3_V1_ROWS;
      const w = totalSize;
      const h = headerH + totalSize + legendH + footerH;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c = canvas.getContext('2d')!;

      c.fillStyle = '#0F172A';
      c.fillRect(0, 0, w, h);

      c.fillStyle = '#F8FAFC';
      c.font = '700 30px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('Stream Jar — 3×3 Grayscale Gem Sheet v1 (1024×1024)', w / 2, 42);

      c.fillStyle = '#94A3B8';
      c.font = '500 17px "Segoe UI", system-ui, sans-serif';
      c.fillText('One simple 3×3 sheet · Auto-colorized via 5-stop luminance palette across all platforms & tiers', w / 2, 80);

      const radius = Math.min(cw, ch) * 0.255;
      for (const slot of GEM_3X3_V1_SLOTS) {
        const x = slot.col * cw;
        const y = headerH + slot.row * ch;
        c.fillStyle = (slot.col + slot.row) % 2 === 0 ? 'rgba(30, 41, 59, 0.72)' : 'rgba(15, 23, 42, 0.92)';
        c.fillRect(x, y, cw, ch);

        c.strokeStyle = 'rgba(56, 189, 248, 0.30)';
        c.lineWidth = 2;
        c.strokeRect(x + 1, y + 1, cw - 2, ch - 2);

        c.fillStyle = 'rgba(56, 189, 248, 0.16)';
        c.beginPath();
        c.roundRect(x + 10, y + 10, 62, 26, 8);
        c.fill();
        c.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        c.lineWidth = 1;
        c.stroke();

        c.fillStyle = '#38BDF8';
        c.font = '600 14px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('(' + slot.col + ', ' + slot.row + ')', x + 41, y + 23);

        c.save();
        c.translate(x + cw / 2, y + ch / 2 - 8);
        drawDefaultTemplateGrayscale(c, slot.key, radius);
        c.restore();

        c.fillStyle = '#F8FAFC';
        c.font = '700 22px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(slot.label, x + cw / 2, y + ch - 48);

        c.fillStyle = '#94A3B8';
        c.font = '500 15px "Segoe UI", system-ui, sans-serif';
        c.fillText(slot.overlayNote, x + cw / 2, y + ch - 22);
      }

      // 5-stop luminance legend bar
      const ly = headerH + totalSize + 18;
      const barX = 48;
      const barW = w - 96;
      const barGrad = c.createLinearGradient(barX, 0, barX + barW, 0);
      barGrad.addColorStop(0.0, '#0a0a0a');
      barGrad.addColorStop(0.28, '#484848');
      barGrad.addColorStop(0.56, '#909090');
      barGrad.addColorStop(0.82, '#d4d4d4');
      barGrad.addColorStop(1.0, '#ffffff');
      c.fillStyle = barGrad;
      c.beginPath();
      c.roundRect(barX, ly, barW, 20, 10);
      c.fill();
      c.strokeStyle = 'rgba(248, 250, 252, 0.32)';
      c.lineWidth = 1.5;
      c.stroke();

      const stopLabels = [
        { p: 0.0, t: 'Black · Outline' },
        { p: 0.25, t: 'Dark · Shadow' },
        { p: 0.50, t: 'Mid · Event Color' },
        { p: 0.75, t: 'Light · Highlight' },
        { p: 1.0, t: 'White · Specular' },
      ];
      c.fillStyle = '#CBD5E1';
      c.font = '600 13px "Segoe UI", system-ui, sans-serif';
      stopLabels.forEach((s, idx) => {
        c.textAlign = idx === 0 ? 'left' : idx === stopLabels.length - 1 ? 'right' : 'center';
        c.fillText(s.t, barX + barW * s.p, ly + 42);
      });

      c.fillStyle = '#64748B';
      c.font = '500 15px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('Filename: streamjar-gems-v1-3x3.png · Gem Style: Custom — 3×3 Shape Sheet', w / 2, h - 22);

      return canvas.toDataURL('image/png');
    }

    function renderGrayscaleCellCanvas(
      shape: GemShapeSlotKey,
      drawFn: (c: CanvasRenderingContext2D, key: GemShapeSlotKey, r: number) => void,
      size = 128,
    ): HTMLCanvasElement {
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const oc = off.getContext('2d')!;
      oc.translate(size / 2, size / 2);
      drawFn(oc, shape, size * 0.39);
      return off;
    }

    function renderSkinsPreview(): string {
      const samples: { label: string; token: DropToken; shapeKey: GemShapeSlotKey }[] = [
        { label: 'Twitch Sub', shapeKey: 'circle', token: { kind: 'sub', platform: 'twitch', shape: 'circle', color: '#9146ff', accent: '#ffffff', glyph: 'platform_twitch' } },
        { label: 'Twitch T3', shapeKey: 'circle', token: { kind: 'resub', platform: 'twitch', shape: 'circle', color: '#9146ff', accent: '#facc15', glyph: 'platform_twitch', label: 'T3 Resub' } },
        { label: 'Gift Sub', shapeKey: 'box', token: { kind: 'gift_sub', platform: 'twitch', shape: 'box', color: '#9146ff', accent: '#ffffff', glyph: 'platform_twitch', badge: 'gift' } },
        { label: 'TikTok Sub', shapeKey: 'circle', token: { kind: 'sub', platform: 'tiktok', shape: 'circle', color: '#0f172a', accent: '#25f4ee', glyph: 'platform_tiktok' } },
        { label: '100 Bits', shapeKey: 'twitch_bit', token: { kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#a855f7', accent: '#e9d5ff', glyph: 'twitch_bit' } },
        { label: '10k Bits', shapeKey: 'twitch_bit', token: { kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#ef4444', accent: '#fecaca', glyph: 'twitch_bit' } },
        { label: 'Kick Coin', shapeKey: 'kick_coin', token: { kind: 'gift', platform: 'kick', shape: 'kick_coin', color: '#d97706', accent: '#53fc18', glyph: 'kick_coin' } },
        { label: 'SC $20', shapeKey: 'circle', token: { kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#f97316', accent: '#fed7aa', glyph: 'coin' } },
        { label: 'Raid', shapeKey: 'shield', token: { kind: 'raid', platform: 'twitch', shape: 'shield', color: '#f59e0b', accent: '#fef08a', glyph: 'shield' } },
        { label: 'Charity', shapeKey: 'heart', token: { kind: 'charity_donation', platform: 'twitch', shape: 'heart', color: '#f43f5e', accent: '#fda4af', glyph: 'heart' } },
      ];

      const rows: {
        title: string;
        sub: string;
        draw?: (c: CanvasRenderingContext2D, key: GemShapeSlotKey, r: number) => void;
        pixelated?: boolean;
      }[] = [
        { title: 'Default (Vector)', sub: 'gem_style: "default"' },
        { title: 'Faceted Jewels', sub: '3×3 gray + palette', draw: drawCrystalSkinGrayscale },
        { title: 'Pixel Arcade 8-Bit', sub: '3×3 gray + palette', draw: drawPixelSkinGrayscale, pixelated: true },
        { title: 'Bezel Pins', sub: '3×3 gray + palette', draw: drawBezelSkinGrayscale },
      ];

      const w = 1320;
      const headerH = 104;
      const rowH = 128;
      const h = headerH + rows.length * rowH + 28;
      const leftLabelW = 228;
      const colW = (w - leftLabelW - 36) / samples.length;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c = canvas.getContext('2d')!;

      c.fillStyle = '#0F172A';
      c.fillRect(0, 0, w, h);

      c.fillStyle = '#F8FAFC';
      c.font = '700 30px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('Stream Jar — 3×3 Grayscale Skins + Luminance Palette Map', w / 2, 40);

      c.fillStyle = '#94A3B8';
      c.font = '500 16px "Segoe UI", system-ui, sans-serif';
      c.fillText('Every built-in skin is a single 3×3 grayscale PNG colorized dynamically by each event’s 5-stop black→white palette', w / 2, 74);

      samples.forEach((s, i) => {
        const cx = leftLabelW + 16 + i * colW + colW / 2;
        c.fillStyle = '#94A3B8';
        c.font = '600 13px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(s.label, cx, headerH + 6);
      });

      const r = 31;
      rows.forEach((row, ri) => {
        const ry = headerH + 22 + ri * rowH;
        c.fillStyle = ri % 2 === 0 ? 'rgba(30, 41, 59, 0.55)' : 'rgba(15, 23, 42, 0.85)';
        c.beginPath();
        c.roundRect(20, ry, w - 40, rowH - 14, 14);
        c.fill();
        c.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        c.lineWidth = 1.5;
        c.stroke();

        c.fillStyle = '#F8FAFC';
        c.font = '700 19px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'left';
        c.fillText(row.title, 38, ry + (rowH - 14) / 2 - 11);
        c.fillStyle = '#38BDF8';
        c.font = '500 13px "Segoe UI", system-ui, sans-serif';
        c.fillText(row.sub, 38, ry + (rowH - 14) / 2 + 13);

        samples.forEach((s, ci) => {
          const cx = leftLabelW + 16 + ci * colW + colW / 2;
          const cy = ry + (rowH - 14) / 2;
          c.save();
          c.translate(cx, cy);
          if (!row.draw) {
            const sp = buildProceduralTokenSprite(s.token, r);
            c.drawImage(sp.canvas, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
          } else {
            const gray = renderGrayscaleCellCanvas(s.shapeKey, row.draw, 128);
            const mapped = createPaletteMappedCanvas(gray, resolveTokenPalette(s.token));
            const box = r * 2.55;
            c.save();
            c.imageSmoothingEnabled = !row.pixelated;
            c.shadowColor = 'rgba(2, 6, 23, 0.45)';
            c.shadowBlur = 4;
            c.shadowOffsetY = 2;
            c.drawImage(mapped, -box / 2, -box / 2, box, box);
            c.restore();
            if (s.token.glyph && s.token.glyph !== 'twitch_bit') {
              c.save();
              c.shadowColor = 'rgba(2, 6, 23, 0.72)';
              c.shadowBlur = 3;
              c.shadowOffsetY = 1;
              drawGlyph(c, s.token.glyph, r, s.token.accent === s.token.color ? '#ffffff' : (s.token.accent || '#ffffff'));
              c.restore();
            }
            if (s.token.badge === 'gift') {
              drawGiftBowBadge(c, r);
            }
          }
          c.restore();
        });
      });

      return canvas.toDataURL('image/png');
    }

    async function run() {
      const template = render3x3Sheet(1024, drawDefaultTemplateGrayscale);
      const guide = render3x3Guide();
      const skinCrystal = render3x3Sheet(384, drawCrystalSkinGrayscale);
      const skinPixel = render3x3Sheet(384, drawPixelSkinGrayscale);
      const skinBezel = render3x3Sheet(384, drawBezelSkinGrayscale);
      const skinsPreview = renderSkinsPreview();
      await fetch('/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template, guide, skinCrystal, skinPixel, skinBezel, skinsPreview }),
      });
    }
    run().catch((err) => {
      console.error(err);
      fetch('/error', { method: 'POST', body: String(err) });
    });
  `;

  const result = await esbuild.build({
    stdin: {
      contents: browserSource,
      resolveDir: path.join(repoRoot, 'web'),
      sourcefile: 'gem-template-gen.ts',
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    target: 'es2020',
    write: false,
  });
  return result.outputFiles[0].text;
}

function decodePngDataURL(dataURL: string): Buffer {
  const prefix = 'data:image/png;base64,';
  if (!dataURL.startsWith(prefix)) {
    throw new Error('Expected PNG data URL');
  }
  return Buffer.from(dataURL.slice(prefix.length), 'base64');
}

function writeFileEnsureDir(filePath: string, data: Buffer): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, data);
  console.log(`Generated ${filePath} (${data.length} bytes)`);
}

async function main(): Promise<void> {
  const bundleJS = await buildBrowserBundle();
  const html = `<!doctype html><html><head><meta charset="utf-8"/></head><body><script>${bundleJS}</script></body></html>`;

  const outputs = {
    tplPlugin: path.join(repoRoot, 'internal/plugin/assets/streamjar-gems-v1-3x3.png'),
    tplDocs: path.join(repoRoot, 'docs/assets/streamjar-gems-v1-3x3.png'),
    guideDocs: path.join(repoRoot, 'docs/assets/streamjar-gems-v1-3x3-guide.png'),
    skinCrystal: path.join(repoRoot, 'internal/plugin/assets/skins/crystal.png'),
    skinPixel: path.join(repoRoot, 'internal/plugin/assets/skins/pixel.png'),
    skinBezel: path.join(repoRoot, 'internal/plugin/assets/skins/bezel.png'),
    skinsPreview: path.join(repoRoot, 'docs/assets/streamjar-skins-preview.png'),
  };

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let chromeProc: ReturnType<typeof execFile> | null = null;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (chromeProc) {
        try {
          chromeProc.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
      server.close();
      if (err) reject(err);
      else resolve();
    };

    const server = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (req.method === 'POST' && req.url === '/save') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, string>;
            const tplBuf = decodePngDataURL(payload.template);
            writeFileEnsureDir(outputs.tplPlugin, tplBuf);
            writeFileEnsureDir(outputs.tplDocs, tplBuf);
            writeFileEnsureDir(outputs.guideDocs, decodePngDataURL(payload.guide));
            writeFileEnsureDir(outputs.skinCrystal, decodePngDataURL(payload.skinCrystal));
            writeFileEnsureDir(outputs.skinPixel, decodePngDataURL(payload.skinPixel));
            writeFileEnsureDir(outputs.skinBezel, decodePngDataURL(payload.skinBezel));
            writeFileEnsureDir(outputs.skinsPreview, decodePngDataURL(payload.skinsPreview));
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
            finish();
          } catch (e) {
            res.writeHead(500);
            res.end('error');
            finish(e instanceof Error ? e : new Error(String(e)));
          }
        });
        return;
      }
      if (req.method === 'POST' && req.url === '/error') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          res.writeHead(200);
          res.end('ok');
          finish(new Error('Browser error: ' + Buffer.concat(chunks).toString('utf8')));
        });
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        finish(new Error('Failed to bind local server'));
        return;
      }
      const url = `http://127.0.0.1:${addr.port}/`;
      chromeProc = execFile(
        '/usr/bin/google-chrome',
        ['--headless=new', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=5000', url],
        { timeout: 30000 },
        (err) => {
          if (err && !settled) finish(err);
        },
      );
      setTimeout(() => {
        if (!settled) finish(new Error('Timed out waiting for Chrome template render'));
      }, 25000).unref();
    });
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
