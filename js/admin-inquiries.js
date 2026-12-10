// 관리자 문의 관리: 문의 조회, 처리 상태 변경 (db/2026-12-10_my_inquiries.sql)
// 권한 검사는 서버(DB 정책·함수)가 함
(function () {
  var msg = document.getElementById('adminMsg');
  var body = document.getElementById('adminBody');
  var filter = document.getElementById('adminFilter');
  var rows = document.getElementById('adminRows');
  var empty = document.getElementById('adminEmpty');
  var count = document.getElementById('adminCount');
  var STATUSES = ['접수', '처리중', '답변완료'];

  if (!supabaseClient) {
    msg.textContent = '서버 연결 준비 중입니다. (js/supabase-config.js 설정 필요)';
    return;
  }

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  function line(label, value) {
    var p = el('p', 'admin-line');
    p.appendChild(el('b', null, label));
    p.appendChild(document.createTextNode(' ' + (value || '-')));
    return p;
  }

  function render(list) {
    rows.textContent = '';
    empty.hidden = list.length > 0;
    count.textContent = '(' + list.length + '건)';

    list.forEach(function (q) {
      var card = el('div', 'order-card');
      var head = el('div', 'order-card__head');
      head.appendChild(el('span', 'order-card__date', new Date(q.created_at).toLocaleString('ko-KR')));
      head.appendChild(el('span', 'order-card__no', q.type + (q.auth_id ? ' · 회원' : ' · 비회원')));
      head.appendChild(el('span', 'order-card__status', q.status));
      card.appendChild(head);

      var info = el('div', 'admin-info');
      info.appendChild(line('보낸 분', [q.name, q.company].filter(Boolean).join(' / ')));
      info.appendChild(line('연락처', q.phone + ' / ' + q.email));
      card.appendChild(info);

      var more = el('details', 'inq-item');
      more.appendChild(el('summary', null, q.title));
      more.appendChild(el('p', 'inq-item__content', q.content));
      card.appendChild(more);

      var foot = el('div', 'order-card__foot admin-foot');
      var box = el('div', 'admin-actions');
      var sel = el('select', 'admin-select');
      sel.setAttribute('aria-label', '처리 상태');
      STATUSES.forEach(function (s) {
        var opt = el('option', null, s);
        opt.selected = s === q.status;
        sel.appendChild(opt);
      });
      var save = el('button', 'admin-btn', '상태 변경');
      save.type = 'button';
      save.addEventListener('click', function () {
        if (sel.value === q.status) return alert('상태가 그대로입니다.');
        save.disabled = true;
        supabaseClient.rpc('admin_set_inquiry_status', { p_id: q.id, p_status: sel.value }).then(function (r) {
          if (r.error) throw r.error;
          load();
        }).catch(function (err) {
          save.disabled = false;
          alert(err.message);
        });
      });
      box.appendChild(sel);
      box.appendChild(save);
      foot.appendChild(box);
      card.appendChild(foot);
      rows.appendChild(card);
    });
  }

  function load() {
    count.textContent = '불러오는 중...';
    var q = supabaseClient.from('inquiries')
      .select('id, type, name, company, phone, email, title, content, status, auth_id, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (filter.status.value) q = q.eq('status', filter.status.value);
    q.then(function (r) {
      if (r.error) throw r.error;
      render(r.data);
    }).catch(function (err) {
      count.textContent = '';
      alert('문의를 불러오지 못했습니다. (' + err.message + ')');
    });
  }

  filter.addEventListener('submit', function (e) { e.preventDefault(); });
  filter.status.addEventListener('change', load);

  // 로그인 확인 → 관리자 확인 → 문의 표시
  supabaseClient.auth.getSession().then(function (res) {
    if (!res.data.session) {
      location.replace('login.html?next=admin-inquiries.html');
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
