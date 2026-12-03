/*
 * 상품 불러오기: Supabase products 테이블에서 판매 중인 상품을 가져옴
 * 상품 추가·수정은 Supabase 대시보드 > Table Editor > products 에서 (항목 설명은 db/schema.sql 참고)
 *
 * 사용법: Products.load().then(function (PRODUCTS) { ... })
 * 한 페이지에서 여러 번 불러도 서버에는 한 번만 요청함
 * 받는 상품 모양: { id, brand, name, price, status, category, subcategory, image, images, summary, description, specs, detailImages }
 * status: '판매중' | '품절' | '가격문의' (판매중만 장바구니·주문 가능)
 */

// 제품 종류(대분류): 메뉴·상품 목록에 이 순서로 보임. 주소는 products.html?cat=portable
// name 은 Supabase products.category 값과 똑같아야 함
var CATEGORIES = [
  { slug: 'portable', name: '휴대용 측정기' },
  { slug: 'lab', name: '실험실용 측정기' },
  { slug: 'controller', name: '현장설치용 컨트롤러' },
  { slug: 'multi', name: '다항목 측정기' },
  { slug: 'electrode', name: '전극' },
  { slug: 'accessory', name: '액세서리' }
];

// 장바구니에 담고 주문할 수 있는 상품인지
function isBuyable(p) {
  return p.status === '판매중';
}

// 목록·상세에 보이는 가격 문구
function priceText(p) {
  if (p.status === '가격문의') return '가격문의';
  return p.price.toLocaleString('ko-KR') + '원';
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
        .select('id, brand, name, price, sale_status, category, subcategory, image, images, summary, description, description_html, specs, detail_images')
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
