-- 2026-12-07: 결제를 끝내지 않은 '결제대기' 주문 자동 정리
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 카드 결제창을 닫거나 결제에 실패하면 주문이 '결제대기'로 남음 → 3시간이 지나면 '취소'로 바꿈
-- (결제 승인은 '결제대기' 주문에만 되므로, 취소된 주문은 나중에 결제되지 않음. 돈이 빠져나가지 않음)
-- 취소 기준 시간을 바꾸려면 아래 interval '3 hours' 를 고친 뒤 다시 Run

-- 1) 오래된 '결제대기' 주문을 '취소'로 바꾸는 함수 (사이트에서는 못 부름, 정해진 시각에 자동 실행만)
create or replace function public.cancel_stale_pending_orders()
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.orders
     set status = '취소'
   where status = '결제대기'
     and created_at < now() - interval '3 hours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.cancel_stale_pending_orders() from public, anon, authenticated;

-- 2) 10분마다 자동 실행 (pg_cron). 이미 등록돼 있으면 지우고 다시 등록
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'cancel-stale-pending-orders') then
    perform cron.unschedule('cancel-stale-pending-orders');
  end if;
  perform cron.schedule('cancel-stale-pending-orders', '*/10 * * * *',
                        'select public.cancel_stale_pending_orders()');
end;
$$;

-- 확인용: 등록된 자동 실행 목록 보기 (select * from cron.job;)
-- 지금 바로 한 번 정리해 보려면: select public.cancel_stale_pending_orders();
