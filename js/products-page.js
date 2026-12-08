// 상품 목록: 제품 종류(대분류)·세부 종류(소분류)별로 보기
//   products.html?cat=portable            → 휴대용 측정기 전체
//   products.html?cat=portable&sub=DO     → 휴대용 측정기 > DO
//   products.html?cat=electrode&sub=pH/ORP&sub2=pH → 전극 > pH/ORP > pH
//     (3단계 분류는 subcategory 에 "pH/ORP > pH" 처럼 " > " 로 이어서 저장)
//   products.html?brand=istek / ?q=검색어 → 브랜드·검색 결과 (제품 종류와 함께 쓸 수 있음)
//   &page=2                               → 한 페이지에 PER_PAGE 개씩, 넘치면 페이지 번호로 나눔
// 제품 종류 목록과 순서는 js/products.js 의 CATEGORIES (HUMAS 처럼 브랜드 전용 목록은 BRAND_CATEGORIES)
(function () {
  var PER_PAGE = 12;   // 한 페이지에 보이는 상품 수
  var PAGE_GROUP = 10; // 페이지 번호를 한 번에 몇 개까지 보여 줄지
  var params = new URLSearchParams(location.search);
  var brandBox = document.getElementById('plistBrands');
  var catBox = document.getElementById('plistCats');
  var subBox = document.getElementById('plistSubs');
  var sub2Box = document.getElementById('plistSubs2');
  var grid = document.getElementById('plistGrid');
  var sortSelect = document.getElementById('plistSort');
  var pager = document.getElementById('plistPager');

  productsMessage(grid, '상품을 불러오는 중...');
  Products.load().then(start).catch(function (err) {
    productsMessage(grid, '상품을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요. (' + err.message + ')');
  });

  function start(PRODUCTS) {
    var brands = [];
    PRODUCTS.forEach(function (p) {
      if (brands.indexOf(p.brand) === -1) brands.push(p.brand);
    });
    // 브랜드 버튼 순서는 메뉴와 같게 (목록에 없는 새 브랜드는 뒤에)
    var ORDER = ['istek', 'HUMAS', 'miraest', 'evergreenTop', 'analytik-jena'];
    var rank = function (b) { var i = ORDER.indexOf(b); return i === -1 ? ORDER.length : i; };
    brands.sort(function (a, b) { return rank(a) - rank(b); });

    var brand = params.get('brand');
    if (brands.indexOf(brand) === -1) brand = ''; // 없는 브랜드면 전체
    var cats = categoriesFor(brand); // HUMAS 처럼 브랜드 전용 제품 종류가 있으면 그것을 탭으로
    var cat = cats.find(function (c) { return c.slug === params.get('cat'); }) || null;
    var sub = cat ? (params.get('sub') || '') : '';
    var sub2 = sub ? (params.get('sub2') || '') : '';
    var sort = params.get('sort') || '';
    if (!sortSelect.querySelector('option[value="' + sort + '"]')) sort = '';
    sortSelect.value = sort;
    var query = (params.get('q') || '').trim().slice(0, 100); // 검색어 (헤더 검색창에서 넘어옴)
    var terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    var page = parseInt(params.get('page'), 10) || 1; // 범위를 벗어나면 render 에서 맞춤

    // 검색어의 모든 단어가 상품명·브랜드·분류·한 줄 설명 안에 있는 상품만
    function matches(p) {
      var text = [p.name, p.brand, p.category, p.subcategory, p.summary].join(' ').toLowerCase();
      return terms.every(function (t) { return text.indexOf(t) !== -1; });
    }

    // subcategory "pH/ORP > pH" → ['pH/ORP', 'pH'],  "DO" → ['DO', '']
    function subParts(p) {
      var i = p.subcategory.indexOf(' > ');
      return i === -1 ? [p.subcategory, ''] : [p.subcategory.slice(0, i), p.subcategory.slice(i + 3)];
    }

    // 고른 제품 종류의 세부 종류 목록 (상품 순서대로 처음 나오는 순서)
    function subsOf(c) {
      var list = [];
      PRODUCTS.forEach(function (p) {
        var s = subParts(p)[0];
        if (p.category === c.name && s && list.indexOf(s) === -1) list.push(s);
      });
      return list;
    }

    // 고른 세부 종류 아래의 더 작은 종류 목록 (예: 전극 > pH/ORP 아래 pH, ORP …)
    function subs2Of(c, s) {
      var list = [];
      PRODUCTS.forEach(function (p) {
        var parts = subParts(p);
        if (p.category === c.name && parts[0] === s && parts[1] && list.indexOf(parts[1]) === -1) list.push(parts[1]);
      });
      return list;
    }
    if (cat && sub && subsOf(cat).indexOf(sub) === -1) sub = '';
    if (!sub || subs2Of(cat, sub).indexOf(sub2) === -1) sub2 = '';

    // 주소를 바꿔 두면 새로고침·뒤로가기·링크 공유해도 같은 목록이 보임
    function updateUrl() {
      var q = new URLSearchParams();
      if (cat) q.set('cat', cat.slug);
      if (sub) q.set('sub', sub);
      if (sub2) q.set('sub2', sub2);
      if (brand) q.set('brand', brand);
      if (sort) q.set('sort', sort);
      if (query) q.set('q', query);
      if (page > 1) q.set('page', page);
      var s = q.toString();
      history.replaceState(null, '', 'products.html' + (s ? '?' + s : ''));
    }

    function button(className, text, active, onClick) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = className + (active ? ' is-active' : '');
      btn.setAttribute('aria-pressed', active);
      btn.textContent = text;
      btn.addEventListener('click', onClick);
      li.appendChild(btn);
      return li;
    }

    // 브랜드를 바꾸면 제품 종류 탭도 그 브랜드 것으로 바뀌므로 고른 종류는 처음부터
    function renderBrands() {
      brandBox.textContent = '';
      [''].concat(brands).forEach(function (b) {
        brandBox.appendChild(button('chip', b || '전체 브랜드', brand === b, function () {
          brand = b; cats = categoriesFor(brand);
          cat = null; sub = ''; sub2 = ''; page = 1; updateUrl(); render();
        }));
      });
    }

    function renderCats() {
      catBox.textContent = '';
      catBox.appendChild(button('tag', '전체', !cat, function () {
        cat = null; sub = ''; sub2 = ''; page = 1; updateUrl(); render();
      }));
      cats.forEach(function (c) {
        catBox.appendChild(button('tag', c.name, cat === c, function () {
          cat = c; sub = ''; sub2 = ''; page = 1; updateUrl(); render();
        }));
      });

      subBox.textContent = '';
      sub2Box.textContent = '';
      var subs = cat ? subsOf(cat) : [];
      subBox.hidden = subs.length < 2; // 세부 종류가 하나뿐이면 굳이 보여 주지 않음
      sub2Box.hidden = true;
      if (subBox.hidden) return;
      subBox.appendChild(button('chip', '전체', !sub, function () {
        sub = ''; sub2 = ''; page = 1; updateUrl(); render();
      }));
      subs.forEach(function (s) {
        subBox.appendChild(button('chip', s, sub === s, function () {
          sub = s; sub2 = ''; page = 1; updateUrl(); render();
        }));
      });

      var subs2 = sub ? subs2Of(cat, sub) : [];
      sub2Box.hidden = subs2.length < 2;
      if (sub2Box.hidden) return;
      sub2Box.appendChild(button('chip chip--sm', '전체', !sub2, function () {
        sub2 = ''; page = 1; updateUrl(); render();
      }));
      subs2.forEach(function (s) {
        sub2Box.appendChild(button('chip chip--sm', s, sub2 === s, function () {
          sub2 = s; page = 1; updateUrl(); render();
        }));
      });
    }

    // 가격 정렬 (dir 1: 낮은 가격순, -1: 높은 가격순), 가격문의 상품은 맨 뒤로
    function byPrice(dir) {
      return function (a, b) {
        var ai = a.status === '가격문의', bi = b.status === '가격문의';
        if (ai || bi) return ai - bi;
        return (a.price - b.price) * dir;
      };
    }

    function render() {
      renderBrands();
      renderCats();
      var title = query ? '"' + query + '" 검색 결과'
        : cat ? [cat.name, sub, sub2].filter(Boolean).join(' · ')
        : brand ? brand + ' 상품' : '전체 상품';
      document.getElementById('plistTitle').textContent = title;
      document.title = title + ' | istek';

      var items = PRODUCTS.filter(function (p) {
        return (!brand || p.brand === brand)
          && (!cat || p.category === cat.name)
          && (!sub || subParts(p)[0] === sub)
          && (!sub2 || subParts(p)[1] === sub2)
          && matches(p);
      });
      if (sort === 'low') items.sort(byPrice(1));
      if (sort === 'high') items.sort(byPrice(-1));
      if (sort === 'name') items.sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });

      var countBox = document.getElementById('plistCount');
      countBox.textContent = '';
      var count = document.createElement('b');
      count.textContent = items.length;
      countBox.append('총 ', count, '개의 상품');

      var pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
      if (page < 1 || page > pages) {
        page = Math.min(Math.max(page, 1), pages);
        updateUrl();
      }

      grid.textContent = '';
      renderPager(pages);
      if (!items.length) {
        productsMessage(grid, query ? '검색 결과가 없습니다. 다른 검색어로 찾아보세요.' : '등록된 제품이 없습니다.');
        return;
      }
      items.slice((page - 1) * PER_PAGE, page * PER_PAGE).forEach(function (p) { grid.appendChild(productCard(p)); });
    }

    // 페이지 번호: ‹ 1 2 3 … 10 ›  (10페이지씩 묶어서 보여 주고 화살표로 앞뒤 묶음 이동)
    function renderPager(pages) {
      pager.textContent = '';
      pager.hidden = pages < 2;
      if (pager.hidden) return;

      function go(n) {
        page = n;
        updateUrl();
        render();
        document.querySelector('.plist-bar').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      function pageButton(text, n, label, current) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pager__btn' + (current ? ' is-active' : '');
        btn.textContent = text;
        btn.setAttribute('aria-label', label);
        if (current) btn.setAttribute('aria-current', 'page');
        if (n === null) btn.disabled = true;
        else btn.addEventListener('click', function () { go(n); });
        pager.appendChild(btn);
      }

      var start = Math.floor((page - 1) / PAGE_GROUP) * PAGE_GROUP + 1;
      var end = Math.min(start + PAGE_GROUP - 1, pages);
      pageButton('‹', page > 1 ? page - 1 : null, '이전 페이지');
      for (var n = start; n <= end; n++) pageButton(String(n), n, n + '페이지', n === page);
      pageButton('›', page < pages ? page + 1 : null, '다음 페이지');
    }

    sortSelect.addEventListener('change', function () {
      sort = sortSelect.value;
      page = 1;
      updateUrl();
      render();
    });

    render();
  }
})();
