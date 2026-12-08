// 상품 상세: product.html?id=istek-1 처럼 주소의 id로 Supabase products 테이블의 상품을 찾아서 표시
(function () {
  var id = new URLSearchParams(location.search).get('id');

  Products.load().then(show).catch(function (err) {
    var box = document.getElementById('pdEmpty');
    box.querySelector('p').textContent = '상품을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요. (' + err.message + ')';
    box.hidden = false;
  });

  function show(PRODUCTS) {
    var p = PRODUCTS.find(function (x) { return x.id === id; });

    if (!p) {
      document.getElementById('pdEmpty').hidden = false;
      return;
    }

    function won(n) {
      return Number(n || 0).toLocaleString('ko-KR') + '원';
    }

    function el(tag, className, text) {
      var e = document.createElement(tag);
      if (className) e.className = className;
      if (text != null) e.textContent = text;
      return e;
    }

    function picture(src, className) {
      if (!src) return el('div', className + ' ph');
      var img = el('img', className);
      img.src = src;
      img.alt = p.name;
      return img;
    }

    document.title = p.name + ' | istek';
    setSeo(p);

    // 이미지: image(대표) + images(추가 사진). 2장 이상이면 작은 사진을 눌러 바꿔 보기
    var main = document.getElementById('pdMain');
    var photos = [p.image].concat(p.images || []).filter(Boolean);
    main.appendChild(picture(photos[0], 'pd__img'));
    if (photos.length > 1) {
      var thumbs = document.getElementById('pdThumbs');
      photos.forEach(function (src, i) {
        var li = el('li');
        var btn = el('button', i === 0 ? 'is-active' : '');
        btn.type = 'button';
        btn.setAttribute('aria-label', (i + 1) + '번째 사진 보기');
        btn.appendChild(picture(src, 'pd__thumb'));
        btn.addEventListener('click', function () {
          main.querySelector('img').src = src;
          thumbs.querySelectorAll('button').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        });
        li.appendChild(btn);
        thumbs.appendChild(li);
      });
      thumbs.hidden = false;
    }

    document.getElementById('pdBrand').textContent = p.brand;
    document.getElementById('pdName').textContent = p.name;
    var priceEl = document.getElementById('pdPrice');
    priceEl.textContent = priceText(p);
    if (p.status === '품절') {
      priceEl.classList.add('is-soldout');
      var badge = el('span', 'soldout-badge', '품절');
      priceEl.appendChild(badge);
    }
    if (p.summary) {
      var summary = document.getElementById('pdSummary');
      summary.textContent = p.summary;
      summary.hidden = false;
    }

    // 상품 정보 표: 브랜드 + 분류 + specs
    var meta = document.getElementById('pdMeta');
    var rows = [['브랜드', p.brand]];
    if (p.category) rows.push(['분류', p.category + (p.subcategory ? ' > ' + p.subcategory : '')]);
    // 바로 살 수 있는 상품에만 배송비 안내 (금액은 cart.js)
    if (isBuyable(p)) {
      rows.push(['배송비', won(SHIPPING_FEE) + ' (' + (FREE_SHIPPING_MIN / 10000) + '만 원 이상 무료) · 제주·도서지역 ' + won(ISLAND_FEE) + ' 추가']);
    }
    rows.concat(p.specs || []).forEach(function (row) {
      var div = el('div');
      div.appendChild(el('dt', null, row[0]));
      div.appendChild(el('dd', null, row[1]));
      meta.appendChild(div);
    });

    // 카탈로그·매뉴얼 다운로드 버튼 (data/docs.json 에 이 상품과 연결된 자료가 있으면)
    Docs.load().then(function (data) {
      var box = document.getElementById('pdDocs');
      var docs = Docs.forProduct(data, p.id);
      docs.forEach(function (d) {
        // 같은 종류 자료가 여러 개면(예: MSDS 2개) 자료 제목으로 구분
        var sameType = docs.filter(function (x) { return x.type === d.type; }).length > 1;
        d.files.forEach(function (f, i) {
          // 파일마다 언어 표시가 있으면 "카탈로그 (영문)" 처럼
          var label = f.label ? DOC_TYPES[d.type] + ' (' + f.label + ')'
            : (sameType ? d.title : DOC_TYPES[d.type] + ' 다운로드') + (d.files.length > 1 ? ' ' + (i + 1) : '');
          var a = docFileLink(f, 'pd__doc', label);
          a.title = f.name + (f.size ? ' (' + f.size + ')' : '');
          box.appendChild(a);
        });
      });
      box.hidden = !box.children.length;
    }).catch(function () { /* 자료 목록을 못 불러와도 상품 화면은 그대로 */ });

    // 상세 설명: descriptionHtml(표·이미지가 섞인 본문)이 있으면 그것을, 없으면 description 글을 표시
    // 줄바꿈 두 번 = 문단 나누기, detailImages 는 설명 아래에 차례로 표시
    var desc = document.getElementById('pdDescription');
    if (p.descriptionHtml) {
      var rich = el('div', 'pd-rich');
      rich.appendChild(safeHtml(p.descriptionHtml, p.name));
      desc.appendChild(rich);
    }
    var paragraphs = (p.description || '').split(/\n\s*\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    paragraphs.forEach(function (text) { desc.appendChild(el('p', 'pd-section__text', text)); });
    (p.detailImages || []).forEach(function (src) { desc.appendChild(picture(src, 'pd-section__img')); });
    if (!desc.children.length) desc.appendChild(el('p', 'pd-section__none', '상세 설명을 준비 중입니다. 궁금한 점은 고객센터 (051) 581-4303 으로 문의해 주세요.'));

    // 가격문의·품절 상품: 수량·금액·구매 버튼 대신 안내와 문의 버튼
    if (!isBuyable(p)) {
      document.getElementById('pdQtyRow').hidden = true;
      document.getElementById('pdTotalRow').hidden = true;
      var buttons = document.getElementById('pdButtons');
      buttons.textContent = '';
      var note = el('p', 'pd__notice', p.status === '품절'
        ? '현재 품절된 상품입니다. 입고 일정은 문의해 주세요.'
        : '가격은 사양·수량에 따라 달라집니다. 견적 문의를 남겨 주시면 연락드리겠습니다.');
      var ask = el('a', 'join-form__submit pd__ask', p.status === '품절' ? '입고 문의' : '견적 문의');
      ask.href = 'inquiry.html?product=' + encodeURIComponent(p.id) + (p.status === '품절' ? '&ask=stock' : '');
      buttons.parentNode.insertBefore(note, buttons);
      buttons.appendChild(ask);
      document.getElementById('pdBody').hidden = false;
      return;
    }

    // 구성 선택: 옵션마다 선택 상자 하나 (필수 옵션을 다 골라야 담기·구매 가능)
    // 조합형(p.combos)은 앞의 필수 옵션을 고르면 다음 필수 옵션에 가능한 선택지만 보임
    var selects = [];
    var reqIdx = requiredIndexes(p);
    var useCombos = !!(p.combos && p.combos.length);
    function priceLabel(add) {
      return add > 0 ? ' (+' + won(add) + ')' : add < 0 ? ' (−' + won(-add) + ')' : '';
    }
    function fillSelect(gi) {
      var g = p.options[gi];
      var sel = selects[gi];
      var keep = sel.value;
      sel.textContent = '';
      var k = reqIdx.indexOf(gi);
      if (useCombos && k > -1) {
        var prefix = reqIdx.slice(0, k).map(function (i) { return selects[i].value; });
        if (prefix.some(function (v) { return !v; })) {
          sel.appendChild(new Option('- ' + p.options[reqIdx[k - 1]].name + '을(를) 먼저 선택해 주세요 -', ''));
          sel.disabled = true;
          return;
        }
        sel.disabled = false;
        sel.appendChild(new Option('- ' + g.name + ' -', ''));
        var combos = matchingCombos(p, prefix);
        var last = k === reqIdx.length - 1;
        var seen = {};
        combos.forEach(function (c) {
          var name = c.opts[k];
          if (seen[name]) return;
          seen[name] = true;
          var under = combos.filter(function (x) { return x.opts[k] === name; });
          var closed = under.every(function (x) { return x.soldout; });
          var note = (under[0] && under[0].note) || '품절';
          var label = name + (last ? priceLabel(c.add || 0) : '') + (closed ? ' [' + note + ']' : '');
          var o = new Option(label, name);
          o.disabled = closed;
          sel.appendChild(o);
        });
      } else {
        sel.appendChild(new Option(g.required ? '- ' + g.name + ' -' : '- 선택 안 함 -', ''));
        g.values.forEach(function (v) {
          var o = new Option(v.name + priceLabel(v.add || 0) + (v.soldout ? ' [' + (v.note || '품절') + ']' : ''), v.name);
          o.disabled = !!v.soldout;
          sel.appendChild(o);
        });
      }
      // 이전에 고른 값이 아직 고를 수 있으면 유지
      var still = Array.prototype.some.call(sel.options, function (o) { return o.value === keep && keep && !o.disabled; });
      sel.value = still ? keep : '';
    }
    if (hasOptions(p)) {
      var optBox = document.getElementById('pdOptions');
      p.options.forEach(function (g, gi) {
        var field = el('label', 'pd__opt');
        field.appendChild(el('span', 'pd__opt-name', g.name + (g.required ? ' (필수)' : ' (선택)')));
        var sel = el('select', 'pd__select');
        sel.id = 'pdOpt' + gi;
        sel.addEventListener('change', function () {
          // 조합형: 바꾼 옵션 뒤의 필수 옵션 목록을 다시 채움
          if (useCombos && reqIdx.indexOf(gi) > -1) {
            reqIdx.slice(reqIdx.indexOf(gi) + 1).forEach(function (j) { selects[j].value = ''; fillSelect(j); });
          }
          setQty(qty());
        });
        field.appendChild(sel);
        optBox.appendChild(field);
        selects.push(sel);
      });
      p.options.forEach(function (g, gi) { fillSelect(gi); });
      optBox.hidden = false;
    }
    function opts() {
      return selects.map(function (s) { return s.value || null; });
    }
    // 필수 옵션을 안 고른 선택 상자 (다 골랐으면 null)
    function missingOption() {
      return selects.find(function (s, i) { return p.options[i].required && !s.value; }) || null;
    }
    function checkOptions() {
      var miss = missingOption();
      if (!miss) return true;
      alert(p.options[selects.indexOf(miss)].name + '을(를) 선택해 주세요.');
      miss.focus();
      return false;
    }
    // 저장할 구성: 옵션이 없는 상품은 빈 목록, 끝의 고르지 않은 선택 옵션은 잘라냄
    function cartOpts() {
      var o = opts();
      while (o.length && o[o.length - 1] === null) o.pop();
      return o;
    }

    // 수량과 총 상품금액 (필수 옵션을 다 고르기 전에는 기본 가격 기준)
    var qtyInput = document.getElementById('pdQty');
    function qty() {
      return Math.max(1, Math.min(parseInt(qtyInput.value, 10) || 1, 99));
    }
    function setQty(n) {
      qtyInput.value = Math.max(1, Math.min(n, 99));
      var unit = missingOption() ? p.price : unitPrice(p, opts());
      document.getElementById('pdTotal').textContent = won(unit * qty());
    }
    document.getElementById('pdMinus').addEventListener('click', function () { setQty(qty() - 1); });
    document.getElementById('pdPlus').addEventListener('click', function () { setQty(qty() + 1); });
    qtyInput.addEventListener('change', function () { setQty(qty()); });
    setQty(1);

    document.getElementById('pdCart').addEventListener('click', function () {
      if (!checkOptions()) return;
      Cart.add(p.id, qty(), cartOpts());
      if (confirm('장바구니에 담았습니다.\n장바구니로 이동할까요?')) location.href = 'cart.html';
    });

    // 바로 구매: 고른 구성·수량으로 장바구니에 넣고(이미 있으면 수량을 맞춤) 이 줄만 주문서로
    document.getElementById('pdBuy').addEventListener('click', function () {
      if (!checkOptions()) return;
      var key = Cart.keyOf({ id: p.id, opts: cartOpts() });
      var inCart = Cart.get().some(function (x) { return x.key === key; });
      if (inCart) Cart.setQty(key, qty());
      else Cart.add(p.id, qty(), cartOpts());
      try {
        sessionStorage.setItem('istek-checkout', JSON.stringify([key]));
      } catch (e) {
        // 저장이 막히면 주문서에서 장바구니 전체가 주문 상품이 됨
      }
      location.href = 'checkout.html';
    });

    document.getElementById('pdBody').hidden = false;
  }

  // 상세 본문 HTML을 허용한 태그만으로 다시 만들어 돌려줌 (스크립트·이벤트·스타일·링크는 버림)
  var SAFE_TAGS = ['P', 'BR', 'STRONG', 'EM', 'U', 'HR', 'IMG', 'UL', 'OL', 'LI',
    'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'SUB', 'SUP'];
  var DROP_TAGS = ['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'svg', 'math'];
  function safeHtml(html, alt) {
    var src = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html').body;
    var out = document.createDocumentFragment();
    (function copy(from, to) {
      Array.prototype.forEach.call(from.childNodes, function (n) {
        if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1 || DROP_TAGS.indexOf(n.tagName) !== -1) return;
        if (SAFE_TAGS.indexOf(n.tagName) === -1) { copy(n, to); return; } // 모르는 태그는 글자만 남김
        var e = document.createElement(n.tagName);
        if (n.tagName === 'IMG') {
          var s = n.getAttribute('src') || '';
          if (!/^images\/[\w\-\/]+\.(jpe?g|png|gif|webp)$/i.test(s)) return; // 우리 사이트 이미지만
          e.src = s;
          e.alt = alt;
          e.loading = 'lazy';
        }
        if (n.tagName === 'TD' || n.tagName === 'TH') {
          ['colspan', 'rowspan'].forEach(function (a) {
            var v = n.getAttribute(a);
            if (v && /^\d{1,2}$/.test(v)) e.setAttribute(a, v);
          });
        }
        copy(n, e);
        to.appendChild(e);
      });
    })(src, out);
    return out;
  }

  // 검색엔진용: 상품마다 설명·대표 주소·사진을 바꿔 넣음 (구글은 스크립트를 실행해서 읽음.
  // 카카오톡·페이스북 미리보기는 스크립트를 안 돌리므로 product.html의 기본 문구가 보임)
  function setSeo(p) {
    var text = p.summary || p.description || '';
    if (!text && p.descriptionHtml) {
      text = new DOMParser().parseFromString(p.descriptionHtml, 'text/html').body.textContent || '';
    }
    text = text.replace(/\s+/g, ' ').trim();
    var desc = [p.brand, p.name, p.category].filter(Boolean).join(' · ') + (text ? ' - ' + text : '');
    if (desc.length > 155) desc = desc.slice(0, 154) + '…';
    var url = location.origin + location.pathname + '?id=' + encodeURIComponent(p.id);
    var img = p.image ? new URL(p.image, location.href).href : '';

    function meta(attr, key, value) {
      if (!value) return;
      var m = document.head.querySelector('meta[' + attr + '="' + key + '"]');
      if (!m) { m = document.createElement('meta'); m.setAttribute(attr, key); document.head.appendChild(m); }
      m.setAttribute('content', value);
    }
    meta('name', 'description', desc);
    meta('property', 'og:title', document.title);
    meta('property', 'og:description', desc);
    meta('property', 'og:url', url);
    if (img) {
      meta('property', 'og:image', img);
      document.head.querySelectorAll('meta[property="og:image:width"], meta[property="og:image:height"]').forEach(function (m) { m.remove(); });
    }
    var link = document.head.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
    link.href = url;
  }
})();
