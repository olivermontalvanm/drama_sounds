(() => {
  'use strict';

  const state = {
    narratorLines: [],     // [{ id, name, blob, order }] ordenadas
    narratorCurrentId: null,
    narratorAudio: new Audio(),
    background: new Map(), // id -> { id, name, blob, volume, loop, audio }
    effects: new Map(),    // id -> { id, name, blob, volume, url }
    activeEffectAudios: new Set(),
  };

  const els = {
    narratorPlayer: document.getElementById('narrator-player'),
    narratorList: document.getElementById('narrator-list'),
    narratorInput: document.getElementById('narrator-input'),
    narratorPlay: document.getElementById('narrator-play'),
    narratorPrev: document.getElementById('narrator-prev'),
    narratorNext: document.getElementById('narrator-next'),
    narratorName: document.getElementById('narrator-name'),
    narratorSeek: document.getElementById('narrator-seek'),
    narratorTime: document.getElementById('narrator-time'),
    narratorAutoAdvance: document.getElementById('narrator-autoadvance'),
    narratorVolume: document.getElementById('narrator-volume'),
    narratorVolumeLabel: document.getElementById('narrator-volume-label'),

    backgroundList: document.getElementById('background-list'),
    backgroundInput: document.getElementById('background-input'),
    backgroundMasterVolume: document.getElementById('background-master-volume'),
    backgroundMasterVolumeLabel: document.getElementById('background-master-volume-label'),

    effectsList: document.getElementById('effects-list'),
    effectInput: document.getElementById('effect-input'),

    stopAllBtn: document.getElementById('stop-all-btn'),
  };

  let masterBgVolume = Number(localStorage.getItem('drama-master-bg-volume') || 100);
  let narratorVolume = Number(localStorage.getItem('drama-narrator-volume') || 100);
  let narratorAutoAdvance = localStorage.getItem('drama-narrator-autoadvance') !== 'false';

  function genId() {
    return (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random());
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // ---------- NARRADOR (varias intervenciones) ----------

  const narratorAudio = state.narratorAudio;
  narratorAudio.volume = narratorVolume / 100;

  function narratorIndexOfId(id) {
    return state.narratorLines.findIndex((l) => l.id === id);
  }

  function renderNarratorList() {
    els.narratorList.innerHTML = '';
    state.narratorLines.forEach((line, i) => {
      const row = document.createElement('div');
      row.className = 'track narrator-line' + (line.id === state.narratorCurrentId ? ' active' : '');
      row.dataset.id = line.id;
      row.innerHTML = `
        <span class="line-number">${i + 1}.</span>
        <button class="line-select-btn" data-action="select">${escapeHtml(line.name)}</button>
        <button class="mini-btn" data-action="up" title="Subir">↑</button>
        <button class="mini-btn" data-action="down" title="Bajar">↓</button>
        <button class="remove-btn" data-action="remove" title="Quitar">✕</button>
      `;
      els.narratorList.appendChild(row);
    });
  }

  els.narratorList.addEventListener('click', async (e) => {
    const row = e.target.closest('.narrator-line');
    if (!row) return;
    const id = row.dataset.id;
    const action = e.target.dataset.action;
    if (action === 'select') {
      selectNarratorLine(id, true);
    } else if (action === 'remove') {
      await removeNarratorLine(id);
    } else if (action === 'up' || action === 'down') {
      await moveNarratorLine(id, action === 'up' ? -1 : 1);
    }
  });

  function loadNarratorLine(id, autoplay) {
    const line = state.narratorLines.find((l) => l.id === id);
    if (!line) return;
    if (narratorAudio.src) URL.revokeObjectURL(narratorAudio.src);
    narratorAudio.src = URL.createObjectURL(line.blob);
    state.narratorCurrentId = id;
    els.narratorName.textContent = line.name;
    els.narratorPlayer.classList.remove('hidden');
    renderNarratorList();
    if (autoplay) narratorAudio.play().catch(() => {});
  }

  function selectNarratorLine(id, autoplay) {
    loadNarratorLine(id, autoplay);
  }

  function stepNarrator(delta) {
    if (!state.narratorLines.length) return;
    const currentIndex = narratorIndexOfId(state.narratorCurrentId);
    const wasPlaying = !narratorAudio.paused;
    const nextIndex = (currentIndex === -1 ? 0 : currentIndex + delta);
    if (nextIndex < 0 || nextIndex >= state.narratorLines.length) return;
    loadNarratorLine(state.narratorLines[nextIndex].id, wasPlaying);
  }

  function updateNarratorSeek() {
    const pct = narratorAudio.duration ? (narratorAudio.currentTime / narratorAudio.duration) * 100 : 0;
    els.narratorSeek.value = pct;
    els.narratorTime.textContent = `${formatTime(narratorAudio.currentTime)} / ${formatTime(narratorAudio.duration)}`;
  }

  narratorAudio.addEventListener('timeupdate', updateNarratorSeek);
  narratorAudio.addEventListener('loadedmetadata', updateNarratorSeek);
  narratorAudio.addEventListener('play', () => { els.narratorPlay.textContent = '⏸️'; });
  narratorAudio.addEventListener('pause', () => { els.narratorPlay.textContent = '▶️'; });
  narratorAudio.addEventListener('ended', () => {
    if (!narratorAutoAdvance) return;
    const currentIndex = narratorIndexOfId(state.narratorCurrentId);
    if (currentIndex !== -1 && currentIndex + 1 < state.narratorLines.length) {
      loadNarratorLine(state.narratorLines[currentIndex + 1].id, true);
    }
  });

  els.narratorInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    let order = state.narratorLines.reduce((max, l) => Math.max(max, l.order), -1);
    for (const file of files) {
      order += 1;
      const track = { id: genId(), category: 'narrator', name: file.name, blob: file, order };
      await DramaDB.put(track);
      state.narratorLines.push(track);
    }
    renderNarratorList();
    if (state.narratorCurrentId === null && state.narratorLines.length) {
      loadNarratorLine(state.narratorLines[0].id, false);
    }
    e.target.value = '';
  });

  els.narratorPlay.addEventListener('click', () => {
    if (!state.narratorCurrentId && state.narratorLines.length) {
      loadNarratorLine(state.narratorLines[0].id, true);
      return;
    }
    if (narratorAudio.paused) narratorAudio.play(); else narratorAudio.pause();
  });

  els.narratorPrev.addEventListener('click', () => stepNarrator(-1));
  els.narratorNext.addEventListener('click', () => stepNarrator(1));

  els.narratorSeek.addEventListener('input', () => {
    if (!narratorAudio.duration) return;
    narratorAudio.currentTime = (els.narratorSeek.value / 100) * narratorAudio.duration;
  });

  els.narratorVolume.addEventListener('input', () => {
    narratorVolume = Number(els.narratorVolume.value);
    els.narratorVolumeLabel.textContent = `${narratorVolume}%`;
    narratorAudio.volume = narratorVolume / 100;
    localStorage.setItem('drama-narrator-volume', String(narratorVolume));
  });

  els.narratorAutoAdvance.addEventListener('change', () => {
    narratorAutoAdvance = els.narratorAutoAdvance.checked;
    localStorage.setItem('drama-narrator-autoadvance', String(narratorAutoAdvance));
  });

  async function removeNarratorLine(id) {
    const wasCurrent = state.narratorCurrentId === id;
    const index = narratorIndexOfId(id);
    state.narratorLines.splice(index, 1);
    await DramaDB.remove(id);
    if (wasCurrent) {
      narratorAudio.pause();
      if (narratorAudio.src) { URL.revokeObjectURL(narratorAudio.src); narratorAudio.src = ''; }
      state.narratorCurrentId = null;
      els.narratorPlayer.classList.add('hidden');
      if (state.narratorLines.length) {
        const nextLine = state.narratorLines[Math.min(index, state.narratorLines.length - 1)];
        loadNarratorLine(nextLine.id, false);
      }
    }
    renderNarratorList();
  }

  async function moveNarratorLine(id, delta) {
    const index = narratorIndexOfId(id);
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= state.narratorLines.length) return;
    const lines = state.narratorLines;
    [lines[index], lines[targetIndex]] = [lines[targetIndex], lines[index]];
    lines.forEach((line, i) => { line.order = i; });
    await Promise.all(lines.map((l) => DramaDB.put({ id: l.id, category: 'narrator', name: l.name, blob: l.blob, order: l.order })));
    renderNarratorList();
  }

  // ---------- SONIDOS DE FONDO ----------

  function effectiveBgVolume(trackVolume) {
    return (trackVolume / 100) * (masterBgVolume / 100);
  }

  function addBackgroundTrack(track, autoplay) {
    const loop = track.loop !== false; // por defecto en bucle
    const url = URL.createObjectURL(track.blob);
    const audio = new Audio(url);
    audio.loop = loop;
    audio.volume = effectiveBgVolume(track.volume);

    const entry = { ...track, loop, audio };
    state.background.set(track.id, entry);

    const row = document.createElement('div');
    row.className = 'track';
    row.dataset.id = track.id;
    row.innerHTML = `
      <div class="track-row">
        <button class="play-btn" data-action="play">▶️</button>
        <span class="track-name">${escapeHtml(track.name)}</span>
        <button class="mini-btn${loop ? ' active' : ''}" data-action="loop" title="Repetir en bucle">🔁</button>
        <button class="remove-btn" data-action="remove" title="Quitar">✕</button>
      </div>
      <div class="track-row volume-row">
        <span class="icon">🔊</span>
        <input type="range" min="0" max="100" value="${track.volume}" class="volume" data-action="volume">
        <span class="volume-label">${track.volume}%</span>
      </div>
    `;
    els.backgroundList.appendChild(row);

    const playBtn = row.querySelector('[data-action="play"]');
    const loopBtn = row.querySelector('[data-action="loop"]');
    const volumeInput = row.querySelector('[data-action="volume"]');
    const volumeLabel = row.querySelector('.volume-label');

    playBtn.addEventListener('click', () => {
      if (audio.paused) audio.play(); else audio.pause();
    });
    audio.addEventListener('play', () => { playBtn.textContent = '⏸️'; });
    audio.addEventListener('pause', () => { playBtn.textContent = '▶️'; });

    loopBtn.addEventListener('click', async () => {
      entry.loop = !entry.loop;
      audio.loop = entry.loop;
      loopBtn.classList.toggle('active', entry.loop);
      await DramaDB.put({ id: track.id, category: 'background', name: track.name, blob: track.blob, volume: entry.volume, loop: entry.loop });
    });

    volumeInput.addEventListener('input', async () => {
      const vol = Number(volumeInput.value);
      volumeLabel.textContent = `${vol}%`;
      entry.volume = vol;
      audio.volume = effectiveBgVolume(vol);
      await DramaDB.put({ id: track.id, category: 'background', name: track.name, blob: track.blob, volume: vol, loop: entry.loop });
    });

    row.querySelector('[data-action="remove"]').addEventListener('click', async () => {
      audio.pause();
      URL.revokeObjectURL(audio.src);
      state.background.delete(track.id);
      await DramaDB.remove(track.id);
      row.remove();
    });

    if (autoplay) {
      audio.play().catch(() => { /* el navegador puede bloquear autoplay; el usuario puede darle a play */ });
    }
  }

  els.backgroundInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      const track = { id: genId(), category: 'background', name: file.name, blob: file, volume: 100, loop: true };
      await DramaDB.put(track);
      addBackgroundTrack(track, true);
    }
    e.target.value = '';
  });

  els.backgroundMasterVolume.addEventListener('input', () => {
    masterBgVolume = Number(els.backgroundMasterVolume.value);
    els.backgroundMasterVolumeLabel.textContent = `${masterBgVolume}%`;
    localStorage.setItem('drama-master-bg-volume', String(masterBgVolume));
    for (const entry of state.background.values()) {
      entry.audio.volume = effectiveBgVolume(entry.volume);
    }
  });

  // ---------- EFECTOS DE SONIDO ----------

  function addEffect(track) {
    const url = URL.createObjectURL(track.blob);
    const entry = { ...track, url };
    state.effects.set(track.id, entry);

    const row = document.createElement('div');
    row.className = 'effect-item';
    row.dataset.id = track.id;
    row.innerHTML = `
      <div class="track-row">
        <button class="effect-trigger" data-action="trigger">🔊 ${escapeHtml(track.name)}</button>
        <button class="remove-btn" data-action="remove" title="Quitar">✕</button>
      </div>
      <div class="track-row volume-row">
        <span class="icon">🔉</span>
        <input type="range" min="0" max="100" value="${track.volume}" class="volume" data-action="volume">
        <span class="volume-label">${track.volume}%</span>
      </div>
    `;
    els.effectsList.appendChild(row);

    const volumeInput = row.querySelector('[data-action="volume"]');
    const volumeLabel = row.querySelector('.volume-label');

    row.querySelector('[data-action="trigger"]').addEventListener('click', () => {
      const audio = new Audio(entry.url);
      audio.volume = entry.volume / 100;
      state.activeEffectAudios.add(audio);
      audio.addEventListener('ended', () => state.activeEffectAudios.delete(audio));
      audio.play().catch(() => {});
    });

    volumeInput.addEventListener('input', async () => {
      const vol = Number(volumeInput.value);
      volumeLabel.textContent = `${vol}%`;
      entry.volume = vol;
      await DramaDB.put({ id: track.id, category: 'effect', name: track.name, blob: track.blob, volume: vol });
    });

    row.querySelector('[data-action="remove"]').addEventListener('click', async () => {
      URL.revokeObjectURL(entry.url);
      state.effects.delete(track.id);
      await DramaDB.remove(track.id);
      row.remove();
    });
  }

  els.effectInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      const track = { id: genId(), category: 'effect', name: file.name, blob: file, volume: 80 };
      await DramaDB.put(track);
      addEffect(track);
    }
    e.target.value = '';
  });

  // ---------- DETENER TODO ----------

  els.stopAllBtn.addEventListener('click', () => {
    narratorAudio.pause();
    for (const entry of state.background.values()) entry.audio.pause();
    for (const audio of state.activeEffectAudios) audio.pause();
    state.activeEffectAudios.clear();
  });

  // ---------- UTIL ----------

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ---------- INICIALIZACIÓN ----------

  async function init() {
    els.backgroundMasterVolume.value = masterBgVolume;
    els.backgroundMasterVolumeLabel.textContent = `${masterBgVolume}%`;
    els.narratorVolume.value = narratorVolume;
    els.narratorVolumeLabel.textContent = `${narratorVolume}%`;
    els.narratorAutoAdvance.checked = narratorAutoAdvance;

    const tracks = await DramaDB.getAll();
    const narratorTracks = [];
    for (const track of tracks) {
      if (track.category === 'narrator') narratorTracks.push(track);
      else if (track.category === 'background') addBackgroundTrack(track, false);
      else if (track.category === 'effect') addEffect(track);
    }
    narratorTracks.sort((a, b) => a.order - b.order);
    state.narratorLines = narratorTracks;
    renderNarratorList();
    if (state.narratorLines.length) loadNarratorLine(state.narratorLines[0].id, false);
  }

  init();
})();
