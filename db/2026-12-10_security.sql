-- 2026-12-10: 보안 보강 (카드 주문 서버 차단, 주문 입력 길이 제한, 문의 도배 방지)
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- ※ 카드 결제를 다시 켤 때(토스 가맹 후): js/toss-config.js 의 CARD_ENABLED = true 와 함께
--    drop trigger if exists orders_block_card on public.orders;  를 실행

-- 1) 가맹 전까지 카드 주문 거절 (화면에서 숨겨도 서버에 직접 보내면 접수되고, 테스트 키로 '결제 완료'가 될 수 있었음)
create or replace function public.block_card_order()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payment_method = '카드' then
    raise exception '지금은 카드 결제를 사용할 수 없습니다. 무통장입금을 이용해 주세요.';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_block_card on public.orders;
create trigger orders_block_card
  before insert on public.orders
  for each row execute function public.block_card_order();

-- 2) 지나치게 긴 배송 정보 거절 (알림 메일·관리자 화면이 망가지지 않게)
create or replace function public.check_order_input()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if length(new.receiver_name) > 50 or length(new.receiver_phone) > 20 or length(new.zipcode) > 10
     or length(new.address) > 200 or length(new.address_detail) > 100 or length(new.depositor) > 50 then
    raise exception '입력한 내용이 너무 깁니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_check_input on public.orders;
create trigger orders_check_input
  before insert on public.orders
  for each row execute function public.check_order_input();

-- 3) 문의 도배 방지 (문의는 비회원도 보낼 수 있고 한 건마다 알림 메일이 감)
--    같은 이메일·연락처는 1시간에 5건, 전체는 1시간에 30건까지
create or replace function public.limit_inquiries()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.inquiries q
       where q.created_at > now() - interval '1 hour' and (q.email = new.email or q.phone = new.phone)) >= 5
     or (select count(*) from public.inquiries q where q.created_at > now() - interval '1 hour') >= 30 then
    raise exception '문의가 짧은 시간에 많이 접수되었습니다. 잠시 후 다시 시도하시거나 (051) 581-4303 으로 전화해 주세요.';
  end if;
  return new;
end;
$$;

drop trigger if exists inquiries_limit on public.inquiries;
create trigger inquiries_limit
  before insert on public.inquiries
  for each row execute function public.limit_inquiries();

-- 4) 확인용 (바꾸는 것 없음): 표마다 보안(RLS)이 켜져 있는지와 정책 목록. 실행 결과를 그대로 복사해 주세요
select c.relname as "표", c.relrowsecurity as "RLS",
       coalesce(string_agg(p.policyname || ' [' || p.cmd || ']', ', ' order by p.policyname), '(정책 없음)') as "정책"
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname
where c.relkind in ('r', 'v', 'm')
group by c.relname, c.relrowsecurity
order by c.relname;
