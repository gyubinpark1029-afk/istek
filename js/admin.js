// 관리자 페이지: 주문 조회, 상태 변경, 무통장입금 확인, 카드 환불
// 관리자는 Supabase admins 표에 등록된 회원뿐 (db/2026-12-07_admin.sql).
// 권한 검사는 서버(DB 정책·함수, Edge Function)가 하므로 이 화면을 억지로 열어도 다른 사람의 주문은 볼 수 없음.
(function () {
  var msg = document.getElementById('adminMsg');
  var body = document.getElementById('adminBody');
  var counts = document.getElementById('adminCounts');
  var filter = document.getElementById('adminFilter');
  var rows = document.getElementById('adminRows');
  var empty = document.getElementById('adminEmpty');
  var count = document.getElementById('adminCount');
  var STATUSES = ['결제대기', '입금전', '배송준비중', '배송중', '배송완료', '취소', '교환', '반품'];
  var orders = [];   // 불러온 주문
  var buyers = {};   // auth_id → 회원 정보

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

  function dateTime(iso) {
    var d = new Date(iso);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  // 함수 호출 오류에서 서버가 보낸 문구 꺼내기
  function functionError(r) {
    var ctx = r.error.context;
    return (ctx && ctx.json ? ctx.json() : Promise.resolve({})).then(function (b) {
      throw new Error(b.error || '처리 중 문제가 발생했습니다.');
    }, function () { throw new Error('처리 중 문제가 발생했습니다.'); });
  }

  // 한 줄 정보 (이름: 값)
  function line(label, value) {
    var p = el('p', 'admin-line');
    p.appendChild(el('b', null, label));
    p.appendChild(document.createTextNode(' ' + (value || '-')));
    return p;
  }

  // 카드 결제가 끝나 환불이 필요한 주문인지
  function isPaidCard(o) {
    return o.payment_method === '카드' && !!o.payment_key && o.status !== '취소';
  }

  function changeStatus(o, status, btn) {
    var label = status === '배송준비중' && o.status === '입금전' ? '입금확인' : status;
    if (!confirm('주문 [' + o.order_no + ']을 "' + label + '" 상태로 바꾸시겠습니까?')) return;
    btn.disabled = true;
    supabaseClient.rpc('admin_set_order_status', { p_order_no: o.order_no, p_status: status })
      .then(function (r) {
        if (r.error) throw r.error;
        load();
      }).catch(function (err) {
        btn.disabled = false;
        alert(err.message);
      });
  }

  function refund(o, btn) {
    if (!confirm('주문 [' + o.order_no + ']의 카드 결제 ' + won(o.total_price) + '을 전액 환불하고 취소하시겠습니까?\n이 작업은 되돌릴 수 없습니다.')) return;
    btn.disabled = true;
    btn.textContent = '환불 처리 중...';
    supabaseClient.functions.invoke('cancel-payment', { body: { orderNo: o.order_no } })
      .then(function (r) {
        if (r.error) return functionError(r);
        alert('환불되었습니다. 카드 환불은 카드사에 따라 영업일 기준 며칠이 걸릴 수 있습니다.');
        load();
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = '환불(취소)';
        alert(err.message);
      });
  }

  function actions(o) {
    var box = el('div', 'admin-actions');
    if (o.status === '취소') return box;

    // 무통장입금 확인
    if (o.status === '입금전') {
      var ok = el('button', 'admin-btn admin-btn--main', '입금확인');
      ok.type = 'button';
      ok.addEventListener('click', function () { changeStatus(o, '배송준비중', ok); });
      box.appendChild(ok);
    }

    // 상태 선택 (결제대기는 직접 못 바꿈 / 카드 결제 주문은 취소·입금전으로 못 바꿈)
    if (o.status !== '결제대기') {
      var sel = el('select', 'admin-select');
      sel.setAttribute('aria-label', '주문 상태');
      STATUSES.forEach(function (s) {
        if (s === '결제대기') return;
        if (o.payment_method === '카드' && s === '입금전') return;
        if (isPaidCard(o) && s === '취소') return;
        var opt = el('option', null, s);
        opt.value = s;
        opt.selected = s === o.status;
        sel.appendChild(opt);
      });
      var save = el('button', 'admin-btn', '상태 변경');
      save.type = 'button';
      save.addEventListener('click', function () {
        if (sel.value === o.status) return alert('상태가 그대로입니다.');
        changeStatus(o, sel.value, save);
      });
      box.appendChild(sel);
      box.appendChild(save);
    } else {
      var cancel = el('button', 'admin-btn', '취소 처리');
      cancel.type = 'button';
      cancel.addEventListener('click', function () { changeStatus(o, '취소', cancel); });
      box.appendChild(cancel);
    }

    // 카드 환불
    if (isPaidCard(o)) {
      var rf = el('button', 'admin-btn admin-btn--danger', '환불(취소)');
      rf.type = 'button';
      rf.addEventListener('click', function () { refund(o, rf); });
      box.appendChild(rf);
    }
    return box;
  }

  function render() {
    var q = (filter.q.value || '').trim().toLowerCase();
    var list = orders.filter(function (o) {
      if (!q) return true;
      var b = buyers[o.auth_id] || {};
      return [o.order_no, o.receiver_name, o.receiver_phone, o.depositor, b.name, b.email, b.phone]
        .some(function (v) { return v && String(v).toLowerCase().indexOf(q) !== -1; });
    });

    rows.textContent = '';
    empty.hidden = list.length > 0;
    count.textContent = '(' + list.length + '건)';

    list.forEach(function (o) {
      var b = buyers[o.auth_id] || {};
      var card = el('div', 'order-card');

      var head = el('div', 'order-card__head');
      head.appendChild(el('span', 'order-card__date', dateTime(o.created_at)));
      head.appendChild(el('span', 'order-card__no', '[' + o.order_no + ']'));
      head.appendChild(el('span', 'order-card__status is-' + o.status, o.status));
      card.appendChild(head);

      var info = el('div', 'admin-info');
      info.appendChild(line('주문자', o.auth_id ? [b.name, b.phone, b.email].filter(Boolean).join(' / ') : '탈퇴한 회원'));
      info.appendChild(line('받는 분', o.receiver_name + ' / ' + o.receiver_phone));
      info.appendChild(line('배송지', '(' + (o.zipcode || '-') + ') ' + (o.address || '') + ' ' + (o.address_detail || '')));
      if (o.memo) info.appendChild(line('배송 메모', o.memo));
      info.appendChild(line('결제', o.payment_method + (o.payment_method === '무통장입금' ? ' · 입금자명 ' + (o.depositor || '-') : '')
        + (o.paid_at ? ' · 결제/입금확인 ' + dateTime(o.paid_at) : '')));
      if (o.cancelled_at) info.appendChild(line('취소 시각', dateTime(o.cancelled_at)));
      card.appendChild(info);

      var items = el('ul', 'order-card__items');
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
        items.appendChild(li);
      });
      card.appendChild(items);

      var foot = el('div', 'order-card__foot admin-foot');
      foot.appendChild(actions(o));
      var total = el('span');
      var fee = orderShipping(o);
      total.appendChild(document.createTextNode((fee ? '배송비 ' + won(fee) + ' 포함 · ' : '') + '총 결제금액 '));
      total.appendChild(el('b', null, won(o.total_price)));
      foot.appendChild(total);
      card.appendChild(foot);

      rows.appendChild(card);
    });
  }

  // 상태별 건수 (누르면 그 상태만 보기)
  function loadCounts() {
    return supabaseClient.from('orders').select('status').limit(5000).then(function (r) {
      if (r.error) return;
      var c = {};
      r.data.forEach(function (o) { c[o.status] = (c[o.status] || 0) + 1; });
      counts.textContent = '';
      STATUSES.forEach(function (s) {
        var li = el('li');
        var b = el('button', 'admin-count' + (filter.status.value === s ? ' is-active' : ''));
        b.type = 'button';
        b.appendChild(el('span', null, s));
        b.appendChild(el('b', null, String(c[s] || 0)));
        b.addEventListener('click', function () {
          filter.status.value = filter.status.value === s ? '' : s;
          load();
        });
        li.appendChild(b);
        counts.appendChild(li);
      });
    });
  }

  function load() {
    count.textContent = '불러오는 중...';
    var q = supabaseClient.from('orders')
      .select('order_no, status, payment_method, payment_key, items, total_price, created_at, paid_at, cancelled_at, '
        + 'receiver_name, receiver_phone, zipcode, address, address_detail, memo, depositor, auth_id')
      .order('created_at', { ascending: false })
      .limit(200);
    if (filter.status.value) q = q.eq('status', filter.status.value);

    q.then(function (res) {
      if (res.error) throw res.error;
      orders = res.data;
      var ids = orders.map(function (o) { return o.auth_id; })
        .filter(function (id, i, arr) { return id && arr.indexOf(id) === i; }); // 탈퇴 회원의 주문은 id 없음
      if (!ids.length) return [];
      return supabaseClient.from('users').select('auth_id, name, email, phone').in('auth_id', ids)
        .then(function (r) { return r.error ? [] : r.data; });
    }).then(function (users) {
      buyers = {};
      users.forEach(function (u) { buyers[u.auth_id] = u; });
      render();
      loadCounts();
    }).catch(function (err) {
      count.textContent = '';
      alert('주문을 불러오지 못했습니다. (' + err.message + ')');
    });
  }

  filter.addEventListener('submit', function (e) {
    e.preventDefault();
    load();
  });
  filter.status.addEventListener('change', load);

  // 로그인 확인 → 관리자 확인 → 주문 표시
  supabaseClient.auth.getSession().then(function (res) {
    if (!res.data.session) {
      location.replace('login.html?next=admin.html');
      return;
    }
    return supabaseClient.rpc('is_admin').then(function (r) {
      if (r.error || r.data !== true) {
        msg.textContent = '관리자 권한이 없습니다.';
        return;
      }
      msg.hidden = true;
      body.hidden = false;
      load();
    });
  }).catch(function () {
    msg.textContent = '관리자 권한을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  });

  // 다른 탭에서 로그아웃하면 로그인 화면으로
  supabaseClient.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') location.replace('login.html');
  });
})();
