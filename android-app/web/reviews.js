/* Decides when to ask for a store review. The phone's own prompt does the asking, and the store may choose not to show it.
   Pure function, no phone access, so `npm test` can check it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.hrtdReviews = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MIN_LOGS = 10;
  var MIN_DAYS = 14;       // since the first logged treatment
  var DAYS_BETWEEN = 122;  // three times a year at most, which is Apple's limit
  var DAY = 86400000;
  var LOW_IS_HARD = ['sleep', 'mood', 'energy']; // for these, 0 is the hardest answer; for the rest it is 3

  // Has the person given any symptom the hardest answer lately? Then it's no time to ask for a favour.
  function hardTime(data, now) {
    var all = data.symptoms || {}, since = now.getTime() - 3 * DAY;
    return Object.keys(all).some(function (k) {
      var day = k.slice(0, 2) === 'W:' ? k.slice(2) : k.slice(0, 2) === 'M:' ? k.slice(2) + '-01' : k;
      var start = new Date(day + 'T00:00:00'), end = new Date(start);
      if (k.slice(0, 2) === 'W:') end.setDate(end.getDate() + 7);
      else if (k.slice(0, 2) === 'M:') end.setMonth(end.getMonth() + 1);
      else end.setDate(end.getDate() + 1);
      return end.getTime() > since && Object.keys(all[k] || {}).some(function (s) {
        return all[k][s] === (LOW_IS_HARD.indexOf(s) >= 0 ? 0 : 3);
      });
    });
  }

  // `lastAsked` is a time in milliseconds, or 0 if never. Call it just after a treatment is logged.
  function goodTime(data, lastAsked, now) {
    var logs = (data && data.logs) || [];
    if (logs.length < MIN_LOGS) return false;
    var first = Math.min.apply(null, logs.map(function (l) { return l.ts; }));
    if (now.getTime() - first < MIN_DAYS * DAY) return false;
    if (lastAsked && now.getTime() - lastAsked < DAYS_BETWEEN * DAY) return false;
    return !hardTime(data, now);
  }
  return { goodTime: goodTime };
});
