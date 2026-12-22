/* Private GitHub progress snapshots. Credentials stay with the caller; this
 * module never persists them or follows repository download URLs. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AMC8Sync = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var FORMAT = 'amc8-studio-progress';
  var MAX_BYTES = 900 * 1024;
  var MAX_RESPONSE_BYTES = MAX_BYTES * 2 + 65536;
  var API = 'https://api.github.com';

  function fail(code, message, status) {
    var error = new Error(message);
    error.name = 'AMC8SyncError';
    error.code = code;
    error.status = Number.isInteger(status) ? status : 0;
    return error;
  }
  function canonical(value) {
    function ordered(item) {
      if (Array.isArray(item)) return item.map(ordered);
      if (item && typeof item === 'object') {
        var result = Object.create(null);
        Object.keys(item).sort().forEach(function (key) {
          if (key !== 'lastTickAt') result[key] = ordered(item[key]);
        });
        return result;
      }
      return item;
    }
    return JSON.stringify(ordered(value));
  }
  function emptyProgress(state) {
    return !!state && !(state.sessions || []).length && !state.activeSession &&
      !Object.keys(state.notes || {}).length && !Object.keys(state.dailyPlans || {}).length;
  }
  function planSync(localState, remoteState, baselineState) {
    var local = canonical(localState);
    if (remoteState === null) {
      return baselineState === null ? { action: 'push', reason: 'GitHub does not have a progress file yet.' } :
        { action: 'conflict', reason: 'The previously saved GitHub progress file is missing. Choose how to recover it.' };
    }
    var remote = canonical(remoteState);
    if (local === remote) return { action: 'none', reason: 'This device and GitHub have the same progress.' };
    if (baselineState === null) {
      return emptyProgress(localState) ? { action: 'pull', reason: 'Download the saved progress to this new device.' } :
        { action: 'conflict', reason: 'This device and GitHub have different progress. Choose which copy to continue with.' };
    }
    var baseline = canonical(baselineState);
    if (remote === baseline) return { action: 'push', reason: 'This device has new progress to save.' };
    if (local === baseline) return { action: 'pull', reason: 'GitHub has new progress from another device.' };
    return { action: 'conflict', reason: 'Progress changed on both devices. Choose a copy before synchronizing.' };
  }
  function configuration(value) {
    if (!value || typeof value.owner !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(value.owner) ||
      typeof value.repo !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(value.repo) || value.repo === '.' || value.repo === '..') {
      throw fail('invalid-config', 'Enter a valid GitHub owner and repository name.');
    }
    if (value.branch !== undefined && value.branch !== '' && !validBranch(value.branch)) {
      throw fail('invalid-config', 'Enter a valid GitHub branch name.');
    }
    return { owner: value.owner, repo: value.repo, branch: value.branch || null };
  }
  function validBranch(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 255 &&
      !/[\s\x00-\x1f\x7f~^:?*\[\\]/.test(value) && !value.includes('..') &&
      !value.includes('@{') && !value.includes('//') && !value.startsWith('/') &&
      !value.endsWith('/') && !value.endsWith('.') && !value.endsWith('.lock') && value !== '@';
  }
  function tokenValue(value) {
    if (typeof value !== 'string' || !value || value.length > 1024 || /[^\x21-\x7e]/.test(value)) {
      throw fail('invalid-token', 'Enter a GitHub token for the private progress repository.');
    }
    return value;
  }
  function validSha(value) { return typeof value === 'string' && /^[a-fA-F0-9]{40,64}$/.test(value); }
  function httpError(status) {
    if (status === 401) return fail('auth', 'GitHub could not authenticate this connection. Check or replace the token.', status);
    if (status === 403) return fail('permission', 'GitHub denied this request. Check repository permissions or try again after any rate limit clears.', status);
    if (status === 404) return fail('not-found', 'The private repository or branch could not be accessed. Check its name and token access.', status);
    if (status === 409 || status === 422) return fail('conflict', 'GitHub could not save this version. Fetch the latest progress before trying again; another device may have changed it.', status);
    if (status === 429) return fail('rate-limit', 'GitHub is limiting requests. Your progress remains on this device; try again later.', status);
    return fail('server', 'GitHub could not complete the request. Your local progress is unchanged.', status);
  }
  function bytes(text) { return new TextEncoder().encode(text); }
  function encode(text) {
    var input = bytes(text), binary = '';
    for (var offset = 0; offset < input.length; offset += 16384) {
      binary += String.fromCharCode.apply(null, input.subarray(offset, offset + 16384));
    }
    return btoa(binary);
  }
  function decode(content) {
    if (typeof content !== 'string' || content.length > MAX_RESPONSE_BYTES) throw fail('too-large', 'The progress file is too large to sync. Export a backup and contact the site maintainer.');
    var clean = content.replace(/\s/g, '');
    if (clean.length > 4 * Math.ceil(MAX_BYTES / 3)) throw fail('too-large', 'The progress file exceeds the 900 KB sync limit. Export a backup and contact the site maintainer.');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(clean)) {
      throw fail('invalid-data', 'The GitHub progress file could not be decoded. Local progress is unchanged.');
    }
    try {
      var binary = atob(clean);
      if (binary.length > MAX_BYTES) throw fail('too-large', 'The progress file exceeds the 900 KB sync limit.');
      var input = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) input[i] = binary.charCodeAt(i);
      return new TextDecoder('utf-8', { fatal: true }).decode(input);
    } catch (error) {
      if (error && error.name === 'AMC8SyncError') throw error;
      throw fail('invalid-data', 'The GitHub progress file could not be decoded. Local progress is unchanged.');
    }
  }
  async function responseObject(response) {
    var length = response.headers && Number(response.headers.get('content-length'));
    if (length > MAX_RESPONSE_BYTES) throw fail('too-large', 'The GitHub response is too large to use safely. Local progress is unchanged.');
    var text;
    if (response.body && typeof response.body.getReader === 'function') {
      var reader = response.body.getReader(), chunks = [], total = 0;
      try {
        while (true) {
          var part = await reader.read();
          if (part.done) break;
          total += part.value.byteLength;
          if (total > MAX_RESPONSE_BYTES) {
            await reader.cancel();
            throw fail('too-large', 'The GitHub response is too large to use safely. Local progress is unchanged.');
          }
          chunks.push(part.value);
        }
        var joined = new Uint8Array(total), at = 0;
        chunks.forEach(function (chunk) { joined.set(chunk, at); at += chunk.byteLength; });
        text = new TextDecoder('utf-8', { fatal: true }).decode(joined);
      } finally { reader.releaseLock(); }
    } else {
      text = await response.text();
      if (bytes(text).length > MAX_RESPONSE_BYTES) throw fail('too-large', 'The GitHub response is too large to use safely. Local progress is unchanged.');
    }
    try { return JSON.parse(text); }
    catch (error) { throw fail('invalid-data', 'GitHub returned an unreadable response. Local progress is unchanged.'); }
  }
  function createClient(options) {
    options = options || {};
    var fetcher = options.fetchImpl || (typeof fetch === 'function' && fetch.bind(globalThis));
    var validate = options.validate, now = options.now || Date.now;
    if (typeof fetcher !== 'function' || typeof validate !== 'function') throw fail('invalid-config', 'The progress connection could not start. Reload the studio.');

    async function request(url, token, method, body, allowMissing) {
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timeout = controller ? setTimeout(function () { controller.abort(); }, 20000) : null;
      try {
        var headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2026-03-10' };
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        var response = await fetcher(url, {
          method: method, headers: headers, credentials: 'omit', redirect: 'error',
          cache: 'no-store', referrerPolicy: 'no-referrer',
          ...(controller ? { signal: controller.signal } : {}),
          ...(body !== undefined ? { body: JSON.stringify(body) } : {})
        });
        if (response.redirected) throw fail('network', 'GitHub redirected the request. Check the repository name before reconnecting.');
        if (allowMissing && response.status === 404) return null;
        if (!response.ok) throw httpError(response.status);
        return await responseObject(response);
      } catch (error) {
        if (error && error.name === 'AMC8SyncError') throw error;
        throw fail('network', 'Could not reach GitHub. Your progress remains on this device; check your connection and try again.');
      } finally { if (timeout !== null) clearTimeout(timeout); }
    }
    async function repository(config, token) {
      var clean = configuration(config), credential = tokenValue(token);
      var base = API + '/repos/' + encodeURIComponent(clean.owner) + '/' + encodeURIComponent(clean.repo);
      var metadata = await request(base, credential, 'GET');
      if (!metadata || metadata.private !== true) throw fail('private-required', 'Use a private repository for learning progress. No progress was sent.');
      var branch = clean.branch || metadata.default_branch;
      if (!validBranch(branch)) throw fail('invalid-data', 'GitHub did not return a usable repository branch.');
      return { base: base, token: credential, branch: branch };
    }
    function validated(value) {
      try {
        var clean = validate(value);
        if (!clean || typeof clean !== 'object' || Array.isArray(clean)) throw new Error('invalid');
        return clean;
      } catch (error) { throw fail('invalid-data', 'This progress file is not a valid studio backup. Local progress is unchanged.'); }
    }
    async function read(config, token) {
      var repo = await repository(config, token);
      var file = await request(repo.base + '/contents/progress.json?ref=' + encodeURIComponent(repo.branch), repo.token, 'GET', undefined, true);
      if (file === null) return { state: null, sha: null, updatedAt: null, branch: repo.branch };
      if (file && Number(file.size) > MAX_BYTES) throw fail('too-large', 'The progress file exceeds the 900 KB sync limit. Export a backup and contact the site maintainer.');
      if (!file || file.type !== 'file' || file.encoding !== 'base64' || !validSha(file.sha)) {
        throw fail('invalid-data', 'GitHub did not return a readable progress file. Local progress is unchanged.');
      }
      var payload;
      try { payload = JSON.parse(decode(file.content)); }
      catch (error) {
        if (error && error.name === 'AMC8SyncError') throw error;
        throw fail('invalid-data', 'The GitHub progress file is not valid JSON. Local progress is unchanged.');
      }
      var updatedAt = null, raw = payload;
      if (payload && (payload.format !== undefined || payload.syncVersion !== undefined)) {
        if (payload.format !== FORMAT || payload.syncVersion !== 1 || typeof payload.updatedAt !== 'string' || !Number.isFinite(Date.parse(payload.updatedAt))) {
          throw fail('invalid-data', 'This progress file uses an unsupported sync format. Local progress is unchanged.');
        }
        updatedAt = payload.updatedAt;
        raw = payload.state;
      }
      return { state: validated(raw), sha: file.sha, updatedAt: updatedAt, branch: repo.branch };
    }
    async function write(config, token, state, expectedSha) {
      if (expectedSha !== null && !validSha(expectedSha)) throw fail('invalid-config', 'Fetch the current GitHub progress before saving.');
      var clean = validated(state), updatedAt;
      try { updatedAt = new Date(now()).toISOString(); }
      catch (error) { throw fail('invalid-data', 'This device could not provide a valid update time.'); }
      var serialized;
      try { serialized = JSON.stringify({ format: FORMAT, syncVersion: 1, updatedAt: updatedAt, state: clean }); }
      catch (error) { throw fail('invalid-data', 'This progress could not be prepared for saving. Export a valid studio backup first.'); }
      if (bytes(serialized).length > MAX_BYTES) throw fail('too-large', 'This progress exceeds the 900 KB sync limit. Export a backup and contact the site maintainer.');
      var repo = await repository(config, token);
      var result = await request(repo.base + '/contents/progress.json', repo.token, 'PUT', {
        message: 'Save study progress', branch: repo.branch, content: encode(serialized),
        ...(expectedSha !== null ? { sha: expectedSha } : {})
      });
      if (!result || !result.content || !validSha(result.content.sha)) {
        throw fail('invalid-data', 'GitHub did not confirm the saved version. Check for updates before trying again.');
      }
      return { sha: result.content.sha, updatedAt: updatedAt, branch: repo.branch };
    }
    return { read: read, write: write };
  }
  return { canonical: canonical, planSync: planSync, createClient: createClient, MAX_BYTES: MAX_BYTES };
});
