// 토스페이먼츠 클라이언트 키 (결제창을 띄울 때 쓰는 공개 키라 브라우저에 있어도 됨)
// 지금 값은 토스 문서의 공개 테스트 키 → 실제 돈이 나가지 않음.
// 내 키: 토스페이먼츠 개발자센터 > API 키 에서 "클라이언트 키"를 복사해 교체 (test_ck_... → 실서비스는 live_ck_...)
// 시크릿 키(test_sk_/live_sk_)는 절대 여기 넣지 말고 Supabase Edge Function 시크릿 TOSS_SECRET_KEY 에만 저장
// 카드 결제 선택지 표시 여부. 가맹 후 실서비스 키(live_ck_...)로 바꾼 다음 true 로 (서버 차단도 풀 것: db/2026-12-10_security.sql 머리말)
var CARD_ENABLED = false;
var TOSS_CLIENT_KEY = 'test_ck_c19De5k7GfPS8vMHuIGuWMrv1oWwJrdLLI';
