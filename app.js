(function () {
  "use strict";
  var BOOKS = window.BOOKS;
  var KEY = "workbook-tracker-v1";
  var LABEL = { "": "To print", p: "Printed", d: "Done" };

  // ---------- saved state ----------
  // s: { itemId: "p" (printed) | "d" (done) }  at: { itemId: time of last change }
  var state = { s: {}, at: {}, batch: {}, tab: BOOKS[0].id, theme: "auto", open: {} };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || "null"); if (saved && typeof saved === "object") state = Object.assign(state, saved); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} if (window.WTSync) window.WTSync.changed(); }

  // ---------- page map ----------
  BOOKS.forEach(function (b) {
    b.items = []; b.track = [];
    b.grades.forEach(function (g) {
      g.items = [];
      g.sections.forEach(function (s) {
        s.items.forEach(function (it) {
          it.id = b.id + ":" + it.start; it.book = b; it.grade = g; it.section = s;
          it.ref = s.kind === "reference";
          b.items.push(it); g.items.push(it);
          if (!it.ref) b.track.push(it);
        });
      });
      g.track = g.items.filter(function (it) { return !it.ref; });
    });
    b.track.sort(function (x, y) { return x.start - y.start; });
  });
  function bookById(id) { return BOOKS.filter(function (b) { return b.id === id; })[0] || BOOKS[0]; }
  function st(it) { return state.s[it.id] || ""; }
  function setSt(it, v) { if (v) state.s[it.id] = v; else delete state.s[it.id]; state.at[it.id] = Date.now(); }
  function pagesOf(list) { return list.reduce(function (a, it) { return a + (it.end - it.start + 1); }, 0); }
  function countWork(it) { return it.kind !== "opener" && it.kind !== "intro"; }

  // "33-36, 41-49": merges items whose pages touch
  function ranges(list) {
    var r = [];
    list.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (it) {
      var last = r[r.length - 1];
      if (last && it.start <= last[1] + 1) last[1] = Math.max(last[1], it.end); else r.push([it.start, it.end]);
    });
    return r.map(function (x) { return x[0] === x[1] ? String(x[0]) : x[0] + "-" + x[1]; }).join(", ");
  }
  function pagesLabel(it) { return it.start === it.end ? "page " + it.start : "pages " + it.start + "–" + it.end; }

  function lastDone(b) { var d = b.track.filter(function (it) { return st(it) === "d"; }); return d[d.length - 1] || null; }
  // The next N assignments that haven't been printed yet, in book order.
  // Unit openers ride along with the lesson that follows them; a unit check
  // right after the last lesson is included too.
  function nextBatch(b, n) {
    var out = [], count = 0;
    var lastIdx = -1, ld = lastDone(b);
    if (ld) lastIdx = b.track.indexOf(ld);
    for (var i = lastIdx + 1; i < b.track.length; i++) {
      var it = b.track[i];
      if (st(it)) continue;
      if (count >= n) { if (it.kind === "test" && out.length && b.track[i - 1] === out[out.length - 1]) out.push(it); break; }
      out.push(it); if (countWork(it)) count++;
    }
    // trailing openers with nothing after them are pointless on their own
    while (out.length && !countWork(out[out.length - 1]) && count >= n) out.pop();
    return out;
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function date(t) { return t ? new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""; }
  function bar(list) {
    var n = list.length || 1, d = list.filter(function (it) { return st(it) === "d"; }).length, p = list.filter(function (it) { return st(it) === "p"; }).length;
    return '<div class="bar" role="img" aria-label="' + d + ' done, ' + p + ' printed, of ' + list.length + '"><i class="d" style="width:' + (100 * d / n) + '%"></i><i class="p" style="width:' + (100 * p / n) + '%"></i></div>';
  }

  // ---------- views ----------
  var app = document.getElementById("app");
  function tabs() {
    document.getElementById("tabs").innerHTML = BOOKS.map(function (b) {
      var d = b.track.filter(function (it) { return st(it) === "d"; }).length;
      return '<button class="tab" role="tab" type="button" data-book="' + b.id + '" aria-selected="' + (state.tab === b.id) + '"><b>' + esc(b.title) + '</b>' + bar(b.track) +
        '<small>' + d + ' of ' + b.track.length + ' parts done · ' + b.pages + ' pages</small></button>';
    }).join("");
    document.querySelectorAll(".tab").forEach(function (t) { t.addEventListener("click", function () { state.tab = t.getAttribute("data-book"); save(); render(); }); });
  }

  function render(msg) {
    tabs();
    var b = bookById(state.tab), n = +(state.batch[b.id] || 3), batch = nextBatch(b, n), ld = lastDone(b);
    var printed = b.track.filter(function (it) { return st(it) === "p"; });
    var nextId = batch[0] ? batch[0].id : null;

    var h = '<section class="card next"><span class="eyebrow">' + esc(b.title) + '</span>' +
      '<h2>' + (batch.length ? "Next pages to print" : "Everything has been printed") + '</h2>' +
      '<div class="leftoff">' + (ld ? 'Left off after <b>Grade ' + ld.grade.grade + ' · ' + esc(ld.title) + '</b> <span>(' + pagesLabel(ld) + ', finished ' + date(state.at[ld.id]) + ')</span>' : '<span>Nothing marked done yet. Start at the beginning, or use <b>“Done up to here”</b> on the list below to set where she is.</span>') + '</div>';
    if (batch.length) {
      h += '<div class="batch"><label for="batchSize">Print the next</label><select id="batchSize">' + [1, 2, 3, 5, 10].map(function (k) { return '<option value="' + k + '"' + (k === n ? " selected" : "") + '>' + k + '</option>'; }).join("") + '</select><span>lesson' + (n === 1 ? "" : "s") + '</span></div>' +
        '<div class="pages"><div class="range" id="rangeText">' + esc(ranges(batch)) + '<small>' + pagesOf(batch) + ' pages · Grade ' + batch[0].grade.grade + (batch[batch.length - 1].grade !== batch[0].grade ? "–" + batch[batch.length - 1].grade.grade : "") + '</small></div>' +
        (files[b.id] ? '<button class="btn" type="button" id="printBatch">Print these pages</button>' : "") +
        '<button class="btn ghost" type="button" id="copyRange">Copy pages</button></div>' +
        '<ul class="batchlist">' + batch.map(function (it) { return '<li>' + esc(it.title) + ' <span>(' + pagesLabel(it) + ')</span></li>'; }).join("") + '</ul>' +
        '<div class="actions" style="margin-top:12px"><button class="btn" type="button" id="markPrinted">I printed these</button>' + (msg ? '<span class="msg" role="status">' + esc(msg) + '</span>' : "") + '</div>' +
        (files[b.id] ? '<p class="hint"><b>Print these pages</b> opens a print window with only these pages. After printing, click <b>I printed these</b>.</p>'
          : '<p class="hint">In the print window, choose <b>Pages → Custom</b> and type the numbers above. The page numbers printed in the book match the PDF page numbers.</p>');
    } else if (msg) h += '<p class="msg" role="status">' + esc(msg) + '</p>';
    h += fileBar(b) + '</section>';

    h += '<section class="card queue"><h2>Printed, not finished yet' + (printed.length ? " (" + printed.length + ")" : "") + '</h2>' +
      (printed.length ? '<div>' + printed.map(rowHTML).join("") + '</div><div class="actions" style="margin-top:10px"><button class="btn ghost small" type="button" id="allDone">Mark all of these done</button></div>'
        : '<p class="hint">Nothing waiting. Pages you mark as printed show up here until she finishes them.</p>') + '</section>';

    h += '<section class="grades"><h2>All pages, by grade</h2>';
    b.grades.forEach(function (g) {
      var open = state.open[b.id + g.grade] != null ? state.open[b.id + g.grade] : g.track.some(function (it) { return it.id === nextId; });
      var d = g.track.filter(function (it) { return st(it) === "d"; }).length;
      h += '<details class="grade" data-g="' + b.id + g.grade + '"' + (open ? " open" : "") + ' style="margin-bottom:12px"><summary><h3>Grade ' + g.grade + ' <span class="tag">pages ' + g.start + '–' + g.end + '</span></h3><span class="count">' + d + '/' + g.track.length + '</span>' + bar(g.track) + '</summary>';
      g.sections.forEach(function (s) {
        h += '<div class="sec"><h4>' + esc(s.title) + '</h4>' + s.items.map(function (it) { return rowHTML(it, nextId); }).join("") + '</div>';
      });
      h += '</details>';
    });
    h += '</section>';
    app.innerHTML = h;

    var sel = document.getElementById("batchSize");
    if (sel) sel.addEventListener("change", function () { state.batch[b.id] = +sel.value; save(); render(); });
    var cp = document.getElementById("copyRange");
    if (cp) cp.addEventListener("click", function () {
      var txt = ranges(batch);
      function ok() { cp.textContent = "Copied!"; setTimeout(function () { cp.textContent = "Copy pages"; }, 1500); }
      try { navigator.clipboard.writeText(txt).then(ok, function () { cp.textContent = txt; }); } catch (e) { cp.textContent = txt; }
    });
    var mp = document.getElementById("markPrinted");
    if (mp) mp.addEventListener("click", function () {
      batch.forEach(function (it) { setSt(it, "p"); }); save();
      render("Marked " + batch.length + " part" + (batch.length === 1 ? "" : "s") + " as printed (pages " + ranges(batch) + ").");
    });
    var ad = document.getElementById("allDone");
    if (ad) ad.addEventListener("click", function () { printed.forEach(function (it) { setSt(it, "d"); }); save(); render("Marked " + printed.length + " as done."); });
    app.querySelectorAll(".status").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var it = byId(btn.getAttribute("data-id")), v = st(it), nv = v === "" ? "p" : v === "p" ? "d" : "";
        setSt(it, nv); save(); render();
      });
    });
    app.querySelectorAll(".more").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var it = byId(btn.getAttribute("data-id"));
        if (btn.dataset.armed) {
          it.book.track.forEach(function (x) { if (x.start < it.start && st(x) !== "d") setSt(x, "d"); });
          save(); render("Everything before " + it.title + " (Grade " + it.grade.grade + ") is now marked done.");
        } else { btn.dataset.armed = "1"; btn.textContent = "Click again to mark everything before this done"; }
      });
    });
    app.querySelectorAll("details.grade").forEach(function (d) {
      d.addEventListener("toggle", function () { state.open[d.getAttribute("data-g")] = d.open; save(); });
    });
    var pb = document.getElementById("printBatch");
    if (pb) pb.addEventListener("click", function () { printPages(b, batch, "pages " + ranges(batch)); });
    app.querySelectorAll(".rowprint").forEach(function (btn) {
      btn.addEventListener("click", function () { var it = byId(btn.getAttribute("data-id")); printPages(it.book, [it], it.title); });
    });
    var fi = document.getElementById("fileIn");
    if (fi) fi.addEventListener("change", function () { if (fi.files[0]) addFile(b, fi.files[0]); });
    var rf = document.getElementById("removeFile");
    if (rf) rf.addEventListener("click", function () { removeFile(b); });
  }

  // ---------- the book PDFs (kept on this device only) ----------
  // Saved in this browser's storage so they only need adding once per device.
  // They are never uploaded or synced.
  var files = {}, bytesCache = {};
  function idb() {
    return new Promise(function (ok, bad) {
      var r = indexedDB.open("workbook-tracker-files", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("files"); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { bad(r.error); };
    });
  }
  function idbDo(mode, fn) {
    return idb().then(function (db) { return new Promise(function (ok, bad) {
      var tx = db.transaction("files", mode), st = tx.objectStore("files"), req = fn(st);
      tx.oncomplete = function () { ok(req && req.result); }; tx.onerror = function () { bad(tx.error); };
    }); });
  }
  function loadFileList() {
    return idbDo("readonly", function (st) { return st.getAll(); }).then(function (list) {
      (list || []).forEach(function (f) { files[f.book] = { name: f.name, pages: f.pages, size: f.size }; });
    }).catch(function () {});
  }
  function getBytes(b) {
    if (bytesCache[b.id]) return Promise.resolve(bytesCache[b.id]);
    return idbDo("readonly", function (st) { return st.get(b.id); }).then(function (f) { if (!f) throw new Error("missing"); bytesCache[b.id] = f.bytes; return f.bytes; });
  }
  var pdfLibLoading = null;
  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve();
    if (!pdfLibLoading) pdfLibLoading = new Promise(function (ok, bad) {
      var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
      s.onload = ok; s.onerror = function () { pdfLibLoading = null; bad(new Error("Couldn't load the PDF tool. Check the internet connection.")); };
      document.head.appendChild(s);
    });
    return pdfLibLoading;
  }
  function fileBar(b) {
    var f = files[b.id];
    if (f) return '<div class="filebar"><span><b>✓ Book file added</b> on this device: ' + esc(f.name) + ' (' + f.pages + ' pages)</span>' +
      '<span class="actions"><label class="btn ghost small" for="fileIn">Replace</label><input type="file" id="fileIn" accept="application/pdf,.pdf" hidden>' +
      '<button class="btn ghost small" type="button" id="removeFile">Remove</button></span></div>';
    return '<div class="filebar"><span><b>Print straight from the book:</b> add the ' + esc(b.title.split(",")[0]) + ' PDF once and the tracker prints exactly the right pages. It stays on this device and isn\'t uploaded anywhere.</span>' +
      '<span class="actions"><label class="btn small" for="fileIn">Add the PDF</label><input type="file" id="fileIn" accept="application/pdf,.pdf" hidden></span></div>';
  }
  function addFile(b, file) {
    render("Reading " + file.name + "…");
    var buf;
    file.arrayBuffer().then(function (ab) { buf = ab; return loadPdfLib(); })
      .then(function () { return window.PDFLib.PDFDocument.load(buf, { ignoreEncryption: true }); })
      .then(function (doc) {
        var n = doc.getPageCount();
        // if this is the other book's file, put it there instead
        var target = BOOKS.filter(function (x) { return x.pages === n; })[0];
        if (!target) throw new Error("This PDF has " + n + " pages, but the books have " + BOOKS.map(function (x) { return x.pages; }).join(" and ") + ". Please choose " + b.file + ".");
        var rec = { book: target.id, name: file.name, pages: n, size: file.size, bytes: buf };
        return idbDo("readwrite", function (st) { return st.put(rec, target.id); }).then(function () {
          files[target.id] = { name: file.name, pages: n, size: file.size }; bytesCache[target.id] = buf;
          if (target !== b) { state.tab = target.id; save(); }
          render("Added " + file.name + (target !== b ? " (that's the " + target.title + " file, so it was added there)" : "") + ". You can now print pages straight from it.");
        });
      })
      .catch(function (e) { render(e && e.message && e.message.indexOf("pages") > 0 ? e.message : "Couldn't read that file as a PDF. " + (e && e.message ? e.message : "")); });
  }
  function removeFile(b) {
    idbDo("readwrite", function (st) { return st.delete(b.id); }).then(function () { delete files[b.id]; delete bytesCache[b.id]; render("Removed the book file from this device."); });
  }
  var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  // Make a small PDF of just these pages and open the print window (phones: open it to print or share).
  function printPages(b, items, label) {
    var win = touch ? window.open("", "_blank") : null; // open right away so the phone doesn't block it
    var pages = [];
    items.slice().sort(function (x, y) { return x.start - y.start; }).forEach(function (it) { for (var p = it.start; p <= it.end; p++) if (pages.indexOf(p - 1) < 0) pages.push(p - 1); });
    showMsg("Getting " + pages.length + " page" + (pages.length === 1 ? "" : "s") + " ready…");
    Promise.all([getBytes(b), loadPdfLib()]).then(function (r) {
      var PDF = window.PDFLib.PDFDocument;
      return PDF.load(r[0], { ignoreEncryption: true }).then(function (src) {
        return PDF.create().then(function (out) {
          return out.copyPages(src, pages).then(function (copied) { copied.forEach(function (p) { out.addPage(p); }); out.setTitle(b.title + " - " + label); return out.save(); });
        });
      });
    }).then(function (bytes) {
      var url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      if (win) { win.location.href = url; showMsg("Opened " + label + ". Use the share or print button there."); return; }
      var old = document.getElementById("printFrame"); if (old) old.remove();
      var fr = document.createElement("iframe"); fr.id = "printFrame"; fr.className = "printframe"; fr.title = "Pages to print"; fr.src = url;
      fr.onload = function () {
        setTimeout(function () {
          try { fr.contentWindow.focus(); fr.contentWindow.print(); showMsg("Print window opened for " + label + ". After printing, click “I printed these”."); }
          catch (e) { window.open(url, "_blank"); showMsg("Opened " + label + " in a new tab. Print it from there."); }
        }, 300);
      };
      document.body.appendChild(fr);
    }).catch(function (e) {
      if (win) win.close();
      showMsg(e && e.message === "missing" ? "The book file isn't on this device yet. Add the PDF first." : (e && e.message) || "Couldn't make the pages to print.");
    });
  }
  function showMsg(t) {
    var el = document.getElementById("printMsg");
    if (!el) { el = document.createElement("div"); el.id = "printMsg"; el.className = "toastmsg"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = t; el.hidden = false; clearTimeout(showMsg.t); showMsg.t = setTimeout(function () { el.hidden = true; }, 7000);
  }

  var index = {}; BOOKS.forEach(function (b) { b.items.forEach(function (it) { index[it.id] = it; }); });
  function byId(id) { return index[id]; }

  function rowHTML(it, nextId) {
    var pr = files[it.book.id] ? '<button class="rowprint" type="button" data-id="' + it.id + '">Print</button>' : "";
    if (it.ref) return '<div class="row ref"><span></span><span class="t">' + esc(it.title) + '<span class="tag">for you</span><small>' + pagesLabel(it) + ' · Grade ' + it.grade.grade + '</small></span><span class="rowbtns">' + pr + '</span></div>';
    var v = st(it);
    return '<div class="row' + (it.id === nextId ? " is-next" : "") + '"><button class="status ' + (v === "p" ? "printed" : v === "d" ? "done" : "") + '" type="button" data-id="' + it.id + '" title="Click to change: To print → Printed → Done">' + (v === "d" ? "✓ " : "") + LABEL[v] + '</button>' +
      '<span class="t">' + esc(it.title) + (it.id === nextId ? '<span class="tag">next</span>' : "") + '<small>' + pagesLabel(it) + ' · Grade ' + it.grade.grade + (v ? " · " + LABEL[v].toLowerCase() + " " + date(state.at[it.id]) : "") + '</small></span>' +
      '<span class="rowbtns">' + pr + '<button class="more" type="button" data-id="' + it.id + '">Done up to here</button></span></div>';
  }

  // ---------- theme ----------
  var themeBtn = document.getElementById("themeBtn");
  function applyTheme() {
    if (state.theme === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", state.theme);
    themeBtn.textContent = state.theme === "dark" ? "☾" : state.theme === "light" ? "☀" : "◐";
    themeBtn.title = "Theme: " + state.theme;
  }
  themeBtn.addEventListener("click", function () { state.theme = state.theme === "auto" ? "light" : state.theme === "light" ? "dark" : "auto"; save(); applyTheme(); });
  applyTheme();

  // ---------- backup / restore / reset ----------
  var panel = document.getElementById("toolsPanel");
  document.getElementById("backupBtn").addEventListener("click", function () {
    var code = btoa(unescape(encodeURIComponent(JSON.stringify({ s: state.s, at: state.at, batch: state.batch }))));
    panel.hidden = false;
    panel.innerHTML = '<h2 style="font-size:1.15rem">Back up or move progress</h2><p class="hint" style="margin:0">Progress is saved only in this browser. To use another computer or phone, copy this code there and paste it under “Restore”.</p>' +
      '<label for="bOut"><b>Your progress code</b></label><textarea id="bOut" rows="3" readonly>' + code + '</textarea>' +
      '<div class="actions"><button class="btn small" type="button" id="bCopy">Copy code</button><span id="bMsg" class="hint"></span></div>' +
      '<label for="bIn"><b>Restore from a code</b></label><textarea id="bIn" rows="3" placeholder="Paste a progress code here"></textarea>' +
      '<div class="actions"><button class="btn ghost small" type="button" id="bRestore">Restore</button><button class="btn ghost small" type="button" id="bClose">Close</button><span id="rMsg" class="hint"></span></div>';
    document.getElementById("bCopy").addEventListener("click", function () {
      var ta = document.getElementById("bOut"), m = document.getElementById("bMsg");
      try { navigator.clipboard.writeText(ta.value).then(function () { m.textContent = "Copied!"; }, function () { ta.select(); m.textContent = "Selected. Press Ctrl+C to copy."; }); } catch (e) { ta.select(); m.textContent = "Selected. Press Ctrl+C to copy."; }
    });
    document.getElementById("bRestore").addEventListener("click", function () {
      var m = document.getElementById("rMsg");
      try {
        var o = JSON.parse(decodeURIComponent(escape(atob(document.getElementById("bIn").value.trim()))));
        if (!o || typeof o.s !== "object") throw new Error();
        // a restore counts as a fresh change on every item, so it wins when syncing
        var now = Date.now(), at = {};
        Object.keys(state.s).concat(Object.keys(o.s)).forEach(function (k) { at[k] = now; });
        state.s = o.s; state.at = at; state.batch = o.batch || {}; save(); render(); m.textContent = "Restored.";
      } catch (e) { m.textContent = "That code didn't work. Copy the whole code and try again."; }
    });
    document.getElementById("bClose").addEventListener("click", function () { panel.hidden = true; });
    panel.scrollIntoView({ behavior: "smooth" });
  });
  var ra = document.getElementById("resetArea");
  function resetBtn() {
    ra.innerHTML = '<button class="linkbtn" type="button" id="rBtn">Start over</button>';
    document.getElementById("rBtn").addEventListener("click", function () {
      ra.innerHTML = '<span class="confirm">Clear all marks for both books? <button class="btn small danger" type="button" id="rYes">Yes, clear</button><button class="btn ghost small" type="button" id="rNo">Cancel</button></span>';
      // clear by recording an empty mark with a time, so the other device clears too when it syncs
      document.getElementById("rYes").addEventListener("click", function () { var now = Date.now(); Object.keys(state.s).forEach(function (k) { state.at[k] = now; }); state.s = {}; save(); resetBtn(); render(); });
      document.getElementById("rNo").addEventListener("click", resetBtn);
    });
  }
  resetBtn();

  // ---------- sync between devices (through a private GitHub repo) ----------
  // Each device keeps its own copy and syncs a progress.json file in the
  // private repo. Changes merge item by item: the most recent change wins.
  var SKEY = "workbook-tracker-sync";
  var cfg = null;
  try { cfg = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) {}
  var sha = null, busy = Promise.resolve(), pushTimer = null, lastSync = null, syncErr = "";
  var chip = document.getElementById("syncChip");

  function b64enc(str) { return btoa(unescape(encodeURIComponent(str))); }
  function b64dec(str) { return decodeURIComponent(escape(atob(str.replace(/\s/g, "")))); }
  function api(method, body) {
    return fetch((window.WT_API_BASE || "https://api.github.com") + "/repos/" + cfg.repo + "/contents/progress.json", {
      method: method, cache: "no-store",
      headers: { "Authorization": "Bearer " + cfg.token, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: body ? JSON.stringify(body) : undefined
    });
  }
  function merge(a, b) {
    var s = {}, at = {}, keys = {};
    [a.s, a.at, b.s, b.at].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var ta = (a.at || {})[k] || 0, tb = (b.at || {})[k] || 0, win = tb > ta ? b : a;
      if (ta || tb) at[k] = Math.max(ta, tb);
      if (win.s && win.s[k]) s[k] = win.s[k];
    });
    return { s: s, at: at, batch: Object.assign({}, b.batch || {}, a.batch || {}) };
  }
  function same(x, y) { return JSON.stringify([x.s, x.at]) === JSON.stringify([y.s, y.at]); }
  function setChip(kind, text) {
    if (!chip) return;
    chip.className = "syncchip " + kind; chip.textContent = text;
  }
  function showStatus() {
    if (!cfg) return setChip("off", "Sync: off");
    if (syncErr) return setChip("bad", "Not synced");
    setChip("ok", lastSync ? "Synced " + lastSync.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Syncing…");
  }
  function errorText(res) {
    if (!res) return "Can't reach GitHub. Check the internet connection.";
    if (res.status === 401) return "The access key was refused. It may have expired or been typed wrong.";
    if (res.status === 403 || res.status === 404) return "The access key can't open " + cfg.repo + ". Check it has Contents: Read and write for that repository.";
    return "GitHub said " + res.status + ". Try again in a minute.";
  }
  // Pull the shared copy, merge it with this device, and push if this device had anything new.
  function sync() {
    if (!cfg) return Promise.resolve();
    busy = busy.then(function () {
      setChip("busy", "Syncing…");
      return api("GET").then(function (res) {
        if (res.status === 404) return { remote: { s: {}, at: {}, batch: {} }, sha: null, missing: true };
        if (!res.ok) throw res;
        return res.json().then(function (j) { var r = {}; try { r = JSON.parse(b64dec(j.content)); } catch (e) {} return { remote: r, sha: j.sha }; });
      }).then(function (got) {
        sha = got.sha;
        var local = { s: state.s, at: state.at, batch: state.batch };
        var merged = merge(local, got.remote);
        var changedHere = !same(merged, { s: state.s, at: state.at });
        state.s = merged.s; state.at = merged.at; state.batch = merged.batch;
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
        if (changedHere) render();
        if (got.missing || !same(merged, got.remote)) return put(merged);
      }).then(function () { syncErr = ""; lastSync = new Date(); showStatus(); })
        .catch(function (res) { syncErr = errorText(res instanceof Response ? res : null); showStatus(); });
    });
    return busy;
  }
  function put(data) {
    var body = { message: "Update progress", content: b64enc(JSON.stringify(data)) };
    if (sha) body.sha = sha;
    return api("PUT", body).then(function (res) {
      if (res.status === 409 || res.status === 422) { sha = null; return api("GET").then(function (r) { return r.json(); }).then(function (j) { sha = j.sha; var m = merge(data, JSON.parse(b64dec(j.content))); state.s = m.s; state.at = m.at; return put(m); }); }
      if (!res.ok) throw res;
      return res.json().then(function (j) { sha = j.content && j.content.sha; });
    });
  }
  window.WTSync = { changed: function () { if (!cfg) return; clearTimeout(pushTimer); pushTimer = setTimeout(sync, 1200); } };
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") sync(); });
  setInterval(function () { if (document.visibilityState === "visible") sync(); }, 30000);

  function connect(repo, token) {
    cfg = { repo: repo.trim(), token: token.trim() };
    return api("GET").then(function (res) {
      if (!res.ok && res.status !== 404) throw res;
      try { localStorage.setItem(SKEY, JSON.stringify(cfg)); } catch (e) {}
      syncErr = ""; return sync().then(function () { return true; });
    }).catch(function (res) { var msg = errorText(res instanceof Response ? res : null); cfg = null; showStatus(); throw new Error(msg); });
  }
  function setupLink() {
    return location.origin + location.pathname + "#connect=" + encodeURIComponent(b64enc(JSON.stringify({ r: cfg.repo, t: cfg.token })));
  }
  function loadQR() {
    if (window.QRCode) return Promise.resolve();
    return new Promise(function (ok, bad) { var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  }
  function syncPanel() {
    panel.hidden = false;
    if (!cfg) {
      panel.innerHTML = '<h2 style="font-size:1.15rem">Sync between phone and computer</h2>' +
        '<p class="hint" style="margin:0">Marks are saved to a private GitHub repository, so every device sees the same progress. Set it up once here on the computer, then scan a code with the phone.</p>' +
        '<label for="sRepo"><b>Repository</b></label><input class="field" id="sRepo" value="py-piorg/workbook-tracker-data" autocomplete="off" spellcheck="false">' +
        '<label for="sToken"><b>GitHub access key</b> <span class="hint">(a fine-grained token, see HOW TO USE)</span></label><input class="field" id="sToken" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…">' +
        '<div class="actions"><button class="btn small" type="button" id="sGo">Turn on sync</button><button class="btn ghost small" type="button" id="sClose">Close</button><span id="sMsg" class="hint"></span></div>';
      document.getElementById("sGo").addEventListener("click", function () {
        var m = document.getElementById("sMsg"); m.textContent = "Checking…";
        connect(document.getElementById("sRepo").value, document.getElementById("sToken").value).then(function () { syncPanel(); }, function (e) { m.textContent = e.message; });
      });
    } else {
      panel.innerHTML = '<h2 style="font-size:1.15rem">Sync is on</h2>' +
        '<p class="hint" style="margin:0">' + (syncErr ? '<b style="color:#c0392b">' + esc(syncErr) + '</b> ' : "") + 'Progress is shared through <b>' + esc(cfg.repo) + '</b>. ' + (lastSync ? "Last synced " + lastSync.toLocaleTimeString() + "." : "") + '</p>' +
        '<div><b>Add the phone:</b> open the phone camera and point it at this code. It opens the tracker with sync already turned on.</div>' +
        '<div id="qr" class="qr" aria-label="QR code to set up sync on a phone"></div>' +
        '<p class="hint" style="margin:0">The code contains the access key, so only show it to devices you trust.</p>' +
        '<div class="actions"><button class="btn small" type="button" id="sNow">Sync now</button><button class="btn ghost small" type="button" id="sOff">Turn off sync on this device</button><button class="btn ghost small" type="button" id="sClose">Close</button></div>';
      loadQR().then(function () { new window.QRCode(document.getElementById("qr"), { text: setupLink(), width: 220, height: 220, correctLevel: window.QRCode.CorrectLevel.L }); },
        function () { document.getElementById("qr").textContent = "Couldn't load the QR code maker. Check the internet connection."; });
      document.getElementById("sNow").addEventListener("click", function () { sync().then(syncPanel); });
      document.getElementById("sOff").addEventListener("click", function () { cfg = null; try { localStorage.removeItem(SKEY); } catch (e) {} showStatus(); syncPanel(); });
    }
    document.getElementById("sClose").addEventListener("click", function () { panel.hidden = true; });
    panel.scrollIntoView({ behavior: "smooth" });
  }
  if (chip) chip.addEventListener("click", syncPanel);

  // phone setup link: #connect=... (read once, then removed from the address bar)
  if (location.hash.indexOf("#connect=") === 0) {
    var raw = location.hash.slice(9);
    history.replaceState(null, "", location.pathname);
    try {
      var c = JSON.parse(b64dec(decodeURIComponent(raw)));
      connect(c.r, c.t).then(function () { render("Sync is on. This device now shares progress with the others."); }, function (e) { render("Sync setup didn't work: " + e.message); });
    } catch (e) { render("That setup code was incomplete. Scan it again."); }
  } else sync();

  showStatus();
  render();
  loadFileList().then(function () { if (Object.keys(files).length) render(); });
})();
