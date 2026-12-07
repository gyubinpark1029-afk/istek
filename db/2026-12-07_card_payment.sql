-- 2026-12-07: 카드 등 온라인결제(토스페이먼츠) 추가
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- ※ 사이트 코드(checkout.js)가 place_order 의 p_payment_method 를 보내므로, 이 SQL을 먼저 실행한 뒤 코드를 푸시할 것
-- 순서: 1) 이 SQL 실행  2) Edge Function confirm-payment 배포  3) 시크릿 TOSS_SECRET_KEY 등록  4) 코드 푸시

-- 1) '결제대기': 카드 등 온라인결제를 시작했지만 아직 결제가 끝나지 않은 주문
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('결제대기', '입금전', '배송준비중', '배송중', '배송완료', '취소', '교환', '반품'));
alter table public.orders add column if not exists payment_key text;         -- 토스페이먼츠 결제 키 (환불·조회용)
alter table public.orders add column if not exists paid_at     timestamptz;  -- 결제 완료 시각

-- 2) 결제 승인이 끝난 주문을 '배송준비중'으로 바꿈. 사이트(회원)는 못 부르고, 결제 승인 서버 함수(Edge Function)만 호출
create or replace function public.mark_order_paid(p_order_no text, p_payment_key text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.orders
     set status = '배송준비중', payment_key = p_payment_key, paid_at = now()
   where order_no = p_order_no and status = '결제대기';
  if not found then
    raise exception '결제 대기 중인 주문이 아닙니다.';
  end if;
end;
$$;

revoke execute on function public.mark_order_paid(text, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(text, text) to service_role;

-- 3) 주문 함수 교체: 결제 방법(p_payment_method: '무통장입금' 또는 '카드') 추가. 구성(옵션) 처리는 2026-12-03 버전 그대로
-- 먼저 예전(결제방법 없는) 버전 삭제 (남겨 두면 같은 이름 함수 2개가 되어 호출이 모호해짐)
drop function if exists public.place_order(jsonb, text, text, text, text, text, text, text);

create or replace function public.place_order(
  p_items          jsonb,
  p_receiver_name  text,
  p_receiver_phone text,
  p_zipcode        text,
  p_address        text,
  p_address_detail text,
  p_memo           text,
  p_depositor      text,
  p_payment_method text default '무통장입금'  -- '무통장입금' 또는 '카드'(토스페이먼츠 온라인결제)
)
returns text  -- 주문번호
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_item   jsonb;
  v_items  jsonb := '[]'::jsonb;
  v_total  bigint := 0;
  v_name   text;
  v_price  integer;
  v_image  text;
  v_groups jsonb;
  v_combos jsonb;
  v_req    jsonb;
  v_combo  boolean;
  v_opts   jsonb;
  v_group  jsonb;
  v_val    jsonb;
  v_pick   text;
  v_add    bigint;
  v_text   text;
  v_unit   bigint;
  v_qty    integer;
  v_id     bigint;
  v_no     text;
  i        integer;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception '주문할 상품이 올바르지 않습니다.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception '주문할 상품이 올바르지 않습니다.';
    end if;
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception '주문할 상품이 올바르지 않습니다.';
    end if;

    -- 판매 중인 상품의 현재 가격·구성으로 계산 (주문내역에는 주문한 때의 이름·구성·가격이 그대로 남음)
    select p.name, p.price, p.image, p.options -> 'groups', p.options -> 'combos'
      into v_name, v_price, v_image, v_groups, v_combos
    from public.products p
    where p.id = v_item ->> 'id' and p.is_active and p.sale_status = '판매중';
    if not found then
      raise exception '판매하지 않는 상품이 포함되어 있습니다. 장바구니를 확인해 주세요.';
    end if;
    if jsonb_typeof(v_groups) is distinct from 'array' then
      v_groups := '[]'::jsonb;
    end if;
    if jsonb_typeof(v_combos) is distinct from 'array' then
      v_combos := '[]'::jsonb;
    end if;
    v_req := '[]'::jsonb;  -- 조합형: 고른 필수 옵션 값들

    v_opts := coalesce(v_item -> 'opts', '[]'::jsonb);
    if jsonb_typeof(v_opts) = 'null' then
      v_opts := '[]'::jsonb;
    end if;
    if jsonb_typeof(v_opts) is distinct from 'array' or jsonb_array_length(v_opts) > jsonb_array_length(v_groups) then
      raise exception '상품 구성이 올바르지 않습니다. 장바구니를 확인해 주세요.';
    end if;

    v_add := 0;
    v_text := '';
    for i in 0 .. jsonb_array_length(v_groups) - 1 loop
      v_group := v_groups -> i;
      v_pick := v_opts ->> i;  -- 고르지 않았으면 null
      if v_pick is null or v_pick = '' then
        if coalesce((v_group ->> 'required')::boolean, false) then
          raise exception '% 상품의 구성(%)을 선택해 주세요.', v_name, v_group ->> 'name';
        end if;
        continue;
      end if;

      -- 조합형의 필수 옵션은 조합표로 확인 (가격도 조합표), 나머지는 선택지마다 확인
      v_combo := jsonb_array_length(v_combos) > 0 and coalesce((v_group ->> 'required')::boolean, false);
      select value into v_val
      from jsonb_array_elements(v_group -> 'values')
      where value ->> 'name' = v_pick and (v_combo or not coalesce((value ->> 'soldout')::boolean, false))
      limit 1;
      if v_val is null then
        raise exception '% 상품의 구성이 바뀌었습니다. 장바구니에서 다시 담아 주세요.', v_name;
      end if;

      if v_combo then
        v_req := v_req || to_jsonb(v_pick);
      else
        v_add := v_add + coalesce((v_val ->> 'add')::bigint, 0);
      end if;
      v_text := v_text || case when v_text = '' then '' else ' / ' end || (v_group ->> 'name') || ': ' || v_pick;
      v_val := null;
    end loop;

    if jsonb_array_length(v_combos) > 0 then
      select value into v_val
      from jsonb_array_elements(v_combos)
      where value -> 'opts' = v_req and not coalesce((value ->> 'soldout')::boolean, false)
      limit 1;
      if v_val is null then
        raise exception '% 상품의 구성이 바뀌었습니다. 장바구니에서 다시 담아 주세요.', v_name;
      end if;
      v_add := v_add + coalesce((v_val ->> 'add')::bigint, 0);
      v_val := null;
    end if;

    v_unit := v_price::bigint + v_add;
    if v_unit < 0 then
      raise exception '상품 가격이 올바르지 않습니다.';
    end if;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', v_item ->> 'id', 'name', v_name, 'options', nullif(v_text, ''),
      'price', v_unit, 'qty', v_qty, 'image', v_image));
    v_total := v_total + v_unit * v_qty;
  end loop;

  if coalesce(trim(p_receiver_name), '') = '' or coalesce(trim(p_receiver_phone), '') = ''
     or coalesce(trim(p_address), '') = '' then
    raise exception '배송 정보를 모두 입력해 주세요.';
  end if;

  if p_payment_method not in ('무통장입금', '카드') then
    raise exception '결제 방법이 올바르지 않습니다.';
  end if;
  if p_payment_method = '무통장입금' and coalesce(trim(p_depositor), '') = '' then
    raise exception '입금자명을 입력해 주세요.';
  end if;

  insert into public.orders (order_no, auth_id, items, total_price, status, payment_method,
                             receiver_name, receiver_phone, zipcode, address, address_detail, memo, depositor)
  values (gen_random_uuid()::text, v_uid, v_items, v_total,
          case when p_payment_method = '카드' then '결제대기' else '입금전' end, p_payment_method,
          trim(p_receiver_name), trim(p_receiver_phone), p_zipcode, trim(p_address),
          nullif(trim(p_address_detail), ''), nullif(left(trim(p_memo), 200), ''), nullif(trim(p_depositor), ''))
  returning id into v_id;

  -- 주문번호: 한국 날짜 + 주문 번호 7자리 (예: 20261125-0000012)
  v_no := to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDD') || '-' || lpad(v_id::text, 7, '0');
  update public.orders set order_no = v_no where id = v_id;
  return v_no;
end;
$$;

revoke execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text) to authenticated;
