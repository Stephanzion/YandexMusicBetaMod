/**
 * Disable the costly native "My Wave" visualizer in an EXTRACTED Yandex Music
 * app directory before packaging. Never operate on a signed MSIX install.
 *
 * Usage:
 *   node src/patcher/vibe/disable-yandex-vibe-animation.mjs --check /path/to/extracted/app
 *   node src/patcher/vibe/disable-yandex-vibe-animation.mjs --apply /path/to/extracted/app
 *
 * Also invoked automatically by the patcher (src/patcher/patcher.ts) on the
 * modded build directory, before prettify and electron-builder.
 *
 * Supported target: Yandex Music 5.86.0 (webpack module 45067).
 * Fail closed for unknown versions, no CSS-only hiding, no audio code changed.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const replacements = [
  {
    kind: 'shader',
    marker: '(n.r(t), n.d(t, { VibeAnimation: () => q }));',
    patched: '(n.r(t), n.d(t, { VibeAnimation: () => __gpakoH_staticVibe }));\n' +
      '      const __gpakoH_staticVibe = ({className}) => (0, n(54486).jsx)("div", {className, style: {width:"100%", height:"100%"}});',
  },
  {
    kind: 'fallback',
    marker: '(n.r(t), n.d(t, { VibeFallbackAnimation: () => m, VibeFallbackAnimationComponent: () => v }));',
    patched: '(n.r(t), n.d(t, { VibeFallbackAnimation: () => __gpakoH_staticFallback, VibeFallbackAnimationComponent: () => __gpakoH_staticFallback }));\n' +
      '      const __gpakoH_staticFallback = (0, n(61910).forwardRef)((props,ref) => (0, n(54486).jsx)("div", {ref, className:props.className, style:{width:"100%",height:"100%"}}));',
  },
  {
    kind: 'fallback',
    marker: '(t.r(i), t.d(i, { VibeFallbackAnimation: () => m, VibeFallbackAnimationComponent: () => d }));',
    patched: '(t.r(i), t.d(i, { VibeFallbackAnimation: () => __gpakoH_staticFallback, VibeFallbackAnimationComponent: () => __gpakoH_staticFallback }));\n' +
      '      const __gpakoH_staticFallback = (0, t(61910).forwardRef)((props,ref) => (0, t(54486).jsx)("div", {ref, className:props.className, style:{width:"100%",height:"100%"}}));',
  },
];

export function transformChunk(source) {
  const counts = { shader: 0, fallback: 0 };
  let result = source;
  for (const {kind,marker,patched} of replacements) {
    const occurrences = result.split(marker).length - 1;
    if (occurrences > 1) {
      throw new Error(`Unexpected multiple occurrences (${occurrences}) for ${kind}; aborting`);
    }
    if (occurrences === 1) {
      result = result.replace(marker, patched);
      counts[kind] += 1;
    }
  }
  return {result, counts};
}

async function* jsFiles(directory) {
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      yield* jsFiles(fullPath);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      yield fullPath;
    }
  }
}

export async function patchExtractedApp(root, {apply = false} = {}) {
  const changes = [];
  const counts = {shader: 0, fallback: 0};
  for await (const file of jsFiles(root)) {
    const source = await readFile(file, 'utf8');
    if (!source.includes('VibeAnimation:') && !source.includes('VibeFallbackAnimation:')) continue;
    const patch = transformChunk(source);
    counts.shader += patch.counts.shader;
    counts.fallback += patch.counts.fallback;
    if (patch.result !== source) changes.push({file, result: patch.result});
  }
  if (counts.shader !== 1 || counts.fallback < 1) {
    throw new Error(`Unsupported or already patched build: shader=${counts.shader}, fallback=${counts.fallback}. No changes written.`);
  }
  // All mandatory signatures must match *before* writing any file.
  if (apply) {
    for (const {file, result} of changes) await writeFile(file, result, 'utf8');
  }
  return {changedFiles: changes.map(x => x.file), counts, applied: apply};
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const mode = process.argv[2];
  const root = process.argv[3];
  if (!['--check', '--apply'].includes(mode) || !root) {
    console.error('Usage: node src/patcher/vibe/disable-yandex-vibe-animation.mjs --check|--apply /path/to/extracted/app');
    process.exitCode = 2;
  } else {
    patchExtractedApp(path.resolve(root), {apply: mode === '--apply'})
      .then(x => console.log(JSON.stringify(x, null, 2)))
      .catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
