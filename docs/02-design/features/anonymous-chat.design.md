# Anonymous Chat Application Design Document

> **Summary**: 모바일 + PC 크로스플랫폼 익명 채팅 앱의 상세 기술 설계
>
> **Project**: Mobile Chat 2 (Anonymous Chat)
> **Version**: 0.1.0
> **Author**: AI Assistant
> **Date**: 2026-02-07
> **Status**: Draft
> **Planning Doc**: [anonymous-chat.plan.md](../../01-plan/features/anonymous-chat.plan.md)

### Pipeline References

| Phase | Document | Status |
|-------|----------|--------|
| Phase 1 | Schema Definition | ❌ (이 문서에 포함) |
| Phase 2 | Coding Conventions | ❌ (이 문서에 포함) |
| Phase 3 | Mockup | ❌ (이 문서에 포함) |
| Phase 4 | API Spec | ❌ (이 문서에 포함) |

---

## 1. Overview

### 1.1 Design Goals

- **크로스플랫폼 일관성**: React Native + Web에서 동일한 UX 제공
- **실시간성**: Socket.IO 기반 <100ms 메시지 전송
- **확장성**: 1,000명 → 10,000명+ 수평 확장 가능한 아키텍처
- **모듈성**: Feature-based 구조로 기능별 독립 개발/배포 가능
- **익명성 보장**: 서버에 최소한의 식별 정보만 저장

### 1.2 Design Principles

- **Feature-Based Modular Architecture**: 기능별 모듈 분리로 유지보수성 확보
- **Shared-First**: 모바일/웹 간 최대한 코드 공유 (packages/shared)
- **Offline-Ready**: 메시지 캐싱으로 네트워크 불안정 대비
- **Progressive Enhancement**: 핵심 채팅부터 점진적 기능 추가
- **Security by Default**: TLS, Rate Limiting, Input Sanitization 기본 적용

---

## 2. Architecture

### 2.1 System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                         CLIENT LAYER                                 │
│                                                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐    │
│  │ React Native │  │ React Native │  │   React Web App        │    │
│  │   iOS App    │  │ Android App  │  │   (Vite + React)       │    │
│  │              │  │              │  │   PC Browser            │    │
│  └──────┬───────┘  └──────┬───────┘  └──────────┬─────────────┘    │
│         │                 │                      │                   │
│         └─────────────────┼──────────────────────┘                   │
│                           │                                          │
│  ┌────────────────────────┴──────────────────────────────┐          │
│  │              packages/shared                           │          │
│  │  (Types, Utils, API Client, Socket Client, Stores)    │          │
│  └───────────────────────────────────────────────────────┘          │
└─────────────────────────────┬───────────────────────────────────────┘
                              │
                    HTTPS / WSS
                              │
┌─────────────────────────────┴───────────────────────────────────────┐
│                         SERVER LAYER                                 │
│                                                                     │
│  ┌────────────────────────────────────────────┐                     │
│  │            Nginx (Reverse Proxy)            │                     │
│  │       SSL Termination + Load Balancing      │                     │
│  └─────────┬──────────────────┬────────────────┘                    │
│            │                  │                                      │
│  ┌─────────┴────────┐  ┌─────┴──────────┐                          │
│  │   Express.js     │  │   Socket.IO    │                           │
│  │   REST API       │  │   Server       │                           │
│  │                  │  │                │                            │
│  │ /api/auth        │  │ Namespaces:   │                            │
│  │ /api/rooms       │  │  /chat        │                            │
│  │ /api/users       │  │  /presence    │                            │
│  │ /api/emoji       │  │  /notify      │                            │
│  │ /api/media       │  │               │                            │
│  └────────┬─────────┘  └──────┬─────────┘                          │
│           │                   │                                      │
│           └─────────┬─────────┘                                      │
│                     │                                                │
│  ┌──────────────────┴──────────────────┐                            │
│  │          Service Layer               │                            │
│  │  AuthService, RoomService,           │                            │
│  │  MessageService, EmojiService,       │                            │
│  │  MediaService, UserService           │                            │
│  └──────────────────┬──────────────────┘                            │
│                     │                                                │
└─────────────────────┼────────────────────────────────────────────────┘
                      │
┌─────────────────────┼────────────────────────────────────────────────┐
│                 DATA LAYER                                            │
│                     │                                                │
│  ┌──────────┐  ┌────┴─────┐  ┌───────────┐  ┌──────────────┐       │
│  │PostgreSQL│  │  Redis   │  │  AWS S3   │  │  CloudFront  │       │
│  │          │  │          │  │           │  │    (CDN)     │       │
│  │- Users   │  │- Sessions│  │- Images   │  │- Static      │       │
│  │- Rooms   │  │- Cache   │  │- Videos   │  │- Media       │       │
│  │- Messages│  │- Pub/Sub │  │- Files    │  │- Emoji Packs │       │
│  │- Emojis  │  │- Rate    │  │- Emoji    │  │              │       │
│  │- Blocks  │  │  Limit   │  │  Packs    │  │              │       │
│  └──────────┘  └──────────┘  └───────────┘  └──────────────┘       │
└──────────────────────────────────────────────────────────────────────┘
```

### 2.2 Data Flow

#### 메시지 전송 플로우

```
[Client] 메시지 입력
    │
    ▼
[Socket.IO Client] emit('chat:message', payload)
    │
    ▼ (WSS)
[Socket.IO Server] 'chat:message' handler
    │
    ├── 1. Rate Limit 검사 (Redis)
    ├── 2. 입력 검증 (sanitize + validate)
    ├── 3. 뮤트/밴 상태 확인
    ├── 4. DB 저장 (PostgreSQL)
    ├── 5. Redis Pub/Sub 발행 (멀티 서버 대응)
    │
    ▼
[Socket.IO Server] room.emit('chat:message:new', message)
    │
    ▼
[Client] 메시지 수신
    ├── 차단 유저 필터링 (클라이언트)
    ├── 메시지 렌더링
    └── 읽음 수 업데이트 emit
```

#### 이모지 팩 플로우

```
[이모지 제작자] 이모지 팩 업로드
    │
    ├── 1. 이미지 파일 → S3 Presigned URL 업로드
    ├── 2. 메타데이터 → REST API (POST /api/emoji/packs)
    ├── 3. DB 저장 (EmojiPacks + Emojis)
    │
    ▼
[이모지 마켓] 팩 목록 표시
    │
    ▼
[방장] 이모지 팩 채팅방에 추가
    │
    ├── 1. REST API (POST /api/rooms/:id/emoji-packs)
    ├── 2. DB 저장 (RoomEmojiPacks)
    ├── 3. Socket.IO emit('room:emoji:added')
    │
    ▼
[유저] 채팅방 접속
    │
    ├── 1. GET /api/rooms/:id/emoji-packs (팩 목록 조회)
    ├── 2. 로컬 캐시 비교 (이미 다운로드된 팩 스킵)
    ├── 3. CDN에서 미다운로드 팩 자동 다운로드
    ├── 4. AsyncStorage/IndexedDB에 캐시
    │
    ▼
[유저] 이모지 사용 (해당 방에서만 표시)
```

### 2.3 Dependencies

| Component | Depends On | Purpose |
|-----------|-----------|---------|
| Mobile App | packages/shared, React Navigation, Socket.IO Client | 모바일 UI + 네트워크 |
| Web App | packages/shared, React Router, Socket.IO Client | 웹 UI + 네트워크 |
| packages/shared | Zustand, axios, socket.io-client | 공유 로직 |
| REST API | PostgreSQL, Redis, S3, Service Layer | HTTP API 제공 |
| Socket.IO Server | Redis (Pub/Sub), Service Layer | 실시간 메시지 |
| Service Layer | Prisma (ORM), Redis, AWS SDK | 비즈니스 로직 |

---

## 3. Data Model

### 3.1 Entity Definitions

```typescript
// ===== packages/shared/src/types/user.ts =====
interface User {
  id: string;              // UUID v4
  nickname: string;        // 기본 닉네임 (2-20자)
  avatarUrl: string | null; // 프로필 이미지 URL
  deviceId: string;        // 디바이스 식별자 (해시)
  createdAt: Date;
  lastActiveAt: Date;
}

// ===== packages/shared/src/types/room.ts =====
interface Room {
  id: string;              // UUID v4
  title: string;           // 채팅방 제목 (2-50자)
  description: string;     // 설명 (0-500자)
  coverImageUrl: string | null;  // 대문 이미지
  logoImageUrl: string | null;   // 로고 이미지
  hashtags: string[];      // 해시태그 배열 (최대 10개)
  maxMembers: number;      // 최대 인원 (기본 500)
  memberCount: number;     // 현재 인원 (캐시)
  isPublic: boolean;       // 공개/비공개
  createdBy: string;       // 방장 userId
  createdAt: Date;
  updatedAt: Date;
}

type MemberRole = 'owner' | 'admin' | 'member';

interface RoomMember {
  id: string;
  userId: string;
  roomId: string;
  role: MemberRole;        // 역할
  nickname: string;        // 채팅방 내 닉네임 (방별 다름)
  joinedAt: Date;
  isMuted: boolean;        // 뮤트 상태
  mutedUntil: Date | null; // 뮤트 만료 시간
  isBanned: boolean;       // 밴 상태
}

// ===== packages/shared/src/types/message.ts =====
type MessageType = 'text' | 'image' | 'video' | 'file' | 'emoji' | 'system';

interface Message {
  id: string;              // UUID v4
  roomId: string;
  userId: string;
  senderNickname: string;  // 전송 시점 닉네임 스냅샷
  type: MessageType;
  content: string;         // 텍스트 또는 이모지 코드
  metadata: MessageMetadata | null;  // JSONB
  readCount: number;       // 읽은 수
  createdAt: Date;
  deletedAt: Date | null;  // soft delete
}

interface MessageMetadata {
  // 이미지
  imageUrl?: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  // 동영상
  videoUrl?: string;
  videoDuration?: number;
  // 파일
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  fileMimeType?: string;
  // 이모지
  emojiPackId?: string;
  emojiId?: string;
  emojiImageUrl?: string;
}

// ===== packages/shared/src/types/emoji.ts =====
interface EmojiPack {
  id: string;
  name: string;            // 팩 이름 (2-30자)
  description: string;     // 설명 (0-200자)
  creatorId: string;
  thumbnailUrl: string;    // 대표 이미지
  emojiCount: number;      // 이모지 개수
  downloadCount: number;   // 다운로드 수
  isApproved: boolean;     // 승인 상태 (스팸 방지)
  createdAt: Date;
}

interface Emoji {
  id: string;
  packId: string;
  name: string;            // 이모지 이름 (코드)
  imageUrl: string;        // 이미지 URL
  order: number;           // 정렬 순서
}

interface RoomEmojiPack {
  id: string;
  roomId: string;
  packId: string;
  addedBy: string;         // 추가한 방장/부방장 userId
  addedAt: Date;
}

// ===== packages/shared/src/types/block.ts =====
interface UserBlock {
  id: string;
  blockerId: string;       // 차단하는 유저
  blockedId: string;       // 차단당하는 유저
  roomId: string;          // 채팅방 (방 내 차단)
  createdAt: Date;
}
```

### 3.2 Entity Relationships

```
[User] 1 ──── N [RoomMember] N ──── 1 [Room]
  │                                     │
  │ 1 ──── N [Message] N ──── 1 ────────┘
  │
  │ 1 ──── N [EmojiPack] (creator)
  │
  │ 1 ──── N [UserBlock] (blocker)
  │ N ──── 1 [UserBlock] (blocked)

[Room] 1 ──── N [RoomEmojiPack] N ──── 1 [EmojiPack]
                                            │
[EmojiPack] 1 ──── N [Emoji]               │
```

### 3.3 Database Schema (PostgreSQL + Prisma)

```prisma
// prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id           String        @id @default(uuid())
  nickname     String        @db.VarChar(20)
  avatarUrl    String?
  deviceId     String        @unique
  createdAt    DateTime      @default(now()) @map("created_at")
  lastActiveAt DateTime      @default(now()) @map("last_active_at")

  memberships  RoomMember[]
  messages     Message[]
  emojiPacks   EmojiPack[]
  blocksGiven  UserBlock[]   @relation("Blocker")
  blocksReceived UserBlock[] @relation("Blocked")

  @@map("users")
}

model Room {
  id            String          @id @default(uuid())
  title         String          @db.VarChar(50)
  description   String          @default("") @db.VarChar(500)
  coverImageUrl String?         @map("cover_image_url")
  logoImageUrl  String?         @map("logo_image_url")
  hashtags      String[]        @default([])
  maxMembers    Int             @default(500) @map("max_members")
  memberCount   Int             @default(0) @map("member_count")
  isPublic      Boolean         @default(true) @map("is_public")
  createdBy     String          @map("created_by")
  createdAt     DateTime        @default(now()) @map("created_at")
  updatedAt     DateTime        @updatedAt @map("updated_at")

  members       RoomMember[]
  messages      Message[]
  emojiPacks    RoomEmojiPack[]
  blocks        UserBlock[]

  @@index([createdAt])
  @@index([hashtags], type: Gin)
  @@map("rooms")
}

model RoomMember {
  id         String     @id @default(uuid())
  userId     String     @map("user_id")
  roomId     String     @map("room_id")
  role       String     @default("member") @db.VarChar(10) // owner, admin, member
  nickname   String     @db.VarChar(20)
  joinedAt   DateTime   @default(now()) @map("joined_at")
  isMuted    Boolean    @default(false) @map("is_muted")
  mutedUntil DateTime?  @map("muted_until")
  isBanned   Boolean    @default(false) @map("is_banned")

  user       User       @relation(fields: [userId], references: [id])
  room       Room       @relation(fields: [roomId], references: [id], onDelete: Cascade)

  @@unique([userId, roomId])
  @@index([roomId])
  @@map("room_members")
}

model Message {
  id              String    @id @default(uuid())
  roomId          String    @map("room_id")
  userId          String    @map("user_id")
  senderNickname  String    @map("sender_nickname") @db.VarChar(20)
  type            String    @db.VarChar(10) // text, image, video, file, emoji, system
  content         String
  metadata        Json?     @db.JsonB
  readCount       Int       @default(0) @map("read_count")
  createdAt       DateTime  @default(now()) @map("created_at")
  deletedAt       DateTime? @map("deleted_at")

  room            Room      @relation(fields: [roomId], references: [id], onDelete: Cascade)
  user            User      @relation(fields: [userId], references: [id])

  @@index([roomId, createdAt])
  @@index([userId])
  @@map("messages")
}

model EmojiPack {
  id            String          @id @default(uuid())
  name          String          @db.VarChar(30)
  description   String          @default("") @db.VarChar(200)
  creatorId     String          @map("creator_id")
  thumbnailUrl  String          @map("thumbnail_url")
  emojiCount    Int             @default(0) @map("emoji_count")
  downloadCount Int             @default(0) @map("download_count")
  isApproved    Boolean         @default(true) @map("is_approved")
  createdAt     DateTime        @default(now()) @map("created_at")

  creator       User            @relation(fields: [creatorId], references: [id])
  emojis        Emoji[]
  rooms         RoomEmojiPack[]

  @@index([createdAt])
  @@index([downloadCount])
  @@map("emoji_packs")
}

model Emoji {
  id       String    @id @default(uuid())
  packId   String    @map("pack_id")
  name     String    @db.VarChar(30)
  imageUrl String    @map("image_url")
  order    Int       @default(0)

  pack     EmojiPack @relation(fields: [packId], references: [id], onDelete: Cascade)

  @@index([packId])
  @@map("emojis")
}

model RoomEmojiPack {
  id      String    @id @default(uuid())
  roomId  String    @map("room_id")
  packId  String    @map("pack_id")
  addedBy String    @map("added_by")
  addedAt DateTime  @default(now()) @map("added_at")

  room    Room      @relation(fields: [roomId], references: [id], onDelete: Cascade)
  pack    EmojiPack @relation(fields: [packId], references: [id])

  @@unique([roomId, packId])
  @@map("room_emoji_packs")
}

model UserBlock {
  id        String   @id @default(uuid())
  blockerId String   @map("blocker_id")
  blockedId String   @map("blocked_id")
  roomId    String   @map("room_id")
  createdAt DateTime @default(now()) @map("created_at")

  blocker   User     @relation("Blocker", fields: [blockerId], references: [id])
  blocked   User     @relation("Blocked", fields: [blockedId], references: [id])
  room      Room     @relation(fields: [roomId], references: [id], onDelete: Cascade)

  @@unique([blockerId, blockedId, roomId])
  @@index([blockerId, roomId])
  @@map("user_blocks")
}
```

---

## 4. API Specification

### 4.1 REST API Endpoints

#### Auth

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/api/auth/session` | 익명 세션 생성 (JWT 발급) | None |
| POST | `/api/auth/refresh` | 토큰 갱신 | Refresh Token |
| DELETE | `/api/auth/session` | 세션 삭제 (탈퇴) | Required |

#### Rooms

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/api/rooms` | 채팅방 목록 (검색/필터) | Required |
| GET | `/api/rooms/:id` | 채팅방 상세 | Required |
| POST | `/api/rooms` | 채팅방 생성 | Required |
| PATCH | `/api/rooms/:id` | 채팅방 설정 수정 | Owner/Admin |
| DELETE | `/api/rooms/:id` | 채팅방 삭제 | Owner |
| POST | `/api/rooms/:id/join` | 채팅방 참여 | Required |
| POST | `/api/rooms/:id/leave` | 채팅방 탈퇴 | Required |
| GET | `/api/rooms/:id/members` | 멤버 목록 | Required |
| PATCH | `/api/rooms/:id/members/:userId` | 멤버 역할/상태 변경 | Owner/Admin |
| DELETE | `/api/rooms/:id/members/:userId` | 멤버 강퇴 | Owner/Admin |

#### Messages

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/api/rooms/:id/messages` | 메시지 목록 (cursor 기반 페이지네이션) | Required |
| DELETE | `/api/messages/:id` | 메시지 삭제 (본인/Admin) | Required |

#### Emoji

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/api/emoji/packs` | 이모지 팩 목록 (마켓) | Required |
| GET | `/api/emoji/packs/:id` | 이모지 팩 상세 + 이모지 목록 | Required |
| POST | `/api/emoji/packs` | 이모지 팩 업로드 | Required |
| DELETE | `/api/emoji/packs/:id` | 이모지 팩 삭제 (제작자) | Required |
| GET | `/api/rooms/:id/emoji-packs` | 채팅방 이모지 팩 목록 | Required |
| POST | `/api/rooms/:id/emoji-packs` | 채팅방에 이모지 팩 추가 | Owner/Admin |
| DELETE | `/api/rooms/:id/emoji-packs/:packId` | 채팅방에서 이모지 팩 제거 | Owner/Admin |

#### Media

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/api/media/presigned-url` | S3 업로드용 Presigned URL 생성 | Required |
| GET | `/api/rooms/:id/media` | 채팅방 미디어 갤러리 | Required |

#### Users / Blocks

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/api/users/me` | 내 프로필 | Required |
| PATCH | `/api/users/me` | 프로필 수정 | Required |
| POST | `/api/blocks` | 유저 차단 | Required |
| DELETE | `/api/blocks/:id` | 차단 해제 | Required |
| GET | `/api/blocks` | 차단 목록 | Required |

### 4.2 Socket.IO Events

#### Namespace: `/chat`

**Client → Server:**

| Event | Payload | Description |
|-------|---------|-------------|
| `chat:message` | `{ roomId, type, content, metadata? }` | 메시지 전송 |
| `chat:typing` | `{ roomId, isTyping }` | 타이핑 표시 |
| `chat:read` | `{ roomId, messageId }` | 읽음 처리 |
| `room:join` | `{ roomId }` | Socket Room 입장 |
| `room:leave` | `{ roomId }` | Socket Room 퇴장 |

**Server → Client:**

| Event | Payload | Description |
|-------|---------|-------------|
| `chat:message:new` | `Message` | 새 메시지 수신 |
| `chat:message:deleted` | `{ messageId }` | 메시지 삭제 알림 |
| `chat:typing:update` | `{ roomId, userId, nickname, isTyping }` | 타이핑 상태 |
| `chat:read:update` | `{ messageId, readCount }` | 읽음 수 업데이트 |
| `room:member:joined` | `{ roomId, member }` | 새 멤버 입장 |
| `room:member:left` | `{ roomId, userId }` | 멤버 퇴장 |
| `room:member:updated` | `{ roomId, userId, changes }` | 멤버 상태 변경 (뮤트/역할) |
| `room:member:kicked` | `{ roomId, userId }` | 강퇴 알림 |
| `room:emoji:added` | `{ roomId, pack }` | 이모지 팩 추가 알림 |
| `room:emoji:removed` | `{ roomId, packId }` | 이모지 팩 제거 알림 |
| `room:updated` | `{ roomId, changes }` | 채팅방 설정 변경 |

### 4.3 API Response Format

```typescript
// 성공 응답
interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: {
    cursor?: string;       // 다음 페이지 커서
    hasMore?: boolean;
    total?: number;
  };
}

// 에러 응답
interface ApiError {
  success: false;
  error: {
    code: string;          // 에러 코드 (e.g., 'ROOM_NOT_FOUND')
    message: string;       // 사용자 친화적 메시지
    details?: Record<string, string[]>;  // 필드별 에러
  };
}
```

---

## 5. UI/UX Design

### 5.1 Screen Architecture

#### Mobile (React Native)

```
┌─────────────────────────────────────────────┐
│              Bottom Tab Navigator             │
├─────────────┬──────────────┬────────────────┤
│  채팅방 목록  │  이모지 마켓  │    내 프로필    │
│  (홈 탭)     │              │               │
└──────┬──────┴──────┬───────┴───────┬────────┘
       │             │               │
       ▼             ▼               ▼
  ┌─────────┐  ┌──────────┐   ┌──────────┐
  │채팅방    │  │이모지 팩  │   │프로필     │
  │상세/검색 │  │상세      │   │수정      │
  │         │  │          │   │차단 목록  │
  └────┬────┘  └──────────┘   └──────────┘
       │
       ▼
  ┌─────────┐
  │채팅 화면 │──▶ 채팅방 설정 / 멤버 관리
  │         │──▶ 미디어 갤러리
  │         │──▶ 이모지 선택기
  └─────────┘
```

#### PC Web

```
┌──────────────────────────────────────────────────────────┐
│  Header: 로고 | 검색 | 프로필                              │
├──────────┬───────────────────────────────┬───────────────┤
│          │                               │               │
│ 사이드바  │      메인 콘텐츠 영역          │  우측 패널    │
│          │                               │  (선택적)     │
│ - 채팅방  │  [채팅방 목록]                 │               │
│   목록    │  또는                         │  - 멤버 목록  │
│          │  [채팅 화면]                   │  - 채팅방 설정│
│ - 이모지  │  또는                         │  - 미디어     │
│   마켓    │  [이모지 마켓]                 │    갤러리     │
│          │                               │               │
│ - 설정    │                               │               │
│          │                               │               │
├──────────┴───────────────────────────────┴───────────────┤
│  입력 영역: [이모지] [파일첨부] [텍스트 입력...] [전송]      │
└──────────────────────────────────────────────────────────┘
```

### 5.2 핵심 화면 레이아웃

#### 채팅 화면 (Mobile)

```
┌─────────────────────────────┐
│ ← 채팅방 제목       ☰ 설정  │  ◀ Header (48dp)
├─────────────────────────────┤
│                             │
│  ┌───────────────────┐      │
│  │ 닉네임 12:30      │      │  ◀ 상대방 메시지 (좌측)
│  │ 안녕하세요~        │      │
│  └───────────────────┘      │
│                             │
│      ┌───────────────────┐  │
│      │          12:31  2 │  │  ◀ 내 메시지 (우측) + 읽음 수
│      │ 반갑습니다!       │  │
│      └───────────────────┘  │
│                             │
│  ┌───────────────────┐      │
│  │ 닉네임 12:32      │      │
│  │ [커스텀 이모지 🎉]  │      │  ◀ 이모지 메시지
│  └───────────────────┘      │
│                             │
│  ┌───────────────────┐      │
│  │ 닉네임 12:33      │      │
│  │ 📷 [사진 미리보기]  │      │  ◀ 이미지 메시지
│  └───────────────────┘      │
│                             │
├─────────────────────────────┤
│ [😊] [📎] [텍스트 입력...] [➤] │  ◀ 입력 바 (56dp)
└─────────────────────────────┘
│ ← 이모지 패널 (토글)        │  ◀ 이모지 선택기
│ [기본] [팩1] [팩2]          │
│ 😀😃😄😁😆😅🤣😂           │
└─────────────────────────────┘
```

#### 이모지 마켓 (Mobile)

```
┌─────────────────────────────┐
│ ← 이모지 마켓      🔍 검색   │
├─────────────────────────────┤
│ 인기 이모지 팩               │
│ ┌──────┐ ┌──────┐ ┌──────┐ │
│ │ 팩1  │ │ 팩2  │ │ 팩3  │ │
│ │ [img]│ │ [img]│ │ [img]│ │
│ │ 이름  │ │ 이름  │ │ 이름  │ │
│ │ ⬇ 1.2k│ │ ⬇ 980│ │ ⬇ 850│ │
│ └──────┘ └──────┘ └──────┘ │
├─────────────────────────────┤
│ 최신 이모지 팩               │
│ ┌──────────────────────┐    │
│ │ [썸네일] 팩이름        │    │
│ │          설명...      │    │
│ │          이모지 12개   │    │
│ └──────────────────────┘    │
│ ┌──────────────────────┐    │
│ │ [썸네일] 팩이름        │    │
│ │          설명...      │    │
│ └──────────────────────┘    │
├─────────────────────────────┤
│ [+ 이모지 팩 만들기]         │
└─────────────────────────────┘
```

### 5.3 Design System - 블랙 & 화이트 테마

```typescript
// packages/shared/src/theme/colors.ts

export const colors = {
  // === Dark Theme (Default) ===
  dark: {
    background: {
      primary: '#000000',      // 메인 배경
      secondary: '#111111',    // 카드/섹션 배경
      tertiary: '#1A1A1A',     // 입력 필드 배경
      elevated: '#222222',     // 모달/팝업 배경
    },
    text: {
      primary: '#FFFFFF',      // 제목/본문
      secondary: '#999999',    // 설명/서브텍스트
      tertiary: '#666666',     // 비활성 텍스트
      inverse: '#000000',      // 반전 텍스트
    },
    border: {
      primary: '#333333',      // 구분선
      secondary: '#222222',    // 연한 구분선
      focus: '#FFFFFF',        // 포커스 보더
    },
    bubble: {
      mine: '#FFFFFF',         // 내 메시지 버블
      mineText: '#000000',     // 내 메시지 텍스트
      other: '#1A1A1A',        // 상대 메시지 버블
      otherText: '#FFFFFF',    // 상대 메시지 텍스트
    },
    accent: '#FFFFFF',         // 강조 (버튼, 링크)
    error: '#FF4444',
    success: '#44FF44',
    warning: '#FFAA00',
  },

  // === Light Theme ===
  light: {
    background: {
      primary: '#FFFFFF',
      secondary: '#F5F5F5',
      tertiary: '#EEEEEE',
      elevated: '#FFFFFF',
    },
    text: {
      primary: '#000000',
      secondary: '#666666',
      tertiary: '#999999',
      inverse: '#FFFFFF',
    },
    border: {
      primary: '#DDDDDD',
      secondary: '#EEEEEE',
      focus: '#000000',
    },
    bubble: {
      mine: '#000000',
      mineText: '#FFFFFF',
      other: '#F0F0F0',
      otherText: '#000000',
    },
    accent: '#000000',
    error: '#CC0000',
    success: '#008800',
    warning: '#CC8800',
  },
};

// === Typography ===
export const typography = {
  heading1: { fontSize: 24, fontWeight: '700', lineHeight: 32 },
  heading2: { fontSize: 20, fontWeight: '600', lineHeight: 28 },
  heading3: { fontSize: 16, fontWeight: '600', lineHeight: 24 },
  body: { fontSize: 14, fontWeight: '400', lineHeight: 20 },
  caption: { fontSize: 12, fontWeight: '400', lineHeight: 16 },
  small: { fontSize: 10, fontWeight: '400', lineHeight: 14 },
};

// === Spacing ===
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

// === Border Radius ===
export const radius = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
};
```

### 5.4 Component List

| Component | Location | Responsibility |
|-----------|----------|----------------|
| **공통** | | |
| `Avatar` | `packages/shared/src/components/Avatar` | 유저 아바타 표시 |
| `Badge` | `packages/shared/src/components/Badge` | 알림 뱃지 |
| `Button` | `packages/shared/src/components/Button` | 공통 버튼 |
| `Input` | `packages/shared/src/components/Input` | 텍스트 입력 |
| `Modal` | `packages/shared/src/components/Modal` | 모달/바텀시트 |
| `Toast` | `packages/shared/src/components/Toast` | 토스트 알림 |
| **채팅** | | |
| `ChatScreen` | `features/chat/screens/ChatScreen` | 채팅 메인 화면 |
| `MessageList` | `features/chat/components/MessageList` | 메시지 목록 (가상 스크롤) |
| `MessageBubble` | `features/chat/components/MessageBubble` | 메시지 버블 |
| `MessageInput` | `features/chat/components/MessageInput` | 메시지 입력 바 |
| `MediaMessage` | `features/chat/components/MediaMessage` | 이미지/동영상 메시지 |
| `EmojiPicker` | `features/chat/components/EmojiPicker` | 이모지 선택 패널 |
| **채팅방** | | |
| `RoomListScreen` | `features/room/screens/RoomListScreen` | 채팅방 목록 |
| `RoomCard` | `features/room/components/RoomCard` | 채팅방 카드 |
| `RoomCreateModal` | `features/room/components/RoomCreateModal` | 채팅방 생성 |
| `RoomSettingsScreen` | `features/room/screens/RoomSettingsScreen` | 채팅방 설정 |
| `MemberListScreen` | `features/room/screens/MemberListScreen` | 멤버 관리 |
| `MemberRoleSheet` | `features/room/components/MemberRoleSheet` | 역할 변경 시트 |
| **이모지** | | |
| `EmojiMarketScreen` | `features/emoji/screens/EmojiMarketScreen` | 이모지 마켓 |
| `EmojiPackCard` | `features/emoji/components/EmojiPackCard` | 이모지 팩 카드 |
| `EmojiPackDetail` | `features/emoji/screens/EmojiPackDetail` | 이모지 팩 상세 |
| `EmojiUploadScreen` | `features/emoji/screens/EmojiUploadScreen` | 이모지 팩 업로드 |
| **유저** | | |
| `ProfileScreen` | `features/user/screens/ProfileScreen` | 프로필 화면 |
| `BlockListScreen` | `features/user/screens/BlockListScreen` | 차단 목록 |

### 5.5 User Flow

```
[앱 시작]
    │
    ▼
[익명 세션 자동 생성] ──▶ [닉네임 설정 (최초 1회)]
    │
    ▼
[채팅방 목록 (홈)]
    │
    ├── [검색] ──▶ [검색 결과] ──▶ [채팅방 참여]
    │
    ├── [채팅방 생성] ──▶ [제목/설명/해시태그/이미지 설정] ──▶ [채팅방 입장]
    │
    ├── [채팅방 선택] ──▶ [채팅 화면]
    │                       │
    │                       ├── [메시지 전송] (텍스트/이모지/미디어)
    │                       ├── [이모지 선택기] ──▶ [기본 이모지 / 채팅방 커스텀 이모지]
    │                       ├── [파일 첨부] ──▶ [사진/동영상/파일 선택] ──▶ [업로드]
    │                       ├── [유저 프로필 탭] ──▶ [차단/차단해제]
    │                       └── [채팅방 설정 ☰]
    │                               │
    │                               ├── [채팅방 정보 수정] (방장/부방장)
    │                               ├── [멤버 관리] ──▶ [역할 변경/강퇴/밴/뮤트]
    │                               ├── [이모지 팩 관리] ──▶ [마켓에서 추가/제거]
    │                               └── [미디어 갤러리]
    │
    ├── [이모지 마켓 탭]
    │       │
    │       ├── [이모지 팩 탐색/검색]
    │       ├── [이모지 팩 상세 보기]
    │       └── [이모지 팩 업로드]
    │
    └── [프로필 탭]
            │
            ├── [닉네임/아바타 수정]
            ├── [차단 목록 관리]
            └── [테마 전환 (다크/라이트)]
```

---

## 6. Error Handling

### 6.1 Error Code Definition

| Code | Error Code | Message | Handling |
|------|-----------|---------|----------|
| 400 | `VALIDATION_ERROR` | 입력값이 올바르지 않습니다 | 필드별 에러 표시 |
| 401 | `SESSION_EXPIRED` | 세션이 만료되었습니다 | 자동 갱신 시도 → 실패 시 새 세션 |
| 403 | `PERMISSION_DENIED` | 권한이 없습니다 | Toast 알림 |
| 403 | `USER_MUTED` | 현재 발언이 제한되어 있습니다 | 뮤트 해제 시간 표시 |
| 403 | `USER_BANNED` | 이 채팅방에서 차단되었습니다 | 채팅방 목록으로 이동 |
| 404 | `ROOM_NOT_FOUND` | 채팅방을 찾을 수 없습니다 | 채팅방 목록으로 이동 |
| 409 | `ALREADY_MEMBER` | 이미 참여 중인 채팅방입니다 | 해당 채팅방으로 이동 |
| 413 | `FILE_TOO_LARGE` | 파일 크기가 초과되었습니다 (최대 100MB) | Toast 알림 |
| 429 | `RATE_LIMITED` | 요청이 너무 많습니다. 잠시 후 시도하세요 | 재시도 타이머 표시 |
| 500 | `INTERNAL_ERROR` | 서버 오류가 발생했습니다 | 재시도 버튼 |

### 6.2 Socket Error Handling

```typescript
// 연결 에러
socket.on('connect_error', () => {
  // 자동 재연결 (exponential backoff)
  // 오프라인 메시지 큐에 저장
});

// 메시지 전송 실패
socket.on('chat:message:error', (error) => {
  // 메시지 상태 → '전송 실패'
  // 재전송 버튼 표시
});
```

---

## 7. Security Considerations

- [x] **Input Validation**: Zod 스키마 기반 서버측 검증 + DOMPurify (XSS 방지)
- [x] **Authentication**: JWT (Access 15min + Refresh 7day), HttpOnly Cookie
- [x] **Authorization**: 역할 기반 미들웨어 (owner > admin > member)
- [x] **HTTPS**: TLS 1.3 필수, WSS (Secure WebSocket)
- [x] **Rate Limiting**: Redis 기반 IP + User별 제한
  - 메시지: 30/min per user per room
  - API: 100/min per IP
  - 파일 업로드: 10/min per user
- [x] **File Security**: 파일 타입 화이트리스트, 최대 100MB, 악성 파일 스캔
- [x] **SQL Injection**: Prisma ORM 파라미터 바인딩
- [x] **Anonymity**: deviceId는 SHA-256 해시 저장, IP 미저장
- [x] **CORS**: 허용 도메인 화이트리스트

---

## 8. Test Plan

### 8.1 Test Scope

| Type | Target | Tool |
|------|--------|------|
| Unit Test | Service Layer, Utils | Vitest |
| Integration Test | REST API Endpoints | Vitest + Supertest |
| Socket Test | Socket.IO Events | Vitest + socket.io-client |
| E2E Test | 주요 사용자 시나리오 | Playwright (Web) / Detox (Mobile) |

### 8.2 Key Test Cases

**채팅 핵심:**
- [ ] 채팅방 생성 → 참여 → 메시지 전송 → 수신 확인
- [ ] 동시 3+ 유저 채팅 시 메시지 순서 보장
- [ ] 연결 끊김 → 재연결 → 미수신 메시지 동기화

**이모지 시스템:**
- [ ] 이모지 팩 업로드 → 마켓 표시 → 채팅방 추가 → 자동 다운로드
- [ ] 채팅방별 이모지 격리 확인 (다른 방에서 미표시)

**관리 기능:**
- [ ] 방장의 멤버 강퇴/밴/뮤트 → 대상 유저 실시간 반영
- [ ] 권한 없는 유저의 관리 기능 접근 차단

**차단:**
- [ ] 유저 차단 → 해당 유저 메시지 숨김
- [ ] 차단 해제 → 메시지 다시 표시

---

## 9. Clean Architecture

### 9.1 Layer Structure

| Layer | Responsibility | Location |
|-------|---------------|----------|
| **Presentation** | UI 컴포넌트, 화면, 네비게이션 | `apps/mobile/src/`, `apps/web/src/` |
| **Application** | 비즈니스 로직, Zustand 스토어, 커스텀 훅 | `packages/shared/src/stores/`, `*/hooks/` |
| **Domain** | 엔티티 타입, 비즈니스 규칙, 상수 | `packages/shared/src/types/`, `*/constants/` |
| **Infrastructure** | API 클라이언트, Socket 클라이언트, Storage | `packages/shared/src/services/` |

### 9.2 Feature Layer Assignment

| Component | Layer | Location |
|-----------|-------|----------|
| ChatScreen, MessageBubble | Presentation | `apps/*/src/features/chat/` |
| useChatStore, useMessages | Application | `packages/shared/src/stores/chat.ts` |
| Message, Room, User types | Domain | `packages/shared/src/types/` |
| apiClient, socketClient | Infrastructure | `packages/shared/src/services/` |

---

## 10. Coding Convention Reference

### 10.1 Naming Conventions

| Target | Rule | Example |
|--------|------|---------|
| Components | PascalCase | `MessageBubble`, `RoomCard` |
| Hooks | camelCase, use- prefix | `useMessages()`, `useChatStore()` |
| Functions | camelCase | `sendMessage()`, `joinRoom()` |
| Constants | UPPER_SNAKE_CASE | `MAX_FILE_SIZE`, `SOCKET_EVENTS` |
| Types/Interfaces | PascalCase | `Message`, `RoomMember` |
| Files (component) | PascalCase.tsx | `MessageBubble.tsx` |
| Files (utility) | camelCase.ts | `formatDate.ts` |
| Folders | kebab-case | `emoji-market/`, `chat-room/` |
| DB columns | snake_case | `created_at`, `room_id` |
| API paths | kebab-case | `/api/emoji-packs`, `/api/rooms` |
| Socket events | namespace:action | `chat:message`, `room:join` |

### 10.2 Environment Variables

| Prefix | Purpose | Scope |
|--------|---------|-------|
| `EXPO_PUBLIC_` | 모바일 클라이언트 공개 변수 | Mobile Client |
| `VITE_` | 웹 클라이언트 공개 변수 | Web Client |
| `DATABASE_` | DB 연결 | Server only |
| `REDIS_` | Redis 연결 | Server only |
| `AWS_` | AWS 서비스 | Server only |
| `JWT_` | 인증 시크릿 | Server only |

---

## 11. Implementation Guide

### 11.1 Monorepo File Structure

```
mobile_chat_2/
├── apps/
│   ├── mobile/                          # React Native (Expo)
│   │   ├── app/                         # Expo Router
│   │   │   ├── (tabs)/
│   │   │   │   ├── index.tsx            # 채팅방 목록 (홈)
│   │   │   │   ├── emoji-market.tsx     # 이모지 마켓
│   │   │   │   └── profile.tsx          # 프로필
│   │   │   ├── room/
│   │   │   │   ├── [id].tsx             # 채팅 화면
│   │   │   │   ├── [id]/settings.tsx    # 채팅방 설정
│   │   │   │   └── [id]/members.tsx     # 멤버 관리
│   │   │   ├── emoji/
│   │   │   │   ├── [id].tsx             # 이모지 팩 상세
│   │   │   │   └── upload.tsx           # 이모지 업로드
│   │   │   └── _layout.tsx
│   │   ├── src/
│   │   │   └── components/              # 모바일 전용 컴포넌트
│   │   ├── app.json
│   │   └── package.json
│   │
│   └── web/                             # React Web (Vite)
│       ├── src/
│       │   ├── pages/                   # 페이지 컴포넌트
│       │   ├── components/              # 웹 전용 컴포넌트
│       │   ├── layouts/                 # 레이아웃 (사이드바 등)
│       │   └── main.tsx
│       ├── index.html
│       └── package.json
│
├── packages/
│   └── shared/                          # 공유 패키지
│       ├── src/
│       │   ├── types/                   # TypeScript 타입
│       │   │   ├── user.ts
│       │   │   ├── room.ts
│       │   │   ├── message.ts
│       │   │   ├── emoji.ts
│       │   │   └── index.ts
│       │   ├── stores/                  # Zustand 스토어
│       │   │   ├── auth.store.ts
│       │   │   ├── chat.store.ts
│       │   │   ├── room.store.ts
│       │   │   ├── emoji.store.ts
│       │   │   └── user.store.ts
│       │   ├── services/                # API/Socket 클라이언트
│       │   │   ├── api.client.ts        # axios 인스턴스
│       │   │   ├── socket.client.ts     # Socket.IO 클라이언트
│       │   │   ├── auth.service.ts
│       │   │   ├── room.service.ts
│       │   │   ├── message.service.ts
│       │   │   ├── emoji.service.ts
│       │   │   ├── media.service.ts
│       │   │   └── block.service.ts
│       │   ├── hooks/                   # 공유 커스텀 훅
│       │   │   ├── useAuth.ts
│       │   │   ├── useChat.ts
│       │   │   ├── useRoom.ts
│       │   │   └── useEmoji.ts
│       │   ├── theme/                   # 테마 시스템
│       │   │   ├── colors.ts
│       │   │   ├── typography.ts
│       │   │   └── ThemeProvider.tsx
│       │   ├── utils/                   # 유틸리티
│       │   │   ├── format.ts
│       │   │   ├── validate.ts
│       │   │   └── storage.ts
│       │   └── constants/
│       │       ├── socket-events.ts
│       │       └── config.ts
│       └── package.json
│
├── server/                              # Backend
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/
│   ├── src/
│   │   ├── index.ts                     # 서버 엔트리
│   │   ├── app.ts                       # Express 앱 설정
│   │   ├── routes/
│   │   │   ├── auth.routes.ts
│   │   │   ├── room.routes.ts
│   │   │   ├── message.routes.ts
│   │   │   ├── emoji.routes.ts
│   │   │   ├── media.routes.ts
│   │   │   ├── block.routes.ts
│   │   │   └── index.ts
│   │   ├── socket/
│   │   │   ├── index.ts                 # Socket.IO 설정
│   │   │   ├── chat.handler.ts
│   │   │   ├── presence.handler.ts
│   │   │   └── middleware.ts
│   │   ├── services/
│   │   │   ├── auth.service.ts
│   │   │   ├── room.service.ts
│   │   │   ├── message.service.ts
│   │   │   ├── emoji.service.ts
│   │   │   ├── media.service.ts
│   │   │   └── block.service.ts
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts
│   │   │   ├── role.middleware.ts
│   │   │   ├── rate-limit.middleware.ts
│   │   │   ├── validate.middleware.ts
│   │   │   └── error.middleware.ts
│   │   ├── validators/
│   │   │   ├── auth.schema.ts           # Zod schemas
│   │   │   ├── room.schema.ts
│   │   │   ├── message.schema.ts
│   │   │   └── emoji.schema.ts
│   │   ├── lib/
│   │   │   ├── prisma.ts
│   │   │   ├── redis.ts
│   │   │   └── s3.ts
│   │   └── utils/
│   │       ├── jwt.ts
│   │       └── hash.ts
│   ├── tsconfig.json
│   └── package.json
│
├── docker-compose.yml                   # PostgreSQL + Redis
├── package.json                         # Workspace root
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── docs/
    ├── 01-plan/
    ├── 02-design/
    └── ...
```

### 11.2 Implementation Order

#### Phase 1 - MVP Core (필수 기반)

```
1.  [x] 프로젝트 초기화
    1.1 [ ] pnpm workspace + TypeScript 설정
    1.2 [ ] packages/shared 구조 생성
    1.3 [ ] server 프로젝트 초기화 (Express + Socket.IO)
    1.4 [ ] apps/mobile 초기화 (Expo + React Native)
    1.5 [ ] apps/web 초기화 (Vite + React)
    1.6 [ ] Docker Compose (PostgreSQL + Redis)
    1.7 [ ] Prisma 스키마 정의 + 초기 마이그레이션
    1.8 [ ] ESLint + Prettier 설정

2.  [ ] 인증 시스템
    2.1 [ ] JWT 유틸리티 (생성/검증/갱신)
    2.2 [ ] POST /api/auth/session (익명 세션 생성)
    2.3 [ ] Auth Middleware (REST + Socket)
    2.4 [ ] 클라이언트 auth.store + auth.service

3.  [ ] 테마 시스템
    3.1 [ ] colors.ts + typography.ts 정의
    3.2 [ ] ThemeProvider 구현 (다크/라이트 전환)
    3.3 [ ] 공통 UI 컴포넌트 (Button, Input, Avatar, Modal)

4.  [ ] 채팅방 CRUD
    4.1 [ ] Room REST API (생성/목록/상세/수정/삭제)
    4.2 [ ] Room 참여/탈퇴 API
    4.3 [ ] room.store + room.service (클라이언트)
    4.4 [ ] RoomListScreen + RoomCard 컴포넌트
    4.5 [ ] RoomCreateModal 컴포넌트

5.  [ ] 실시간 채팅
    5.1 [ ] Socket.IO 서버 설정 (Redis Adapter)
    5.2 [ ] chat.handler (message, typing, read)
    5.3 [ ] socket.client (클라이언트)
    5.4 [ ] chat.store + useChat 훅
    5.5 [ ] ChatScreen + MessageList + MessageBubble + MessageInput
```

#### Phase 2 - 채팅방 관리

```
6.  [ ] 역할/권한 시스템
    6.1 [ ] role.middleware (owner/admin/member 검증)
    6.2 [ ] PATCH /api/rooms/:id/members/:userId (역할 변경)
    6.3 [ ] DELETE /api/rooms/:id/members/:userId (강퇴)
    6.4 [ ] 뮤트/밴 기능 (mutedUntil 타이머)
    6.5 [ ] MemberListScreen + MemberRoleSheet

7.  [ ] 채팅방 설정
    7.1 [ ] 채팅방 이미지 업로드 (대문/로고)
    7.2 [ ] 해시태그 검색 인덱스 (PostgreSQL GIN)
    7.3 [ ] RoomSettingsScreen
    7.4 [ ] 채팅방 검색 UI

8.  [ ] 유저 차단
    8.1 [ ] Block REST API (차단/해제/목록)
    8.2 [ ] 클라이언트 차단 필터링 로직
    8.3 [ ] BlockListScreen
```

#### Phase 3 - 미디어

```
9.  [ ] 미디어 전송
    9.1 [ ] S3 Presigned URL 생성 API
    9.2 [ ] 이미지 전송 (썸네일 생성 + CDN)
    9.3 [ ] 동영상 전송 (썸네일 + 스트리밍)
    9.4 [ ] 파일 전송 (100MB 제한)
    9.5 [ ] MediaMessage 컴포넌트
    9.6 [ ] 미디어 갤러리
```

#### Phase 4 - 이모지

```
10. [ ] 이모지 시스템
    10.1 [ ] 기본 유니코드 이모지 피커
    10.2 [ ] EmojiPack REST API (CRUD + 마켓)
    10.3 [ ] 이모지 팩 업로드 (이미지 → S3)
    10.4 [ ] 채팅방 이모지 팩 추가/제거 API
    10.5 [ ] 자동 다운로드 + 로컬 캐싱 로직
    10.6 [ ] 채팅방별 이모지 격리
    10.7 [ ] EmojiPicker (기본 + 커스텀 탭)
    10.8 [ ] EmojiMarketScreen + EmojiUploadScreen
```

#### Phase 5 - 최적화

```
11. [ ] 크로스플랫폼 최적화
    11.1 [ ] MessageList 가상 스크롤 최적화
    11.2 [ ] 이미지 캐싱 (react-native-fast-image / web cache)
    11.3 [ ] 웹 반응형 레이아웃 (사이드바 + 메인)
    11.4 [ ] 오프라인 메시지 큐
    11.5 [ ] 성능 프로파일링 + 병목 해소
```

### 11.3 Tech Stack Summary

| Category | Technology | Version |
|----------|-----------|---------|
| **Runtime** | Node.js | 20 LTS |
| **Package Manager** | pnpm | 9.x |
| **Mobile** | React Native (Expo) | SDK 52 |
| **Web** | React + Vite | React 19, Vite 6 |
| **Server** | Express.js | 4.x |
| **Real-time** | Socket.IO | 4.x |
| **ORM** | Prisma | 6.x |
| **Database** | PostgreSQL | 16 |
| **Cache** | Redis | 7.x |
| **Storage** | AWS S3 + CloudFront | - |
| **State** | Zustand | 5.x |
| **API Client** | TanStack Query + axios | 5.x / 1.x |
| **Validation** | Zod | 3.x |
| **Auth** | jsonwebtoken | 9.x |
| **Navigation** | Expo Router | 4.x |
| **Styling (Web)** | Tailwind CSS | 4.x |
| **Testing** | Vitest + Supertest | 3.x |
| **Containerization** | Docker Compose | - |

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-02-07 | Initial design document | AI Assistant |
