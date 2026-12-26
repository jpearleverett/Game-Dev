/**
 * Programmatic audio asset integrity check.
 *
 * Ensures that all 10 active MP3 assets bundled under assets/audio/ are genuine,
 * decodable MPEG-1 Layer III audio streams (never silent 266-byte empty ID3 stubs),
 * have distinct hashes and sensible durations/sizes, and that ZERO unreferenced
 * orphan files remain in assets/audio/.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const AUDIO_ROOT = path.join(REPO_ROOT, 'assets/audio');
const EMPTY_STUB_MD5 = '36b15f30b6285e65a02d62dbbc9bf55d';

const EXPECTED_ASSETS = [
  { rel: 'music/menu-ambient.mp3', minSec: 15, maxSec: 26 },
  { rel: 'music/game-dark-layer1.mp3', minSec: 15, maxSec: 26 },
  { rel: 'music/game-dark-layer2.mp3', minSec: 11, maxSec: 18 },
  { rel: 'music/game-dark-layer3.mp3', minSec: 9, maxSec: 14 },
  { rel: 'music/tutorial-bright.mp3', minSec: 15, maxSec: 26 },
  { rel: 'music/victory-theme.mp3', minSec: 2.3, maxSec: 4.0 },
  { rel: 'sfx/ui/button-click.mp3', minSec: 0.06, maxSec: 0.30 },
  { rel: 'sfx/game/word-valid.mp3', minSec: 0.18, maxSec: 0.50 },
  { rel: 'sfx/ui/menu-close.mp3', minSec: 0.12, maxSec: 0.40 },
  { rel: 'sfx/ui/page-flip.mp3', minSec: 0.16, maxSec: 0.45 },
];

const BITRATES_MPEG1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const SAMPLERATES_MPEG1 = [44100, 48000, 32000, 0];

function walkFiles(dir, prefix = '') {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, rel));
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results.sort();
}

function parseMpegFrames(buf) {
  let offset = 0;

  // Skip optional ID3v2 header
  if (buf.length >= 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const tagSize =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    offset = 10 + tagSize;
  }

  let frames = 0;
  let sampleRate = 0;
  let bitrateKbps = 0;

  while (offset + 4 <= buf.length) {
    // 11-bit frame sync word (0xFFE)
    if (buf[offset] !== 0xff || (buf[offset + 1] & 0xe0) !== 0xe0) {
      break;
    }
    const versionBits = (buf[offset + 1] >> 3) & 0x03; // 3 = MPEG-1
    const layerBits = (buf[offset + 1] >> 1) & 0x03;   // 1 = Layer III
    const brIdx = (buf[offset + 2] >> 4) & 0x0f;
    const srIdx = (buf[offset + 2] >> 2) & 0x03;
    const padding = (buf[offset + 2] >> 1) & 0x01;

    if (versionBits !== 3 || layerBits !== 1) break;
    const br = BITRATES_MPEG1_L3[brIdx];
    const sr = SAMPLERATES_MPEG1[srIdx];
    if (!br || !sr) break;

    const frameLen = Math.floor((144 * br * 1000) / sr) + padding;
    if (offset + frameLen > buf.length) break;

    frames += 1;
    sampleRate = sr;
    bitrateKbps = br;
    offset += frameLen;
  }

  return {
    frames,
    sampleRate,
    bitrateKbps,
    durationSec: sampleRate ? (frames * 1152) / sampleRate : 0,
    bytesParsed: offset,
    totalBytes: buf.length,
  };
}

describe('assets/audio integrity', () => {
  it('contains exactly the 10 active MP3 assets and zero unreferenced orphan files', () => {
    const onDisk = walkFiles(AUDIO_ROOT);
    const expected = EXPECTED_ASSETS.map((a) => a.rel).sort();
    expect(onDisk).toEqual(expected);
  });

  it('matches every require() inside useAudioController.js', () => {
    const hookSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/hooks/useAudioController.js'),
      'utf8'
    );
    const required = [];
    const re = /require\(['"]\.\.\/\.\.\/assets\/audio\/([^'"]+)['"]\)/g;
    let match;
    while ((match = re.exec(hookSrc)) !== null) {
      required.push(match[1]);
    }
    expect(required.sort()).toEqual(EXPECTED_ASSETS.map((a) => a.rel).sort());
  });

  it('verifies every MP3 has valid MPEG-1 Layer III frames, > 1 KB size, valid duration, and unique hash', () => {
    const sha256Set = new Set();
    let totalBytes = 0;

    for (const asset of EXPECTED_ASSETS) {
      const filePath = path.join(AUDIO_ROOT, asset.rel);
      expect(fs.existsSync(filePath)).toBe(true);

      const buf = fs.readFileSync(filePath);
      totalBytes += buf.length;

      // Never an empty 266-byte stub
      expect(buf.length).toBeGreaterThan(1024);
      const md5 = crypto.createHash('md5').update(buf).digest('hex');
      expect(md5).not.toBe(EMPTY_STUB_MD5);

      // Unique content per track
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      expect(sha256Set.has(sha256)).toBe(false);
      sha256Set.add(sha256);

      // Valid MPEG-1 Layer III frame stream at 44.1 kHz
      const parsed = parseMpegFrames(buf);
      expect(parsed.frames).toBeGreaterThanOrEqual(3);
      expect(parsed.sampleRate).toBe(44100);
      expect(parsed.bitrateKbps).toBeGreaterThanOrEqual(96);
      expect(parsed.bytesParsed).toBe(parsed.totalBytes);
      expect(parsed.durationSec).toBeGreaterThanOrEqual(asset.minSec);
      expect(parsed.durationSec).toBeLessThanOrEqual(asset.maxSec);
    }

    expect(sha256Set.size).toBe(EXPECTED_ASSETS.length);
    // Keep total bundle footprint lean (~1.2–2.2 MB)
    expect(totalBytes).toBeGreaterThan(500 * 1024);
    expect(totalBytes).toBeLessThan(2.5 * 1024 * 1024);
  });
});
