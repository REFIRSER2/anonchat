# Anonymous Chat - 사용 가이드

> 크로스 플랫폼 익명 채팅 애플리케이션 (모바일 + PC)

## 목차

1. [사전 요구사항](#1-사전-요구사항)
2. [설치](#2-설치)
3. [환경 설정](#3-환경-설정)
4. [실행](#4-실행)
5. [프로젝트 구조](#5-프로젝트-구조)
6. [API 레퍼런스](#6-api-레퍼런스)
7. [Socket.IO 이벤트](#7-socketio-이벤트)
8. [개발 워크플로우](#8-개발-워크플로우)
9. [트러블슈팅](#9-트러블슈팅)

---

## 1. 사전 요구사항

| 도구 | 최소 버전 | 용도 |
|------|----------|------|
| Node.js | 20.0.0+ | 런타임 |
| pnpm | 9.0.0+ | 패키지 매니저 |
| Docker & Docker Compose | latest | PostgreSQL, Redis |
| Expo CLI | latest | 모바일 개발 (선택) |

### 설치 확인

```bash
node -v          # v20.x.x 이상
pnpm -v          # 9.x.x 이상
docker --version # Docker 설치 확인
```

---

## 2. 설치

```bash
# 1. 프로젝트 클론
git clone <repository-url>
cd mobile_chat_2

# 2. 전체 의존성 설치 (monorepo 루트에서)
pnpm install

# 3. Prisma 클라이언트 생성
pnpm db:generate
```

---

## 3. 환경 설정

### 3.1 서버 환경 변수

`server/.env` 파일을 생성/수정합니다:

```env
# 데이터베이스
DATABASE_URL="postgresql://anonchat:anonchat_dev@localhost:5432/anonchat"

# Redis
REDIS_URL="redis://localhost:6379"

# JWT (프로덕션에서는 반드시 변경)
JWT_SECRET="dev-secret-change-in-production-anonchat-2026"
JWT_REFRESH_SECRET="dev-refresh-secret-change-in-production-2026"

# 서버
PORT=3001
CLIENT_URL="http://localhost:5173"

# S3 미디어 스토리지 (선택사항 - 파일 업로드 기능)
AWS_S3_BUCKET=""
AWS_S3_REGION="ap-northeast-2"
AWS_ACCESS_KEY_ID=""
AWS_SECRET_ACCESS_KEY=""
CDN_URL=""

# 파일 업로드 제한 (바이트, 기본값 100MB)
MAX_FILE_SIZE=104857600
```

### 3.2 환경 변수 설명

| 변수 | 필수 | 설명 |
|------|:----:|------|
| `DATABASE_URL` | O | PostgreSQL 접속 URL |
| `REDIS_URL` | O | Redis 접속 URL (Socket.IO 어댑터 + 레이트 리미팅) |
| `JWT_SECRET` | O | JWT 액세스 토큰 서명 키 |
| `JWT_REFRESH_SECRET` | O | JWT 리프레시 토큰 서명 키 |
| `PORT` | - | 서버 포트 (기본값: 3001) |
| `CLIENT_URL` | - | CORS 허용 클라이언트 URL |
| `AWS_S3_BUCKET` | - | S3 버킷명 (미디어 업로드 시 필요) |
| `CDN_URL` | - | CloudFront CDN URL (미디어 다운로드 시 사용) |

---

## 4. 실행

### 4.1 인프라 (PostgreSQL + Redis)

```bash
# Docker Compose로 DB, Redis 실행
docker compose up -d

# 상태 확인
docker compose ps
```

실행되는 서비스:
- **PostgreSQL 16**: `localhost:5432` (user: anonchat, password: anonchat_dev)
- **Redis 7**: `localhost:6379`

### 4.2 데이터베이스 마이그레이션

```bash
# 스키마 마이그레이션 실행
pnpm db:migrate

# 또는 개발 중 빠른 동기화 (마이그레이션 파일 없이)
pnpm --filter server db:push
```

### 4.3 서버 실행

```bash
# 개발 모드 (hot reload)
pnpm dev:server
```

서버가 시작되면 다음 메시지가 출력됩니다:
```
Server running on port 3001
Environment: development
REST API: http://localhost:3001/api
Socket.IO: http://localhost:3001
```

### 4.4 웹 클라이언트 실행

```bash
# 개발 모드 (Vite)
pnpm dev:web
```

브라우저에서 `http://localhost:5173` 접속

### 4.5 모바일 클라이언트 실행

```bash
# Expo 개발 서버
pnpm dev:mobile

# 또는 플랫폼별 실행
pnpm --filter mobile android   # Android
pnpm --filter mobile ios       # iOS
```

QR 코드를 Expo Go 앱으로 스캔하여 실행합니다.

### 4.6 전체 스택 동시 실행

터미널을 3개 열어 각각 실행합니다:

```bash
# 터미널 1: 인프라
docker compose up -d

# 터미널 2: 서버
pnpm dev:server

# 터미널 3: 웹 (또는 모바일)
pnpm dev:web
```

### 4.7 유용한 명령어

```bash
# Prisma Studio (DB GUI)
pnpm db:studio

# 전체 빌드
pnpm build:shared && pnpm build:server && pnpm build:web

# 린트
pnpm lint

# 인프라 종료
docker compose down

# 인프라 + 데이터 삭제
docker compose down -v
```

---

## 5. 프로젝트 구조

```
mobile_chat_2/
├── server/                     # Express + Socket.IO 백엔드
│   ├── prisma/
│   │   └── schema.prisma       # 데이터베이스 스키마 (8 모델)
│   └── src/
│       ├── index.ts            # 서버 엔트리포인트
│       ├── app.ts              # Express 앱 설정
│       ├── routes/             # REST API 라우트
│       │   ├── index.ts        # 라우트 등록
│       │   ├── auth.routes.ts  # 인증 (세션 생성/갱신/삭제)
│       │   ├── room.routes.ts  # 채팅방 CRUD + 멤버/이모지/미디어
│       │   ├── message.routes.ts # 메시지 조회/삭제
│       │   ├── block.routes.ts # 사용자 차단
│       │   ├── emoji.routes.ts # 이모지 팩 CRUD
│       │   ├── media.routes.ts # 미디어 업로드 URL
│       │   └── user.routes.ts  # 사용자 프로필
│       ├── services/           # 비즈니스 로직
│       ├── middleware/         # 인증, 검증, 역할, 레이트 리미트
│       ├── validators/         # Zod 스키마
│       ├── socket/             # Socket.IO 핸들러
│       ├── lib/                # Prisma, S3 클라이언트
│       └── utils/              # 유틸리티 (해시 등)
│
├── packages/
│   └── shared/                 # 공유 패키지 (@anon-chat/shared)
│       └── src/
│           ├── types/          # TypeScript 타입 정의
│           ├── services/       # API 클라이언트 (axios)
│           ├── stores/         # Zustand 상태 관리
│           ├── theme/          # 흑백 테마 시스템
│           ├── constants/      # 상수
│           └── utils/          # 공유 유틸리티
│
├── apps/
│   ├── web/                    # React 19 + Vite 웹 클라이언트
│   │   └── src/
│   │       ├── pages/          # 페이지 컴포넌트
│   │       ├── layouts/        # 레이아웃 컴포넌트
│   │       └── config/         # 설정
│   │
│   └── mobile/                 # React Native (Expo SDK 52) 모바일
│       └── app/
│           ├── (tabs)/         # 탭 네비게이션
│           └── room/           # 채팅방 화면
│
├── docker-compose.yml          # PostgreSQL + Redis
├── pnpm-workspace.yaml         # Monorepo 설정
└── package.json                # 루트 스크립트
```

### 데이터 모델 (8 테이블)

| 모델 | 설명 |
|------|------|
| `User` | 익명 사용자 (deviceId로 식별, SHA-256 해시 저장) |
| `Room` | 채팅방 (제목, 설명, 해시태그, 공개/비공개) |
| `RoomMember` | 방 멤버 (역할: owner/admin/member, 뮤트/밴 상태) |
| `Message` | 메시지 (text/image/video/file/emoji/system) |
| `EmojiPack` | 이모지 팩 (이름, 썸네일, 다운로드 수) |
| `Emoji` | 개별 이모지 (이미지 URL, 정렬 순서) |
| `RoomEmojiPack` | 방-이모지팩 연결 |
| `UserBlock` | 사용자 차단 (방 단위) |

---

## 6. API 레퍼런스

Base URL: `http://localhost:3001/api`

모든 응답 형식:
```json
{
  "success": true,
  "data": { ... },
  "meta": { "cursor": "...", "hasMore": true, "total": 100 }
}
```

### 6.1 인증 (Auth)

계정 없이 디바이스 기반 익명 세션을 생성합니다.

| Method | Path | 인증 | 설명 |
|--------|------|:----:|------|
| `POST` | `/auth/session` | X | 익명 세션 생성 |
| `POST` | `/auth/refresh` | X | 토큰 갱신 |
| `DELETE` | `/auth/session` | O | 세션 삭제 (탈퇴) |

**세션 생성 예시:**
```bash
curl -X POST http://localhost:3001/api/auth/session \
  -H "Content-Type: application/json" \
  -d '{
    "nickname": "익명유저",
    "deviceId": "unique-device-id-123"
  }'
```

응답:
```json
{
  "success": true,
  "data": {
    "user": { "id": "uuid", "nickname": "익명유저" },
    "accessToken": "eyJhbG...",
    "refreshToken": "eyJhbG..."
  }
}
```

이후 모든 인증 요청에 헤더 추가:
```
Authorization: Bearer <accessToken>
```

### 6.2 채팅방 (Rooms)

| Method | Path | 인증 | 권한 | 설명 |
|--------|------|:----:|:----:|------|
| `GET` | `/rooms` | O | - | 채팅방 목록 (검색, 해시태그 필터) |
| `GET` | `/rooms/:id` | O | - | 채팅방 상세 |
| `POST` | `/rooms` | O | - | 채팅방 생성 |
| `PATCH` | `/rooms/:id` | O | admin+ | 채팅방 수정 |
| `DELETE` | `/rooms/:id` | O | owner | 채팅방 삭제 |
| `POST` | `/rooms/:id/join` | O | - | 입장 |
| `POST` | `/rooms/:id/leave` | O | - | 퇴장 |
| `GET` | `/rooms/:id/members` | O | - | 멤버 목록 |
| `PATCH` | `/rooms/:id/members/:userId` | O | admin+ | 멤버 수정 (역할, 뮤트) |
| `DELETE` | `/rooms/:id/members/:userId` | O | admin+ | 멤버 강퇴 |
| `GET` | `/rooms/:id/emoji-packs` | O | - | 방 이모지 팩 목록 |
| `POST` | `/rooms/:id/emoji-packs` | O | admin+ | 방에 이모지 팩 추가 |
| `DELETE` | `/rooms/:id/emoji-packs/:packId` | O | admin+ | 방에서 이모지 팩 제거 |
| `GET` | `/rooms/:id/media` | O | - | 방 미디어 갤러리 |

**채팅방 생성 예시:**
```bash
curl -X POST http://localhost:3001/api/rooms \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "자유 토론방",
    "description": "아무 주제나 자유롭게!",
    "hashtags": ["자유", "토론"],
    "maxMembers": 200,
    "isPublic": true
  }'
```

### 6.3 메시지 (Messages)

| Method | Path | 인증 | 설명 |
|--------|------|:----:|------|
| `GET` | `/rooms/:roomId/messages` | O | 메시지 목록 (커서 페이지네이션) |
| `DELETE` | `/messages/:id` | O | 메시지 삭제 (soft delete, 본인만) |

**메시지 조회 예시:**
```bash
# 최신 50개
curl "http://localhost:3001/api/rooms/<roomId>/messages?limit=50" \
  -H "Authorization: Bearer <token>"

# 커서 기반 이전 메시지 로드
curl "http://localhost:3001/api/rooms/<roomId>/messages?cursor=<lastMessageId>&limit=50" \
  -H "Authorization: Bearer <token>"
```

### 6.4 사용자 (Users)

| Method | Path | 인증 | 설명 |
|--------|------|:----:|------|
| `GET` | `/users/me` | O | 내 프로필 조회 |
| `PATCH` | `/users/me` | O | 내 프로필 수정 (닉네임, 아바타) |

### 6.5 이모지 (Emoji)

| Method | Path | 인증 | 설명 |
|--------|------|:----:|------|
| `GET` | `/emoji/packs` | O | 이모지 팩 목록 (검색, 페이지네이션) |
| `GET` | `/emoji/packs/:id` | O | 이모지 팩 상세 |
| `POST` | `/emoji/packs` | O | 이모지 팩 생성 |
| `DELETE` | `/emoji/packs/:id` | O | 이모지 팩 삭제 (생성자만) |

### 6.6 미디어 (Media)

| Method | Path | 인증 | 설명 |
|--------|------|:----:|------|
| `POST` | `/media/presigned-url` | O | S3 업로드 URL 발급 |

**업로드 흐름:**
```bash
# 1. 프리사인 URL 발급
curl -X POST http://localhost:3001/api/media/presigned-url \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "fileName": "photo.jpg",
    "fileType": "image/jpeg",
    "fileSize": 1048576
  }'

# 응답: { uploadUrl, fileUrl, fileKey }

# 2. uploadUrl로 직접 S3에 PUT 업로드
curl -X PUT "<uploadUrl>" \
  -H "Content-Type: image/jpeg" \
  --data-binary @photo.jpg

# 3. fileUrl을 메시지 metadata에 포함하여 전송
```

### 6.7 차단 (Blocks)

| Method | Path | 인증 | 설명 |
|--------|------|:----:|------|
| `POST` | `/blocks` | O | 사용자 차단 |
| `DELETE` | `/blocks/:id` | O | 차단 해제 |
| `GET` | `/blocks` | O | 차단 목록 |

### 6.8 헬스 체크

| Method | Path | 설명 |
|--------|------|------|
| `GET` | `/health` | 서버 상태 확인 |

### 6.9 레이트 리미팅

| 리미터 | 제한 | 적용 범위 |
|--------|------|-----------|
| `apiLimiter` | 100 요청/분 | 모든 `/api` 엔드포인트 |
| `messageLimiter` | 30 메시지/분 | Socket.IO 메시지 전송 |
| `uploadLimiter` | 10 요청/분 | 미디어 업로드 URL 발급 |

---

## 7. Socket.IO 이벤트

### 연결

```javascript
import { io } from "socket.io-client";

// Chat 네임스페이스 연결
const socket = io("http://localhost:3001/chat", {
  auth: {
    token: "<accessToken>"
  }
});
```

### 클라이언트 -> 서버 (Emit)

| 이벤트 | Payload | 설명 |
|--------|---------|------|
| `room:join` | `{ roomId }` | 소켓 방 입장 |
| `room:leave` | `{ roomId }` | 소켓 방 퇴장 |
| `chat:message` | `{ roomId, type, content, metadata? }` | 메시지 전송 |
| `chat:typing` | `{ roomId, isTyping }` | 타이핑 표시 |
| `chat:read` | `{ roomId, messageId }` | 읽음 처리 |

### 서버 -> 클라이언트 (Listen)

| 이벤트 | Payload | 설명 |
|--------|---------|------|
| `chat:message:new` | `Message` | 새 메시지 수신 |
| `chat:message:error` | `{ code, message }` | 메시지 전송 실패 |
| `chat:message:deleted` | `{ messageId, roomId }` | 메시지 삭제됨 |
| `chat:typing:update` | `{ roomId, userId, nickname, isTyping }` | 타이핑 상태 변경 |
| `chat:read:update` | `{ messageId, readCount }` | 읽음 수 업데이트 |
| `room:member:joined` | `{ roomId, member }` | 멤버 소켓 입장 |
| `room:member:left` | `{ roomId, userId }` | 멤버 소켓 퇴장 |
| `room:updated` | `{ roomId, room }` | 채팅방 정보 변경 |
| `room:member:updated` | `{ roomId, userId, member }` | 멤버 정보 변경 |
| `room:member:kicked` | `{ roomId, userId }` | 멤버 강퇴됨 |
| `room:emoji:added` | `{ roomId, pack }` | 이모지 팩 추가됨 |
| `room:emoji:removed` | `{ roomId, packId }` | 이모지 팩 제거됨 |
| `error` | `{ code, message }` | 일반 에러 |

### 메시지 타입

| type | 설명 | metadata 예시 |
|------|------|---------------|
| `text` | 텍스트 메시지 | - |
| `image` | 이미지 | `{ url, width, height }` |
| `video` | 비디오 | `{ url, duration, thumbnail }` |
| `file` | 파일 | `{ url, fileName, fileSize }` |
| `emoji` | 이모지 | `{ emojiId, packId, imageUrl }` |
| `system` | 시스템 메시지 | `{ action }` |

---

## 8. 개발 워크플로우

### 8.1 새로운 기능 추가 순서

```
1. server/prisma/schema.prisma   → 데이터 모델 정의
2. pnpm db:migrate               → 마이그레이션 실행
3. server/src/validators/         → Zod 검증 스키마
4. server/src/services/           → 비즈니스 로직
5. server/src/routes/             → REST API 엔드포인트
6. server/src/socket/             → 실시간 이벤트 (필요 시)
7. packages/shared/src/types/     → 타입 정의
8. packages/shared/src/services/  → API 클라이언트
9. packages/shared/src/stores/    → 상태 관리
10. apps/web/ 또는 apps/mobile/   → UI 구현
```

### 8.2 Monorepo 패키지 의존성

```
apps/web ──────┐
               ├──→ @anon-chat/shared ──→ server API
apps/mobile ───┘
```

- `web`과 `mobile`은 `@anon-chat/shared`를 `workspace:*`로 참조
- shared 패키지 수정 시 자동 반영 (심볼릭 링크)

### 8.3 역할 기반 권한

| 역할 | 방 수정 | 멤버 관리 | 이모지 관리 | 방 삭제 |
|------|:-------:|:--------:|:----------:|:------:|
| owner | O | O | O | O |
| admin | O | O | O | X |
| member | X | X | X | X |

---

## 9. 트러블슈팅

### Docker 관련

```bash
# 포트 충돌 시
docker compose down
docker compose up -d

# DB 초기화 (데이터 삭제)
docker compose down -v
docker compose up -d
pnpm db:migrate
```

### Prisma 관련

```bash
# 스키마 변경 후 클라이언트 재생성
pnpm db:generate

# 마이그레이션 충돌 시
pnpm --filter server db:push --force-reset  # 주의: 데이터 삭제됨
```

### Socket.IO 연결 실패

1. Redis가 실행 중인지 확인: `docker compose ps`
2. CORS 설정 확인: `server/src/socket/index.ts`의 `origin` 배열
3. JWT 토큰이 유효한지 확인

### 공통 에러 코드

| 코드 | HTTP | 설명 |
|------|:----:|------|
| `VALIDATION_ERROR` | 400 | 입력값 검증 실패 |
| `UNAUTHORIZED` | 401 | 인증 필요 또는 토큰 만료 |
| `PERMISSION_DENIED` | 403 | 권한 부족 |
| `NOT_FOUND` | 404 | 리소스 없음 |
| `ALREADY_EXISTS` | 409 | 중복 (이미 가입, 이미 차단 등) |
| `RATE_LIMITED` | 429 | 요청 제한 초과 |
| `ROOM_FULL` | 403 | 채팅방 정원 초과 |
| `USER_BANNED` | 403 | 차단된 사용자 |
| `USER_MUTED` | 403 | 뮤트된 사용자 |
| `INTERNAL_ERROR` | 500 | 서버 내부 에러 |

---

## 라이선스

Private - All rights reserved.
