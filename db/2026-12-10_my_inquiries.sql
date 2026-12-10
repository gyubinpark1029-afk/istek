-- 2026-12-10: 내 문의 내역 (inquiries.html) + 관리자 문의 관리 (admin-inquiries.html)
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 순서: 1) 이 SQL 실행  2) 코드 푸시   (2026-12-07_admin.sql 이 먼저 실행돼 있어야 함)
-- 로그인한 상태에서 보낸 문의만 '내 문의 내역'에 보임 (비회원으로 보낸 문의는 관리자만 볼 수 있음)

grant select on public.inquiries to authenticated;

-- 회원은 본인 문의만 조회
drop policy if exists "회원은 본인 문의 조회" on public.inquiries;
create policy "회원은 본인 문의 조회"
  on public.inquiries for select
  to authenticated
  using (auth_id = auth.uid());

-- 관리자는 모든 문의 조회
drop policy if exists "관리자는 모든 문의 조회" on public.inquiries;
create policy "관리자는 모든 문의 조회"
  on public.inquiries for select
  to authenticated
  using (public.is_admin());

-- 관리자가 문의 처리 상태를 바꾸는 함수 (표를 직접 고치는 권한은 주지 않음)
create or replace function public.admin_set_inquiry_status(p_id bigint, p_status text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다.';
  end if;
  if p_status not in ('접수', '처리중', '답변완료') then
    raise exception '문의 상태가 올바르지 않습니다.';
  end if;
  update public.inquiries set status = p_status where id = p_id;
  if not found then
    raise exception '문의를 찾을 수 없습니다.';
  end if;
end;
$$;

revoke execute on function public.admin_set_inquiry_status(bigint, text) from public, anon;
grant execute on function public.admin_set_inquiry_status(bigint, text) to authenticated;
