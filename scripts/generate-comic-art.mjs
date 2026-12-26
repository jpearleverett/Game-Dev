#!/usr/bin/env node
/**
 * Regenerate or inspect Dead Letters bundled graphic-novel artwork via Gemini Nano Banana 3.
 *
 * Usage:
 *   GEMINI_API_KEY=... node scripts/generate-comic-art.mjs --list
 *   GEMINI_API_KEY=... node scripts/generate-comic-art.mjs --target=screens/desk_window
 *   GEMINI_PROXY_URL=https://... node scripts/generate-comic-art.mjs --target=locations/office
 *
 * All generated assets use the Pulp Noir Ink + Supernatural Under-Map Bleed style lock
 * anchored to `assets/comic/refs/*.jpg` so every regenerated illustration matches the rest
 * of the graphic novel seamlessly.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { COMIC_STYLE_LOCK, ANTI_LAYOUT_CLONE_RULE } from '../src/data/visualBible.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const COMIC_DIR = path.join(ROOT, 'assets', 'comic');

const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3';
const API_KEY = process.env.GEMINI_API_KEY || '';
const PROXY_URL = process.env.GEMINI_PROXY_URL || '';
const APP_TOKEN = process.env.GEMINI_APP_TOKEN || '';

const STYLE_LOCK = `${COMIC_STYLE_LOCK}\n${ANTI_LAYOUT_CLONE_RULE}`;

const CATALOG = {
  'refs/style': {
    aspectRatio: '4:3',
    refs: ['motifs'],
    prompt: 'Composition-neutral Pulp Noir Ink technique and material swatch sheet divided into 4 equal 2x2 abstract texture study panels: (1) rain-slick India ink brushwork and crosshatching on aged newsprint, (2) high-contrast chiaroscuro wet stone shadow study, (3) luminous cyan/violet/crimson Under-Map chalk-and-ink glow texture on dark wet stone, (4) warm sodium-amber tungsten accent washes against nocturnal rain-blue shadows. NO human figures, NO cars, NO city street perspective, NO text or labels.',
  },
  'screens/splash_cover': {
    aspectRatio: '9:16',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Dramatic vertical graphic novel cover composition with dark stormy night sky across upper 32% for masthead legibility: Ray Coyle (bareheaded, weathered olive-brown trench coat, loosened dark tie) standing on a rain-drenched coastal stone harbor quay in Marden at midnight, holding a matte-black envelope with a crimson-red wax seal; warm amber brick doorway glow to the left, dock cranes in sea fog behind, luminous cyan-violet Under-Map architectural survey lines shimmering across wet cobblestones.',
  },
  'screens/prologue_letter': {
    aspectRatio: '4:3',
    refs: ['style', 'motifs'],
    prompt: 'Moody overhead close-up of a matte-black wax-sealed envelope (rich crimson-red compass wax seal) resting beside a brass banker lamp on a weathered wooden investigator desk in rain-lit shadows, subtle cold silver-cyan shimmer along the wax compass seal.',
  },
  'screens/desk_window': {
    aspectRatio: '16:9',
    refs: ['style', 'protagonist'],
    prompt: 'Wide noir investigator office window overlooking rain-soaked Marden rooftops and glowing harbor mist at night; brass desk lamp illuminates case folders and coffee cup on the oak desk silhouette.',
  },
  'screens/sealed_dossier': {
    aspectRatio: '4:3',
    refs: ['style', 'motifs'],
    prompt: 'Heavy manila and charcoal dossier bound in twine and stamped with a cracked crimson wax compass seal on a dark investigator desk under dim tungsten light, faint cyan ink trace in the margins.',
  },
  'screens/undermap_header': {
    aspectRatio: '16:9',
    refs: ['style', 'motifs'],
    prompt: 'Wide 16:9 overhead tabletop Pulp Noir Ink illustration of a rain-streaked fictional Marden coastal river-bend street map (sharp S-curved industrial harbor river, drydocks, bridges, stone piers — strictly fictional, never Manhattan/Hudson) with a matte-black crimson-wax-sealed envelope, brass ruler, and faint glowing cyan and twilight violet Under-Map chalk survey lines across the blocks. Zero map text or letters.',
  },
  'screens/theory_header': {
    aspectRatio: '16:9',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Wide chiaroscuro desk panorama: pinned vintage city map plates connected by red string and brass tacks under a green-shaded lamp, subtle luminous cyan geometric alignment surfacing across the paper creases.',
  },
  'screens/verdict_held': {
    aspectRatio: '16:9',
    refs: ['style', 'motifs'],
    prompt: 'Wide 16:9 dramatic tabletop Pulp Noir Ink illustration: Ray’s warm brass desk lamp illuminating two monochrome harbor photographs locked together by a taut glowing cyan thread across an antique brass compass and folded city map on a rain-lit oak desk.',
  },
  'screens/verdict_subverted': {
    aspectRatio: '16:9',
    refs: ['style', 'motifs'],
    prompt: 'Wide graphic novel banner: wet city mirror reflection splitting along sharp crimson and electric cyan fracture lines over dark rain-lashed pavement.',
  },
  'endings/ending_clear': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Ray Coyle (bareheaded, weathered olive-brown trench coat) standing calmly on a wet Marden pier at cold blue pre-dawn as rain clears and the translucent cyan Under-Map city aligns peacefully over the real harbor skyline.',
  },
  'endings/ending_half': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Ray Coyle (bareheaded, weathered olive-brown trench coat) standing beneath an elevated weathered stone masonry archway in Marden rain at night where the left half of the wet flagstone pavement reveals glowing cyan-violet Under-Map geometry and the right half remains shrouded in dark rain-fog.',
  },
  'endings/ending_deceived': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist', 'antagonist', 'motifs'],
    prompt: 'Ray Coyle turning sharply in a darkened doorway as Margot Perrin (sleek dark hair pinned in a low chignon/bun, tailored long dark wool coat) watches serenely from reflected rain glass traced with hairline crimson fractures.',
  },
  'endings/ending_unproven': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist'],
    prompt: 'Ray Coyle (bareheaded, weathered olive-brown trench coat) alone at his rain-streaked third-floor office window holding a cold coffee mug at gray dawn, blurred city harbor fog beyond, battered folders stacked beside him, NO glowing map lines, pure grounded melancholic pulp noir.',
  },
  'locations/office': {
    aspectRatio: '3:4',
    refs: ['style'],
    prompt: 'Cramped third-floor detective office above a harbor dive bar at night: rain streaming down tall window, warm brass desk lamp over battered filing cabinets, faded city maps pinned to plaster wall.',
  },
  'locations/tullys_bar': {
    aspectRatio: '3:4',
    refs: ['style'],
    prompt: 'Dimly lit working-class harbor dive bar at night: scuffed mahogany counter, glowing vintage jukebox casting warm amber-red reflections, wet coats by the rain-beaded door.',
  },
  'locations/civic_archive': {
    aspectRatio: '3:4',
    refs: ['style'],
    prompt: 'Cavernous municipal records annex: towering steel flat-file map drawers, green-shaded brass reading lamps over long oak tables, unrolled linen zoning plats.',
  },
  'locations/underbridge_market': {
    aspectRatio: '3:4',
    refs: ['style'],
    prompt: 'Wet nocturnal market huddled beneath towering riveted steel elevated freight tracks: swinging bare tungsten bulbs over tarpaulin stalls and sodium-lit rain puddles.',
  },
  'locations/fulton_exchange': {
    aspectRatio: '3:4',
    refs: ['style', 'motifs'],
    prompt: 'Abandoned 1952 brick-and-limestone municipal exchange building in driving harbor rain: tall soaped-over windows, heavy iron chain across recessed doors, faint silver-cyan shimmer in the wet masonry.',
  },
  'locations/perrin_penthouse': {
    aspectRatio: '3:4',
    refs: ['style', 'antagonist'],
    prompt: 'Austere high-rise glass-and-steel penthouse overlooking rain-smeared Marden harbor lights at night, dark slate floor reflecting cold skyline silhouettes.',
  },
  'locations/threshold_rain': {
    aspectRatio: '3:4',
    refs: ['style', 'motifs'],
    prompt: 'Rain-drenched coastal industrial street corner and recessed stone service stairwell in Marden at midnight, sodium lamp halo misting over puddles with subtle ghostly cyan reflections.',
  },
  // Chapter 001A static bundled panels (13 nodes in src/data/storyNarrative.json)
  'ch001a/opening': {
    aspectRatio: '3:4',
    refs: ['style', 'motifs'],
    prompt: 'Heavy matte-black envelope sealed with a rich crimson-red compass-and-eye wax seal on a worn wooden office desk beside a warm brass banker lamp, rain streaking the night window behind.',
  },
  'ch001a/1A': {
    aspectRatio: '3:4',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Close-up of Ray Coyle’s hands holding a dark contemporary smartphone camera above the heavy black envelope and crimson-red compass-and-eye wax seal under warm desk lamplight.',
  },
  'ch001a/1B': {
    aspectRatio: '3:4',
    refs: ['style', 'motifs'],
    prompt: 'Cracked crimson-red wax seal on the black envelope beside a double-exposed black-and-white harbor street photograph showing a second phantom skyline on Ray’s desk.',
  },
  'ch001a/1C': {
    aspectRatio: '3:4',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Ray Coyle tilting the heavy black envelope (with crimson-red wax seal) near his warm desk lamp to catch faint silver-frost embossing shimmering along its lower edge.',
  },
  'ch001a/1A-2A': {
    aspectRatio: '3:4',
    refs: ['style'],
    prompt: 'Aged office desktop monitor glowing softly in Ray’s dark office beside pinned paper zoning maps of the Marden cannery waterfront.',
  },
  'ch001a/1A-2B': {
    aspectRatio: '3:4',
    refs: ['style', 'motifs'],
    prompt: 'Printed municipal lease filing resting beside the black crimson-wax-sealed envelope and an untouched whiskey glass on Ray’s scarred oak desk.',
  },
  'ch001a/1A-2C': {
    aspectRatio: '3:4',
    refs: ['style', 'motifs'],
    prompt: 'Jeweler’s brass loupe held over black envelope paper in a pitch-dark room as luminous silver-cyan lines sink into impossible depth.',
  },
  'ch001a/1B-2A': {
    aspectRatio: '3:4',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Rain-lashed brick and limestone facade of Fulton Exchange at night with rusted chain padlock and a glowing raised silver-cyan compass-eye emblem emerging from wet stone as bareheaded Ray Coyle looks up.',
  },
  'ch001a/1B-2B': {
    aspectRatio: '3:4',
    refs: ['style', 'protagonist'],
    prompt: 'Ray Coyle (bareheaded, olive-brown trench coat) standing beside his rain-streaked office window holding a phone to his ear, keys resting beside the black crimson-wax-sealed envelope on the desk.',
  },
  'ch001a/1B-2C': {
    aspectRatio: '3:4',
    refs: ['style', 'antagonist', 'motifs'],
    prompt: 'Vintage 1952 monochrome civic dedication photograph displayed on Ray’s office monitor showing Margot Perrin (hair pinned in a low chignon, tailored dark coat) standing unaged in the front row before a faintly glowing doorway.',
  },
  'ch001a/1C-2A': {
    aspectRatio: '3:4',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Inside Tully’s dimly lit harbor dive bar, Ray Coyle (bareheaded, olive-brown trench coat) slides the heavy black envelope with its unmistakable crimson-red compass wax seal across the scuffed mahogany counter as weathered bartender Tully pulls his hands back.',
  },
  'ch001a/1C-2B': {
    aspectRatio: '3:4',
    refs: ['style', 'motifs'],
    prompt: 'Fountain pen resting between a yellowed lined sheet and the heavy black crimson-wax-sealed envelope side by side under warm tungsten lamplight.',
  },
  'ch001a/1C-2C': {
    aspectRatio: '3:4',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Ray Coyle lying awake on his worn office couch in the dark at 3 AM while faint spectral cyan-violet architectural Under-Map lines seep up through the wooden floorboards.',
  },
};

function loadRefImages(refKeys) {
  return refKeys
    .map((key) => {
      const p = path.join(COMIC_DIR, 'refs', `${key}.jpg`);
      if (!fs.existsSync(p)) return null;
      return {
        mimeType: 'image/jpeg',
        data: fs.readFileSync(p).toString('base64'),
      };
    })
    .filter(Boolean);
}

async function generateViaGemini({ prompt, referenceImages, aspectRatio }) {
  if (PROXY_URL) {
    const headers = { 'Content-Type': 'application/json' };
    if (APP_TOKEN) headers['X-App-Token'] = APP_TOKEN;
    const res = await fetch(PROXY_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        operation: 'generateImage',
        model: IMAGE_MODEL,
        prompt,
        referenceImages,
        aspectRatio,
        imageSize: '1K',
        thinkingLevel: 'minimal',
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.success || !data?.base64) {
      throw new Error(data?.error || `Proxy HTTP ${res.status}`);
    }
    return Buffer.from(data.base64, 'base64');
  }

  if (!API_KEY) {
    throw new Error('Set GEMINI_API_KEY or GEMINI_PROXY_URL before running generate-comic-art.mjs');
  }

  const parts = [];
  for (const img of referenceImages) {
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
  }
  parts.push({ text: prompt });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': API_KEY,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio, imageSize: '1K' },
        thinkingConfig: { thinkingLevel: 'minimal' },
      },
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
  }

  const outParts = data?.candidates?.[0]?.content?.parts || [];
  const imgPart = outParts.find((p) => p && p.thought !== true && p.inlineData?.data);
  if (!imgPart) {
    throw new Error('No non-thought inlineData image returned by Gemini Nano Banana 3');
  }
  return Buffer.from(imgPart.inlineData.data, 'base64');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--list') || args.length === 0) {
    console.log('Available comic art targets:');
    for (const [key, spec] of Object.entries(CATALOG)) {
      console.log(`  - ${key} (${spec.aspectRatio}, refs: ${spec.refs.join(', ')})`);
    }
    console.log('\nRun with --target=<key> or --all to regenerate.');
    return;
  }

  const targetArg = args.find((a) => a.startsWith('--target='));
  const targets = args.includes('--all')
    ? Object.keys(CATALOG)
    : targetArg
      ? [targetArg.split('=')[1]]
      : [];

  if (targets.length === 0) {
    console.error('Specify --list, --target=<key>, or --all');
    process.exit(1);
  }

  for (const key of targets) {
    const spec = CATALOG[key];
    if (!spec) {
      console.error(`Unknown target: ${key}`);
      process.exit(1);
    }

    console.log(`Generating ${key} (${spec.aspectRatio}) via ${IMAGE_MODEL}...`);
    const refs = loadRefImages(spec.refs);
    const buf = await generateViaGemini({
      prompt: `${STYLE_LOCK}\n\nSCENE: ${spec.prompt}`,
      referenceImages: refs,
      aspectRatio: spec.aspectRatio,
    });

    const outPath = path.join(COMIC_DIR, `${key}.jpg`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    console.log(`Saved ${outPath} (${(buf.length / 1024).toFixed(1)} KB)`);
  }
}

main().catch((err) => {
  console.error('Art generation failed:', err.message);
  process.exit(1);
});
