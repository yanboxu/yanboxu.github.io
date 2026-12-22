/* Local reader for published AMC 8 source PDFs. No question text is bundled. */
(function () {
  'use strict';
  const data = window.AMC8_BANK;
  const papers = new Map(data.meta.papers.map(p => [p.year, p]));
  const bytesInMemory = new Map();
  const documentPromises = new Map();
  let libraryPromise, databasePromise;
  let renderCounter = 0;

  function pdfLibrary() {
    if (!libraryPromise) libraryPromise = import('./vendor/pdf.mjs').then(pdfjs => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', document.baseURI).href;
      return pdfjs;
    });
    return libraryPromise;
  }

  function database() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise(resolve => {
      if (!window.indexedDB) return resolve(null);
      let req;
      try { req = indexedDB.open('albert-amc8-papers-v1', 1); }
      catch (_) { return resolve(null); }
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('papers')) req.result.createObjectStore('papers', {keyPath: 'year'});
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
    return databasePromise;
  }

  async function readStored(year) {
    const db = await database();
    if (!db) return null;
    return new Promise(resolve => {
      const req = db.transaction('papers', 'readonly').objectStore('papers').get(year);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  async function storePaper(year, bytes) {
    const meta = papers.get(year);
    bytesInMemory.set(year, bytes);
    const db = await database();
    if (!db) return false;
    return new Promise(resolve => {
      const tx = db.transaction('papers', 'readwrite');
      tx.objectStore('papers').put({year, hash: meta.sha256, bytes, size: bytes.byteLength, cachedAt: new Date().toISOString()});
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  }

  async function digest(bytes) {
    if (!window.crypto || !crypto.subtle) throw new Error('Open this site over HTTPS, or use the local launcher. The paper verifier requires a secure connection.');
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  }

  async function paperBytes(year) {
    if (bytesInMemory.has(year)) return bytesInMemory.get(year);
    const meta = papers.get(year);
    if (!meta) throw new Error('This contest is not in the verified archive.');
    const existing = await readStored(year);
    if (existing && existing.hash === meta.sha256 && existing.bytes instanceof ArrayBuffer) {
      bytesInMemory.set(year, existing.bytes);
      return existing.bytes;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    let response, bytes;
    try {
      response = await fetch(meta.pdfUrl, {signal: controller.signal, credentials: 'omit'});
      if (!response.ok) throw new Error('The source returned HTTP ' + response.status + '.');
      bytes = await response.arrayBuffer();
    } catch (error) {
      throw new Error('The ' + year + ' paper could not be loaded. Connect to the internet or import the linked printable PDF in Settings. ' + (error.name === 'AbortError' ? 'The download timed out.' : ''));
    } finally { clearTimeout(timeout); }
    if (await digest(bytes) !== meta.sha256) {
      throw new Error('The source has changed this PDF since the index was verified. Use the original paper link below to find the question, or refresh the app’s source index before taking a timed test.');
    }
    await storePaper(year, bytes);
    return bytes;
  }

  async function getDocument(year) {
    if (documentPromises.has(year)) return documentPromises.get(year);
    const promise = (async () => {
      const [pdfjs, bytes] = await Promise.all([pdfLibrary(), paperBytes(year)]);
      const loading = pdfjs.getDocument({
        data: new Uint8Array(bytes.slice(0)),
        standardFontDataUrl: new URL('./vendor/standard_fonts/', document.baseURI).href,
        wasmUrl: new URL('./vendor/wasm/', document.baseURI).href,
        isEvalSupported: false,
        useSystemFonts: true,
        disableAutoFetch: true,
        stopAtErrors: true,
      });
      const doc = await loading.promise;
      if (doc.numPages !== papers.get(year).pages) {
        await doc.destroy();
        throw new Error('This paper has an unexpected page layout. Open the original source PDF to view the question.');
      }
      return doc;
    })();
    documentPromises.set(year, promise);
    promise.catch(() => documentPromises.delete(year));
    return promise;
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function sourceLink(q, label) {
    const a = element('a', '', label || 'Open original paper');
    a.href = q.pdfUrl + '#page=' + q.pdfParts[0].page;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }

  async function render(question, container) {
    const token = String(++renderCounter);
    container.dataset.pdfToken = token;
    container.replaceChildren();
    const status = element('div', 'pdf-loading', 'Loading the original AMC 8 question…');
    status.setAttribute('role', 'status');
    container.append(status);
    try {
      const doc = await getDocument(question.year);
      if (container.dataset.pdfToken !== token) return;
      const holder = element('div', 'pdf-question');
      holder.style.cssText = 'width:100%;max-width:760px;margin:0 auto;background:white;';
      const width = Math.min(760, Math.max(280, container.clientWidth || 650));
      for (const part of question.pdfParts) {
        const page = await doc.getPage(part.page);
        if (container.dataset.pdfToken !== token) return;
        const [x0, y0, x1, y1] = part.rect;
        const cssScale = width / (x1 - x0);
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const scale = cssScale * ratio;
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil((x1 - x0) * scale);
        canvas.height = Math.ceil((y1 - y0) * scale);
        canvas.style.cssText = 'display:block;width:100%;height:auto;background:white;';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', question.year + ' AMC 8, original problem ' + question.number + ', with its five answer choices. Accessible source PDF linked below.');
        const ctx = canvas.getContext('2d');
        await page.render({
          canvasContext: ctx,
          viewport: page.getViewport({scale}),
          transform: [1, 0, 0, 1, -x0 * scale, -y0 * scale],
          background: 'rgb(255,255,255)',
        }).promise;
        if (container.dataset.pdfToken !== token) return;
        holder.append(canvas);
      }
      const foot = element('div', 'pdf-source');
      foot.style.cssText = 'font-size:.8125rem;color:#64748b;margin-top:12px;line-height:1.5;';
      foot.append(element('span', '', question.year + ' AMC 8, problem ' + question.number + ' · © Mathematical Association of America. '));
      foot.append(sourceLink(question));
      container.replaceChildren(holder, foot);
      return {ok: true, year: question.year};
    } catch (error) {
      if (container.dataset.pdfToken !== token) return;
      const box = element('div', 'pdf-error');
      box.setAttribute('role', 'alert');
      box.style.cssText = 'padding:24px;background:#fff8ed;border:1px solid #f7dba8;border-radius:12px;line-height:1.6;';
      box.append(element('strong', '', 'The original question is not available yet.'));
      box.append(element('p', '', error.message || 'Please try again.'));
      const retry = element('button', 'btn secondary', 'Try again');
      retry.type = 'button'; retry.addEventListener('click', () => render(question, container));
      box.append(retry, document.createTextNode(' '), sourceLink(question));
      container.replaceChildren(box);
      return {ok: false, error: error.message};
    }
  }

  async function getCacheStatus() {
    const db = await database();
    if (!db) return Array.from(bytesInMemory, ([year, bytes]) => ({year, bytes: bytes.byteLength, persistent: false}));
    return new Promise(resolve => {
      const req = db.transaction('papers', 'readonly').objectStore('papers').getAll();
      req.onsuccess = () => resolve(req.result.filter(r => papers.get(r.year)?.sha256 === r.hash).map(r => ({year: r.year, bytes: r.size, persistent: true})));
      req.onerror = () => resolve([]);
    });
  }

  async function preload(questions, onProgress) {
    const years = [...new Set(questions.map(q => q.year))];
    let index = 0, done = 0;
    async function worker() {
      while (index < years.length) {
        const year = years[index++];
        await getDocument(year);
        done++;
        if (onProgress) onProgress({done, total: years.length, year});
      }
    }
    await Promise.all([worker(), worker()]);
    return {done, total: years.length};
  }

  async function cacheAll(onProgress) {
    return preload(data.questions, onProgress);
  }

  async function clearCache() {
    const docs = [...documentPromises.values()];
    documentPromises.clear(); bytesInMemory.clear();
    await Promise.allSettled(docs.map(p => p.then(d => d.destroy())));
    const db = await database();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction('papers', 'readwrite');
      tx.objectStore('papers').clear();
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  }

  async function importPdfs(files, onProgress) {
    const list = Array.from(files), results = [];
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      if (file.size > 20 * 1024 * 1024) throw new Error(file.name + ' is too large. Use the linked AMC 8 printable paper.');
      const bytes = await file.arrayBuffer();
      const hash = await digest(bytes);
      const meta = [...papers.values()].find(p => p.sha256 === hash);
      if (!meta) throw new Error(file.name + ' does not match an indexed source PDF. Download the Problems PDF linked in the library, then import that file.');
      await storePaper(meta.year, bytes);
      results.push(meta.year);
      if (onProgress) onProgress({done: i + 1, total: list.length, year: meta.year});
    }
    return results;
  }

  window.AMC8Viewer = {render, preload, cacheAll, getCacheStatus, clearCache, importPdfs};
})();
