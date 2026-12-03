-- 2026-12-03: HUMAS 상품 33개에 HUMAS 전용 제품 종류 넣기 (humas.co.kr 제품소개와 같은 4개 분류)
--   이름은 js/products.js 의 BRAND_CATEGORIES.HUMAS 와 똑같아야 함
--   브랜드별 > HUMAS 목록에서 탭으로 보임 (전체 상품 목록의 istek 제품 종류 탭에는 나오지 않음)
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)

update public.products
set category = case
      when id like 'humas-tms-%'       then '수질TMS자동측정기'
      when id like 'humas-onlinetms-%' then '온라인 수질 분석제품'
      when id like 'humas-labtms-%'    then '실험실용 분석기'
      when id like 'humas-kit-%'       then '수질분석키트'
    end,
    subcategory = null
where brand = 'HUMAS' and id like 'humas-%';

-- 확인: 분류별 상품 수 (수질TMS자동측정기 5, 온라인 수질 분석제품 14, 실험실용 분석기 11, 수질분석키트 3)
select category, count(*) from public.products
where is_active and brand = 'HUMAS'
group by category order by min(sort_order);
