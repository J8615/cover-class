/* 보강 지원 앱 – 화면 */
(function () {
  'use strict';
  var CFG = window.BOGANG_CONFIG || {};
  var L = window.Lib;
  var app = document.getElementById('app');
  var XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  var MAX_UPLOAD = 25 * 1024 * 1024;

  /* ---------- 저장 ---------- */
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* 저장 불가 */ } }
  function ssGet(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ssSet(k, v) { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) { /* 저장 불가 */ } }

  var S = {
    code: lsGet('bg_code'),
    admin: ssGet('bg_admin'),
    teacher: (function () { try { return JSON.parse(ssGet('bg_teacher') || 'null'); } catch (e) { return null; } })(),
    data: null,
    D: null,
    ui: { my: {}, mat: {}, plan: {}, hist: {}, assign: {}, abs: {}, tt: {}, set: {} }
  };

  /* ---------- 요소 만들기 ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { add(el, k); }); return; }
    el.appendChild(typeof kid === 'object' ? kid : document.createTextNode(String(kid)));
  }
  function opt(value, text, selected) { return h('option', { value: value, selected: !!selected }, text); }
  function field(labelText, control) {
    var id = control.id || ('f' + Math.random().toString(36).slice(2, 8));
    control.id = id;
    return h('div', { class: 'field' }, h('label', { for: id }, labelText), control);
  }
  function safeLink(url) { return /^https:\/\//i.test(url) ? url : null; }

  var toastTimer;
  function toast(msg, err) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'show' + (err ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, err ? 5000 : 2600);
  }

  /* ---------- 서버 ---------- */
  function api(action, payload) {
    if (!CFG.API_URL) return Promise.reject(new Error('서버 주소(config.js)가 아직 비어 있어요.'));
    var body = Object.assign({}, payload || {}, { action: action, code: S.code });
    if (S.admin && body.admin === undefined) body.admin = S.admin;
    if (S.teacher && body.teacher === undefined) { body.teacher = S.teacher.name; body.pin = S.teacher.pin; }
    return fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { return r.json(); }, function () { throw new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'); })
      .then(function (j) {
        if (!j.ok) {
          if (j.badCode) { S.code = ''; lsSet('bg_code', ''); }
          var e = new Error(j.error || '요청을 처리하지 못했어요.');
          e.badCode = j.badCode;
          throw e;
        }
        return j.data;
      });
  }

  var busy = false;
  function run(btn, fn, okMsg) {
    if (busy) return Promise.resolve();
    busy = true;
    var old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '처리 중…'; }
    return Promise.resolve().then(fn).then(function (r) {
      busy = false;
      if (okMsg) toast(okMsg);
      return r;
    }, function (e) {
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = old; }
      toast(e.message, true);
      if (e.badCode && S.data) { S.data = null; app.textContent = ''; app.appendChild(gateView(e.message)); }
      throw e;
    });
  }
  function refresh() { return api('getAll').then(function (d) { S.data = d; index(); render(); }); }

  /* ---------- 자료 정리 ---------- */
  function ko(a, b) { return String(a).localeCompare(String(b), 'ko'); }
  function cmpSession(a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : (Number(a.period) - Number(b.period)) || (Number(a.grade) - Number(b.grade)) || (Number(a.cls) - Number(b.cls));
  }
  function index() {
    var d = S.data, D = {};
    D.periods = d.periods && d.periods.length === 5 ? d.periods : [6, 7, 7, 7, 6];
    D.maxPeriod = Math.max.apply(null, D.periods);
    D.absById = {};
    d.absences.forEach(function (a) { D.absById[a.id] = a; });
    D.matsBy = {};
    d.materials.forEach(function (m) { (D.matsBy[m.sessionId] = D.matsBy[m.sessionId] || []).push(m); });
    D.sessions = d.sessions.filter(function (s) { return D.absById[s.absenceId]; }).map(function (s) {
      var a = D.absById[s.absenceId];
      return Object.assign({}, s, { teacher: a.teacher, mats: D.matsBy[s.id] || [] });
    }).sort(cmpSession);
    D.sesById = {};
    D.sessions.forEach(function (s) { D.sesById[s.id] = s; });
    D.tt = {};
    d.timetable.forEach(function (r) { (D.tt[r.teacher] = D.tt[r.teacher] || {})[r.day + '-' + r.period] = r; });
    var names = {};
    d.teachers.forEach(function (t) { names[t.name] = 1; });
    d.timetable.forEach(function (r) { names[r.teacher] = 1; });
    d.absences.forEach(function (a) { names[a.teacher] = 1; });
    D.sessions.forEach(function (s) { if (s.substitute) names[s.substitute] = 1; });
    D.names = Object.keys(names).filter(Boolean).sort(ko);
    D.teacherInfo = {};
    d.teachers.forEach(function (t) { D.teacherInfo[t.name] = t; });
    S.D = D;
  }

  var GC = { 1: ['#E3EEFF', '#1D4A9E', '#9DBCF2'], 2: ['#FFEBD2', '#7A4100', '#F2B871'], 3: ['#EDE5FB', '#55349A', '#BDA6EA'], 4: ['#DDF3EE', '#145A4C', '#8FD1C1'], 5: ['#FCE4EF', '#8A1F55', '#EBA3C4'], 6: ['#EFF3D9', '#4A5A12', '#C3D27A'] };
  function gcol(g) { return GC[g] || ['#EEF0F3', '#3D4450', '#CBD0D8']; }
  function clsName(s) { return s.grade + '학년 ' + s.cls + '반'; }
  function clsShort(s) { return s.grade + '-' + s.cls; }
  function chasiText(s) { return s.chasi ? (s.totalChasi ? s.chasi + '/' + s.totalChasi + '차시' : s.chasi + '차시') : ''; }
  function periodText(s) { return s.period ? s.period + '교시' : '교시 미정'; }
  function when(s) { return L.label(s.date) + ' ' + periodText(s); }
  function isDone(s) { return !!(s.note || s.unit || s.mats.length); }
  function periodsOn(date) { var w = L.parse(date).getDay(); return w >= 1 && w <= 5 ? S.D.periods[w - 1] : 0; }
  function absenceLabel(a) { return a.teacher + ' · ' + L.short(a.start) + '–' + L.short(a.end) + (a.reason ? ' · ' + a.reason : ''); }

  /** 이 시간에 보강 들어갈 수 있는지 */
  function availability(date, period, excludeId) {
    var day = L.dayOf(date);
    return S.D.names.map(function (n) {
      var why = '';
      var absent = S.data.absences.some(function (a) { return a.teacher === n && a.start <= date && date <= a.end; });
      if (absent) why = '결근';
      else if (S.D.tt[n] && S.D.tt[n][day + '-' + period]) why = '수업 있음';
      else if (S.D.sessions.some(function (s) { return s.id !== excludeId && s.substitute === n && s.date === date && String(s.period) === String(period); })) why = '보강 있음';
      return { name: n, why: why };
    }).sort(function (a, b) { return (a.why ? 1 : 0) - (b.why ? 1 : 0) || ko(a.name, b.name); });
  }
  function subSelect(s, onPick) {
    var sel = h('select', { 'aria-label': '보강 교사', onchange: function () { onPick(sel.value, sel); } },
      opt('', '— 미배정 —', !s.substitute),
      availability(s.date, s.period, s.id).map(function (x) { return opt(x.name, x.name + (x.why ? ' (' + x.why + ')' : ' (공강)'), x.name === s.substitute); }));
    if (s.substitute && S.D.names.indexOf(s.substitute) < 0) sel.appendChild(opt(s.substitute, s.substitute, true));
    return sel;
  }

  /* ---------- 엑셀 ---------- */
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = XLSX_URL; sc.crossOrigin = 'anonymous'; sc.referrerPolicy = 'no-referrer';
      sc.onload = function () { res(window.XLSX); };
      sc.onerror = function () { rej(new Error('엑셀 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); };
      document.head.appendChild(sc);
    });
  }
  function readAoa(file) {
    return loadXLSX().then(function (X) {
      return file.arrayBuffer().then(function (buf) {
        var wb = X.read(buf, { type: 'array' });
        return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null, raw: false });
      });
    });
  }
  function downloadAoa(aoa, filename, sheetName) {
    return loadXLSX().then(function (X) {
      var wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(aoa), sheetName || 'Sheet1');
      X.writeFile(wb, filename);
    }).catch(function (e) { toast(e.message, true); });
  }
  function fileToBase64(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { rej(new Error('파일을 읽지 못했어요.')); };
      r.readAsDataURL(file);
    });
  }

  /* ---------- 창 ---------- */
  function modal(title, body, foot) {
    var bg;
    function close() { if (bg && bg.parentNode) bg.parentNode.removeChild(bg); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    var box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'between' }, h('h3', null, title), h('button', { class: 'btn small', onclick: close }, '닫기')),
      body, foot ? h('div', { class: 'hstack', style: 'justify-content:flex-end' }, foot) : null);
    bg = h('div', { class: 'modal-bg', onclick: function (e) { if (e.target === bg) close(); } }, box);
    document.body.appendChild(bg);
    document.addEventListener('keydown', onKey);
    var f = box.querySelector('input, select, textarea');
    if (f) f.focus();
    return close;
  }
  function confirmBox(title, text, okText, onOk) {
    var btn = h('button', { class: 'btn danger' }, okText);
    var close = modal(title, h('p', { class: 'pre', style: 'margin:0' }, text), [h('button', { class: 'btn', onclick: function () { close(); } }, '취소'), btn]);
    btn.addEventListener('click', function () { run(btn, onOk).then(function () { close(); }, function () {}); });
  }

  /* ---------- 공통 조각 ---------- */
  function matList(mats, onDelete) {
    if (!mats.length) return null;
    return h('div', { class: 'list' }, mats.map(function (m) {
      var url = safeLink(m.url);
      var kind = m.kind === 'video' ? '영상' : m.kind === 'file' ? '파일' : '링크';
      return h('div', { class: 'mat' }, h('span', { class: 'badge info' }, kind),
        url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, m.name || url) : h('span', { style: 'flex:1' }, m.name),
        onDelete ? h('button', { class: 'btn small', onclick: function (e) { onDelete(m, e.currentTarget); } }, '삭제') : null);
    }));
  }

  function slot(s, opts) {
    opts = opts || {};
    var c = gcol(s.grade);
    var lines = [];
    if (opts.showWhen) lines.push(h('span', { class: 'meta' }, h('b', null, when(s))));
    if (opts.showTeacher) lines.push(h('span', { class: 'meta' }, '결근 ' + s.teacher));
    if (opts.showSub !== false) lines.push(h('span', { class: 'meta' }, s.substitute ? '보강 ' : '', s.substitute ? h('b', null, s.substitute) : h('b', { style: 'color:#A12B2B' }, '미배정')));
    var text = s.note || s.unit;
    return h('button', {
      class: 'slot' + (opts.sel ? ' sel' : '') + (opts.warn ? ' warn' : ''),
      style: 'background:' + c[0] + ';color:' + c[1] + ';border-color:' + (opts.sel ? c[1] : c[2]),
      onclick: function () { (opts.onClick || openSession)(s); },
      title: opts.warn || ''
    },
      h('span', { class: 'hstack', style: 'justify-content:space-between;gap:6px' }, h('span', { class: 'cls' }, clsName(s) + (s.subject ? ' ' + s.subject : '')), chasiText(s) ? h('span', { class: 'chip-n' }, chasiText(s)) : null),
      lines,
      opts.compact ? null : (text ? h('span', { class: 'txt' }, text) : null),
      s.mats.length ? h('span', { class: 'meta' }, '자료 ' + s.mats.length + '개') : (!isDone(s) ? h('span', { class: 'meta', style: 'color:#A12B2B' }, '자료 미등록') : null));
  }

  function sessionBody(s) {
    var a = S.D.absById[s.absenceId] || {};
    return h('div', { class: 'stack' },
      h('div', { class: 'eyebrow' }, when(s) + ' · 결근 ' + s.teacher + (a.reason ? ' (' + a.reason + ')' : '')),
      h('div', { class: 'hstack' }, h('b', null, '보강 교사'), s.substitute || h('span', { class: 'badge bad' }, '미배정')),
      chasiText(s) ? h('div', null, h('b', null, chasiText(s)), s.unit ? ' · ' + s.unit : '') : (s.unit ? h('div', null, s.unit) : null),
      matList(s.mats),
      s.note ? h('div', { class: 'notice info pre' }, h('b', null, '진행 방법'), '\n', s.note) : null,
      a.note ? h('div', { class: 'notice warn pre' }, h('b', null, '전체 안내'), '\n', a.note) : null,
      !isDone(s) ? h('div', { class: 'notice bad' }, '아직 자료가 등록되지 않았어요.') : null);
  }

  function openSession(s) {
    var body = sessionBody(s);
    var foot = null;
    if (S.admin) {
      var perSelect = function (date, cur) {
        return h('select', { 'aria-label': '교시' }, opt('', '— 미정 —', !cur),
          Array.apply(null, Array(periodsOn(date) || S.D.maxPeriod)).map(function (_, i) { return opt(String(i + 1), (i + 1) + '교시', String(i + 1) === String(cur)); }));
      };
      var numSelect = function (n, suffix, cur) {
        return h('select', { 'aria-label': suffix }, Array.apply(null, Array(n)).map(function (_, i) { return opt(String(i + 1), (i + 1) + suffix, String(i + 1) === String(cur)); }));
      };
      var maxGrade = 3, maxCls = 10;
      S.data.timetable.concat(S.D.sessions).forEach(function (r) { maxGrade = Math.max(maxGrade, Number(r.grade) || 0); maxCls = Math.max(maxCls, Number(r.cls) || 0); });
      var dateIn = h('input', { type: 'date', value: s.date });
      var per = perSelect(s.date, s.period);
      var grade = numSelect(maxGrade, '학년', s.grade);
      var cls = numSelect(maxCls, '반', s.cls);
      var sel = subSelect(s, function () {});
      var chasi = h('input', { type: 'number', min: '1', max: '200', value: s.chasi || '' });
      var note = h('textarea', { rows: '4', maxlength: '2000' });
      note.value = s.note || '';
      var perBox = h('div', { class: 'field', style: 'flex:0 0 110px' }, h('label', null, '교시'), per);
      var subBox = h('div', { class: 'field', style: 'flex:1 1 160px' }, h('label', null, '보강 교사'), sel);
      var refreshSub = function () {
        var next = subSelect(Object.assign({}, s, { date: dateIn.value || s.date, period: per.value, substitute: sel.value }), function () {});
        subBox.replaceChild(next, sel);
        sel = next;
      };
      per.addEventListener('change', refreshSub);
      dateIn.addEventListener('change', function () {
        if (!dateIn.value) return;
        var next = perSelect(dateIn.value, per.value);
        next.addEventListener('change', refreshSub);
        perBox.replaceChild(next, per);
        per = next;
        refreshSub();
      });
      var save = h('button', { class: 'btn primary' }, '저장');
      var del = h('button', { class: 'btn danger' }, '이 보강 삭제');
      body.appendChild(h('div', { class: 'card', style: 'background:#F9FAFB' }, h('div', { class: 'stack' },
        h('b', { style: 'font-size:14px' }, '보강 수정 (관리자)'),
        h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'flex:1 1 150px' }, field('날짜', dateIn)), perBox),
        h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'flex:0 0 100px' }, field('학년', grade)), h('div', { style: 'flex:0 0 100px' }, field('반', cls)), subBox),
        h('div', { style: 'width:120px' }, field('차시', chasi)),
        field('진행 방법', note),
        h('div', { class: 'hstack' }, save, del),
        h('div', { class: 'tiny muted' }, '과목은 그대로 둬요. 결근 기간 밖의 날짜로 옮기면 결근 기간이 함께 늘어나요.'))));
      save.addEventListener('click', function () {
        run(save, function () {
          if (!dateIn.value) throw new Error('날짜를 골라 주세요.');
          return api('assignSub', { id: s.id, date: dateIn.value, period: per.value, grade: grade.value, cls: cls.value, substitute: sel.value, chasi: chasi.value, note: note.value }).then(refresh);
        }, '저장했어요.').then(function () { close(); }, function () {});
      });
      del.addEventListener('click', function () {
        close();
        confirmBox('보강 삭제', when(s) + ' ' + clsName(s) + ' 보강을 지울까요?\n등록된 자료도 함께 지워져요.', '삭제', function () { return api('deleteSession', { id: s.id }).then(refresh); });
      });
    }
    var close = modal(clsName(s) + (s.subject ? ' ' + s.subject : '') + (s.chasi ? ' · ' + s.chasi + '차시' : ''), body, foot);
  }

  /* 요일×교시 격자 */
  function weekGrid(dates, cellFn) {
    var cols = '56px repeat(' + dates.length + ', minmax(0, 1fr))';
    var head = h('div', { class: 'grid-row', style: 'grid-template-columns:' + cols }, h('div'),
      dates.map(function (d) { var x = L.label(d); return h('div', { class: 'gh' }, x.split('(')[0], ' ', h('span', null, '(' + x.split('(')[1])); }));
    var rows = [];
    for (var p = 1; p <= S.D.maxPeriod; p++) {
      rows.push(h('div', { class: 'grid-row', style: 'grid-template-columns:' + cols }, h('div', { class: 'gp' }, p + '교시'),
        dates.map(function (d) { return p > periodsOn(d) ? h('div', { class: 'cell none' }, '수업 없음') : cellFn(d, p); })));
    }
    return h('div', { class: 'scroll-x' }, h('div', { class: 'grid', style: 'min-width:' + (90 + dates.length * 130) + 'px' }, head, rows));
  }

  function weekNav(state, onChange) {
    var mon = state.week;
    return h('div', { class: 'hstack' },
      h('button', { class: 'btn small', onclick: function () { state.week = L.addDays(mon, -7); onChange(); } }, '‹ 이전 주'),
      h('b', { style: 'padding:0 4px' }, L.short(mon) + ' – ' + L.short(L.addDays(mon, 4))),
      h('button', { class: 'btn small', onclick: function () { state.week = L.addDays(mon, 7); onChange(); } }, '다음 주 ›'),
      h('button', { class: 'btn small', onclick: function () { state.week = L.monday(L.today()); onChange(); } }, '이번 주'));
  }

  /* ---------- 화면: 입장 ---------- */
  function gateView(msg) {
    if (!CFG.API_URL) {
      return h('div', { class: 'gate card stack' }, h('h1', { class: 'title' }, '보강 지원'),
        h('div', { class: 'notice warn' }, '아직 서버 주소가 연결되지 않았어요. 설치 안내서의 "config.js에 주소 넣기" 단계를 진행해 주세요.'));
    }
    var inp = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', placeholder: '학교에서 받은 접속 코드' });
    var btn = h('button', { class: 'btn primary', type: 'submit' }, '들어가기');
    var err = h('div', { class: 'notice bad', style: msg ? '' : 'display:none' }, msg || '');
    var form = h('form', { class: 'gate card stack', onsubmit: function (e) {
      e.preventDefault();
      S.code = inp.value.trim();
      if (!S.code) return;
      run(btn, function () {
        return api('login').then(function () { lsSet('bg_code', S.code); return refresh(); });
      }).catch(function (e2) { S.code = ''; err.style.display = ''; err.textContent = e2.message; inp.select(); });
    } },
      h('div', null, h('div', { class: 'eyebrow' }, '보강 지원'), h('h1', { class: 'title' }, '접속 코드를 입력해 주세요')),
      field('접속 코드', inp), btn, err,
      h('p', { class: 'small muted', style: 'margin:0' }, '이 기기에서 한 번만 입력하면 돼요.'));
    return form;
  }

  /* ---------- 머리 ---------- */
  var NAV = [
    ['#/my', '내 보강'], ['#/materials', '자료 등록'], ['#/plan', '보강 계획표'], ['#/history', '보강 기록'], null,
    ['#/admin/assign', '보강 배정'], ['#/admin/absence', '결근 등록'], ['#/admin/timetable', '시간표'], ['#/admin/settings', '교사·설정']
  ];
  function header() {
    var cur = location.hash || '#/my';
    return h('header', { class: 'top no-print' },
      h('div', { class: 'brand' }, '보강 지원 ', h('span', null, S.data.schoolName || '')),
      h('nav', { class: 'nav', 'aria-label': '메뉴' }, NAV.map(function (n) {
        if (!n) return h('span', { class: 'sep', 'aria-hidden': 'true' });
        return h('a', { href: n[0], class: cur.indexOf(n[0]) === 0 ? 'on' : '' }, n[1]);
      })),
      h('div', { class: 'top-actions' },
        S.admin ? h('span', { class: 'badge info', style: 'align-self:center' }, '관리자') : null,
        h('button', { class: 'btn small', onclick: function (e) { run(e.currentTarget, refresh, '새로 불러왔어요.'); } }, '새로고침'),
        h('button', { class: 'btn small', onclick: function () {
          S.code = ''; S.admin = ''; S.teacher = null; S.data = null;
          lsSet('bg_code', ''); ssSet('bg_admin', ''); ssSet('bg_teacher', '');
          render();
        } }, '나가기')));
  }

  /* ---------- 화면: 내 보강 (보강 교사) ---------- */
  function myView() {
    var st = S.ui.my;
    if (st.name === undefined) st.name = lsGet('bg_me');
    if (!st.week) st.week = L.monday(L.today());
    var names = S.D.names;
    var sel = h('select', { onchange: function () { st.name = sel.value; lsSet('bg_me', st.name); st.day = ''; render(); } },
      opt('', '— 이름을 골라 주세요 —', !st.name), names.map(function (n) { return opt(n, n, n === st.name); }));
    var top = h('div', { class: 'card between' },
      h('div', null, h('div', { class: 'eyebrow' }, '보강 교사 화면'), h('h1', { class: 'title' }, st.name ? st.name + ' 선생님의 보강' : '내 보강')),
      field('내 이름', sel));
    if (!st.name) return [top, h('div', { class: 'notice info' }, '이름을 고르면 들어갈 보강과 자료가 보여요. 다음부터는 이 기기에서 자동으로 골라져요.')];
    var mine = S.D.sessions.filter(function (s) { return s.substitute === st.name; });
    var dates = L.weekDates(st.week);
    var weekSes = mine.filter(function (s) { return s.date >= dates[0] && s.date <= dates[4]; });
    if (!st.day || dates.indexOf(st.day) < 0) {
      var t = L.today();
      st.day = dates.indexOf(t) >= 0 ? t : (weekSes[0] ? weekSes[0].date : dates[0]);
    }
    var daySes = weekSes.filter(function (s) { return s.date === st.day; });
    var next = mine.filter(function (s) { return s.date > dates[4]; })[0];
    return [top,
      h('div', { class: 'card stack' },
        h('div', { class: 'between' }, weekNav(st, function () { st.day = ''; render(); }), h('span', { class: 'small muted' }, '이번 주 보강 ' + weekSes.length + '시간')),
        h('div', { class: 'days' }, dates.map(function (d) {
          var n = weekSes.filter(function (s) { return s.date === d; }).length;
          var lb = L.label(d);
          return h('button', { class: (d === st.day ? 'on ' : '') + (n ? 'has' : ''), onclick: function () { st.day = d; render(); } }, lb.split('(')[1].replace(')', ''), h('br'), lb.split('(')[0] + (n ? ' · ' + n : ''));
        }))),
      daySes.length ? daySes.map(subCard) : h('div', { class: 'notice info' }, L.label(st.day) + '에는 보강이 없어요.' + (next ? ' 다음 보강은 ' + when(next) + '이에요.' : '')),
      next && !weekSes.length ? h('button', { class: 'btn', onclick: function () { st.week = L.monday(next.date); st.day = next.date; render(); } }, '다음 보강 주로 가기') : null];
  }
  function subCard(s) {
    var c = gcol(s.grade);
    var a = S.D.absById[s.absenceId] || {};
    return h('section', { class: 'sub-card', style: 'border-color:' + c[2] },
      h('div', { class: 'hd', style: 'background:' + c[0] + ';color:' + c[1] },
        h('div', null, h('div', { class: 'tiny' }, s.period ? periodText(s) : h('b', null, periodText(s)), ' · 결근 ' + s.teacher), h('div', { style: 'font-size:18px;font-weight:700' }, clsName(s) + (s.subject ? ' ' + s.subject : ''))),
        chasiText(s) ? h('span', { class: 'chip-n', style: 'font-size:14px;padding:3px 10px' }, chasiText(s)) : null),
      h('div', { class: 'bd' },
        !s.period ? h('div', { class: 'notice warn small' }, '교시가 아직 정해지지 않았어요. 정해지면 이 화면에 표시돼요.') : null,
        s.unit ? h('div', { class: 'small', style: 'color:#3D4450' }, s.unit) : null,
        matList(s.mats),
        s.note ? h('div', { class: 'notice', style: 'background:#F5F6F8' }, h('b', null, '진행 방법'), h('div', { class: 'pre' }, s.note)) : null,
        a.note ? h('div', { class: 'notice warn pre' }, a.note) : null,
        !isDone(s) ? h('div', { class: 'notice bad' }, '아직 자료가 등록되지 않았어요. 결근 선생님이나 관리자에게 문의해 주세요.') : null));
  }

  /* ---------- 화면: 자료 등록 (결근 교사) ---------- */
  function teacherGate() {
    var withPin = S.data.teachers.filter(function (t) { return t.hasPin; }).map(function (t) { return t.name; }).sort(ko);
    var sel = h('select', null, opt('', '— 이름 —', true), withPin.map(function (n) { return opt(n, n); }));
    var pin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off' });
    var btn = h('button', { class: 'btn primary', type: 'submit' }, '확인');
    return h('form', { class: 'gate card stack', onsubmit: function (e) {
      e.preventDefault();
      var t = { name: sel.value, pin: pin.value.trim() };
      if (!t.name || !t.pin) return toast('이름과 PIN을 넣어 주세요.', true);
      run(btn, function () { return api('checkTeacher', { teacher: t.name, pin: t.pin }); }).then(function () {
        S.teacher = t; ssSet('bg_teacher', JSON.stringify(t)); render();
      }, function () {});
    } },
      h('div', null, h('div', { class: 'eyebrow' }, '결근 교사 자료 등록'), h('h1', { class: 'title' }, '본인 확인')),
      field('이름', sel), field('교사 PIN', pin), btn,
      h('p', { class: 'small muted', style: 'margin:0' }, 'PIN이 없거나 기억나지 않으면 관리자에게 요청해 주세요.' + (S.admin ? '' : '')),
      S.admin ? h('div', { class: 'notice info' }, '관리자는 PIN 없이 아래에서 선생님을 골라 대신 입력할 수 있어요.') : null,
      S.admin ? (function () {
        var as = h('select', { onchange: function () { S.ui.mat.as = as.value; S.ui.mat.sel = ''; S.ui.mat.absId = ''; render(); } }, opt('', '— 선생님 선택 —', true),
          S.data.absences.map(function (a) { return a.teacher; }).filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort(ko).map(function (n) { return opt(n, n); }));
        return field('관리자로 대신 입력', as);
      })() : null);
  }

  function materialsView() {
    var st = S.ui.mat;
    var who = S.teacher ? S.teacher.name : (S.admin ? st.as : '');
    if (!who) return teacherGate();
    var abs = S.data.absences.filter(function (a) { return a.teacher === who; }).sort(function (a, b) { return a.start < b.start ? 1 : -1; });
    var logout = h('button', { class: 'btn small', onclick: function () { S.teacher = null; ssSet('bg_teacher', ''); st.as = ''; st.sel = ''; render(); } }, S.teacher ? '다른 선생님으로' : '선생님 다시 고르기');
    if (!abs.length) return [h('div', { class: 'card between' }, h('h1', { class: 'title' }, who + ' 선생님'), logout), h('div', { class: 'notice info' }, '등록된 결근 기록이 없어요. 관리자가 결근을 등록하면 여기에서 자료를 넣을 수 있어요.')];
    var t = L.today();
    if (!st.absId || !abs.some(function (a) { return a.id === st.absId; })) {
      var curA = abs.filter(function (a) { return a.start <= t && t <= a.end; })[0] || abs.filter(function (a) { return a.end >= t; }).pop() || abs[0];
      st.absId = curA.id;
    }
    var mineAll = S.D.sessions.filter(function (s) { return s.teacher === who; });
    var list = mineAll.filter(function (s) { return s.absenceId === st.absId; });
    var done = list.filter(isDone).length;
    if (!st.sel || !S.D.sesById[st.sel] || S.D.sesById[st.sel].absenceId !== st.absId) st.sel = (list.filter(function (s) { return !isDone(s); })[0] || list[0] || {}).id || '';
    var a = S.D.absById[st.absId];
    var absSel = abs.length > 1 ? h('select', { 'aria-label': '결근 기간', onchange: function () { st.absId = absSel.value; st.sel = ''; render(); } }, abs.map(function (x) { return opt(x.id, absenceLabel(x), x.id === st.absId); })) : null;
    var head = h('div', { class: 'card between' },
      h('div', null, h('div', { class: 'eyebrow' }, '결근 교사 자료 등록'), h('h1', { class: 'title' }, who + ' 선생님의 보강 자료 ', h('small', null, L.label(a.start) + ' – ' + L.label(a.end) + (a.reason ? ' · ' + a.reason : '')))),
      h('div', { class: 'hstack' }, absSel,
        h('div', { style: 'min-width:180px' }, h('div', { class: 'small', style: 'font-weight:700;margin-bottom:4px' }, done + ' / ' + list.length + ' 등록'), h('div', { class: 'bar' }, h('div', { style: 'width:' + (list.length ? Math.round(done / list.length * 100) : 0) + '%' }))),
        logout));
    var left = h('div', { class: 'side-col' }, h('div', { class: 'card list' },
      list.length ? list.map(function (s) {
        return h('button', { class: 'item' + (s.id === st.sel ? ' on' : ''), onclick: function () { st.sel = s.id; render(); } },
          h('span', { class: 'when' }, when(s)),
          h('span', { class: 'what' }, clsName(s), s.chasi ? h('div', { class: 'small muted', style: 'font-weight:400' }, s.chasi + '차시') : null),
          h('span', { class: 'badge ' + (isDone(s) ? 'ok' : 'bad') }, isDone(s) ? '등록 완료' : '미등록'));
      }) : h('div', { class: 'muted small' }, '이 기간에 보강 수업이 없어요.')));
    var s = S.D.sesById[st.sel];
    return [head, h('div', { class: 'row' }, left, h('div', { class: 'main-col' }, s ? materialForm(s, mineAll) : null))];
  }

  function materialForm(s, mineAll) {
    var st = S.ui.mat;
    st.tab = st.tab || 'file';
    st.drafts = st.drafts || {};
    var dr = st.drafts[s.id] || { chasi: s.chasi, totalChasi: s.totalChasi, unit: s.unit, note: s.note || '' };
    var chasi = h('input', { type: 'number', min: '1', max: '200', value: dr.chasi });
    var total = h('input', { type: 'number', min: '1', max: '200', value: dr.totalChasi });
    var unit = h('input', { type: 'text', maxlength: '200', value: dr.unit, placeholder: '예) 2. 물질의 구성 – 원소 기호' });
    var note = h('textarea', { rows: '5', maxlength: '2000', placeholder: '예) 영상 20분 시청 후 활동지 1~2번 해결. 활동지는 교탁 서랍에 있습니다.' });
    note.value = dr.note;
    function payload() { return { id: s.id, chasi: chasi.value, totalChasi: total.value, unit: unit.value, note: note.value }; }
    [chasi, total, unit, note].forEach(function (el) { el.addEventListener('input', function () { var p = payload(); delete p.id; st.drafts[s.id] = p; }); });
    function saveForm() { return api('saveSession', payload()).then(function (r) { delete st.drafts[s.id]; return r; }); }
    var dirty = !!st.drafts[s.id];
    var saveBtn = h('button', { class: 'btn primary' }, '저장');
    saveBtn.addEventListener('click', function () { run(saveBtn, function () { return saveForm().then(refresh); }, '저장했어요.').catch(function () {}); });

    function delMat(m, btn) { run(btn, function () { return saveForm().then(function () { return api('deleteMaterial', { id: m.id }); }).then(refresh); }, '지웠어요.').catch(function () {}); }

    var tabs = h('div', { class: 'seg', role: 'tablist' }, [['file', '파일 올리기'], ['video', '영상 올리기'], ['link', '링크 넣기']].map(function (x) {
      return h('button', { class: st.tab === x[0] ? 'on' : '', role: 'tab', 'aria-selected': st.tab === x[0] ? 'true' : 'false', onclick: function () { st.tab = x[0]; render(); } }, x[1]);
    }));
    var adder;
    if (st.tab === 'link') {
      var lname = h('input', { type: 'text', maxlength: '120', placeholder: '예) EBS 강의, 구글 클래스룸 퀴즈' });
      var lurl = h('input', { type: 'url', placeholder: 'https://' });
      var lkind = h('select', null, opt('link', '일반 링크'), opt('video', '영상 링크 (유튜브·드라이브)'));
      var lbtn = h('button', { class: 'btn dark' }, '추가');
      lbtn.addEventListener('click', function () {
        if (!/^https:\/\//i.test(lurl.value.trim())) return toast('https:// 로 시작하는 주소를 넣어 주세요.', true);
        run(lbtn, function () { return saveForm().then(function () { return api('addLink', { sessionId: s.id, name: lname.value, url: lurl.value.trim(), kind: lkind.value }); }).then(refresh); }, '링크를 추가했어요.').catch(function () {});
      });
      adder = h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'flex:1 1 160px' }, field('이름', lname)), h('div', { style: 'flex:2 1 240px' }, field('주소', lurl)), field('종류', lkind), lbtn);
    } else {
      var isVideo = st.tab === 'video';
      var finp = h('input', { type: 'file', class: 'sr', multiple: true, accept: isVideo ? 'video/*' : '.pdf,.hwp,.hwpx,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.gif,.zip,.txt' });
      var prog = h('div', { class: 'small muted' });
      finp.addEventListener('change', function () {
        var files = Array.prototype.slice.call(finp.files || []);
        if (!files.length) return;
        var big = files.filter(function (f) { return f.size > MAX_UPLOAD; });
        if (big.length) { toast(big[0].name + ' 파일이 25MB를 넘어요. 큰 영상은 유튜브(일부 공개)나 드라이브에 올리고 "링크 넣기"로 넣어 주세요.', true); finp.value = ''; return; }
        var i = 0;
        run(null, function () { return saveForm().then(next); }, '올렸어요.').catch(function () { prog.textContent = ''; });
        function next() {
          if (i >= files.length) return refresh();
          var f = files[i++];
          prog.textContent = f.name + ' 올리는 중… (' + i + '/' + files.length + ')';
          return fileToBase64(f).then(function (b64) {
            return api('upload', { sessionId: s.id, name: f.name, mimeType: f.type, base64: b64, kind: isVideo ? 'video' : 'file' });
          }).then(next);
        }
      });
      adder = h('div', { class: 'stack' }, h('label', { class: 'drop', for: (finp.id = 'up' + s.id) },
        h('strong', null, isVideo ? '영상 파일을 골라 주세요' : '활동지·PPT·한글 파일을 골라 주세요'),
        h('span', { class: 'tiny muted' }, isVideo ? 'mp4·mov 25MB까지 · 더 큰 영상은 링크로' : 'pdf·hwp·pptx·docx·이미지 · 25MB까지')), finp, prog);
    }

    /* 다른 반에 복사 */
    var others = mineAll.filter(function (x) { return x.id !== s.id; });
    var classes = [];
    others.forEach(function (x) { var k = clsShort(x); if (classes.indexOf(k) < 0) classes.push(k); });
    classes.sort(function (p, q) { var a = p.split('-').map(Number), b = q.split('-').map(Number); return a[0] - b[0] || a[1] - b[1]; });
    st.picks = (st.picks || []).filter(function (id) { return S.D.sesById[id] && id !== s.id; });
    if (!st.pickCls || classes.indexOf(st.pickCls) < 0) st.pickCls = classes.filter(function (k) { return k !== clsShort(s); })[0] || classes[0] || '';
    var sesOfCls = others.filter(function (x) { return clsShort(x) === st.pickCls; });
    var clsSel = h('select', { onchange: function () { st.pickCls = clsSel.value; render(); } }, classes.map(function (k) { var p = k.split('-'); return opt(k, p[0] + '학년 ' + p[1] + '반', k === st.pickCls); }));
    var sesSel = h('select', null, sesOfCls.map(function (x) { return opt(x.id, when(x) + (x.chasi ? ' · ' + x.chasi + '차시' : '') + (isDone(x) ? ' (등록됨)' : '')); }));
    var addBtn = h('button', { class: 'btn', style: 'border-color:#2350B8;color:#2350B8;font-weight:700', onclick: function () {
      if (sesSel.value && st.picks.indexOf(sesSel.value) < 0) st.picks.push(sesSel.value);
      render();
    } }, '+ 추가');
    var withChasi = h('input', { type: 'checkbox', id: 'wc' });
    var copyBtn = h('button', { class: 'btn dark' }, st.picks.length ? '선택한 ' + st.picks.length + '개 수업에 복사' : '선택한 수업에 복사');
    copyBtn.disabled = !st.picks.length;
    copyBtn.addEventListener('click', function () {
      var ids = st.picks.slice();
      run(copyBtn, function () {
        return saveForm().then(function () { return api('copySession', { fromId: s.id, toIds: ids, withChasi: withChasi.checked }); }).then(function (r) { st.picks = []; return refresh().then(function () { return r; }); });
      }, ids.length + '개 수업에 복사했어요.').catch(function () {});
    });
    var nextSame = others.filter(function (x) { return clsShort(x) === clsShort(s) && cmpSession(x, s) > 0; })[0];
    var nextBtn = h('button', { class: 'btn' }, '같은 반 다음 차시에 복사');
    nextBtn.disabled = !nextSame;
    if (nextSame) nextBtn.title = when(nextSame);
    nextBtn.addEventListener('click', function () {
      run(nextBtn, function () {
        return saveForm().then(function () { return api('copySession', { fromId: s.id, toIds: [nextSame.id], withChasi: false }); })
          .then(function () { return chasi.value ? api('saveSession', { id: nextSame.id, chasi: Number(chasi.value) + 1 }) : null; })
          .then(function () { st.sel = nextSame.id; return refresh(); });
      }, when(nextSame) + '에 복사했어요.').catch(function () {});
    });

    return h('div', { class: 'card stack', style: 'gap:16px' },
      h('div', null, h('div', { class: 'eyebrow' }, when(s) + ' · 보강 교사 ' + (s.substitute || '미배정')), h('h2', { style: 'margin:2px 0 0;font-size:21px' }, clsName(s) + (s.subject ? ' ' + s.subject : ''))),
      h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'width:110px' }, field('이번 차시', chasi)), h('div', { style: 'width:110px' }, field('전체 차시', total)), h('div', { style: 'flex:1 1 240px' }, field('단원 · 학습 주제', unit))),
      h('div', { class: 'stack' }, h('b', null, '보강 자료'), tabs, adder, matList(s.mats, delMat)),
      field('보강 선생님께 진행 방법', note),
      h('div', { class: 'hstack', style: 'justify-content:flex-end' }, dirty ? h('span', { class: 'small', style: 'color:#6A3A00' }, '저장하지 않은 내용이 있어요') : null, saveBtn),
      others.length ? h('div', { class: 'card stack', style: 'background:#F9FAFB' },
        h('div', null, h('b', null, '다른 반에도 같은 수업 적용'), h('div', { class: 'tiny muted' }, '학년이 달라도 복사할 수 있어요. 단원 · 진행 방법 · 자료가 함께 복사돼요 (먼저 저장돼요).')),
        h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'flex:1 1 140px' }, field('반 선택', clsSel)), h('div', { style: 'flex:2 1 220px' }, field('적용할 수업', sesSel)), addBtn),
        h('div', { class: 'chips' }, st.picks.length ? st.picks.map(function (id) {
          var x = S.D.sesById[id];
          return h('span', { class: 'chip' }, clsName(x) + ' · ' + when(x), h('button', { 'aria-label': clsName(x) + ' 선택 해제', onclick: function () { st.picks = st.picks.filter(function (y) { return y !== id; }); render(); } }, '×'));
        }) : h('span', { class: 'small muted' }, '선택한 수업이 없어요.')),
        h('label', { class: 'small hstack', for: 'wc', style: 'gap:6px' }, withChasi, '차시 번호도 똑같이 복사'),
        h('div', { class: 'hstack', style: 'justify-content:flex-end' }, nextBtn, copyBtn)) : null);
  }

  /* ---------- 화면: 보강 계획표 ---------- */
  function editAbsenceNote(a) {
    var nt = h('textarea', { rows: '4', maxlength: '1000' });
    nt.value = a.note || '';
    var ok = h('button', { class: 'btn primary' }, '저장');
    var close = modal('전체 안내 수정', field('모든 보강 교사에게 보일 안내', nt), [h('button', { class: 'btn', onclick: function () { close(); } }, '취소'), ok]);
    ok.addEventListener('click', function () {
      run(ok, function () { return api('updateAbsence', { id: a.id, note: nt.value }).then(refresh); }, '저장했어요.').then(function () { close(); }, function () {});
    });
  }

  function planView() {
    var st = S.ui.plan;
    var abs = S.data.absences.slice().sort(function (a, b) { return a.start < b.start ? 1 : -1; });
    if (!abs.length) return h('div', { class: 'notice info' }, '아직 등록된 결근이 없어요. 관리자 메뉴의 "결근 등록"에서 결근을 등록하거나 보강 계획 엑셀을 가져와 주세요.');
    var t = L.today();
    if (!st.absId || !S.D.absById[st.absId]) st.absId = (abs.filter(function (a) { return a.start <= t && t <= a.end; })[0] || abs[0]).id;
    var a = S.D.absById[st.absId];
    var ses = S.D.sessions.filter(function (s) { return s.absenceId === a.id; });
    var weeks = [];
    for (var m = L.monday(a.start); m <= a.end && weeks.length < 60; m = L.addDays(m, 7)) weeks.push(m);
    if (L.parse(a.start).getDay() === 6 || L.parse(a.start).getDay() === 0) weeks.unshift(L.monday(L.addDays(a.start, -3)));
    weeks = weeks.filter(function (w) { return ses.some(function (s) { return s.date >= w && s.date <= L.addDays(w, 4); }) || (w <= a.end && L.addDays(w, 4) >= a.start); });
    if (!weeks.length) weeks = [L.monday(a.start)];
    if (!st.week || weeks.indexOf(st.week) < 0) st.week = weeks.indexOf(L.monday(t)) >= 0 ? L.monday(t) : weeks[0];
    var dates = L.weekDates(st.week).filter(function (d) { return d >= a.start && d <= a.end; });
    if (!dates.length) dates = L.weekDates(st.week);
    var sel = h('select', { 'aria-label': '결근', onchange: function () { st.absId = sel.value; st.week = ''; render(); } }, abs.map(function (x) { return opt(x.id, absenceLabel(x), x.id === a.id); }));
    var subs = {}, cls = {};
    ses.forEach(function (s) { if (s.substitute) subs[s.substitute] = 1; cls[clsShort(s)] = 1; });
    var unassigned = ses.filter(function (s) { return !s.substitute; }).length;
    var undated = ses.filter(function (s) { return !s.period; });
    var grid = weekGrid(dates, function (d, p) {
      var here = ses.filter(function (s) { return s.date === d && String(s.period) === String(p); });
      if (!here.length) return h('div', { class: 'cell empty' });
      return h('div', { class: 'cell' }, here.length > 1 ? h('span', { class: 'multi' }, here.length + '개 반 동시 진행') : null, here.map(function (s) { return slot(s); }));
    });
    var codes = Object.keys(cls).sort(function (p, q) { var x = p.split('-').map(Number), y = q.split('-').map(Number); return x[0] - y[0] || x[1] - y[1]; });
    return [
      h('div', { class: 'card between' },
        h('div', null, h('div', { class: 'eyebrow' }, '결근자별 보강 계획표'), h('h1', { class: 'title' }, a.teacher + ' 선생님 ', h('small', null, L.label(a.start) + ' – ' + L.label(a.end) + (a.reason ? ' · ' + a.reason : '')))),
        h('div', { class: 'hstack' }, sel,
          h('div', { class: 'stats' },
            h('div', { class: 'stat' }, h('b', null, ses.length), h('span', null, '보강 시간')),
            h('div', { class: 'stat' }, h('b', null, codes.length), h('span', null, '학급')),
            h('div', { class: 'stat' }, h('b', null, Object.keys(subs).length), h('span', null, '보강 교사')),
            h('div', { class: 'stat' }, h('b', { style: unassigned ? 'color:#A12B2B' : '' }, unassigned), h('span', null, '미배정')),
            h('div', { class: 'stat' }, h('b', null, ses.filter(isDone).length + '/' + ses.length), h('span', null, '자료 등록'))))),
      S.admin ? h('div', { class: 'notice warn pre', style: 'display:flex;gap:10px;align-items:flex-start' },
        h('div', { style: 'flex:1' }, h('b', null, '전체 안내 · '), a.note || h('span', { class: 'muted' }, '없음')),
        h('button', { class: 'btn small no-print', onclick: function () { editAbsenceNote(a); } }, '전체 안내 수정'))
        : (a.note ? h('div', { class: 'notice warn pre' }, h('b', null, '전체 안내 · '), a.note) : null),
      undated.length ? h('section', { class: 'card stack' },
        h('div', { class: 'between', style: 'align-items:center' },
          h('h2', { style: 'margin:0' }, '교시 미정 보강 ', h('span', { class: 'badge bad' }, undated.length + '건')),
          h('span', { class: 'small muted' }, S.admin ? '눌러서 교시를 정하면 아래 표로 옮겨져요.' : '교시가 정해지면 아래 표로 옮겨져요.')),
        h('div', { class: 'hstack', style: 'align-items:stretch' }, undated.map(function (s) { return h('div', { style: 'width:220px;display:flex' }, slot(s, { showWhen: true })); }))) : null,
      h('div', { class: 'card' },
        h('div', { class: 'between', style: 'margin-bottom:12px' }, h('h2', { style: 'margin:0' }, '요일 · 교시별 보강'),
          h('div', { class: 'hstack no-print' },
            weeks.length > 1 ? h('div', { class: 'seg' }, weeks.map(function (w) { return h('button', { class: w === st.week ? 'on' : '', onclick: function () { st.week = w; render(); } }, L.short(w) + ' 주'); })) : null,
            h('button', { class: 'btn small', onclick: function () { window.print(); } }, '인쇄'))),
        grid),
      h('div', { class: 'card stack' }, h('h2', { style: 'margin:0' }, '학급별 보강 진도'),
        codes.map(function (k) {
          var steps = ses.filter(function (s) { return clsShort(s) === k; });
          var c = gcol(k.split('-')[0]);
          return h('div', { class: 'hstack', style: 'padding:10px 0;border-top:1px solid #EEF0F3' },
            h('b', { style: 'width:100px;color:' + c[1] }, k.split('-')[0] + '학년 ' + k.split('-')[1] + '반'),
            steps.map(function (s) {
              return h('button', { class: 'slot', style: 'width:auto;background:' + c[0] + ';color:' + c[1] + ';border-color:' + c[2], onclick: function () { openSession(s); } },
                h('b', null, s.chasi ? s.chasi + '차시' : '차시 미정'), h('span', { class: 'meta' }, when(s) + ' · ' + (s.substitute || '미배정')));
            }));
        }))];
  }

  /* ---------- 화면: 보강 기록 ---------- */
  function historyView() {
    var st = S.ui.hist;
    var all = S.D.sessions;
    var months = [];
    all.forEach(function (s) { var m = s.date.slice(0, 7); if (months.indexOf(m) < 0) months.push(m); });
    var absent = [], subs = [], classes = [];
    all.forEach(function (s) {
      if (absent.indexOf(s.teacher) < 0) absent.push(s.teacher);
      if (s.substitute && subs.indexOf(s.substitute) < 0) subs.push(s.substitute);
      if (classes.indexOf(clsShort(s)) < 0) classes.push(clsShort(s));
    });
    absent.sort(ko); subs.sort(ko);
    classes.sort(function (p, q) { var x = p.split('-').map(Number), y = q.split('-').map(Number); return x[0] - y[0] || x[1] - y[1]; });
    function filt(key, label, items, fmt) {
      var s = h('select', { onchange: function () { st[key] = s.value; render(); } }, opt('', '전체', !st[key]), items.map(function (v) { return opt(v, fmt ? fmt(v) : v, st[key] === v); }));
      return h('div', { style: 'flex:1 1 140px' }, field(label, s));
    }
    var rows = all.filter(function (s) {
      return (!st.month || s.date.slice(0, 7) === st.month) && (!st.absent || s.teacher === st.absent) && (!st.sub || s.substitute === st.sub) && (!st.cls || clsShort(s) === st.cls);
    });
    var xl = h('button', { class: 'btn', onclick: function () {
      downloadAoa([['날짜', '요일', '교시', '학년', '반', '과목', '결근 교사', '보강 교사', '차시', '단원', '진행 방법', '자료']].concat(rows.map(function (s) {
        return [s.date, s.day, Number(s.period), Number(s.grade), Number(s.cls), s.subject, s.teacher, s.substitute, s.chasi, s.unit, s.note, s.mats.map(function (m) { return m.name + ' ' + m.url; }).join('\n')];
      })), '보강기록.xlsx', '보강 기록');
    } }, '엑셀로 내려받기');
    return [
      h('div', { class: 'card between' }, h('div', null, h('div', { class: 'eyebrow' }, '날짜순'), h('h1', { class: 'title' }, '보강 기록 ', h('small', null, rows.length + '건'))), xl),
      h('div', { class: 'card hstack', style: 'align-items:flex-end' },
        filt('month', '월', months, function (m) { return m.slice(0, 4) + '년 ' + Number(m.slice(5)) + '월'; }), filt('absent', '결근 교사', absent), filt('sub', '보강 교사', subs), filt('cls', '학급', classes)),
      h('div', { class: 'card scroll-x' }, rows.length ? h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, ['날짜', '교시', '학급', '결근', '보강', '차시', '내용', '자료'].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, rows.map(function (s) {
          return h('tr', { class: 'click', tabindex: '0', onclick: function () { openSession(s); }, onkeydown: function (e) { if (e.key === 'Enter') openSession(s); } },
            h('td', { style: 'white-space:nowrap' }, L.label(s.date)), h('td', null, s.period || '미정'), h('td', { style: 'white-space:nowrap' }, clsShort(s) + (s.subject ? ' ' + s.subject : '')),
            h('td', null, s.teacher), h('td', null, s.substitute || h('span', { class: 'badge bad' }, '미배정')), h('td', null, s.chasi || ''),
            h('td', { style: 'min-width:200px' }, s.unit || s.note), h('td', null, s.mats.length || ''));
        }))) : h('div', { class: 'muted' }, '조건에 맞는 기록이 없어요.'))];
  }

  /* ---------- 관리자 ---------- */
  function adminGate() {
    var pw = h('input', { type: 'password', autocomplete: 'current-password' });
    var btn = h('button', { class: 'btn primary', type: 'submit' }, '관리자 모드 켜기');
    return h('form', { class: 'gate card stack', onsubmit: function (e) {
      e.preventDefault();
      var v = pw.value;
      run(btn, function () { return api('checkAdmin', { admin: v }); }).then(function () { S.admin = v; ssSet('bg_admin', v); render(); }, function () { pw.select(); });
    } }, h('div', null, h('div', { class: 'eyebrow' }, '관리자'), h('h1', { class: 'title' }, '관리자 비밀번호')), field('비밀번호', pw), btn,
      h('p', { class: 'small muted', style: 'margin:0' }, '브라우저 창을 닫으면 관리자 모드가 꺼져요.'));
  }

  function assignView() {
    var st = S.ui.assign;
    if (!st.week) st.week = L.monday(L.today());
    var dates = L.weekDates(st.week);
    var weekSes = S.D.sessions.filter(function (s) { return s.date >= dates[0] && s.date <= dates[4]; });
    if (st.who === undefined) st.who = (weekSes.filter(function (s) { return s.substitute; })[0] || {}).substitute || '';
    var whoSel = h('select', { onchange: function () { st.who = whoSel.value; render(); } }, opt('', '— 보강 교사 선택 —', !st.who),
      S.D.names.map(function (n) { var c = weekSes.filter(function (s) { return s.substitute === n; }).length; return opt(n, n + (c ? ' (' + c + '시간)' : ''), n === st.who); }));
    var mine = weekSes.filter(function (s) { return s.substitute === st.who; });
    var own = S.D.tt[st.who] || {};
    var grid = weekGrid(dates, function (d, p) {
      var here = mine.filter(function (s) { return s.date === d && String(s.period) === String(p); });
      var o = own[L.dayOf(d) + '-' + p];
      var open = weekSes.filter(function (s) { return !s.substitute && s.date === d && String(s.period) === String(p); });
      var away = S.data.absences.some(function (a) { return a.teacher === st.who && a.start <= d && d <= a.end; });
      if (here.length) return h('div', { class: 'cell' }, here.map(function (s) { var w = o ? '본인 수업(' + o.grade + '-' + o.cls + ')과 겹쳐요' : away ? '이 날 결근이에요' : ''; return [slot(s, { showTeacher: true, showSub: false, compact: true, warn: w }), w ? h('span', { class: 'tiny', style: 'color:#A12B2B;font-weight:700' }, '⚠ ' + w) : null]; }));
      if (away) return h('div', { class: 'cell none' }, '결근');
      if (o) return h('div', { class: 'cell own' }, '본인 수업', h('b', null, o.grade + '-' + o.cls + ' ' + (o.subject || '')));
      if (open.length && st.who) return h('button', { class: 'cell empty clickable', style: 'background:#fff;font-size:12px;color:#A12B2B', onclick: function () { assignHere(open); } }, '미배정 ' + open.length + ' · 배정하기');
      return h('div', { class: 'cell empty' });
    });
    function assignHere(open) {
      var close = modal(st.who + ' 선생님에게 배정', h('div', { class: 'list' }, open.map(function (s) {
        var b = h('button', { class: 'btn primary small' }, '배정');
        b.addEventListener('click', function () { run(b, function () { return api('assignSub', { id: s.id, substitute: st.who }).then(refresh); }, '배정했어요.').then(function () { close(); }, function () {}); });
        return h('div', { class: 'mat' }, h('span', { style: 'flex:1' }, when(s) + ' · ' + clsName(s) + ' · 결근 ' + s.teacher), b);
      })));
    }
    var unassigned = weekSes.filter(function (s) { return !s.substitute; });
    var weekAbs = S.data.absences.filter(function (a) { return a.start <= dates[4] && a.end >= dates[0]; });
    return [
      h('div', { class: 'row' },
        h('section', { class: 'card main-col' },
          h('div', { class: 'between', style: 'margin-bottom:12px' },
            h('div', null, h('div', { class: 'eyebrow' }, '보강 교사 시간표'), h('h1', { class: 'title' }, st.who ? st.who + ' 선생님 ' : '보강 배정 ', st.who ? h('small', null, '이번 주 보강 ' + mine.length + '시간') : null)),
            h('div', { class: 'hstack' }, field('보강 교사', whoSel), weekNav(st, render))),
          h('div', { class: 'legend' },
            h('span', null, h('i', { style: 'background:#E3EEFF;border:1px solid #9DBCF2' }), '1학년'), h('span', null, h('i', { style: 'background:#FFEBD2;border:1px solid #F2B871' }), '2학년'),
            h('span', null, h('i', { style: 'background:#EDE5FB;border:1px solid #BDA6EA' }), '3학년'), h('span', null, h('i', { style: 'background:#EEF0F3' }), '본인 수업'),
            h('span', null, h('i', { style: 'border:1px dashed #AEB4BE' }), '빈 시간')),
          st.who ? grid : h('div', { class: 'notice info' }, '보강 교사를 고르면 본인 시간표 위에 보강이 겹쳐 보여요.')),
        h('aside', { class: 'side-col' },
          h('section', { class: 'card stack' }, h('h2', { style: 'margin:0' }, '이번 주 미배정 보강 ', h('span', { class: 'badge ' + (unassigned.length ? 'bad' : 'ok') }, unassigned.length + '건')),
            unassigned.length ? unassigned.map(function (s) {
              return h('div', { class: 'stack', style: 'gap:6px;padding:10px 0;border-top:1px solid #EEF0F3' },
                h('div', { class: 'small' }, h('b', null, when(s) + ' · ' + clsName(s)), ' · 결근 ' + s.teacher),
                subSelect(s, function (v, el) { el.disabled = true; run(null, function () { return api('assignSub', { id: s.id, substitute: v }).then(refresh); }, v ? v + ' 선생님으로 배정했어요.' : '배정을 풀었어요.').catch(function () { el.disabled = false; }); }));
            }) : h('div', { class: 'small muted' }, '이번 주 보강은 모두 배정됐어요.')),
          h('section', { class: 'card stack' }, h('h2', { style: 'margin:0' }, '이번 주 결근'),
            weekAbs.length ? weekAbs.map(function (a) {
              var n = S.D.sessions.filter(function (s) { return s.absenceId === a.id; });
              return h('div', { class: 'stack', style: 'gap:2px;padding-top:8px;border-top:1px solid #EEF0F3' },
                h('div', { class: 'between', style: 'align-items:center' }, h('b', null, a.teacher + ' 선생님'), h('a', { href: '#/plan', onclick: function () { S.ui.plan.absId = a.id; S.ui.plan.week = ''; } }, '계획표')),
                h('div', { class: 'small muted' }, L.label(a.start) + ' – ' + L.label(a.end) + (a.reason ? ' · ' + a.reason : '') + ' · 보강 ' + n.length + '시간'),
                h('div', { class: 'tiny', style: 'font-weight:700;color:' + (n.filter(isDone).length < n.length ? '#A12B2B' : '#1F6B45') }, '자료 등록 ' + n.filter(isDone).length + ' / ' + n.length));
            }) : h('div', { class: 'small muted' }, '이번 주 결근이 없어요.'))))];
  }

  function absenceView() {
    var st = S.ui.abs;
    var names = S.D.names;
    var teacher = h('select', null, opt('', '— 선택 —', true), names.map(function (n) { return opt(n, n); }));
    var reason = h('input', { type: 'text', list: 'reasons', maxlength: '40', placeholder: '예) 병가' });
    var reasons = h('datalist', { id: 'reasons' }, ['병가', '장기재직 휴가', '연가', '출장', '연수', '공가', '특별휴가'].map(function (r) { return h('option', { value: r }); }));
    var start = h('input', { type: 'date' }), end = h('input', { type: 'date' });
    var note = h('textarea', { rows: '2', maxlength: '1000', placeholder: '모든 보강 교사에게 보일 안내 (선택)' });
    var preview = h('div', { class: 'small muted' });
    function upd() {
      if (!teacher.value || !start.value || !end.value || end.value < start.value) { preview.textContent = ''; return; }
      var tt = S.D.tt[teacher.value] || {}, n = 0;
      for (var d = start.value; d <= end.value; d = L.addDays(d, 1)) { var day = L.dayOf(d); Object.keys(tt).forEach(function (k) { if (k.split('-')[0] === day) n++; }); }
      preview.textContent = n ? '시간표 기준 보강 ' + n + '시간이 만들어져요.' : '이 선생님 시간표가 없어서 보강이 자동으로 만들어지지 않아요. 등록 후 "수업 추가"로 넣거나, 보강 계획 엑셀을 가져와 주세요.';
    }
    [teacher, start, end].forEach(function (x) { x.addEventListener('change', upd); });
    start.addEventListener('change', function () { if (!end.value || end.value < start.value) { end.value = start.value; upd(); } });
    var create = h('button', { class: 'btn primary' }, '결근 등록');
    create.addEventListener('click', function () {
      if (!teacher.value || !start.value || !end.value) return toast('교사와 기간을 넣어 주세요.', true);
      run(create, function () { return api('createAbsence', { teacher: teacher.value, reason: reason.value, start: start.value, end: end.value, note: note.value }).then(function (r) { S.ui.plan.absId = r.id; return refresh().then(function () { return r; }); }); }, '결근을 등록했어요.').catch(function () {});
    });

    /* 보강 계획 엑셀 가져오기 */
    var fin = h('input', { type: 'file', accept: '.xlsx,.xls', class: 'sr', id: 'planfile' });
    fin.addEventListener('change', function () {
      var f = fin.files && fin.files[0];
      if (!f) return;
      run(null, function () { return readAoa(f).then(function (aoa) { st.imp = L.parsePlan(aoa); st.imp.fileName = f.name; render(); }); }).catch(function () {});
    });
    var imp = st.imp;
    var impBox = null;
    if (imp) {
      var it = h('input', { type: 'text', list: 'tnames', value: imp.teacher, maxlength: '30' });
      var tl = h('datalist', { id: 'tnames' }, names.map(function (n) { return h('option', { value: n }); }));
      var ir = h('input', { type: 'text', list: 'reasons', maxlength: '40', placeholder: '예) 병가' });
      var inote = h('textarea', { rows: '2', maxlength: '1000' });
      inote.value = imp.notes.join('\n');
      var go = h('button', { class: 'btn primary' }, imp.rows.length + '건 가져오기');
      go.disabled = !imp.rows.length;
      go.addEventListener('click', function () {
        if (!it.value.trim()) return toast('결근 교사 이름을 넣어 주세요.', true);
        run(go, function () {
          return api('importPlan', { teacher: it.value.trim(), reason: ir.value, note: inote.value, rows: imp.rows }).then(function (r) { st.imp = null; S.ui.plan.absId = r.id; S.ui.plan.week = ''; return refresh(); }).then(function () { location.hash = '#/plan'; });
        }, '보강 계획을 가져왔어요.').catch(function () {});
      });
      var unknown = imp.rows.filter(function (r) { return r.substitute && names.indexOf(r.substitute) < 0; }).map(function (r) { return r.substitute; }).filter(function (v, i, arr) { return arr.indexOf(v) === i; });
      impBox = h('div', { class: 'stack', style: 'border-top:1px solid #E2E5EA;padding-top:12px' },
        h('div', { class: 'small' }, h('b', null, imp.fileName), ' · 보강 ' + imp.rows.length + '건'),
        imp.warnings.map(function (w) { return h('div', { class: 'notice warn small' }, w); }),
        unknown.length ? h('div', { class: 'notice info small' }, '교사 목록에 없는 이름: ' + unknown.join(', ') + ' — 그대로 들어가요. 시간표를 올리면 공강 여부도 함께 확인돼요.') : null,
        h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['날짜', '교시', '학급', '보강 교사', '차시', '보강 자료'].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, imp.rows.map(function (r) { return h('tr', null, h('td', null, L.label(r.date)), h('td', null, r.period), h('td', null, r.grade + '-' + r.cls), h('td', null, r.substitute), h('td', null, r.chasi), h('td', null, r.note)); })))),
        h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'flex:1 1 160px' }, field('결근 교사', it)), tl, h('div', { style: 'flex:1 1 160px' }, field('사유', ir))),
        field('전체 안내 (엑셀 아래쪽 메모)', inote),
        h('div', { class: 'hstack', style: 'justify-content:flex-end' }, h('button', { class: 'btn', onclick: function () { st.imp = null; render(); } }, '취소'), go));
    }
    var tpl = h('button', { class: 'btn small', onclick: function () {
      downloadAoa([['홍길동T 보강'], [null, '12/14(월)', '교시', '보강자', '차시', '보강자료', '12/15(화)', '교시', '보강자', '차시', '보강자료'],
        [null, 301, 1, '김보강', '1차', '교과서 30~32쪽 읽고 학습지', 302, 3, '이보강', '2차', '영상 시청 후 자습'], [null, null, '전체 안내 메모는 표 아래에 적어 주세요.']], '보강계획_양식.xlsx', '보강 계획');
    } }, '양식 내려받기');

    var abs = S.data.absences.slice().sort(function (a, b) { return a.start < b.start ? 1 : -1; });
    return [
      h('div', { class: 'row' },
        h('section', { class: 'card stack main-col' }, h('h2', { style: 'margin:0' }, '결근 등록'),
          h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'flex:1 1 150px' }, field('결근 교사', teacher)), h('div', { style: 'flex:1 1 150px' }, field('사유', reason)), reasons,
            h('div', { style: 'flex:1 1 140px' }, field('시작일', start)), h('div', { style: 'flex:1 1 140px' }, field('마지막 날', end))),
          field('전체 안내', note), preview, h('div', { class: 'hstack', style: 'justify-content:flex-end' }, create)),
        h('section', { class: 'card stack side-col' }, h('div', { class: 'between', style: 'align-items:center' }, h('h2', { style: 'margin:0' }, '보강 계획 엑셀 가져오기'), tpl),
          h('label', { class: 'drop', for: 'planfile' }, h('strong', null, '보강 계획 엑셀 고르기'), h('span', { class: 'tiny muted' }, '날짜마다 학급 · 교시 · 보강자 · 차시 · 보강자료 칸이 있는 표')), fin, impBox)),
      h('section', { class: 'card scroll-x' }, h('h2', null, '결근 목록'),
        abs.length ? h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['결근 교사', '사유', '기간', '보강', '미배정', '자료', ''].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, abs.map(function (a) {
            var n = S.D.sessions.filter(function (s) { return s.absenceId === a.id; });
            return h('tr', null, h('td', null, h('b', null, a.teacher)), h('td', null, a.reason), h('td', { style: 'white-space:nowrap' }, L.label(a.start) + ' – ' + L.label(a.end)),
              h('td', null, n.length), h('td', null, n.filter(function (s) { return !s.substitute; }).length), h('td', null, n.filter(isDone).length + '/' + n.length),
              h('td', null, h('div', { class: 'hstack' },
                h('a', { class: 'btn small', href: '#/plan', style: 'display:inline-flex;align-items:center;text-decoration:none;color:inherit', onclick: function () { S.ui.plan.absId = a.id; S.ui.plan.week = ''; } }, '계획표'),
                h('button', { class: 'btn small', onclick: function () { addSessionModal(a); } }, '수업 추가'),
                h('button', { class: 'btn small danger', onclick: function () { confirmBox('결근 삭제', a.teacher + ' 선생님 결근(' + L.label(a.start) + '–' + L.label(a.end) + ')을 지울까요?\n보강 ' + n.length + '건과 등록된 자료가 모두 지워져요.', '삭제', function () { return api('deleteAbsence', { id: a.id }).then(refresh); }); } }, '삭제'))));
          }))) : h('div', { class: 'muted' }, '등록된 결근이 없어요.'))];
  }

  function addSessionModal(a) {
    var date = h('input', { type: 'date', value: a.start });
    var period = h('select', null, Array.apply(null, Array(S.D.maxPeriod)).map(function (_, i) { return opt(String(i + 1), (i + 1) + '교시'); }));
    var grade = h('select', null, [1, 2, 3, 4, 5, 6].map(function (g) { return opt(String(g), g + '학년'); }));
    var cls = h('select', null, Array.apply(null, Array(15)).map(function (_, i) { return opt(String(i + 1), (i + 1) + '반'); }));
    var subj = h('input', { type: 'text', maxlength: '30', value: (S.D.teacherInfo[a.teacher] || {}).subject || '' });
    var sub = h('select', null, opt('', '— 나중에 배정 —', true), S.D.names.map(function (n) { return opt(n, n); }));
    var ok = h('button', { class: 'btn primary' }, '추가');
    var close = modal(a.teacher + ' 선생님 보강 수업 추가', h('div', { class: 'stack' },
      h('div', { class: 'hstack', style: 'align-items:flex-end' }, field('날짜', date), field('교시', period), field('학년', grade), field('반', cls)),
      h('div', { class: 'hstack', style: 'align-items:flex-end' }, h('div', { style: 'flex:1' }, field('과목', subj)), h('div', { style: 'flex:1' }, field('보강 교사', sub)))), ok);
    ok.addEventListener('click', function () {
      run(ok, function () { return api('addSession', { absenceId: a.id, date: date.value, period: period.value, grade: grade.value, cls: cls.value, subject: subj.value, substitute: sub.value }).then(refresh); }, '추가했어요.').then(function () { close(); }, function () {});
    });
  }

  function timetableView() {
    var st = S.ui.tt;
    var fin = h('input', { type: 'file', accept: '.xlsx,.xls,.csv', class: 'sr', id: 'ttfile' });
    fin.addEventListener('change', function () {
      var f = fin.files && fin.files[0];
      if (!f) return;
      run(null, function () { return readAoa(f).then(function (aoa) { st.imp = L.parseTimetable(aoa); st.imp.fileName = f.name; render(); }); }).catch(function () {});
    });
    var impBox = null;
    if (st.imp) {
      var tset = {};
      st.imp.rows.forEach(function (r) { tset[r.teacher] = 1; });
      var go = h('button', { class: 'btn primary' }, '시간표 전체 바꾸기');
      go.disabled = !st.imp.rows.length;
      go.addEventListener('click', function () {
        confirmBox('시간표 바꾸기', '지금 시간표를 모두 지우고 엑셀의 수업 ' + st.imp.rows.length + '개로 바꿀까요?\n이미 등록된 결근·보강 기록은 그대로 남아요.', '바꾸기', function () {
          return api('replaceTimetable', { rows: st.imp.rows }).then(function (r) { st.imp = null; toast('수업 ' + r.count + '개를 반영했어요.'); return refresh(); });
        });
      });
      impBox = h('div', { class: 'stack', style: 'border-top:1px solid #E2E5EA;padding-top:12px' },
        h('div', { class: 'small' }, h('b', null, st.imp.fileName), ' · 교사 ' + Object.keys(tset).length + '명 · 수업 ' + st.imp.rows.length + '개'),
        st.imp.warnings.slice(0, 8).map(function (w) { return h('div', { class: 'notice warn small' }, w); }),
        st.imp.warnings.length > 8 ? h('div', { class: 'small muted' }, '외 ' + (st.imp.warnings.length - 8) + '건') : null,
        h('div', { class: 'hstack', style: 'justify-content:flex-end' }, h('button', { class: 'btn', onclick: function () { st.imp = null; render(); } }, '취소'), go));
    }
    var tpl = h('button', { class: 'btn small', onclick: function () {
      downloadAoa([['교사명', '과목', '요일', '교시', '학년', '반'], ['홍길동', '과학', '월', 1, 3, 1], ['홍길동', '과학', '월', 3, 2, 5], ['김철수', '국어', '화', 2, 1, 3]], '시간표_양식.xlsx', '시간표');
    } }, '양식 내려받기');
    var names = S.D.names;
    if (!st.who || names.indexOf(st.who) < 0) st.who = names[0] || '';
    var q = st.q || '';
    var search = h('input', { type: 'text', placeholder: '이름 또는 과목', value: q });
    search.addEventListener('input', function () { st.q = search.value; var pos = search.selectionStart; render(); var s2 = document.getElementById('ttq'); if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); } });
    search.id = 'ttq';
    var shown = names.filter(function (n) { var info = S.D.teacherInfo[n] || {}; return !q || n.indexOf(q) >= 0 || (info.subject || '').indexOf(q) >= 0; });
    var tt = S.D.tt[st.who] || {};
    var dates = L.weekDates(L.monday(L.today()));
    var grid = st.who ? weekGrid(dates, function (d, p) {
      var day = L.dayOf(d), r = tt[day + '-' + p];
      var c = r ? gcol(r.grade) : null;
      return h('button', { class: 'cell', style: 'min-height:52px;align-items:center;justify-content:center;font-size:14px;' + (r ? 'background:' + c[0] + ';color:' + c[1] + ';border:1px solid ' + c[2] + ';font-weight:700' : 'background:#fff;border:1px dashed #AEB4BE;color:#687080'),
        onclick: function () { editCell(st.who, day, p, r); } }, r ? r.grade + '-' + r.cls + ' ' + (r.subject || '') : '+ 추가');
    }) : null;
    var hours = Object.keys(tt).length;
    return h('div', { class: 'row' },
      h('aside', { class: 'side-col' },
        h('section', { class: 'card stack' }, h('div', { class: 'between', style: 'align-items:center' }, h('h2', { style: 'margin:0' }, '엑셀로 시간표 올리기'), tpl),
          h('label', { class: 'drop', for: 'ttfile' }, h('strong', null, '.xlsx 파일 고르기'), h('span', { class: 'tiny muted' }, '교사명 · 과목 · 요일 · 교시 · 학년 · 반 (한 줄에 수업 하나)')), fin, impBox),
        h('section', { class: 'card stack' }, field('교사 검색', search),
          h('div', { class: 'list', style: 'max-height:420px;overflow-y:auto' }, shown.map(function (n) {
            var info = S.D.teacherInfo[n] || {};
            return h('button', { class: 'item' + (n === st.who ? ' on' : ''), onclick: function () { st.who = n; render(); } }, h('span', { class: 'what' }, n), h('span', { class: 'small muted' }, (info.subject || '') + ' · ' + Object.keys(S.D.tt[n] || {}).length + '시간'));
          })))),
      h('section', { class: 'card main-col' },
        h('div', { style: 'margin-bottom:12px' }, h('div', { class: 'eyebrow' }, '교사 시간표 · 칸을 눌러 수정'), h('h1', { class: 'title' }, st.who ? st.who + ' 선생님 ' : '시간표 ', st.who ? h('small', null, '주 ' + hours + '시간') : null)),
        grid || h('div', { class: 'notice info' }, '엑셀로 시간표를 올리거나 "교사·설정"에서 선생님을 추가해 주세요.')));
  }

  function editCell(teacher, day, period, r) {
    var grade = h('select', null, [1, 2, 3, 4, 5, 6].map(function (g) { return opt(String(g), g + '학년', r && String(r.grade) === String(g)); }));
    var cls = h('select', null, Array.apply(null, Array(15)).map(function (_, i) { return opt(String(i + 1), (i + 1) + '반', r && String(r.cls) === String(i + 1)); }));
    var subj = h('input', { type: 'text', maxlength: '30', value: r ? r.subject : ((S.D.teacherInfo[teacher] || {}).subject || '') });
    var save = h('button', { class: 'btn primary' }, '저장');
    var clear = r ? h('button', { class: 'btn danger' }, '비우기') : null;
    var close = modal(teacher + ' · ' + day + '요일 ' + period + '교시', h('div', { class: 'hstack', style: 'align-items:flex-end' }, field('학년', grade), field('반', cls), h('div', { style: 'flex:1' }, field('과목', subj))), [clear, save]);
    save.addEventListener('click', function () { run(save, function () { return api('setCell', { teacher: teacher, day: day, period: period, grade: grade.value, cls: cls.value, subject: subj.value }).then(refresh); }, '저장했어요.').then(function () { close(); }, function () {}); });
    if (clear) clear.addEventListener('click', function () { run(clear, function () { return api('setCell', { teacher: teacher, day: day, period: period, clear: true }).then(refresh); }, '비웠어요.').then(function () { close(); }, function () {}); });
  }

  function settingsView() {
    var teachers = S.data.teachers.slice().sort(function (a, b) { return ko(a.name, b.name); });
    var nName = h('input', { type: 'text', maxlength: '30' }), nSubj = h('input', { type: 'text', maxlength: '30' }), nPin = h('input', { type: 'text', inputmode: 'numeric', maxlength: '8', placeholder: '숫자 4~8자리' });
    var addBtn = h('button', { class: 'btn primary' }, '추가');
    addBtn.addEventListener('click', function () {
      if (!nName.value.trim()) return toast('이름을 넣어 주세요.', true);
      run(addBtn, function () { return api('saveTeacher', { name: nName.value, subject: nSubj.value, pin: nPin.value }).then(refresh); }, '추가했어요.').catch(function () {});
    });
    function pinModal(t) {
      var subj = h('input', { type: 'text', maxlength: '30', value: t.subject });
      var pin = h('input', { type: 'text', inputmode: 'numeric', maxlength: '8', placeholder: t.hasPin ? '바꾸려면 새 PIN 입력' : '숫자 4~8자리' });
      var ok = h('button', { class: 'btn primary' }, '저장');
      var close = modal(t.name + ' 선생님', h('div', { class: 'stack' }, field('과목', subj), field('교사 PIN', pin), h('p', { class: 'small muted', style: 'margin:0' }, 'PIN은 결근 교사가 자기 수업 자료를 넣을 때 써요. 선생님께 따로 알려 주세요.')), ok);
      ok.addEventListener('click', function () {
        var p = { name: t.name, subject: subj.value };
        if (pin.value.trim()) p.pin = pin.value.trim();
        run(ok, function () { return api('saveTeacher', p).then(refresh); }, '저장했어요.').then(function () { close(); }, function () {});
      });
    }
    var school = h('input', { type: 'text', maxlength: '40', value: S.data.schoolName });
    var periods = h('input', { type: 'text', value: S.D.periods.join(','), placeholder: '6,7,7,7,6' });
    var newCode = h('input', { type: 'text', inputmode: 'numeric', maxlength: '20', placeholder: '바꿀 때만 입력' });
    var newPw = h('input', { type: 'password', maxlength: '40', placeholder: '바꿀 때만 입력', autocomplete: 'new-password' });
    var saveSet = h('button', { class: 'btn primary' }, '설정 저장');
    saveSet.addEventListener('click', function () {
      var p = { schoolName: school.value, periods: periods.value };
      if (newCode.value.trim()) p.newAccessCode = newCode.value.trim();
      if (newPw.value) p.newAdminPassword = newPw.value;
      run(saveSet, function () {
        return api('saveSettings', p).then(function () {
          if (p.newAccessCode) { S.code = p.newAccessCode; lsSet('bg_code', S.code); }
          if (p.newAdminPassword) { S.admin = p.newAdminPassword; ssSet('bg_admin', S.admin); }
          return refresh();
        });
      }, p.newAccessCode ? '저장했어요. 새 접속 코드를 선생님들께 알려 주세요.' : '저장했어요.').catch(function () {});
    });
    return h('div', { class: 'row' },
      h('section', { class: 'card main-col scroll-x' }, h('h2', null, '교사 목록 ', h('small', { class: 'muted', style: 'font-weight:400' }, teachers.length + '명')),
        h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['이름', '과목', 'PIN', ''].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, teachers.map(function (t) {
            return h('tr', null, h('td', null, h('b', null, t.name)), h('td', null, t.subject), h('td', null, h('span', { class: 'badge ' + (t.hasPin ? 'ok' : 'gray') }, t.hasPin ? '설정됨' : '없음')),
              h('td', null, h('div', { class: 'hstack' }, h('button', { class: 'btn small', onclick: function () { pinModal(t); } }, 'PIN · 과목'),
                h('button', { class: 'btn small danger', onclick: function () { confirmBox('교사 삭제', t.name + ' 선생님을 목록과 시간표에서 지울까요?\n지난 보강 기록은 남아요.', '삭제', function () { return api('deleteTeacher', { name: t.name }).then(refresh); }); } }, '삭제'))));
          }))),
        h('div', { class: 'hstack', style: 'align-items:flex-end;margin-top:14px' }, h('div', { style: 'flex:1 1 120px' }, field('이름', nName)), h('div', { style: 'flex:1 1 120px' }, field('과목', nSubj)), h('div', { style: 'flex:1 1 120px' }, field('PIN', nPin)), addBtn)),
      h('aside', { class: 'side-col' },
        h('section', { class: 'card stack' }, h('h2', { style: 'margin:0' }, '학교 설정'), field('학교 이름', school), field('월~금 교시 수', periods), field('새 접속 코드', newCode), field('새 관리자 비밀번호', newPw), saveSet),
        h('section', { class: 'card stack small' }, h('h2', { style: 'margin:0' }, '보안 안내'),
          h('div', null, '• 접속 코드가 있어야 앱을 열 수 있어요. 코드가 퍼졌다면 여기서 바꾸면 모든 기기에서 다시 입력해야 해요.'),
          h('div', null, '• 입력이 30번 틀리면 15분 동안 잠겨요.'),
          h('div', null, '• 올린 파일은 관리자 구글 드라이브 "보강 자료" 폴더에 저장되고, 앱 안의 링크로만 열 수 있어요.'),
          h('button', { class: 'btn', onclick: function () { S.admin = ''; ssSet('bg_admin', ''); location.hash = '#/my'; render(); } }, '관리자 모드 끄기'))));
  }

  /* ---------- 그리기 ---------- */
  var VIEWS = { '#/my': myView, '#/materials': materialsView, '#/plan': planView, '#/history': historyView, '#/admin/assign': assignView, '#/admin/absence': absenceView, '#/admin/timetable': timetableView, '#/admin/settings': settingsView };

  function render() {
    var y = window.scrollY;
    app.textContent = '';
    if (!S.code || !S.data) { app.appendChild(gateView()); return; }
    var route = location.hash || '#/my';
    if (!VIEWS[route]) route = '#/my';
    var view = route.indexOf('#/admin') === 0 && !S.admin ? adminGate : VIEWS[route];
    app.appendChild(header());
    var main = h('main', { class: 'wrap' });
    add(main, view());
    app.appendChild(main);
    window.scrollTo(0, y);
  }

  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

  if (S.code && CFG.API_URL) {
    api('getAll').then(function (d) { S.data = d; index(); render(); }, function (e) { S.data = null; app.textContent = ''; app.appendChild(gateView(e.message)); });
  } else {
    render();
  }
})();
