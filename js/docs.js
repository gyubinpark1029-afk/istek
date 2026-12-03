/*
 * 카탈로그·매뉴얼 목록: data/docs.json (자료실 downloads.html 과 상품 상세에서 사용)
 * 모양: { docs: [{ id, type: 'catalog'|'manual'|'msds', title, category, files: [{ name, size, url, label? }] }],
 *   label = 파일 구분 문구 (예: HUMAS 카탈로그의 '국문'/'영문'/'중문')
 *        products: { '상품 id': ['자료 id', ...] } }
 * PDF 파일은 files/docs/ 에 있음. 자료를 추가하려면 PDF를 그 폴더에 넣고 docs.json 에 한 줄 추가
 */
var DOC_TYPES = { catalog: '카탈로그', manual: '매뉴얼', msds: 'MSDS' };
var DOC_ORDER = ['catalog', 'manual', 'msds'];

var Docs = (function () {
  var promise = null;

  function load() {
    if (promise) return promise;
    promise = fetch('data/docs.json').then(function (res) {
      if (!res.ok) throw new Error('자료 목록을 불러오지 못했습니다.');
      return res.json();
    });
    promise.catch(function () { promise = null; });
    return promise;
  }

  // 상품에 연결된 자료 (카탈로그 → 매뉴얼 → MSDS 순)
  function forProduct(data, id) {
    return (data.products[id] || []).map(function (docId) {
      return data.docs.find(function (d) { return d.id === docId; });
    }).filter(Boolean).sort(function (a, b) {
      return DOC_ORDER.indexOf(a.type) - DOC_ORDER.indexOf(b.type);
    });
  }

  return { load: load, forProduct: forProduct };
})();

// 파일 하나의 다운로드 링크 (새 탭에서 PDF 열기, 저장하면 원래 파일 이름)
function docFileLink(file, className, label) {
  var a = document.createElement('a');
  a.className = className;
  a.href = file.url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.setAttribute('download', file.name);
  a.textContent = label;
  return a;
}
