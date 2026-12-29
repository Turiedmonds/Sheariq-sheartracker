// Display-only projection of an operator-issued monotonic clock sample.
// The lease bounds prediction during stalls; never use this for recording sheep.
const DisplayClock = (() => {
  // Allow a normal one-second background-tab scheduling delay, but no indefinite ticking.
  const LEASE_MS = 1250;
  const now = () => performance.timeOrigin + performance.now();
  const finite = Number.isFinite;
  const moving = a => !!(a && (a.clockMoving || a.countdownMoving || a.phase));
  const fresh = (a, t = now()) => !!a && finite(a.at) && t >= a.at - 5 &&
    (!moving(a) || t - a.at <= LEASE_MS);
  function project(a, t = now()) {
    if (!a) return null;
    const dt = Math.max(0, Math.min(t - a.at, LEASE_MS)) / 1000;
    const valid = finite(a.sample?.total) && (!finite(a.validUntil) || t <= a.validUntil);
    const total = valid ? a.sample.total + (a.phase ? dt : 0) : null;
    const catchTime = valid ? a.sample.catchTime + (a.phase === "catch" ? dt : 0) : null;
    const shearTime = valid ? a.sample.shearTime + (a.phase === "shear" ? dt : 0) : null;
    return {total, catchTime, shearTime,
      clock: finite(a.clock) ? a.clock + (a.clockMoving ? dt : 0) : null,
      remaining: finite(a.remaining) ? Math.max(0,a.remaining - (a.countdownMoving ? dt : 0)) : null,
      elapsed: finite(a.elapsed) ? a.elapsed + (a.runMoving ? dt : 0) : null};
  }
  function parts(s) {
    if (!finite(s?.total)) return {total:null,catchTime:null,shearTime:null};
    const total = Math.round(s.total*1000), caught = Math.min(total,Math.round(s.catchTime*1000));
    return {total:total/1000,catchTime:caught/1000,shearTime:(total-caught)/1000};
  }
  const seconds = n => finite(n) ? n.toFixed(3)+"s" : "—";
  function countdown(n) {
    if (!finite(n)) return "—";
    const s=Math.max(0,Math.floor(n)), h=Math.floor(s/3600), m=Math.floor(s%3600/60);
    const pad=n=>String(n).padStart(2,"0");
    return (h?pad(h)+":":"")+pad(m)+":"+pad(s%60);
  }
  function official(n) {
    if (!finite(n)) return "—";
    const s=((Math.floor(n)%86400)+86400)%86400,h=Math.floor(s/3600);
    return (h%12||12)+":"+String(Math.floor(s%3600/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")+(h<12?" AM":" PM");
  }
  return Object.freeze({LEASE_MS,now,moving,fresh,project,parts,seconds,countdown,official});
})();
