-- 2026-12-07: 관리자 페이지 (admin.html) — 주문 조회·상태 변경·환불
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 순서: 1) 이 SQL 실행  2) 맨 아래 "관리자 등록"의 이메일을 내 이메일로 바꿔 한 번 더 실행
--       3) Edge Function cancel-payment 를 새 코드로 다시 Deploy  4) 코드 푸시
-- 관리자는 admins 표에 등록된 회원뿐. 관리자 등록·삭제는 대시보드 SQL Editor 에서만 가능 (사이트에서는 못 건드림)

-- 1) 관리자 명단
create table if not exists public.admins (
  auth_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 정책을 하나도 만들지 않으므로 사이트(anon, authenticated)에서는 이 표를 직접 읽고 쓸 수 없음
alter table public.admins enable row level security;

-- 지금 로그인한 회원이 관리자인지 (사이트와 다른 정책·함수가 사용)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.auth_id = auth.uid());
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 2) 관리자는 모든 주문·회원 정보를 볼 수 있음 (일반 회원은 기존대로 본인 것만)
drop policy if exists "관리자는 모든 주문 조회" on public.orders;
create policy "관리자는 모든 주문 조회"
  on public.orders for select
  to authenticated
  using (public.is_admin());

drop policy if exists "관리자는 모든 회원 조회" on public.users;
create policy "관리자는 모든 회원 조회"
  on public.users for select
  to authenticated
  using (public.is_admin());

-- 3) 관리자가 주문 상태를 바꾸는 함수
--    - 결제대기 주문은 결제가 끝나야 바뀌므로 '취소' 말고는 바꿀 수 없음
--    - 카드 결제가 끝난 주문의 '취소'는 환불이 필요하므로 이 함수가 아니라 Edge Function(cancel-payment)으로만 가능
--    - 카드 주문을 '입금전'으로 되돌릴 수 없음
create or replace function public.admin_set_order_status(p_order_no text, p_status text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다.';
  end if;

  if p_status not in ('입금전', '배송준비중', '배송중', '배송완료', '취소', '교환', '반품') then
    raise exception '주문 상태가 올바르지 않습니다.';
  end if;

  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found then
    raise exception '주문을 찾을 수 없습니다.';
  end if;

  if v_order.status = p_status then
    return;
  end if;
  if v_order.status = '취소' then
    raise exception '취소된 주문은 상태를 바꿀 수 없습니다.';
  end if;
  if v_order.status = '결제대기' and p_status <> '취소' then
    raise exception '결제가 끝나지 않은 주문입니다. 결제가 완료되면 자동으로 바뀝니다.';
  end if;
  if p_status = '취소' and v_order.payment_key is not null then
    raise exception '카드 결제된 주문은 "환불" 버튼으로 취소해 주세요.';
  end if;
  if p_status = '입금전' and v_order.payment_method = '카드' then
    raise exception '카드 주문은 입금전으로 되돌릴 수 없습니다.';
  end if;

  update public.orders
     set status       = p_status,
         paid_at      = case when p_status = '배송준비중' then coalesce(paid_at, now()) else paid_at end,  -- 입금 확인 시각
         cancelled_at = case when p_status = '취소' then now() else cancelled_at end
   where id = v_order.id;
end;
$$;

revoke execute on function public.admin_set_order_status(text, text) from public, anon;
grant execute on function public.admin_set_order_status(text, text) to authenticated;

-- 4) 카드 환불이 끝난 주문을 '취소'로 바꿈 (cancel-payment 가 호출): 관리자는 배송이 시작된 주문도 환불할 수 있으므로 상태 범위를 넓힘
create or replace function public.mark_order_cancelled(p_order_no text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.orders
     set status = '취소', cancelled_at = now()
   where order_no = p_order_no
     and status in ('배송준비중', '배송중', '배송완료', '교환', '반품')
     and payment_key is not null;
  if not found then
    raise exception '취소할 수 없는 주문입니다.';
  end if;
end;
$$;

revoke execute on function public.mark_order_cancelled(text) from public, anon, authenticated;
grant execute on function public.mark_order_cancelled(text) to service_role;

-- 5) 관리자 등록: 아래 이메일을 내(관리자) 이메일로 바꿔서 이 부분만 실행. 그 이메일로 사이트에 가입·로그인한 계정이어야 함
-- insert into public.admins (auth_id)
-- select id from auth.users where email = '여기에-내-이메일'
-- on conflict do nothing;
