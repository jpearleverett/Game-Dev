import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { LOCATION_KEYS } from '../../data/visualBible';
import storyNarrative from '../../data/storyNarrative.json';
import {
  COMIC_CH001A,
  COMIC_ENDINGS,
  COMIC_LOCATIONS,
  COMIC_REFS,
  COMIC_SCREENS,
  getBundledPanelAsset,
  getEndingArtAsset,
  getLocationArtAsset,
  getScreenArtAsset,
} from '../comicAssets';

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const COMIC_DIR = path.join(ROOT_DIR, 'assets', 'comic');
const COMIC_ASSETS_SRC = path.join(ROOT_DIR, 'src', 'assets', 'comicAssets.js');

function listFilesRecursive(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out.sort();
}

function isGenuineJpeg(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(3);
    const bytesRead = fs.readSync(fd, header, 0, 3, 0);
    return bytesRead === 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  } finally {
    fs.closeSync(fd);
  }
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function collect001APanelNodes(branchingNarrative) {
  const nodes = [];
  if (branchingNarrative?.opening) {
    nodes.push({ nodeKey: 'opening', panelKey: branchingNarrative.opening.panelKey });
  }
  for (const opt of branchingNarrative?.firstChoice?.options || []) {
    nodes.push({ nodeKey: opt.key, panelKey: opt.panelKey });
  }
  for (const group of branchingNarrative?.secondChoices || []) {
    for (const opt of group?.options || []) {
      nodes.push({ nodeKey: opt.key, panelKey: opt.panelKey });
    }
  }
  return nodes;
}

describe('comicAssets registry & bundled artwork integrity', () => {
  test('all 36 assets/comic/* files exist on disk, are genuine JPEGs, and match comicAssets.js 1:1', () => {
    const diskFiles = listFilesRecursive(COMIC_DIR);
    expect(diskFiles).toHaveLength(36);

    for (const filePath of diskFiles) {
      const stat = fs.statSync(filePath);
      expect(stat.size).toBeGreaterThan(10 * 1024);
      expect(isGenuineJpeg(filePath)).toBe(true);
    }

    const src = fs.readFileSync(COMIC_ASSETS_SRC, 'utf8');
    const reqMatches = [...src.matchAll(/require\(['"](\.\.\/\.\.\/assets\/comic\/[^'"]+)['"]\)/g)];
    expect(reqMatches).toHaveLength(36);

    const referencedAbs = reqMatches
      .map((m) => path.resolve(path.dirname(COMIC_ASSETS_SRC), m[1]))
      .sort();
    expect(referencedAbs).toEqual(diskFiles);
  });

  test('all COMIC_REFS, COMIC_SCREENS, COMIC_ENDINGS, and COMIC_LOCATIONS entries resolve cleanly', () => {
    expect(Object.keys(COMIC_REFS).sort()).toEqual(['antagonist', 'motifs', 'protagonist', 'style']);
    for (const asset of Object.values(COMIC_REFS)) {
      expect(asset).toBeTruthy();
    }

    expect(Object.keys(COMIC_SCREENS)).toHaveLength(8);
    for (const [key, asset] of Object.entries(COMIC_SCREENS)) {
      expect(asset).toBeTruthy();
      expect(getScreenArtAsset(key)).toBe(asset);
    }
    expect(getScreenArtAsset('nonexistent_screen')).toBe(COMIC_SCREENS.desk_window);

    expect(Object.keys(COMIC_ENDINGS).sort()).toEqual([
      'clear_sighted',
      'deceived',
      'half_drawn',
      'unproven',
    ]);
    for (const asset of Object.values(COMIC_ENDINGS)) {
      expect(asset).toBeTruthy();
    }
    expect(getEndingArtAsset('ending_clear')).toBe(COMIC_ENDINGS.clear_sighted);
    expect(getEndingArtAsset('ending_half')).toBe(COMIC_ENDINGS.half_drawn);
    expect(getEndingArtAsset('ending_deceived')).toBe(COMIC_ENDINGS.deceived);
    expect(getEndingArtAsset('ending_unproven')).toBe(COMIC_ENDINGS.unproven);

    expect(Object.keys(COMIC_LOCATIONS).sort()).toEqual([...LOCATION_KEYS].sort());
    for (const locKey of LOCATION_KEYS) {
      expect(COMIC_LOCATIONS[locKey]).toBeTruthy();
      expect(getLocationArtAsset(locKey)).toBe(COMIC_LOCATIONS[locKey]);
    }
    expect(getLocationArtAsset('jacks_office')).toBe(COMIC_LOCATIONS.office);
    expect(getLocationArtAsset('unknown_place')).toBe(COMIC_LOCATIONS.threshold_rain);
  });

  test('every Chapter 001A node panelKey resolves via COMIC_CH001A and getBundledPanelAsset', () => {
    const branching = storyNarrative?.caseContent?.['001A']?.ROOT?.branchingNarrative;
    expect(branching).toBeTruthy();

    const nodes = collect001APanelNodes(branching);
    expect(nodes).toHaveLength(13);
    expect(Object.keys(COMIC_CH001A)).toHaveLength(13);

    for (const { nodeKey, panelKey } of nodes) {
      expect(panelKey).toBeTruthy();
      const byPanelKey = getBundledPanelAsset('001A', nodeKey, panelKey);
      const byHyphenCase = getBundledPanelAsset('001-A', nodeKey, `ch001a/${panelKey}`);
      expect(byPanelKey).toBeTruthy();
      expect(byHyphenCase).toBe(byPanelKey);
    }

    // Dynamic chapters must return null so ComicPanelService generates live panels
    expect(getBundledPanelAsset('001B', 'opening', 'opening')).toBeNull();
    expect(getBundledPanelAsset('012C', '1A', null)).toBeNull();
  });

  test('flagship illustrations are distinct non-cloned files from refs/style.jpg', () => {
    const styleHash = sha256File(path.join(COMIC_DIR, 'refs', 'style.jpg'));
    const flagshipPaths = [
      path.join(COMIC_DIR, 'endings', 'ending_unproven.jpg'),
      path.join(COMIC_DIR, 'endings', 'ending_half.jpg'),
      path.join(COMIC_DIR, 'screens', 'verdict_held.jpg'),
      path.join(COMIC_DIR, 'screens', 'undermap_header.jpg'),
      path.join(COMIC_DIR, 'screens', 'splash_cover.jpg'),
    ];
    for (const p of flagshipPaths) {
      expect(sha256File(p)).not.toBe(styleHash);
    }
  });
});
