-- 2026-12-01: 전극 분류를 pH/ORP, DO, 전도도, Ion, 산업용, 해밀턴 아래로 다시 나눔
-- Supabase 대시보드 > SQL Editor 에 전부 붙여넣고 Run (여러 번 실행해도 안전)
-- 3단계 분류는 subcategory 에 '큰 종류 > 작은 종류' 로 저장 (사이트가 ' > ' 로 나눠서 보여 줌)

update public.products set subcategory = 'pH/ORP > pH' where category = '전극' and subcategory = 'pH';
update public.products set subcategory = 'pH/ORP > pH/온도' where category = '전극' and subcategory = 'pH/온도';
update public.products set subcategory = 'pH/ORP > 내불산(HF)' where category = '전극' and subcategory = '내불산(HF)';
update public.products set subcategory = 'pH/ORP > 마이크로(Micro)' where category = '전극' and subcategory = '마이크로(Micro)';
update public.products set subcategory = 'pH/ORP > 스피어(SpearTip)/플랫(Flat)' where category = '전극' and subcategory = '스피어/플랫';
update public.products set subcategory = 'pH/ORP > ORP' where category = '전극' and subcategory = 'ORP';
update public.products set subcategory = 'pH/ORP > 모노/레퍼런스' where category = '전극' and subcategory = '모노/레퍼런스';
update public.products set subcategory = 'DO > 격막DO(Polarography)' where category = '전극' and subcategory = '격막DO';
update public.products set subcategory = 'DO > 광학DO(Optical)' where category = '전극' and subcategory = '광학DO';
update public.products set subcategory = '전도도 > K=1 (일반용)' where category = '전극' and subcategory = '전도도 K=1 (일반용)';
update public.products set subcategory = '전도도 > K=0.1(순수용)' where category = '전극' and subcategory = '전도도 K=0.1 (순수용)';
update public.products set subcategory = '전도도 > K=0.01 (초순수용)' where category = '전극' and subcategory = '전도도 K=0.01 (초순수용)';
update public.products set subcategory = '전도도 > K=10 (해수.고농도용)' where category = '전극' and subcategory = '전도도 K=10 (해수·고농도용)';
update public.products set subcategory = '전도도 > 4-cell (K 시리즈용)' where category = '전극' and subcategory = '전도도 4-cell';
update public.products set subcategory = '산업용 > pH/ORP/온도' where category = '전극' and subcategory = '산업용 pH/ORP/온도';
update public.products set subcategory = '산업용 > DO' where category = '전극' and subcategory = '산업용 DO';
update public.products set subcategory = '산업용 > 전도도/염도/농도' where category = '전극' and subcategory = '산업용 전도도/염도/농도';
update public.products set subcategory = '산업용 > 탁도/SS/MLSS/클로로필/남조류' where category = '전극' and subcategory = '산업용 탁도/SS/MLSS/클로로필/남조류';
update public.products set subcategory = '산업용 > Ion' where category = '전극' and subcategory = '산업용 Ion';
update public.products set subcategory = '해밀턴 > pH/ORP' where category = '전극' and subcategory = '해밀턴 pH/ORP';
update public.products set subcategory = '해밀턴 > DO' where category = '전극' and subcategory = '해밀턴 DO';
update public.products set subcategory = '해밀턴 > 전도도' where category = '전극' and subcategory = '해밀턴 전도도';
update public.products set subcategory = '해밀턴 > Celldensity/CO2' where category = '전극' and subcategory = '해밀턴 Celldensity/CO2';
update public.products set subcategory = '해밀턴 > Acc' where category = '전극' and subcategory = '해밀턴 Acc';
