(function () {
  var body = document.getElementById('myBody');
  var filter = document.getElementById('orderFilter');
  var periodBtns = filter.querySelectorAll('.order-filter__period button');
  var rows = document.getElementById('orderRows');
  var empty = document.getElementById('orderEmpty');
  var count = document.getElementById('orderCount');
  var userId = null; // 로그인한 회원 (관리자 계정에서도 내 주문만 보이도록 조회에 사용)

  if (!supabaseClient) {
    alert('서버 연결 준비 중입니다. (js/supabase-config.js 설정 필요)');
    return;
  }

  // 날짜 → 'YYYY-MM-DD' (내 컴퓨터 시간 기준)
  function ymd(d) {
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  // 기간 버튼: 오늘부터 거꾸로 N일 / N개월
  function setPeriod(btn) {
    periodBtns.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
    var from = new Date();
    if (btn.dataset.days) from.setDate(from.getDate() - Number(btn.dataset.days));
    if (btn.dataset.months) from.setMonth(from.getMonth() - Number(btn.dataset.months));
    filter.from.value = ymd(from);
    filter.to.value = ymd(new Date());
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

  function render(orders) {
    rows.textContent = '';
    empty.hidden = orders.length > 0;
    count.textContent = '(' + orders.length + '건)';

    orders.forEach(function (o) {
      var card = el('div', 'order-card');

      var head = el('div', 'order-card__head');
      head.appendChild(el('span', 'order-card__date', ymd(new Date(o.created_at))));
      head.appendChild(el('span', 'order-card__no', '[' + o.order_no + ']'));
      head.appendChild(el('span', 'order-card__status is-' + o.status, o.status));
      card.appendChild(head);

      var list = el('ul', 'order-card__items');
      (o.items || []).forEach(function (item) {
        var li = el('li');
        var img;
        if (item.image) {
          img = el('img', 'order-card__img');
          img.src = item.image;
          img.alt = item.name;
        } else {
          img = el('div', 'order-card__img ph');
        }
        li.appendChild(img);
        var nameBox = el('div', 'order-card__name');
        nameBox.appendChild(el('p', null, item.name));
        if (item.options) nameBox.appendChild(el('p', 'order-card__opt', item.options));
        li.appendChild(nameBox);
        li.appendChild(el('p', 'order-card__qty', (item.qty || 1) + '개'));
        li.appendChild(el('p', 'order-card__price', won((item.price || 0) * (item.qty || 1))));
        list.appendChild(li);
      });
      card.appendChild(list);

      var foot = el('div', 'order-card__foot');
      var fee = orderShipping(o);
      foot.appendChild(document.createTextNode((fee ? '배송비 ' + won(fee) + ' 포함 · ' : '') + '총 결제금액 '));
      foot.appendChild(el('b', null, won(o.total_price)));
      card.appendChild(foot);

      // 취소 가능: 결제 전(결제대기·입금전) 또는 카드 결제 후 배송 준비 중
      var cancelable = o.status === '결제대기' || o.status === '입금전'
        || (o.status === '배송준비중' && o.payment_method === '카드');
      if (cancelable) {
        var btn = el('button', 'order-card__cancel', '주문 취소');
        btn.type = 'button';
        btn.addEventListener('click', function () { cancelOrder(o, btn); });
        foot.appendChild(btn);
      }

      var again = el('button', 'order-card__cancel', '다시 담기');
      again.type = 'button';
      again.addEventListener('click', function () { reorder(o, again); });
      foot.appendChild(again);

      rows.appendChild(card);
    });
  }

  // 주문에는 고른 구성이 글("옵션명: 값 / 옵션명: 값")로 저장돼 있으므로, 지금 상품의 옵션에서 같은 글이 되는 선택을 찾음
  // 못 찾으면(품절·옵션 변경) null
  function optionsFromText(p, text) {
    var groups = p.options || [];
    function search(i, picks) {
      if (i === groups.length) {
        var opts = picks.slice();
        while (opts.length && opts[opts.length - 1] === null) opts.pop();
        return optionsValid(p, opts) && optionText(p, opts) === (text || '') ? opts : null;
      }
      var names = groups[i].values.map(function (v) { return v.name; }).filter(function (name) {
        return (text || '').indexOf(groups[i].name + ': ' + name) !== -1;
      });
      if (!groups[i].required || !names.length) names.push(null);
      for (var k = 0; k < names.length; k++) {
        var found = search(i + 1, picks.concat(names[k]));
        if (found) return found;
      }
      return null;
    }
    return search(0, []);
  }

  // 다시 담기: 지금 살 수 있는 상품만 같은 구성·수량으로 장바구니에 담음 (가격은 지금 가격)
  function reorder(o, btn) {
    btn.disabled = true;
    Products.load().then(function (list) {
      var added = 0;
      var failed = [];
      (o.items || []).forEach(function (item) {
        var p = list.find(function (x) { return x.id === item.id; });
        var opts = p && isBuyable(p) ? optionsFromText(p, item.options) : null;
        if (!opts) { failed.push(item.name); return; }
        Cart.add(p.id, item.qty || 1, opts);
        added += 1;
      });
      if (added) Cart.toast();
      if (failed.length) {
        alert('아래 상품은 품절되었거나 구성이 바뀌어 담지 못했습니다.\n상품 화면에서 다시 확인해 주세요.\n\n- ' + failed.join('\n- '));
      }
    }).catch(function (err) {
      alert('상품 정보를 불러오지 못했습니다. (' + err.message + ')');
    }).then(function () {
      btn.disabled = false;
    });
  }

  // 주문 취소: 결제 전 주문은 바로 취소, 카드 결제된 주문은 서버(Edge Function)가 토스에 환불을 요청
  function cancelOrder(o, btn) {
    var paid = o.status === '배송준비중';
    var text = paid
      ? '주문 [' + o.order_no + ']을 취소하고 ' + won(o.total_price) + '을 환불받으시겠습니까?'
      : '주문 [' + o.order_no + ']을 취소하시겠습니까?';
    if (!confirm(text)) return;

    btn.disabled = true;
    btn.textContent = '취소 처리 중...';

    var request = paid
      ? supabaseClient.functions.invoke('cancel-payment', { body: { orderNo: o.order_no } })
        .then(function (r) {
          if (!r.error) return;
          // 서버가 보낸 오류 메시지 꺼내기
          var ctx = r.error.context;
          return (ctx && ctx.json ? ctx.json() : Promise.resolve({})).then(function (b) {
            throw new Error(b.error || '주문 취소 중 문제가 발생했습니다.');
          }, function () { throw new Error('주문 취소 중 문제가 발생했습니다.'); });
        })
      : supabaseClient.rpc('cancel_my_order', { p_order_no: o.order_no })
        .then(function (r) { if (r.error) throw r.error; });

    request.then(function () {
      alert(paid ? '주문이 취소되었습니다. 카드 환불은 카드사에 따라 영업일 기준 며칠이 걸릴 수 있습니다.' : '주문이 취소되었습니다.');
      load();
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = '주문 취소';
      alert(err.message);
    });
  }

  function load() {
    var from = filter.from.value;
    var to = filter.to.value;
    if (from && to && from > to) {
      alert('시작일이 종료일보다 늦습니다.');
      return;
    }

    // 관리자 계정은 모든 주문을 읽을 수 있으므로 내 주문만 명시적으로 걸러냄
    var q = supabaseClient.from('orders')
      .select('order_no, status, payment_method, items, total_price, created_at')
      .eq('auth_id', userId)
      .order('created_at', { ascending: false });
    if (from) q = q.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) {
      var end = new Date(to + 'T00:00:00');
      end.setDate(end.getDate() + 1); // 종료일 하루 전체 포함
      q = q.lt('created_at', end.toISOString());
    }
    if (filter.status.value) q = q.eq('status', filter.status.value);

    count.textContent = '불러오는 중...';
    q.then(function (res) {
      if (res.error) throw res.error;
      render(res.data);
    }).catch(function (err) {
      count.textContent = '';
      alert('주문내역을 불러오지 못했습니다. (' + err.message + ')');
    });
  }

  periodBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setPeriod(btn);
      load();
    });
  });

  // 날짜를 직접 바꾸면 기간 버튼 선택 해제
  [filter.from, filter.to].forEach(function (input) {
    input.addEventListener('change', function () {
      periodBtns.forEach(function (b) { b.classList.remove('is-active'); });
    });
  });

  filter.addEventListener('submit', function (e) {
    e.preventDefault();
    load();
  });

  // 로그인 확인 → 기본으로 최근 3개월 조회
  supabaseClient.auth.getSession().then(function (res) {
    if (!res.data.session) {
      location.replace('login.html?next=orders.html');
      return;
    }
    userId = res.data.session.user.id;
    body.hidden = false;
    setPeriod(filter.querySelector('.order-filter__period .is-active'));
    load();
  });

  // 다른 탭에서 로그아웃하면 로그인 화면으로
  supabaseClient.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') location.replace('login.html');
  });
})();
