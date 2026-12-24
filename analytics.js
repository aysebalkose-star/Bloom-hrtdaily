// Anonymous visit counts (Vercel Web Analytics) for the website and articles.
// Deliberately NOT loaded by app.html: the tracker itself sends nothing.
// Only runs on the live domain, so previews and local copies are not counted.
(function () {
  if (!/^(www\.)?hrtdaily\.com$/.test(location.hostname)) return;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  var s = document.createElement('script');
  s.defer = true;
  s.src = '/_vercel/insights/script.js';
  document.head.appendChild(s);
})();
