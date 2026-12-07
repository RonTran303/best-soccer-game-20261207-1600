// Keyboard and mouse input, read every frame. Movement is WASD or arrows; the ball
// is played with Space (hold to charge a shot, release to strike), X to pass,
// Shift to sprint, S to slide-tackle, Q to switch player, P to pause, M to mute,
// R to restart, Enter to start. Clicking the pitch shoots toward the cursor.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;
export const ACTION_SWITCH = 16;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let mouse = { x: 0, y: 0, clicked: false, down: false };
  let shootHeld = false;
  let shootReleased = false;
  let passQueued = false;
  let slideQueued = false;

  function keyDown(event) {
    const code = event.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) event.preventDefault();
    if (event.repeat) return;
    keys.add(code);
    if (code === 'Enter' || code === 'Space') actions |= ACTION_CONFIRM;
    if (code === 'KeyP' || code === 'Escape') actions |= ACTION_PAUSE;
    if (code === 'KeyR') actions |= ACTION_RESTART;
    if (code === 'KeyM') actions |= ACTION_MUTE;
    if (code === 'KeyQ' || code === 'Tab') actions |= ACTION_SWITCH;
    if (code === 'Space') shootHeld = true;
    if (code === 'KeyX' || code === 'KeyK') passQueued = true;
    if (code === 'KeyL' || code === 'KeyC') slideQueued = true;
  }
  function keyUp(event) {
    keys.delete(event.code);
    if (event.code === 'Space') {
      shootHeld = false;
      shootReleased = true;
    }
  }
  function mouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 1280;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 720;
  }
  function mouseDown(event) {
    mouseMove(event);
    mouse.down = true;
    mouse.clicked = true;
    shootHeld = true;
  }
  function mouseUp() {
    mouse.down = false;
    if (shootHeld) {
      shootHeld = false;
      shootReleased = true;
    }
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('mousemove', mouseMove);
  canvas.addEventListener('mousedown', mouseDown);
  window.addEventListener('mouseup', mouseUp);

  return {
    direction() {
      let x = 0;
      let y = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
      if (x !== 0 && y !== 0) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      return { x, y };
    },
    get sprint() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
    takePass() {
      const queued = passQueued;
      passQueued = false;
      return queued;
    },
    takeSlide() {
      const queued = slideQueued;
      slideQueued = false;
      return queued;
    },
    get shootHeld() {
      return shootHeld;
    },
    takeShootRelease() {
      const released = shootReleased;
      shootReleased = false;
      return released;
    },
    takeMouseClick() {
      const clicked = mouse.clicked;
      mouse.clicked = false;
      return clicked ? { x: mouse.x, y: mouse.y } : null;
    },
    get mouse() {
      return mouse;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
