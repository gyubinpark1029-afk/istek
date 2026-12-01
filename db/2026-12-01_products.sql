-- 2026-12-01: 제품 종류·판매 상태 추가 + istek.co.kr 상품 213개 등록
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 전부 붙여넣고 Run (여러 번 실행해도 안전)

-- 1) 상품 표에 판매 상태·제품 종류 칸 추가
alter table public.products add column if not exists sale_status text not null default '판매중';
alter table public.products drop constraint if exists products_sale_status_check;
alter table public.products add constraint products_sale_status_check check (sale_status in ('판매중', '품절', '가격문의'));
alter table public.products add column if not exists category text;
alter table public.products add column if not exists subcategory text;

-- 2) 주문은 '판매중' 상품만 가능하도록 주문 함수 교체
create or replace function public.place_order(
  p_items          jsonb,   -- [{"id": "istek-1", "qty": 1}]
  p_receiver_name  text,
  p_receiver_phone text,
  p_zipcode        text,
  p_address        text,
  p_address_detail text,
  p_memo           text,
  p_depositor      text
)
returns text  -- 주문번호
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_item  jsonb;
  v_items jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_name  text;
  v_price integer;
  v_image text;
  v_qty   integer;
  v_id    bigint;
  v_no    text;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception '주문할 상품이 올바르지 않습니다.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception '주문할 상품이 올바르지 않습니다.';
    end if;

    -- 판매 중인 상품의 현재 가격으로 계산 (주문내역에는 주문한 때의 이름·가격이 그대로 남음)
    select p.name, p.price, p.image into v_name, v_price, v_image
    from public.products p
    where p.id = v_item ->> 'id' and p.is_active and p.sale_status = '판매중';
    if not found then
      raise exception '판매하지 않는 상품이 포함되어 있습니다. 장바구니를 확인해 주세요.';
    end if;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', v_item ->> 'id', 'name', v_name, 'price', v_price, 'qty', v_qty, 'image', v_image));
    v_total := v_total + v_price::bigint * v_qty;
  end loop;

  if coalesce(trim(p_receiver_name), '') = '' or coalesce(trim(p_receiver_phone), '') = ''
     or coalesce(trim(p_address), '') = '' or coalesce(trim(p_depositor), '') = '' then
    raise exception '배송 정보를 모두 입력해 주세요.';
  end if;

  insert into public.orders (order_no, auth_id, items, total_price,
                             receiver_name, receiver_phone, zipcode, address, address_detail, memo, depositor)
  values (gen_random_uuid()::text, v_uid, v_items, v_total,
          trim(p_receiver_name), trim(p_receiver_phone), p_zipcode, trim(p_address),
          nullif(trim(p_address_detail), ''), nullif(left(trim(p_memo), 200), ''), trim(p_depositor))
  returning id into v_id;

  -- 주문번호: 한국 날짜 + 주문 번호 7자리 (예: 20261125-0000012)
  v_no := to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDD') || '-' || lpad(v_id::text, 7, '0');
  update public.orders set order_no = v_no where id = v_id;
  return v_no;
end;
$$;

-- 3) 상품 등록 (같은 번호가 있으면 내용을 덮어씀)
insert into public.products (id, brand, name, price, sale_status, category, subcategory, summary, image, sort_order) values
  ('istek-ph-20n', 'istek', 'pH-20N', 968000, '판매중', '휴대용 측정기', 'pH/ORP/Ion', '휴대용 pH/mV/ORP/온도 측정기 / 데이터 저장, 시간 날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/0d05b070acee5.jpg', 10),
  ('istek-p5', 'istek', 'pH-25N', 1265000, '판매중', '휴대용 측정기', 'pH/ORP/Ion', '휴대용 pH/mV/ORP/이온/온도 측정기 / 데이터 저장 가능, 시간 날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8b7004b665731.jpg', 20),
  ('istek-p31', 'istek', 'PH8500', 968000, '판매중', '휴대용 측정기', 'pH/ORP/Ion', '휴대용 pH/ORP/온도 측정기 (Apera) / 데이터 저장, PC다운, 시간,날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b6458f3c731e8.jpg', 30),
  ('istek-p30', 'istek', 'PH850', 726000, '판매중', '휴대용 측정기', 'pH/ORP/Ion', '휴대용 pH/ORP/온도 측정기 (Apera)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/49f8b387c43c4.jpg', 40),
  ('istek-p14', 'istek', 'P15', 627000, '판매중', '휴대용 측정기', 'pH/ORP/Ion', '휴대용 pH/온도 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/05f22f6138bb7.jpg', 50),
  ('istek-p18', 'istek', 'O15', 770000, '판매중', '휴대용 측정기', 'pH/ORP/Ion', '휴대용 ORP/온도 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3fb4481030a7b.jpg', 60),
  ('istek-p19', 'istek', 'DO-30N', 1265000, '판매중', '휴대용 측정기', 'DO', '휴대용 DO/O₂/Air 측정기 / 데이터 저장, 시간날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/83079ca940522.jpg', 70),
  ('istek-p23', 'istek', 'DO8500', 2200000, '판매중', '휴대용 측정기', 'DO', '휴대용 Optical DO/Salinity 측정기 (Apera) / 광학식 DO, 데이터 저장, 염도자동보상', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7e62ef85562de.jpg', 80),
  ('istek-p7', 'istek', 'DO850', 1980000, '판매중', '휴대용 측정기', 'DO', '휴대용 Optical DO 측정기 (Apera) / 광학식 DO', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9bb31afa4003b.jpg', 90),
  ('istek-p32', 'istek', 'SX816', 1265000, '판매중', '휴대용 측정기', 'DO', '휴대용 DO/Air 측정기 (Apera) / 경막식 DO', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/24e61f6331ec6.jpg', 100),
  ('istek-p24', 'istek', 'DO8500_Wine DO', 4180000, '판매중', '휴대용 측정기', 'DO', '휴대용 Wine DO (Optical) 측정기 / 와인 DO측정(광학식)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/a388074358f19.jpg', 110),
  ('istek-p20', 'istek', 'EC-40N', 1155000, '판매중', '휴대용 측정기', '전도도/염도', '휴대용 전도도/TDS/Salinity(염도) 측정기 / 데이터 저장, 시간날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/a225f2824974b.jpg', 120),
  ('istek-p8', 'istek', 'EC8500', 1155000, '판매중', '휴대용 측정기', '전도도/염도', '휴대용 전도도/TDS/염도 측정기 (Apera) / 데이터 저장, PC다운, 시간날짜', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d15bb287be53f.jpg', 130),
  ('istek-p161', 'istek', 'EC850', 725000, '판매중', '휴대용 측정기', '전도도/염도', '휴대용 전도도/TDS/염도 측정기 (Apera)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7d0033fa78f45.jpg', 140),
  ('istek-p330', 'istek', 'AM70-PD', 2420000, '판매중', '휴대용 측정기', '전도도/염도', '휴대용 전도도/TDS/염도/저항 측정기 (Apera) / 데이터 저장, PC 다운, 시간날짜', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/371f2b6e38e1a.jpg', 150),
  ('istek-p3', 'istek', 'TN500', 1815000, '판매중', '휴대용 측정기', '탁도/SS/MLSS/잔류염소', '휴대용 탁도 측정기 (Apera)', 'https://cdn-optimized.imweb.me/upload/S20260310d25f73da233be/1ad0d7df91c7a.jpg', 160),
  ('istek-p27', 'istek', 'K300-RC', 715000, '판매중', '휴대용 측정기', '탁도/SS/MLSS/잔류염소', '휴대용 잔류염소 측정기 (Free/Total/Combined)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/5e527ff977fc7.jpg', 170),
  ('istek-p28', 'istek', 'Partech 750', 4400000, '판매중', '휴대용 측정기', '탁도/SS/MLSS/잔류염소', '휴대용 SS/MLSS/탁도/슬러지 블랭킷 측정기 (Partech)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7137026910b16.jpg', 180),
  ('istek-p6', 'istek', 'AM70', 3300000, '판매중', '휴대용 측정기', '멀티', '휴대용 Multi 측정기 (Apera) / pH/ORP, DO, 전도도/TDS/염도/저항, 온도 / 데이터 저장, PC 다운', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/42bb744ce1734.jpg', 190),
  ('istek-p29', 'istek', 'PC8500', 2200000, '판매중', '휴대용 측정기', '멀티', '휴대용 Multi 측정기 (Apera) / pH/ORP, 전도도/TDS/염도, 온도 / 데이터 저장, PC다운', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/ea3e83cfb3867.jpg', 200),
  ('istek-p10', 'istek', 'pH-200L', 968000, '판매중', '실험실용 측정기', 'pH/ORP/Ion', '실험실용 pH/mV/온도 측정기 / 데이터 저장, 시간날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/1bd1f96e9fd09.jpg', 210),
  ('istek-p16', 'istek', 'pH-220L', 1100000, '판매중', '실험실용 측정기', 'pH/ORP/Ion', '실험실용 pH/mV/ORP/온도 측정기 / 데이터 저장, 시간날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/dcb42bb663f81.jpg', 220),
  ('istek-p17', 'istek', 'pH-240L', 2640000, '판매중', '실험실용 측정기', 'pH/ORP/Ion', 'pH/mV/ORP/Ion/온도 측정기 / 데이터 저장, 시간날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3aba73730c57b.jpg', 230),
  ('istek-p15', 'istek', 'P25', 803000, '판매중', '실험실용 측정기', 'pH/ORP/Ion', 'pH/mV/온도 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8fd3c3edad89e.jpg', 240),
  ('istek-p21', 'istek', 'K9000-M(P)', 1760000, '판매중', '실험실용 측정기', 'pH/ORP/Ion', '실험실용 pH/ORP/이온/온도 측정기 / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7adc847ca5fbb.jpg', 250),
  ('istek-p22', 'istek', 'K9000-M(PP) (2 Channel)', 1980000, '판매중', '실험실용 측정기', 'pH/ORP/Ion', '실험실용 pH/ORP/이온/온도 측정기 (2채널) / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f337433e3cf2b.jpg', 260),
  ('istek-p70', 'istek', 'K9000-M(PPP) (3 Channel)', 2320000, '판매중', '실험실용 측정기', 'pH/ORP/Ion', '실험실용 pH/ORP/이온/온도 측정기 (3채널) / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/2cfb4f91c6e14.jpg', 270),
  ('istek-p33', 'istek', 'DO-300L', 1265000, '판매중', '실험실용 측정기', 'DO', '실험실용 DO/O₂/Air/온도 측정기 / 데이터 저장, 시간날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/56b8983cbe6d5.jpg', 280),
  ('istek-p34', 'istek', 'K9000-M(DO)', 1870000, '판매중', '실험실용 측정기', 'DO', '실험실용 DO/O₂/Air/온도 측정기 / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/cfaf119b0c99d.jpg', 290),
  ('istek-p36', 'istek', 'EC-400L', 1155000, '판매중', '실험실용 측정기', '전도도/염도/저항', '실험실용 전도도/TDS/염도/온도 측정기 / 데이터 저장, 시간날짜표시', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c5a18dddf629c.jpg', 300),
  ('istek-p35', 'istek', 'K4000-EC', 1760000, '판매중', '실험실용 측정기', '전도도/염도/저항', '실험실용 전도도/TDS/염도/저항/온도 측정기 / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/a02b0e1642bbe.jpg', 310),
  ('istek-p25', 'istek', 'K9000-M(PC) 1~2 Channel', 2860000, '판매중', '실험실용 측정기', '멀티', 'pH/ORP/이온, 전도도/TDS/염도/저항, 온도 / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3cdca35b24c91.jpg', 320),
  ('istek-p71', 'istek', 'K9000-M(PD) 1~2 Channel', 3080000, '판매중', '실험실용 측정기', '멀티', 'pH/ORP/이온, DO/O2/Air 온도 측정기 (2채널) / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/730bc035fa95b.jpg', 330),
  ('istek-p26', 'istek', 'K9000-M(PDC) 1~3 Channel', 3960000, '판매중', '실험실용 측정기', '멀티', 'pH/ORP/이온, 전도도/TDS/염도/저항, DO/O2/Air, 온도 측정기 (3채널) / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c4beaa4f7dfed.jpg', 340),
  ('istek-p13', 'istek', 'K9000-M (1~4 Channel)', 1650000, '판매중', '실험실용 측정기', '멀티', '주문제작형 4채널 멀티측정기 / pH/ORP/Ion/DO/전도도/염도/온도 / 실시간 데이터 전송, 엑셀 연동', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6e8f1a51831cc.jpg', 350),
  ('istek-p37', 'istek', 'HP960', 935000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'pH/ORP 온라인 측정기 / 4~20mA, RS485통신, 96x96', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/0cac6cdd4d060.jpg', 360),
  ('istek-p12', 'istek', 'HP2000', 990000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'pH/ORP 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e9406cab6e3ef.jpg', 370),
  ('istek-p59', 'istek', 'GC200 (pH)', 2200000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'Multi 온라인 측정기 (pH) / 아나로그센서 또는 디지털센서 사용가능, 4~20mA, RS485통신, 데이터저장, USB다운로드 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/59a0231047396.jpg', 380),
  ('istek-p165', 'istek', 'HI960', 1650000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'Ion 온라인 측정기 / Ion (NH4, NO3, CL, F, Ca ...), 4~20mA, RS485통신, 96x96', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/76f2d3611f442.jpg', 390),
  ('istek-p78', 'istek', 'HI5000', 1650000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'Ion 온라인 측정기 / Ion (NH4, NO3, CL, F, Ca ...), 4~20mA, RS485통신 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/60e17ab01b3c2.jpg', 400),
  ('istek-p164', 'istek', 'GC200 (Ion)', 8800000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'Multi 온라인 측정기 (Ion) / Ion(NH4, NO3, CL, F, Ca ...), 아나로그센서 또는 디지털센서 사용가능, 4~20mA, RS485통신, 데이터저장, USB다운로드 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b69a383e7f675.jpg', 410),
  ('istek-p428', 'istek', '침적형 홀더 Ø34, 1m or 2m', 88000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'Polypropylene Electrode Holder / 전극 탱크 고정 홀더 / 기본 12mm 외경 전극 연결 / 옵션 3/4" 나사탭 전극 연결', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/a15e3fd368369.jpg', 420),
  ('istek-p429', 'istek', '침적형 홀더 Ø48, 2m', 121000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', 'Polypropylene Electrode Holder / 전극 탱크 고정 홀더 / 기본 3/4" 나사탭 전극 소켓 / 옵션 MLSS, 탁도/SS 센서 소켓', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3eb525d238a4e.jpg', 430),
  ('istek-p431', 'istek', '후렌지', 330000, '판매중', '현장설치용 컨트롤러', 'pH/ORP/Ion', '후렌지', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/2b6e6cb01bade.jpg', 440),
  ('istek-p439', 'istek', '237395_OxyGold G', 16500000, '판매중', '현장설치용 컨트롤러', 'DO', 'Hamilton OxyGold G / 산업용 DO 전극 / 제약, 멸균 및 고온·고압 환경 사용 / 보일러수 측정용(1ppb~40ppm)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/a09b6340dd402.png', 450),
  ('istek-p147', 'istek', 'DO-209', 1100000, '판매중', '현장설치용 컨트롤러', 'DO', '산업용 DO 전극 (경막식) / 3/4" NPT, SUS316L body / 하수, 폐수, 양식장 적합 / HC3000, HC960, GC200용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6f52121b6e75f.png', 460),
  ('istek-p150', 'istek', 'DS-MD1900S (Digital)', 3300000, '판매중', '현장설치용 컨트롤러', 'DO', '산업용 Digital DO전극 (광학식) / 멤브레인 교체 필요 없음 / SUS316L 티타늄, RS485출력 / MOD3500, GC200용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/2a6e98aeac72d.jpg', 470),
  ('istek-p43', 'istek', 'HD960', 1210000, '판매중', '현장설치용 컨트롤러', 'DO', 'DO/Air Controller / DO/Air 온라인 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d6cc20b80ddf7.jpg', 480),
  ('istek-p60', 'istek', 'GC200 (DO)', 1980000, '판매중', '현장설치용 컨트롤러', 'DO', 'Multi Controller (DO) / 1~2채널 멀티 온라인 측정기 / 아나로그/디지털센서 사용가능 / 4~20mA, RS485통신, 데이터저장, USB다운로드 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/68bc4e093f78f.jpg', 490),
  ('istek-p42', 'istek', 'HD3000', 1320000, '판매중', '현장설치용 컨트롤러', 'DO', 'DO/Air Controller / DO/Air 온라인 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3aa74767e1aa4.jpg', 500),
  ('istek-p74', 'istek', 'MOD3500', 4400000, '판매중', '현장설치용 컨트롤러', 'DO', 'Optical DO Controller / 광학DO 온라인 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8c76929eed982.jpg', 510),
  ('istek-p332', 'istek', 'DO 멤브레인 kit_DO-209용', 495000, '판매중', '현장설치용 컨트롤러', 'DO', '#BDM01S / 폴라로그래픽 DO 멤브레인 kit / 현장설치형 전극 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/505f0cf40aa63.jpg', 520),
  ('istek-p202', 'istek', '10066566_VisiWater DO P Arc', 3300000, '판매중', '현장설치용 컨트롤러', 'DO', 'Hamilton VisiWater / 산업용 Optical DO 전극 / PEEK 재질, 긴수명, 추가하우징 불필요 / 펄프·제지·상하수도 처리 등', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e6ecc8685de9b.png', 530),
  ('istek-p39', 'istek', 'HC960', 1045000, '판매중', '현장설치용 컨트롤러', '전도도/염도/농도', 'Cond./Salinity Controller / 전도도/염도/TDS/저항 온라인 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/5bde0af9a28f8.jpg', 540),
  ('istek-p40', 'istek', 'HC4000', 1210000, '판매중', '현장설치용 컨트롤러', '전도도/염도/농도', 'Conductivity/Salinity Controller / 전도도/염도/TDS/저항 온라인 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/78aa94d8aaab2.jpg', 550),
  ('istek-p38', 'istek', 'MC960RS_Salinity(%)', 1210000, '판매중', '현장설치용 컨트롤러', '전도도/염도/농도', 'Cond./Salinity(%) Controller / 전도도/염도(%)/TDS/저항 온라인 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/18bef9c1fbace.jpg', 560),
  ('istek-p314', 'istek', 'MS4500DRS_디지털 농도계', 5500000, '판매중', '현장설치용 컨트롤러', '전도도/염도/농도', 'Conductivity / Concentration Controller / 디지털 전도도/화학물질농도 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b16d5649404b1.jpg', 570),
  ('istek-p41', 'istek', 'MS4500RS', 4730000, '판매중', '현장설치용 컨트롤러', '전도도/염도/농도', 'Conductivity / Concentration Controller / 전도도/화학물질농도 온라인 측정기', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e2e8b73f4fe53.jpg', 580),
  ('istek-p45', 'istek', 'HT9000', 1980000, '판매중', '현장설치용 컨트롤러', '탁도/SS/MLSS', 'Turbidity/SS/MLSS Controller / 탁도/SS/MLSS 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/79eef851e2a7d.jpg', 590),
  ('istek-p46', 'istek', 'MT9000', 4730000, '판매중', '현장설치용 컨트롤러', '탁도/SS/MLSS', 'Low Turbidity Controller / 저농도 탁도/SS/MLSS 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c827aec2322ce.jpg', 600),
  ('istek-p61', 'istek', 'GC200 (탁도)', 1980000, '판매중', '현장설치용 컨트롤러', '탁도/SS/MLSS', 'Multi Controller (Turbidity) / 2채널 멀티 온라인 측정기 / 4~20mA, RS485통신, 데이터저장, USB다운로드 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/000409167074e.jpg', 610),
  ('istek-p47', 'istek', 'MT9500', 1980000, '판매중', '현장설치용 컨트롤러', '탁도/SS/MLSS', 'Turbidity/SS/MLSS Controller / 탁도/SS/MLSS 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/84299f06c840c.jpg', 620),
  ('istek-p48', 'istek', 'MRC5000', 4730000, '판매중', '현장설치용 컨트롤러', '잔류염소/과산화수소/오존', 'Residual Chlorine Controller / 잔류염소 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/ad0845877bcb0.jpg', 630),
  ('istek-p50', 'istek', 'MHP5000 H2O2', 6050000, '판매중', '현장설치용 컨트롤러', '잔류염소/과산화수소/오존', 'Hydrogen peroxide Controller / 과산화수소 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/51a82e3d5d63a.jpg', 640),
  ('istek-p49', 'istek', 'MOZ5000', 6600000, '판매중', '현장설치용 컨트롤러', '잔류염소/과산화수소/오존', 'Ozone Controller / 오존 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d994cf0ec1d8a.jpg', 650),
  ('istek-p348', 'istek', 'GC200(Oil)', 0, '가격문의', '현장설치용 컨트롤러', '클로로필/남조류', 'Multi Controller (Oil) / 온라인 오일 측정기 / 4~20mA, RS485통신, 데이터저장, USB다운로드 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/48062cf4d4497.jpg', 660),
  ('istek-p52', 'istek', 'MC8000', 6600000, '판매중', '현장설치용 컨트롤러', '클로로필/남조류', 'Chlorophyll Controller / 클로로필 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b796680ab138e.jpg', 670),
  ('istek-p51', 'istek', 'MG8000', 6600000, '판매중', '현장설치용 컨트롤러', '클로로필/남조류', 'BGA(Blue Green Algae) Controller / 남조류 온라인 측정기 / 4~20mA, RS485통신, 144x144', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8b47ceff89ba3.jpg', 680),
  ('istek-p159', 'istek', 'DS-MCP20', 3960000, '판매중', '현장설치용 컨트롤러', '클로로필/남조류', 'Digital Chlorophyll / 산업용 디지털 클로로필 전극 / SUS316L 재질, RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e33340e22a4b3.jpg', 690),
  ('istek-p160', 'istek', 'DS-MBG20', 3960000, '판매중', '현장설치용 컨트롤러', '클로로필/남조류', 'Digital Blue Green Algae / 산업용 디지털 남조류 전극 / SUS316L 재질, RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6cad1443d6905.jpg', 700),
  ('istek-p54', 'istek', 'GC200', 3300000, '판매중', '현장설치용 컨트롤러', '멀티', '2채널 온라인 멀티 컨트롤러 / pH/ORP/광학DO/전도도/탁도/SS/MLSS/클로로필/남조류/잔류염소/이온 / 아나로그·디지털센서 사용가능 / 4~20mA, RS485통신, 데이터저장, USB다운로드 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/726e916f43998.jpg', 710),
  ('istek-p55', 'istek', 'MM7000', 2200000, '판매중', '현장설치용 컨트롤러', '멀티', '6채널 온라인 멀티 컨트롤러 / pH/ORP/광학DO/전도도/탁도/SS/MLSS/클로로필/남조류/잔류염소/이온 등 디지털센서 / 4~20mA, RS485통신, 데이터 저장, USB다운로드 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d0d95071c7687.jpg', 720),
  ('istek-p436', 'istek', 'DS-MCS1403, DS-MCS1405', 1430000, '판매중', '현장설치용 컨트롤러', '멀티', 'Digital 전도도 전극 (4Cell) / PPS재질, Titanium / 280mm, G1 Thread / 강, 호수, 하수, 공정 폐수, 해수 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c90a9d498d1a4.jpg', 730),
  ('istek-p153', 'istek', 'DS-MG13011', 1210000, '판매중', '현장설치용 컨트롤러', '멀티', '산업용 디지털 ORP 전극 / SUS316L티타늄 재질, RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/483e30e1b20fc.jpg', 740),
  ('istek-p152', 'istek', 'DS-MG1301T', 1320000, '판매중', '현장설치용 컨트롤러', '멀티', '산업용 디지털 pH 온도복합 전극 / SUS316L티타늄 재질, RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/54b2cec9ed634.jpg', 750),
  ('istek-p53', 'istek', '수질다항목측정기 BS-1020', 18000000, '판매중', '다항목 측정기', 'BS-1020', 'pH/ORP, 광학DO, 전도도/염도, 탁도, 수심, 온도 동시측정 및 동시표시 / 옵션 : 클로로필/NH4+/NO3-/K+/F- 등', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/fabc7399edb82.jpg', 760),
  ('istek-p162', 'istek', '수질다항목측정기 BS-1020(Chl)', 20000000, '판매중', '다항목 측정기', 'BS-1020', 'pH/ORP, 광학DO, 전도도/염도, 클로로필, 수심, 온도 동시측정 및 동시표시 / 옵션 : 탁도/NH4+/NO3-/K+/F- 등', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f779c937b0b13.jpg', 770),
  ('istek-p9', 'istek', '수질다항목측정기 MPX4 (pH/ORP/RDO/전도도/탁도)', 0, '가격문의', '다항목 측정기', 'MPX4', 'pH/ORP/RDO/전도도/탁도 측정 (옵션: 클로로필a/남조류/NH4+/NO3-/Cl- 등)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/992582ff861ad.jpg', 780),
  ('istek-p57', 'istek', '수질다항목측정기 Manta Plus', 0, '가격문의', '다항목 측정기', '만타', 'pH/ORP/광학DO/전도도/탁도/클로로필a/남조류/수심/로다민/이온/CDOM/FDOM/원유/정제유 등 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8f14dea84b791.jpg', 790),
  ('istek-p62', 'istek', '238-180', 473000, '판매중', '전극', 'pH/ORP > pH', 'Hamilton Liq-Glass pH, Glass body, 보증서 제공 / 물/해수/수영장/폐수 등 범용사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/da5b7e7cd18ee.jpg', 800),
  ('istek-p58', 'istek', 'V-7000', 253000, '판매중', '전극', 'pH/ORP > pH', 'pH, Epoxy body, Double Junction / 물/해수/수영장/폐수 등 범용사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/81316b34107b2.jpg', 810),
  ('istek-p170', 'istek', '238-403', 495000, '판매중', '전극', 'pH/ORP > pH', 'Hamilton Polilyte Lab pH, Glass body, 보증서 제공 / 물, 에멀젼, 잼, 비료, 효모발효', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f05b4a2de27c2.jpg', 820),
  ('istek-p191', 'istek', '238801_MecoTrode', 990000, '판매중', '전극', 'pH/ORP > pH', 'Hamilton MecoTrode / pH 전극 / 고온 고압용, 강산, 강염기 측정 적합, 물, 폐수, 산업 공정용 / 낮은 pH 값(pH < 2)에서도 매우 우수한 정밀도 제공', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/ad17d830ce24f.jpg', 830),
  ('istek-p189', 'istek', '238633-1213_EasyFerm Plus', 825000, '판매중', '전극', 'pH/ORP > pH', 'Hamilton EasyFerm Plus / pH, Glass body / 유기용매, 고온, 강산, 강염기 측정 / 12*120(225/325/425mm)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/04c78bdc5a6e1.jpg', 840),
  ('istek-p194', 'istek', '238480_FermoTrode', 0, '가격문의', '전극', 'pH/ORP > pH', 'Hamilton FermoTrode / 제약, 생명공학 적용 / 매우 긴 수명, 멸균 후 안정적인 교정 / 3개의 Coatramic 다이어프램이 단백질로 인한 막힘을 방지', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/43a3ee0eecaa7.png', 850),
  ('istek-p69', 'istek', '573V726R', 297000, '판매중', '전극', 'pH/ORP > pH', 'pH, Epoxy, Double Junction, Refillable / 물/해수/수영장/폐수 등 범용사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6069396c6564c.jpg', 860),
  ('istek-p64', 'istek', '238-160', 583000, '판매중', '전극', 'pH/ORP > pH', 'Hamilton Single Pore / pH, 약 이온성 에멀젼, 초순수, 효소 시료 / 케이블 분리형, 보증서 제공', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d8f147b4d896d.jpg', 870),
  ('istek-p63', 'istek', '238-060', 660000, '판매중', '전극', 'pH/ORP > pH', 'Hamilton FlushTrode / pH, 유기용매, 점성, 약 이온, 단백질 시료 / 케이블 분리형, 보증서 제공', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/56d741a80be24.jpg', 880),
  ('istek-p72', 'istek', '5733928 / 5733928R', 308000, '판매중', '전극', 'pH/ORP > pH', 'pH, Epoxy, Calomel / Photo Bath, Tris Buffer 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3f070cac47c61.jpg', 890),
  ('istek-p166', 'istek', '577V593A2', 374000, '판매중', '전극', 'pH/ORP > pH/온도', 'pH 온도 복합, Glass body / 12mm 온도복합 전극 / 물, 해수, 수영장, 폐수 등 범용 / pH-20N, pH-200L, K시리즈용 외', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f358d67c09ef0.jpg', 900),
  ('istek-p11', 'istek', '5733528AS', 363000, '판매중', '전극', 'pH/ORP > pH/온도', 'pH 온도복합, Epoxy body / 1m/3m cable / 일반 물, 해수, 수영장 등 범용 / pH-20N/pH-25N 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/da8f9ba8959e4.jpg', 910),
  ('istek-p432', 'istek', '201T_Apera 일반용', 330000, '판매중', '전극', 'pH/ORP > pH/온도', 'pH 온도복합 전극 / 12mm 온도복합 전극 / 물, 해수, 수영장, 폐수 등 범용 / PH850, PH8500, PC8500, AM70 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/adbf4e2b8f336.jpg', 920),
  ('istek-p230', 'istek', '238633-1211_EasyFerm Plus VP 120', 1100000, '판매중', '전극', 'pH/ORP > pH/온도', 'Hamilton EasyFerm Plus VP120 / pH, Glass body / 낮은 전도도 시료, 폐수, 양식업, 지하수 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e74e7302fd007.jpg', 930),
  ('istek-p229', 'istek', '238437_MecoTrode VP 120', 1100000, '판매중', '전극', 'pH/ORP > pH/온도', 'Hamilton MecoTrode / pH 온도복합(Pt100) 전극 / 고온 고압용, 강산·강염기 측정 적합 / 물, 폐수, 산업 공정용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d397407e4f1b0.jpg', 940),
  ('istek-p288', 'istek', '242428-3213_Polilyte Plus', 1200000, '판매중', '전극', 'pH/ORP > 내불산(HF)', 'Hamilton Polilyte Plus / pH, Glass body / 불산(HF) 함유 시료, 거꾸로 장착 가능 / 화학, 산업 폐수, 설탕, 발효 등', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/5100698e0fcb1.jpg', 950),
  ('istek-p287', 'istek', '238411_Polilyte Pro', 0, '가격문의', '전극', 'pH/ORP > 내불산(HF)', 'Hamilton Polilyte Pro / pH, Glass body / 폐수처리, 양식업, 지하수, 저전도도 수질용 / 거꾸로 장착 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c3d0a3618dce3.jpg', 960),
  ('istek-p438', 'istek', 'LabSen 831_HF', 374000, '판매중', '전극', 'pH/ORP > 내불산(HF)', 'LabSen 831 / HF 부식에 강한 유리 / 강산 및 불산 농도 1% 이하 시료 측정 적합', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/ac6a82931bfe9.jpg', 970),
  ('istek-p182', 'istek', 'LabSen 241-180_Micro', 561000, '품절', '전극', 'pH/ORP > 마이크로(Micro)', 'Micro pH 전극 / 극소량 pH 측정(≥50uL) / Φ3~4mm, NMR Tube 사용 / 12*180mm', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3e3ec66cde19b.jpg', 980),
  ('istek-p181', 'istek', 'LabSen 241-3S_Micro', 495000, '판매중', '전극', 'pH/ORP > 마이크로(Micro)', 'Micro pH 전극 / 극소량 pH 측정(≥30uL) / Φ3~4mm, NMR Tube 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d9b962cb6735e.jpg', 990),
  ('istek-p65', 'istek', '238-197_ Micro', 825000, '품절', '전극', 'pH/ORP > 마이크로(Micro)', 'Hamilton SpinTrode / Micro pH 전극 / NMR튜브 등 소량 샘플 측정용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b5864d6350162.jpg', 1000),
  ('istek-p179', 'istek', 'LabSen 251_Spear', 385000, '판매중', '전극', 'pH/ORP > 스피어(SpearTip)/플랫(Flat)', 'Spear pH 전극 / 치즈, 과일, 생선, 고기, 반죽 등 부드러운 고체 시료 측정용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d29105f18c2cd.jpg', 1010),
  ('istek-p180', 'istek', '238-060_Sleeve', 825000, '판매중', '전극', 'pH/ORP > 스피어(SpearTip)/플랫(Flat)', 'Hamilton FlushTrode / Sleeve pH 전극 / 점성, 약이온성(0.2μS/cm) 시료 / 화장품 등 단백질 포함 샘플 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/435dd8a052d08.jpg', 1020),
  ('istek-p178', 'istek', '5732511_Flat', 286000, '판매중', '전극', 'pH/ORP > 스피어(SpearTip)/플랫(Flat)', 'Flat pH 전극 / 치즈, 반죽, 고기, 피부 표면(종이, 가죽) 측정용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/2f646e5c6a60c.jpg', 1030),
  ('istek-p196', 'istek', '238810_OxyTrode', 935000, '판매중', '전극', 'pH/ORP > ORP', 'Hamilton OxyTrode / 산업용 ORP 전극 / 고온 고압용, 강산·강염기 측정 적합 / 물, 폐수, 산업 공정, 반도체용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7f220e5131023.png', 1040),
  ('istek-p427', 'istek', '243648_Polilyte Plus ORP', 1320000, '판매중', '전극', 'pH/ORP > ORP', 'Hamilton Polilyte Plus ORP / 산업용 ORP 전극 / 설탕, 염료, 제지, 폐수 처리 등 / 거꾸로 장착 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f3368df310d15.png', 1050),
  ('istek-p68', 'istek', '5779601', 407000, '판매중', '전극', 'pH/ORP > ORP', 'ORP, Glass body / 일반 물, 해수, 수영장, 폐수 등 범용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/04e71222eb7ef.jpg', 1060),
  ('istek-p67', 'istek', '5739602', 363000, '판매중', '전극', 'pH/ORP > ORP', 'ORP Epoxy body / 일반 물, 해수, 수영장, 폐수 등 범용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/dd3dcda3ec243.jpg', 1070),
  ('istek-p66', 'istek', '238-145', 572000, '판매중', '전극', 'pH/ORP > ORP', 'Hamilton Liq-Glass ORP / 일반 물, 해수, 수영장, 폐수처리장 등 범용 / 케이블 분리형(1m 기본), 보증서 제공', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/88d778dca3f34.jpg', 1080),
  ('istek-p76', 'istek', '5773301_Mono', 220000, '판매중', '전극', 'pH/ORP > 모노/레퍼런스', 'pH Mono 전극 / 일반 수질 측정, 교육용, 해수 측정 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/aae07344e099f.jpg', 1090),
  ('istek-p75', 'istek', '5771423 / 5771424_Reference', 242000, '판매중', '전극', 'pH/ORP > 모노/레퍼런스', 'pH Reference 전극 / 일반 수질 측정, 교육용, 해수 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/0d404bd74f831.jpg', 1100),
  ('istek-p171', 'istek', 'XF803M', 495000, '판매중', '전극', 'DO > 격막DO(Polarography)', 'DO Polarographic / DO 격막식 전극 / 일반 물, 폐수 등 범용 / DO-300L, K9000-M용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/1d92db2bd11e4.jpg', 1110),
  ('istek-p172', 'istek', 'XF807S', 605000, '판매중', '전극', 'DO > 격막DO(Polarography)', 'DO Polarographic / DO 격막식 전극 / 일반 물, 폐수 등 범용 / DO-30N용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7d06eb675296e.jpg', 1120),
  ('istek-p173', 'istek', 'DO500_Apera 경막용', 495000, '판매중', '전극', 'DO > 격막DO(Polarography)', 'DO Polarographic / DO 격막식 전극 / 일반 물, 폐수 등 범용 / SX816, AM70용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e5bfa4dd42317.jpg', 1130),
  ('istek-p203', 'istek', '237540_OxyFerm FDA', 4400000, '판매중', '전극', 'DO > 격막DO(Polarography)', 'Hamilton OxyFerm FDA / 산업용 DO 전극 / 제약, 생명공학, 식품·음료, 고압멸균용 / FDA 승인 멤브레인 장착', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b83d4cc78cc5d.png', 1140),
  ('istek-p174', 'istek', 'DO803_Apera Optical용', 1430000, '판매중', '전극', 'DO > 광학DO(Optical)', 'DO Optical / DO 광학식 전극 / 해수, 일반 물, 폐수 등 범용 / DO850, DO8500용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/cbbc7923f39bb.jpg', 1150),
  ('istek-p206', 'istek', '5731302A_일반용', 418000, '판매중', '전극', '전도도 > K=1 (일반용)', '전도도 전극 (K=1.0) / 순수, 일반 물, 폐수 측정 / EC-40N, EC-400L용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f5902464f71ee.jpg', 1160),
  ('istek-p207', 'istek', '2301T_Apera 일반용', 352000, '판매중', '전극', '전도도 > K=1 (일반용)', '전도도 전극 (K=1.0) / 순수, 일반 물, 폐수, 해수용 / EC850, PC8500, AM70 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/5d63adc2bef8f.jpg', 1170),
  ('istek-p218', 'istek', 'C527-2-1_고온용', 605000, '판매중', '전극', '전도도 > K=1 (일반용)', '전도도 전극 K=1 / SS316 재질, 일반 물, 폐수, 고온용 / EC-40N, EC-400L용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/cc345de0f84d4.jpg', 1180),
  ('istek-p208', 'istek', 'DJS-0.1_Apera 초순수용', 550000, '판매중', '전극', '전도도 > K=0.1(순수용)', '전도도 전극 (K=0.1) / 정제수, 초순수용 / EC850, PC8500, AM70 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b3e0e8c0d64bb.jpg', 1190),
  ('istek-p210', 'istek', '5731301-41_순수용', 660000, '판매중', '전극', '전도도 > K=0.1(순수용)', '전도도 전극 (K=0.1) / 냉각수, 증류수, 저농도 용 / EC-40N, EC-400L용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/91a3208bd1462.jpg', 1200),
  ('istek-p316', 'istek', 'C75E170_고온고압 초순수용', 990000, '판매중', '전극', '전도도 > K=0.01 (초순수용)', '전도도 전극 (K=0.01) / SS316, PEEK / 10bar, 200''C / 고온 고압용, 보일러 수, 초순수', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9e026955c8ff9.png', 1210),
  ('istek-p209', 'istek', 'C527-1-1_초순수용', 605000, '판매중', '전극', '전도도 > K=0.01 (초순수용)', '전도도 전극 (K=0.01) / SS316, 초순수, 보일러수 용 / EC-40N, EC-400L용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/4b71a5fa02aeb.jpg', 1220),
  ('istek-p211', 'istek', 'C621_초순수용', 2750000, '판매중', '전극', '전도도 > K=0.01 (초순수용)', '전도도 전극 (K=0.01) / SS316, 고온, 보일러수, 초순수 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/73cba55a3bbd1.jpg', 1230),
  ('istek-p221', 'istek', '5771302-61_해수,고농도용', 550000, '판매중', '전극', '전도도 > K=10 (해수.고농도용)', '전도도 전극 (K=10) / 해수, 고농도 용 / EC-40N, EC-400L용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b3283f364f95c.jpg', 1240),
  ('istek-p219', 'istek', '5731302-61_해수,고농도용', 495000, '판매중', '전극', '전도도 > K=10 (해수.고농도용)', '전도도 전극 (K=10) / 해수, 고농도 용 / EC-40N, EC-400L용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d7cb6e11dc220.jpg', 1250),
  ('istek-p220', 'istek', 'CT42_일반, 고농도용', 605000, '판매중', '전극', '전도도 > 4-cell (K 시리즈용)', '전도도 전극 (4Cell) / 일반물, 해수, 폐수용 / K4000-EC, K series 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/1df05dd56b8a5.jpg', 1260),
  ('istek-p197', 'istek', 'NH41502_Ammonium (NH₄+)', 990000, '판매중', '전극', 'Ion', '물, 보일러 급수, 자연수, 비료 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/ea627ac116bb3.jpg', 1270),
  ('istek-p198', 'istek', 'FOO1502_Fluoride (F-)', 990000, '판매중', '전극', 'Ion', '식수, 폐수, 자연수, 대기·굴뚝 가스, 산, 해수, 광물, 토양, 식품, 생체액, 치약 외', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/2ac77672c7a7a.jpg', 1280),
  ('istek-p304', 'istek', 'NO31502_Nitrate (NO₃-)', 990000, '판매중', '전극', 'Ion', '하수, 식수, 토양, 비료, 육류, 식물조직, 이유식 등 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/dc518048fe950.jpg', 1290),
  ('istek-p204', 'istek', 'NA71502_Sodium (Na+)', 1100000, '판매중', '전극', 'Ion', '발전소 증기 응축수, 와인, 해수, 혈액 전해질/임상 분석, 혈청, 식품 외', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7b457e5937fbe.jpg', 1300),
  ('istek-p200', 'istek', 'CLO1502_Chloride (Cl-)', 990000, '판매중', '전극', 'Ion', '강물, 수돗물, 식물 조직, 토양, 보일러 급수, 혈액/임상 분석, 땀, 소변, 시멘트, 도금조, 식품 외', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/431b6b3e62053.jpg', 1310),
  ('istek-p195', 'istek', 'CAL1502_Calcium (Ca+²)', 990000, '판매중', '전극', 'Ion', '식수 및 미네랄워터, 연수시스템, 혈중 전해질/임상분석 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b55d8383322b2.jpg', 1320),
  ('istek-p430', 'istek', 'CO21501_Carbon Dioxide(CO₂), Carbonate(CO₃-²)', 1430000, '판매중', '전극', 'Ion', '청량음료, 와인 발효 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9400d99074884.jpg', 1330),
  ('istek-p205', 'istek', 'MG21502_Magnesium (Mg+²)', 7480000, '판매중', '전극', 'Ion', '해수, 연수 시스템, 식수 및 미네랄 워터 외', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/0d0616fc42957.jpg', 1340),
  ('istek-p317', 'istek', 'IOO1502_Iodide (I-)', 990000, '판매중', '전극', 'Ion', '우유, 사료, 식물, 의약품 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f33aeb28842c1.jpg', 1350),
  ('istek-p318', 'istek', 'KOO1502_Potassium (K+)', 990000, '판매중', '전극', 'Ion', '폐수, 강물, 수돗물, 토양, 혈중 전해질/임상 분석, 타액, 혈청, 비료, 와인 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6062078cf0739.jpg', 1360),
  ('istek-p319', 'istek', 'AGS1502_Silver/Sulfide (Ag+/S-²)', 1100000, '판매중', '전극', 'Ion', '하수 방류수, 토양, 침전물, 도금조, 사진 정착액 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/5e19d3ebf2b1b.jpg', 1370),
  ('istek-p320', 'istek', 'WHA1502_Water Hardness (Ca+²/Mg+²)', 1430000, '판매중', '전극', 'Ion', '연수 시스템, 식수 및 미네랄워터, 해수 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3d41b42b72033.jpg', 1380),
  ('istek-p321', 'istek', 'BRO1502_Bromide (Br-)', 1320000, '판매중', '전극', 'Ion', '물, 와인, 토양 및 식물 조직, 혈액 전해질/임상 분석 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/534743095f6b5.jpg', 1390),
  ('istek-p322', 'istek', 'NH31501_Ammonia (NH₃)', 1320000, '판매중', '전극', 'Ion', '물, 보일러 급수, 자연수, 비료 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/ab8e1811bfe89.jpg', 1400),
  ('istek-p323', 'istek', 'CUO1502_Copper (Cu+²)', 1320000, '판매중', '전극', 'Ion', '물, 폐수, 도금액 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/25901f576de91.jpg', 1410),
  ('istek-p324', 'istek', 'Cyanide (CN-) / Cadmium (Cd+²)', 1320000, '판매중', '전극', 'Ion', '물, 폐수, 도금액 사용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6b22b153cc8ae.jpg', 1420),
  ('istek-p292', 'istek', 'AS9/1M-B_S7 / BNC Cable', 121000, '판매중', '전극', '산업용 > pH/ORP/온도', '산업용 S7/BNC Cable / S7/BNC 커넥터 케이블 / 표준(S7) 커넥터 센서 용 / 온도 보정 기능 없는 센서 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/aae31a95801e2.png', 1430),
  ('istek-p80', 'istek', 'V-AV10E', 715000, '판매중', '전극', '산업용 > pH/ORP/온도', '산업용 pH 온도복합 전극 / 3/4" NPT, Ryton 재질, 10m 케이블', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/2dd20238941dd.png', 1440),
  ('istek-p82', 'istek', 'ISTEK-392', 1100000, '판매중', '전극', '산업용 > pH/ORP/온도', '산업용 pH&ORP&온도복합 전극 / 3/4" Ryton 재질, 10m 케이블', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8eec09f82a925.png', 1450),
  ('istek-p375', 'istek', 'ISTEK-393', 1650000, '판매중', '전극', '산업용 > pH/ORP/온도', '산업용 pH 전극 / 135''C 고온 용, Teflon Junction / 3/4" NPT, Ryton 재질, 10m 케이블', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/dd7aa283a5e8a.png', 1460),
  ('istek-p79', 'istek', 'V-A9500', 660000, '판매중', '전극', '산업용 > pH/ORP/온도', '산업용 ORP 전극 / 3/4" NPT, Ryton 재질, 10m 케이블', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/af89b4e990dd6.png', 1470),
  ('istek-p226', 'istek', '238346_InchTrode', 0, '가격문의', '전극', '산업용 > pH/ORP/온도', 'Hamilton InchTrode / PEEK 재질, 3/4" NPT / 펄프, 제지, 상하수도, 화학 산업 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/2503fd28ccd77.png', 1480),
  ('istek-p81', 'istek', 'V-BV100', 550000, '판매중', '전극', '산업용 > pH/ORP/온도', '산업용 pH 전극 / 3/4" NPT, CPVC재질, 10m 케이블', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/89b6c2a5f7926.png', 1490),
  ('istek-p83', 'istek', 'I-1000-S8 / I-1T00-S8', 660000, '판매중', '전극', '산업용 > pH/ORP/온도', '고온 고압용 pH 전극 (135℃) / PG13.5 나사탭, 케이블 분리형', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9444f3abf0675.jpg', 1500),
  ('istek-p293', 'istek', 'AS9/1M_S7 / Open Cable', 121000, '판매중', '전극', '산업용 > pH/ORP/온도', '산업용 S7/Open Cable / S7/Open 커넥터 케이블 / 표준(S7) 커넥터 센서 용 / 온도 보정 기능 없는 센서 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/631deeaced293.png', 1510),
  ('istek-p148', 'istek', '237-150', 1650000, '판매중', '전극', '산업용 > DO', '산업용 DO 전극 (경막식) / Hamilton Oxysens / 수영장, 폐수, 양식장 적합, 유속 무관 / 멤브레인·전해액 교체 불필요', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d9a05aac70a00.png', 1520),
  ('istek-p305', 'istek', 'DDG472_일반용', 770000, '판매중', '전극', '산업용 > 전도도/염도/농도', '전도도 전극 (4Cell) / PPS재질, Titanium / 22mm, 3/4" NPT / 강, 호수, 하수, 공정폐수 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/63826e4c7f868.jpg', 1530),
  ('istek-p306', 'istek', 'MCS1403_일반용', 770000, '판매중', '전극', '산업용 > 전도도/염도/농도', '전도도 전극 (4Cell) / Epoxy, Graphite / 12mm, 1/2"NPT / 강, 호수, 하수, 공정폐수 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/95c125fd6a1a5.png', 1540),
  ('istek-p312', 'istek', 'MCS1405_일반용', 770000, '판매중', '전극', '산업용 > 전도도/염도/농도', '전도도 전극 (4Cell) / PPS, Titanium / 22mm, 3/4" NPT / 강, 호수, 하수, 공정폐수 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/80f8e5faf9ef4.png', 1550),
  ('istek-p311', 'istek', 'MCS1207-PFA_고농도용', 3300000, '판매중', '전극', '산업용 > 전도도/염도/농도', '유도식 전도도 전극 / PFA 재질, 트로이달 센서 / 17mm, 3/4" NPT / 반도체, 냉각수, 부식 함량 높은 농도', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/807bd0a07f99c.jpg', 1560),
  ('istek-p309', 'istek', 'MCS12005_순수용', 990000, '판매중', '전극', '산업용 > 전도도/염도/농도', '전도도 전극 (2Cell K=0.05) / SS316, Titanium / 13mm, 1/2" NPT / 순수용(Pure water)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/206e252bfef6a.png', 1570),
  ('istek-p313', 'istek', 'MCS1207-PP_고농염도', 2750000, '판매중', '전극', '산업용 > 전도도/염도/농도', '유도식 전도도 전극 / PP 재질, 트로이달 센서 / 17mm, 3/4" NPT / 냉각수, 부식 함량 높은 염분 농도', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/016904b209ea0.jpg', 1580),
  ('istek-p310', 'istek', 'ICS12001_정제수', 990000, '판매중', '전극', '산업용 > 전도도/염도/농도', '전도도 전극 (2Cell K=0.1) / CPVC, Titanium / 17mm, 3/4" NPT / 정제수용(R.O. water)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/990b2e271e4ec.png', 1590),
  ('istek-p308', 'istek', 'MCS12001_초순수용', 990000, '판매중', '전극', '산업용 > 전도도/염도/농도', '전도도 전극 (2Cell K=0.05) / PPS, Titanium / 17mm, 3/4" NPT / 초순수 용(Ultra pure water)', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c2aa90fc05521.png', 1600),
  ('istek-p307', 'istek', 'MCS1405-HC_HF', 990000, '판매중', '전극', '산업용 > 전도도/염도/농도', '전도도 전극 (4Cell) / PPS, Hastelloy / 22mm, 3/4" NPT / HF 함유 폐수 공정 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c64bcb4ae15fe.png', 1610),
  ('istek-p185', 'istek', 'TC-100/500/3000 (탁도)', 3410000, '판매중', '전극', '산업용 > 탁도/SS/MLSS/클로로필/남조류', '산업용 Turbidity 전극 / 투과광방식, SUS316L / 지하수, 강, 하천, 호수, 해수, 우수 등 탁도 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/5312e3848e6e1.png', 1620),
  ('istek-p184', 'istek', 'TCS-1000 (SS)', 3410000, '판매중', '전극', '산업용 > 탁도/SS/MLSS/클로로필/남조류', '산업용 Suspended Solid 전극 / 투과광방식, SUS316L / 지하수, 강, 해수 등 SS 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/942a9549e6ed7.png', 1630),
  ('istek-p186', 'istek', 'TS-MxS-A (MLSS)', 4060000, '판매중', '전극', '산업용 > 탁도/SS/MLSS/클로로필/남조류', '산업용 MLSS 전극 / 산란광방식, SUS316L / 원수, 오수, 폐수, 하수처리장, 건설 현장 등 MLSS 측정', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/36a49fb4e6b8a.png', 1640),
  ('istek-p187', 'istek', 'TS-MxS-D (디지털 MLSS)', 4280000, '판매중', '전극', '산업용 > 탁도/SS/MLSS/클로로필/남조류', '산업용 디지털 MLSS 전극 / 투과광방식, SUS316L / 원수, 폐수, 하수처리, 건설 현장 등 / RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/62b936b00dffe.png', 1650),
  ('istek-p157', 'istek', 'DS-MLSS2000', 3520000, '판매중', '전극', '산업용 > 탁도/SS/MLSS/클로로필/남조류', 'Digital Suspended Solid / 산업용 디지털 부유물질 전극 / SUS316L 티타늄, RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e50a418fb5154.png', 1660),
  ('istek-p156', 'istek', 'DS-MTU500W', 3520000, '판매중', '전극', '산업용 > 탁도/SS/MLSS/클로로필/남조류', 'Digital Turbidity / 산업용 디지털 탁도 전극 / SUS316L 티타늄, RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9185ee3f0b03e.jpg', 1670),
  ('istek-p177', 'istek', '산업용 이온전극 (F, CL)', 1650000, '판매중', '전극', '산업용 > Ion', '산업용 Ion 전극 / Fluoride, Chloride / 3/4" NPT, PPS body', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/4fc3dbfc9c956.jpg', 1680),
  ('istek-p167', 'istek', '산업용 이온전극 (F, NH4, CL외)', 1980000, '판매중', '전극', '산업용 > Ion', '산업용 Ion 전극 / Fluoride, Chloride, Ammonium 등 / 3/4" NPT, CPVC body', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/5946c6ee7908b.png', 1690),
  ('istek-p154', 'istek', 'DS-NH4-N (Digital)', 3960000, '판매중', '전극', '산업용 > Ion', '산업용 Ammonia Nitrogen 디지털 전극 / SUS316L티타늄, RS485출력', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/1e7d5d4308280.jpg', 1700),
  ('istek-p193', 'istek', '238760_ChemoTrode', 0, '가격문의', '전극', '해밀턴 > pH/ORP', 'Hamilton ChemoTrode / 고온 고압용, 강산·강염기 측정 적합 / 물, 폐수, 산업 공정용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/422eb12f1cf12.png', 1710),
  ('istek-p192', 'istek', '243216-OneFerm', 0, '가격문의', '전극', '해밀턴 > pH/ORP', 'Hamilton OneFerm / 제약, 생명공학 pH 전극 / 일회용(SU) 제약·생명공학 분야 적용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/30abfc17c4d22.png', 1720),
  ('istek-p368', 'istek', '237140_Membrane Kit FDA', 880000, '판매중', '전극', '해밀턴 > DO', 'Hamilton Membrane Kit FDA / OxyFerm FDA 센서 용 멤브레인 킷', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9d93154b8a380.png', 1730),
  ('istek-p228', 'istek', '237700-OP_Conducell 4US', 0, '가격문의', '전극', '해밀턴 > 전도도', 'Hamilton Conducell 4US / 전도도 센서 4Cell / 5m 케이블 일체형 / 발효, 화학 산업 적용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/cf4aada4cdfbb.png', 1740),
  ('istek-p227', 'istek', '243590-4UxF_Conducell 4UxF', 0, '가격문의', '전극', '해밀턴 > 전도도', 'Hamilton Conducell 4UxF / 전도도 센서 4Cell / 해수, 바이오 제약, 수처리, 식품 산업 적용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/c6924b12a0538.png', 1750),
  ('istek-p294', 'istek', '237610_Conducell 2DC-PG', 0, '가격문의', '전극', '해밀턴 > 전도도', 'Hamilton Conducell 2DC-PG / 전도도 센서 2Cell (K=1.0) / PG13.5, 5m 케이블 일체형 / 물, 상·하수, 폐수 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/deb046425d1c6.png', 1760),
  ('istek-p224', 'istek', '100649_Dencytee Arc', 0, '가격문의', '전극', '해밀턴 > Celldensity/CO2', 'Hamilton Dencytee Arc / Cell density(세포수) 전극 / 효모 및 박테리아 관련 공정용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6df93aa158ab1.png', 1770),
  ('istek-p223', 'istek', '10087810_CO₂NTRO', 0, '가격문의', '전극', '해밀턴 > Celldensity/CO2', 'Hamilton CO₂NTRO / 광학식 CO₂ 전극 / 바이오제약 세포 배양 및 발효', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3094220a37eb7.png', 1780),
  ('istek-p235', 'istek', '355108_VP6 Cable', 1100000, '판매중', '전극', '해밀턴 > Celldensity/CO2', 'Hamilton VP Cable / VP 케이블 Open End / VP6 커넥터 센서 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d2e97db4585c7.png', 1790),
  ('istek-p222', 'istek', '243575_Calibration Station', 0, '가격문의', '전극', '해밀턴 > Celldensity/CO2', 'Hamilton Calibration Station / 가스 환경에서 센서 검증·교정 스테이션', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/92812871d8288.png', 1800),
  ('istek-p232', 'istek', '355320_Cable M12-8 Pole', 0, '가격문의', '전극', '해밀턴 > Celldensity/CO2', 'Hamilton Cable M12-8 Pole / ARC 무선 블루투스 컨버터 고급형 (PC연결용) / USB 블루투스 컨버터 / ArcAir 소프트웨어 기능 업그레이드', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/76797d790b14b.png', 1810),
  ('istek-p231', 'istek', '243470_ARC Wi 2G Adapter', 0, '가격문의', '전극', '해밀턴 > Celldensity/CO2', 'Hamilton ARC Wi 2G Adapter / 무선 통신 블루투스 아답터 / Arc 센서 블루투스 무선통신 지원', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e70d03397c422.png', 1820),
  ('istek-p234', 'istek', '242333_Arc Wireless Converter BT', 0, '가격문의', '전극', '해밀턴 > Celldensity/CO2', 'Hamilton Arc Wireless Converter BT / 무선 블루투스 고급형 컨버터 / USB 블루투스 컨버터 / ArcAir 소프트웨어 기능 업그레이드', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9518b2da08251.png', 1830),
  ('istek-p244', 'istek', 'Conductivity Standard sol 1.3uS/cm', 352000, '판매중', '전극', '해밀턴 > Acc', 'Hamilton Conductivity Standard Sol / 제조일로부터 1~3년 안정성 / 1.3, 5, 15uS/cm ~ 100mS/cm 다양 선택', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/4496632c95a14.png', 1840),
  ('istek-p243', 'istek', '238228_ORP Buffer 271mV', 363000, '판매중', '전극', '해밀턴 > Acc', 'Hamilton ORP Buffer / 특허받은 ORP 교정용 버퍼 / 제조일로부터 2년 / 271mV 500ml', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f8506b13f765f.png', 1850),
  ('istek-p246', 'istek', 'Hamilton pH Buffer 500ml', 0, '가격문의', '전극', '해밀턴 > Acc', 'Hamilton pH Buffer / 특허 받은 pH 교정 용 버퍼 / 최대 5년 안정성 / pH 1.09~12.00 다양 선택', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/012e77ef79236.png', 1860),
  ('istek-p245', 'istek', 'Hamilton pH Buffer 500ml set', 0, '가격문의', '전극', '해밀턴 > Acc', 'Hamilton pH Buffer / 특허 pH 교정 용 버퍼 / pH 4.01/7.00/9.21, 4.01/7.00/10.01', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7c51724fb8229.png', 1870),
  ('istek-p247', 'istek', 'Hamilton pH Buffer 250ml', 0, '가격문의', '전극', '해밀턴 > Acc', 'Hamilton pH Buffer / 특허 pH 교정 용 버퍼 / pH 4.01, 7.00, 9.21, 10.01 선택', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/35febc7211f42.png', 1880),
  ('istek-p249', 'istek', '355043_Hamilton S7 / BNC Cable', 176000, '판매중', '전극', '해밀턴 > Acc', 'Hamilton S7/BNC Cable / S7/BNC 커넥터 케이블 / 표준(S7) 커넥터 센서 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/f2af1c442af7f.png', 1890),
  ('istek-p248', 'istek', '355072_Hamilton S7 Cable', 220000, '판매중', '전극', '해밀턴 > Acc', 'Hamilton S7 Cable / S7 케이블 Open End / 표준(S7) 커넥터 센서 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b7b0e8646f0f9.png', 1900),
  ('istek-p238', 'istek', 'pH Buffer solution 개별구매', 11000, '판매중', '액세서리', '용액/시약', 'pH 표준용액 pH4, pH7, pH10 개별구매 / 125ml, 475ml', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/36d065df94169.jpg', 1910),
  ('istek-p236', 'istek', 'pH Buffer solution set', 33000, '판매중', '액세서리', '용액/시약', 'pH 표준용액 pH4,7,10 set / 125ml, 475ml', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7cace6c29bd69.jpg', 1920),
  ('istek-p151', 'istek', '잔류염소 시약 (총잔류염소 / 유리잔류염소) kit', 48400, '판매중', '액세서리', '용액/시약', 'Total / Free Residual Chlorine Reagent kit', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8cc073f038824.jpg', 1930),
  ('istek-p337', 'istek', '전극 보관 용액', 33000, '판매중', '액세서리', '용액/시약', '전극 보관 용액 / 125ml, 475ml', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/0b46dd6693735.jpg', 1940),
  ('istek-p331', 'istek', '전도도 표준 용액', 33000, '판매중', '액세서리', '용액/시약', 'Conductivity Standard sol / 146.9uS/cm, 1413uS/cm, 6.67mS/cm, 12.89mS/cm, 111.9mS/cm / 125ml, 475ml', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7b35a948fb3d7.jpg', 1950),
  ('istek-p242', 'istek', 'ORP Standard sol 228mV', 36300, '판매중', '액세서리', '용액/시약', 'ORP 표준용액 228mV / 125ml, 475ml', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/3edbc55f4f493.jpg', 1960),
  ('istek-p199', 'istek', '이온 표준용액', 99000, '판매중', '액세서리', '용액/시약', 'Ion Standard solution / Ammonium, Fluoride, Nitrate 등 / 이온 전극 표준 용액, ISA 용액', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/40e9860a33925.jpg', 1970),
  ('istek-p349', 'istek', 'Fluoride (F-) 불소 티샵 용액', 308000, '판매중', '액세서리', '용액/시약', 'Fluoride (F-) 측정용 용액 / 불소 측정용 TISAB 용액', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/38c1dc84d8e70.jpg', 1980),
  ('istek-p241', 'istek', '암모니아성 질소 이온 측정 kit', 1210000, '판매중', '액세서리', '용액/시약', '암모니아성 질소 (NH4-N) 이온 측정 kit', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/7589ed63bf998.jpg', 1990),
  ('istek-p240', 'istek', '질산성 질소 이온 측정 kit', 1210000, '판매중', '액세서리', '용액/시약', '질산성 질소 (NO3-N) 이온 측정 kit', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/4279565bb3d83.jpg', 2000),
  ('istek-p233', 'istek', 'DO 멤브레인 kit', 176000, '판매중', '액세서리', '멤브레인', '#XFDM01 / 폴라로그래픽 DO 멤브레인 kit / XF803M, XF807SM 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/6f74d7ebed693.jpg', 2010),
  ('istek-p328', 'istek', 'DO 멤브레인 kit_17S용', 330000, '판매중', '액세서리', '멤브레인', '#M0300P3-K1 / 폴라로그래픽 DO 멤브레인 kit / 023IP17S (단종모델) 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8ffbb328d2ac4.jpg', 2020),
  ('istek-p327', 'istek', 'DO 멤브레인 kit_15G용', 242000, '판매중', '액세서리', '멤브레인', '#M0300P1-K1S / 폴라로그래픽 DO 멤브레인 kit / 023IP15G (단종모델) 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/26c12516fb414.jpg', 2030),
  ('istek-p434', 'istek', '광학 DO 멤브레인 Cap_DO8500용', 550000, '판매중', '액세서리', '멤브레인', '#DO8032 / Optical DO 전극 Cap / DO8500, DO850 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/96ccb402eaedf.png', 2040),
  ('istek-p437', 'istek', 'ATC probe_온도 프로브', 132000, '판매중', '액세서리', '기타', '이스텍 온도 프로브 / PT100 / PT1000 ATC probe', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/877442dbbd8cd.jpg', 2050),
  ('istek-p435', 'istek', 'ICCNM_휴대용 가방', 77000, '판매중', '액세서리', '기타', '이스텍 휴대용 가방 / 가볍고 보관 용이한 천 소재', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/d531161f7be3e.jpg', 2060),
  ('istek-p326', 'istek', 'ISTD1_전극 스탠드', 110000, '판매중', '액세서리', '기타', 'Luxury Third-Arm Stand / 12mm 전극 용 스탠드', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/64b2287169be1.jpg', 2070),
  ('istek-p158', 'istek', 'ISBS_전극 보관통', 5500, '판매중', '액세서리', '기타', 'Storage bottle / pH, ORP 외 12mm 전극 용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/57da320facc49.jpg', 2080),
  ('istek-p329', 'istek', 'Fitting-3/4", Fitting-1/2"_ 피팅', 38500, '판매중', '액세서리', '기타', 'Polypropylene Mounting Gland Fitting / 파이프·물탱크 전극 고정용 / 모든 12mm 전극과 연결 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/e5d84361c86f5.jpg', 2090),
  ('istek-p335', 'istek', 'ISPP2_프린터', 330000, '판매중', '액세서리', '기타', '프린터 / 이스텍 기기 연결, 측정값 인쇄용', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/9a03c9482d2a3.png', 2100),
  ('istek-p336', 'istek', 'IBODABS_BOD 아답터&바틀&마그네틱 바 set', 71500, '판매중', '액세서리', '기타', 'BOD Adaptor & Bottle & Micro Stirrer set / 12mm 전극 용 set', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/486f82d6f9ed5.jpg', 2110),
  ('istek-p333', 'istek', 'IBODA_BOD 아답터', 33000, '판매중', '액세서리', '기타', 'BOD Adaptor / 12mm 전극 용 BOD 아답터', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/b10c23a582a24.jpg', 2120),
  ('istek-p334', 'istek', 'IEMS_Micro Stirrer', 33000, '판매중', '액세서리', '기타', 'Micro Stirrer / 12mm 전극 모두 사용 가능', 'https://cdn-optimized.imweb.me/upload/S202603214247dc90d9932/8ebdac454e003.jpg', 2130)
on conflict (id) do update set
  brand = excluded.brand, name = excluded.name, price = excluded.price, sale_status = excluded.sale_status,
  category = excluded.category, subcategory = excluded.subcategory, summary = excluded.summary,
  image = excluded.image, sort_order = excluded.sort_order, is_active = true;
