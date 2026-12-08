-- 2026-12-08: 관리자 상품 관리 (admin-products.html) — 가격·판매 상태·숨김 변경
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 순서: 1) 이 SQL 실행  2) 코드 푸시
-- 먼저 db/2026-12-07_admin.sql (is_admin 함수)이 실행돼 있어야 함
--
-- ※ 주의: 화면에서 상품을 고친 뒤에는 예전 상품 등록 SQL(db/*_products.sql)을 다시 실행하지 말 것
--         (가격·판매 상태가 등록 당시 값으로 되돌아감)

-- 1) 상품 전체 목록 (숨긴 상품 포함). 상품 조회 정책은 그대로 두므로 쇼핑몰 화면에는 영향 없음
create or replace function public.admin_list_products()
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다.';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', p.id, 'brand', p.brand, 'name', p.name, 'price', p.price,
             'sale_status', p.sale_status, 'is_active', p.is_active, 'image', p.image,
             'category', p.category, 'has_options', jsonb_typeof(p.options -> 'groups') = 'array'
           ) order by p.sort_order, p.id), '[]'::jsonb)
    from public.products p
  );
end;
$$;

revoke execute on function public.admin_list_products() from public, anon;
grant execute on function public.admin_list_products() to authenticated;

-- 2) 상품의 가격·판매 상태·표시 여부 변경
create or replace function public.admin_update_product(
  p_id          text,
  p_price       integer,
  p_sale_status text,
  p_is_active   boolean
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다.';
  end if;

  if p_price is null or p_price < 0 then
    raise exception '가격이 올바르지 않습니다.';
  end if;
  if p_sale_status is null or p_sale_status not in ('판매중', '품절', '가격문의') then
    raise exception '판매 상태가 올바르지 않습니다.';
  end if;
  if p_sale_status = '판매중' and p_price = 0 then
    raise exception '판매중 상품은 가격을 입력해 주세요.';
  end if;
  if p_is_active is null then
    raise exception '표시 여부가 올바르지 않습니다.';
  end if;

  update public.products
     set price = p_price, sale_status = p_sale_status, is_active = p_is_active
   where id = p_id;
  if not found then
    raise exception '상품을 찾을 수 없습니다.';
  end if;
end;
$$;

revoke execute on function public.admin_update_product(text, integer, text, boolean) from public, anon;
grant execute on function public.admin_update_product(text, integer, text, boolean) to authenticated;
