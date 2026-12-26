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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const COMIC_DIR = path.join(ROOT, 'assets', 'comic');

const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3';
const API_KEY = process.env.GEMINI_API_KEY || '';
const PROXY_URL = process.env.GEMINI_PROXY_URL || '';
const APP_TOKEN = process.env.GEMINI_APP_TOKEN || '';

const STYLE_LOCK = [
  'Classic 1940s-1950s hardboiled detective graphic novel illustration in the tradition of Will Eisner and David Mazzucchelli.',
  'Hand-inked sumi ink linework with bold expressive brushwork, rich crosshatching, deep charcoal shadows, aged warm newsprint highlights, and rain-slick wet reflections.',
  'Match the exact ink weight, brushwork, palette, and character likenesses of the attached reference sheets.',
  'CRITICAL: Full-bleed edge-to-edge artwork. Strictly NO borders, NO panel frames, NO speech bubbles, NO caption boxes, NO readable text, NO letters, NO numbers, NO watermarks.',
].join(' ');

const CATALOG = {
  'screens/splash_cover': {
    aspectRatio: '9:16',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Dramatic vertical graphic novel cover composition: Ray Coyle in charcoal trench coat standing on a rain-drenched harbor street in Marden at midnight, warm amber bar window glow behind him while luminous cyan-violet Under-Map architectural survey lines shimmer up from wet cobblestones.',
  },
  'screens/prologue_letter': {
    aspectRatio: '4:3',
    refs: ['style', 'motifs'],
    prompt: 'Moody overhead close-up of a matte-black wax-sealed envelope resting beside a brass banker lamp on a weathered wooden investigator desk in rain-lit shadows, subtle cold silver-cyan shimmer along the wax compass seal.',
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
    prompt: 'Wide panoramic nocturnal illustration of Marden street grid viewed from above in driving rain, where glowing spectral cyan and pale violet architectural survey lines bleed cleanly between dark brick rooftops.',
  },
  'screens/theory_header': {
    aspectRatio: '16:9',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Wide chiaroscuro desk panorama: pinned vintage city map plates connected by red string and brass tacks under a green-shaded lamp, subtle luminous cyan geometric alignment surfacing across the paper creases.',
  },
  'screens/verdict_held': {
    aspectRatio: '16:9',
    refs: ['style', 'motifs'],
    prompt: 'Wide graphic novel banner: rain-slick harbor dawn breaking through steel-blue clouds over Marden as glowing cyan Under-Map survey lines lock steadily into alignment across wet cobblestones.',
  },
  'screens/verdict_subverted': {
    aspectRatio: '16:9',
    refs: ['style', 'motifs'],
    prompt: 'Wide graphic novel banner: wet city mirror reflection splitting along sharp crimson and electric cyan fracture lines over dark rain-lashed pavement.',
  },
  'endings/ending_clear': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Ray Coyle standing calmly on a wet Marden pier at cold blue pre-dawn as rain clears and the translucent cyan Under-Map city aligns peacefully over the real harbor skyline.',
  },
  'endings/ending_half': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist', 'motifs'],
    prompt: 'Ray Coyle at a rain-swept brick crossroads beneath elevated tracks where half the reflection in the wet asphalt shows warm sodium streetlights and half reveals the ghostly violet-cyan Under-Map.',
  },
  'endings/ending_deceived': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist', 'antagonist', 'motifs'],
    prompt: 'Ray Coyle turning sharply in a darkened doorway as Margot Perrin watches serenely from reflected rain glass traced with hairline crimson fractures.',
  },
  'endings/ending_unproven': {
    aspectRatio: '4:3',
    refs: ['style', 'protagonist'],
    prompt: 'Ray Coyle alone at his rain-streaked office window holding a cold coffee cup at gray dawn, battered folders stacked beside him, grounded melancholic pulp noir.',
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
