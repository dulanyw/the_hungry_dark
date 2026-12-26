export const fps = 30;
export const seconds = 25;
export const bite = 6.60;
export const amber = 11.86;
export const lunge = 12.46;
export const cut = 20;
export const title = 20.43;
export const clicks = [[0,true],[2.9,false],[3.73,true],[8.53,false],[10.63,true],[14.9,false],[15.36,true],[17.67,false],[18.23,true]];
export const beats = [.08,.91,1.69,2.42,3.10,3.78,4.43,5.04,5.6,6.11,6.62,7.56,8.47,9.26,9.94,10.54,11.06,11.48,11.86,12.22,12.58,12.95,13.34,13.77,14.24,14.76,15.34,15.93,16.48,16.98,17.43,17.84,18.23,18.61,18.97,19.31,19.64,22.43,23.56];

/** Smooth a camera move or volume ramp between two timecodes, clamped outside the cue. */
export function ease(start, end, t) {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}
