(function () {
  'use strict';
  const root = document.getElementById('app');
  const E = window.AMC8Engine;
  const T = window.AMC8Timing;
  const S = window.AMC8Sync;
  const dataset = window.AMC8_BANK;
  const practiceDataset = window.AMC10_BANK;
  const generatedDataset = window.GPT_BANK;
  const G = window.GPTQuestions;
  if (!E || !T || !S || !dataset || !Array.isArray(dataset.questions) || !dataset.questions.length || !practiceDataset || !Array.isArray(practiceDataset.questions) || !practiceDataset.questions.length || !generatedDataset || !Array.isArray(generatedDataset.questions) || !generatedDataset.questions.length || !G) {
    root.innerHTML = '<main class="boot-screen"><h1>The study files could not load.</h1><p>Keep all of the app files together and launch the site with the included local start script.</p></main>';
    return;
  }
  const amc8Bank = dataset.questions;
  const amc10Bank = practiceDataset.questions;
  const gptBank = generatedDataset.questions;
  const practiceBank = amc10Bank.concat(gptBank);
  const bank = amc8Bank.concat(practiceBank);
  const mockPapers = (generatedDataset.meta.mocks || []).slice().sort((a, b) => a.mockNumber - b.mockNumber);
  const papers = (dataset.meta.papers || []).map(p => ({ ...p, paperId: p.paperId || 'amc8-' + p.year, label: p.label || p.year + ' AMC 8' })).concat((practiceDataset.meta.papers || []).map(p => ({ ...p, paperId: p.paperId || p.id, label: p.label || p.year + ' AMC 10' })));
  const bankCheck = typeof E.validateBank === 'function' ? E.validateBank(bank) : { ok: true };
  if (!bankCheck.ok) {
    root.innerHTML = '<main class="boot-screen"><h1>The question bank needs attention.</h1><p>The archive validation did not pass, so tests have been disabled to avoid incorrect questions or scoring.</p><p>Restore the complete app files and try again.</p></main>';
    return;
  }
  const byId = new Map(bank.map(q => [q.id, q]));
  const years = [...new Set(amc8Bank.map(q => q.year))].sort((a, b) => b - a);
  const practiceYears = [...new Set(amc10Bank.map(q => q.year))].sort((a, b) => b - a);
  const topics = ['Arithmetic', 'Algebra', 'Geometry', 'Counting & Probability', 'Logic & Data'];
  const topicSymbols = { Arithmetic: '+', Algebra: 'x', Geometry: '△', 'Counting & Probability': '%', 'Logic & Data': '≡' };
  const tierNames = { all: 'Target practice', foundation: 'Foundation', bridge: 'Bridge', core: 'Core practice', stretch: 'Stretch' };
  const tierRanges = { foundation: '#1–7', bridge: '#8–9', core: '#10–15', stretch: '#16–18' };
  const qaTag = (new URLSearchParams(location.search).get('qa') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
  const STORAGE_KEY = 'albert-amc8-studio-v1' + (qaTag ? '-qa-' + qaTag : '');
  const SYNC_KEY = STORAGE_KEY + '-github-sync';
  const SYNC_TOKEN_KEY = SYNC_KEY + '-token';
  const SYNC_RECOVERY_KEY = SYNC_KEY + '-recovery';
  const letters = ['A', 'B', 'C', 'D', 'E'];
  let storageError = '';
  let savedStateText = null;
  let stateGeneration = 0;
  let navigationGeneration = 0;
  let state = loadState();
  let toastTimer;
  let submitting = false;
  let endingSession = false;
  let submissionConfirmationOpen = false;
  let preparing = false;
  let cacheBusy = false;
  const questionTimer = T.createTracker();
  const sessionTimer = T.createSessionTracker();
  let readyQuestion = null;
  let questionRenderToken = 0;
  let questionLoadFailed = false;
  let pageIsActive = true;
  let crossTabBlocked = false;
  let startupPending = false;
  let syncMeta = readSyncMeta();
  let syncToken = readSyncToken();
  let syncInFlight = null;
  let syncGeneration = 0;
  let syncConflict = null;
  let syncMessage = '';
  let syncLastAttempt = 0;
  let syncForegroundPending = false;
  const syncClient = S.createClient({ validate: validState });
  const ui = {
    filters: { search: '', source: '', year: '', topic: '', tier: '', status: '' },
    libraryPage: 1,
    reviewFilter: 'all',
    expandedReview: new Set(),
    cacheStatus: []
  };

  function h(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  function icon(name) {
    const paths = {
      home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
      test: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6M9 14h6M9 18h3"/>',
      spark: '<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>',
      books: '<path d="M3 5h5v16H3zM10 3h5v18h-5zM18 5l4 15-4 1-4-15zM4 9h3M11 7h3"/>',
      chart: '<path d="M4 20V4M4 20h17M8 16v-5M13 16V6M18 16v-8"/>',
      settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',
      save: '<path d="M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-7h10v7"/>',
      flag: '<path d="M5 21V3M5 4c5-5 9 5 14 0v9c-5 5-9-5-14 0"/>',
      clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
      check: '<path d="m5 12 4 4L19 6"/>',
      calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M7 14h3M14 14h3"/>'
    };
    return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + (paths[name] || paths.test) + '</svg>';
  }
  function localDay(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function displayDate(iso, withYear) {
    const d = new Date(iso && iso.length === 10 ? iso + 'T12:00:00' : iso);
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });
  }
  function percent(value) { return value == null || !Number.isFinite(value) ? '—' : Math.round(value * 100) + '%'; }
  function duration(seconds) {
    const n = Math.max(0, Math.round(Number(seconds) || 0));
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  }
  function dayCount() {
    return Math.max(0, Math.round((new Date(state.profile.contestDate + 'T12:00:00') - new Date(localDay() + 'T12:00:00')) / 86400000));
  }
  function getStats() { return E.summarize(bank, state); }
  function qLabel(q) { return E.questionLabel(q); }
  function solutionUrl(q) { return E.isAmc8(q) ? q.sourceUrl.replace(/\/$/, '') + '/problem/' + q.number : q.solutionUrl; }
  function tierOf(q) { return E.practiceTierOf(q); }
  function isFullAmc8Session(session) {
    const questions = (session.questionIds || []).map(id => byId.get(id));
    return questions.length === 25 && questions.every((q, i) => q && E.isAmc8(q) && q.year === questions[0].year && q.number === i + 1);
  }
  function isFullGptSession(session) {
    const questions = (session.questionIds || []).map(id => byId.get(id));
    return session.kind === 'mock' && questions.length === 25 && questions.every((q, i) => q && E.isGpt(q) && q.mockNumber === questions[0].mockNumber && q.number === i + 1);
  }
  function sourceBadge(q) {
    return '<span class="pill ' + (E.isGpt(q) ? 'gpt-badge' : 'blue') + '">' + (E.isGpt(q) ? 'GPT-generated' : E.isAmc10(q) ? 'AMC 10' : 'Real AMC 8') + '</span>';
  }
  function sourceMixText(ids) {
    const questions = ids.map(item => typeof item === 'string' ? byId.get(item) : item).filter(Boolean);
    const parts = [[questions.filter(E.isGpt).length, 'GPT-generated'], [questions.filter(E.isAmc10).length, 'AMC 10'], [questions.filter(E.isAmc8).length, 'AMC 8']];
    return parts.filter(item => item[0]).map(item => item[0] + ' ' + item[1]).join(' · ');
  }
  function isStretchQuestion(q) {
    return E.isGpt(q) ? q.stretchEligible === true : tierOf(q) === 'stretch';
  }
  function sourceBalanced(questions) {
    return questions.some(E.isGpt) && questions.some(E.isAmc10);
  }
  function practiceOptions(selected) {
    return '<option value="">All topics</option>' + topics.map(t => '<option value="' + h(t) + '"' + (selected === t ? ' selected' : '') + '>' + h(t) + '</option>').join('');
  }
  function currentPracticeTarget() { return E.resolvePracticeTarget(bank, state); }
  function practiceRangeText(target) { return 'GPT-generated #' + target.amc8Min + '–' + target.amc8Max + ' + AMC 10 #' + target.amc10Min + '–' + target.amc10Max; }
  function eligiblePracticeQuestions(target) {
    return practiceBank.filter(q => E.questionInPracticeTarget(q, target || currentPracticeTarget()));
  }
  function availablePracticeTiers(questions) {
    return ['foundation', 'bridge', 'core', 'stretch'].filter(tier => questions.some(q => tierOf(q) === tier));
  }
  function targetTierLabel(tier, questions) {
    const numbers = questions.filter(q => tierOf(q) === tier).map(q => q.number);
    return tierNames[tier] + ' · ' + (numbers.length ? '#' + Math.min(...numbers) + '–' + Math.max(...numbers) : tierRanges[tier]);
  }
  function practiceTargetDetails(target) {
    const recommended = target.recommendation || E.recommendPracticeTarget(bank, state);
    return '<div class="target-summary"><span class="pill ' + (target.mode === 'auto' ? 'blue' : 'purple') + '">' + (target.mode === 'auto' ? 'Automatic recommendation' : 'Your choice') + '</span><strong>' + h(target.label) + '</strong><p class="muted small">Practice from <strong>' + h(practiceRangeText(target)) + '</strong> · ' + eligiblePracticeQuestions(target).length + ' questions in this range.</p><p class="target-recommendation small"><strong>Recommended for you: ' + h(recommended.label) + '.</strong> ' + h(recommended.reason || 'Your placement and recent practice help choose a useful starting point.') + '</p></div>';
  }
  function practiceTargetNotice(title) {
    return '<section class="card practice-target-bar"><div><h2>' + h(title || 'Your practice target') + '</h2>' + practiceTargetDetails(currentPracticeTarget()) + '</div><a class="button small" href="#settings">Change target</a></section>';
  }
  function uid() { return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'session-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9); }
  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      savedStateText = saved;
      if (!saved) return E.defaultState();
      const result = E.validateImport(JSON.parse(saved), bank);
      if (result.ok) return result.state;
      storageError = 'The saved progress could not be read. Your original saved data has not been deleted. Export or restore a backup in Settings.';
      return E.defaultState();
    } catch (error) {
      storageError = 'This browser could not read local progress. Keep a backup before closing the app.';
      return E.defaultState();
    }
  }
  function saveState() {
    if (studyBlocked()) return false;
    questionTimer.flush();
    sessionTimer.flush();
    try {
      if (localStorage.getItem(STORAGE_KEY) !== savedStateText) { blockOtherTab(); return false; }
      const serialized = JSON.stringify(state);
      localStorage.setItem(STORAGE_KEY, serialized);
      savedStateText = serialized;
      if (storageError && storageError.includes('could not save')) storageError = '';
      updateSyncStatus();
      return true;
    } catch (error) {
      storageError = 'This browser could not save progress. Export a backup in Settings before closing the app.';
      const badge = document.querySelector('.local-badge');
      if (badge) badge.innerHTML = 'Progress not saved';
      toast(storageError);
      return false;
    }
  }

  function validState(raw) {
    const result = E.validateImport(raw, bank);
    if (!result.ok) throw new Error(result.errors.join(' '));
    return result.state;
  }
  function readSyncMeta() {
    if (qaTag) return null;
    try {
      const value = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
      if (!value || !value.config || typeof value.config.owner !== 'string' || typeof value.config.repo !== 'string') return null;
      return { config: { owner: value.config.owner, repo: value.config.repo, ...(typeof value.config.branch === 'string' ? { branch: value.config.branch } : {}) }, baseline: value.baseline ? validState(value.baseline) : null, sha: typeof value.sha === 'string' ? value.sha : null, lastSyncedAt: typeof value.lastSyncedAt === 'string' ? value.lastSyncedAt : null };
    } catch (error) { return null; }
  }
  function readSyncToken() {
    if (qaTag || !syncMeta) return '';
    try { return sessionStorage.getItem(SYNC_TOKEN_KEY) || localStorage.getItem(SYNC_TOKEN_KEY) || ''; }
    catch (error) { return ''; }
  }
  function studyBlocked() { return startupPending || crossTabBlocked || !!syncConflict; }
  function snapshotState() {
    if (localStorage.getItem(STORAGE_KEY) !== savedStateText) { blockOtherTab(); throw new Error('Another tab changed progress. Reload this tab before syncing.'); }
    questionTimer.flush();
    sessionTimer.flush();
    return validState(state);
  }
  function syncDirty() { return !!syncMeta && (!syncMeta.baseline || S.canonical(state) !== S.canonical(syncMeta.baseline)); }
  function syncLabel() {
    if (crossTabBlocked) return 'Another tab changed progress';
    if (storageError) return 'Check local storage';
    if (qaTag || !syncMeta) return 'Saved on this device';
    if (syncConflict) return 'Sync needs your choice';
    if (syncInFlight || startupPending) return 'Syncing with GitHub…';
    if (!syncToken) return 'Connect to resume sync';
    if (syncMessage) return 'Not yet synced';
    if (syncDirty()) return 'Saved here · sync pending';
    return syncMeta.lastSyncedAt ? 'Synced ' + new Date(syncMeta.lastSyncedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'Ready to sync';
  }
  function updateSyncStatus() {
    const badge = document.querySelector('.local-badge');
    if (badge) badge.textContent = syncLabel();
    const status = document.getElementById('sync-status');
    if (status) status.textContent = syncMessage || syncLabel();
    document.querySelectorAll('[data-action="sync-now"], [data-action="sync-switch"]').forEach(button => { button.disabled = !!syncInFlight || !!syncConflict || crossTabBlocked || !syncToken; });
  }
  function persistSyncBaseline(value, remote) {
    syncMeta = { config: { ...syncMeta.config, branch: remote.branch || syncMeta.config.branch }, baseline: validState(value), sha: remote.sha, lastSyncedAt: new Date().toISOString() };
    localStorage.setItem(SYNC_KEY, JSON.stringify(syncMeta));
  }
  function stopForReplacement() {
    stopTimers();
    preparePausedSession(state.activeSession);
    readyQuestion = null;
    questionRenderToken++;
    stateGeneration++;
    navigationGeneration++;
  }
  function applySyncedState(value) {
    const next = validState(value);
    stopForReplacement();
    if (crossTabBlocked || localStorage.getItem(STORAGE_KEY) !== savedStateText) { blockOtherTab(); throw new Error('Another tab changed progress. Reload this tab before syncing.'); }
    preparePausedSession(next.activeSession);
    const serialized = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY, serialized);
    savedStateText = serialized;
    state = next;
  }
  function preserveConflictCopies(local, remote) {
    const copies = { savedAt: new Date().toISOString(), thisDevice: validState(local), github: remote.state ? validState(remote.state) : null };
    localStorage.setItem(SYNC_RECOVERY_KEY, JSON.stringify(copies));
    return copies;
  }
  function showSyncConflict(remote) {
    stopForReplacement();
    const local = snapshotState();
    syncConflict = { remote, local, recoverySaved: false };
    try { preserveConflictCopies(local, remote); syncConflict.recoverySaved = true; }
    catch (error) { syncMessage = 'The browser could not save recovery copies. Export both copies before choosing one.'; }
    if (!startupPending) go('settings');
  }
  function blockOtherTab() {
    if (crossTabBlocked) return;
    crossTabBlocked = true;
    syncGeneration++;
    stopForReplacement();
    syncMessage = 'Another studio tab changed saved progress. This tab is paused to protect both copies. Export this tab’s copy if needed, then reload.';
    if (!startupPending) renderSettings();
  }
  function clearSyncConnection() {
    syncGeneration++;
    syncToken = '';
    syncMeta = null;
    syncConflict = null;
    syncMessage = '';
    sessionStorage.removeItem(SYNC_TOKEN_KEY);
    localStorage.removeItem(SYNC_TOKEN_KEY);
    localStorage.removeItem(SYNC_KEY);
  }
  async function reconcileSync(remote, generation) {
    if (generation !== syncGeneration || crossTabBlocked) return false;
    if (preparing || submissionConfirmationOpen || document.querySelector('dialog[open]')) return false;
    const local = snapshotState();
    const plan = S.planSync(local, remote.state, syncMeta.baseline);
    if (plan.action === 'conflict') { showSyncConflict(remote); return false; }
    if (plan.action === 'push') {
      const sent = local;
      const receipt = await syncClient.write(syncMeta.config, syncToken, sent, remote.sha);
      if (generation !== syncGeneration || crossTabBlocked) return false;
      persistSyncBaseline(sent, receipt);
    } else if (plan.action === 'pull') {
      applySyncedState(remote.state);
      persistSyncBaseline(remote.state, remote);
      if (!startupPending) resumeStudyUI();
    } else persistSyncBaseline(local, remote);
    syncMessage = '';
    return true;
  }
  function handleSyncError(error) {
    syncMessage = error && error.message ? error.message : 'GitHub could not be reached. Progress remains saved on this device.';
    if (error && error.code === 'auth') {
      syncToken = '';
      try { sessionStorage.removeItem(SYNC_TOKEN_KEY); localStorage.removeItem(SYNC_TOKEN_KEY); } catch (ignored) {}
    }
  }
  async function syncNow(reason) {
    if (qaTag || !syncMeta || !syncToken || crossTabBlocked || storageError || syncConflict) { updateSyncStatus(); return false; }
    if (syncInFlight) {
      const running = syncInFlight;
      await running;
      if (['manual', 'switch', 'completed'].includes(reason)) return syncNow(reason);
      return false;
    }
    if (submissionConfirmationOpen || preparing || document.querySelector('dialog[open]')) return false;
    if (reason === 'foreground' && Date.now() - syncLastAttempt < 15000) return false;
    const generation = syncGeneration;
    syncLastAttempt = Date.now();
    const work = (async () => {
      try {
        const remote = await syncClient.read(syncMeta.config, syncToken);
        return await reconcileSync(remote, generation);
      } catch (error) {
        if (generation !== syncGeneration) return false;
        if (error && error.code === 'conflict') {
          try {
            const remote = await syncClient.read(syncMeta.config, syncToken);
            if (generation === syncGeneration && !crossTabBlocked) showSyncConflict(remote);
          } catch (readError) { handleSyncError(readError); }
        } else handleSyncError(error);
        return false;
      }
    })();
    syncInFlight = work;
    updateSyncStatus();
    try { return await work; }
    finally { if (syncInFlight === work) syncInFlight = null; updateSyncStatus(); }
  }
  async function connectSync(event) {
    event.preventDefault();
    if (qaTag || crossTabBlocked || syncInFlight) return;
    if (storageError) { syncMessage = 'Resolve the saved-progress error before connecting. Export the existing copy or restore a valid backup first.'; updateSyncStatus(); return; }
    const form = event.target;
    const values = new FormData(form);
    const config = { owner: String(values.get('owner') || '').trim(), repo: String(values.get('repo') || '').trim() };
    const token = String(values.get('token') || '').trim();
    const remember = values.get('remember') === 'on';
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const generation = ++syncGeneration;
    const work = (async () => {
      try {
        const remote = await syncClient.read(config, token);
        if (generation !== syncGeneration || crossTabBlocked) return false;
        const same = syncMeta && syncMeta.config.owner.toLowerCase() === config.owner.toLowerCase() && syncMeta.config.repo.toLowerCase() === config.repo.toLowerCase();
        syncMeta = { config: { ...config, branch: remote.branch }, baseline: same ? syncMeta.baseline : null, sha: same ? syncMeta.sha : null, lastSyncedAt: same ? syncMeta.lastSyncedAt : null };
        sessionStorage.removeItem(SYNC_TOKEN_KEY);
        localStorage.removeItem(SYNC_TOKEN_KEY);
        (remember ? localStorage : sessionStorage).setItem(SYNC_TOKEN_KEY, token);
        localStorage.setItem(SYNC_KEY, JSON.stringify(syncMeta));
        syncToken = token;
        form.elements.token.value = '';
        syncMessage = '';
        syncConflict = null;
        return await reconcileSync(remote, generation);
      } catch (error) { handleSyncError(error); return false; }
    })();
    syncInFlight = work;
    updateSyncStatus();
    try { await work; }
    finally { if (syncInFlight === work) syncInFlight = null; if (route().name === 'settings') renderSettings(); else updateSyncStatus(); }
  }
  function copySummary(value) {
    if (!value) return 'No saved GitHub progress file.';
    const active = value.activeSession;
    const latest = value.sessions.reduce((date, s) => !date || sessionDate(s) > date ? sessionDate(s) : date, null);
    const completedCount = value.sessions.filter(s => s.submittedAt).length;
    const endedCount = value.sessions.filter(s => s.endedAt && !s.submittedAt).length;
    return completedCount + ' completed sessions' + (endedCount ? ' · ' + endedCount + ' ended early' : '') + (latest ? ' · latest ' + new Date(latest).toLocaleString() : '') + ' · ' + Object.keys(value.notes || {}).length + ' notes' + (active ? ' · In progress: ' + active.label + ' (' + Object.keys(active.answers || {}).length + '/' + active.questionIds.length + ' answered, viewing question ' + ((active.currentIndex || 0) + 1) + ')' : ' · No unfinished session');
  }
  function syncSettingsCard() {
    if (qaTag) return '<section class="card section-gap"><h2>Sync across devices</h2><p class="muted">GitHub sync is disabled in this isolated test workspace.</p></section>';
    const config = syncMeta ? syncMeta.config : { owner: 'yanboxu', repo: 'practice-studio-progress' };
    const blocked = crossTabBlocked ? '<div class="notice error"><p>' + h(syncMessage) + '</p><button class="button" data-action="reload-studio">Reload this tab</button><button class="button" data-action="export">Export this copy</button></div>' : '';
    const conflict = syncConflict ? '<div class="sync-conflict" role="alert"><h3>Both devices have different work</h3><p>Choose which complete copy to continue with. Answers and timers are kept together. ' + (syncConflict.recoverySaved ? 'Both copies are saved in this browser for recovery.' : 'Export each available copy before choosing.') + '</p><div class="grid-2"><div><strong>This device</strong><p>' + h(copySummary(syncConflict.local)) + '</p></div><div><strong>GitHub</strong><p>' + h(copySummary(syncConflict.remote.state)) + '</p></div></div><div class="button-row"><button class="button primary" data-action="sync-use-remote"' + (!syncConflict.remote.state || !syncConflict.recoverySaved ? ' disabled' : '') + '>Use GitHub copy</button><button class="button" data-action="sync-use-local"' + (!syncConflict.recoverySaved ? ' disabled' : '') + '>Upload this device’s copy</button><button class="button ghost" data-action="sync-export-local">Export this device copy</button><button class="button ghost" data-action="sync-export-remote"' + (!syncConflict.remote.state ? ' disabled' : '') + '>Export GitHub copy</button></div></div>' : '';
    return '<section class="card section-gap sync-card"><div class="card-header"><div><h2>Sync across devices</h2><p class="muted small">Keep progress in a private GitHub repository and continue on another computer.</p></div><span class="pill">Private GitHub sync</span></div>' + blocked + conflict + '<p id="sync-status" class="status-line" role="status">' + h(syncMessage || syncLabel()) + '</p>' + (syncMeta ? '<p class="small">Connected location: <strong>' + h(config.owner + '/' + config.repo) + '</strong></p><div class="button-row"><button class="button primary" data-action="sync-now"' + (!syncToken || syncConflict || syncInFlight || crossTabBlocked ? ' disabled' : '') + '>Sync now</button><button class="button" data-action="sync-switch"' + (!syncToken || syncConflict || syncInFlight || crossTabBlocked ? ' disabled' : '') + '>Save &amp; switch device</button><button class="button ghost" data-action="sync-disconnect">Disconnect this browser</button><button class="button ghost" data-action="sync-export-local">Export last device recovery</button><button class="button ghost" data-action="sync-export-remote">Export last GitHub recovery</button></div>' : '') + '<details class="section-gap"' + (!syncToken ? ' open' : '') + '><summary>' + (syncMeta ? 'Reconnect or change connection' : 'Connect this browser') + '</summary><p class="muted small">On GitHub, create a fine-grained access token for only <strong>' + h(config.repo) + '</strong>, with <strong>Contents: Read and write</strong>. Paste it here on each device. The token stays separate from progress backups and is sent only to GitHub.</p><p class="small"><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Create a fine-grained token on GitHub</a> · <a href="https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens" target="_blank" rel="noopener noreferrer">Setup guidance</a></p><form id="github-sync-form" class="form-grid"><div class="field-row"><label class="field">GitHub owner<input name="owner" value="' + h(config.owner) + '" required maxlength="100" autocomplete="off"></label><label class="field">Private repository<input name="repo" value="' + h(config.repo) + '" required maxlength="100" autocomplete="off"></label></div><label class="field">GitHub access token<input type="password" name="token" required autocomplete="off" spellcheck="false" placeholder="Paste your fine-grained token"></label><label class="checkbox"><input type="checkbox" name="remember"><span>Keep connected on this browser. This saves the token on this device; use only on your own computer.</span></label><div><button class="button primary" type="submit"' + (crossTabBlocked || syncInFlight ? ' disabled' : '') + '>Connect &amp; sync</button></div></form></details><p class="hint section-gap">While the studio is open, sync checks every minute and after each completed session. Before moving computers, choose Save &amp; switch device and wait for confirmation. Sync needs an internet connection and does not run after the browser closes. Source PDFs are cached separately on each computer.</p></section>';
  }
  async function resolveSyncConflict(useLocal) {
    if (!syncConflict || !syncToken || syncInFlight || crossTabBlocked) return;
    const choice = syncConflict;
    const generation = syncGeneration;
    const work = (async () => {
      try {
        const remote = await syncClient.read(syncMeta.config, syncToken);
        if (generation !== syncGeneration || crossTabBlocked) return false;
        if (remote.sha !== choice.remote.sha) { showSyncConflict(remote); syncMessage = 'GitHub changed again. Review the updated copies before choosing.'; return false; }
        try { preserveConflictCopies(choice.local, remote); }
        catch (error) {
          if (!(choice.localExported && (!remote.state || choice.remoteExported))) throw new Error('Export each available recovery copy before choosing. The browser cannot save them locally.');
        }
        if (useLocal) {
          const receipt = await syncClient.write(syncMeta.config, syncToken, choice.local, remote.sha);
          if (generation !== syncGeneration || crossTabBlocked) return false;
          persistSyncBaseline(choice.local, receipt);
        } else {
          if (!remote.state) throw new Error('There is no GitHub copy to restore.');
          applySyncedState(remote.state);
          persistSyncBaseline(remote.state, remote);
        }
        syncConflict = null;
        syncMessage = '';
        resumeStudyUI();
        return true;
      } catch (error) { handleSyncError(error); return false; }
    })();
    syncInFlight = work;
    updateSyncStatus();
    try { await work; }
    finally { if (syncInFlight === work) syncInFlight = null; if (route().name === 'settings') renderSettings(); else updateSyncStatus(); }
  }
  function downloadJson(value, filename) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function toast(message) {
    const el = document.getElementById('toast');
    clearTimeout(toastTimer);
    el.textContent = message;
    el.classList.add('visible');
    toastTimer = setTimeout(() => el.classList.remove('visible'), 4500);
  }
  function route() {
    const hash = location.hash.slice(1) || 'home';
    if (hash.startsWith('review/')) return { name: 'review', id: decodeURIComponent(hash.slice(7)) };
    const allowed = ['home', 'placement', 'papers', 'mocks', 'daily', 'library', 'progress', 'settings', 'session'];
    return { name: allowed.includes(hash) ? hash : 'home' };
  }
  function go(name) {
    if (location.hash === '#' + name) render();
    else location.hash = name;
  }
  function navLink(id, label, image, current) {
    const isActive = current === id || (id === 'papers' && (current === 'placement' || (current === 'session' && state.activeSession && ['placement', 'year'].includes(state.activeSession.kind)))) || (id === 'mocks' && current === 'session' && state.activeSession && state.activeSession.kind === 'mock') || (id === 'daily' && current === 'session' && state.activeSession && state.activeSession.kind === 'daily') || (id === 'library' && current === 'session' && state.activeSession && ['practice', 'stretch'].includes(state.activeSession.kind)) || (id === 'progress' && current === 'review');
    return '<a class="nav-link' + (isActive ? ' active' : '') + '" href="#' + id + '"' + (isActive ? ' aria-current="page"' : '') + '>' + icon(image) + '<span>' + label + '</span></a>';
  }
  function shell(content, current) {
    const labels = { home: 'Home', placement: 'Placement test', papers: 'AMC 8 full tests', mocks: 'GPT mock tests', daily: 'Daily practice', library: 'Practice bank', progress: 'Progress', settings: 'Settings', session: 'In progress', review: 'Results & review' };
    const name = state.profile.name || 'Albert';
    const activeBanner = state.activeSession && current !== 'session' ? '<div class="notice"><p><strong>' + h(state.activeSession.label) + '</strong> is paused. All timers are stopped, and your answers are saved.</p><div class="button-row active-session-actions"><button class="button primary small" data-action="resume-session">Continue</button><button data-action="end-session" class="button small end-session-button">End session</button></div></div>' : '';
    const errorBanner = storageError ? '<div class="notice error" role="alert"><p>' + h(storageError) + '</p><a class="button small" href="#settings">Settings</a></div>' : '';
    root.innerHTML = '<aside class="sidebar"><a class="brand" href="#home" aria-label="AMC 8 Studio home"><div class="brand-mark">A8</div><div><div class="brand-title">AMC 8 Studio</div><div class="brand-subtitle">' + h(name) + '’s study space</div></div></a><div class="nav-label">Your workspace</div><nav class="nav-list" aria-label="Main navigation">' + navLink('home', 'Home', 'home', current) + navLink('papers', 'AMC 8 full tests', 'test', current) + navLink('mocks', 'GPT mock tests', 'test', current) + navLink('daily', 'Daily practice', 'spark', current) + navLink('library', 'Practice bank', 'books', current) + navLink('progress', 'Progress', 'chart', current) + navLink('settings', 'Settings', 'settings', current) + '</nav><div class="sidebar-note"><strong>A little practice, every day.</strong>Make time to understand a solution, not just to choose an answer.</div></aside><div class="workspace"><header class="topbar"><div class="breadcrumb">AMC 8 Studio <span aria-hidden="true"> / </span> <strong>' + h(labels[current] || 'Home') + '</strong></div><div class="top-actions"><span class="local-badge">' + icon('save') + h(syncLabel()) + '</span><div class="avatar" aria-label="' + h(name) + '">' + h(name.charAt(0).toUpperCase()) + '</div></div></header><main id="main" tabindex="-1">' + errorBanner + activeBanner + content + '<footer class="app-footer"><span>AMC 8 &amp; AMC 10 problems © Mathematical Association of America. Source: <a href="https://live.poshenloh.com/past-contests/amc8" target="_blank" rel="noopener noreferrer">LIVE by Po-Shen Loh</a>. GPT-generated practice is independently authored and labeled.</span><span>Personal study · Private sync is optional</span></footer></main></div>';
    document.title = name + '’s AMC 8 Studio · ' + (labels[current] || 'Home');
    if (syncMeta && !qaTag) {
      const action = document.createElement('button');
      action.className = 'button small sync-top-action';
      action.dataset.action = syncConflict ? 'sync-open' : 'sync-switch';
      action.textContent = syncConflict ? 'Review sync' : 'Save & switch device';
      action.disabled = !syncConflict && (!syncToken || !!syncInFlight || crossTabBlocked);
      document.querySelector('.top-actions').prepend(action);
    }
    updateSyncStatus();
  }
  function heading(title, subtitle, action) {
    return '<div class="page-heading"><div><div class="eyebrow">Your AMC 8 journey</div><h1>' + h(title) + '</h1>' + (subtitle ? '<p>' + h(subtitle) + '</p>' : '') + '</div>' + (action || '') + '</div>';
  }
  function stat(label, value, detail) {
    return '<div class="card stat"><div class="stat-label">' + h(label) + '</div><div class="stat-number">' + h(value) + '</div><div class="stat-detail">' + h(detail) + '</div></div>';
  }
  function topicBars(stats, field) {
    return topics.map((topic, i) => {
      const t = stats.find(x => x.topic === topic) || {};
      const evidence = Number(t.uniqueAttempted != null ? t.uniqueAttempted : t.total) || 0;
      const accuracy = evidence ? t[field || 'accuracy'] : null;
      return '<div class="topic-row"><div class="topic-name"><span class="topic-icon">' + topicSymbols[topic] + '</span><span>' + h(topic) + '</span></div><div class="bar ' + (i === 2 ? 'purple' : i === 3 ? 'green' : '') + '" aria-hidden="true"><span style="width:' + Math.round((accuracy || 0) * 100) + '%"></span></div><span class="topic-score">' + (accuracy == null ? 'Not yet' : percent(accuracy)) + '</span></div>';
    }).join('');
  }
  function empty(title, description, button) {
    return '<div class="empty"><div class="empty-icon">' + icon('chart') + '</div><h3>' + h(title) + '</h3><p>' + h(description) + '</p>' + (button || '') + '</div>';
  }
  function guessValue(session, id) {
    const value = session && session.guesses && session.guesses[id];
    return typeof value === 'boolean' ? value : null;
  }
  function questionTimeText(seconds) { return seconds == null ? 'Not recorded' : duration(seconds); }
  function guessSummary(metrics) {
    const known = metrics.guessedCount + metrics.notGuessedCount;
    return known ? metrics.guessedCount + ' / ' + known : '—';
  }
  function learningMetrics(metrics, title) {
    const known = metrics.guessedCount + metrics.notGuessedCount;
    return '<section class="card section-gap learning-metrics"><div class="card-header"><div><h2>' + h(title) + '</h2><p class="muted small">Reported guesses and active time on questions · scores still count every correct answer</p></div></div><div class="metrics-grid">' +
      '<div><span class="metric-label">Guessed answers</span><strong>' + guessSummary(metrics) + '</strong><span class="metric-detail">' + (known ? 'Of answers with a recorded guess status' : 'No guess status recorded yet') + '</span></div>' +
      '<div><span class="metric-label">Correct guesses</span><strong>' + (known ? metrics.guessedCorrect : '—') + '</strong><span class="metric-detail">' + (known ? metrics.notGuessedCorrect + ' correct without guessing' : 'Earlier answers stay unlabelled') + '</span></div>' +
      '<div><span class="metric-label">Average time per question</span><strong>' + (metrics.averageQuestionSeconds == null ? '—' : duration(metrics.averageQuestionSeconds)) + '</strong><span class="metric-detail">' + metrics.timedQuestionCount + ' recorded question attempts</span></div>' +
      '<div><span class="metric-label">Active question time</span><strong>' + (metrics.timedQuestionCount ? duration(metrics.totalQuestionSeconds) : '—') + '</strong><span class="metric-detail">Time from repeated visits is added together</span></div></div>' +
      '<p class="muted small metrics-note">Question time pauses while a question is loading, the tab is hidden, or you leave the session. ' + (metrics.unknownGuessCount ? metrics.unknownGuessCount + ' answered ' + (metrics.unknownGuessCount === 1 ? 'question has' : 'questions have') + ' no recorded guess status. ' : '') + 'Missing historical measurements are not counted as zero.</p></section>';
  }
  function sessionDate(session) { return session.submittedAt || session.endedAt || session.startedAt; }
  function archivedSessions() {
    return state.sessions.slice().sort((a, b) => Date.parse(sessionDate(b)) - Date.parse(sessionDate(a)));
  }
  function recordedQuestionIds(session) {
    if (session.submittedAt) return new Set(session.questionIds);
    const flags = new Set(session.flags || []);
    return new Set(session.questionIds.filter((id, i) => letters.includes(session.answers?.[id]) || Object.prototype.hasOwnProperty.call(session.questionSeconds || {}, id) || flags.has(id) || i === session.currentIndex));
  }
  function exposedQuestionIds() {
    const seen = new Set();
    state.sessions.forEach(session => recordedQuestionIds(session).forEach(id => seen.add(id)));
    return seen;
  }
  function endedHistory(sessions) {
    return sessions.length ? '<section class="card section-gap"><div class="card-header"><div><h2>Ended early · saved work</h2><p class="muted small">Partial answers and study time are kept for review. These sessions do not count as completed tests or change practice recommendations.</p></div></div>' + recentTable(sessions) + '</section>' : '';
  }
  function recentTable(sessions) {
    if (!sessions.length) return empty('Your first result starts here', 'Take the placement test to find a useful starting point for practice.', '<a class="button subtle" href="#placement">View placement test</a>');
    return '<div class="table-wrap"><table><thead><tr><th>Session</th><th>Outcome</th><th>Guessed</th><th>Avg. / question</th><th>Session time</th><th><span class="sr-only">Review</span></th></tr></thead><tbody>' + sessions.map(s => {
      const score = s.score || E.scoreSession(bank, s);
      const ended = !!s.endedAt && !s.submittedAt;
      const outcome = ended ? '<span class="pill amber">Ended early</span><span class="date-small">' + (score.total - score.unanswered) + ' answers saved · Not scored</span>' : '<strong>' + score.correct + '</strong> / ' + score.total;
      return '<tr><td><span class="table-primary">' + h(s.label) + '</span><span class="date-small">' + displayDate(sessionDate(s), true) + '</span></td><td>' + outcome + '</td><td class="nowrap">' + guessSummary(score) + '<span class="date-small">' + (ended ? 'Saved guess marks' : score.guessedCount + score.notGuessedCount ? score.guessedCorrect + ' correct guesses' : 'Not recorded') + '</span></td><td class="nowrap muted">' + questionTimeText(score.averageQuestionSeconds) + '</td><td class="nowrap muted">' + duration(s.durationSeconds) + '</td><td class="table-action"><a class="button ghost small" href="#review/' + encodeURIComponent(s.id) + '">' + (ended ? 'Review saved work' : 'Review') + '</a></td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function renderHome() {
    const stats = getStats();
    const practiceStats = E.summarize(practiceBank, state);
    const days = dayCount();
    const name = state.profile.name;
    const phase = Math.max(0, Math.min(3, Math.floor((31 - days) / 7)));
    const phases = [['Find your starting point', 'Take the placement test and review each missed problem.'], ['Build your foundations', 'Work on weak topics and revisit mistakes after a short break.'], ['Connect your ideas', 'Mix topics and practice choosing efficient approaches.'], ['Get ready for test day', 'Try the reserved recent papers, then keep practice light.']];
    const primary = state.activeSession ? '<button class="button primary" data-action="resume-session">Continue your session</button>' : stats.placementComplete ? '<a class="button primary" href="#daily">Open today’s practice</a>' : '<a class="button primary" href="#placement">Take your placement test</a>';
    const introTitle = stats.placementComplete ? 'A fresh set, shaped by your progress.' : 'Let’s find your starting point.';
    const intro = stats.placementComplete ? 'Your daily set combines half GPT-generated problems and half AMC 10 questions in your target range, with attention to weaker topics and spaced review.' : 'Start with a complete AMC 8 paper. Then practice with an equal mix of GPT-generated and AMC 10 questions, or try a complete GPT-generated mock test.';
    const content = heading('Welcome back, ' + name + '.', 'A focused place to prepare, practice, and understand your progress.') + '<div class="hero-grid"><section class="card hero"><span class="pill blue">' + (stats.placementComplete ? 'Your next step' : 'Start with the placement test') + '</span><h2>' + introTitle + '</h2><p>' + intro + '</p><div class="button-row">' + primary + '<a class="button ghost" href="#library">Explore mixed practice</a><a class="button ghost" href="#mocks">GPT mock tests</a></div></section><aside class="card countdown"><div class="eyebrow">Your target date</div><div class="number">' + days + '</div><div class="unit">days to go</div><p class="date">' + icon('calendar') + ' ' + displayDate(state.profile.contestDate, true) + '</p></aside></div>' + practiceTargetNotice() + '<div class="stat-grid">' + stat('Complete AMC 8 papers', years.length, amc8Bank.length + ' questions in original sets') + stat('Practice questions', practiceBank.length, gptBank.length + ' GPT-generated + ' + amc10Bank.length + ' AMC 10') + stat('Practice first attempts', practiceStats.uniqueAttempted ? percent(practiceStats.firstAttemptAccuracy) : '—', practiceStats.uniqueAttempted + ' unique practice questions completed') + stat('Study days', stats.studyDays, stats.streak ? stats.streak + '-day current streak' : 'A new day is a new chance') + '</div><div class="grid-2"><section class="card"><div class="card-header"><div><h2>Your topic picture</h2><p class="muted small">First attempts across completed study work</p></div><a class="button ghost small" href="#progress">View progress</a></div>' + topicBars(stats.topicStats) + (!stats.uniqueAttempted ? '<div class="hint section-gap">Complete the placement test to fill in this picture. A few questions give a starting signal, not a final judgment of ability.</div>' : '<p class="muted small section-gap">Real AMC 8, GPT-generated, and AMC 10 results guide practice. The Progress page distinguishes the test types and sources.</p>') + '</section><section class="card"><div class="card-header"><div><h2>Recent sessions</h2><p class="muted small">See what changed and what to revisit</p></div></div>' + recentTable(archivedSessions().slice(0, 3)) + '</section></div><section class="card section-gap"><div class="card-header"><div><h2>Your month of practice</h2><p class="muted small">A flexible plan for the weeks ahead</p></div><span class="pill purple">One step at a time</span></div><div class="step-list">' + phases.map((item, i) => '<div class="week-card' + (phase === i ? ' current' : '') + '"><div class="week-label">WEEK ' + (i + 1) + '</div><h3>' + item[0] + '</h3><p>' + item[1] + '</p></div>').join('') + '</div></section>';
    shell(content, 'home');
  }
  function renderPlacement() {
    const previous = state.sessions.filter(s => s.kind === 'placement' && s.submittedAt).slice(-1)[0];
    const ended = archivedSessions().filter(s => s.kind === 'placement' && s.endedAt && !s.submittedAt);
    const content = heading('Your placement mock test', 'A complete AMC 8 paper gives a useful first snapshot.') + '<div class="placement-layout"><section class="card"><span class="pill blue">2024 AMC 8 · Complete paper</span><h2 class="section-gap">Find what feels comfortable.<br>Discover what to work on next.</h2><p class="muted">The placement uses the complete 2024 AMC 8 paper: all 25 questions in their original order. The 2025 and 2026 papers remain available as fresh full-length tests later.</p><div class="feature-strip"><div class="feature-item"><strong>25</strong><span>real questions</span></div><div class="feature-item"><strong>40 min</strong><span>active study time</span></div><div class="feature-item"><strong>A–E</strong><span>multiple choice</span></div></div><div class="button-row"><button class="button primary" data-action="start-placement">' + (previous ? 'Take placement again' : 'Start placement test') + '</button>' + (previous ? '<a href="#review/' + encodeURIComponent(previous.id) + '" class="button">Review previous result</a>' : '') + '</div>' + (previous ? '<p class="muted small section-gap">The placement now uses the full 2024 paper. Your earlier results stay saved. Choose a different full paper for a fresh timed check.</p>' : '<p class="muted small section-gap">Have scratch paper and a pencil ready. Begin when you have a quiet 40 minutes.</p>') + '</section><section class="card"><h2>How the test works</h2><ul class="list-clean rules"><li><span class="check">✓</span><span>One complete paper, with the original question order and answer choices.</span></li><li><span class="check">✓</span><span>Use scratch paper. Work without a calculator or outside help.</span></li><li><span class="check">✓</span><span>Move between questions and flag any you want to revisit.</span></li><li><span class="check">✓</span><span>Answers stay hidden until you submit or end the session. Only submitted tests receive a score.</span></li><li><span class="check">✓</span><span>All timers pause when you leave the session, switch tabs, or click Pause. Choose Continue or Resume when you are ready.</span></li></ul><div class="hint section-gap">The score guides practice. It is not an official AMC score, percentile, or calibrated ability estimate.</div></section></div><section class="card section-gap"><h2>What happens next?</h2><div class="grid-3"><div><span class="pill blue">Review</span><h3 class="section-gap">Understand your answers</h3><p class="muted small">See correct, incorrect, and unanswered questions, then open the worked solutions when you are ready.</p></div><div><span class="pill purple">Focus</span><h3 class="section-gap">Choose useful next steps</h3><p class="muted small">Your results recommend a target range. Follow that recommendation or choose your own range in Settings.</p></div><div><span class="pill green">Revisit</span><h3 class="section-gap">Make learning stick</h3><p class="muted small">Mixed practice revisits mistakes and guesses after a gap. Real AMC 8 questions remain in full test sets.</p></div></div></section>';
    shell(content + endedHistory(ended), 'placement');
  }
  function getTodayPlan() { return E.buildDailyPlan(bank, state, localDay()); }
  function renderDaily() {
    const stats = getStats();
    const plan = getTodayPlan();
    const finished = state.sessions.filter(s => s.kind === 'daily' && s.submittedAt && s.date === localDay()).slice(-1)[0];
    const selected = plan.questionIds.map(id => byId.get(id)).filter(Boolean);
    const counts = topics.map(topic => ({ topic, count: selected.filter(q => q.topic === topic).length })).filter(x => x.count);
    const legacy = selected.some(E.isAmc8) || (selected.length > 0 && selected.filter(E.isGpt).length !== selected.filter(E.isAmc10).length);
    const savedOutsideTarget = selected.some(q => !E.questionInPracticeTarget(q, currentPracticeTarget()));
    const content = heading('Today’s practice', displayDate(localDay(), true) + ' · A set chosen from your own results.') + practiceTargetNotice() + (savedOutsideTarget ? '<div class="notice"><p>This started set keeps its original questions. Your current target applies to new practice sets.</p></div>' : '') + (legacy ? '<div class="notice"><p>Your earlier started set is preserved. New sets use half GPT-generated problems and half AMC 10 questions.</p></div>' : '') + (!stats.placementComplete ? '<div class="notice"><p><strong>A placement test helps personalize this set.</strong> You can also start gently with today’s practice.</p><a class="button small" href="#placement">Placement test</a></div>' : '') + '<div class="grid-2"><section class="card"><span class="pill ' + (finished ? 'green' : 'blue') + '">' + (finished ? 'Today’s set completed' : 'Ready when you are') + '</span><h2 class="section-gap">' + (finished ? 'Good work showing up today.' : selected.length + ' questions, selected for you.') + '</h2><p class="practice-source-mix">' + h(sourceMixText(selected)) + '</p><p class="muted">' + h(finished ? 'Review today’s answers and write down one idea to remember. A new set will be ready on the next day you open the studio.' : plan.summary || 'New questions and spaced review from both sources, with attention to weaker topics.') + '</p><div class="topic-chips">' + counts.map(x => '<span class="pill">' + h(x.topic) + ' · ' + x.count + '</span>').join('') + '</div><div class="button-row">' + (finished ? '<a class="button primary" href="#review/' + encodeURIComponent(finished.id) + '">Review today’s practice</a><a class="button" href="#library">Choose more practice</a>' : '<button class="button primary" data-action="start-daily"' + (!selected.length ? ' disabled' : '') + '>Begin today’s practice</button>') + '</div><p class="muted small section-gap">Daily practice is untimed. Answers, guess marks, and active time are saved as you go. Feedback appears when you finish or end the session.</p></section><section class="card"><h2>How your practice adapts</h2><ul class="list-clean rules"><li><span class="check">✓</span><span><strong>Equal mix:</strong> Half GPT-generated practice and half real AMC 10 questions.</span></li><li><span class="check">✓</span><span><strong>Focus:</strong> More attention to weaker topics in your selected target range.</span></li><li><span class="check">✓</span><span><strong>Review:</strong> Missed or guessed answers return for review. A correct guess earns its point but does not establish confident mastery.</span></li><li><span class="check">✓</span><span><strong>Explore:</strong> Include fresh questions and readiness-based stretch challenges.</span></li></ul><div class="hint section-gap">Both sources follow your target range. A started set stays fixed; new sets use your latest results. Real AMC 8 papers remain complete tests. GPT-generated problems also appear in their full mock tests.</div></section></div><section class="card section-gap"><div class="card-header"><div><h2>Inside today’s set</h2><p class="muted small">' + h(sourceMixText(selected)) + '</p></div><span class="pill">' + selected.length + ' questions</span></div><div class="table-wrap"><table><thead><tr><th>Question</th><th>Source</th><th>Topic</th><th>Why it is included</th></tr></thead><tbody>' + selected.map(q => '<tr><td class="table-primary">' + h(qLabel(q)) + '</td><td>' + sourceBadge(q) + '</td><td>' + h(q.topic) + '</td><td class="muted small">' + h(plan.reasons && plan.reasons[q.id] || 'New practice') + '</td></tr>').join('') + '</tbody></table></div></section>';
    shell(content, 'daily');
  }
  function latestByQuestion() {
    const result = new Map();
    state.sessions.filter(s => s.submittedAt).slice().sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt)).forEach(s => {
      s.questionIds.forEach(id => result.set(id, { correct: s.answers[id] === byId.get(id)?.answer, answer: s.answers[id], session: s }));
    });
    return result;
  }
  function paperResourceLinks(year) {
    const paper = amc8Bank.find(q => q.year === Number(year));
    if (!paper) return '';
    const base = 'https://live.poshenloh.com/past-contests/amc8/' + Number(year);
    const pdf = '<a href="' + h(paper.pdfUrl) + '" target="_blank" rel="noopener noreferrer">Problems PDF</a>';
    if (state.activeSession) return pdf + '<span class="muted">Answer keys available after you submit or end the session</span>';
    return pdf + '<a href="' + base + '/answers" target="_blank" rel="noopener noreferrer">Answer key</a><a href="' + base + '/solutions" target="_blank" rel="noopener noreferrer">Worked solutions</a>';
  }
  function renderPapers() {
    const seen = exposedQuestionIds();
    const complete = state.sessions.filter(s => s.submittedAt && isFullAmc8Session(s));
    const content = heading('AMC 8 full tests', years.length + ' complete past papers · 25 questions each, in their original order.') + '<div class="archive-bar"><div><h3>Choose a full paper</h3><p>25 questions · 40 minutes · one point per correct answer</p></div><div class="archive-tools"><div class="archive-actions"><label class="sr-only" for="full-year">Contest year</label><select id="full-year" aria-label="Contest year" class="filter-input">' + years.map(y => '<option value="' + y + '"' + (y === 2024 ? ' selected' : '') + '>' + y + '</option>').join('') + '</select><button class="button primary" data-action="start-year">Start full paper</button></div><div id="paper-resources" class="paper-resource-links">' + paperResourceLinks(2024) + '</div></div></div><div class="notice"><p><strong>Start with the 2024 paper for placement.</strong> Its results help guide the mixed daily practice. You can review every completed test and its worked solutions.</p><a class="button small" href="#placement">Placement details</a></div><section class="card"><div class="card-header"><div><h2>Your complete test archive</h2><p class="muted small">2011–2020 and 2022–2026 · No AMC 8 was held in 2021.</p></div><span class="pill blue">' + amc8Bank.length + ' original questions</span></div><div class="library-grid">' + years.map(year => {
      const questions = amc8Bank.filter(q => q.year === year);
      const exposure = questions.filter(q => seen.has(q.id)).length;
      const previous = complete.filter(s => byId.get(s.questionIds[0]).year === year).slice(-1)[0];
      const score = previous ? E.scoreSession(bank, previous) : null;
      const reserved = state.profile.reserveRecent && year >= 2025 && dayCount() > 7;
      return '<article class="problem-card"><div class="problem-top"><span class="problem-title">' + year + ' AMC 8</span><span class="pill ' + (score ? 'green' : reserved ? 'purple' : '') + '">' + (score ? 'Completed' : reserved ? 'Save for later' : exposure ? 'Partly seen' : 'Fresh paper') + '</span></div><div class="problem-meta"><span class="pill">25 questions</span><span class="pill">40 minutes</span></div><p>' + (score ? 'Latest full-paper result: ' + score.correct + ' / 25.' : exposure ? exposure + ' questions appeared in earlier study work.' : 'All questions are unattempted in this study history.') + '</p><div class="button-row"><button class="button small" data-action="start-year" data-year="' + year + '">' + (score ? 'Retake full paper' : 'Start full paper') + '</button>' + (previous ? '<a class="button ghost small" href="#review/' + encodeURIComponent(previous.id) + '">Review result</a>' : '') + '</div><div class="paper-resource-links">' + paperResourceLinks(year) + '</div></article>';
    }).join('') + '</div></section>';
    shell(content, 'papers');
    document.getElementById('full-year').addEventListener('change', event => { document.getElementById('paper-resources').innerHTML = paperResourceLinks(Number(event.target.value)); });
  }
  function renderMocks() {
    const seen = exposedQuestionIds();
    const complete = state.sessions.filter(s => s.submittedAt && isFullGptSession(s));
    const content = heading('GPT-generated mock tests', mockPapers.length + ' complete practice tests · 25 questions each · 40 minutes of active study time.', '<a class="button" href="#papers">Real AMC 8 full tests</a>') +
      '<div class="notice generated-notice"><div><span class="pill gpt-badge">GPT-generated</span><h2>New questions, familiar mathematical patterns</h2><p>These newly written, unofficial AMC 8-style tests follow the topics and problem patterns of the 15 reviewed past papers. They are also part of the practice bank. A question you have practiced is marked as seen here.</p><p class="small">Scores are practice feedback. Difficulty has not been calibrated against official AMC 8 scores. Answers and worked solutions appear after you submit or end the session.</p></div></div><section class="card"><div class="card-header"><div><h2>Choose a complete mock test</h2><p class="muted small">Every test keeps its full 25-question order. Home, Pause, and switching tabs stop all timers.</p></div><span class="pill gpt-badge">' + gptBank.length + ' GPT-generated problems</span></div><div class="library-grid">' + mockPapers.map(mock => {
        const questions = gptBank.filter(q => q.mockNumber === mock.mockNumber);
        const exposure = questions.filter(q => seen.has(q.id)).length;
        const previous = complete.filter(s => byId.get(s.questionIds[0]).mockNumber === mock.mockNumber).slice(-1)[0];
        const score = previous ? E.scoreSession(bank, previous) : null;
        return '<article class="problem-card generated-mock-card"><div class="problem-top"><h3 class="problem-title">Mock ' + String(mock.mockNumber).padStart(2, '0') + '</h3><span class="pill gpt-badge">GPT-generated</span></div><div class="problem-meta"><span class="pill">25 questions</span><span class="pill">40 minutes</span><span class="pill ' + (score ? 'green' : exposure ? 'amber' : '') + '">' + (score ? 'Completed' : exposure ? 'Partly seen' : 'Fresh mock') + '</span></div><p>' + (score ? 'Latest mock practice result: ' + score.correct + ' / 25.' : exposure ? exposure + ' questions have appeared in your previous practice.' : 'All 25 questions are new to your saved study history.') + '</p><p class="muted small">Previously practiced: ' + exposure + ' of 25.</p><p class="muted small">Topic pattern: ' + h(mock.patternYear) + ' AMC 8.</p><div class="button-row"><button class="button small primary" data-action="start-mock" data-mock="' + mock.mockNumber + '">' + (score ? 'Retake mock test' : 'Start mock test') + '</button>' + (previous ? '<a class="button ghost small" href="#review/' + encodeURIComponent(previous.id) + '">Review result</a>' : '') + '</div></article>';
      }).join('') + '</div></section>';
    shell(content, 'mocks');
  }
  function practiceStartCards() {
    const target = currentPracticeTarget();
    const allowed = eligiblePracticeQuestions(target);
    const regular = allowed.filter(q => E.isGpt(q) || tierOf(q) !== 'stretch');
    const stretch = allowed.filter(isStretchQuestion);
    const hasStretch = target.id === 'amc8-20-25' && sourceBalanced(stretch);
    const regularCard = '<section class="card"><span class="pill blue">Half GPT-generated · half AMC 10</span><h2 class="section-gap">Practice your target range</h2><p class="muted small">Choose a topic or try a mix from ' + h(practiceRangeText(target)) + '. Each new set uses equal numbers from the two sources, selected using your recent results and review needs.</p><div class="practice-controls"><label class="field">Set size<select id="practice-count">' + [6, 10, 16, 20].map(n => '<option value="' + n + '"' + (n === 10 ? ' selected' : '') + '>' + n + ' questions · ' + n/2 + ' + ' + n/2 + '</option>').join('') + '</select></label><label class="field practice-topic">Topic<select id="practice-topic">' + practiceOptions('') + '</select></label></div><div class="button-row"><button class="button primary" data-action="start-practice-set"' + (!sourceBalanced(regular) ? ' disabled' : '') + '>Start mixed practice</button><span class="muted small">Untimed · feedback at the end</span></div><p class="muted small section-gap">A narrow topic may produce a smaller balanced set. If either source has no matching question, choose another topic or target.</p></section>';
    const stretchCard = hasStretch ? '<section class="card stretch-card"><span class="pill purple">An optional challenge · equal source mix</span><h2 class="section-gap">Stretch practice</h2><p class="muted small">Pair GPT-generated mock questions #21–25 with real AMC 10 questions #16–18. Leave time to draw a diagram or organize cases before checking a solution.</p><div class="practice-controls"><label class="field">Set size<select id="stretch-count">' + [4, 6, 8].map(n => '<option value="' + n + '">' + n + ' questions · ' + n/2 + ' + ' + n/2 + '</option>').join('') + '</select></label><label class="field practice-topic">Topic<select id="stretch-topic">' + practiceOptions('') + '</select></label></div><div class="button-row"><button class="button primary" data-action="start-stretch-set">Start stretch practice</button><button class="button ghost" data-action="browse-stretch">Browse stretch questions</button></div></section>' : '<section class="card stretch-card"><span class="pill purple">For another day</span><h2 class="section-gap">Stretch practice</h2><p class="muted small">Mixed stretch practice belongs to the AMC 8 #20–25 target. Your current range focuses on the reasoning you are working on now.</p><p class="muted small">You can choose another target in Settings when you are ready.</p><div class="button-row"><button class="button" data-action="start-stretch-set" disabled>Outside my current target</button><a class="button ghost" href="#settings">View target settings</a></div></section>';
    return '<div class="grid-2 practice-start-grid">' + regularCard + stretchCard + '</div>';
  }
  function renderLibrary() {
    const seen = latestByQuestion();
    const f = ui.filters;
    const target = currentPracticeTarget();
    const allowed = eligiblePracticeQuestions(target);
    if (f.tier === 'stretch' && target.id !== 'amc8-20-25') f.tier = '';
    const search = f.search.trim().toLowerCase();
    const matches = allowed.filter(q => (!f.source || (f.source === 'gpt' ? E.isGpt(q) : E.isAmc10(q))) && (!f.year || (E.isAmc10(q) && String(q.year) === f.year)) && (!f.topic || q.topic === f.topic) && (!f.tier || isStretchQuestion(q)) && (!f.status || (f.status === 'unseen' ? !seen.has(q.id) : f.status === 'review' ? seen.has(q.id) && (!seen.get(q.id).correct || seen.get(q.id).session.guesses?.[q.id] === true) : seen.has(q.id) && seen.get(q.id).correct)) && (!search || (qLabel(q) + ' ' + q.topic + ' ' + (q.tags || []).join(' ')).toLowerCase().includes(search)));
    const generated = matches.filter(E.isGpt).sort((a, b) => a.mockNumber - b.mockNumber || a.number - b.number);
    const real = matches.filter(E.isAmc10).sort((a, b) => b.year - a.year || String(a.exam).localeCompare(String(b.exam)) || a.number - b.number);
    const filtered = [];
    for (let i = 0; i < Math.max(generated.length, real.length); i++) { if (generated[i]) filtered.push(generated[i]); if (real[i]) filtered.push(real[i]); }
    const pageSize = 24;
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    ui.libraryPage = Math.min(pages, Math.max(1, ui.libraryPage));
    const shown = filtered.slice((ui.libraryPage - 1) * pageSize, ui.libraryPage * pageSize);
    const content = heading('Practice bank', gptBank.length + ' GPT-generated problems + ' + amc10Bank.length + ' real AMC 10 questions · New practice sets use an equal mix.') + practiceTargetNotice() + practiceStartCards() + '<section class="card section-gap" id="practice-browser"><div class="card-header"><div><h2>Choose a problem to practice</h2><p class="muted small">Start a practice pair: your chosen problem and one question from the other source in the same topic and target range.</p></div><a class="button ghost small" href="#mocks">GPT mock tests</a></div><div class="filters mixed-library-filters"><label class="field">Search<input id="library-search" aria-label="Search" placeholder="Mock, year, topic, or question number" value="' + h(f.search) + '" autocomplete="off"></label><label class="field">Source<select id="library-source" aria-label="Source"><option value="">Both sources</option><option value="gpt"' + (f.source === 'gpt' ? ' selected' : '') + '>GPT-generated</option><option value="amc10"' + (f.source === 'amc10' ? ' selected' : '') + '>Real AMC 10</option></select></label><label class="field">AMC 10 year<select id="library-year" aria-label="AMC 10 year"><option value="">Any year / source</option>' + practiceYears.map(y => '<option value="' + y + '"' + (f.year === String(y) ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></label><label class="field">Topic<select id="library-topic" aria-label="Topic">' + practiceOptions(f.topic) + '</select></label><label class="field">Practice level<select id="library-tier" aria-label="Practice level"><option value="">All in my target</option>' + (target.id === 'amc8-20-25' ? '<option value="stretch"' + (f.tier === 'stretch' ? ' selected' : '') + '>Stretch</option>' : '') + '</select></label><label class="field">Progress<select id="library-status" aria-label="Progress"><option value="">All questions</option><option value="unseen"' + (f.status === 'unseen' ? ' selected' : '') + '>Not attempted</option><option value="review"' + (f.status === 'review' ? ' selected' : '') + '>Needs review</option><option value="correct"' + (f.status === 'correct' ? ' selected' : '') + '>Last answer correct</option></select></label></div><div class="library-toolbar"><span><strong>' + filtered.length + '</strong> matching questions · ' + (filtered.length ? ((ui.libraryPage - 1) * pageSize + 1) + '–' + Math.min(ui.libraryPage * pageSize, filtered.length) : '0') + ' shown</span><span>Sources are labeled on every problem</span></div><div class="library-grid">' + shown.map(q => {
      const previous = seen.get(q.id);
      const guessed = previous?.session.guesses?.[q.id] === true;
      const status = !previous ? '<span class="pill">New</span>' : previous.correct && !guessed ? '<span class="pill green">Correct</span>' : '<span class="pill amber">' + (guessed ? 'Guessed · review' : 'Review') + '</span>';
      const tier = f.tier === 'stretch' || (E.isAmc10(q) && tierOf(q) === 'stretch') ? 'stretch' : 'all';
      return '<article class="problem-card"><div class="problem-top"><span class="problem-title">' + h(qLabel(q)) + '</span>' + status + '</div><div class="problem-meta">' + sourceBadge(q) + '<span class="pill">' + h(q.topic) + '</span>' + (tier === 'stretch' ? '<span class="pill purple">Stretch</span>' : '') + '</div><p>' + h((q.tags || []).slice(0, 3).join(' · ') || 'Practice your target skills') + '</p><button class="button small" data-action="practice-question" data-id="' + h(q.id) + '" data-practice-tier="' + tier + '">Practice pair</button></article>';
    }).join('') + '</div>' + (!shown.length ? empty('No questions match these filters', 'Try another source, year, or topic, or clear a filter.') : '') + '<div class="pagination"><button class="button small" data-action="library-prev"' + (ui.libraryPage === 1 ? ' disabled' : '') + '>Previous</button><span>Page ' + ui.libraryPage + ' of ' + pages + '</span><button class="button small" data-action="library-next"' + (ui.libraryPage === pages ? ' disabled' : '') + '>Next</button></div></section><div class="hint section-gap">GPT-generated questions are newly written AMC 8-style practice. Real AMC 10 questions retain their original contest identifiers and diagrams. Target ranges are approximate learning guides. A narrow selection can produce a smaller balanced set; both sources stay within the selected target and topic.</div>';
    shell(content, 'library');
    bindLibraryFilters();
  }
  function bindLibraryFilters() {
    for (const key of ['source', 'year', 'topic', 'tier', 'status']) document.getElementById('library-' + key).addEventListener('change', event => { ui.filters[key] = event.target.value; if (key === 'source' && event.target.value === 'gpt') ui.filters.year = ''; if (key === 'year' && event.target.value) ui.filters.source = 'amc10'; ui.libraryPage = 1; renderLibrary(); });
    let debounce;
    document.getElementById('library-search').addEventListener('input', event => {
      const input = event.target;
      ui.filters.search = input.value;
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const at = input.selectionStart;
        ui.libraryPage = 1;
        renderLibrary();
        const el = document.getElementById('library-search');
        el.focus();
        el.setSelectionRange(at, at);
      }, 220);
    });
  }
  function renderProgress() {
    const stats = getStats();
    const practice = E.summarize(practiceBank, state);
    const generatedStats = E.summarize(gptBank, state);
    const amc10Stats = E.summarize(amc10Bank, state);
    const history = archivedSessions().filter(s => s.submittedAt);
    const ended = archivedSessions().filter(s => s.endedAt && !s.submittedAt);
    const fullPapers = history.filter(isFullAmc8Session);
    const mocks = history.filter(isFullGptSession);
    const practiceSessions = history.filter(s => !mocks.includes(s) && s.questionIds.length && s.questionIds.every(id => E.isAmc10(byId.get(id)) || E.isGpt(byId.get(id))));
    const earlierSessions = history.filter(s => !fullPapers.includes(s) && !mocks.includes(s) && !practiceSessions.includes(s));
    const bestPaper = fullPapers.length ? Math.max(...fullPapers.map(s => E.scoreSession(bank, s).correct)) + ' / 25' : '—';
    const content = heading('Your progress, in perspective', 'Real AMC 8 papers, GPT-generated mock tests, and mixed practice are tracked separately.', '<button class="button" data-action="export">' + icon('download') + 'Export progress</button>') + '<div class="stat-grid">' + stat('GPT-generated questions attempted', generatedStats.uniqueAttempted, percent(generatedStats.firstAttemptAccuracy) + ' first-attempt accuracy') + stat('AMC 10 questions attempted', amc10Stats.uniqueAttempted, percent(amc10Stats.firstAttemptAccuracy) + ' first-attempt accuracy') + stat('Real AMC 8 tests completed', fullPapers.length, '25 questions in original order') + stat('Best full AMC 8 result', bestPaper, stats.studyDays + ' study days across all work') + '</div>' + learningMetrics(stats, 'Answer confidence & time') + '<div class="grid-2 section-gap"><section class="card"><h2>Practice: first attempts by topic</h2><p class="muted small">GPT-generated and AMC 10 questions together</p>' + topicBars(practice.topicStats, 'firstAttemptAccuracy') + '<div class="hint section-gap">One first attempt per question. Repeated correct answers do not raise this measure.</div></section><section class="card"><h2>Practice: latest answers by topic</h2><p class="muted small">See how practice and review are helping</p>' + topicBars(practice.topicStats, 'currentAccuracy') + '<div class="hint section-gap">Practice and generated mock scores are learning feedback. They are not official contest scores or calibrated predictions.</div></section></div><section class="card section-gap"><div class="card-header"><div><h2>Real AMC 8 full-test results</h2><p class="muted small">Complete past papers and placement · scored out of 25</p></div><a class="button ghost small" href="#papers">Choose a full paper</a></div>' + (fullPapers.length ? recentTable(fullPapers) : empty('Your first full-paper result will appear here', 'Start with the complete paper used for placement.', '<a class="button subtle" href="#placement">View placement test</a>')) + '</section><section class="card section-gap"><div class="card-header"><div><h2>GPT-generated mock results</h2><p class="muted small">Full mock practice scores · 25 newly written questions each</p></div><a class="button ghost small" href="#mocks">Choose a mock test</a></div>' + (mocks.length ? recentTable(mocks) : empty('Your first generated mock result will appear here', 'Try one of the 15 full GPT-generated practice tests.', '<a class="button subtle" href="#mocks">View mock tests</a>')) + '</section><section class="card section-gap"><div class="card-header"><div><h2>Practice history</h2><p class="muted small">Daily sets, practice pairs, topic sets, and stretch · new sets use half of each source</p></div><span class="pill">' + practiceSessions.length + ' sessions</span></div>' + (practiceSessions.length ? recentTable(practiceSessions) : empty('Ready for your first mixed practice set', 'Choose your target range or open today’s adaptive practice.', '<a class="button subtle" href="#daily">Daily practice</a>')) + '</section>' + (earlierSessions.length ? '<section class="card section-gap"><div class="card-header"><div><h2>Earlier study history</h2><p class="muted small">Earlier saved questions and results remain available for review.</p></div></div>' + recentTable(earlierSessions) + '</section>' : '');
    shell(content + endedHistory(ended), 'progress');
  }
  function renderSettings() {
    const target = currentPracticeTarget();
    const targetOptions = '<option value="auto"' + ((state.profile.practiceTarget || 'auto') === 'auto' ? ' selected' : '') + '>Automatic · recommended for me</option>' + E.PRACTICE_TARGETS.map(item => '<option value="' + item.id + '"' + (state.profile.practiceTarget === item.id ? ' selected' : '') + '>' + h(item.label) + '</option>').join('');
    const targetControl = '<div class="practice-target-settings"><label class="field" for="practice-target">Target AMC 8 problem range<select name="practiceTarget" id="practice-target">' + targetOptions + '</select></label><div id="practice-target-preview" aria-live="polite">' + practiceTargetDetails(target) + '</div><p class="help">These ranges are approximate guides. Automatic starts from your placement and adjusts with practice. Your own choice stays fixed until you change it. Changes apply to new sets; an unfinished set keeps its questions.</p></div>';
    const content = heading('Make this space yours', 'Set the plan, keep a backup, and prepare the source papers for offline practice.') + '<div class="grid-2"><section class="card"><h2>Your study plan</h2><form id="settings-form" class="form-grid section-gap"><label class="field">Learner’s name<input name="name" value="' + h(state.profile.name) + '" maxlength="80" required></label><div class="field-row"><label class="field">Contest date<input name="contestDate" type="date" value="' + h(state.profile.contestDate) + '" required><span class="help">Official 2027 window: January 21–27. Choose Albert’s actual date.</span></label><label class="field">Daily question count<select name="dailyCount">' + [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24].map(n => '<option value="' + n + '"' + (E.balancedPracticeCount(state.profile.dailyCount, 10) === n ? ' selected' : '') + '>' + n + ' questions</option>').join('') + '</select><span class="help">New sets use equal numbers of GPT-generated and AMC 10 problems. Odd earlier preferences round to an even size; started sets stay unchanged.</span></label></div>' + targetControl + '<label class="checkbox"><input type="checkbox" name="reserveRecent"' + (state.profile.reserveRecent ? ' checked' : '') + '><span>Remind me to save the 2025 and 2026 full AMC 8 papers for the final week.</span></label><div><button type="submit" class="button primary">Save study plan</button></div></form></section><section class="card"><h2>Back up your progress</h2><p class="muted small">Scores, answers, guess marks, question times, notes, and the active session are stored in this browser. Connect private GitHub sync below to share progress across devices. Export a backup before clearing browser data.</p><div class="button-row"><button class="button primary" data-action="export">' + icon('download') + 'Export backup</button><label class="button inline-file">Import backup<input type="file" id="import-backup" accept="application/json,.json" aria-label="Import progress backup"></label></div><p id="import-status" class="status-line" role="status"></p><div class="divider"></div><h3>Start a fresh study history</h3><p class="muted small">This clears the progress saved in this browser. Download a backup first if you want to keep it.</p><button class="button danger small" data-action="reset-progress">Reset local progress</button></section></div><section class="card section-gap"><div class="card-header"><div><h2>Source papers & offline practice</h2><p class="muted small">Real AMC questions use their original source PDFs. GPT-generated questions and diagrams are included in the studio files and need no source-PDF download.</p></div><span class="pill blue" id="cache-count">Checking saved papers…</span></div><p class="muted small">An internet connection is needed the first time a paper is opened. The viewer then saves that paper in this browser for offline use. You can preload all ' + papers.length + ' AMC 8 and AMC 10 source papers now, or import the matching printable PDFs downloaded from the source archive.</p><div class="cache-list" id="cache-years">' + papers.map(p => '<span class="cache-year" data-cache-paper="' + h(p.paperId) + '">' + h(p.label) + '</span>').join('') + '</div><div class="button-row"><button class="button primary" data-action="cache-all"' + (cacheBusy ? ' disabled' : '') + '>' + icon('download') + 'Save all papers offline</button><label class="button inline-file">Import source PDFs<input type="file" id="import-pdfs" multiple accept="application/pdf,.pdf" aria-label="Import matching source PDFs"></label><button class="button ghost" data-action="clear-cache">Clear downloaded papers</button></div><p id="cache-status" class="status-line" role="status">' + (cacheBusy ? 'Saving papers…' : '') + '</p><div class="hint section-gap">The source archive is <a href="https://live.poshenloh.com/past-contests/amc8" target="_blank" rel="noopener noreferrer">LIVE by Po-Shen Loh</a>. This personal study tool is independent of MAA and LIVE. Your backup contains progress; downloaded papers remain in this browser’s separate offline cache.</div></section>';
    shell(content + syncSettingsCard(), 'settings');
    const syncForm = document.getElementById('github-sync-form');
    if (syncForm) syncForm.addEventListener('submit', connectSync);
    document.getElementById('settings-form').addEventListener('submit', event => {
      event.preventDefault();
      if (studyBlocked()) return toast('Resolve the progress notice before making changes.');
      const form = new FormData(event.target);
      const profile = { name: String(form.get('name') || '').trim(), contestDate: String(form.get('contestDate')), dailyCount: Number(form.get('dailyCount')), practiceTarget: String(form.get('practiceTarget') || 'auto'), reserveRecent: form.get('reserveRecent') === 'on' };
      const planChanged = profile.practiceTarget !== (state.profile.practiceTarget || 'auto') || profile.dailyCount !== state.profile.dailyCount;
      const startedDates = new Set([state.activeSession].concat(state.sessions).filter(s => s && s.kind === 'daily' && !s.endedAt).map(s => s.date));
      const dailyPlans = planChanged ? Object.fromEntries(Object.entries(state.dailyPlans || {}).filter(([date]) => startedDates.has(date))) : state.dailyPlans;
      const next = { ...state, profile, dailyPlans };
      const valid = E.validateImport(next, bank);
      if (!valid.ok) return toast(valid.errors.join(' '));
      pauseSession(false);
      readyQuestion = null;
      questionRenderToken++;
      stateGeneration++;
      state = valid.state;
      preparePausedSession(state.activeSession);
      if (planChanged) { ui.filters.tier = ''; ui.libraryPage = 1; }
      if (!saveState()) return renderSettings();
      renderSettings();
      toast('Your study plan has been saved.');
    });
    document.getElementById('practice-target').addEventListener('change', event => {
      const previewState = { ...state, profile: { ...state.profile, practiceTarget: event.target.value } };
      document.getElementById('practice-target-preview').innerHTML = practiceTargetDetails(E.resolvePracticeTarget(bank, previewState));
    });
    document.getElementById('import-backup').addEventListener('change', importBackup);
    if (studyBlocked()) {
      document.querySelectorAll('#settings-form input, #settings-form select, #settings-form button, #import-backup').forEach(el => { el.disabled = true; });
    }
    document.getElementById('import-pdfs').addEventListener('change', importPdfs);
    refreshCacheStatus();
  }
  function sourceFooter(q) {
    if (E.isGpt(q)) return '<div class="source-footer generated-source-footer"><strong>GPT-generated · AMC 8-style practice</strong><br>' + h(qLabel(q)) + ' · Newly written, unofficial practice. Worked solutions become available after you submit or end the session.</div>';
    return '<div class="source-footer">' + h(qLabel(q)) + ' · Problems © Mathematical Association of America.<br>Source: LIVE by Po-Shen Loh · <a href="' + h(q.pdfUrl) + '" target="_blank" rel="noopener noreferrer">Open source problem PDF</a></div>';
  }
  async function showQuestion(q, element) {
    if (!element) return;
    const active = element.id === 'active-question';
    const token = active ? ++questionRenderToken : 0;
    const sessionId = active && state.activeSession ? state.activeSession.id : null;
    if (active) { stopTimers(); readyQuestion = null; questionLoadFailed = false; updateQuestionTimer('Loading question…'); }
    element.innerHTML = '<div class="viewer-loading"><span class="loading-spinner" aria-hidden="true"></span>Loading ' + (E.isGpt(q) ? 'the GPT-generated problem' : 'the original question') + '…</div>';
    try {
      const renderer = E.isGpt(q) ? G : window.AMC8Viewer;
      if (!renderer || typeof renderer.render !== 'function') throw new Error('The question renderer is not available. Please reload the studio.');
      const result = await renderer.render(q, element);
      if (!element.isConnected || (active && token !== questionRenderToken)) return;
      if (!result || !result.ok) throw new Error(result && result.error || 'Please try loading the question again.');
      if (active && state.activeSession && state.activeSession.id === sessionId && state.activeSession.questionIds[state.activeSession.currentIndex] === q.id) {
        readyQuestion = { sessionId, id: q.id, element };
        syncQuestionTime();
        saveState();
      }
    } catch (error) {
      if (!element.isConnected || (active && token !== questionRenderToken)) return;
      element.innerHTML = '<div class="viewer-fallback"><h3>The question could not load.</h3><p>' + (E.isGpt(q) ? 'The GPT-generated problem files need to load. Reload the studio or try again.' : 'Check your internet connection or open the source problem PDF. Read ' + h(qLabel(q)) + '.') + '</p><div class="button-row"><button class="button small" data-action="retry-viewer" data-id="' + h(q.id) + '">Try again</button>' + (E.isGpt(q) ? '' : '<a class="button small" href="' + h(q.pdfUrl) + '" target="_blank" rel="noopener noreferrer">Open source PDF</a>') + '</div><p class="small">' + h(error.message || 'Please try again.') + '</p></div>';
      if (active) { questionLoadFailed = true; updateQuestionTimer('Paused · question unavailable'); }
    }
  }
  function canTrackQuestion() {
    const s = state.activeSession;
    return !!(!studyBlocked() && !syncForegroundPending && s && !s.paused && readyQuestion && readyQuestion.sessionId === s.id && readyQuestion.id === s.questionIds[s.currentIndex || 0] && readyQuestion.element.isConnected && route().name === 'session' && !document.hidden && pageIsActive && !submissionConfirmationOpen && !document.querySelector('dialog[open]'));
  }
  function updateQuestionTimer(status) {
    const s = state.activeSession;
    if (!s) return;
    const id = s.questionIds[s.currentIndex || 0];
    const timer = document.getElementById('question-timer');
    if (timer) timer.textContent = duration(questionTimer.seconds(s, id));
    const caption = document.getElementById('question-timer-status');
    if (caption) caption.textContent = status || (questionTimer.isRunning(s, id) ? 'Active time · includes revisits' : readyQuestion ? 'Paused' : questionLoadFailed ? 'Paused · question unavailable' : 'Loading question…');
  }
  function pauseQuestionTime() { questionTimer.stop(); updateQuestionTimer('Paused'); }
  function sessionTime(s) { return s.timed ? sessionTimer.remaining(s) : sessionTimer.seconds(s); }
  function updateSessionTimer() {
    const s = state.activeSession;
    if (!s) return;
    const time = sessionTime(s);
    const timer = document.getElementById('session-timer');
    if (timer) { timer.textContent = duration(s.timed ? Math.ceil(time) : time); timer.classList.toggle('urgent', s.timed && time <= 300); }
    const status = document.getElementById('session-timer-status');
    if (status) status.textContent = s.paused ? 'Paused · all timers stopped' : sessionTimer.isRunning(s) ? 'Active study time' : 'Paused while the question loads';
  }
  function stopTimers() {
    pauseQuestionTime();
    sessionTimer.stop();
    updateSessionTimer();
  }
  function preparePausedSession(session) {
    if (!session) return;
    T.prepareSessionClock(session);
    session.paused = true;
    delete session.deadline;
    delete session.lastTickAt;
  }
  function pauseSession(showPausedView = true) {
    const s = state.activeSession;
    stopTimers();
    if (!s) return;
    preparePausedSession(s);
    updateSessionTimer();
    if (!studyBlocked()) saveState();
    if (showPausedView && route().name === 'session' && !studyBlocked()) renderSession();
  }
  function resumeSession() {
    const s = state.activeSession;
    if (!s || endingSession || submissionConfirmationOpen || studyBlocked() || document.hidden || !pageIsActive) return;
    T.prepareSessionClock(s);
    if (s.timed && sessionTimer.remaining(s) <= 0) return submitSession(true);
    s.paused = false;
    if (!saveState()) { s.paused = true; return; }
    go('session');
  }
  function syncQuestionTime() {
    if (canTrackQuestion()) {
      if (sessionTimer.start(state.activeSession)) questionTimer.start(state.activeSession, readyQuestion.id);
    } else stopTimers();
    updateQuestionTimer();
    updateSessionTimer();
  }
  function trackQuestionTime() {
    if (!canTrackQuestion()) stopTimers();
    else { questionTimer.flush(); sessionTimer.flush(); }
    updateQuestionTimer();
    updateSessionTimer();
  }
  function renderSession() {
    stopTimers();
    readyQuestion = null;
    questionRenderToken++;
    const s = state.activeSession;
    if (!s) return go('placement');
    s.currentIndex = Math.max(0, Math.min(s.currentIndex || 0, s.questionIds.length - 1));
    const q = byId.get(s.questionIds[s.currentIndex]);
    if (!q) { toast('This question is not in the current bank. Restore a valid backup in Settings.'); return go('settings'); }
    if (s.paused) {
      const paused = heading(s.label, 'Take a break. Your answers and place are saved.') +
        '<section class="card session-paused-card"><span class="pill blue">All timers stopped</span><h2>Session paused</h2><p>Continue whenever you are ready. Time spent here or on another page does not count toward your session.</p><div class="session-paused-summary"><div>' + (s.timed ? 'Time remaining' : 'Session study time') + '<strong id="session-timer">' + duration(s.timed ? Math.ceil(sessionTime(s)) : sessionTime(s)) + '</strong><span class="timer-status" id="session-timer-status">Paused · all timers stopped</span></div><div>Time on question ' + (s.currentIndex + 1) + '<strong id="question-timer">' + duration(questionTimer.seconds(s, q.id)) + '</strong><span id="question-timer-status">Paused</span></div></div><p class="small">Question ' + (s.currentIndex + 1) + ' of ' + s.questionIds.length + ' · ' + h(qLabel(q)) + '</p><div class="button-row"><button class="button primary" data-action="resume-session">Resume session</button><button class="button end-session-button" data-action="end-session">End session</button><a class="button" href="#home">Return to home</a></div></section>';
      shell(paused, 'session');
      return;
    }
    const answered = s.questionIds.filter(id => letters.includes(s.answers[id])).length;
    const flagged = (s.flags || []).includes(q.id);
    const guessed = guessValue(s, q.id);
    const content = heading(s.label, s.kind === 'daily' ? 'Take your time. Try each question before checking the solutions.' : s.kind === 'stretch' ? 'Give yourself time to explore. Stretch questions are an optional challenge.' : s.kind === 'practice' ? 'Think it through, then choose an answer.' : 'Work independently. Use scratch paper and no calculator.') +
      '<p class="practice-source-mix">' + h(sourceMixText(s.questionIds)) + '</p><div class="session-layout"><section class="card session-card"><div class="session-meta"><div><h2>Question ' + (s.currentIndex + 1) + ' of ' + s.questionIds.length + '</h2><div class="source-caption">' + h(qLabel(q)) + (E.isAmc10(q) ? ' · ' + h(tierNames[tierOf(q)]) : '') + '</div></div><button class="button small' + (flagged ? ' subtle' : '') + '" data-action="flag-question" aria-pressed="' + flagged + '">' + icon('flag') + '<span>' + (flagged ? 'Flagged' : 'Flag') + '</span></button></div>' +
      '<div class="question-time"><div>' + icon('clock') + '<span>Time on this question</span><strong id="question-timer">' + duration(questionTimer.seconds(s, q.id)) + '</strong></div><span id="question-timer-status">Loading question…</span></div>' +
      '<div id="active-question" class="question-viewer" aria-live="polite"></div><div class="choice-label" id="answer-label">Choose your answer</div><div class="choices" role="group" aria-labelledby="answer-label">' + letters.map(letter => '<button class="choice' + (s.answers[q.id] === letter ? ' selected' : '') + '" data-action="answer" data-letter="' + letter + '" aria-pressed="' + (s.answers[q.id] === letter) + '" aria-label="Answer ' + letter + '">' + letter + '</button>').join('') + '</div>' +
      '<div class="guess-row"><button class="button guess-toggle' + (guessed === true ? ' guessed' : '') + '" data-action="guess-question" aria-pressed="' + (guessed === true ? 'true' : guessed === false ? 'false' : 'mixed') + '" aria-describedby="guess-help"><span class="guess-symbol" aria-hidden="true">?</span><span>Guessed: ' + (guessed === true ? 'Yes' : guessed === false ? 'No' : 'Not recorded') + '</span></button><p id="guess-help">Did you guess? Tap to mark it. You can change this before finishing; your score stays the same.</p></div>' +
      '<div class="question-actions"><button class="button ghost small" data-action="clear-answer"' + (!s.answers[q.id] ? ' disabled' : '') + '>Clear answer</button><div class="button-row"><button class="button" data-action="previous-question"' + (!s.currentIndex ? ' disabled' : '') + '>Previous</button><button class="button primary" data-action="next-question"' + (s.currentIndex === s.questionIds.length - 1 ? ' disabled' : '') + '>Next question</button></div></div><div class="keyboard-note">Keyboard: A–E to choose an answer. Use the question grid to jump ahead or return.</div>' + sourceFooter(q) + '</section>' +
      '<aside class="card compact test-sidebar"><div class="timer-block"><div class="timer-label">' + (s.timed ? 'Time remaining' : 'Session study time') + '</div><div class="timer-number" id="session-timer">' + duration(s.timed ? Math.ceil(sessionTime(s)) : sessionTime(s)) + '</div><div class="timer-status" id="session-timer-status">Paused while the question loads</div></div><div class="timer-controls"><button class="button" data-action="pause-session">Pause</button><button class="button end-session-button" data-action="end-session">End session</button></div><h3>Your questions</h3><p class="muted small progress-caption" id="answer-count">' + answered + ' of ' + s.questionIds.length + ' answered</p><div class="question-grid" aria-label="Question navigation">' +
      s.questionIds.map((id, i) => {
        const isGuessed = letters.includes(s.answers[id]) && guessValue(s, id) === true;
        return '<button class="question-dot' + (letters.includes(s.answers[id]) ? ' answered' : '') + (i === s.currentIndex ? ' current' : '') + ((s.flags || []).includes(id) ? ' flagged' : '') + (isGuessed ? ' guessed' : '') + '" data-action="jump-question" data-index="' + i + '" aria-label="Question ' + (i + 1) + (letters.includes(s.answers[id]) ? ', answered' : ', unanswered') + ((s.flags || []).includes(id) ? ', flagged' : '') + (isGuessed ? ', guessed' : '') + '"' + (i === s.currentIndex ? ' aria-current="step"' : '') + '>' + (i + 1) + '</button>';
      }).join('') + '</div><div class="legend"><span><i></i>Answered</span><span><i class="flag-marker"></i>Flagged</span><span><i class="guess-marker">?</i>Guessed</span></div><button class="button primary full" data-action="submit-session">' + (s.timed ? 'Submit test' : 'Finish practice') + '</button><div class="session-exit"><a href="#home">Return to home</a><p class="small muted" style="margin-top:8px">All timers pause when you leave. Choose Continue or Resume when you are ready.</p></div></aside></div>';
    shell(content, 'session');
    showQuestion(q, document.getElementById('active-question'));
  }
  function updateAnswerUI() {
    const s = state.activeSession;
    if (!s || route().name !== 'session') return;
    const id = s.questionIds[s.currentIndex];
    document.querySelectorAll('[data-action="answer"]').forEach(button => {
      const selected = s.answers[id] === button.dataset.letter;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', selected);
    });
    const guessed = guessValue(s, id);
    const guessButton = document.querySelector('[data-action="guess-question"]');
    if (guessButton) {
      guessButton.classList.toggle('guessed', guessed === true);
      guessButton.setAttribute('aria-pressed', guessed === true ? 'true' : guessed === false ? 'false' : 'mixed');
      guessButton.querySelector('span:last-child').textContent = 'Guessed: ' + (guessed === true ? 'Yes' : guessed === false ? 'No' : 'Not recorded');
    }
    const clear = document.querySelector('[data-action="clear-answer"]');
    if (clear) clear.disabled = !s.answers[id];
    const dot = document.querySelector('[data-action="jump-question"][data-index="' + s.currentIndex + '"]');
    if (dot) {
      const isGuessed = !!s.answers[id] && guessed === true;
      dot.classList.toggle('answered', !!s.answers[id]);
      dot.classList.toggle('guessed', isGuessed);
      dot.setAttribute('aria-label', 'Question ' + (s.currentIndex + 1) + (s.answers[id] ? ', answered' : ', unanswered') + ((s.flags || []).includes(id) ? ', flagged' : '') + (isGuessed ? ', guessed' : ''));
    }
    const count = document.getElementById('answer-count');
    if (count) count.textContent = s.questionIds.filter(qid => letters.includes(s.answers[qid])).length + ' of ' + s.questionIds.length + ' answered';
  }
  function renderReview(id) {
    const session = state.sessions.find(s => s.id === id);
    if (!session) return go('progress');
    const ended = !!session.endedAt && !session.submittedAt;
    const score = E.scoreSession(bank, session);
    const recorded = recordedQuestionIds(session);
    const practiceOnly = session.questionIds.every(qid => E.isAmc10(byId.get(qid)) || E.isGpt(byId.get(qid)));
    const scoringNote = ended ? (isFullGptSession(session) ? 'GPT-generated mock · ' : '') + 'Ended early. This saved work is not a completed test, does not complete placement, and does not change practice recommendations.' : isFullGptSession(session) ? 'GPT-generated full mock · a practice score out of 25. Difficulty has not been calibrated against official AMC 8 scores.' : practiceOnly ? 'Practice result · ' + sourceMixText(session.questionIds) + '. This score describes this selected practice set.' : isFullAmc8Session(session) ? 'Full AMC 8 paper · 25 original questions, one point per correct answer.' : 'Earlier study result · saved questions and answers are unchanged.';
    const filter = ended ? (['saved', 'all', 'guessed', 'unanswered'].includes(ui.reviewFilter) ? ui.reviewFilter : 'saved') : (ui.reviewFilter === 'saved' ? 'all' : ui.reviewFilter);
    const results = score.questionResults.filter(item => filter === 'all' || (filter === 'saved' ? recorded.has(item.id) : filter === 'guessed' ? item.guessed === true : filter === 'correct' ? item.correct : filter === 'unanswered' ? item.unanswered : !item.correct || item.guessed === true));
    const topicStats = score.topicBreakdown.map(t => ({ ...t, uniqueAttempted: t.total }));
    const completedSummary = '<div class="grid-2"><section class="card"><div class="score-hero"><div class="score-circle"><strong>' + score.correct + '</strong><span>out of ' + score.total + '</span></div><div><span class="pill green">Session completed</span><h2 style="margin-top:12px">' + (score.correct === score.total ? 'Every question correct.' : 'There is something to learn here.') + '</h2><p class="muted small">' + (score.correct === score.total ? 'Nice work. Explain one of the harder solutions in your own words before moving on.' : 'Begin with one missed question. Try a different approach, then compare with the worked solution.') + '</p></div></div><div class="score-details"><div><strong>' + score.correct + '</strong>Correct</div><div><strong>' + score.incorrect + '</strong>Incorrect</div><div><strong>' + score.unanswered + '</strong>Unanswered</div><div><strong>' + duration(session.durationSeconds) + '</strong>' + (session.timerVersion === 2 ? 'Session study time' : 'Session elapsed time') + '</div></div></section><section class="card"><h2>This session by topic</h2><p class="muted small">A snapshot of this set of questions</p>' + topicBars(topicStats) + '</section></div>' + learningMetrics(score, 'How you answered');
    const endedSummary = '<section class="card ended-session-summary"><span class="pill amber">Ended early · Not scored</span><h2>Your partial work is saved.</h2><p class="muted">Review the questions you visited and any answers you saved. You can start a new session whenever you are ready.</p><div class="score-details"><div><strong>' + (score.total - score.unanswered) + '</strong>Answers saved</div><div><strong>' + recorded.size + '</strong>Questions visited</div><div><strong>' + score.guessedCount + '</strong>Answers marked guessed</div><div><strong>' + (session.flags || []).length + '</strong>Questions flagged</div><div><strong>' + duration(session.durationSeconds) + '</strong>Active study time</div></div></section>';
    const tabs = ended ? [['saved', 'Visited ' + recorded.size], ['all', 'All questions ' + score.total], ['guessed', 'Guessed ' + score.guessedCount], ['unanswered', 'No answer saved ' + score.unanswered]] : [['all', 'All ' + score.total], ['missed', 'Needs review ' + (score.total - score.correct + score.guessedCorrect)], ['guessed', 'Guessed ' + score.guessedCount], ['correct', 'Correct ' + score.correct], ['unanswered', 'Unanswered ' + score.unanswered]];
    const nextAction = '<a class="button" href="#daily">Daily practice</a>';
    const content = heading(ended ? 'Saved work & review' : 'Results & review', session.label + ' · ' + displayDate(sessionDate(session), true), nextAction) + '<p class="hint">' + h(scoringNote) + '</p>' + (!ended && (isFullAmc8Session(session) || isFullGptSession(session)) ? practiceTargetNotice('Your next practice target') : '') + (ended ? endedSummary : completedSummary) + '<section class="section-gap"><div class="card-header"><div><h2>Review your questions</h2><p class="muted small">Open a question, compare answers, read its worked solution, and save a note.</p></div></div><div class="review-tabs" role="group" aria-label="Filter review questions">' + tabs.map(item => '<button class="button small ' + (filter === item[0] ? 'subtle' : '') + '" data-action="review-filter" data-filter="' + item[0] + '" aria-pressed="' + (filter === item[0]) + '">' + item[1] + '</button>').join('') + '</div>' + results.map(result => {
      const q = byId.get(result.id);
      const originalIndex = session.questionIds.indexOf(q.id);
      const expanded = ui.expandedReview.has(q.id);
      const note = typeof state.notes[q.id] === 'string' ? state.notes[q.id] : state.notes[q.id]?.text || '';
      const status = ended ? result.unanswered ? 'No answer saved' : result.correct ? 'Matches answer' : 'Check answer' : result.correct ? 'Correct' : result.unanswered ? 'Unanswered' : 'Incorrect';
      return '<article class="review-card" data-review-card="' + h(q.id) + '"><div class="review-card-header"><div><h3>Question ' + (originalIndex + 1) + ' <span class="muted">· ' + h(qLabel(q)) + '</span></h3><span class="pill ' + (result.correct ? 'green' : result.unanswered ? 'amber' : 'red') + '">' + status + '</span> <span class="pill">' + h(q.topic) + '</span>' + ((session.flags || []).includes(q.id) ? ' <span class="pill amber">Flagged</span>' : '') + '</div><button class="button small" data-action="toggle-review" data-id="' + h(q.id) + '" aria-expanded="' + expanded + '">' + (expanded ? 'Hide question' : 'Open question') + '</button></div><div class="review-answer-line"><span>Your answer: <strong>' + h(result.answer || 'Unanswered') + '</strong></span><span>Correct answer: <strong>' + h(result.correctAnswer) + '</strong></span><span class="' + (result.guessed === true ? 'guess-result' : '') + '">Guess status: <strong>' + (result.unanswered ? 'No answer' : result.guessed === true ? 'Guessed' : result.guessed === false ? 'Not guessed' : 'Not recorded') + '</strong></span><span>Time on question: <strong>' + questionTimeText(result.seconds) + '</strong></span>' + (E.isGpt(q) ? '<button class="button ghost small" data-action="toggle-review" data-id="' + h(q.id) + '" aria-expanded="' + expanded + '">' + (expanded ? 'Hide worked solution' : 'Show worked solution') + '</button>' : '<a href="' + h(solutionUrl(q)) + '" target="_blank" rel="noopener noreferrer">Read worked solution</a>') + '</div>' + (expanded ? '<div class="question-viewer" id="review-question-' + h(q.id) + '"></div>' + (E.isGpt(q) ? G.solutionHtml(q) : '') + '<label class="field">One idea to remember<textarea rows="2" maxlength="5000" data-note-id="' + h(q.id) + '" placeholder="What did you notice? What would you try next time?">' + h(note) + '</textarea></label>' + sourceFooter(q) : note ? '<p class="hint small">Your note: ' + h(note) + '</p>' : '') + '</article>';
    }).join('') + (!results.length ? '<div class="card">' + empty('No questions in this view', 'Choose another filter to review this session.') + '</div>' : '') + '</section>';
    shell(content, 'review');
    results.forEach(result => { if (ui.expandedReview.has(result.id)) showQuestion(byId.get(result.id), document.getElementById('review-question-' + result.id)); });
    document.querySelectorAll('[data-note-id]').forEach(el => el.addEventListener('input', () => { if (studyBlocked()) return; state.notes[el.dataset.noteId] = el.value; saveState(); }));
  }
  function render() {
    stopTimers();
    readyQuestion = null;
    questionRenderToken++;
    const r = route();
    if (state.activeSession && r.name !== 'session') pauseSession(false);
    if (studyBlocked()) return renderSettings();
    if (r.name === 'session') return renderSession();
    if (r.name === 'review') return renderReview(r.id);
    ({ home: renderHome, placement: renderPlacement, papers: renderPapers, mocks: renderMocks, daily: renderDaily, library: renderLibrary, progress: renderProgress, settings: renderSettings }[r.name] || renderHome)();
  }
  function confirmAction(title, text, label, danger) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.innerHTML = '<h2>' + h(title) + '</h2><p>' + h(text) + '</p><div class="button-row"><button class="button" data-modal="cancel">Cancel</button><button class="button ' + (danger ? 'danger' : 'primary') + '" data-modal="confirm">' + h(label) + '</button></div>';
      document.body.appendChild(dialog);
      let finished = false;
      const finish = value => { if (finished) return; finished = true; dialog.close(); dialog.remove(); resolve(value); };
      dialog.querySelector('[data-modal="cancel"]').addEventListener('click', () => finish(false));
      dialog.querySelector('[data-modal="confirm"]').addEventListener('click', () => finish(true));
      dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
      dialog.showModal();
      dialog.querySelector('[data-modal="' + (danger ? 'cancel' : 'confirm') + '"]').focus();
    });
  }
  async function endActiveSession(options = {}) {
    const session = state.activeSession;
    if (!session || studyBlocked() || submitting || endingSession || preparing || document.querySelector('dialog[open]')) return false;
    const generation = stateGeneration;
    const sessionId = session.id;
    let ended = false;
    endingSession = true;
    submissionConfirmationOpen = true;
    // Flush both clocks before the dialog. Cancellation deliberately stays paused.
    stopTimers();
    preparePausedSession(session);
    readyQuestion = null;
    questionRenderToken++;
    navigationGeneration++;
    updateSessionTimer();
    try {
      if (!saveState()) return false;
      const next = options.nextLabel ? ' Then start ' + options.nextLabel + '. ' + (options.description || '') : '';
      const okay = await confirmAction('End this session?', 'Your partial answers, guess marks, flags, and study time will stay in saved work as “Ended early.” This will not count as a completed test or change practice recommendations. All timers are paused.' + next, options.nextLabel ? 'End and start new' : 'End session', true);
      if (!okay) return false;
      if (studyBlocked() || generation !== stateGeneration || !state.activeSession || state.activeSession.id !== sessionId) {
        toast('The saved session changed. Review the current work before ending a session.');
        return false;
      }
      // Keep the flushed, paused state until the archive is safely written.
      const previousState = state;
      const nextState = E.endSession(state, state.activeSession, new Date().toISOString());
      state = nextState;
      if (!saveState()) {
        state = previousState;
        state.activeSession.paused = true;
        toast('The session could not be ended because progress could not be saved. Your work is still here, paused. Export a backup in Settings if needed.');
        return false;
      }
      stateGeneration++;
      questionRenderToken++;
      readyQuestion = null;
      ui.reviewFilter = 'saved';
      ui.expandedReview.clear();
      ended = true;
    } catch (error) {
      toast('Your session could not be ended: ' + error.message);
      return false;
    } finally {
      endingSession = false;
      submissionConfirmationOpen = false;
      if (!ended) render();
    }
    if (!options.nextLabel) {
      go('home');
      toast('Session ended. Your partial work is saved for review. You can start a new session.');
      syncNow('ended');
    }
    return true;
  }
  async function confirmNewSession(title, description, buttonLabel, nextLabel) {
    if (studyBlocked() || submitting || endingSession || preparing || document.querySelector('dialog[open]')) return false;
    if (state.activeSession) return endActiveSession({ nextLabel, description });
    const generation = stateGeneration;
    const navigation = navigationGeneration;
    const okay = await confirmAction(title, description, buttonLabel);
    return okay && !studyBlocked() && generation === stateGeneration && navigation === navigationGeneration && !state.activeSession;
  }
  async function startSession(kind, ids, label, options) {
    if (studyBlocked()) return go('settings');
    if (submitting || endingSession || document.querySelector('dialog[open]')) return;
    if (preparing) return toast('Your test papers are being prepared. Please wait a moment.');
    if (!ids.length || ids.some(id => !byId.has(id)) || new Set(ids).size !== ids.length) return toast('The selected questions could not be prepared. Please refresh the app.');
    if (['daily', 'practice', 'stretch'].includes(kind) && ids.some(id => !E.questionInPracticeTarget(byId.get(id), currentPracticeTarget()))) return toast('These questions are outside your current practice target. Choose another set or change your target in Settings.');
    const timed = kind === 'placement' || kind === 'year' || kind === 'mock';
    if (kind === 'mock' && (ids.length !== 25 || ids.some((id, i) => !E.isGpt(byId.get(id)) || byId.get(id).mockNumber !== Number(options?.mockNumber) || byId.get(id).number !== i + 1))) return toast('A mock test must contain its complete 25-question set.');
    if (state.activeSession && !await endActiveSession({ nextLabel: label })) return;
    const generation = stateGeneration;
    const navigation = navigationGeneration;
    if (timed && kind !== 'mock') {
      preparing = true;
      const main = document.getElementById('main');
      const notice = document.createElement('div');
      notice.className = 'notice';
      notice.id = 'preparing-test';
      notice.setAttribute('role', 'status');
      notice.innerHTML = '<p><span class="loading-spinner" aria-hidden="true"></span><strong>Preparing your test…</strong> The timer has not started.</p>';
      if (main) main.prepend(notice);
      document.querySelectorAll('[data-action^="start-"], [data-action="practice-question"]').forEach(button => { button.disabled = true; });
      try {
        if (!window.AMC8Viewer || typeof window.AMC8Viewer.preload !== 'function') throw new Error('The source-paper viewer is not ready. Please reload the app.');
        await window.AMC8Viewer.preload(ids.map(id => byId.get(id)), progress => {
          const line = document.getElementById('preparing-test');
          if (line) line.innerHTML = '<p><span class="loading-spinner" aria-hidden="true"></span><strong>Preparing your test… ' + h(progress.done) + ' / ' + h(progress.total) + ' papers.</strong> The timer has not started.</p>';
        });
      } catch (error) {
        notice.className = 'notice error';
        notice.innerHTML = '<p><strong>The test has not started.</strong> ' + h(error.message) + ' Check your connection and try again.</p>';
        toast('The test has not started. The source papers need to load first.');
        return;
      } finally {
        preparing = false;
        document.querySelectorAll('[data-action^="start-"], [data-action="practice-question"]').forEach(button => { button.disabled = false; });
      }
      if (navigation !== navigationGeneration || document.hidden || !pageIsActive) {
        notice.remove();
        toast('The test has not started. Start it again when you are ready.');
        return;
      }
      if (state.activeSession) return go('session');
    }
    if (studyBlocked() || generation !== stateGeneration) return render();
    const now = Date.now();
    state.activeSession = { id: uid(), kind, label, questionIds: ids.slice(), answers: {}, guesses: Object.fromEntries(ids.map(id => [id, false])), flags: [], startedAt: new Date(now).toISOString(), durationSeconds: 0, questionSeconds: {}, timed, timerVersion: 2, paused: false, currentIndex: 0, ...(timed ? { deadline: now + 40 * 60 * 1000 } : {}), ...(options || {}) };
    saveState();
    go('session');
  }
  async function submitSession(automatic) {
    const s = state.activeSession;
    if (!s || submitting || endingSession || studyBlocked()) return;
    submitting = true;
    try {
      const unanswered = s.questionIds.filter(id => !letters.includes(s.answers[id])).length;
      if (!automatic) {
        submissionConfirmationOpen = true;
        stopTimers();
        const okay = await confirmAction(s.timed ? 'Submit your test?' : 'Finish your practice?', unanswered ? 'You have ' + unanswered + ' unanswered ' + (unanswered === 1 ? 'question' : 'questions') + '. Unanswered questions earn zero points. You can still return and review before submitting.' : 'All questions have an answer. Once submitted, you will see your score and the correct answers.', s.timed ? 'Submit test' : 'Finish practice');
        submissionConfirmationOpen = false;
        if (!okay || studyBlocked() || !state.activeSession || state.activeSession.id !== s.id) return;
      }
      stopTimers();
      const now = Date.now();
      const elapsed = sessionTimer.seconds(s);
      const completed = { ...s, paused: true, submittedAt: new Date(now).toISOString(), durationSeconds: s.timed ? Math.min(2400, elapsed) : elapsed };
      state = E.recordSession(state, completed);
      state.activeSession = null;
      saveState();
      ui.reviewFilter = 'all';
      ui.expandedReview.clear();
      go('review/' + encodeURIComponent(completed.id));
      if (automatic) toast('Time is up. Your saved answers were submitted.');
      syncNow('completed');
    } catch (error) {
      toast('Your session could not be submitted: ' + error.message);
    } finally { submitting = false; submissionConfirmationOpen = false; if (state.activeSession) syncQuestionTime(); }
  }
  function chooseAnswer(letter) {
    if (studyBlocked() || !state.activeSession || state.activeSession.paused || document.hidden || !pageIsActive || submissionConfirmationOpen || route().name !== 'session' || !letters.includes(letter)) return;
    if (state.activeSession.timed && sessionTimer.remaining(state.activeSession) <= 0) return submitSession(true);
    trackQuestionTime();
    const s = state.activeSession, id = s.questionIds[s.currentIndex];
    s.answers[id] = letter;
    s.guesses = s.guesses || {};
    if (guessValue(s, id) === null) s.guesses[id] = false;
    saveState();
    updateAnswerUI();
  }
  function jumpQuestion(index) {
    if (studyBlocked() || !state.activeSession || state.activeSession.paused || document.hidden || !pageIsActive || route().name !== 'session') return;
    if (state.activeSession.timed && sessionTimer.remaining(state.activeSession) <= 0) return submitSession(true);
    stopTimers();
    state.activeSession.currentIndex = Math.max(0, Math.min(index, state.activeSession.questionIds.length - 1));
    saveState();
    renderSession();
  }
  function exportBackup() {
    trackQuestionTime();
    saveState();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'albert-amc8-progress-' + localDay() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Your progress backup is ready.');
  }
  async function importBackup(event) {
    if (studyBlocked() || syncInFlight) { event.target.value = ''; return toast('Finish syncing or resolve the progress notice before importing.'); }
    const file = event.target.files[0];
    if (!file) return;
    const status = document.getElementById('import-status');
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('This backup is too large. Please choose an AMC 8 progress JSON file.');
      const parsed = JSON.parse(await file.text());
      if (studyBlocked() || syncInFlight) throw new Error('Progress changed while reading the backup. Finish synchronization and try importing again.');
      const valid = E.validateImport(parsed, bank);
      if (!valid.ok) throw new Error(valid.errors.join(' '));
      const okay = await confirmAction('Restore this progress backup?', 'This replaces the study history and active session saved in this browser and disconnects automatic sync. Export the current progress first if you want to keep it. Reconnect afterward to choose the copy you want on GitHub.', 'Restore backup');
      if (!okay) return;
      if (studyBlocked() || syncInFlight) throw new Error('Progress changed while the confirmation was open. Finish synchronization and try importing again.');
      stopForReplacement();
      clearSyncConnection();
      state = valid.state;
      preparePausedSession(state.activeSession);
      saveState();
      renderSettings();
      toast('Your progress backup has been restored.');
    } catch (error) { if (status) { status.textContent = error.message; status.className = 'status-line error-text'; } }
    finally { event.target.value = ''; }
  }
  async function refreshCacheStatus() {
    try {
      const list = await window.AMC8Viewer.getCacheStatus();
      ui.cacheStatus = Array.isArray(list) ? list : [];
      const ids = new Set(ui.cacheStatus.map(x => typeof x.paperId === 'string' ? x.paperId : 'amc8-' + x.year));
      document.querySelectorAll('[data-cache-paper]').forEach(el => el.classList.toggle('saved', ids.has(el.dataset.cachePaper)));
      const count = document.getElementById('cache-count');
      if (count) count.textContent = ids.size + ' / ' + papers.length + ' papers saved';
    } catch (error) {
      const count = document.getElementById('cache-count');
      if (count) count.textContent = 'Offline storage unavailable';
    }
  }
  function cacheProgress(p) {
    const status = document.getElementById('cache-status');
    if (status) status.textContent = 'Saved ' + p.done + ' of ' + p.total + ' papers' + (p.label || p.year ? ' · ' + (p.label || p.year) : '') + '.';
  }
  async function cacheAll() {
    if (cacheBusy) return;
    cacheBusy = true;
    const button = document.querySelector('[data-action="cache-all"]');
    if (button) button.disabled = true;
    const status = document.getElementById('cache-status');
    if (status) status.textContent = 'Saving the source papers in this browser…';
    try {
      await window.AMC8Viewer.cacheAll(cacheProgress);
      if (status) status.textContent = 'All available source papers are ready for offline practice in this browser.';
      toast('Source papers are ready for offline practice.');
    } catch (error) {
      if (status) { status.textContent = 'Some papers could not be saved: ' + error.message + ' You can try again.'; status.className = 'status-line error-text'; }
    } finally { cacheBusy = false; if (button) button.disabled = false; refreshCacheStatus(); }
  }
  async function importPdfs(event) {
    const files = event.target.files;
    if (!files.length) return;
    const status = document.getElementById('cache-status');
    try {
      if (status) status.textContent = 'Checking the selected source PDFs…';
      await window.AMC8Viewer.importPdfs(files, cacheProgress);
      if (status) status.textContent = 'Matching source papers have been imported.';
      refreshCacheStatus();
    } catch (error) { if (status) { status.textContent = error.message; status.className = 'status-line error-text'; } }
    finally { event.target.value = ''; }
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    if (endingSession) return;
    if (studyBlocked() && !['export', 'sync-open', 'sync-disconnect', 'sync-use-remote', 'sync-use-local', 'sync-export-local', 'sync-export-remote', 'reload-studio'].includes(action)) return toast('Resolve the progress notice in Settings before continuing.');
    if (['answer', 'clear-answer', 'guess-question', 'previous-question', 'next-question', 'jump-question', 'flag-question'].includes(action) && (!state.activeSession || state.activeSession.paused || document.hidden || !pageIsActive || route().name !== 'session')) return;
    try {
      if (action === 'reload-studio') location.reload();
      else if (action === 'pause-session') { pauseSession(); return; }
      else if (action === 'resume-session') { resumeSession(); return; }
      else if (action === 'end-session') { await endActiveSession(); return; }
      else if (action === 'sync-open') go('settings');
      else if (action === 'sync-now') {
        const okay = await syncNow('manual');
        if (okay) toast(syncDirty() ? 'Recent progress is saved on GitHub. Newer work will sync next.' : 'Your progress is saved on GitHub.');
      } else if (action === 'sync-switch') {
        navigationGeneration++;
        pauseSession(false);
        saveState();
        history.replaceState(null, '', '#home');
        renderHome();
        const okay = await syncNow('switch');
        if (okay && !syncDirty()) toast('Saved on GitHub. You can continue on the other connected device.');
        else if (!syncConflict) toast(syncMessage || 'Wait for synchronization before switching devices.');
      } else if (action === 'sync-disconnect') { clearSyncConnection(); renderSettings(); toast('This browser is disconnected. The GitHub copy is kept.'); }
      else if (action === 'sync-use-remote') await resolveSyncConflict(false);
      else if (action === 'sync-use-local') await resolveSyncConflict(true);
      else if (action === 'sync-export-local' || action === 'sync-export-remote') {
        const copies = syncConflict ? { thisDevice: syncConflict.local, github: syncConflict.remote.state } : JSON.parse(localStorage.getItem(SYNC_RECOVERY_KEY) || 'null');
        const fromGitHub = action === 'sync-export-remote';
        const copy = copies && (fromGitHub ? copies.github : copies.thisDevice);
        if (!copy) return toast('There is no recovery copy from that location on this browser.');
        downloadJson(validState(copy), 'albert-amc8-progress-recovery-' + (fromGitHub ? 'github-' : 'device-') + localDay() + '.json');
        if (syncConflict) {
          if (fromGitHub) syncConflict.remoteExported = true; else syncConflict.localExported = true;
          syncConflict.recoverySaved = syncConflict.recoverySaved || !!(syncConflict.localExported && (!syncConflict.remote.state || syncConflict.remoteExported));
          renderSettings();
        }
      } else if (action === 'start-placement') {
        const okay = await confirmNewSession('Ready to begin?', 'The source papers will load first, then you have 40 minutes of active study time. Home or Pause stops all timers. Choose Continue or Resume when you are ready. Keep scratch paper and a pencil nearby.', 'Start 40-minute test', 'the 2024 AMC 8 placement test');
        if (okay) startSession('placement', E.buildPlacement(bank, { year: 2024 }), '2024 AMC 8 · Placement full paper', { year: 2024 });
      } else if (action === 'start-daily') {
        if (state.activeSession && !await endActiveSession({ nextLabel: 'a fresh daily practice set' })) return;
        const plan = getTodayPlan();
        state.dailyPlans[localDay()] = plan;
        saveState();
        startSession('daily', plan.questionIds, 'Mixed daily practice · ' + displayDate(localDay()), { date: localDay() });
      } else if (action === 'start-practice-set' || action === 'start-stretch-set') {
        const stretch = action === 'start-stretch-set';
        if (stretch && !eligiblePracticeQuestions(currentPracticeTarget()).some(q => tierOf(q) === 'stretch')) return toast('Stretch questions are outside your current target. You can change your target in Settings.');
        const tier = stretch ? 'stretch' : 'all';
        const count = Number(document.getElementById(stretch ? 'stretch-count' : 'practice-count').value);
        const topic = document.getElementById(stretch ? 'stretch-topic' : 'practice-topic').value;
        let plan = E.buildPracticeSet(bank, state, { tier, count, topic, date: localDay() });
        if (!plan.questionIds.length) return toast(plan.summary || 'This selection needs an eligible question from both sources. Try another topic or target.');
        if (state.activeSession) {
          if (!await endActiveSession({ nextLabel: (stretch ? 'stretch' : 'mixed') + ' practice' + (topic ? ' in ' + topic : '') })) return;
          plan = E.buildPracticeSet(bank, state, { tier, count, topic, date: localDay() });
        }
        startSession(stretch ? 'stretch' : 'practice', plan.questionIds, 'Mixed practice · ' + tierNames[tier] + (topic ? ' · ' + topic : ''), { practiceTier: tier });
      } else if (action === 'browse-stretch') {
        if (!eligiblePracticeQuestions(currentPracticeTarget()).some(q => tierOf(q) === 'stretch')) return toast('Stretch questions are outside your current target. You can change your target in Settings.');
        ui.filters.tier = 'stretch';
        ui.libraryPage = 1;
        renderLibrary();
        document.getElementById('practice-browser').scrollIntoView({ block: 'start' });
      } else if (action === 'start-year') {
        const year = Number(button.dataset.year || document.getElementById('full-year').value);
        const reserved = state.profile.reserveRecent && year >= 2025 && dayCount() > 7;
        const okay = await confirmNewSession('Start the ' + year + ' AMC 8 paper?', (reserved ? 'You reserved this recent paper for the final week. Starting now will use those fresh questions. ' : '') + 'This is a 25-question test with 40 minutes of active study time and the original question order. Home or Pause stops all timers.', 'Start full paper', 'the ' + year + ' AMC 8 full paper');
        if (okay) startSession('year', E.buildFullPaper(bank, year), year + ' AMC 8 · Full paper', { year });
      } else if (action === 'start-mock') {
        const mockNumber = Number(button.dataset.mock);
        const ids = E.buildMockPaper(bank, mockNumber);
        const okay = await confirmNewSession('Start GPT-generated Mock ' + String(mockNumber).padStart(2, '0') + '?', 'This is a complete, newly written AMC 8-style practice test: 25 GPT-generated questions and 40 minutes of active study time. Home or Pause stops every timer. Worked solutions appear after you submit or end the session.', 'Start GPT-generated mock', 'GPT-generated Mock ' + String(mockNumber).padStart(2, '0'));
        if (okay) startSession('mock', ids, 'GPT-generated Mock ' + String(mockNumber).padStart(2, '0'), { mockNumber });
      } else if (action === 'practice-question') {
        const q = byId.get(button.dataset.id);
        if (!q || !(E.isAmc10(q) || E.isGpt(q))) return;
        if (!E.questionInPracticeTarget(q, currentPracticeTarget())) return toast('This question is outside your current target. You can change your target in Settings.');
        const tier = button.dataset.practiceTier === 'stretch' || (E.isAmc10(q) && tierOf(q) === 'stretch') ? 'stretch' : 'all';
        const plan = E.buildPracticeSet(bank, state, { tier, count: 2, topic: q.topic, date: localDay(), includeId: q.id });
        if (!plan.questionIds.length) return toast(plan.summary || 'There is no matching question from the other source in this topic and target. Choose another problem or target.');
        startSession(tier === 'stretch' ? 'stretch' : 'practice', plan.questionIds, 'Practice pair · ' + q.topic, { practiceTier: tier });
      } else if (action === 'answer') chooseAnswer(button.dataset.letter);
      else if (action === 'clear-answer' && state.activeSession) {
        const s = state.activeSession, id = s.questionIds[s.currentIndex];
        if (s.timed && sessionTimer.remaining(s) <= 0) return submitSession(true);
        delete s.answers[id];
        s.guesses = s.guesses || {};
        s.guesses[id] = false;
        saveState(); updateAnswerUI();
      } else if (action === 'guess-question' && state.activeSession) {
        const s = state.activeSession, id = s.questionIds[s.currentIndex];
        if (s.timed && sessionTimer.remaining(s) <= 0) return submitSession(true);
        s.guesses = s.guesses || {};
        s.guesses[id] = guessValue(s, id) !== true;
        saveState(); updateAnswerUI();
      }
      else if (action === 'previous-question' && state.activeSession) jumpQuestion(state.activeSession.currentIndex - 1);
      else if (action === 'next-question' && state.activeSession) jumpQuestion(state.activeSession.currentIndex + 1);
      else if (action === 'jump-question') jumpQuestion(Number(button.dataset.index));
      else if (action === 'flag-question' && state.activeSession) {
        const s = state.activeSession, id = s.questionIds[s.currentIndex];
        const flags = new Set(s.flags || []);
        flags.has(id) ? flags.delete(id) : flags.add(id);
        s.flags = [...flags];
        saveState();
        button.classList.toggle('subtle', flags.has(id));
        button.setAttribute('aria-pressed', flags.has(id));
        button.querySelector('span').textContent = flags.has(id) ? 'Flagged' : 'Flag';
        const dot = document.querySelector('[data-action="jump-question"][data-index="' + s.currentIndex + '"]');
        if (dot) dot.classList.toggle('flagged', flags.has(id));
        updateAnswerUI();
      } else if (action === 'submit-session') submitSession(false);
      else if (action === 'library-prev') { ui.libraryPage--; renderLibrary(); }
      else if (action === 'library-next') { ui.libraryPage++; renderLibrary(); }
      else if (action === 'review-filter') { ui.reviewFilter = button.dataset.filter; render(); }
      else if (action === 'toggle-review') { const id = button.dataset.id; ui.expandedReview.has(id) ? ui.expandedReview.delete(id) : ui.expandedReview.add(id); render(); }
      else if (action === 'retry-viewer') { const q = byId.get(button.dataset.id); showQuestion(q, button.closest('.question-viewer')); }
      else if (action === 'export') exportBackup();
      else if (action === 'cache-all') cacheAll();
      else if (action === 'clear-cache') {
        const okay = await confirmAction('Clear downloaded papers?', 'This removes source PDFs saved in this browser. Your scores and answers will stay. You will need an internet connection to load a paper again.', 'Clear papers');
        if (okay) { await window.AMC8Viewer.clearCache(); refreshCacheStatus(); toast('Downloaded papers have been cleared. Your progress is unchanged.'); }
      } else if (action === 'reset-progress') {
        const okay = await confirmAction('Reset all local progress?', 'This disconnects sync and clears scores, answers, notes, daily plans, and any active session in this browser. Your GitHub copy is kept. Local progress cannot be restored without a backup or reconnecting to GitHub.', 'Reset progress', true);
        if (okay) { clearSyncConnection(); stopForReplacement(); const profile = state.profile; state = E.defaultState(); state.profile = profile; saveState(); renderSettings(); toast('Local progress has been reset.'); }
      }
    } catch (error) { toast(error.message || 'That action could not be completed. Please try again.'); }
  });
  document.addEventListener('keydown', event => {
    if (studyBlocked() || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (route().name === 'session' && letters.includes(event.key.toUpperCase())) { event.preventDefault(); chooseAnswer(event.key.toUpperCase()); }
  });
  window.addEventListener('hashchange', () => {
    navigationGeneration++;
    if (startupPending) { stopTimers(); return; }
    if (route().name !== 'session') pauseSession(false); else stopTimers();
    saveState();
    if (studyBlocked()) renderSettings(); else render();
    window.scrollTo({ top: 0 });
  });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) {
      navigationGeneration++;
      if (startupPending) stopTimers(); else pauseSession(false);
      return;
    }
    if (studyBlocked()) { stopTimers(); return; }
    if (syncMeta && syncToken && !syncDirty()) {
      syncForegroundPending = true;
      stopTimers();
      try { await syncNow('foreground'); }
      finally {
        syncForegroundPending = false;
        if (!document.hidden && !studyBlocked() && state.activeSession && route().name === 'session') renderSession();
      }
    } else {
      if (state.activeSession && route().name === 'session') renderSession();
      syncNow('foreground');
    }
  });
  window.addEventListener('pagehide', () => { navigationGeneration++; pageIsActive = false; if (startupPending) stopTimers(); else pauseSession(false); });
  window.addEventListener('pageshow', () => { pageIsActive = true; if (!studyBlocked() && state.activeSession && state.activeSession.paused && route().name === 'session') renderSession(); });
  window.addEventListener('online', () => syncNow('online'));
  window.addEventListener('storage', event => { if ((event.key === STORAGE_KEY && event.newValue !== savedStateText) || event.key === SYNC_KEY) blockOtherTab(); });
  setInterval(() => { if (!document.hidden && !studyBlocked()) syncNow('interval'); }, 60000);
  setInterval(() => {
    if (endingSession) return;
    if (studyBlocked()) return;
    trackQuestionTime();
    const s = state.activeSession;
    if (!s) return;
    saveState();
    const time = sessionTime(s);
    updateSessionTimer();
    if (s.timed && !s.paused && time <= 0 && route().name === 'session') {
      if (submissionConfirmationOpen) {
        const dialog = document.querySelector('dialog[open]');
        if (dialog) dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        setTimeout(() => submitSession(true), 0);
      } else if (!submitting) submitSession(true);
    }
  }, 1000);
  function resumeStudyUI() {
    if (studyBlocked()) { history.replaceState(null, '', '#settings'); renderSettings(); return; }
    if (state.activeSession) {
      stopTimers();
      preparePausedSession(state.activeSession);
      saveState();
    }
    render();
  }
  async function boot() {
    if (syncMeta && syncToken && !qaTag && !storageError) {
      startupPending = true;
      root.innerHTML = '<main class="boot-screen"><div class="brand-mark">A8</div><h1>Checking your saved progress…</h1><p>Loading the private GitHub copy before continuing.</p></main>';
      await syncNow('startup');
      startupPending = false;
    }
    resumeStudyUI();
  }
  boot();
})();
