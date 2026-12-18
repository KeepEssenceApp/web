// A page fetched just before a new version went out names script and style files that are
// gone by the time it asks for them, and nothing would be drawn (QA #77). Ask for the page
// again, once; if that does not help either, say so instead of staying blank.
//
// index.html and save.html load this file in their head, before they name a file under
// /assets/: it is listening before one of those can fail. Its address is the same in every
// version, unlike the files under /assets/, which are named after their content: a page of
// another version finds it under this name.
//
// "Once" is a mark in sessionStorage: this tab has asked again because a file failed to
// load. It does not say which file. A style sheet and a script that are both gone both
// fail, and a mark that named one of them was written over by the other on every load, so
// the page asked again without end (web#101).
(function () {
  var MARK = "ke.reloaded";
  // A page that starts with the mark is the one that was asked for again: it never asks
  // itself. So does a page that cannot read the mark: better one try fewer than no end.
  var spent = true;
  try {
    spent = sessionStorage.getItem(MARK) !== null;
  } catch (e) {}
  var failed = false; // a file of this page did not load
  var going = false; // this page is being asked for again
  addEventListener(
    "error",
    function (ev) {
      var el = ev.target;
      var src = el && (el.src || el.href);
      if (!src || !/\/assets\//.test(src) || !/^(SCRIPT|LINK)$/.test(el.tagName)) return;
      failed = true;
      if (going) return;
      if (!spent) {
        spent = true;
        // Only when the mark is really kept: a browser that refuses it, or drops it without
        // a word, would be asked again on every load.
        try {
          sessionStorage.setItem(MARK, "1");
          going = sessionStorage.getItem(MARK) === "1";
        } catch (e) {}
        if (going) return location.reload();
      }
      var app = document.getElementById("app");
      if (app && !app.firstChild) app.textContent = "KeepEssence could not be loaded. Reload the page. / 页面没有载入，请刷新。";
    },
    true
  );
  // The mark goes when a page has loaded with every one of its files: the next time a new
  // version goes out under this tab, it asks again once more. A page with a file missing
  // keeps the mark, so reloading it by hand does not start a second try on its own.
  addEventListener("load", function () {
    if (failed) return;
    try {
      sessionStorage.removeItem(MARK);
    } catch (e) {}
  });
})();
