import { RULES, SWIM, clamp } from './config.mjs';

/** Convert a thumb offset in screen pixels to the same forward-only aim used by the mouse.
 * A small drag turns at rest. A burst can also launch along the current heading from rest.
 */
function thumbAim(drag, player, burst) {
  const dx = drag ? drag.x - drag.originX : 0;
  const dy = drag ? drag.y - drag.originY : 0;
  const length = Math.hypot(dx, dy);
  if (length < 4 && !burst) return null;
  const angle = length < 4 ? player.angle : Math.atan2(dy, dx);
  const reach = burst ? 1 : clamp((length - 13) / (drag.radius - 13), 0, 1);
  const range = reach ? RULES.biteRange + reach * (SWIM.full - RULES.biteRange) : RULES.biteRange * .75;
  return { x: player.x + Math.cos(angle) * range, y: player.y + Math.sin(angle) * range };
}

/** Keep independent pointer ownership for swimming and sprinting. Taps survive between frames. */
export function createTouch() {
  let drag = null;
  let sprint = null;
  let kick = false;
  let kickUntil = 0;
  return {
    get drag() { return drag; },
    /** Anchor anywhere in open water. Extra fingers cannot take over a live stroke. */
    start(id, x, y, shortSide) {
      if (drag) return false;
      drag = { id, x, y, originX: x, originY: y, radius: clamp(shortSide * .13, 44, 66) };
      return true;
    },
    /** Let the anchor follow long drags so reversing never requires crossing the entire screen. */
    move(id, x, y) {
      if (drag?.id !== id) return;
      drag.x = x;
      drag.y = y;
      const dx = x - drag.originX;
      const dy = y - drag.originY;
      const length = Math.hypot(dx, dy);
      if (length > drag.radius) {
        drag.originX = x - drag.radius * dx / length;
        drag.originY = y - drag.radius * dy / length;
      }
    },
    burst(id) {
      if (sprint !== null) return;
      sprint = id;
      kick = true;
    },
    end(id, cancelled = false) {
      if (drag?.id === id) drag = null;
      if (sprint !== id) return;
      sprint = null;
      if (cancelled) {
        kick = false;
        kickUntil = 0;
      }
    },
    reset() {
      drag = null;
      sprint = null;
      kick = false;
      kickUntil = 0;
    },
    /** Give even a quick tap a full first stroke. The simulation still owns the kick cooldown. */
    read(player, time) {
      if (kick && time - player.kickAt >= SWIM.kickRecovery) {
        kickUntil = time + SWIM.kickDuration;
      }
      kick = false;
      const burst = sprint !== null || time < kickUntil;
      return { burst, aim: thumbAim(drag, player, burst) };
    }
  };
}
