// 장바구니: 이 브라우저에 저장 (로그인 없이 사용, 다른 기기와는 공유되지 않음)
// 저장 형태: [{ id: 'istek-1', qty: 2 }, { id: 'istek-p10', qty: 1, opts: ['238-180(유리바디)'] }, ...]
// 상품 정보는 products.js 의 상품 목록에서 id로 찾음. opts = 고른 구성 (products.js 의 optionText 참고)
// 같은 상품이라도 구성이 다르면 다른 줄. 줄마다 key 로 구분 (구성이 없으면 key = 상품 id)
var Cart = (function () {
  var KEY = 'istek-cart';

  function keyOf(x) {
    return x.opts && x.opts.length ? x.id + '|' + JSON.stringify(x.opts) : x.id;
  }

  function get() {
    try {
      var list = JSON.parse(localStorage.getItem(KEY));
      if (!Array.isArray(list)) return [];
      return list.filter(function (x) { return x && typeof x.id === 'string'; }).map(function (x) {
        var item = { id: x.id, qty: x.qty };
        if (Array.isArray(x.opts) && x.opts.length) item.opts = x.opts;
        item.key = keyOf(item);
        return item;
      });
    } catch (e) {
      return [];
    }
  }

  function save(list) {
    var plain = list.map(function (x) {
      var item = { id: x.id, qty: x.qty };
      if (x.opts && x.opts.length) item.opts = x.opts;
      return item;
    });
    try {
      localStorage.setItem(KEY, JSON.stringify(plain));
    } catch (e) {
      // 사생활 보호 모드 등에서 저장이 막히면 이번 화면에서만 유지
    }
    updateBadge(plain);
    return plain;
  }

  // 담은 줄의 key 를 돌려줌
  function add(id, qty, opts) {
    var list = get();
    var key = keyOf({ id: id, opts: opts });
    var item = list.find(function (x) { return x.key === key; });
    if (item) item.qty = Math.min(item.qty + qty, 99);
    else list.push({ id: id, qty: Math.min(qty, 99), opts: opts && opts.length ? opts : undefined });
    save(list);
    return key;
  }

  function setQty(key, qty) {
    return save(get().map(function (x) {
      if (x.key === key) x.qty = Math.max(1, Math.min(qty, 99));
      return x;
    }));
  }

  function remove(keys) {
    return save(get().filter(function (x) { return keys.indexOf(x.key) === -1; }));
  }

  // 헤더 장바구니 아이콘에 담긴 줄 수 표시
  function updateBadge(list) {
    var icon = document.querySelector('.header__right a[href="cart.html"]');
    if (!icon) return;
    var badge = icon.querySelector('.cart-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'cart-badge';
      icon.appendChild(badge);
    }
    var n = (list || get()).length;
    badge.textContent = n;
    badge.hidden = n === 0;
  }

  updateBadge();

  // 다른 탭에서 장바구니를 바꾸면 여기 표시도 갱신
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) updateBadge();
  });

  return { get: get, add: add, setQty: setQty, remove: remove, keyOf: keyOf };
})();
