(() => {
  'use strict';

  const state = {
    narrator: null,       // { id, name, blob, volume, audio }
    background: new Map(), // id -> { id, name, blob, volume, audio }
    effects: new Map(),    // id -> { id, name, blob, volume, url }
    activeEffectAudios: new Set(),
  };

  const els = {
    narratorEmpty: document.getElementById('narrator-empty'),
    narratorTrack: document.getElementById('narrator-track'),
    narratorInput: document.getElementById('narrator-input'),
    narratorPlay: document.getElementById('narrator-play'),
    narratorName: document.getElementById('narrator-name'),
    narratorRemove: document.getElementById('narrator-remove'),
    narratorSeek: document.getElementById('narrator-seek'),
    narratorTime: document.getElementById('narrator-time'),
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

  function genId() {
    return (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random());
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // ---------- NARRADOR ----------

  function setupNarrator(track) {
    if (state.narrator && state.narrator.audio) {
      state.narrator.audio.pause();
      URL.revokeObjectURL(state.narrator.audio.src);
    }
    const url = URL.createObjectURL(track.blob);
    const audio = new Audio(url);
    audio.volume = track.volume / 100;

    state.narrator = { ...track, audio };

    els.narratorName.textContent = track.name;
    els.narratorVolume.value = track.volume;
    els.narratorVolumeLabel.textContent = `${track.volume}%`;
    els.narratorEmpty.classList.add('hidden');
    els.narratorTrack.classList.remove('hidden');
    els.narratorPlay.textContent = '▶️';

    audio.addEventListener('timeupdate', updateNarratorSeek);
    audio.addEventListener('loadedmetadata', updateNarratorSeek);
    audio.addEventListener('play', () => { els.narratorPlay.textContent = '⏸️'; });
    audio.addEventListener('pause', () => { els.narratorPlay.textContent = '▶️'; });
    audio.addEventListener('ended', () => { els.narratorPlay.textContent = '▶️'; });
  }

  function updateNarratorSeek() {
    const audio = state.narrator?.audio;
    if (!audio) return;
    const pct = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
    els.narratorSeek.value = pct;
    els.narratorTime.textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
  }

  els.narratorInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const track = { id: 'narrator', category: 'narrator', name: file.name, blob: file, volume: 100 };
    await DramaDB.put(track);
    setupNarrator(track);
    e.target.value = '';
  });

  els.narratorPlay.addEventListener('click', () => {
    const audio = state.narrator?.audio;
    if (!audio) return;
    if (audio.paused) audio.play(); else audio.pause();
  });

  els.narratorSeek.addEventListener('input', () => {
    const audio = state.narrator?.audio;
    if (!audio || !audio.duration) return;
    audio.currentTime = (els.narratorSeek.value / 100) * audio.duration;
  });

  els.narratorVolume.addEventListener('input', async () => {
    const vol = Number(els.narratorVolume.value);
    els.narratorVolumeLabel.textContent = `${vol}%`;
    if (state.narrator) {
      state.narrator.audio.volume = vol / 100;
      state.narrator.volume = vol;
      await DramaDB.put({ id: state.narrator.id, category: 'narrator', name: state.narrator.name, blob: state.narrator.blob, volume: vol });
    }
  });

  els.narratorRemove.addEventListener('click', async () => {
    if (!state.narrator) return;
    state.narrator.audio.pause();
    URL.revokeObjectURL(state.narrator.audio.src);
    await DramaDB.remove(state.narrator.id);
    state.narrator = null;
    els.narratorEmpty.classList.remove('hidden');
    els.narratorTrack.classList.add('hidden');
  });

  // ---------- SONIDOS DE FONDO ----------

  function effectiveBgVolume(trackVolume) {
    return (trackVolume / 100) * (masterBgVolume / 100);
  }

  function addBackgroundTrack(track, autoplay) {
    const url = URL.createObjectURL(track.blob);
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = effectiveBgVolume(track.volume);

    const entry = { ...track, audio };
    state.background.set(track.id, entry);

    const row = document.createElement('div');
    row.className = 'track';
    row.dataset.id = track.id;
    row.innerHTML = `
      <div class="track-row">
        <button class="play-btn" data-action="play">▶️</button>
        <span class="track-name">${escapeHtml(track.name)}</span>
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
    const volumeInput = row.querySelector('[data-action="volume"]');
    const volumeLabel = row.querySelector('.volume-label');

    playBtn.addEventListener('click', () => {
      if (audio.paused) audio.play(); else audio.pause();
    });
    audio.addEventListener('play', () => { playBtn.textContent = '⏸️'; });
    audio.addEventListener('pause', () => { playBtn.textContent = '▶️'; });

    volumeInput.addEventListener('input', async () => {
      const vol = Number(volumeInput.value);
      volumeLabel.textContent = `${vol}%`;
      entry.volume = vol;
      audio.volume = effectiveBgVolume(vol);
      await DramaDB.put({ id: track.id, category: 'background', name: track.name, blob: track.blob, volume: vol });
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
      const track = { id: genId(), category: 'background', name: file.name, blob: file, volume: 100 };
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
    if (state.narrator) state.narrator.audio.pause();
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

    const tracks = await DramaDB.getAll();
    for (const track of tracks) {
      if (track.category === 'narrator') setupNarrator(track);
      else if (track.category === 'background') addBackgroundTrack(track, false);
      else if (track.category === 'effect') addEffect(track);
    }
  }

  init();
})();
