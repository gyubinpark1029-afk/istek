-- 2026-12-10: 회원 탈퇴 (마이페이지)
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 순서: 1) 이 SQL 실행  2) 코드 푸시   (2026-12-07_admin.sql 이 먼저 실행돼 있어야 함)
-- 탈퇴하면: 로그인 계정과 회원 정보(users)는 삭제. 주문·문의 기록은 법정 보존 기간이 있어 남기고 계정 연결만 끊음

-- 1) 지금까지는 계정을 지우면 주문도 같이 지워졌음 → 주문은 남도록 변경 (전자상거래법: 계약·결제 기록 5년)
alter table public.orders alter column auth_id drop not null;
alter table public.orders drop constraint if exists orders_auth_id_fkey;
alter table public.orders add constraint orders_auth_id_fkey
  foreign key (auth_id) references auth.users (id) on delete set null;

-- 2) 본인 계정 탈퇴. 로그인한 본인 계정만 지울 수 있음
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.';
  end if;
  if public.is_admin() then
    raise exception '관리자 계정은 탈퇴할 수 없습니다.';
  end if;
  if exists (select 1 from public.orders o
              where o.auth_id = v_uid and o.status in ('결제대기', '입금전', '배송준비중', '배송중', '교환')) then
    raise exception '처리 중인 주문이 있어 탈퇴할 수 없습니다. 주문을 취소하시거나 배송이 끝난 뒤 다시 시도해 주세요.';
  end if;
  delete from auth.users where id = v_uid;  -- users 표의 회원 정보도 함께 삭제됨
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
