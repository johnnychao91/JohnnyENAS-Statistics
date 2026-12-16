'use strict';
// Keep the 45 Hz cadence independent of the monitor's refresh interval.
function frontFrameDeadline(previous, now) {
  const interval=1000/45, due=previous || now;
  return due+(Math.floor((now-due)/interval)+1)*interval;
}
