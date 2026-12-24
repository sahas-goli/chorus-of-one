/**
 * Keyboard and pointer input. Translates raw events into game commands and reports which
 * kind of input was used, so the hints can show the matching controls.
 */
import { keyToCommand, swipeDirection, MOVES } from './model.js';

const INTERACTIVE = 'button, a, input, select, textarea, summary, [role="button"]';

/**
 * @param {object} options
 * @param {(command: string, source: 'keyboard'|'touch'|'mouse', repeat?: boolean, at?: number) => void} options.onCommand
 *   repeat is true for the auto-repeat of a held key (only undo repeats); at is when the key
 *   went down, on the clock of performance.now()
 * @param {() => boolean} options.isBlocked true while a dialog is open
 */
export function attachKeyboard({ onCommand, isBlocked }) {
  const handler = (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isBlocked()) return;
    const command = keyToCommand(event.key, event.code);
    if (!command) return;
    const target = event.target instanceof Element ? event.target : null;
    const onControl = target?.closest(INTERACTIVE);
    // Space and Enter belong to a focused control, as the platform expects.
    if (onControl && (command === 'W' || command === 'continue')) return;
    if (target?.closest('input, textarea, select')) return;
    if (event.repeat && command !== 'undo') {
      if (MOVES.includes(command)) event.preventDefault();
      return;
    }
    event.preventDefault();
    onCommand(command, 'keyboard', Boolean(event.repeat), event.timeStamp);
  };
  window.addEventListener('keydown', handler);
  return () => window.removeEventListener('keydown', handler);
}

/**
 * Swipe on the stage to move, tap to wait. A mouse may drag to move, but a mouse click
 * is not a wait.
 * @param {HTMLElement} element
 * @param {(command: string, source: 'touch'|'mouse', at: number) => void} onCommand
 *   at is the moment the gesture was meant for: a tap when the finger lands, a swipe halfway
 */
export function attachStagePointer(element, onCommand) {
  let start = null;
  const down = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp };
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      /* capture is a nicety */
    }
  };
  const up = (event) => {
    if (!start || start.id !== event.pointerId) return;
    const gesture = swipeDirection(event.clientX - start.x, event.clientY - start.y, event.timeStamp - start.t);
    const at = gesture === 'W' ? start.t : (start.t + event.timeStamp) / 2;
    start = null;
    if (!gesture) return;
    event.preventDefault();
    // A tap is reported as 'tap': the flow decides what it means (a touch tap waits a
    // beat during play; a mouse click never does; both only skip cards that play by
    // themselves).
    onCommand(gesture === 'W' ? 'tap' : gesture, event.pointerType === 'mouse' ? 'mouse' : 'touch', at);
  };
  const cancel = () => {
    start = null;
  };
  element.addEventListener('pointerdown', down);
  element.addEventListener('pointerup', up);
  element.addEventListener('pointercancel', cancel);
  return () => {
    element.removeEventListener('pointerdown', down);
    element.removeEventListener('pointerup', up);
    element.removeEventListener('pointercancel', cancel);
  };
}
