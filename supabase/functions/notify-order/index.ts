// 주문이 접수·결제·취소되면 Supabase 데이터베이스 웹훅(orders 표의 Update)이 이 함수를 호출하고,
// 이 함수가 Resend(메일 발송 서비스)로 알림 메일을 보냄.
// 설정 방법은 supabase/README.md 참고.
//
// 필요한 비밀 값 (문의 알림과 같은 값을 함께 사용)
//   RESEND_API_KEY, NOTIFY_TO, WEBHOOK_SECRET, MAIL_FROM(선택)

const ADMIN_URL = 'https://gyubinpark1029-afk.github.io/istek/admin.html';

type Order = Record<string, unknown>;

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string
  ));

const won = (v: unknown) => Number(v ?? 0).toLocaleString('ko-KR') + '원';

// 어떤 알림을 보낼지 결정. 보낼 일이 아니면 null
function kindOf(now: Order, old: Order) {
  // 무통장입금 주문: place_order 가 임시 번호로 넣은 직후 진짜 주문번호로 고치는 때
  if (now.status === '입금전' && old.order_no !== now.order_no) {
    return { label: '새 주문 (입금 대기)', guide: '입금을 확인한 뒤 관리자 페이지에서 입금확인을 해 주세요.' };
  }
  // 카드 주문: 결제 승인이 끝난 때 (결제창만 열고 나간 주문은 알리지 않음)
  if (old.status === '결제대기' && now.status === '배송준비중') {
    return { label: '새 주문 (카드 결제 완료)', guide: '결제가 끝난 주문입니다. 배송을 준비해 주세요.' };
  }
  // 접수됐던 주문의 취소 (결제대기 자동 정리는 알리지 않음)
  if (now.status === '취소' && old.status !== '취소' && old.status !== '결제대기') {
    return { label: '주문 취소', guide: '취소된 주문입니다. 발송하지 않도록 확인해 주세요.' };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  // 웹훅 이외의 요청은 거절
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const to = (Deno.env.get('NOTIFY_TO') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!apiKey || to.length === 0) {
    return new Response('메일 설정(RESEND_API_KEY, NOTIFY_TO)이 없습니다.', { status: 500 });
  }

  let payload: { type?: string; record?: Order; old_record?: Order };
  try {
    payload = await req.json();
  } catch {
    return new Response('Bad Request', { status: 400 });
  }
  if (payload.type !== 'UPDATE' || !payload.record || !payload.old_record) {
    return new Response(`ignored type=${payload.type}`, { status: 200 });
  }

  const o = payload.record;
  const kind = kindOf(o, payload.old_record);
  // 건너뛴 이유는 응답에 남김 (net._http_response 에서 확인). 개인정보는 넣지 않음
  if (!kind) {
    const old = payload.old_record;
    return new Response(`ignored ${old.status}>${o.status} ${o.order_no} 번호변경=${old.order_no !== o.order_no}`, { status: 200 });
  }

  const cell = 'padding:8px 12px;border:1px solid #ddd';
  const row = (label: string, value: unknown) =>
    `<tr><th style="${cell};background:#f6f6f6;text-align:left;white-space:nowrap">${label}</th>` +
    `<td style="${cell}">${esc(value) || '-'}</td></tr>`;

  const items = (Array.isArray(o.items) ? o.items : []) as Order[];
  const itemRows = items.map((it) =>
    `<tr><td style="${cell}">${esc(it.name)}` +
    (it.options ? `<br><span style="color:#777;font-size:12px">${esc(it.options)}</span>` : '') +
    `</td><td style="${cell};text-align:center;white-space:nowrap">${esc(it.qty)}개</td>` +
    `<td style="${cell};text-align:right;white-space:nowrap">${won(Number(it.price) * Number(it.qty))}</td></tr>`
  ).join('');

  // 배송비 = 총 결제금액 - 상품 금액 합
  const shipping = Number(o.total_price) - items.reduce((s, it) => s + Number(it.price) * Number(it.qty), 0);

  const html =
    `<div style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#222">` +
    `<p><strong>${kind.label}</strong><br>${kind.guide}</p>` +
    `<table style="border-collapse:collapse;width:100%;max-width:640px">` +
    row('주문번호', o.order_no) + row('결제 방법', o.payment_method) + row('결제 금액', won(o.total_price)) + row('배송비 (포함)', won(shipping)) +
    row('입금자명', o.depositor) + row('받는 분', o.receiver_name) + row('연락처', o.receiver_phone) +
    row('주소', [o.zipcode ? `(${o.zipcode})` : '', o.address, o.address_detail].filter(Boolean).join(' ')) +
    row('배송 메모', o.memo) +
    `</table>` +
    `<table style="border-collapse:collapse;width:100%;max-width:640px;margin-top:16px">${itemRows}</table>` +
    `<p style="margin-top:16px"><a href="${ADMIN_URL}">관리자 페이지에서 확인하기</a></p>` +
    `</div>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('MAIL_FROM') ?? 'istek 주문 <onboarding@resend.dev>',
      to,
      subject: `[istek] ${kind.label} ${String(o.order_no ?? '')} - ${won(o.total_price)}`,
      html,
    }),
  });

  if (!res.ok) {
    console.error('메일 발송 실패', res.status, await res.text());
    return new Response('메일 발송 실패', { status: 502 });
  }
  return new Response('ok', { status: 200 });
});
