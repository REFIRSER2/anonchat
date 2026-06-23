# Anonymous Chat - Design vs Implementation Gap Analysis Report

> **Summary**: anonymous-chat 설계 문서와 실제 구현 코드 간의 차이 분석
>
> **Feature**: anonymous-chat
> **Design Document**: `docs/02-design/features/anonymous-chat.design.md`
> **Plan Document**: `docs/01-plan/features/anonymous-chat.plan.md`
> **Analysis Date**: 2026-02-07
> **Status**: Complete (Iteration 1 Re-analysis)

---

## Iteration 1 Results

### Summary

Iteration 1에서 8개의 주요 갭이 수정되어, Overall Match Rate가 **78% -> 89%** 로 개선되었습니다.

### Resolved Gaps

| Gap ID | Category | Item | Status | Verification |
|--------|----------|------|:------:|-------------|
| G-01 | Server Route | Emoji Routes | RESOLVED | `server/src/routes/emoji.routes.ts` - 7 endpoints, `server/src/services/emoji.service.ts` - 7 functions, `server/src/validators/emoji.schema.ts` - Zod schemas |
| G-02 | Server Route | Media Routes | RESOLVED | `server/src/routes/media.routes.ts` - 2 endpoints, `server/src/services/media.service.ts` - 2 functions, `server/src/lib/s3.ts` - S3 client with presigned URLs |
| G-03 | Server Route | User Routes | RESOLVED | `server/src/routes/user.routes.ts` - GET/PATCH /me, `server/src/services/user.service.ts` - 2 functions |
| G-04 | Server Service | EmojiService | RESOLVED | Merged into G-01 resolution |
| G-05 | Server Service | MediaService | RESOLVED | Merged into G-02 resolution |
| G-06 | Server Lib | S3 Client | RESOLVED | Merged into G-02 resolution |
| G-07 | Socket | Missing events | PARTIALLY RESOLVED | 4/6 events now emitted (`chat:message:deleted`, `room:member:updated`, `room:member:kicked`, `room:updated`). Still missing: `room:emoji:added`, `room:emoji:removed` |
| G-08 | Security | Rate Limiting | RESOLVED | `server/src/middleware/rate-limit.middleware.ts` - Redis-based, `apiLimiter` applied globally in `app.ts` |
| G-09 | Security | DeviceId Hashing | RESOLVED | `server/src/utils/hash.ts` - SHA-256, used in `auth.service.ts` |
| G-14 | Data Model | GIN Index | RESOLVED | `server/prisma/schema.prisma` line 47: `@@index([hashtags], type: Gin)` |

### New Issues Found in Iteration 1

| Issue | Category | Severity | Description |
|-------|----------|----------|-------------|
| N-01 | API Path | **Major** | 3개 Room Emoji 엔드포인트 URL 경로 불일치. 설계/클라이언트: `/api/rooms/:id/emoji-packs`, 서버 실제: `/api/emoji/rooms/:id/packs`. 런타임 시 404 발생. |
| N-02 | API Path | **Major** | Room Media Gallery 엔드포인트 URL 경로 불일치. 설계/클라이언트: `/api/rooms/:id/media`, 서버 실제: `/api/media/rooms/:id/media`. 런타임 시 404 발생. |
| N-03 | Security | **Minor** | `messageLimiter`(30/min), `uploadLimiter`(10/min)가 정의만 되어 있고 실제 라우트에 적용되지 않음. `apiLimiter`(100/min)만 글로벌 적용. |

### Score Comparison

| Category | v1.0 (Before) | v1.1 (After) | Delta | Key Changes |
|----------|:-----:|:-----:|:-----:|-------------|
| Data Model | 96% | **100%** | +4% | GIN index added (G-14) |
| REST API Endpoints | 64% | **90%** | +26% | Emoji/Media/User routes added (G-01~G-03). URL path mismatch on 4 endpoints (N-01, N-02) |
| Socket.IO Events | 73% | **87%** | +14% | 4 events now emitted from REST routes (G-07). 2 emoji events still missing |
| Services/Logic | 72% | **95%** | +23% | All 7 services implemented. Emoji schema added |
| Shared Types | 100% | 100% | 0% | -- |
| Client Services | 100% | 100% | 0% | -- |
| Stores | 100% | 100% | 0% | -- |
| Theme/Design System | 100% | 100% | 0% | -- |
| UI/UX Web | 60% | 60% | 0% | No changes (still mock data) |
| UI/UX Mobile | 55% | 55% | 0% | No changes (still mock data) |
| Security/Auth | 85% | **93%** | +8% | Rate limiting (G-08), hash (G-09), S3 (G-06) added |
| Error Handling | 90% | **95%** | +5% | FILE_TOO_LARGE, RATE_LIMITED now functional |
| **Overall** | **78%** | **89%** | **+11%** | |

---

## 1. Overall Scores

| Category | Score | Status | Notes |
|----------|:-----:|:------:|-------|
| Data Model | 100% | PASS | Prisma schema 100% matches design including GIN index. |
| REST API Endpoints | 90% | PASS | 29/29 endpoints implemented. 4 endpoints have URL path mismatch (room emoji 3 + room media 1). |
| Socket.IO Events | 87% | WARN | 14/16 events matched. `room:emoji:added/removed` still not emitted. `/presence`, `/notify` namespaces missing. |
| Services/Business Logic | 95% | PASS | 7/7 server services implemented. All Zod schemas present. |
| Shared Types | 100% | PASS | All 8 entity types match design exactly. |
| Shared Client Services | 100% | PASS | All 7 client service files implemented with full API coverage. |
| Shared Stores | 100% | PASS | All 5 Zustand stores implemented per design. |
| Theme/Design System | 100% | PASS | Colors, typography, spacing, radius all match design. |
| UI/UX - Web | 60% | WARN | Core screens present but use mock data. No API integration. |
| UI/UX - Mobile | 55% | WARN | Core tabs + chat screen present. Missing sub-screens. Mock data only. |
| Security/Auth | 93% | PASS | JWT, auth, role, rate limiting, S3, hash all implemented. DOMPurify missing. |
| Error Handling | 95% | PASS | All design error codes functional including FILE_TOO_LARGE and RATE_LIMITED. |
| **Overall Match Rate** | **89%** | **WARN** | |

---

## 2. Data Model Comparison (Score: 100%)

### 2.1 Entity Match

| Entity | Design | Prisma Schema | Status |
|--------|:------:|:------------:|:------:|
| User | O | O | MATCH |
| Room | O | O | MATCH |
| RoomMember | O | O | MATCH |
| Message | O | O | MATCH |
| EmojiPack | O | O | MATCH |
| Emoji | O | O | MATCH |
| RoomEmojiPack | O | O | MATCH |
| UserBlock | O | O | MATCH |

### 2.2 Field-Level Comparison

All 8 entities have been verified field-by-field. Every field in the design document is present in the Prisma schema with the correct type, constraints, and relations. Key verifications:

- User: `id`, `nickname(VarChar 20)`, `avatarUrl?`, `deviceId(@unique)`, `createdAt`, `lastActiveAt` -- all match
- Room: All 11 fields match including `hashtags(String[])`, `maxMembers(default 500)`, `isPublic(default true)`
- RoomMember: `role(VarChar 10)`, `isMuted`, `mutedUntil?`, `isBanned` -- all match
- Message: `senderNickname`, `type(VarChar 10)`, `metadata(JsonB)`, `readCount`, `deletedAt?` -- all match
- EmojiPack: `emojiCount`, `downloadCount`, `isApproved(default true)` -- all match
- Emoji: `packId`, `name`, `imageUrl`, `order` -- all match
- RoomEmojiPack: `@@unique([roomId, packId])` -- match
- UserBlock: `@@unique([blockerId, blockedId, roomId])` -- match

### 2.3 Indexes

| Index | Design | Implementation | Status |
|-------|:------:|:--------------:|:------:|
| Room.createdAt | O | O | MATCH |
| Room.hashtags (GIN) | O | O (`schema.prisma:47`) | MATCH [FIXED in Iteration 1] |
| RoomMember.roomId | O | O | MATCH |
| RoomMember.(userId, roomId) unique | O | O | MATCH |
| Message.(roomId, createdAt) | O | O | MATCH |
| Message.userId | O | O | MATCH |
| EmojiPack.createdAt | O | O | MATCH |
| EmojiPack.downloadCount | O | O | MATCH |
| Emoji.packId | O | O | MATCH |
| RoomEmojiPack.(roomId, packId) unique | O | O | MATCH |
| UserBlock.(blockerId, blockedId, roomId) unique | O | O | MATCH |
| UserBlock.(blockerId, roomId) | O | O | MATCH |

### 2.4 Gaps Found

None. All data model elements match design perfectly.

---

## 3. REST API Endpoints Comparison (Score: 90%)

### 3.1 Auth Endpoints (3/3 = 100%)

| Method | Path | Design | Implementation | Status |
|--------|------|:------:|:--------------:|:------:|
| POST | `/api/auth/session` | O | O (`auth.routes.ts`) | MATCH |
| POST | `/api/auth/refresh` | O | O (`auth.routes.ts`) | MATCH |
| DELETE | `/api/auth/session` | O | O (`auth.routes.ts`) | MATCH |

### 3.2 Room Endpoints (10/10 = 100%)

| Method | Path | Design | Implementation | Status |
|--------|------|:------:|:--------------:|:------:|
| GET | `/api/rooms` | O | O (`room.routes.ts`) | MATCH |
| GET | `/api/rooms/:id` | O | O (`room.routes.ts`) | MATCH |
| POST | `/api/rooms` | O | O (`room.routes.ts`) | MATCH |
| PATCH | `/api/rooms/:id` | O | O (`room.routes.ts`) | MATCH |
| DELETE | `/api/rooms/:id` | O | O (`room.routes.ts`) | MATCH |
| POST | `/api/rooms/:id/join` | O | O (`room.routes.ts`) | MATCH |
| POST | `/api/rooms/:id/leave` | O | O (`room.routes.ts`) | MATCH |
| GET | `/api/rooms/:id/members` | O | O (`room.routes.ts`) | MATCH |
| PATCH | `/api/rooms/:id/members/:userId` | O | O (`room.routes.ts`) | MATCH |
| DELETE | `/api/rooms/:id/members/:userId` | O | O (`room.routes.ts`) | MATCH |

### 3.3 Message Endpoints (2/2 = 100%)

| Method | Path | Design | Implementation | Status |
|--------|------|:------:|:--------------:|:------:|
| GET | `/api/rooms/:id/messages` | O | O (`message.routes.ts`) | MATCH |
| DELETE | `/api/messages/:id` | O | O (`message.routes.ts`) | MATCH |

### 3.4 Block Endpoints (3/3 = 100%)

| Method | Path | Design | Implementation | Status |
|--------|------|:------:|:--------------:|:------:|
| POST | `/api/blocks` | O | O (`block.routes.ts`) | MATCH |
| DELETE | `/api/blocks/:id` | O | O (`block.routes.ts`) | MATCH |
| GET | `/api/blocks` | O | O (`block.routes.ts`) | MATCH |

### 3.5 Emoji Endpoints (4/7 path match, 7/7 functionally implemented) [FIXED in Iteration 1]

| Method | Path (Design) | Server Actual Path | Client Path | Path Match | Status |
|--------|--------------|-------------------|-------------|:----------:|:------:|
| GET | `/api/emoji/packs` | `/api/emoji/packs` | `/api/emoji/packs` | MATCH | MATCH |
| GET | `/api/emoji/packs/:id` | `/api/emoji/packs/:id` | `/api/emoji/packs/:id` | MATCH | MATCH |
| POST | `/api/emoji/packs` | `/api/emoji/packs` | `/api/emoji/packs` | MATCH | MATCH |
| DELETE | `/api/emoji/packs/:id` | `/api/emoji/packs/:id` | `/api/emoji/packs/:id` | MATCH | MATCH |
| GET | `/api/rooms/:id/emoji-packs` | `/api/emoji/rooms/:id/packs` | `/api/rooms/:id/emoji-packs` | **MISMATCH** | PATH ERROR |
| POST | `/api/rooms/:id/emoji-packs` | `/api/emoji/rooms/:id/packs` | `/api/rooms/:id/emoji-packs` | **MISMATCH** | PATH ERROR |
| DELETE | `/api/rooms/:id/emoji-packs/:packId` | `/api/emoji/rooms/:id/packs/:packId` | `/api/rooms/:id/emoji-packs/:packId` | **MISMATCH** | PATH ERROR |

**Root Cause**: `routes/index.ts`에서 emoji routes를 `router.use('/emoji', emojiRoutes)`로 마운트하고, `emoji.routes.ts` 내에서 room emoji 경로를 `/rooms/:id/packs`로 정의. 결과적으로 서버 경로는 `/api/emoji/rooms/:id/packs`가 되지만, 설계 문서와 클라이언트는 `/api/rooms/:id/emoji-packs`를 호출함.

**수정 방법**: Room emoji 관련 3개 라우트를 `room.routes.ts`로 이동하거나, `routes/index.ts`에서 별도로 마운트해야 함.

### 3.6 Media Endpoints (1/2 path match, 2/2 functionally implemented) [FIXED in Iteration 1]

| Method | Path (Design) | Server Actual Path | Client Path | Path Match | Status |
|--------|--------------|-------------------|-------------|:----------:|:------:|
| POST | `/api/media/presigned-url` | `/api/media/presigned-url` | `/api/media/presigned-url` | MATCH | MATCH |
| GET | `/api/rooms/:id/media` | `/api/media/rooms/:id/media` | `/api/rooms/:id/media` | **MISMATCH** | PATH ERROR |

**Root Cause**: `routes/index.ts`에서 media routes를 `router.use('/media', mediaRoutes)`로 마운트하고, `media.routes.ts` 내에서 room media 경로를 `/rooms/:id/media`로 정의. 결과적으로 서버 경로는 `/api/media/rooms/:id/media`가 되지만, 설계 문서와 클라이언트는 `/api/rooms/:id/media`를 호출함.

### 3.7 User Endpoints (2/2 = 100%) [FIXED in Iteration 1]

| Method | Path | Design | Implementation | Status |
|--------|------|:------:|:--------------:|:------:|
| GET | `/api/users/me` | O | O (`user.routes.ts`) | MATCH |
| PATCH | `/api/users/me` | O | O (`user.routes.ts`) | MATCH |

### 3.8 Server File Inventory (33 files)

Iteration 1에서 추가된 파일:

| File | Status | Key Content |
|------|:------:|-------------|
| `server/src/routes/emoji.routes.ts` | NEW | 7 endpoints (GET/POST/DELETE packs, GET/POST/DELETE room packs) |
| `server/src/routes/media.routes.ts` | NEW | 2 endpoints (POST presigned-url, GET room media) |
| `server/src/routes/user.routes.ts` | NEW | 2 endpoints (GET/PATCH /me) |
| `server/src/services/emoji.service.ts` | NEW | 7 functions (CRUD packs, room pack management) |
| `server/src/services/media.service.ts` | NEW | 2 functions (presigned URL, room media gallery) |
| `server/src/services/user.service.ts` | NEW | 2 functions (get/update profile) |
| `server/src/validators/emoji.schema.ts` | NEW | createEmojiPackSchema, emojiPackQuerySchema |
| `server/src/lib/s3.ts` | NEW | S3Client, generateUploadUrl, generateDownloadUrl, getCdnUrl |
| `server/src/middleware/rate-limit.middleware.ts` | NEW | rateLimit factory, apiLimiter, messageLimiter, uploadLimiter |
| `server/src/utils/hash.ts` | NEW | hashDeviceId (SHA-256) |
| `server/src/routes/index.ts` | UPDATED | Now includes emoji, media, user routes |
| `server/src/routes/room.routes.ts` | UPDATED | Now emits `room:updated`, `room:member:updated`, `room:member:kicked` |
| `server/src/routes/message.routes.ts` | UPDATED | Now emits `chat:message:deleted` |
| `server/src/services/auth.service.ts` | UPDATED | Now uses `hashDeviceId()` before storing deviceId |
| `server/src/app.ts` | UPDATED | Now imports and applies `apiLimiter` globally |
| `server/prisma/schema.prisma` | UPDATED | Room.hashtags GIN index added |

### 3.9 Response Format Compliance

| Aspect | Design | Implementation | Status |
|--------|--------|----------------|:------:|
| Success: `{ success: true, data, meta? }` | O | O (all routes including new ones) | MATCH |
| Error: `{ success: false, error: { code, message, details? } }` | O | O (`error.middleware.ts`) | MATCH |
| Pagination: cursor-based with `meta.cursor`, `meta.hasMore` | O | O (rooms, messages, emoji packs, room media) | MATCH |
| 404 handler format | O | O (`app.ts`) | MATCH |

---

## 4. Socket.IO Events Comparison (Score: 87%)

### 4.1 Client -> Server Events (5/5 = 100%)

| Event | Design | Implementation | Status |
|-------|:------:|:--------------:|:------:|
| `chat:message` | O | O (`chat.handler.ts:100`) | MATCH |
| `chat:typing` | O | O (`chat.handler.ts:131`) | MATCH |
| `chat:read` | O | O (`chat.handler.ts:162`) | MATCH |
| `room:join` | O | O (`chat.handler.ts:33`) | MATCH |
| `room:leave` | O | O (`chat.handler.ts:77`) | MATCH |

### 4.2 Server -> Client Events

| Event | Design | Server Emits | Client Constants | Status |
|-------|:------:|:------------:|:----------------:|:------:|
| `chat:message:new` | O | O (`chat.handler.ts:116`) | O | MATCH |
| `chat:message:deleted` | O | O (`message.routes.ts:44`) | O | MATCH [FIXED] |
| `chat:message:error` | - | O (`chat.handler.ts:123`) | O | ADDED (not in design) |
| `chat:typing:update` | O | O (`chat.handler.ts:150`) | O | MATCH |
| `chat:read:update` | O | O (`chat.handler.ts:173`) | O | MATCH |
| `room:member:joined` | O | O (`chat.handler.ts:62`) | O | MATCH |
| `room:member:left` | O | O (`chat.handler.ts:89,187`) | O | MATCH |
| `room:member:updated` | O | O (`room.routes.ts:201`) | O | MATCH [FIXED] |
| `room:member:kicked` | O | O (`room.routes.ts:229`) | O | MATCH [FIXED] |
| `room:emoji:added` | O | X (emoji routes don't emit) | O (`SERVER_EVENTS`) | STILL MISSING |
| `room:emoji:removed` | O | X (emoji routes don't emit) | O (`SERVER_EVENTS`) | STILL MISSING |
| `room:updated` | O | O (`room.routes.ts:91`) | O | MATCH [FIXED] |

### 4.3 Socket Architecture

| Aspect | Design | Implementation | Status |
|--------|--------|----------------|:------:|
| `/chat` namespace | O | O (`socket/index.ts:36`) | MATCH |
| `/presence` namespace | O | X (not implemented) | MISSING |
| `/notify` namespace | O | X (not implemented) | MISSING |
| Redis Adapter | O | O (`socket/index.ts:21-33`) | MATCH |
| Auth middleware for sockets | O | O (`auth.middleware.ts:44-71`) | MATCH |

### 4.4 Remaining Gaps

| # | Severity | Item | Description |
|---|----------|------|-------------|
| SK-4 | Major | `room:emoji:added/removed` not emitted | `emoji.routes.ts`에서 room emoji pack 추가/제거 시 Socket.IO 이벤트를 발행하지 않음. `getIO()` import 및 emit 추가 필요. |
| SK-6 | Minor | `/presence` and `/notify` namespaces | 설계에 명시된 네임스페이스가 구현되지 않음. 기본 네임스페이스에서 presence 처리 중. |

---

## 5. Services/Business Logic Comparison (Score: 95%)

### 5.1 Server Services

| Service | Design | Implementation | Key Functions | Status |
|---------|:------:|:--------------:|---------------|:------:|
| AuthService | O | O | `createSession`, `refreshSession`, `deleteSession` | MATCH |
| RoomService | O | O | `createRoom`, `getRooms`, `getRoomById`, `updateRoom`, `deleteRoom`, `joinRoom`, `leaveRoom`, `getMembers`, `updateMember`, `kickMember` | MATCH |
| MessageService | O | O | `getMessages`, `createMessage`, `deleteMessage`, `updateReadCount` | MATCH |
| BlockService | O | O | `blockUser`, `unblockUser`, `getBlocks` | MATCH |
| EmojiService | O | O | `getEmojiPacks`, `getEmojiPackById`, `createEmojiPack`, `deleteEmojiPack`, `getRoomEmojiPacks`, `addRoomEmojiPack`, `removeRoomEmojiPack` | MATCH [FIXED] |
| MediaService | O | O | `getPresignedUrl`, `getRoomMedia` | MATCH [FIXED] |
| UserService | O | O | `getUserProfile`, `updateUserProfile` | MATCH [FIXED] |

### 5.2 Business Logic Verification

| Logic | Design | Implementation | Status |
|-------|--------|----------------|:------:|
| Mute enforcement with expiry | O | O (`message.service.ts:100-116`) | MATCH |
| Ban check on room join | O | O (`room.service.ts:212-214`) | MATCH |
| Room capacity check | O | O (`room.service.ts:219-220`) | MATCH |
| Owner cannot leave | O | O (`room.service.ts:258-259`) | MATCH |
| Cannot modify owner role | O | O (`room.service.ts:320-322`) | MATCH |
| Soft delete for messages | O | O (`message.service.ts:174-177`) | MATCH |
| Admin can delete others' messages | O | O (`message.service.ts:160-171`) | MATCH |
| Self-block prevention | O | O (`block.service.ts:9-11`) | MATCH |
| Duplicate block prevention | O | O (`block.service.ts:32-44`) | MATCH |
| `ALREADY_MEMBER` error on rejoin | O | O (`room.service.ts:215`) | MATCH |
| `ROOM_FULL` error on capacity | O | O (`room.service.ts:220`) | MATCH |
| Transaction for join/leave (memberCount) | O | O (`room.service.ts:223-239,262-271`) | MATCH |
| Transaction for session deletion | O | O (`auth.service.ts:109-141`) | MATCH |
| DeviceId hashing on session create | O | O (`auth.service.ts:20`) | MATCH [FIXED] |
| Emoji pack creator-only deletion | O | O (`emoji.service.ts:133-134`) | MATCH [NEW] |
| Duplicate room emoji pack prevention | O | O (`emoji.service.ts:172-173`) | MATCH [NEW] |
| File type whitelist | O | O (`media.service.ts:5-9`) | MATCH [NEW] |
| File size 100MB limit | O | O (`media.service.ts:11,20-21`) | MATCH [NEW] |

### 5.3 Validation (Zod Schemas)

| Schema | Design | Implementation | Status |
|--------|:------:|:--------------:|:------:|
| `createSessionSchema` | O | O (`auth.schema.ts`) | MATCH |
| `refreshSessionSchema` | O | O (`auth.schema.ts`) | MATCH |
| `createRoomSchema` | O | O (`room.schema.ts`) | MATCH |
| `updateRoomSchema` | O | O (`room.schema.ts`) | MATCH |
| `joinRoomSchema` | O | O (`room.schema.ts`) | MATCH |
| `updateMemberSchema` | O | O (`room.schema.ts`) | MATCH |
| `sendMessageSchema` | O | O (`message.schema.ts`) | PARTIAL (exists but not used in socket handler) |
| `createEmojiPackSchema` | O | O (`emoji.schema.ts`) | MATCH [FIXED] |
| `emojiPackQuerySchema` | - | O (`emoji.schema.ts`) | ADDED |
| `presignedUrlSchema` | - | O (`media.routes.ts:9-16`) | ADDED (inline) |
| `roomMediaQuerySchema` | - | O (`media.routes.ts:18-24`) | ADDED (inline) |

---

## 6. Shared Package Comparison (Score: 100%)

### 6.1 Types (packages/shared/src/types/)

| Type File | Design | Implementation | Status |
|-----------|:------:|:--------------:|:------:|
| `user.ts` (User, MemberRole) | O | O | MATCH |
| `room.ts` (Room, RoomMember) | O | O | MATCH |
| `message.ts` (Message, MessageType, MessageMetadata) | O | O | MATCH |
| `emoji.ts` (EmojiPack, Emoji, RoomEmojiPack) | O | O | MATCH |
| `block.ts` (UserBlock) | O | O | MATCH |
| `api.ts` (ApiSuccess, ApiError, ApiResponse) | O | O | MATCH |
| `index.ts` (re-exports) | O | O | MATCH |

### 6.2 Client Services (packages/shared/src/services/)

| Service File | Design | Implementation | Status |
|-------------|:------:|:--------------:|:------:|
| `api.client.ts` | O | O (axios, interceptors, token refresh) | MATCH |
| `socket.client.ts` | O | O (Socket.IO, reconnection) | MATCH |
| `auth.service.ts` | O | O | MATCH |
| `room.service.ts` | O | O (10 functions) | MATCH |
| `message.service.ts` | O | O | MATCH |
| `emoji.service.ts` | O | O (7 functions) | MATCH |
| `block.service.ts` | O | O | MATCH |
| `media.service.ts` | O | O | MATCH |
| `index.ts` | O | O | MATCH |

### 6.3 Stores (packages/shared/src/stores/)

| Store File | Design | Implementation | Status |
|-----------|:------:|:--------------:|:------:|
| `auth.store.ts` (useAuthStore) | O | O | MATCH |
| `room.store.ts` (useRoomStore) | O | O (17 actions) | MATCH |
| `chat.store.ts` (useChatStore) | O | O (14 actions) | MATCH |
| `emoji.store.ts` (useEmojiStore) | O | O (12 actions) | MATCH |
| `user.store.ts` (useUserStore) | O | O (7 actions) | MATCH |
| `index.ts` | O | O | MATCH |

### 6.4 Constants

| File | Design | Implementation | Status |
|------|:------:|:--------------:|:------:|
| `socket-events.ts` | O | O (5 client + 12 server events) | MATCH |
| `config.ts` | O | O (rate limits, file types, lengths) | MATCH |

### 6.5 Utils

| File | Design | Implementation | Status |
|------|:------:|:--------------:|:------:|
| `format.ts` | O | O (formatDate, formatFileSize, truncateText) | MATCH |
| `validate.ts` | O (design) | X | MISSING |
| `storage.ts` | O (design) | X | MISSING |

---

## 7. Theme/Design System Comparison (Score: 100%)

### 7.1 Color Tokens

| Token | Design Value | Implementation Value | Status |
|-------|-------------|---------------------|:------:|
| dark.background.primary | `#000000` | `#000000` | MATCH |
| dark.background.secondary | `#111111` | `#111111` | MATCH |
| dark.background.tertiary | `#1A1A1A` | `#1A1A1A` | MATCH |
| dark.background.elevated | `#222222` | `#222222` | MATCH |
| dark.text.primary | `#FFFFFF` | `#FFFFFF` | MATCH |
| dark.text.secondary | `#999999` | `#999999` | MATCH |
| dark.text.tertiary | `#666666` | `#666666` | MATCH |
| dark.text.inverse | `#000000` | `#000000` | MATCH |
| dark.border.primary | `#333333` | `#333333` | MATCH |
| dark.border.secondary | `#222222` | `#222222` | MATCH |
| dark.border.focus | `#FFFFFF` | `#FFFFFF` | MATCH |
| dark.bubble.mine | `#FFFFFF` | `#FFFFFF` | MATCH |
| dark.bubble.mineText | `#000000` | `#000000` | MATCH |
| dark.bubble.other | `#1A1A1A` | `#1A1A1A` | MATCH |
| dark.bubble.otherText | `#FFFFFF` | `#FFFFFF` | MATCH |
| dark.accent | `#FFFFFF` | `#FFFFFF` | MATCH |
| dark.error | `#FF4444` | `#FF4444` | MATCH |
| dark.success | `#44FF44` | `#44FF44` | MATCH |
| dark.warning | `#FFAA00` | `#FFAA00` | MATCH |
| light.* (all 18 tokens) | O | O | ALL MATCH |

### 7.2 Typography

| Variant | Design | Implementation | Status |
|---------|--------|----------------|:------:|
| heading1 (24/700/32) | O | O | MATCH |
| heading2 (20/600/28) | O | O | MATCH |
| heading3 (16/600/24) | O | O | MATCH |
| body (14/400/20) | O | O | MATCH |
| caption (12/400/16) | O | O | MATCH |
| small (10/400/14) | O | O | MATCH |

### 7.3 Spacing & Radius

| Token | Design | Implementation | Status |
|-------|--------|----------------|:------:|
| spacing (xs/sm/md/lg/xl/xxl) | 4/8/12/16/24/32 | 4/8/12/16/24/32 | MATCH |
| radius (sm/md/lg/xl/full) | 4/8/12/16/9999 | 4/8/12/16/9999 | MATCH |

---

## 8. UI/UX Comparison

### 8.1 Web App (Score: 60%)

| Screen/Component | Design | Implementation | Status |
|-----------------|:------:|:--------------:|:------:|
| MainLayout (sidebar + main) | O | O (`MainLayout.tsx`) | MATCH (structure) |
| RoomListPage (chat room list) | O | O (`RoomListPage.tsx`) | PARTIAL (mock data) |
| ChatPage (chat screen) | O | O (`ChatPage.tsx`) | PARTIAL (mock data, no Socket.IO integration) |
| EmojiMarketPage | O | O (`EmojiMarketPage.tsx`) | PARTIAL (mock data) |
| ProfilePage | O | O (`ProfilePage.tsx`) | PARTIAL (mock data, no API calls) |
| RoomCreateModal | O | X | MISSING |
| RoomSettingsScreen | O | X | MISSING |
| MemberListScreen | O | X | MISSING |
| EmojiPackDetail | O | X | MISSING |
| EmojiUploadScreen | O | X | MISSING |
| BlockListScreen | O | X | MISSING |
| MediaGallery | O | X | MISSING |
| EmojiPicker | O | X | MISSING |
| Theme toggle (dark/light) | O | O (`App.tsx` state) | PARTIAL (toggle exists, full light CSS not verified) |
| Responsive sidebar | O | O (`MainLayout.tsx`) | MATCH |
| React Router integration | O | O (`App.tsx`) | MATCH |

### 8.2 Mobile App (Score: 55%)

| Screen/Component | Design | Implementation | Status |
|-----------------|:------:|:--------------:|:------:|
| Bottom Tab Navigator (3 tabs) | O | O (`(tabs)/_layout.tsx`) | MATCH |
| Room List (Home Tab) | O | O (`(tabs)/index.tsx`) | PARTIAL (mock data) |
| Emoji Market Tab | O | O (`(tabs)/emoji-market.tsx`) | PARTIAL (mock data) |
| Profile Tab | O | O (`(tabs)/profile.tsx`) | PARTIAL (mock data) |
| Chat Screen (`room/[id].tsx`) | O | O (`room/[id].tsx`) | PARTIAL (mock data, no Socket.IO) |
| Room Settings (`room/[id]/settings.tsx`) | O | X | MISSING |
| Member Management (`room/[id]/members.tsx`) | O | X | MISSING |
| Emoji Pack Detail (`emoji/[id].tsx`) | O | X (route declared, file missing) | MISSING |
| Emoji Upload Screen | O | X | MISSING |
| RoomCreateModal | O | X | MISSING |
| EmojiPicker panel | O | X | MISSING |
| BlockListScreen | O | X | MISSING |
| MediaMessage component | O | X | MISSING |
| MediaGallery | O | X | MISSING |

### 8.3 Shared Components (Design Section 5.4)

| Component | Design | packages/shared | Web | Mobile | Status |
|-----------|:------:|:--------------:|:---:|:------:|:------:|
| Avatar | O | X | Inline | Inline | NOT EXTRACTED |
| Badge | O | X | X | X | MISSING |
| Button | O | X | Inline | Inline | NOT EXTRACTED |
| Input | O | X | Inline | Inline | NOT EXTRACTED |
| Modal | O | X | X | X | MISSING |
| Toast | O | X | X | X | MISSING |
| MessageBubble | O | X | O (ChatPage) | O (room/[id]) | PLATFORM-SPECIFIC |
| MessageInput | O | X | O (ChatPage) | O (room/[id]) | PLATFORM-SPECIFIC |
| RoomCard | O | X | O (RoomListPage) | O ((tabs)/index) | PLATFORM-SPECIFIC |

---

## 9. Security Comparison (Score: 93%)

| Feature | Design | Implementation | Status |
|---------|:------:|:--------------:|:------:|
| JWT (Access 15min + Refresh 7day) | O | O (`jwt.ts`: ACCESS_TOKEN_EXPIRY='15m', REFRESH_TOKEN_EXPIRY='7d') | MATCH |
| Auth middleware (REST) | O | O (`auth.middleware.ts`) | MATCH |
| Auth middleware (Socket) | O | O (`auth.middleware.ts:44`) | MATCH |
| Role-based authorization | O | O (`role.middleware.ts`, hierarchy: owner=3, admin=2, member=1) | MATCH |
| Zod input validation | O | O (`validate.middleware.ts` + all schema files) | MATCH |
| CORS configuration | O | O (`app.ts:14-18`, `socket/index.ts:13-15`) | MATCH |
| Helmet security headers | O | O (`app.ts:12`) | MATCH |
| Rate limiting (Redis-based) | O | O (`rate-limit.middleware.ts`, `apiLimiter` in `app.ts:30`) | MATCH [FIXED] |
| S3 file security | O | O (`s3.ts` + `media.service.ts` file type whitelist) | MATCH [FIXED] |
| DeviceId SHA-256 hashing | O | O (`hash.ts:3-4`, used in `auth.service.ts:20`) | MATCH [FIXED] |
| DOMPurify (XSS prevention) | O | X (not found) | STILL MISSING |

### 9.1 Rate Limiting Detail

| Limiter | Design Spec | Implementation | Applied To | Status |
|---------|-------------|----------------|-----------|:------:|
| API general | 100/min per IP | `apiLimiter` (100/60s) | `app.ts:30` (global) | MATCH |
| Message | 30/min per user per room | `messageLimiter` (30/60s) | Defined but NOT applied | WARN |
| File upload | 10/min per user | `uploadLimiter` (10/60s) | Defined but NOT applied | WARN |

---

## 10. Error Handling Comparison (Score: 95%)

### 10.1 Error Codes

| Code | Error Code | Design | Implementation | Status |
|------|-----------|:------:|:--------------:|:------:|
| 400 | `VALIDATION_ERROR` | O | O (`validate.middleware.ts`, services) | MATCH |
| 401 | `SESSION_EXPIRED` | O | O (`auth.middleware.ts:19,36`) | MATCH |
| 403 | `PERMISSION_DENIED` | O | O (`role.middleware.ts`, services) | MATCH |
| 403 | `USER_MUTED` | O | O (`message.service.ts:103,114`) | MATCH |
| 403 | `USER_BANNED` | O | O (`room.service.ts:213`, `chat.handler.ts:55`) | MATCH |
| 404 | `ROOM_NOT_FOUND` | O | O (`room.service.ts:141`) | MATCH |
| 409 | `ALREADY_MEMBER` | O | O (`room.service.ts:215`) | MATCH |
| 413 | `FILE_TOO_LARGE` | O | O (`media.service.ts:21`) | MATCH [FIXED] |
| 429 | `RATE_LIMITED` | O | O (`rate-limit.middleware.ts:29`) | MATCH [FIXED] |
| 500 | `INTERNAL_ERROR` | O | O (`error.middleware.ts:43`, `chat.handler.ts:72`) | MATCH |

### 10.2 Additional Error Codes Found in Implementation

| Code | Error Code | Location | Status |
|------|-----------|----------|:------:|
| 400 | `ROOM_FULL` | `room.service.ts:220` | ADDED (good boundary check) |
| 400 | `OWNER_CANNOT_LEAVE` | `room.service.ts:259` | ADDED (good boundary check) |
| 400 | `MESSAGE_ALREADY_DELETED` | `message.service.ts:156` | ADDED (good boundary check) |
| 400 | `INVALID_FILE_TYPE` | `media.service.ts:26` | ADDED [NEW] |
| 401 | `INVALID_TOKEN` | `auth.middleware.ts:40` | ADDED (supports design flow) |
| 404 | `USER_NOT_FOUND` | `auth.service.ts:104`, `user.service.ts:17` | ADDED (supports design flow) |
| 404 | `MEMBER_NOT_FOUND` | `room.service.ts:255` | ADDED (supports design flow) |
| 404 | `MESSAGE_NOT_FOUND` | `message.service.ts:152` | ADDED (supports design flow) |
| 404 | `BLOCK_NOT_FOUND` | `block.service.ts:80` | ADDED (supports design flow) |
| 404 | `EMOJI_PACK_NOT_FOUND` | `emoji.service.ts:82,130,213` | ADDED [NEW] |
| 409 | `ALREADY_BLOCKED` | `block.service.ts:43` | ADDED (good boundary check) |
| 409 | `ALREADY_EXISTS` | `emoji.service.ts:173` | ADDED [NEW] (room emoji duplicate) |

### 10.3 Socket Error Handling

| Feature | Design | Implementation | Status |
|---------|:------:|:--------------:|:------:|
| `chat:message:error` event | O (Section 6.2) | O (`chat.handler.ts:123-127`) | MATCH |
| Generic `error` event for room ops | - | O (`chat.handler.ts:38,50,72`) | ADDED |

---

## 11. Infrastructure & Config Comparison

### 11.1 Docker Compose

| Service | Design | Implementation | Status |
|---------|:------:|:--------------:|:------:|
| PostgreSQL 16 | O | O (`postgres:16-alpine`) | MATCH |
| Redis 7 | O | O (`redis:7-alpine`) | MATCH |

### 11.2 Monorepo Structure

| Workspace | Design | Implementation | Status |
|-----------|:------:|:--------------:|:------:|
| Root `package.json` | O | O (pnpm workspace scripts) | MATCH |
| `server/` | O | O (33 files) | MATCH |
| `packages/shared/` | O | O (33 files) | MATCH |
| `apps/web/` | O | O (7 files) | MATCH |
| `apps/mobile/` | O | O (6 files) | MATCH |

### 11.3 Missing Config Files

| File | Design | Implementation | Status |
|------|:------:|:--------------:|:------:|
| `pnpm-workspace.yaml` | O | Present (referenced) | MATCH |
| `tsconfig.base.json` | O | Present (referenced) | MATCH |
| `.env.example` | O (convention) | X | STILL MISSING |

---

## 12. Detailed Gap Summary

### 12.1 Remaining Missing Features (Design O, Implementation X) -- Total: 10

| # | Severity | Category | Item | Design Location | Description |
|---|----------|----------|------|-----------------|-------------|
| G-10 | **Major** | UI | API Integration | All UI files | 모든 웹/모바일 화면이 여전히 mock 데이터 사용. 공유 stores/services 연동 미완. |
| G-11 | **Major** | Mobile | Sub-screens missing | Design 5.1, 11.1 | `room/[id]/settings.tsx`, `room/[id]/members.tsx`, `emoji/[id].tsx`, `emoji/upload.tsx` 미구현. |
| G-12 | **Major** | Web | Sub-screens missing | Design 5.1 | RoomCreate, RoomSettings, MemberList, EmojiPackDetail, EmojiUpload, BlockList, MediaGallery, EmojiPicker 미구현. |
| G-13 | **Minor** | Shared Utils | `validate.ts`, `storage.ts` | Design 11.1 | 설계 폴더 구조에 명시된 유틸리티 파일 미생성. |
| G-15 | **Minor** | Socket | `/presence` namespace | Design 2.1, 4.2 | Presence 트래킹 네임스페이스 미구현. |
| G-16 | **Minor** | Socket | `/notify` namespace | Design 2.1, 4.2 | 알림 네임스페이스 미구현. |
| G-17 | **Minor** | Server | Socket middleware file | Design 11.1 | `socket/middleware.ts`가 설계에 있지만 `auth.middleware.ts`에서 처리. 기능적 동등. |
| G-18 | **Minor** | Security | DOMPurify XSS prevention | Design 7 | 입력 새니타이징 라이브러리 미통합. |
| N-01 | **Major** | API Path | Room Emoji URL mismatch | Design 4.1 | 3개 Room Emoji 엔드포인트 URL 불일치. 서버: `/api/emoji/rooms/:id/packs`, 클라이언트: `/api/rooms/:id/emoji-packs`. 런타임 404. |
| N-02 | **Major** | API Path | Room Media URL mismatch | Design 4.1 | Room Media Gallery 엔드포인트 URL 불일치. 서버: `/api/media/rooms/:id/media`, 클라이언트: `/api/rooms/:id/media`. 런타임 404. |

### 12.2 Added Features (Design X, Implementation O) -- Total: 2

| # | Category | Item | Implementation Location | Description |
|---|----------|------|------------------------|-------------|
| A-01 | Socket | `chat:message:error` event | `chat.handler.ts:123` | 메시지 전송 실패 에러 이벤트. 설계에 없으나 유용. |
| A-02 | Error | Additional error codes | Various services | `ROOM_FULL`, `OWNER_CANNOT_LEAVE`, `INVALID_FILE_TYPE`, `EMOJI_PACK_NOT_FOUND`, `ALREADY_EXISTS` 등 경계 검사 에러 코드 추가. |

### 12.3 Changed Features (Design != Implementation) -- Total: 3

| # | Item | Design | Implementation | Impact |
|---|------|--------|----------------|--------|
| C-01 | Socket.IO namespace | Design shows `/chat`, `/presence`, `/notify` | Only `/chat` and default `/` namespaces | Low - can be restructured later |
| C-02 | `sendMessageSchema` usage | Should validate socket message payloads | Exists but not imported/used in `chat.handler.ts`. Manual validation used instead. | Medium - less robust validation |
| C-03 | API client base URL default | Not specified | Defaults to `http://localhost:3001` instead of design's server port 4000 | Low - configurable via env |

---

## 13. Implementation Progress by Design Phase

| Design Phase | Description | v1.0 | v1.1 | Status |
|-------------|-------------|:----:|:----:|:------:|
| Phase 1 - MVP Core | Project init, Auth, Theme, Room CRUD, Real-time chat | 80% | **85%** | MOSTLY DONE (device hash added, rate limit added; UI still mock) |
| Phase 2 - Room Management | Role/Permission, Member Management, Blocks | 85% | **95%** | MOSTLY DONE (socket emissions fixed; UI sub-screens missing) |
| Phase 3 - Media | S3 upload, Image/Video/File sending, Gallery | 10% | **55%** | Server complete, client services exist. URL path mismatch. UI missing. |
| Phase 4 - Emoji | Emoji market, Room emoji packs, Auto-download | 10% | **55%** | Server complete, client services exist. Room emoji URL mismatch. Socket events missing. UI missing. |
| Phase 5 - Optimization | Virtual scroll, Caching, Responsive, Offline | 5% | 5% | MINIMAL |

---

## 14. Recommended Actions

### Immediate Actions (Iteration 2 - Path Fixes)

1. **[N-01] Room Emoji URL 경로 수정** (Critical - 런타임 404)
   - 방법 A: `emoji.routes.ts`에서 room emoji 3개 라우트를 제거하고 `room.routes.ts`에 추가
   - 방법 B: `routes/index.ts`에서 room emoji 전용 마운트 추가 (`router.use('/rooms', emojiRoomRoutes)`)
   - 영향 파일: `server/src/routes/emoji.routes.ts`, `server/src/routes/index.ts` (또는 `room.routes.ts`)

2. **[N-02] Room Media URL 경로 수정** (Critical - 런타임 404)
   - `media.routes.ts`에서 `/rooms/:id/media` 라우트를 별도 분리하거나 `routes/index.ts`에서 추가 마운트
   - 영향 파일: `server/src/routes/media.routes.ts`, `server/src/routes/index.ts`

3. **[SK-4] Emoji 소켓 이벤트 발행** (Major)
   - `emoji.routes.ts`의 addRoomEmojiPack/removeRoomEmojiPack에서 `getIO()` import 후 `room:emoji:added`, `room:emoji:removed` emit 추가
   - 영향 파일: `server/src/routes/emoji.routes.ts`

### High Priority Actions

4. **[G-10] UI 화면에 API 연동** (Major)
   - 모든 웹/모바일 화면에서 mock 데이터를 제거하고 Zustand 스토어 연동
   - 영향 파일: `apps/web/src/pages/*.tsx`, `apps/mobile/app/**/*.tsx`

5. **[N-03] messageLimiter/uploadLimiter 적용** (Minor)
   - `messageLimiter`를 socket chat handler에 적용
   - `uploadLimiter`를 `media.routes.ts` presigned-url 라우트에 적용
   - 영향 파일: `server/src/socket/chat.handler.ts`, `server/src/routes/media.routes.ts`

6. **[G-11/G-12] Missing UI Sub-screens 구현** (Major)
   - Mobile: room settings, member management, emoji upload, emoji pack detail
   - Web: room create modal, room settings, member list, emoji picker, block list

### Low Priority Actions

7. **[G-13]** shared utils `validate.ts`, `storage.ts` 생성
8. **[G-18]** DOMPurify XSS 방지 라이브러리 통합
9. **[C-02]** socket handler에서 `sendMessageSchema` Zod 검증 사용
10. `.env.example` 템플릿 파일 생성

---

## 15. Match Rate Calculation

```
Category Weights:
  Data Model:           10% weight -> 100% * 0.10 = 10.00  (was 96%)
  REST API Endpoints:   20% weight ->  90% * 0.20 = 18.00  (was 64%)
  Socket.IO Events:     10% weight ->  87% * 0.10 =  8.70  (was 73%)
  Services/Logic:       15% weight ->  95% * 0.15 = 14.25  (was 72%)
  Shared Types:          5% weight -> 100% * 0.05 =  5.00  (unchanged)
  Client Services:       5% weight -> 100% * 0.05 =  5.00  (unchanged)
  Shared Stores:         5% weight -> 100% * 0.05 =  5.00  (unchanged)
  Theme/Design System:   5% weight -> 100% * 0.05 =  5.00  (unchanged)
  UI/UX Web:            10% weight ->  60% * 0.10 =  6.00  (unchanged)
  UI/UX Mobile:          5% weight ->  55% * 0.05 =  2.75  (unchanged)
  Security:              5% weight ->  93% * 0.05 =  4.65  (was 85%)
  Error Handling:        5% weight ->  95% * 0.05 =  4.75  (was 90%)

TOTAL:                 100%          89.1%

Previous Match Rate:    78.0%
Current Match Rate:     89.1%
Improvement:           +11.1%
```

**Overall Match Rate: 89% (WARN -> threshold 90% not yet reached)**

---

## 16. Conclusion

Iteration 1에서 서버측 핵심 갭이 대부분 해결되어 Match Rate가 78% -> 89%로 크게 개선되었습니다.

### 강점 (개선된 부분)
- **서버 완전성**: 모든 7개 서비스(Auth, Room, Message, Block, Emoji, Media, User)가 구현됨
- **보안 강화**: Rate limiting, DeviceId SHA-256 해싱, S3 파일 보안이 추가됨
- **실시간 알림**: 4개 누락 소켓 이벤트(`chat:message:deleted`, `room:member:updated/kicked`, `room:updated`)가 REST 라우트에서 발행됨
- **데이터 모델 완전 일치**: GIN 인덱스 추가로 100% 달성
- **Prisma 스키마 + 공유 패키지**: 설계와 완벽히 일치 유지

### 개선 필요 (90% 미달 원인)
- **URL 경로 불일치** (N-01, N-02): Room emoji 3개 + Room media 1개 엔드포인트가 잘못된 경로로 마운트되어 클라이언트에서 접근 불가. **Iteration 2에서 최우선 수정 필요.**
- **UI mock 데이터** (G-10~G-12): 웹/모바일 화면이 여전히 API 미연동 상태
- **Emoji 소켓 이벤트** (SK-4): `room:emoji:added/removed` 아직 미발행
- **DOMPurify** (G-18): XSS 방지 미적용

### 90% 달성을 위한 최소 수정 항목
1. URL 경로 불일치 수정 (N-01, N-02) -> REST API 90% -> 96% 예상
2. Emoji 소켓 이벤트 추가 (SK-4) -> Socket 87% -> 95% 예상

이 2가지만 수정해도 **Overall Match Rate ~91%** 예상, 90% 기준 통과 가능.

---

## Related Documents

- Plan: [anonymous-chat.plan.md](../01-plan/features/anonymous-chat.plan.md)
- Design: [anonymous-chat.design.md](../02-design/features/anonymous-chat.design.md)

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 1.0 | 2026-02-07 | Initial gap analysis report (78% match rate) | bkit-gap-detector |
| 1.1 | 2026-02-07 | Iteration 1 re-analysis (89% match rate). 8 gaps resolved, 3 new issues found (URL path mismatch). | bkit-gap-detector |
