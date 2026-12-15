# 집으로 (homeroad)

맞벌이 가정의 아이와 부모를 잇는 앱. 아이는 대시보드에서 귀가 게이지·일정·미션·용돈을 보고, 부모는 설정 화면에서 입력한다.

## 서버(Supabase) 준비
1. **새** Supabase 프로젝트를 만든다(기존 PoRoom 프로젝트와 분리).
2. SQL 편집기에서 `supabase/migrations/`의 파일을 번호 순서대로 실행한다(0001 → 0002 → 0003).
3. 실행:
```bash
flutter run --dart-define=SUPABASE_URL=https://xxxx.supabase.co --dart-define=SUPABASE_ANON_KEY=eyJ...
```
`--dart-define`을 생략하면 로그인 없이 데모 데이터로 열린다.

## 사용 흐름
부모 가입 → "새 가족 만들기" → 초대코드 확인 → 위치 공유 켜기, 회사/집 저장 → 아이 기기에서 아이로 초대코드 합류.

## 아직 안 된 것
영상통화·카메라 확인(WebRTC), 푸시 알림, 백그라운드 위치 공유, iOS 위치 권한 문구(Info.plist), 서버 연동 테스트.
