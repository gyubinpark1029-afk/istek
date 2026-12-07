// 토스페이먼츠 결제창에서 돌아오는 페이지: 결제 승인(Edge Function confirm-payment) 후 결과 표시
(function () {
  var q = new URLSearchParams(location.search);
  var paymentKey = q.get('paymentKey');
  var orderId = q.get('orderId');
  var amount = parseInt(q.get('amount'), 10);

  function show(id) {
    ['payWait', 'payDone', 'payError'].forEach(function (x) {
      document.getElementById(x).hidden = x !== id;
    });
  }
  function fail(text) {
    document.getElementById('payErrorMsg').textContent = text;
    show('payError');
  }

  if (!paymentKey || !orderId || !amount) return fail('잘못된 접근입니다.');
  if (!supabaseClient) return fail('서버 연결 준비 중입니다.');

  supabaseClient.auth.getSession().then(function (res) {
    if (!res.data.session) {
      return fail('로그인이 만료되었습니다. 다시 로그인한 뒤 주문내역을 확인해 주세요.');
    }
    return supabaseClient.functions.invoke('confirm-payment', {
      body: { paymentKey: paymentKey, orderId: orderId, amount: amount }
    }).then(function (r) {
      if (r.error) {
        // 서버가 보낸 오류 메시지 꺼내기
        var ctx = r.error.context;
        return (ctx && ctx.json ? ctx.json() : Promise.resolve({})).then(function (b) {
          fail(b.error || '결제 승인 중 문제가 발생했습니다.');
        }, function () { fail('결제 승인 중 문제가 발생했습니다.'); });
      }

      // 결제 완료: 주문한 상품을 장바구니에서 빼기
      try {
        var p = JSON.parse(localStorage.getItem('istek-pending-pay'));
        if (p && p.orderNo === orderId && Array.isArray(p.ids)) Cart.remove(p.ids);
        localStorage.removeItem('istek-pending-pay');
        sessionStorage.removeItem('istek-checkout');
      } catch (e) {}

      document.getElementById('doneNo').textContent = orderId;
      document.getElementById('doneTotal').textContent = amount.toLocaleString('ko-KR') + '원';
      show('payDone');
    });
  }).catch(function () {
    fail('결제 확인 중 문제가 발생했습니다. 주문내역에서 상태를 확인해 주세요.');
  });
})();
