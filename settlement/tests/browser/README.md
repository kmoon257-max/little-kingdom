# 정착지 화면 회귀 검사

저장소 루트에서 기존 Node 검사와 Chromium 화면 검사를 각각 실행합니다. 브라우저 검사의 의존성은 이 디렉터리에 설치하며, 검사 서버는 로컬에서만 실행됩니다.

```sh
node --test
npm ci --prefix settlement/tests/browser
npx --prefix settlement/tests/browser playwright install chromium
npm test --prefix settlement/tests/browser
```

설치된 Chromium을 사용할 때는 브라우저 다운로드 대신 `CHROMIUM_PATH=/usr/bin/chromium npm test --prefix settlement/tests/browser`를 실행합니다.

PC와 390px·320px 모바일 화면에서 새 게임과 이어하기, 작업 계획, 계절 진행과 결산, 뒤로 가기의 스크롤·포커스 복원을 확인합니다. v1 저장 파일의 불러오기·내보내기, 손상된 저장 보호와 복구, 문장 피드백도 검사합니다.
