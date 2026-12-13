/* 보강 지원 앱 – 날짜·엑셀 해석 도우미 (화면과 상관없는 순수 함수) */
(function (root) {
  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function toStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function parse(s) { var p = String(s).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }

  function today() { return toStr(new Date()); }

  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return toStr(d); }

  function dayOf(s) { return DAYS[parse(s).getDay()]; }

  function monday(s) { var d = parse(s); var w = d.getDay(); d.setDate(d.getDate() + (w === 0 ? 1 : w === 6 ? 2 : 1 - w)); return toStr(d); }

  function weekDates(mon) { var out = []; for (var i = 0; i < 5; i++) out.push(addDays(mon, i)); return out; }

  function label(s) { var d = parse(s); return (d.getMonth() + 1) + '/' + d.getDate() + '(' + DAYS[d.getDay()] + ')'; }

  function short(s) { var d = parse(s); return (d.getMonth() + 1) + '/' + d.getDate(); }

  function cellStr(v) { return v == null ? '' : String(v).trim(); }

  /** "301", 301, "3-1", "3학년 1반" → {grade:'3', cls:'1'} */
  function classCode(v) {
    var s = cellStr(v);
    var m = s.match(/^(\d)\s*[-–.\/]\s*(\d{1,2})$/) || s.match(/^(\d)\s*학년\s*(\d{1,2})\s*반?$/);
    if (m) return { grade: String(Number(m[1])), cls: String(Number(m[2])) };
    m = s.match(/^(\d)(\d{2})$/);
    if (m && Number(m[2]) > 0) return { grade: m[1], cls: String(Number(m[2])) };
    return null;
  }

  function guessYear(month, base) {
    base = base || new Date();
    var y = base.getFullYear(), bm = base.getMonth() + 1;
    if (month < bm - 6) return y + 1;
    if (month > bm + 6) return y - 1;
    return y;
  }

  function digits(v) { var m = cellStr(v).match(/\d+/); return m ? m[0] : ''; }

  /**
   * 결근자별 보강 계획 엑셀(날짜마다 [학급, 교시, 보강자, 차시, 보강자료] 묶음이 옆으로 이어지는 표)을 읽어요.
   * 반환: { teacher, rows:[{date, period, grade, cls, substitute, chasi, note}], notes:[...], warnings:[...] }
   */
  function parsePlan(aoa, base) {
    var res = { teacher: '', rows: [], notes: [], warnings: [] };
    var title = '';
    for (var r0 = 0; r0 < Math.min(aoa.length, 3) && !title; r0++) {
      (aoa[r0] || []).forEach(function (c) { if (!title && cellStr(c) && !/\d+\s*\/\s*\d+/.test(cellStr(c))) title = cellStr(c); });
    }
    res.teacher = title.replace(/\s*(T|t|쌤|샘|선생님)?\s*(의)?\s*보강.*$/, '').trim();
    var hr = -1;
    for (var r = 0; r < aoa.length && hr < 0; r++) {
      if ((aoa[r] || []).some(function (c) { return /^\s*\d{1,2}\s*\/\s*\d{1,2}/.test(cellStr(c)); })) hr = r;
    }
    if (hr < 0) { res.warnings.push('날짜(예: 12/14(월))가 적힌 줄을 찾지 못했어요.'); return res; }
    var head = aoa[hr] || [];
    var starts = [];
    head.forEach(function (c, i) { if (/^\s*\d{1,2}\s*\/\s*\d{1,2}/.test(cellStr(c))) starts.push(i); });
    var width = Math.max.apply(null, aoa.map(function (row) { return (row || []).length; }));
    var groups = starts.map(function (c, gi) {
      var end = gi + 1 < starts.length ? starts[gi + 1] : width;
      var m = cellStr(head[c]).match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
      var month = Number(m[1]), day = Number(m[2]);
      var g = { col: c, date: guessYear(month, base) + '-' + pad(month) + '-' + pad(day), period: -1, chasi: -1, note: -1, sub: -1 };
      for (var i = c + 1; i < end; i++) {
        var h = cellStr(head[i]);
        if (h.indexOf('교시') >= 0) g.period = i;
        else if (h.indexOf('차시') >= 0) g.chasi = i;
        else if (h.indexOf('자료') >= 0 || h.indexOf('내용') >= 0 || h.indexOf('진행') >= 0) g.note = i;
        else if (h.indexOf('보강') >= 0 || h.indexOf('교사') >= 0 || h.indexOf('담당') >= 0) g.sub = i;
      }
      if (g.sub < 0) for (var j = c + 1; j < end; j++) if (j !== g.period && j !== g.chasi && j !== g.note && !cellStr(head[j])) { g.sub = j; break; }
      return g;
    });
    for (var rr = hr + 1; rr < aoa.length; rr++) {
      var row = aoa[rr] || [];
      var any = false;
      groups.forEach(function (g) {
        var cc = classCode(row[g.col]);
        if (!cc) return;
        any = true;
        var period = g.period >= 0 ? digits(row[g.period]) : '';
        if (!period) res.warnings.push(label(g.date) + ' ' + cc.grade + '-' + cc.cls + ': 교시가 비어 있어요.');
        res.rows.push({
          date: g.date, period: period, grade: cc.grade, cls: cc.cls,
          substitute: g.sub >= 0 ? cellStr(row[g.sub]) : '',
          chasi: g.chasi >= 0 ? digits(row[g.chasi]) : '',
          note: g.note >= 0 ? cellStr(row[g.note]) : ''
        });
      });
      if (!any) row.forEach(function (c) { var s = cellStr(c); if (s) res.notes.push(s); });
    }
    res.rows.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : Number(a.period) - Number(b.period); });
    return res;
  }

  /**
   * 시간표 엑셀: 머리글 [교사명, 과목, 요일, 교시, 학년, 반] (또는 '학반' 한 칸) 한 줄에 수업 하나.
   */
  function parseTimetable(aoa) {
    var res = { rows: [], warnings: [] };
    var hr = -1, map = {};
    for (var r = 0; r < Math.min(aoa.length, 10) && hr < 0; r++) {
      var row = (aoa[r] || []).map(cellStr);
      if (row.some(function (c) { return c.indexOf('요일') >= 0; }) && row.some(function (c) { return c.indexOf('교시') >= 0; })) {
        hr = r;
        row.forEach(function (c, i) {
          if (/교사|선생|이름|성명/.test(c)) map.teacher = i;
          else if (/과목|교과/.test(c)) map.subject = i;
          else if (/요일/.test(c)) map.day = i;
          else if (/교시/.test(c)) map.period = i;
          else if (/학반/.test(c)) map.gc = i;
          else if (/학년/.test(c)) map.grade = i;
          else if (/^반$|반/.test(c)) map.cls = i;
        });
      }
    }
    if (hr < 0 || map.teacher == null || map.day == null || map.period == null) {
      res.warnings.push('머리글(교사명, 요일, 교시, 학년, 반)을 찾지 못했어요. 양식을 내려받아 맞춰 주세요.');
      return res;
    }
    var seen = {};
    for (var i = hr + 1; i < aoa.length; i++) {
      var x = aoa[i] || [];
      var teacher = cellStr(x[map.teacher]);
      if (!teacher) continue;
      var day = cellStr(x[map.day]).charAt(0);
      var period = digits(x[map.period]);
      var grade = '', cls = '';
      if (map.gc != null) { var cc = classCode(x[map.gc]); if (cc) { grade = cc.grade; cls = cc.cls; } }
      if (!grade && map.grade != null) grade = digits(x[map.grade]);
      if (!cls && map.cls != null) cls = digits(x[map.cls]);
      if ('월화수목금'.indexOf(day) < 0 || !day || !period || !grade || !cls) {
        res.warnings.push((i + 1) + '번째 줄을 읽지 못했어요: ' + x.map(cellStr).join(' / '));
        continue;
      }
      var key = teacher + '|' + day + '|' + period;
      if (seen[key]) res.warnings.push(teacher + ' 선생님 ' + day + '요일 ' + period + '교시가 두 번 들어 있어요.');
      seen[key] = true;
      res.rows.push({ teacher: teacher, subject: map.subject != null ? cellStr(x[map.subject]) : '', day: day, period: period, grade: grade, cls: cls });
    }
    return res;
  }

  var Lib = { DAYS: DAYS, pad: pad, toStr: toStr, parse: parse, today: today, addDays: addDays, dayOf: dayOf, monday: monday, weekDates: weekDates, label: label, short: short, classCode: classCode, parsePlan: parsePlan, parseTimetable: parseTimetable };
  if (typeof module !== 'undefined' && module.exports) module.exports = Lib;
  else root.Lib = Lib;
})(this);
