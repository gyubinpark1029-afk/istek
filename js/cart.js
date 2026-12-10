// 장바구니: 이 브라우저에 저장 (로그인 없이 사용, 다른 기기와는 공유되지 않음)
// 저장 형태: [{ id: 'istek-1', qty: 2 }, { id: 'istek-p10', qty: 1, opts: ['238-180(유리바디)'] }, ...]
// 상품 정보는 products.js 의 상품 목록에서 id로 찾음. opts = 고른 구성 (products.js 의 optionText 참고)
// 같은 상품이라도 구성이 다르면 다른 줄. 줄마다 key 로 구분 (구성이 없으면 key = 상품 id)
// 배송비: 상품 금액이 FREE_SHIPPING_MIN 미만이면 SHIPPING_FEE
// 실제 결제금액은 서버가 계산함 → 바꿀 때는 db/2026-12-08_shipping_fee.sql 도 같이 고쳐 다시 실행
var FREE_SHIPPING_MIN = 100000;
var SHIPPING_FEE = 4000;
var ISLAND_FEE = 5000; // 제주·도서지역 추가 (무료배송 주문에도 붙음)
// 제주·도서지역 우편번호 범위 (imweb "제주도 및 도서산간 지역 기준표")
var ISLAND_ZIPS = [
  [15654, 15654], [23008, 23010], [23100, 23116], [23124, 23136], [32133, 32133], [33411, 33411],
  [40200, 40240], [52570, 52571], [53031, 53033], [53088, 53104], [54000, 54000], [56347, 56349],
  [57068, 57069], [58760, 58761], [58800, 58804], [58809, 58810], [58816, 58818], [58826, 58826],
  [58832, 58832], [58839, 58841], [58843, 58866], [58953, 58958], [59102, 59103], [59127, 59127],
  [59137, 59145], [59149, 59170], [59421, 59421], [59531, 59531], [59551, 59551], [59563, 59563],
  [59568, 59568], [59650, 59650], [59766, 59766], [59781, 59790], [63000, 63644]
];
function isIsland(zipcode) {
  if (!/^\d{5}$/.test(zipcode || '')) return false;
  var z = Number(zipcode);
  return ISLAND_ZIPS.some(function (r) { return z >= r[0] && z <= r[1]; });
}
// zipcode 를 모를 때(장바구니)는 기본 배송비만
function shippingFee(sum, zipcode) {
  if (sum <= 0) return 0;
  return (sum < FREE_SHIPPING_MIN ? SHIPPING_FEE : 0) + (isIsland(zipcode) ? ISLAND_FEE : 0);
}
// 저장된 주문의 배송비 = 총 결제금액 - 상품 금액 합 (배송비를 받기 전의 주문은 0)
function orderShipping(order) {
  var goods = (order.items || []).reduce(function (s, x) { return s + (x.price || 0) * (x.qty || 1); }, 0);
  return Math.max(0, (order.total_price || 0) - goods);
}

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

  // 담은 뒤 화면 아래에 잠깐 뜨는 알림 + 장바구니 숫자 톡 튀기
  var toastBox = null;
  var toastTimer = null;
  // photo: 장바구니로 날아갈 상품 사진, button: 사진이 화면 밖일 때 출발할 버튼
  function toast(photo, button) {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'toast';
      toastBox.setAttribute('role', 'status');
      document.body.appendChild(toastBox);
      // 마우스를 올리거나 키보드로 들어온 동안에는 사라지지 않게
      ['mouseenter', 'focusin'].forEach(function (t) { toastBox.addEventListener(t, function () { clearTimeout(toastTimer); }); });
      ['mouseleave', 'focusout'].forEach(function (t) { toastBox.addEventListener(t, hideLater); });
    }
    toastBox.textContent = '';
    var text = document.createElement('span');
    text.textContent = '장바구니에 담았습니다.';
    var link = document.createElement('a');
    link.href = 'cart.html';
    link.textContent = '바로가기';
    toastBox.appendChild(text);
    toastBox.appendChild(link);
    void toastBox.offsetWidth; // 처음 만들 때도 나타나는 움직임이 보이게
    toastBox.classList.add('is-show');
    hideLater();

    fly(photo, button, bump);
  }
  function bump() {
    var badge = document.querySelector('.header__right .cart-badge');
    if (badge) {
      badge.classList.remove('is-bump');
      void badge.offsetWidth; // 연달아 담아도 다시 튀게
      badge.classList.add('is-bump');
    }
  }
  // 상품 사진의 복사본이 작아지며 헤더 장바구니 아이콘으로 날아감. 도착하면 done
  function fly(photo, button, done) {
    var icon = document.querySelector('.header__right a[href="cart.html"]');
    if (!photo || !icon || !photo.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return done();

    var from = photo.getBoundingClientRect();
    var seen = Math.min(from.bottom, window.innerHeight) - Math.max(from.top, icon.getBoundingClientRect().bottom);
    if (button && seen < from.height / 2) { // 사진이 반 넘게 가려졌으면 누른 버튼에서 출발
      var b = button.getBoundingClientRect();
      from = { left: b.left + b.width / 2 - 40, top: b.top + b.height / 2 - 40, width: 80, height: 80 };
    }
    var to = icon.getBoundingClientRect();
    var dx = to.left + to.width / 2 - (from.left + from.width / 2);
    var dy = to.top + to.height / 2 - (from.top + from.height / 2);

    var copy = photo.cloneNode();
    copy.removeAttribute('id');
    copy.className = photo.classList.contains('ph') ? 'fly-img ph' : 'fly-img';
    copy.alt = '';
    copy.setAttribute('aria-hidden', 'true');
    copy.style.cssText = 'left:' + from.left + 'px;top:' + from.top + 'px;width:' + from.width + 'px;height:' + from.height + 'px';
    document.body.appendChild(copy);

    var move = copy.animate([
      { transform: 'none', opacity: 1 },
      { transform: 'translate(' + dx * 0.4 + 'px,' + dy * 0.65 + 'px) scale(.4)', opacity: 1, offset: 0.45 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.08)', opacity: 0.5 }
    ], { duration: 750, easing: 'cubic-bezier(.4, .1, .4, 1)' });
    move.onfinish = move.oncancel = function () {
      copy.remove();
      done();
    };
  }
  function hideLater() {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastBox.classList.remove('is-show'); }, 4000);
  }

  // 다른 탭에서 장바구니를 바꾸면 여기 표시도 갱신
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) updateBadge();
  });

  return { get: get, add: add, setQty: setQty, remove: remove, keyOf: keyOf, toast: toast };
})();
