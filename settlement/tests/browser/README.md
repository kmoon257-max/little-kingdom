# 정착지 화면 회귀 검사

저장소 루트에서 기존 Node 검사와 Chromium 화면 검사를 각각 실행합니다. 브라우저 검사의 의존성은 이 디렉터리에 설치하며, 검사 서버는 로컬에서만 실행됩니다.

```sh
node --test
npm ci --prefix settlement/tests/browser
npx --prefix settlement/tests/browser playwright install chromium
npm test --prefix settlement/tests/browser
```

설치된 Chromium을 사용할 때는 브라우저 다운로드 대신 `CHROMIUM_PATH=/usr/bin/chromium npm test --prefix settlement/tests/browser`를 실행합니다.

PC와 모바일 화면에서 후보 작업 비교, 취소, 계절 진행 확정, 예상·실제 수치, 결산, v1 저장과 문장 피드백을 확인합니다.
