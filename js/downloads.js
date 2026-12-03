// 자료실: downloads.html?type=catalog|manual  — 종류 탭 + 검색 + 자료 목록
(function () {
  var params = new URLSearchParams(location.search);
  var type = DOC_TYPES[params.get('type')] ? params.get('type') : '';
  var list = document.getElementById('docList');
  var count = document.getElementById('docCount');
  var search = document.getElementById('docSearch');
  var DATA = null;

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  document.querySelectorAll('#docTabs .tag').forEach(function (a) {
    var on = a.getAttribute('data-type') === type;
    a.classList.toggle('is-active', on);
    if (on) a.setAttribute('aria-current', 'page');
  });

  function message(text) {
    list.textContent = '';
    list.appendChild(el('li', 'doc-list__empty', text));
  }

  function render() {
    var q = search.value.trim().toLowerCase().replace(/\s+/g, '');
    var docs = DATA.docs.filter(function (d) {
      if (type && d.type !== type) return false;
      if (!q) return true;
      var hay = (d.title + d.category + d.files.map(function (f) { return f.name; }).join('')).toLowerCase().replace(/\s+/g, '');
      return hay.indexOf(q) !== -1;
    });
    count.textContent = '';
    count.appendChild(document.createTextNode('총 '));
    count.appendChild(el('b', null, String(docs.length)));
    count.appendChild(document.createTextNode('개의 자료'));
    if (!docs.length) return message(q ? '찾는 자료가 없습니다. 다른 모델명으로 검색해 보세요.' : '등록된 자료가 없습니다.');

    list.textContent = '';
    docs.forEach(function (d) {
      var li = el('li', 'doc-item');
      li.appendChild(el('span', 'doc-item__type doc-item__type--' + d.type, DOC_TYPES[d.type]));
      var info = el('div', 'doc-item__info');
      info.appendChild(el('p', 'doc-item__title', d.title));
      // 언어 표시는 영문 자료만 (기본은 국문)
      if (d.category && d.category !== '국문') info.appendChild(el('p', 'doc-item__cat', d.category));
      li.appendChild(info);
      var files = el('div', 'doc-item__files');
      d.files.forEach(function (f) {
        var a = docFileLink(f, 'doc-item__file', '');
        if (f.label) a.appendChild(el('span', 'doc-item__flabel', f.label));
        a.appendChild(el('span', 'doc-item__fname', f.name));
        if (f.size) a.appendChild(el('span', 'doc-item__fsize', f.size));
        a.setAttribute('aria-label', f.name + ' 내려받기');
        files.appendChild(a);
      });
      li.appendChild(files);
      list.appendChild(li);
    });
  }

  search.value = params.get('q') || '';
  search.addEventListener('input', function () { if (DATA) render(); });

  message('불러오는 중...');
  Docs.load().then(function (data) {
    DATA = data;
    render();
  }).catch(function (err) {
    message(err.message + ' 잠시 후 다시 시도해 주세요.');
  });
})();
