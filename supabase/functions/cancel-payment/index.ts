// 카드 결제 주문 취소(전액 환불) (Supabase Edge Function)
// 주문내역의 "주문 취소" 버튼이 호출함.
// 1) 로그인한 회원 본인의 주문인지, 카드 결제 후 '배송준비중' 상태인지 확인
// 2) 토스페이먼츠 결제 취소 API 호출 (시크릿 키는 서버에만 있음)
// 3) 취소되면 주문을 '취소'로 변경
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
    const { orderNo } = await req.json();
    if (!orderNo || typeof orderNo !== 'string') {
      return reply({ error: '주문 정보가 올바르지 않습니다.' }, 400);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    // 회원 본인 권한으로 주문 조회 (RLS: 본인 주문만 보임)
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: mine } = await userClient
      .from('orders').select('order_no').eq('order_no', orderNo).maybeSingle();
    if (!mine) return reply({ error: '주문을 찾을 수 없습니다.' }, 404);

    // 관리자(admins 명단)는 배송이 시작된 주문도 환불할 수 있음. 일반 회원은 '배송준비중'만
    const { data: isAdmin } = await userClient.rpc('is_admin');
    const allowed = isAdmin
      ? ['배송준비중', '배송중', '배송완료', '교환', '반품']
      : ['배송준비중'];

    // 결제 키는 서버 권한으로 읽음
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: order, error: readError } = await admin
      .from('orders').select('status, payment_method, payment_key').eq('order_no', orderNo).maybeSingle();
    if (readError) {
      console.error('주문 결제 정보 조회 실패:', readError.message);
      return reply({ error: '주문의 결제 정보를 읽지 못했습니다. (' + readError.message + ')' }, 500);
    }
    if (!order) return reply({ error: '주문을 찾을 수 없습니다.' }, 404);
    if (!allowed.includes(order.status) || order.payment_method !== '카드' || !order.payment_key) {
      return reply({ error: '사이트에서 취소할 수 없는 주문입니다. 고객센터로 문의해 주세요.' }, 409);
    }

    // 토스페이먼츠 결제 취소 (금액을 보내지 않으면 전액 취소). 같은 주문을 여러 번 눌러도 한 번만 처리되도록 Idempotency-Key 사용
    const secret = Deno.env.get('TOSS_SECRET_KEY')!;
    const toss = await fetch(
      'https://api.tosspayments.com/v1/payments/' + encodeURIComponent(order.payment_key) + '/cancel',
      {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + btoa(secret + ':'),
          'Content-Type': 'application/json',
          'Idempotency-Key': 'cancel-' + orderNo,
        },
        body: JSON.stringify({ cancelReason: '고객 요청 주문 취소' }),
      },
    );
    const result = await toss.json();
    // 이미 취소된 결제(ALREADY_CANCELED_PAYMENT)는 주문 상태만 맞추면 되므로 통과
    if (!toss.ok && result.code !== 'ALREADY_CANCELED_PAYMENT') {
      return reply({ error: result.message ?? '결제 취소에 실패했습니다.' }, 400);
    }

    const { error } = await admin.rpc('mark_order_cancelled', { p_order_no: orderNo });
    if (error) {
      return reply({ error: '결제는 취소(환불)되었으나 주문 상태 변경에 실패했습니다. 고객센터로 문의해 주세요. (' + orderNo + ')' }, 500);
    }

    return reply({ ok: true, orderNo });
  } catch (e) {
    return reply({ error: '주문 취소 중 문제가 발생했습니다.' }, 500);
  }
});
