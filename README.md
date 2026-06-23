# AnonChat — 크로스플랫폼 익명 채팅 플랫폼

> 전화번호 기반 인증과 익명 아이덴티티를 결합한 실시간 채팅 서비스
> 웹 · 데스크톱 · 모바일을 **하나의 코어**로 구동하는 모노레포 프로젝트

---

## 개요

**AnonChat**은 "신뢰할 수 있는 가입 + 완전한 익명 대화"라는 상반된 두 요구를 동시에 만족시키는 채팅 플랫폼입니다. 가입은 전화번호 SMS 인증으로 검증하되, 채팅방 안에서는 계정과 분리된 **익명 닉네임**으로 활동합니다. 덕분에 어뷰징은 계정 단위로 차단하면서도 사용자는 부담 없이 대화할 수 있습니다.

실시간 1:1·그룹 채팅, 커뮤니티 게시판, WebRTC 기반 음성 채널까지 하나의 서비스에 담았으며, **동일한 코드베이스**로 웹 · PC(Electron) · 모바일(React Native) 세 플랫폼을 모두 지원합니다.

## 주요 기능

- 📱 **전화번호 SMS 인증 회원가입** — 전략 패턴으로 콘솔(개발)/SOLAPI(운영) 자동 전환
- 💬 **실시간 채팅 + 익명 아이덴티티** — Socket.IO `/chat` 네임스페이스, 방마다 분리된 익명 닉네임
- 🗂️ **교류방 / 내 채팅방** — 공개 그룹 채팅과 1:1 DM 분리 관리
- 📋 **커뮤니티 게시판** — 공지·개념글·추천·댓글·승인 투표 구조
- 🎙️ **WebRTC 음성 채널** — P2P 우선 + coturn TURN 릴레이 폴백, ICE restart 자동 복구
- 🪪 **메인 / 익명 듀얼 프로필** — 고유 태그·레벨·방명록
- 🎨 **10종 프리셋 테마 + 커스텀 테마**, 다국어(i18n), 접근성 옵션

## 기술 스택

| 레이어 | 사용 기술 |
|--------|-----------|
| **Web** | React 19, Vite 6, TypeScript, TailwindCSS, React Router 7, TanStack Query 5, Zustand |
| **Desktop** | Electron 33, electron-builder, electron-updater |
| **Mobile** | Expo 52, React Native 0.76, Expo Router |
| **공유 코어** | `@anon-chat/shared` — Zustand 스토어 · API 클라이언트 · Socket.IO 클라이언트 · 타입 · 테마 |
| **Backend** | Node.js, Express, Socket.IO 4.8, Prisma 6 (PostgreSQL), Redis(ioredis) |
| **실시간/통신** | Socket.IO, WebRTC(P2P) + coturn TURN |
| **인증/보안** | JWT(access·refresh), bcrypt, Zod |
| **인프라** | Docker Compose(PostgreSQL · Redis · coturn), Nginx |

## 모노레포 구조

```
mobile_chat_2/
├── apps/
│   ├── web/        # React + Vite 웹 클라이언트
│   ├── desktop/    # Electron 데스크톱 래퍼
│   └── mobile/     # Expo / React Native 앱
├── packages/
│   └── shared/     # @anon-chat/shared — 3개 플랫폼 공통 로직
└── server/         # Express + Socket.IO + Prisma API 서버
```

> **설계 의도** — UI 셸만 플랫폼별로 두고, 상태 관리·API·소켓·타입 등 비즈니스 로직 전부를 `shared` 패키지에 모았습니다. 한 번의 기능 구현이 세 플랫폼에 동시에 반영되어 유지보수 비용을 크게 줄였습니다.

## 실행 방법

```bash
docker compose up -d   # PostgreSQL + Redis + coturn
pnpm install
pnpm run dev:server    # 백엔드 (3001)
pnpm run dev:web       # 웹 (3000)
```

> 환경 변수는 각 패키지의 `.env.example`을 참고하세요. `server/turnserver.conf`의 `YOUR_PUBLIC_IP` / `YOUR_TURN_SECRET`은 실제 값으로 교체해야 합니다.

## 기술적으로 신경 쓴 부분

- **3-플랫폼 공유 코어** — 상태·API·소켓 로직을 `shared`로 단일화, 플랫폼별로는 UI만 작성
- **확장 가능한 서버 모드** — `home` → `community`(Redis 어댑터) → `production`(배치 DB 쓰기)로 단계적 확장
- **SMS 제공자 전략 패턴** — 서버 리전 환경변수로 공급자 결정, PM2 클러스터 안전하게 모듈 로드 시 캐싱
- **React 19 + Zustand 안정성** — 안정적 참조 셀렉터로 무한 리렌더 방지
- **WebRTC 연결 신뢰성** — TURN 우선 ICE 정책, 실패 감지 후 ICE restart, 타이머 정리

---

<sub>본 저장소는 포트폴리오 제출용으로 공개되었습니다. 데모 화면과 상세 설명은 [`portfolio/`](portfolio/) 폴더를 참고하세요.</sub>
