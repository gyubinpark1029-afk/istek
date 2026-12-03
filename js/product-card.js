// 상품 카드 (사진, 상품명, 가격, 장바구니 담기) — 메인 Recommend 와 전체 상품 목록에서 같이 사용
function productCard(p) {
  var li = document.createElement('li');

  var img;
  if (p.image) {
    img = document.createElement('img');
    img.src = p.image;
    img.alt = p.name;
    img.className = 'product__img';
  } else {
    img = document.createElement('div');
    img.className = 'product__img ph';
  }

  var name = document.createElement('p');
  name.className = 'product__name';
  name.textContent = p.name;
  name.title = p.name; // 2줄을 넘어 잘린 이름은 마우스를 올리면 전체가 보임

  // 사진과 상품명을 누르면 상품 상세 페이지로
  var link = document.createElement('a');
  link.className = 'product__link';
  link.href = 'product.html?id=' + encodeURIComponent(p.id);
  link.appendChild(img);
  link.appendChild(name);

  var price = document.createElement('p');
  price.className = 'product__price';
  price.textContent = priceText(p);
  if (p.status === '품절') {
    price.classList.add('is-soldout');
    price.appendChild(soldOutBadge());
  }

  // 판매중: 장바구니 담기 (필수 구성 선택이 있으면 상세 페이지에서 고르도록 "옵션 선택")
  // 가격문의: 견적 문의 페이지로 / 품절: 누를 수 없음
  var addBtn;
  if (p.status === '가격문의') {
    addBtn = document.createElement('a');
    addBtn.className = 'product__cart';
    addBtn.href = 'inquiry.html?product=' + encodeURIComponent(p.id);
    addBtn.textContent = '견적 문의';
  } else if (p.status === '판매중' && requiredIndexes(p).length) {
    addBtn = document.createElement('a');
    addBtn.className = 'product__cart';
    addBtn.href = link.href;
    addBtn.textContent = '옵션 선택';
  } else {
    addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'product__cart';
    if (p.status === '품절') {
      addBtn.disabled = true;
      addBtn.textContent = '품절';
    } else {
      addBtn.textContent = '장바구니 담기';
      addBtn.addEventListener('click', function () {
        Cart.add(p.id, 1);
        if (confirm('장바구니에 담았습니다.\n장바구니로 이동할까요?')) location.href = 'cart.html';
      });
    }
  }

  li.appendChild(link);
  li.appendChild(price);
  li.appendChild(addBtn);
  return li;
}

// 가격 옆 "품절" 표시 (상품 카드, 상품 상세에서 사용)
function soldOutBadge() {
  var b = document.createElement('span');
  b.className = 'soldout-badge';
  b.textContent = '품절';
  return b;
}
