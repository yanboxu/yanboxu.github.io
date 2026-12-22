const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {runtimeFile} = require('./paths.cjs');
const {createHash, webcrypto} = require('node:crypto');

test('AMC 8, AMC 10A, and AMC 10B papers from the same year keep independent caches', async () => {
  const fixtures = ['AMC 8', 'AMC 10A', 'AMC 10B'].map((label, i) => {
    const bytes = new TextEncoder().encode('Different source paper ' + label).buffer;
    return {label, bytes, paper: {
      year: 2024, ...(i ? {paperId: 'amc10-2024' + (i === 1 ? 'A' : 'B')} : {}),
      label: '2024 ' + label, pdfUrl: 'https://example.test/' + i + '.pdf',
      sha256: createHash('sha256').update(new Uint8Array(bytes)).digest('hex'), pages: 1,
    }};
  });
  const window = {
    crypto: webcrypto,
    AMC8_BANK: {meta: {papers: [fixtures[0].paper]}, questions: []},
    AMC10_BANK: {meta: {papers: fixtures.slice(1).map(f => f.paper)}, questions: []},
  };
  vm.runInNewContext(fs.readFileSync(runtimeFile('viewer.js'), 'utf8'), {
    window, crypto: webcrypto, ArrayBuffer, Uint8Array, console,
  });
  const progress = [];
  await window.AMC8Viewer.importPdfs(fixtures.map(f => ({
    name: f.label + '.pdf', size: f.bytes.byteLength, arrayBuffer: async () => f.bytes,
  })), item => progress.push(item));
  const cached = await window.AMC8Viewer.getCacheStatus();
  assert.deepEqual(Array.from(cached, p => p.paperId), [2024, 'amc10-2024A', 'amc10-2024B']);
  assert.deepEqual(Array.from(cached, p => p.label), ['2024 AMC 8', '2024 AMC 10A', '2024 AMC 10B']);
  assert.equal(progress.length, 3);
  await assert.rejects(window.AMC8Viewer.importPdfs([{
    name: 'unrecognized.pdf', size: 4, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
  }]), /does not match an indexed source PDF/);
  assert.equal((await window.AMC8Viewer.getCacheStatus()).length, 3);
  await window.AMC8Viewer.clearCache();
  assert.equal((await window.AMC8Viewer.getCacheStatus()).length, 0);
});
