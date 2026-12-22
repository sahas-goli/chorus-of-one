/**
 * Boot, screens and settings. The play screen itself lives in play.js.
 */
import { parseLevel } from '../core/level.js';
import { createAudio } from './audio.js';
import { attachKeyboard } from './input.js';
import { ICONS, rosette } from './icons.js';
import { Attract } from './attract.js';
import { ribbonKinds } from './flow.js';
import { escapeHtml, groupByAct, nextSceneIndex, pickAttractScene, roman, unlockedFlags } from './model.js';
import { PlayScreen } from './play.js';
import { TitleRenderer, drawThumbnail } from './render.js';
import { createStore, defaultSave, progressSummary, recordSolve, setProgress } from './storage.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
function safeLocalStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

async function loadLevels() {
  const module = await import('../levels.js');
  const defs = module.LEVELS ?? module.default ?? [];
  const levels = defs.map((def) => parseLevel(def));
  if (levels.length === 0) throw new Error('No scenes found');
  return { defs, levels };
}

function boot({ defs, levels }) {
  const store = createStore(safeLocalStorage());
  const ids = levels.map((level) => level.id);
  let save = store.load(ids);
  const motionQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced = () => save.settings.reducedMotion ?? Boolean(motionQuery?.matches);
  const audio = createAudio({ muted: save.settings.muted });
  const live = $('live');
  let screen = 'loading';
  let returnTo = 'title';

  const persist = () => store.save(save);
  const announce = (text) => {
    live.textContent = '';
    // A fresh node makes screen readers repeat identical messages.
    requestAnimationFrame(() => {
      live.textContent = text;
    });
  };
  const applyMotion = () => {
    document.documentElement.dataset.motion = reduced() ? 'reduced' : 'full';
  };
  motionQuery?.addEventListener?.('change', applyMotion);
  applyMotion();

  /* ------------------------------------------------------------- mute */
  const muteButton = $('btn-mute');
  const syncMute = () => {
    const muted = save.settings.muted;
    muteButton.innerHTML = muted ? ICONS.soundOff : ICONS.soundOn;
    muteButton.setAttribute('aria-pressed', String(muted));
    muteButton.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    muteButton.title = muted ? 'Unmute (M)' : 'Mute (M)';
    $('set-sound').checked = !muted;
  };
  const setMuted = (muted) => {
    save.settings.muted = muted;
    audio.setMuted(muted);
    persist();
    syncMute();
    if (!muted) audio.play('ui');
  };
  muteButton.addEventListener('click', (event) => {
    audio.unlock();
    if (event.detail > 0) muteButton.blur();
    setMuted(!save.settings.muted);
  });

  /* ------------------------------------------------------------- play */
  const play = new PlayScreen({
    defs,
    levels,
    audio,
    announce,
    getSettings: () => ({ reduced: reduced(), seenControls: save.settings.seenControls }),
    onSolved: (index, ribbons, steps) => {
      save = setProgress(recordSolve(save, ids[index], ribbons, steps), ids[index], null);
      save.settings.seenControls = true;
      persist();
    },
    // One rehearsal is kept: the scene being played. It comes back on reload or re-entry.
    onProgress: (index, progress) => {
      if (!progress && save.progress?.id !== ids[index]) return;
      save = setProgress(save, ids[index], progress);
      persist();
    },
    getProgress: (index) => (save.progress?.id === ids[index] ? save.progress : null),
    onExit: (where) => {
      if (where === 'finale') show('credits', { finale: true });
      else show('select');
    },
  });

  /* ---------------------------------------------------------- screens */
  const screens = ['loading', 'title', 'select', 'play', 'credits'];
  const titleRenderer = new TitleRenderer($('title-canvas'));
  const attractIndex = pickAttractScene(levels);
  const attract = attractIndex >= 0 ? new Attract($('attract-canvas'), levels[attractIndex]) : null;
  if (!attract) $('attract').hidden = true;
  let lastTitleDraw = -Infinity;

  function show(name, options = {}) {
    if (screen === 'play' && name !== 'play') play.leave();
    screen = name;
    for (const id of screens) $(`screen-${id}`).hidden = id !== name;
    document.body.dataset.screen = name;
    if (name === 'title') {
      attract?.restart();
      const done = ids.filter((id) => save.solved[id]).length;
      $('btn-play').textContent = done === 0 ? 'Play' : done === ids.length ? 'Play again' : 'Continue';
      $('btn-play').focus({ preventScroll: true });
    } else if (name === 'select') {
      buildSelect();
      const target = document.querySelector('.scene-card.current') ?? document.querySelector('.scene-card:not([disabled])');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center' });
    } else if (name === 'credits') {
      $('finale-line').hidden = !options.finale;
      $('credits-heading').textContent = options.finale ? 'Curtain call' : 'Credits';
      $('screen-credits').scrollTop = 0;
      document.querySelector('#screen-credits .icon-btn').focus({ preventScroll: true });
    } else if (name === 'play') {
      play.loadScene(options.index, { fresh: Boolean(options.fresh) });
    }
  }

  function buildSelect() {
    const open = unlockedFlags(ids, save.solved, save.settings.unlockAll);
    const current = nextSceneIndex(ids, save.solved, save.settings.unlockAll);
    const summary = progressSummary(save, levels);
    $('select-progress').textContent = `${summary.solved} of ${summary.total} scenes solved · ${summary.ribbons} of ${summary.ribbonTotal} ribbons`;
    const host = $('select-acts');
    host.innerHTML = '';
    const actNames = {
      1: 'Rehearsal: marks, takes and held doors',
      2: 'Props: crates, plates and tight timing',
      3: 'Tapes: locked takes you can only get in the way of',
    };
    for (const group of groupByAct(levels)) {
      const section = document.createElement('section');
      section.className = 'act';
      section.innerHTML = `<h3 class="act-title"><span>Act ${roman(group.act)}</span>${actNames[group.act] ? `<small>${actNames[group.act]}</small>` : ''}</h3>`;
      const grid = document.createElement('div');
      grid.className = 'scene-grid';
      for (const { index, number, level } of group.scenes) {
        const entry = save.solved[level.id];
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `scene-card${entry ? ' solved' : ''}${index === current && !entry ? ' current' : ''}`;
        card.dataset.index = String(index);
        if (!open[index]) {
          card.disabled = true;
          card.classList.add('locked');
          card.setAttribute('aria-label', `Scene ${number}, locked. Solve the scene before it to open this one.`);
          card.innerHTML = `<span class="thumb thumb-locked">${ICONS.lock}</span><span class="card-no">Scene ${number}</span><span class="card-title">Locked</span>`;
        } else {
          const tapes = level.given.length;
          const kinds = ribbonKinds(level);
          const firstKind = kinds[0];
          const firstEarned = Boolean(entry && (level.improv ? entry.improv : entry.clean));
          const hasBrisk = kinds.includes('brisk');
          const briskEarned = hasBrisk && Boolean(entry?.brisk);
          const firstName = level.improv ? 'Improv' : 'Clean';
          const status = entry
            ? `Solved. ${firstName} ribbon ${firstEarned ? 'earned' : 'not earned'}${hasBrisk ? `, Brisk ribbon ${briskEarned ? 'earned' : 'not earned'}` : ''}.`
            : 'Not solved yet.';
          card.setAttribute('aria-label', `Scene ${number}: ${level.title}. ${tapes ? `${tapes} of ${level.roles} roles on tape. ` : ''}${status}`);
          card.innerHTML = `<canvas class="thumb" aria-hidden="true"></canvas>
            <span class="card-no">Scene ${number}${entry ? '<span class="solved-tick" aria-hidden="true">✓</span>' : ''}</span>
            <span class="card-title">${escapeHtml(level.title)}</span>
            <span class="card-meta">${level.roles} role${level.roles === 1 ? '' : 's'}${tapes ? ` · <span class="tape-inline">${ICONS.tape}${tapes} on tape</span>` : ` · ${level.beats} beats`}</span>
            <span class="card-ribbons" aria-hidden="true">${rosette(firstKind, firstEarned)}${hasBrisk ? rosette('brisk', briskEarned) : ''}</span>`;
          drawThumbnail(card.querySelector('canvas'), level);
        }
        grid.append(card);
      }
      section.append(grid);
      host.append(section);
    }
  }

  $('select-acts').addEventListener('click', (event) => {
    const card = event.target instanceof Element ? event.target.closest('.scene-card') : null;
    if (!card || card.disabled) return;
    audio.play('ui');
    show('play', { index: Number(card.dataset.index) });
  });

  $('btn-play').addEventListener('click', () => {
    audio.play('ui');
    show('play', { index: nextSceneIndex(ids, save.solved, save.settings.unlockAll) });
  });
  $('btn-scenes').addEventListener('click', () => {
    audio.play('ui');
    show('select');
  });
  $('btn-credits').addEventListener('click', () => {
    audio.play('ui');
    show('credits');
  });
  for (const button of document.querySelectorAll('[data-nav="title"]')) {
    if (button.classList.contains('icon-btn')) button.innerHTML = ICONS.back;
    button.addEventListener('click', () => {
      audio.play('ui');
      show('title');
    });
  }

  /* ---------------------------------------------------------- dialogs */
  const settingsDialog = $('dlg-settings');
  const menuDialog = $('dlg-menu');
  const dialogOpen = () => settingsDialog.open || menuDialog.open;
  // The scene stands still while a dialog is open: no curtain, card or replay runs on.
  const syncPause = () => play.setPaused(dialogOpen());
  let resetArmed = false;

  function openSettings(from) {
    returnTo = from;
    resetArmed = false;
    $('btn-reset').textContent = 'Reset progress';
    $('reset-note').textContent = '';
    $('set-sound').checked = !save.settings.muted;
    $('set-motion').checked = reduced();
    $('set-unlock').checked = save.settings.unlockAll;
    settingsDialog.showModal();
    syncPause();
  }
  $('btn-settings').addEventListener('click', () => {
    audio.play('ui');
    openSettings('title');
  });
  $('set-sound').addEventListener('change', (event) => setMuted(!event.target.checked));
  $('set-motion').addEventListener('change', (event) => {
    save.settings.reducedMotion = event.target.checked;
    persist();
    applyMotion();
  });
  $('set-unlock').addEventListener('change', (event) => {
    save.settings.unlockAll = event.target.checked;
    persist();
    if (screen === 'select') buildSelect();
  });
  $('btn-reset').addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      $('btn-reset').textContent = 'Really reset?';
      $('reset-note').textContent = 'This forgets every solved scene, ribbon and rehearsal. Sound and motion settings stay. Press again to confirm.';
      return;
    }
    resetArmed = false;
    const settings = { ...save.settings, unlockAll: false, seenControls: false };
    save = { ...defaultSave(), settings };
    persist();
    // Nothing on screen may refer to progress that no longer exists: back to the title.
    returnTo = 'title';
    settingsDialog.close();
    show('title');
    announce('Progress reset. Sound and motion settings were kept.');
  });
  settingsDialog.addEventListener('close', () => {
    if (returnTo === 'menu' && screen === 'play') openMenu();
    syncPause();
  });

  function openMenu() {
    if (screen !== 'play' || dialogOpen()) return;
    menuDialog.returnValue = 'resume';
    menuDialog.showModal();
    syncPause();
  }
  menuDialog.addEventListener('close', () => {
    const choice = menuDialog.returnValue;
    syncPause();
    if (choice === 'restart') play.loadScene(play.index, { fresh: true });
    else if (choice === 'scenes') show('select');
    else if (choice === 'title') show('title');
    else if (choice === 'settings') openSettings('menu');
  });
  menuDialog.addEventListener('cancel', () => {
    menuDialog.returnValue = 'resume';
  });
  $('btn-menu').innerHTML = ICONS.menu;
  $('btn-menu').addEventListener('click', (event) => {
    if (event.detail > 0) $('btn-menu').blur();
    audio.play('ui');
    openMenu();
  });

  /* ------------------------------------------------------------ input */
  const unlockAudio = () => audio.unlock();
  window.addEventListener('pointerdown', unlockAudio, { capture: true });
  window.addEventListener('keydown', unlockAudio, { capture: true });

  attachKeyboard({
    isBlocked: dialogOpen,
    onCommand: (command, source) => {
      if (command === 'mute') {
        setMuted(!save.settings.muted);
        return;
      }
      if (screen === 'play') {
        if (command === 'menu') openMenu();
        else play.command(command, source);
      } else if (command === 'menu' && (screen === 'select' || screen === 'credits')) {
        show('title');
      } else if (command === 'continue' && screen === 'title') {
        $('btn-play').click();
      }
    },
  });

  /* ------------------------------------------------------------- loop */
  function frame(now) {
    if (screen === 'play') play.frame();
    else if (screen === 'title') {
      // The curtain backdrop only sways gently: the curtain is cached and only the lights move, twenty times a second, and with
      // reduced motion it is drawn once per size.
      const still = reduced();
      if (titleRenderer.resize() || (!still && now - lastTitleDraw >= 50) || lastTitleDraw < 0) {
        lastTitleDraw = now;
        titleRenderer.draw(now, still);
      }
      attract?.frame(now, still);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  syncMute();
  show('title');

  if (params.get('test') === '1') {
    globalThis.__chorus = {
      get session() {
        return play.session;
      },
      get screen() {
        return screen;
      },
      levels: defs,
      loadScene(id, options = {}) {
        const index = typeof id === 'number' ? id : ids.indexOf(id);
        if (index < 0 || index >= levels.length) throw new Error(`Unknown scene ${id}`);
        show('play', { index, fresh: Boolean(options.fresh) });
        return play.summary();
      },
      solveWith: (scripts) => play.solveWith(scripts),
      attract: () => (attract ? { sceneId: attract.level.id, beat: attract.beat, still: attract.still } : null),
      progress: () => save.progress,
      skip: () => play.skip(),
      state: () => ({ screen, solved: Object.keys(save.solved), ...play.summary() }),
    };
  }
}

loadLevels()
  .then(boot)
  .catch((error) => {
    const host = $('screen-loading');
    host.innerHTML = '<p>The stage could not be set. Please reload the page.</p>';
    host.hidden = false;
    console.error(error);
  });
