/**
 * Boot, screens and settings. The play screen itself lives in play.js.
 */
import { parseLevel } from '../core/level.js';
import { createAudio } from './audio.js';
import { attachKeyboard } from './input.js';
import { ICONS, rosette } from './icons.js';
import { Attract } from './attract.js';
import { ribbonKinds } from './flow.js';
import { goalOf } from './handoff.js';
import { ACTS, actReturnIndex, actStarts, creditsLine, escapeHtml, finaleLength, finaleLine, finaleMoment, groupByAct, nextSceneIndex, pickAttractScene, resumeIndex, roman, unlockedFlags } from './model.js';
import { PlayScreen } from './play.js';
import { FinaleRenderer, TitleRenderer, drawThumbnail } from './render.js';
import { createStore, defaultSave, progressSummary, recordSkip, recordSolve, setHelp, setProgress } from './storage.js';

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
  // A link with ?tempo=1 opens the game with "Play in tempo" switched on, ?tempo=0 with it off.
  if (params.get('tempo') === '1') save.settings.tempo = true;
  if (params.get('tempo') === '0') save.settings.tempo = false;
  const audio = createAudio({ muted: save.settings.muted, music: save.settings.music, effects: save.settings.effects });
  const live = $('live');
  let screen = 'loading';
  let returnTo = 'title';

  let warned = false;
  const persist = () => {
    if (store.save(save) || warned || screen !== 'play') return;
    warned = true;
    play.toast('Progress is only saved for this visit: this browser keeps no data for the page', 6000);
  };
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

  /* ---------------------------------------------------- play in tempo */
  const syncTempo = () => {
    const { tempo } = save.settings;
    $('btn-tempo').setAttribute('aria-checked', String(tempo));
    $('tempo-state').textContent = tempo ? 'on' : 'off';
    $('set-tempo').checked = tempo;
  };
  const setTempo = (tempo) => {
    save.settings.tempo = tempo;
    persist();
    syncTempo();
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
    getSettings: () => ({ reduced: reduced(), seenControls: save.settings.seenControls, tempo: save.settings.tempo }),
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
    // How stuck the player is in each scene, so that a nudge once offered stays offered.
    getHelp: (index) => save.help[ids[index]] ?? null,
    onHelp: (index, help) => {
      save = setHelp(save, ids[index], help);
      persist();
    },
    // The par is shown in the status line, and old nudges stay out of sight, once a scene is solved.
    isSolved: (index) => Boolean(save.solved[ids[index]]),
    onSkip: (index) => {
      save = setProgress(recordSkip(save, ids[index]), ids[index], null);
      persist();
    },
    onExit: (where) => {
      if (where === 'finale') show('finale');
      else show('select');
    },
  });

  /* ---------------------------------------------------------- screens */
  const screens = ['loading', 'title', 'select', 'play', 'finale', 'credits'];
  const finaleRenderer = new FinaleRenderer($('finale-canvas'));
  const goals = levels.map(goalOf);
  const cast = Math.max(...levels.map((level) => level.roles));
  // The curtain call: when it began, what has been heard, and whether it has come to rest.
  const finale = { startedAt: null, applauded: false, done: false, drawn: false };
  const titleRenderer = new TitleRenderer($('title-canvas'));
  const attractIndex = pickAttractScene(levels);
  const attract = attractIndex >= 0 ? new Attract($('attract-canvas'), levels[attractIndex]) : null;
  if (!attract) $('attract').hidden = true;
  let lastTitleDraw = -Infinity;

  // The first scene of each act is open from the start; inside an act scenes open in order.
  const starts = actStarts(levels);
  const openScenes = () => unlockedFlags(ids, save.solved, save.settings.unlockAll, save.skipped, starts);
  const nextScene = () => nextSceneIndex(ids, save.solved, save.settings.unlockAll, save.skipped, starts);
  // The first scene with a tape: where the title's "Jump to Act III" leads.
  const tapeIndex = levels.findIndex((level) => level.given.length > 0);

  /** The scene with a saved rehearsal, or -1. */
  const rehearsing = () => resumeIndex(ids, save.progress, openScenes());
  /** The scene the title's main button opens: a saved rehearsal first. */
  const continueIndex = () => {
    const resume = rehearsing();
    return resume >= 0 ? resume : nextScene();
  };
  /**
   * Where the link under the title's buttons leads, or -1 when it is not shown. Until the
   * first tape scene is solved it is the jump to that scene. After that it is the way back
   * to the next open unsolved scene of that act, for as long as the main button leads
   * somewhere else (Y03).
   */
  const jumpIndex = () => {
    if (tapeIndex <= 0) return -1;
    if (!save.solved[ids[tapeIndex]]) return tapeIndex;
    const back = actReturnIndex(levels, levels[tapeIndex].act ?? 1, save.solved, openScenes(), save.skipped);
    return back === continueIndex() ? -1 : back;
  };

  function show(name, options = {}) {
    if (screen === 'play' && name !== 'play') play.leave();
    // The title piece goes on over the scene list, the curtain call over the credits after it.
    if (name === 'play') audio.piece(null);
    else if (name === 'finale') audio.piece('curtain');
    else if (name === 'title' && !['select', 'credits'].includes(screen)) audio.piece('title');
    screen = name;
    for (const id of screens) $(`screen-${id}`).hidden = id !== name;
    document.body.dataset.screen = name;
    if (name === 'title') {
      attract?.restart();
      const done = ids.filter((id) => save.solved[id]).length;
      const begun = done > 0 || Object.keys(save.skipped).length > 0;
      // A rehearsal in progress comes first, even when every scene is solved.
      $('btn-play').textContent = rehearsing() >= 0 ? 'Continue' : !begun ? 'Play' : done === ids.length ? 'Play again' : 'Continue';
      // The way straight to the tapes is offered until its scene has been solved; after
      // that the same line is the way back into that act.
      const jump = jumpIndex();
      $('title-jump').hidden = jump < 0;
      if (jump >= 0) {
        const act = roman(levels[tapeIndex].act ?? 1);
        const back = jump !== tapeIndex;
        $('title-jump-lead').textContent = back ? 'Where you left off: ' : 'Short of time? ';
        $('title-jump-more').hidden = back;
        $('btn-jump').textContent = back ? `Back to Act ${act}` : `Jump to Act ${act}: locked tapes`;
        $('btn-jump').title = back
          ? `Opens the next unsolved scene of Act ${act}.`
          : `Opens the first scene of Act ${act}. Acts I and II teach the takes, plates, doors and crates it builds on.`;
      }
      $('btn-play').focus({ preventScroll: true });
    } else if (name === 'select') {
      buildSelect();
      const target = document.querySelector('.scene-card.current') ?? document.querySelector('.scene-card:not([disabled])');
      // Start at the top, so the heading is in view, and scroll only as far as it takes to
      // bring the scene that has the focus into view.
      window.scrollTo(0, 0);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    } else if (name === 'finale') {
      Object.assign(finale, { startedAt: null, applauded: false, drawn: false });
      setFinaleDone(false);
      const line = finaleLine(progressSummary(save, levels));
      $('finale-ribbons').textContent = line;
      $('finale-text').classList.remove('shown');
      $('btn-finale').focus({ preventScroll: true });
      announce(`Curtain call. The whole company takes a bow. ${line}`);
    } else if (name === 'credits') {
      $('finale-line').hidden = !options.finale;
      $('finale-line').textContent = creditsLine(progressSummary(save, levels));
      $('credits-heading').textContent = options.finale ? 'Curtain call' : 'Credits';
      $('screen-credits').scrollTop = 0;
      document.querySelector('#screen-credits .icon-btn').focus({ preventScroll: true });
    } else if (name === 'play') {
      // A button of the screen just left must not keep the focus, or it would swallow Enter.
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
      play.loadScene(options.index, { fresh: Boolean(options.fresh), act: Boolean(options.act) });
    }
  }

  /** "Props: crates, plates and tight timing" under an act's number on the Scenes page. */
  const actNote = (number) => {
    const act = ACTS[number];
    return act ? `<small>${act.name}: ${act.line.charAt(0).toLowerCase()}${act.line.slice(1, -1)}</small>` : '';
  };

  function buildSelect() {
    const open = openScenes();
    const current = nextScene();
    const resume = rehearsing();
    const summary = progressSummary(save, levels);
    const landed = ids.filter((id) => save.solved[id]?.handoff).length;
    const { tempo } = save.settings;
    $('select-progress').textContent = `${summary.solved} of ${summary.total} scenes solved${summary.skipped ? ` · ${summary.skipped} skipped` : ''} · ${summary.ribbons} of ${summary.ribbonTotal} ribbons${tempo || landed ? ` · ${landed} of ${goals.filter(Boolean).length} handoffs in tempo` : ''}`;
    const host = $('select-acts');
    host.innerHTML = '';
    for (const group of groupByAct(levels)) {
      const section = document.createElement('section');
      section.className = 'act';
      section.innerHTML = `<h3 class="act-title"><span>Act ${roman(group.act)}</span>${actNote(group.act)}</h3>`;
      const grid = document.createElement('div');
      grid.className = 'scene-grid';
      for (const { index, number, level } of group.scenes) {
        const entry = save.solved[level.id];
        const skipped = !entry && Boolean(save.skipped[level.id]);
        const card = document.createElement('button');
        card.type = 'button';
        const inRehearsal = index === resume;
        card.className = `scene-card${entry ? ' solved' : ''}${skipped ? ' skipped' : ''}${inRehearsal ? ' rehearsing' : ''}${(resume >= 0 ? inRehearsal : index === current && !entry) ? ' current' : ''}`;
        card.dataset.index = String(index);
        if (!open[index]) {
          card.disabled = true;
          card.classList.add('locked');
          card.setAttribute('aria-label', `Scene ${number}, locked. Solve or skip the scene before it to open this one.`);
          card.title = 'Solve or skip the scene before it to open this one';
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
            ? `Solved. ${firstName} ribbon ${firstEarned ? 'earned' : 'not earned'}${hasBrisk ? `, Brisk ribbon ${briskEarned ? 'earned' : 'not earned'}` : ''}.${entry.inTime ? ' Played in time.' : ''}${entry.handoff ? ' Handoff landed.' : ''}`
            : skipped ? 'Skipped, not solved yet.' : 'Not solved yet.';
          card.setAttribute('aria-label', `Scene ${number}: ${level.title}. ${tapes ? `${tapes} of ${level.roles} roles on tape. ` : ''}${status}${inRehearsal ? ' A rehearsal is in progress.' : ''}`);
          card.innerHTML = `<canvas class="thumb" aria-hidden="true"></canvas>
            <span class="card-no">Scene ${number}${entry ? '<span class="solved-tick" aria-hidden="true">✓</span>' : ''}${skipped ? '<span class="skipped-tag" aria-hidden="true">Skipped</span>' : ''}${inRehearsal ? '<span class="skipped-tag rehearsing-tag" aria-hidden="true">In rehearsal</span>' : ''}</span>
            <span class="card-title">${escapeHtml(level.title)}</span>
            <span class="card-meta">${level.roles} role${level.roles === 1 ? '' : 's'}${tapes ? ` · <span class="tape-inline">${ICONS.tape}${tapes} on tape</span>` : ` · ${level.beats} beats`}</span>
            <span class="card-ribbons" aria-hidden="true">${rosette(firstKind, firstEarned)}${hasBrisk ? rosette('brisk', briskEarned) : ''}${entry?.inTime ? ICONS.note : ''}${entry?.handoff || (tempo && goals[index]) ? `<span class="card-handoff${entry?.handoff ? '' : ' owed'}">${ICONS.handoff}</span>` : ''}</span>`;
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
    show('play', { index: Number(card.dataset.index), act: true });
  });

  // A switch, dressed as a menu button: the second way to play, right under the first.
  $('btn-tempo').innerHTML = `${ICONS.note}<span>Play in tempo: <b id="tempo-state">off</b></span>`;
  $('btn-tempo').addEventListener('click', () => {
    setTempo(!save.settings.tempo);
    audio.play('ui');
  });
  $('btn-play').addEventListener('click', () => {
    audio.play('ui');
    show('play', { index: continueIndex(), act: true });
  });
  $('btn-jump').addEventListener('click', () => {
    const jump = jumpIndex();
    if (jump < 0) return;
    audio.play('ui');
    show('play', { index: jump, act: true });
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

  // The curtain call is skippable at any moment: its first button, Enter or Escape. Once the
  // bows are taken the ways on to the scenes and the title stand beside it.
  const endFinale = () => {
    audio.play('ui');
    show('credits', { finale: true });
  };
  $('btn-finale').addEventListener('click', endFinale);
  for (const [id, where] of [['btn-finale-scenes', 'select'], ['btn-finale-title', 'title'], ['btn-credits-scenes', 'select']]) {
    $(id).addEventListener('click', () => {
      audio.play('ui');
      show(where);
    });
  }
  const setFinaleDone = (done) => {
    finale.done = done;
    $('btn-finale').textContent = done ? 'Credits' : 'Skip';
    for (const id of ['btn-finale-scenes', 'btn-finale-title']) $(id).hidden = !done;
  };

  /* ---------------------------------------------------------- dialogs */
  const settingsDialog = $('dlg-settings');
  const menuDialog = $('dlg-menu');
  const dialogOpen = () => settingsDialog.open || menuDialog.open;
  // The scene stands still while a dialog is open: no curtain, card or replay runs on.
  const syncPause = () => play.setPaused(dialogOpen() || document.hidden);
  // So does it, and all sound with it, while the tab is hidden.
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    audio.setHidden(document.hidden);
    // The curtain call waits with its music.
    if (document.hidden) hiddenAt = performance.now();
    else if (hiddenAt !== null) {
      if (finale.startedAt !== null) finale.startedAt += performance.now() - hiddenAt;
      hiddenAt = null;
    }
    syncPause();
  });
  let resetArmed = false;

  function openSettings(from) {
    returnTo = from;
    resetArmed = false;
    $('btn-reset').textContent = 'Reset progress';
    $('reset-note').textContent = '';
    $('set-sound').checked = !save.settings.muted;
    $('set-music').checked = save.settings.music;
    $('set-effects').checked = save.settings.effects;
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
  for (const kind of ['music', 'effects']) {
    $(`set-${kind}`).addEventListener('change', (event) => {
      save.settings[kind] = event.target.checked;
      audio.setOn(kind, event.target.checked);
      persist();
    });
  }
  $('set-tempo').addEventListener('change', (event) => setTempo(event.target.checked));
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
  // Audio may only start on a gesture the browser counts as one (audio.js checks): Escape,
  // for instance, is a key press but not an activation, and must not wake the context.
  const unlockAudio = (event) => audio.unlock(event);
  window.addEventListener('pointerdown', unlockAudio, { capture: true });
  window.addEventListener('keydown', unlockAudio, { capture: true });

  attachKeyboard({
    isBlocked: dialogOpen,
    onCommand: (command, source, repeat, at) => {
      if (command === 'mute') {
        setMuted(!save.settings.muted);
        return;
      }
      if (screen === 'play') {
        if (command === 'menu') openMenu();
        else play.command(command, source, repeat, at);
      } else if (screen === 'finale') {
        if (command === 'menu' || command === 'continue') endFinale();
      } else if (command === 'menu' && (screen === 'select' || screen === 'credits')) {
        show('title');
      } else if (command === 'continue' && screen === 'title') {
        $('btn-play').click();
      }
    },
  });

  /* ------------------------------------------------------------- loop */
  function frame(now) {
    // Asked for first, so that nothing that goes wrong in one frame can stop the next.
    requestAnimationFrame(frame);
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
    } else if (screen === 'finale') {
      const still = reduced();
      if (finale.startedAt === null) finale.startedAt = now;
      const moment = finaleMoment(now - finale.startedAt, cast, still);
      const resized = finaleRenderer.resize();
      // Drawn until the applause has died down and the last piece of confetti has fallen
      // out of the picture, however tall the stage is.
      if (resized || !finale.done || !finale.drawn || (!still && (moment.applause > 0 || finaleRenderer.falling))) {
        finaleRenderer.draw(moment, now, still);
        finale.drawn = true;
      }
      if (moment.line) $('finale-text').classList.add('shown');
      if ((moment.applause > 0 || still) && !finale.applauded) {
        finale.applauded = true;
        audio.play('applause', { seconds: 5.5 });
        // The curtain call has music of its own; the fanfare stands in for it.
        if (!save.settings.music) audio.play('fanfare');
      }
      if (moment.done && !finale.done) setFinaleDone(true);
    }
  }
  requestAnimationFrame(frame);

  syncMute();
  syncTempo();
  // The ?tempo=1 link takes a new player straight to the first scene with a handoff to land.
  const begun = [save.solved, save.skipped].some((kept) => Object.keys(kept).length) || save.progress;
  if (params.get('tempo') === '1' && !begun) show('play', { index: goals.findIndex(Boolean) });
  else show('title');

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
        show('play', { index, fresh: Boolean(options.fresh), act: Boolean(options.act) });
        return play.summary();
      },
      solveWith: (scripts) => play.solveWith(scripts),
      attract: () => (attract ? { sceneId: attract.level.id, beat: attract.beat, still: attract.still } : null),
      finale: () => ({ done: finale.done, length: finaleLength(cast, reduced()) }),
      save: () => save,
      progress: () => save.progress,
      skip: () => play.skip(),
      actorRects: () => play.actorRects(),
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
