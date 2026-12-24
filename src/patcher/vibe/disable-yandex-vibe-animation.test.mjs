import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {transformChunk, patchExtractedApp} from './disable-yandex-vibe-animation.mjs';

const webgl = '45067: (e, t, n) => {\n(n.r(t), n.d(t, { VibeAnimation: () => q }));\nconst q = () => { throw Error("heavy shader") };\n}';
const fallback = '7533: (e, t, n) => {\n(n.r(t), n.d(t, { VibeFallbackAnimation: () => m, VibeFallbackAnimationComponent: () => v }));\nconst m = () => { throw Error("loop video") };\n}';

test('removes executable shader and video exports, leaves other code intact', () => {
  const {result, counts} = transformChunk('before\n' + webgl + '\n' + fallback + '\nafter');
  assert.deepEqual(counts, {shader:1, fallback:1});
  assert.match(result, /VibeAnimation: \(\) => __gpakoH_staticVibe/);
  assert.match(result, /VibeFallbackAnimation: \(\) => __gpakoH_staticFallback/);
  assert.match(result, /const q =/);
  assert.ok(result.startsWith('before\n') && result.endsWith('\nafter'));
});

test('does not alter unknown source', () => {
  assert.deepEqual(transformChunk('other code'), {result:'other code', counts:{shader:0,fallback:0}});
});

test('dry-run does not write and apply changes only after both markers found', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ym-vibe-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  await mkdir(path.join(dir, 'chunks'));
  const file = path.join(dir,'chunks','viz.js');
  await writeFile(file,webgl+'\n'+fallback);
  const check=await patchExtractedApp(dir,{apply:false});
  assert.equal(check.applied,false);
  assert.equal((await readFile(file,'utf8')),webgl+'\n'+fallback);
  const applied=await patchExtractedApp(dir,{apply:true});
  assert.equal(applied.changedFiles.length,1);
  const content=await readFile(file,'utf8');
  assert.match(content,/__gpakoH_staticVibe/);
  assert.match(content,/__gpakoH_staticFallback/);
});

test('unsupported builds fail without touching original files', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ym-vibe-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const file = path.join(dir,'viz.js');
  await writeFile(file,webgl);
  await assert.rejects(patchExtractedApp(dir,{apply:true}),/Unsupported/);
  assert.equal(await readFile(file,'utf8'),webgl);
});

test('second fallback variant (t.r(i) alias) is patched too', () => {
  const fallbackAlt = '7533: (e, t, n) => {\n(t.r(i), t.d(i, { VibeFallbackAnimation: () => m, VibeFallbackAnimationComponent: () => d }));\n}';
  const {result, counts} = transformChunk(webgl + '\n' + fallbackAlt);
  assert.deepEqual(counts, {shader: 1, fallback: 1});
  assert.match(result, /VibeFallbackAnimation: \(\) => __gpakoH_staticFallback/);
  assert.match(result, /const __gpakoH_staticFallback = \(0, t\(61910\)\.forwardRef\)/);
});

test('already-patched build fails without touching files', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ym-vibe-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const file = path.join(dir,'viz.js');
  await writeFile(file, webgl + '\n' + fallback);
  await patchExtractedApp(dir, {apply: true});
  const patched = await readFile(file, 'utf8');
  await assert.rejects(patchExtractedApp(dir, {apply: true}), /Unsupported/);
  assert.equal(await readFile(file, 'utf8'), patched);
});

test('duplicate marker in one chunk aborts instead of patching', () => {
  assert.throws(() => transformChunk(webgl + '\n' + webgl), /multiple occurrences/);
});

test('patching is atomic across files: a bad chunk leaves all files untouched', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ym-vibe-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const good = path.join(dir, 'a.js');
  const bad = path.join(dir, 'b.js');
  await writeFile(good, webgl + '\n' + fallback);
  await writeFile(bad, webgl + '\n' + webgl); // duplicate shader marker
  await assert.rejects(patchExtractedApp(dir, {apply: true}), /multiple occurrences/);
  assert.equal(await readFile(good, 'utf8'), webgl + '\n' + fallback);
  assert.equal(await readFile(bad, 'utf8'), webgl + '\n' + webgl);
});
