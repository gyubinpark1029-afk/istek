(function () {
  var body = document.getElementById('myBody');
  var profileForm = document.getElementById('profileForm');
  var passwordForm = document.getElementById('passwordForm');
  var profileMsg = document.getElementById('profileMsg');
  var passwordMsg = document.getElementById('passwordMsg');
  var currentUser = null;

  if (!supabaseClient) {
    alert('서버 연결 준비 중입니다. (js/supabase-config.js 설정 필요)');
    return;
  }

  function setMsg(input, text) {
    input.closest('.field').querySelector('.field__msg').textContent = text;
    input.classList.toggle('is-error', text !== '');
    input.setAttribute('aria-invalid', text !== '');
  }

  // 폼 아래 결과 문구 (ok면 초록색)
  function setResult(el, text, ok) {
    el.textContent = text;
    el.classList.toggle('is-ok', !!ok);
  }

  function busy(btn, on, label) {
    btn.disabled = on;
    btn.textContent = on ? '처리 중...' : label;
  }

  // 로그인 확인 → 지금 이름/전화번호를 칸에 채우기
  supabaseClient.auth.getSession().then(function (res) {
    var session = res.data.session;
    if (!session) {
      location.replace('login.html?next=profile.html');
      return;
    }
    currentUser = session.user;

    return supabaseClient.from('users').select('name, phone, zipcode, address, address_detail').eq('auth_id', currentUser.id).maybeSingle()
      .then(function (r) {
        var meta = currentUser.user_metadata || {};
        var info = r.data || meta;
        profileForm.userName.value = info.name || '';
        profileForm.phone.value = info.phone || '';
        profileForm.zipcode.value = info.zipcode || '';
        profileForm.address.value = info.address || '';
        profileForm.addressDetail.value = info.address_detail || '';
        body.hidden = false;
      });
  }).catch(function (err) {
    alert('정보를 불러오지 못했습니다. (' + err.message + ')');
  });

  // 다른 탭에서 로그아웃하면 로그인 화면으로
  supabaseClient.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') location.replace('login.html');
  });

  // 전화번호 하이픈 자동 입력
  profileForm.phone.addEventListener('input', function () {
    var d = profileForm.phone.value.replace(/\D/g, '').slice(0, 11);
    profileForm.phone.value = d.length < 4 ? d
      : d.length < 8 ? d.slice(0, 3) + '-' + d.slice(3)
      : d.slice(0, 3) + '-' + d.slice(3, d.length - 4) + '-' + d.slice(-4);
  });

  // 주소 검색 (다음 우편번호 서비스)
  function openPostcode() {
    if (!window.daum || !daum.Postcode) {
      alert('주소 검색을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
      return;
    }
    new daum.Postcode({
      oncomplete: function (data) {
        var addr = data.roadAddress || data.jibunAddress;
        if (data.buildingName) addr += ' (' + data.buildingName + ')';
        profileForm.zipcode.value = data.zonecode;
        profileForm.address.value = addr;
        profileForm.addressDetail.value = '';
        profileForm.addressDetail.focus();
      }
    }).open();
  }
  document.getElementById('addrSearch').addEventListener('click', openPostcode);
  profileForm.zipcode.addEventListener('click', openPostcode);
  profileForm.address.addEventListener('click', openPostcode);

  // 정보 수정: 로그인 정보(user_metadata)를 바꾸면 DB 트리거가 users 테이블도 함께 수정
  profileForm.addEventListener('submit', function (e) {
    e.preventDefault();
    setResult(profileMsg, '');

    var name = profileForm.userName.value.trim();
    var phone = profileForm.phone.value.trim();
    var zipcode = profileForm.zipcode.value;
    var address = profileForm.address.value;
    var addressDetail = profileForm.addressDetail.value.trim();
    var nameError = name ? '' : '이름을 입력해 주세요.';
    var phoneError = !phone ? '전화번호를 입력해 주세요.'
      : !/^01[0-9]-?\d{3,4}-?\d{4}$/.test(phone) ? '전화번호 형식이 올바르지 않습니다. (예: 010-1234-5678)' : '';
    // 주소는 선택 항목: 상세 주소만 쓰고 검색을 안 한 경우만 막기
    var addressError = addressDetail && !address ? '주소 검색으로 기본 주소를 먼저 선택해 주세요.' : '';
    setMsg(profileForm.userName, nameError);
    setMsg(profileForm.phone, phoneError);
    setMsg(profileForm.addressDetail, addressError);
    if (nameError) return profileForm.userName.focus();
    if (phoneError) return profileForm.phone.focus();
    if (addressError) return openPostcode();

    var btn = profileForm.querySelector('.join-form__submit');
    busy(btn, true);
    supabaseClient.auth.updateUser({
      data: { name: name, phone: phone, zipcode: zipcode, address: address, address_detail: addressDetail }
    }).then(function (res) {
      if (res.error) throw res.error;
      setResult(profileMsg, '저장되었습니다.', true);
    }).catch(function (err) {
      setResult(profileMsg, '저장 중 문제가 발생했습니다. (' + err.message + ')');
    }).finally(function () {
      busy(btn, false, '저장');
    });
  });

  // 비밀번호 변경: 현재 비밀번호가 맞는지 먼저 확인
  passwordForm.addEventListener('submit', function (e) {
    e.preventDefault();
    setResult(passwordMsg, '');

    var current = passwordForm.currentPassword.value;
    var pw = passwordForm.password.value;
    var pw2 = passwordForm.passwordConfirm.value;
    var currentError = current ? '' : '현재 비밀번호를 입력해 주세요.';
    var pwError = !pw ? '새 비밀번호를 입력해 주세요.'
      : (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw))
        ? '영문, 숫자, 특수문자를 포함해 8자 이상 입력해 주세요.'
      : pw === current ? '현재와 다른 비밀번호를 입력해 주세요.' : '';
    var pw2Error = !pw2 ? '새 비밀번호를 한 번 더 입력해 주세요.'
      : pw2 !== pw ? '비밀번호가 일치하지 않습니다.' : '';
    setMsg(passwordForm.currentPassword, currentError);
    setMsg(passwordForm.password, pwError);
    setMsg(passwordForm.passwordConfirm, pw2Error);
    if (currentError) return passwordForm.currentPassword.focus();
    if (pwError) return passwordForm.password.focus();
    if (pw2Error) return passwordForm.passwordConfirm.focus();

    var btn = passwordForm.querySelector('.join-form__submit');
    busy(btn, true);
    supabaseClient.auth.signInWithPassword({ email: currentUser.email, password: current })
      .then(function (res) {
        if (res.error) {
          var wrong = new Error('wrong');
          wrong.wrongPassword = /invalid login credentials/i.test(res.error.message);
          wrong.original = res.error;
          throw wrong;
        }
        return supabaseClient.auth.updateUser({ password: pw });
      })
      .then(function (res) {
        if (res.error) throw res.error;
        passwordForm.reset();
        setResult(passwordMsg, '비밀번호가 변경되었습니다.', true);
      })
      .catch(function (err) {
        if (err.wrongPassword) {
          setMsg(passwordForm.currentPassword, '현재 비밀번호가 올바르지 않습니다.');
          passwordForm.currentPassword.focus();
        } else {
          var msg = (err.original || err).message;
          setResult(passwordMsg, /rate limit/i.test(msg)
            ? '잠시 후 다시 시도해 주세요.'
            : '비밀번호 변경 중 문제가 발생했습니다. (' + msg + ')');
        }
      })
      .finally(function () {
        busy(btn, false, '비밀번호 변경');
      });
  });
})();
