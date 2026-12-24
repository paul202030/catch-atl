// Advice on when to leave. waits: ascending seconds. index points into waits. Never suggests running.
const MAX_PACE = 1.35;
const WORTH_HURRYING_SEC = 360;

const result = (kind, index, leaveInSec, spareSec, paceFactor = 1) =>
  ({ kind, index, leaveInSec, spareSec, paceFactor });

export function nudge({ waits, walkSec, bufferSec = 45 }) {
  const none = result('none', null, null, null);
  if (!Array.isArray(waits) || !Number.isFinite(walkSec) || walkSec < 0) return none;
  const ok = (w) => Number.isFinite(w) && w >= -30;

  if (walkSec <= 30) {
    const i = waits.findIndex((w) => ok(w) && w <= 60);
    if (i >= 0) return result('board', i, 0, Math.max(0, waits[i] - walkSec));
  }

  const normal = waits.findIndex((w) => ok(w) && w >= walkSec + bufferSec);
  // Pace needed to still arrive bufferSec before the train.
  const pace = (w) => (w > bufferSec ? walkSec / (w - bufferSec) : Infinity);
  const fast = waits.findIndex((w) => ok(w) && w < walkSec + bufferSec && pace(w) <= MAX_PACE);

  if (fast >= 0 && (normal < 0 || waits[normal] - waits[fast] > WORTH_HURRYING_SEC)) {
    return result('hurry', fast, 0, 0, pace(waits[fast]));
  }
  if (normal < 0) return none;
  const spare = waits[normal] - walkSec - bufferSec;
  const kind = spare <= 120 ? 'go' : spare <= 480 ? 'time' : 'stroll';
  return result(kind, normal, spare, spare);
}
