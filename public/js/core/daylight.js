// Is the sun up in Atlanta? Used so we never suggest a detour on foot after dark.
const RAD = Math.PI / 180;

export function isDaylight(nowMs, { lat = 33.75, lon = -84.39 } = {}) {
  const days = nowMs / 86400000 + 2440587.5 - 2451545; // days since J2000
  const mean = (357.529 + 0.98560028 * days) * RAD;
  const ecl = (280.459 + 0.98564736 * days + 1.915 * Math.sin(mean) + 0.02 * Math.sin(2 * mean)) * RAD;
  const tilt = 23.439 * RAD;
  const dec = Math.asin(Math.sin(tilt) * Math.sin(ecl));
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(ecl), Math.cos(ecl));
  const hour = (280.46062 + 360.98564737 * days + lon) * RAD - ra;
  return Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(hour) > 0;
}
