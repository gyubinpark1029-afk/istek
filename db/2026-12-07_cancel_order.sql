-- 2026-12-07: 주문 취소·환불 (주문내역의 "주문 취소" 버튼)
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 순서: 1) 이 SQL 실행  2) Edge Function cancel-payment 배포  3) 코드 푸시
--   - '결제대기'·'입금전' 주문: 회원이 바로 취소 (cancel_my_order) — 환불할 결제가 없음
--   - 카드 결제된 '배송준비중' 주문: Edge Function cancel-payment 가 토스페이먼츠에 전액 취소를 요청한 뒤 mark_order_cancelled 로 '취소' 처리
--   - 배송이 시작된 주문(배송중 이후)은 사이트에서 취소할 수 없음

alter table public.orders add column if not exists cancelled_at timestamptz;  -- 취소 시각

-- 1) 회원이 자기 주문 취소: 결제가 끝나지 않은 주문('결제대기', '입금전')만
create or replace function public.cancel_my_order(p_order_no text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;

  update public.orders
     set status = '취소', cancelled_at = now()
   where order_no = p_order_no and auth_id = auth.uid() and status in ('결제대기', '입금전');
  if not found then
    raise exception '취소할 수 없는 주문입니다.';
  end if;
end;
$$;

revoke execute on function public.cancel_my_order(text) from public, anon;
grant execute on function public.cancel_my_order(text) to authenticated;

-- 2) 카드 환불이 끝난 주문을 '취소'로 바꿈: 사이트(회원)는 못 부르고, Edge Function(cancel-payment)만 호출
create or replace function public.mark_order_cancelled(p_order_no text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.orders
     set status = '취소', cancelled_at = now()
   where order_no = p_order_no and status = '배송준비중' and payment_key is not null;
  if not found then
    raise exception '취소할 수 없는 주문입니다.';
  end if;
end;
$$;

revoke execute on function public.mark_order_cancelled(text) from public, anon, authenticated;
grant execute on function public.mark_order_cancelled(text) to service_role;

-- 3) 취소 함수(Edge Function)가 서버 권한으로 주문의 결제 키를 읽을 수 있게 함 (사이트의 회원·손님에게는 주는 권한이 아님)
grant select on public.orders to service_role;
