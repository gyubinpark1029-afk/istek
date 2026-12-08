// 관리자 페이지: 상품 가격·판매 상태·표시 여부 변경
// 권한 검사는 서버 함수(admin_list_products, admin_update_product)가 함 (db/2026-12-08_admin_products.sql)
(function () {
  var msg = document.getElementById('adminMsg');
  var body = document.getElementById('adminBody');
  var filter = document.getElementById('productFilter');
  var rows = document.getElementById('productRows');
  var empty = document.getElementById('productEmpty');
  var count = document.getElementById('productCount');
  var more = document.getElementById('productMore');
  var PAGE = 30;
  var products = [];
  var drafts = {};  // 상품 id → 아직 저장하지 않은 값 (검색·더 보기로 다시 그려도 유지)
  var shown = PAGE;

  if (!supabaseClient) {
    msg.textContent = '서버 연결 준비 중입니다. (js/supabase-config.js 설정 필요)';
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

  function current(p) {
    return drafts[p.id] || { price: String(p.price), sale_status: p.sale_status, is_active: p.is_active };
  }

  function isChanged(p, v) {
    return v.price !== String(p.price) || v.sale_status !== p.sale_status || v.is_active !== p.is_active;
  }

  function matches(p) {
    var q = filter.q.value.trim().toLowerCase();
    var state = filter.state.value;
    if (filter.brand.value && p.brand !== filter.brand.value) return false;
    if (state === '숨김' ? p.is_active : state && p.sale_status !== state) return false;
    return !q || (p.name + ' ' + p.id + ' ' + (p.category || '')).toLowerCase().indexOf(q) !== -1;
  }

  function card(p) {
    var v = current(p);
    var li = el('li', 'admin-product');

    var img;
    if (p.image) {
      img = el('img', 'order-card__img');
      img.src = p.image;
      img.alt = '';
      img.loading = 'lazy';
    } else {
      img = el('div', 'order-card__img ph');
    }
    li.appendChild(img);

    var info = el('div', 'admin-product__info');
    var name = el('a', 'admin-product__name', p.name);
    name.href = 'product.html?id=' + encodeURIComponent(p.id);
    name.target = '_blank';
    info.appendChild(name);
    info.appendChild(el('p', 'admin-product__sub', p.brand + (p.category ? ' · ' + p.category : '')
      + (p.has_options ? ' · 구성 선택 있음(추가금은 그대로)' : '')));
    var saved = el('p', 'admin-product__sub');
    function showSaved() {
      saved.textContent = '현재: ' + p.sale_status + ' · ' + won(p.price) + (p.is_active ? '' : ' · 숨김');
    }
    showSaved();
    info.appendChild(saved);
    li.appendChild(info);

    var form = el('div', 'admin-product__edit');

    var price = el('input', 'admin-product__price');
    price.type = 'text';
    price.inputMode = 'numeric';
    price.setAttribute('aria-label', p.name + ' 가격(원)');
    price.value = Number(v.price || 0).toLocaleString('ko-KR');

    var status = el('select', 'admin-select');
    status.setAttribute('aria-label', p.name + ' 판매 상태');
    ['판매중', '품절', '가격문의'].forEach(function (s) {
      var opt = el('option', null, s);
      opt.selected = s === v.sale_status;
      status.appendChild(opt);
    });

    var label = el('label', 'admin-product__active');
    var active = el('input');
    active.type = 'checkbox';
    active.checked = v.is_active;
    label.appendChild(active);
    label.appendChild(document.createTextNode(' 사이트에 표시'));

    var save = el('button', 'admin-btn admin-btn--main', '저장');
    save.type = 'button';
    save.disabled = !isChanged(p, v);

    function edited() {
      var next = { price: price.value.replace(/\D/g, ''), sale_status: status.value, is_active: active.checked };
      if (isChanged(p, next)) drafts[p.id] = next;
      else delete drafts[p.id];
      save.disabled = !drafts[p.id];
    }
    price.addEventListener('input', function () {
      var digits = price.value.replace(/\D/g, '').slice(0, 10);
      price.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      edited();
    });
    status.addEventListener('change', edited);
    active.addEventListener('change', edited);

    save.addEventListener('click', function () {
      var next = drafts[p.id];
      if (!next) return;
      var amount = Number(next.price);
      if (next.price === '' || amount > 2000000000) return alert('가격을 확인해 주세요.');
      if (next.sale_status === '판매중' && amount === 0) return alert('판매중 상품은 가격을 입력해 주세요.');

      var lines = [p.name, ''];
      if (amount !== p.price) lines.push('가격: ' + won(p.price) + ' → ' + won(amount));
      if (next.sale_status !== p.sale_status) lines.push('판매 상태: ' + p.sale_status + ' → ' + next.sale_status);
      if (next.is_active !== p.is_active) lines.push(next.is_active ? '사이트에 다시 표시' : '사이트에서 숨김');
      if (!confirm(lines.join('\n') + '\n\n저장할까요?')) return;

      save.disabled = true;
      supabaseClient.rpc('admin_update_product', {
        p_id: p.id, p_price: amount, p_sale_status: next.sale_status, p_is_active: next.is_active
      }).then(function (r) {
        if (r.error) throw r.error;
        p.price = amount;
        p.sale_status = next.sale_status;
        p.is_active = next.is_active;
        delete drafts[p.id];
        showSaved();
        save.textContent = '저장됨';
        setTimeout(function () { save.textContent = '저장'; }, 2000);
      }).catch(function (err) {
        save.disabled = false;
        alert('저장하지 못했습니다. (' + err.message + ')');
      });
    });

    form.appendChild(price);
    form.appendChild(el('span', null, '원'));
    form.appendChild(status);
    form.appendChild(label);
    form.appendChild(save);
    li.appendChild(form);
    return li;
  }

  function render() {
    var list = products.filter(matches);
    rows.textContent = '';
    list.slice(0, shown).forEach(function (p) { rows.appendChild(card(p)); });
    count.textContent = '(' + list.length + '개)';
    empty.hidden = list.length > 0;
    more.hidden = list.length <= shown;
  }

  function search() {
    shown = PAGE;
    render();
  }

  filter.addEventListener('submit', function (e) {
    e.preventDefault();
    search();
  });
  filter.q.addEventListener('input', search);
  filter.brand.addEventListener('change', search);
  filter.state.addEventListener('change', search);
  more.addEventListener('click', function () {
    shown += PAGE;
    render();
  });

  // 저장하지 않은 변경이 있으면 나가기 전에 확인
  window.addEventListener('beforeunload', function (e) {
    if (Object.keys(drafts).length) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  function load() {
    return supabaseClient.rpc('admin_list_products').then(function (r) {
      if (r.error) throw r.error;
      products = r.data;
      products.map(function (p) { return p.brand; })
        .filter(function (b, i, arr) { return arr.indexOf(b) === i; })
        .forEach(function (b) { filter.brand.appendChild(el('option', null, b)); });
      msg.hidden = true;
      body.hidden = false;
      render();
    });
  }

  // 로그인 확인 → 관리자 확인 → 상품 표시
  supabaseClient.auth.getSession().then(function (res) {
    if (!res.data.session) {
      location.replace('login.html?next=admin-products.html');
      return;
    }
    return supabaseClient.rpc('is_admin').then(function (r) {
      if (r.error || r.data !== true) {
        msg.textContent = '관리자 권한이 없습니다.';
        return;
      }
      return load();
    });
  }).catch(function (err) {
    msg.textContent = '상품을 불러오지 못했습니다. (' + err.message + ')';
  });

  // 다른 탭에서 로그아웃하면 로그인 화면으로
  supabaseClient.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') location.replace('login.html');
  });
})();
