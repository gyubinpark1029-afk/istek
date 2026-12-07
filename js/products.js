/*
 * 상품 불러오기: Supabase products 테이블에서 판매 중인 상품을 가져옴
 * 상품 추가·수정은 Supabase 대시보드 > Table Editor > products 에서 (항목 설명은 db/schema.sql 참고)
 *
 * 사용법: Products.load().then(function (PRODUCTS) { ... })
 * 한 페이지에서 여러 번 불러도 서버에는 한 번만 요청함
 * 받는 상품 모양: { id, brand, name, price, status, category, subcategory, image, images, summary, description, descriptionHtml, options, combos, specs, detailImages }
 * status: '판매중' | '품절' | '가격문의' (판매중만 장바구니·주문 가능)
 */

// 제품 종류(대분류): 상품 목록의 탭에 이 순서로 보임 (사이드 메뉴에는 없음). 주소는 products.html?cat=portable
// name 은 Supabase products.category 값과 똑같아야 함
var CATEGORIES = [
  { slug: 'portable', name: '휴대용 측정기' },
  { slug: 'lab', name: '실험실용 측정기' },
  { slug: 'controller', name: '현장설치용 컨트롤러' },
  { slug: 'multi', name: '다항목 측정기' },
  { slug: 'electrode', name: '전극' },
  { slug: 'accessory', name: '액세서리' }
];

// 브랜드별로 따로 쓰는 제품 종류: 그 브랜드 상품 목록(products.html?brand=HUMAS)에서는 이 목록이 탭으로 보임
// 여기 없는 브랜드는 위의 CATEGORIES 를 씀. name 은 products.category 값과 똑같아야 함
var BRAND_CATEGORIES = {
  HUMAS: [
    { slug: 'tms', name: '수질TMS자동측정기' },
    { slug: 'online', name: '온라인 수질 분석제품' },
    { slug: 'lab-analyzer', name: '실험실용 분석기' },
    { slug: 'kit', name: '수질분석키트' }
  ],
  // egntop.com 제품소개와 같은 분류
  evergreenTop: [
    { slug: 'air-quality', name: '실내공기질 샘플링 장비' },
    { slug: 'air-smell', name: '악취 샘플링 장비' },
    { slug: 'air-gas', name: '휴대용가스 측정 장비' },
    { slug: 'bag', name: '샘플링 백' },
    { slug: 'toxic', name: '생태독성' }
  ],
  // analytik-jena.kr 분석기기 제품과 같은 분류
  'analytik-jena': [
    { slug: 'aas', name: '원자흡수분광광도기' },
    { slug: 'icp-oes', name: '고분해능 ICP 방출분광분석기' },
    { slug: 'icp-ms', name: '초고감도 ICP 질량분석기' },
    { slug: 'prep', name: '마이크로웨이브 시료전처리' },
    { slug: 'uvvis', name: 'UV/VIS 분광광도기' },
    { slug: 'toc', name: 'TOC/TNb' },
    { slug: 'aox', name: 'AOX/TOX/EOX' },
    { slug: 'ea', name: '원소분석기 C/N/S/Cl' }
  ],
  // miraest.co.kr 제품 분류: Puris(순수·초순수 제조장치) + ERWEKA(제약 시험기)
  miraest: [
    { slug: 'puris-pure-ultra', name: '순수 및 초순수 제조장치' },
    { slug: 'puris-ultra', name: '초순수 제조 장치' },
    { slug: 'puris-pure', name: '순수 제조 장치' },
    { slug: 'puris-production', name: '생산용 제조장치' },
    { slug: 'erweka-dissolution', name: '용출시험기' },
    { slug: 'erweka-auto-dissolution', name: '전자동용출시험기' },
    { slug: 'erweka-disintegration', name: '붕해시험기' },
    { slug: 'erweka-hardness', name: '경도측정기' },
    { slug: 'erweka-powder', name: '과립 및 파우더 측정기' },
    { slug: 'erweka-friability', name: '마손도 시험기' },
    { slug: 'erweka-universal', name: '만능제조기' }
  ]
};

function categoriesFor(brand) {
  return (brand && BRAND_CATEGORIES[brand]) || CATEGORIES;
}

// 장바구니에 담고 주문할 수 있는 상품인지
function isBuyable(p) {
  return p.status === '판매중';
}

// 목록·상세에 보이는 가격 문구
function priceText(p) {
  if (p.status === '가격문의') return '가격문의';
  return p.price.toLocaleString('ko-KR') + '원';
}

/*
 * 구성 선택(옵션)
 *   p.options = [{ name: 'pH전극 선택', required: true, values: [{ name: 'V-7000', add: 0 }, ...] }]
 *     add = 기본 가격에 더하는 금액, soldout = 고를 수 없음(note 가 있으면 그 문구, 없으면 '품절')
 *   p.combos  = [{ opts: ['K300-RC', 'Total kit'], add: 5500, soldout: false }]  (조합형, 필수 옵션이 2개 이상일 때)
 *     opts 는 필수 옵션들만 순서대로. 조합표가 있으면 필수 옵션 가격은 조합의 add 로, 선택 옵션은 선택지 add 로 계산
 * 고른 구성 opts = 옵션 순서대로 고른 선택지 이름 (고르지 않은 선택 옵션은 null)
 * 실제 주문 금액은 서버(place_order)가 같은 규칙으로 다시 계산함
 */
function hasOptions(p) {
  return !!(p.options && p.options.length);
}

// 필수 옵션들의 위치
function requiredIndexes(p) {
  var list = [];
  (p.options || []).forEach(function (g, i) { if (g.required) list.push(i); });
  return list;
}

// 조합표에서 필수 옵션 k번째(0부터)까지 이미 고른 값(prefix)과 맞는 조합들
function matchingCombos(p, prefix) {
  return (p.combos || []).filter(function (c) {
    for (var i = 0; i < prefix.length; i++) if (c.opts[i] !== prefix[i]) return false;
    return true;
  });
}

// 고른 선택지 목록 + 조합 추가금 (잘못된 구성이면 null)
function pickedValues(p, opts) {
  var groups = p.options || [];
  var useCombos = !!(p.combos && p.combos.length);
  opts = opts || [];
  if (opts.length > groups.length) return null;
  var picked = [];
  var reqPicks = [];
  for (var i = 0; i < groups.length; i++) {
    var name = opts[i];
    if (name == null || name === '') {
      if (groups[i].required) return null;
      continue;
    }
    var v = groups[i].values.find(function (x) { return x.name === name; });
    if (!v) return null;
    var comboPart = useCombos && groups[i].required;
    if (!comboPart && v.soldout) return null;
    if (comboPart) reqPicks.push(name);
    picked.push({ group: groups[i].name, name: v.name, add: comboPart ? 0 : (v.add || 0) });
  }
  if (useCombos) {
    var c = p.combos.find(function (x) { return x.opts.join('\u0000') === reqPicks.join('\u0000'); });
    if (!c || c.soldout) return null;
    picked.comboAdd = c.add || 0;
  }
  return picked;
}

function optionsValid(p, opts) {
  return pickedValues(p, opts) !== null;
}

// 고른 구성을 반영한 1개 가격
function unitPrice(p, opts) {
  var picked = pickedValues(p, opts) || [];
  return picked.reduce(function (s, v) { return s + v.add; }, p.price + (picked.comboAdd || 0));
}

// "pH전극 선택: V-7000 / 케이블: 3m" (구성이 없으면 빈 문자열)
function optionText(p, opts) {
  return (pickedValues(p, opts) || []).map(function (v) { return v.group + ': ' + v.name; }).join(' / ');
}

var Products = (function () {
  var promise = null;

  function normalize(row) {
    return {
      id: row.id,
      brand: row.brand,
      name: row.name,
      price: row.price,
      status: row.sale_status || '판매중',
      category: row.category || '',
      subcategory: row.subcategory || '',
      image: row.image || '',
      images: Array.isArray(row.images) ? row.images : [],
      summary: row.summary || '',
      description: row.description || '',
      descriptionHtml: row.description_html || '',
      options: row.options && Array.isArray(row.options.groups) ? row.options.groups : [],
      combos: row.options && Array.isArray(row.options.combos) ? row.options.combos : [],
      specs: Array.isArray(row.specs) ? row.specs : [],
      detailImages: Array.isArray(row.detail_images) ? row.detail_images : []
    };
  }

  function load() {
    if (promise) return promise;
    if (!supabaseClient) {
      promise = Promise.reject(new Error('서버 연결 준비 중입니다. (js/supabase-config.js 설정 필요)'));
    } else {
      promise = supabaseClient.from('products')
        .select('id, brand, name, price, sale_status, category, subcategory, image, images, summary, description, description_html, options, specs, detail_images')
        .eq('is_active', true)
        .order('sort_order')
        .order('id')
        .then(function (res) {
          if (res.error) throw res.error;
          return res.data.map(normalize);
        });
    }
    // 실패하면 다음에 다시 시도할 수 있게
    promise.catch(function () { promise = null; });
    return promise;
  }

  return { load: load };
})();

// 목록 자리에 "불러오는 중" / 오류 문구 표시 (메인, 전체 상품 목록에서 사용)
function productsMessage(list, text) {
  list.textContent = '';
  var li = document.createElement('li');
  li.className = 'product-empty';
  li.textContent = text;
  list.appendChild(li);
}
