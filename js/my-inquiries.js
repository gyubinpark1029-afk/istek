// 내 문의 내역: 로그인한 회원이 보낸 문의와 처리 상태 (db/2026-12-10_my_inquiries.sql)
(function () {
  var body = document.getElementById('myBody');
  var rows = document.getElementById('inqRows');
  var empty = document.getElementById('inqEmpty');
  var count = document.getElementById('inqCount');

  if (!supabaseClient) {
    alert('서버 연결 준비 중입니다. (js/supabase-config.js 설정 필요)');
    return;
  }

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  function render(list) {
    rows.textContent = '';
    empty.hidden = list.length > 0;
    count.textContent = '(' + list.length + '건)';

    list.forEach(function (q) {
      var card = el('div', 'order-card');
      var head = el('div', 'order-card__head');
      head.appendChild(el('span', 'order-card__date', new Date(q.created_at).toLocaleDateString('ko-KR')));
      head.appendChild(el('span', 'order-card__no', q.type));
      head.appendChild(el('span', 'order-card__status', q.status));
      card.appendChild(head);

      var more = el('details', 'inq-item');
      more.appendChild(el('summary', null, q.title));
      more.appendChild(el('p', 'inq-item__content', q.content));
      card.appendChild(more);
      rows.appendChild(card);
    });
  }

  // 로그인 확인 → 내 문의 불러오기
  supabaseClient.auth.getSession().then(function (res) {
    var session = res.data.session;
    if (!session) {
      location.replace('login.html?next=inquiries.html');
      return;
    }
    body.hidden = false;
    count.textContent = '불러오는 중...';

    // 관리자 계정은 모든 문의를 읽을 수 있으므로 내 문의만 명시적으로 걸러냄
    return supabaseClient.from('inquiries').select('type, title, content, status, created_at')
      .eq('auth_id', session.user.id)
      .order('created_at', { ascending: false })
      .then(function (r) {
        if (r.error) throw r.error;
        render(r.data);
      });
  }).catch(function (err) {
    count.textContent = '';
    alert('문의 내역을 불러오지 못했습니다. (' + err.message + ')');
  });

  // 다른 탭에서 로그아웃하면 로그인 화면으로
  supabaseClient.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') location.replace('login.html');
  });
})();
