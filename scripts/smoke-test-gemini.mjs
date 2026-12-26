#!/usr/bin/env node
/**
 * Live CLI smoke test for Dead Letters' Gemini 4 Helium + Nano Banana 3 pipeline.
 *
 * Tests:
 * 1. Gemini 4 Helium (`gemini-helium`) structured JSON generation with `visualBeat`
 * 2. Gemini Nano Banana 3 (`gemini-nano-banana-3`) graphic-novel panel generation anchored
 *    to `assets/comic/refs/style.jpg` + `assets/comic/refs/protagonist.jpg`
 *
 * Usage:
 *   GEMINI_API_KEY=... node scripts/smoke-test-gemini.mjs
 *   GEMINI_PROXY_URL=https://game-dev-tan.vercel.app/api/gemini node scripts/smoke-test-gemini.mjs
 *   node scripts/smoke-test-gemini.mjs --text-only
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-helium';
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3';
const API_KEY = process.env.GEMINI_API_KEY || '';
const PROXY_URL = process.env.GEMINI_PROXY_URL || '';
const APP_TOKEN = process.env.APP_TOKEN || process.env.GEMINI_APP_TOKEN || '';
const TEXT_ONLY = process.argv.includes('--text-only');

const SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
];

if (!API_KEY && !PROXY_URL) {
  console.error('Set GEMINI_API_KEY or GEMINI_PROXY_URL to run smoke-test-gemini.mjs.');
  process.exit(1);
}

async function testHeliumJson() {
  const prompt = 'Return JSON for a single nocturnal noir scene opening in Marden featuring private investigator Ray Coyle inspecting a rain-slick doorway.';
  const systemPrompt = 'You are the noir narrative director for Dead Letters in Marden. Reply with valid JSON only.';
  const schema = {
    type: 'OBJECT',
    required: ['title', 'opening', 'visualBeat'],
    properties: {
      title: { type: 'STRING' },
      opening: { type: 'STRING' },
      visualBeat: {
        type: 'OBJECT',
        required: ['locationKey', 'camera', 'subject', 'action', 'lighting', 'anomalyLevel', 'characters', 'caption'],
        properties: {
          locationKey: { type: 'STRING' },
          camera: { type: 'STRING' },
          subject: { type: 'STRING' },
          action: { type: 'STRING' },
          lighting: { type: 'STRING' },
          anomalyLevel: { type: 'STRING' },
          characters: { type: 'ARRAY', items: { type: 'STRING' } },
          caption: { type: 'STRING' },
        },
      },
    },
  };

  console.log(`[1/2] Testing ${TEXT_MODEL} structured JSON via ${PROXY_URL ? 'PROXY' : 'DIRECT API'}...`);
  const t0 = Date.now();
  let text = '';

  if (PROXY_URL) {
    const headers = { 'Content-Type': 'application/json' };
    if (APP_TOKEN) headers['X-App-Token'] = APP_TOKEN;
    const res = await fetch(PROXY_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: TEXT_MODEL,
        systemPrompt,
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 1024,
        thinkingLevel: 'low',
        responseSchema: schema,
        stream: false,
      }),
    });
    const body = await res.json();
    if (!res.ok || !body?.success || typeof body?.content !== 'string') {
      throw new Error(`Helium proxy failed (${res.status}): ${body?.error || JSON.stringify(body)}`);
    }
    text = body.content;
  } else {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
            responseSchema: schema,
            thinkingConfig: { thinkingLevel: 'low' },
          },
          safetySettings: SAFETY_SETTINGS,
        }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      throw new Error(`Helium API failed (${res.status}): ${body?.error?.message || JSON.stringify(body)}`);
    }
    const parts = body?.candidates?.[0]?.content?.parts || [];
    text = parts.filter((p) => p && p.thought !== true && typeof p.text === 'string').map((p) => p.text).join('');
  }

  const parsed = JSON.parse(text);
  if (!parsed?.title || !parsed?.opening || !parsed?.visualBeat?.caption) {
    throw new Error(`Incomplete JSON payload: ${text.slice(0, 300)}`);
  }
  console.log(`  OK (${Date.now() - t0} ms) -> title="${parsed.title}", location=${parsed.visualBeat.locationKey}, caption="${parsed.visualBeat.caption}"`);
  return parsed.visualBeat;
}

async function testNanoBananaPanel(visualBeat) {
  console.log(`[2/2] Testing ${IMAGE_MODEL} graphic-novel panel generation...`);
  const t0 = Date.now();
  const refs = ['style', 'protagonist']
    .map((k) => path.join(ROOT, 'assets', 'comic', 'refs', `${k}.jpg`))
    .filter((p) => fs.existsSync(p))
    .map((p) => ({ mimeType: 'image/jpeg', data: fs.readFileSync(p).toString('base64') }));

  const prompt = [
    'Classic 1940s-1950s Pulp Noir Ink graphic novel panel matching attached reference sheets.',
    `Subject: ${visualBeat.subject}. Action: ${visualBeat.action}. Lighting: ${visualBeat.lighting}.`,
    'Full-bleed borderless art, ZERO text, ZERO letters, ZERO speech bubbles, ZERO comic frames.',
  ].join(' ');

  let base64 = '';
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
        referenceImages: refs,
        aspectRatio: '3:4',
        imageSize: '1K',
        thinkingLevel: 'minimal',
      }),
    });
    const body = await res.json();
    const imgB64 = body?.base64 || body?.data || '';
    if (!res.ok || !body?.success || !imgB64) {
      throw new Error(`Nano Banana 3 proxy failed (${res.status}): ${body?.error || JSON.stringify(body)}`);
    }
    base64 = imgB64;
  } else {
    const parts = refs.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } }));
    parts.push({ text: prompt });
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': API_KEY,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['IMAGE'],
            imageConfig: { aspectRatio: '3:4', imageSize: '1K' },
            thinkingConfig: { thinkingLevel: 'minimal' },
          },
          safetySettings: SAFETY_SETTINGS,
        }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      throw new Error(`Nano Banana 3 API failed (${res.status}): ${body?.error?.message || JSON.stringify(body)}`);
    }
    const outParts = body?.candidates?.[0]?.content?.parts || [];
    const imgPart = outParts.find((p) => p && p.thought !== true && p.inlineData?.data);
    if (!imgPart) throw new Error('No non-thought image returned by Nano Banana 3');
    base64 = imgPart.inlineData.data;
  }

  const bytes = Buffer.from(base64, 'base64').length;
  if (bytes === 0) {
    throw new Error('Decoded image payload was empty');
  }
  console.log(`  OK (${Date.now() - t0} ms) -> received ${(bytes / 1024).toFixed(1)} KB image (${refs.length} ref sheets attached)`);
}

async function main() {
  const beat = await testHeliumJson();
  if (!TEXT_ONLY) {
    await testNanoBananaPanel(beat);
  }
  console.log('\nSMOKE TEST PASSED.');
}

main().catch((err) => {
  console.error('\nSMOKE TEST FAILED:', err.message);
  process.exit(1);
});
