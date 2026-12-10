import re

ROOT = 'C:/Users/sbsbusan/Desktop/istek/'
BASE = 'https://gyubinpark1029-afk.github.io/istek/'  # 전용 도메인 생기면 여기만 바꿔 다시 실행

SITE_DESC = ('이스텍(istek) 온라인 쇼핑몰. pH·DO·전도도·이온 측정기, 전극, 수질 분석기기를 판매합니다. '
             'istek·HUMAS·miraest·evergreenTop·analytik-jena 취급, 부산 금정구, 견적 문의 051-581-4303.')

# 파일: (설명, 검색 노출 여부, canonical 사용 여부)
PAGES = {
    'index.html':     (SITE_DESC, True, True),
    'about.html':     ('이스텍 회사소개와 오시는 길. 부산광역시 금정구 청룡로 57, 4층 · 전화 051-581-4303 · 취급 브랜드 istek, HUMAS, miraest, evergreenTop, analytik-jena.', True, True),
    'products.html':  ('이스텍 상품 목록. 휴대용·실험실용 측정기, 현장설치용 컨트롤러, 다항목 측정기, 전극, 액세서리, HUMAS 수질 분석기기를 종류별로 찾아보세요.', True, False),
    'product.html':   (SITE_DESC, True, False),
    'downloads.html': ('이스텍 자료실. 측정기·전극·수질 분석기기의 카탈로그, 사용설명서(매뉴얼), MSDS PDF를 내려받을 수 있습니다.', True, True),
    'inquiry.html':   ('이스텍 온라인 문의. 제품 견적, 구매, A/S 문의를 남겨 주시면 빠르게 답변드립니다. 전화 051-581-4303.', True, True),
    'terms.html':     ('이스텍 온라인 쇼핑몰 이용약관.', True, True),
    'privacy.html':   ('이스텍 온라인 쇼핑몰 개인정보처리방침.', True, True),
}
PRIVATE = ['cart.html', 'checkout.html', 'login.html', 'mypage.html', 'orders.html', 'inquiries.html',
           'profile.html', 'reset.html', 'signup.html']

def esc(s):
    return s.replace('&', '&amp;').replace('"', '&quot;').replace('<', '&lt;')

ORG = '''<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Organization","name":"이스텍","alternateName":"istek",
"url":"%s","logo":"%simages/istek.png","telephone":"+82-51-581-4303","faxNumber":"+82-51-515-7869",
"address":{"@type":"PostalAddress","postalCode":"46217","addressRegion":"부산광역시","addressLocality":"금정구","streetAddress":"청룡로 57, 4층","addressCountry":"KR"}}
</script>''' % (BASE, BASE)

def block(fname, title, desc, index, canonical):
    url = BASE + ('' if fname == 'index.html' else fname)
    t = 'istek 이스텍 | 측정기·전극·수질 분석기기 쇼핑몰' if fname == 'index.html' else title
    L = ['<!-- SEO/공유 미리보기 -->',
         '<meta name="description" content="%s">' % esc(desc)]
    if not index:
        L.append('<meta name="robots" content="noindex">')
    if canonical:
        L.append('<link rel="canonical" href="%s">' % url)
    L += ['<link rel="icon" href="favicon.ico" sizes="any">',
          '<link rel="apple-touch-icon" href="images/apple-touch-icon.png">',
          '<meta name="theme-color" content="#0a1c4d">',
          '<meta property="og:type" content="website">',
          '<meta property="og:site_name" content="istek 이스텍">',
          '<meta property="og:locale" content="ko_KR">',
          '<meta property="og:title" content="%s">' % esc(t),
          '<meta property="og:description" content="%s">' % esc(desc)]
    if canonical:
        L.append('<meta property="og:url" content="%s">' % url)
    L += ['<meta property="og:image" content="%simages/og-image.png">' % BASE,
          '<meta property="og:image:width" content="1200">',
          '<meta property="og:image:height" content="630">',
          '<meta property="og:image:alt" content="이스텍 온라인 쇼핑몰">',
          '<meta name="twitter:card" content="summary_large_image">']
    if fname == 'index.html':
        L.append(ORG)
    return L

todo = dict(PAGES)
for p in PRIVATE:
    todo[p] = (SITE_DESC, False, False)

for fname, (desc, index, canonical) in todo.items():
    path = ROOT + fname
    with open(path, encoding='utf-8-sig', newline='') as f:
        s = f.read()
    with open(path, 'rb') as f:
        bom = f.read(3) == b'\xef\xbb\xbf'
    s = re.sub(r'[ \t]*<!-- SEO/공유 미리보기 -->.*?(?=[ \t]*<link rel="preconnect")', '', s, flags=re.S)
    nl = '\r\n' if '\r\n' in s else '\n'
    m = re.search(r'([ \t]*)<title>([^<]*)</title>(\r?\n)', s)
    ind, title = m.group(1), m.group(2)
    if fname == 'index.html':
        s = s.replace('<title>istek</title>', '<title>istek 이스텍 | 측정기·전극·수질 분석기기 쇼핑몰</title>')
        m = re.search(r'([ \t]*)<title>([^<]*)</title>(\r?\n)', s)
    lines = []
    for b in block(fname, title, desc, index, canonical):
        for ln in b.split('\n'):
            lines.append(ind + ln)
    s = s[:m.end()] + nl.join(lines) + nl + s[m.end():]
    with open(path, 'w', encoding='utf-8-sig' if bom else 'utf-8', newline='') as f:
        f.write(s)
    print('ok', fname)
