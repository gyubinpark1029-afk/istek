-- 2026-12-08: 배송비 (상품 금액 10만 원 미만 4,000원, 10만 원 이상 무료, 제주·도서지역은 5,000원 추가)
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 순서: 1) 이 SQL 실행  2) 코드 푸시
-- 주문이 저장될 때 total_price(상품 금액 합)에 배송비를 더함. 배송비 = total_price - 상품 금액 합
-- 금액·지역을 바꾸려면 여기와 js/cart.js 의 FREE_SHIPPING_MIN, SHIPPING_FEE, ISLAND_FEE, ISLAND_ZIPS 를 같이 고칠 것
-- 제주·도서지역 우편번호는 imweb "제주도 및 도서산간 지역 기준표" 기준

create or replace function public.add_shipping_fee()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_fee integer := 0;
begin
  if new.total_price < 100000 then
    v_fee := 4000;
  end if;
  -- 제주·도서지역 추가 (무료배송 주문에도 붙음)
  if new.zipcode ~ '^[0-9]{5}$' then
    if new.zipcode::integer <@ '{
      [15654,15654],[23008,23010],[23100,23116],[23124,23136],[32133,32133],[33411,33411],
      [40200,40240],[52570,52571],[53031,53033],[53088,53104],[54000,54000],[56347,56349],
      [57068,57069],[58760,58761],[58800,58804],[58809,58810],[58816,58818],[58826,58826],
      [58832,58832],[58839,58841],[58843,58866],[58953,58958],[59102,59103],[59127,59127],
      [59137,59145],[59149,59170],[59421,59421],[59531,59531],[59551,59551],[59563,59563],
      [59568,59568],[59650,59650],[59766,59766],[59781,59790],[63000,63644]
    }'::int4multirange then
      v_fee := v_fee + 5000;
    end if;
  end if;
  new.total_price := new.total_price + v_fee;
  return new;
end;
$$;

drop trigger if exists orders_add_shipping_fee on public.orders;
create trigger orders_add_shipping_fee
  before insert on public.orders
  for each row execute function public.add_shipping_fee();
