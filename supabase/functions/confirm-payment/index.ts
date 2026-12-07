// 토스페이먼츠 결제 승인 (Supabase Edge Function)
// 결제창에서 돌아온 뒤 payment-success.html 이 호출함.
// 1) 로그인한 회원의 주문인지, 결제 금액이 서버에 저장된 total_price 와 같은지 확인
// 2) 토스페이먼츠 승인 API 호출 (시크릿 키는 서버에만 있음)
// 3) 승인되면 주문을 '배송준비중'으로 변경
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const { paymentKey, orderId, amount } = await req.json();
    if (!paymentKey || !orderId || !Number.isInteger(amount)) {
      return reply({ error: '결제 정보가 올바르지 않습니다.' }, 400);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    // 회원 본인 권한으로 주문 조회 (RLS: 본인 주문만 보임)
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: order } = await userClient
      .from('orders').select('order_no, status, total_price').eq('order_no', orderId).maybeSingle();

    if (!order) return reply({ error: '주문을 찾을 수 없습니다.' }, 404);
    if (order.status !== '결제대기') return reply({ error: '결제 대기 중인 주문이 아닙니다.' }, 409);
    if (order.total_price !== amount) return reply({ error: '결제 금액이 주문 금액과 다릅니다.' }, 400);

    // 토스페이먼츠 승인
    const secret = Deno.env.get('TOSS_SECRET_KEY')!;
    const toss = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + btoa(secret + ':'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paymentKey, orderId, amount }),
    });
    const result = await toss.json();
    if (!toss.ok) return reply({ error: result.message ?? '결제 승인에 실패했습니다.' }, 400);

    // 주문 상태 변경 (서비스 권한)
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { error } = await admin.rpc('mark_order_paid', { p_order_no: orderId, p_payment_key: paymentKey });
    if (error) return reply({ error: '결제는 승인되었으나 주문 처리에 실패했습니다. 고객센터로 문의해 주세요. (' + orderId + ')' }, 500);

    return reply({ ok: true, orderNo: orderId, method: result.method, totalAmount: result.totalAmount });
  } catch (e) {
    return reply({ error: '결제 처리 중 문제가 발생했습니다.' }, 500);
  }
});
