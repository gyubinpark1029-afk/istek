(function () {
  var hello = document.getElementById('myHello');
  var body = document.getElementById('myBody');

  if (!supabaseClient) {
    hello.textContent = '서버 연결 준비 중입니다. (js/supabase-config.js 설정 필요)';
    return;
  }

  function fill(info) {
    hello.innerHTML = '';
    var strong = document.createElement('strong');
    strong.textContent = info.name;
    hello.appendChild(strong);
    hello.appendChild(document.createTextNode('님, 안녕하세요.'));

    document.getElementById('infoId').textContent = info.id || '-';
    document.getElementById('infoEmail').textContent = info.email;
    document.getElementById('infoDate').textContent = new Date(info.created_at).toLocaleDateString('ko-KR');
  }

  // 총주문(취소·반품 제외)과 최근 3개월 주문처리 현황
  function loadOrders(uid) {
    // 관리자 계정은 모든 주문을 읽을 수 있으므로 내 주문만 명시적으로 걸러냄
    return supabaseClient.from('orders').select('status, total_price, created_at').eq('auth_id', uid)
      .then(function (res) {
        if (res.error) return; // 주문 테이블이 아직 없으면 0 그대로 표시
        var since = new Date();
        since.setMonth(since.getMonth() - 3);

        var sum = 0, times = 0, counts = {};
        res.data.forEach(function (o) {
          if (o.status !== '취소' && o.status !== '반품') {
            sum += o.total_price;
            times += 1;
          }
          if (new Date(o.created_at) >= since) counts[o.status] = (counts[o.status] || 0) + 1;
        });

        document.getElementById('infoTotal').textContent = sum.toLocaleString('ko-KR') + '원(' + times + '회)';
        document.querySelectorAll('[data-status]').forEach(function (e) {
          e.textContent = counts[e.dataset.status] || 0;
        });
      });
  }

  // 로그인 확인 → users 테이블에서 내 정보 불러오기
  supabaseClient.auth.getSession().then(function (res) {
    var session = res.data.session;
    if (!session) {
      location.replace('login.html?next=mypage.html');
      return;
    }
    var user = session.user;

    return supabaseClient.from('users').select('id, name, email, created_at').eq('auth_id', user.id).maybeSingle()
      .then(function (r) {
        var meta = user.user_metadata || {};
        // users 테이블에 아직 줄이 없으면 로그인 정보로 대신 표시
        fill(r.data || {
          id: null,
          name: meta.name || user.email,
          email: user.email,
          created_at: user.created_at
        });
        body.hidden = false;

        // 관리자면 관리자 페이지 링크 표시 (일반 회원은 계속 숨김. 실제 권한은 서버가 따로 검사)
        supabaseClient.rpc('is_admin').then(function (a) {
          if (!a.error && a.data === true) document.getElementById('adminLink').hidden = false;
        });
        return loadOrders(user.id);
      });
  }).catch(function (err) {
    hello.textContent = '정보를 불러오지 못했습니다. (' + err.message + ')';
  });

  // 다른 탭에서 로그아웃하면 로그인 화면으로
  supabaseClient.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT' && !leaving) location.replace('login.html');
  });

  // 회원 탈퇴: 비밀번호를 다시 확인한 뒤 서버 함수 delete_my_account 호출 (db/2026-12-10_delete_account.sql)
  var withdrawForm = document.getElementById('withdrawForm');
  var withdrawMsg = document.getElementById('withdrawMsg');
  var leaving = false; // 탈퇴 직후의 로그아웃은 로그인 화면이 아니라 메인으로

  withdrawForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var password = withdrawForm.password.value;
    withdrawMsg.textContent = '';
    if (!password) {
      withdrawMsg.textContent = '비밀번호를 입력해 주세요.';
      return withdrawForm.password.focus();
    }
    var btn = withdrawForm.querySelector('.withdraw__btn');
    btn.disabled = true;

    supabaseClient.auth.getSession().then(function (res) {
      return supabaseClient.auth.signInWithPassword({ email: res.data.session.user.email, password: password });
    }).then(function (res) {
      if (res.error) {
        throw new Error(/invalid login credentials/i.test(res.error.message)
          ? '비밀번호가 올바르지 않습니다.' : res.error.message);
      }
      if (!confirm('정말 탈퇴하시겠습니까? 삭제한 계정은 되돌릴 수 없습니다.')) {
        btn.disabled = false;
        return;
      }
      return supabaseClient.rpc('delete_my_account').then(function (r) {
        if (r.error) throw r.error;
        leaving = true;
        alert('탈퇴가 완료되었습니다. 이용해 주셔서 감사합니다.');
        // 서버의 계정은 이미 없으므로 이 브라우저의 로그인 정보만 지움
        return supabaseClient.auth.signOut({ scope: 'local' }).then(function () {
          location.replace('index.html');
        });
      });
    }).catch(function (err) {
      btn.disabled = false;
      withdrawMsg.textContent = err.message;
    });
  });

  document.getElementById('logoutBtn').addEventListener('click', function () {
    supabaseClient.auth.signOut();
  });
})();
