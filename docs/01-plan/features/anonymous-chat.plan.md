# Anonymous Chat Application Planning Document

> **Summary**: 모바일 + PC 크로스플랫폼 익명 채팅 애플리케이션 (React Native + WebView)
>
> **Project**: Mobile Chat 2 (Anonymous Chat)
> **Version**: 0.1.0
> **Author**: AI Assistant
> **Date**: 2026-02-07
> **Status**: Draft

---

## 1. Overview

### 1.1 Purpose

모바일과 PC에서 동작하는 익명 채팅 프로그램을 개발한다. 카카오톡의 오픈채팅과 유사한 UX를 제공하되, 완전한 익명성을 보장하며 커스텀 이모지 마켓, 채팅방 관리 기능 등 차별화된 기능을 포함한다.

### 1.2 Background

- 익명 소통에 대한 수요 증가
- 기존 익명 채팅 서비스의 부족한 관리 기능 및 UX
- 카카오톡/디스코드 수준의 채팅방 관리 기능을 익명 환경에서 제공
- 커스텀 이모지 생태계를 통한 커뮤니티 활성화

### 1.3 Related Documents

- Design: `docs/02-design/features/anonymous-chat.design.md` (예정)
- Schema: `docs/01-plan/schema.md` (예정)
- Conventions: `docs/01-plan/conventions.md` (예정)

---

## 2. Scope

### 2.1 In Scope

- [ ] 크로스플랫폼 클라이언트 (React Native + WebView: iOS, Android, PC Web)
- [ ] 익명 사용자 시스템 (닉네임 기반, 계정 없음)
- [ ] 오픈 채팅방 생성/참여/탈퇴
- [ ] 실시간 텍스트 메시지 송수신
- [ ] 이모지 전송 및 이모지 마켓플레이스
- [ ] 사진/동영상/파일 전송
- [ ] 채팅방 관리 기능 (대문, 로고, 제목, 설명, 해시태그)
- [ ] 역할/권한 시스템 (방장, 부방장, 일반 유저)
- [ ] 유저 관리 (강퇴, 밴, 뮤트)
- [ ] 유저 간 차단/차단 해제
- [ ] 블랙 & 화이트 UI 테마
- [ ] 1,000명 초기 규모, 확장 가능 아키텍처

### 2.2 Out of Scope

- 1:1 다이렉트 메시지 (v2에서 고려)
- 음성/영상 통화 기능
- 결제/과금 시스템
- 이모지 마켓 유료 판매 기능
- 소셜 로그인 (익명성 유지를 위해 제외)
- 국제화(i18n) - 초기 버전은 한국어 중심
- 푸시 알림 (v2에서 고려)

---

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Status |
|----|-------------|----------|--------|
| **채팅 핵심** | | | |
| FR-01 | 오픈 채팅방 생성 (제목, 설명, 해시태그, 로고, 대문 이미지 설정) | High | Pending |
| FR-02 | 오픈 채팅방 목록 탐색 및 검색 (해시태그, 제목 기반) | High | Pending |
| FR-03 | 채팅방 참여/탈퇴 | High | Pending |
| FR-04 | 실시간 텍스트 메시지 송수신 | High | Pending |
| FR-05 | 메시지 읽음 표시 (읽은 수 카운트) | Medium | Pending |
| FR-06 | 메시지 삭제 (본인 메시지) | Medium | Pending |
| **미디어/파일** | | | |
| FR-07 | 사진 전송 (미리보기 + 원본) | High | Pending |
| FR-08 | 동영상 전송 (미리보기 + 스트리밍) | High | Pending |
| FR-09 | 파일 전송 (최대 100MB) | Medium | Pending |
| FR-10 | 미디어 갤러리 (채팅방별 사진/동영상 모아보기) | Low | Pending |
| **이모지 시스템** | | | |
| FR-11 | 기본 이모지 전송 (유니코드 이모지) | High | Pending |
| FR-12 | 이모지 마켓플레이스 - 이모지 팩 업로드 | High | Pending |
| FR-13 | 이모지 마켓플레이스 - 이모지 팩 검색/탐색 | High | Pending |
| FR-14 | 방장이 이모지 팩을 채팅방에 추가 | High | Pending |
| FR-15 | 유저 채팅방 접속 시 이모지 팩 자동 다운로드 | High | Pending |
| FR-16 | 채팅방별 이모지 팩 격리 (해당 방에서만 사용 가능) | High | Pending |
| **사용자 시스템** | | | |
| FR-17 | 익명 닉네임 설정 (채팅방별 다른 닉네임 가능) | High | Pending |
| FR-18 | 유저 프로필 (닉네임, 프로필 이미지) | Medium | Pending |
| FR-19 | 유저 간 차단/차단 해제 (채팅방 내) | High | Pending |
| FR-20 | 차단된 유저의 메시지 숨김 처리 | High | Pending |
| **채팅방 관리** | | | |
| FR-21 | 역할 시스템 (방장, 부방장, 일반) | High | Pending |
| FR-22 | 권한 설정 (메시지 삭제, 유저 강퇴, 뮤트 등) | High | Pending |
| FR-23 | 유저 강퇴/밴 | High | Pending |
| FR-24 | 유저 뮤트 (일시적 발언 금지) | Medium | Pending |
| FR-25 | 채팅방 설정 변경 (대문, 로고, 제목, 설명, 해시태그) | High | Pending |
| FR-26 | 채팅방 공지 기능 | Medium | Pending |
| **플랫폼** | | | |
| FR-27 | React Native 모바일 앱 (iOS + Android) | High | Pending |
| FR-28 | WebView 기반 PC 웹 클라이언트 | High | Pending |
| FR-29 | 반응형 UI (모바일/태블릿/데스크톱) | High | Pending |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method |
|----------|----------|-------------------|
| **Performance** | 메시지 전송 지연 < 100ms (같은 리전) | WebSocket latency 측정 |
| **Performance** | 채팅방 목록 로딩 < 500ms | API response time |
| **Performance** | 이미지 미리보기 로딩 < 1s | CDN 기반 측정 |
| **Scalability** | 초기 1,000 동시접속 지원 | Load test (k6/Artillery) |
| **Scalability** | 수평 확장으로 10,000+ 지원 가능한 설계 | Architecture review |
| **Security** | 메시지 전송 시 TLS 암호화 | SSL 인증서 검증 |
| **Security** | 익명 유저 식별 정보 서버 미저장 | Security audit |
| **Availability** | 99.5% uptime (초기) | Monitoring |
| **UX** | 카카오톡 수준의 직관적 UI | UX 테스트 |
| **Accessibility** | 블랙/화이트 고대비 테마 | WCAG 2.1 AA |

---

## 4. Success Criteria

### 4.1 Definition of Done

- [ ] 모든 High priority 기능 요구사항 구현 완료
- [ ] 모바일(iOS/Android) + PC 웹에서 정상 동작 확인
- [ ] 실시간 채팅 메시지 송수신 정상 동작
- [ ] 이모지 마켓 → 채팅방 추가 → 자동 다운로드 플로우 정상 동작
- [ ] 채팅방 관리 기능 (역할/권한/강퇴/밴) 정상 동작
- [ ] 유저 차단/차단 해제 정상 동작
- [ ] 사진/동영상/파일 전송 정상 동작
- [ ] 블랙 & 화이트 UI 테마 적용 완료
- [ ] 1,000명 동시접속 부하 테스트 통과

### 4.2 Quality Criteria

- [ ] 코드 린트 에러 0개
- [ ] TypeScript strict mode 적용
- [ ] 주요 비즈니스 로직 테스트 커버리지 70% 이상
- [ ] 빌드 성공 (iOS, Android, Web)
- [ ] Lighthouse Performance 점수 80+ (Web)

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| WebSocket 연결 불안정 | High | Medium | 재연결 로직 + 메시지 큐 + 오프라인 캐싱 |
| 대량 동시접속 시 서버 과부하 | High | Medium | 수평 확장 가능한 아키텍처, Redis Pub/Sub, 로드밸런서 |
| 이모지 팩 대용량 다운로드 트래픽 | Medium | High | CDN 활용, 지연 로딩, 캐싱 전략 |
| 익명 환경에서의 악성 콘텐츠/스팸 | High | High | 신고 기능, 자동 필터, IP 기반 제한 |
| React Native + WebView 성능 이슈 | Medium | Medium | 네이티브 모듈 최적화, FlatList 가상화 |
| 파일/미디어 저장 비용 증가 | Medium | High | S3 + CloudFront, 파일 크기 제한, 자동 삭제 정책 |
| 크로스플랫폼 UI 일관성 유지 어려움 | Medium | Medium | 공통 디자인 시스템, 플랫폼별 컴포넌트 추상화 |

---

## 6. Architecture Considerations

### 6.1 Project Level Selection

| Level | Characteristics | Recommended For | Selected |
|-------|-----------------|-----------------|:--------:|
| **Starter** | Simple structure | Static sites, portfolios | ☐ |
| **Dynamic** | Feature-based modules, BaaS integration | Web apps with backend, SaaS MVPs | ☑ |
| **Enterprise** | Strict layer separation, DI, microservices | High-traffic systems | ☐ |

> **선택 근거**: 초기 1,000명 규모의 MVP로 시작하지만 확장 가능성을 고려하여 Dynamic 레벨로 시작.
> Feature-based 모듈 구조로 추후 Enterprise 전환이 용이하도록 설계.

### 6.2 Key Architectural Decisions

| Decision | Options | Selected | Rationale |
|----------|---------|----------|-----------|
| **Mobile Framework** | React Native / Flutter / Ionic | React Native | WebView 통합 용이, 커뮤니티 활성, 사용자 요구사항 |
| **PC Client** | Electron / Web / PWA | Web (React) | WebView와 코드 공유 극대화, 배포 용이 |
| **UI Framework** | React Native Paper / NativeBase / Custom | Custom + react-native-elements | 블랙&화이트 커스텀 테마 적합 |
| **State Management** | Zustand / Redux Toolkit / Jotai | Zustand | 경량, 직관적 API, React Native 호환 |
| **Real-time** | Socket.IO / WebSocket / Firebase | Socket.IO | 자동 재연결, Room 개념 내장, 폴백 지원 |
| **Backend** | Node.js + Express / NestJS / Fastify | Node.js + Express + Socket.IO | Socket.IO 통합 용이, 빠른 개발 |
| **Database** | PostgreSQL / MongoDB / MySQL | PostgreSQL | JSONB 지원, 확장성, 관계형 데이터 적합 |
| **Cache/Pub-Sub** | Redis / Memcached | Redis | Pub/Sub으로 Socket.IO 스케일아웃, 세션/캐시 |
| **File Storage** | AWS S3 / Cloudflare R2 / MinIO | AWS S3 + CloudFront | CDN 연동, 비용 효율, 확장성 |
| **Styling** | Tailwind / StyleSheet / styled-components | React Native StyleSheet + Tailwind (Web) | 플랫폼별 최적화 |
| **Navigation** | React Navigation | React Navigation v7 | React Native 표준 |
| **API Client** | fetch / axios / react-query | TanStack Query + axios | 캐싱, 자동 재요청, 에러 핸들링 |

### 6.3 System Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                      Client Layer                           │
├───────────────────┬───────────────────┬─────────────────────┤
│  React Native App │  React Native App │   React Web App     │
│  (iOS)            │  (Android)        │   (PC Browser)      │
│  + WebView        │  + WebView        │                     │
└────────┬──────────┴────────┬──────────┴──────────┬──────────┘
         │                   │                     │
         └───────────────────┼─────────────────────┘
                             │
              ┌──────────────┴──────────────┐
              │        API Gateway          │
              │     (Nginx / ALB)           │
              └──────────────┬──────────────┘
                             │
         ┌───────────────────┼───────────────────┐
         │                   │                   │
┌────────┴────────┐ ┌───────┴───────┐ ┌────────┴────────┐
│  REST API       │ │  WebSocket    │ │  Static/CDN     │
│  (Express.js)   │ │  (Socket.IO)  │ │  (CloudFront)   │
│  - Auth         │ │  - Chat       │ │  - Images       │
│  - Rooms        │ │  - Presence   │ │  - Videos       │
│  - Users        │ │  - Typing     │ │  - Emoji Packs  │
│  - Emoji Market │ │               │ │  - Files        │
└────────┬────────┘ └───────┬───────┘ └─────────────────┘
         │                  │
         └────────┬─────────┘
                  │
    ┌─────────────┼─────────────┐
    │             │             │
┌───┴───┐  ┌─────┴─────┐  ┌───┴───┐
│ Postgres│  │   Redis    │  │  S3   │
│ (Data)  │  │ (Cache/    │  │(Files)│
│         │  │  Pub/Sub)  │  │       │
└─────────┘  └───────────┘  └───────┘
```

### 6.4 Clean Architecture Approach

```
Selected Level: Dynamic (Feature-Based Modules)

Folder Structure:
┌─────────────────────────────────────────────────────┐
│ mobile_chat_2/                                       │
│ ├── apps/                                            │
│ │   ├── mobile/              # React Native App      │
│ │   │   ├── src/                                     │
│ │   │   │   ├── components/  # 공통 UI 컴포넌트       │
│ │   │   │   ├── features/    # 기능별 모듈            │
│ │   │   │   │   ├── chat/    # 채팅 기능              │
│ │   │   │   │   ├── room/    # 채팅방 관리            │
│ │   │   │   │   ├── emoji/   # 이모지 시스템          │
│ │   │   │   │   ├── media/   # 미디어/파일 전송       │
│ │   │   │   │   └── user/    # 유저/프로필            │
│ │   │   │   ├── navigation/  # 네비게이션             │
│ │   │   │   ├── services/    # API/Socket 서비스      │
│ │   │   │   ├── stores/      # Zustand 스토어         │
│ │   │   │   ├── theme/       # 블랙&화이트 테마       │
│ │   │   │   ├── types/       # TypeScript 타입        │
│ │   │   │   └── utils/       # 유틸리티               │
│ │   │   └── package.json                             │
│ │   └── web/                 # React Web App (PC)    │
│ │       ├── src/                                     │
│ │       │   ├── components/                          │
│ │       │   ├── features/    # 모바일과 공유          │
│ │       │   └── ...                                  │
│ │       └── package.json                             │
│ ├── packages/                                        │
│ │   └── shared/              # 공유 코드 (types, utils)│
│ ├── server/                  # Backend                │
│ │   ├── src/                                         │
│ │   │   ├── routes/          # REST API 라우트        │
│ │   │   ├── socket/          # Socket.IO 핸들러       │
│ │   │   ├── models/          # DB 모델 (Prisma)      │
│ │   │   ├── services/        # 비즈니스 로직          │
│ │   │   ├── middleware/      # 인증, 에러 핸들링       │
│ │   │   └── utils/                                   │
│ │   └── package.json                                 │
│ ├── docs/                    # PDCA 문서              │
│ └── package.json             # Monorepo root          │
└─────────────────────────────────────────────────────┘
```

---

## 7. Convention Prerequisites

### 7.1 Existing Project Conventions

- [ ] `CLAUDE.md` has coding conventions section
- [ ] `docs/01-plan/conventions.md` exists (Phase 2 output)
- [ ] `CONVENTIONS.md` exists at project root
- [ ] ESLint configuration (`.eslintrc.*`)
- [ ] Prettier configuration (`.prettierrc`)
- [ ] TypeScript configuration (`tsconfig.json`)

### 7.2 Conventions to Define/Verify

| Category | Current State | To Define | Priority |
|----------|---------------|-----------|:--------:|
| **Naming** | Missing | camelCase (변수/함수), PascalCase (컴포넌트/타입), kebab-case (파일) | High |
| **Folder structure** | Missing | Feature-based modular structure (위 6.4 참조) | High |
| **Import order** | Missing | 1. React/RN → 2. 외부 패키지 → 3. 내부 모듈 → 4. 타입 | Medium |
| **Environment variables** | Missing | NEXT_PUBLIC_ / EXPO_PUBLIC_ 프리픽스 규칙 | Medium |
| **Error handling** | Missing | try-catch + 에러 바운더리 + Toast 알림 | Medium |
| **API Response** | Missing | `{ success, data, error, message }` 표준 포맷 | High |
| **Socket Events** | Missing | `namespace:action` 네이밍 (e.g., `chat:message`) | High |

### 7.3 Environment Variables Needed

| Variable | Purpose | Scope | To Be Created |
|----------|---------|-------|:-------------:|
| `API_URL` | REST API 서버 주소 | Client | ☑ |
| `WS_URL` | WebSocket 서버 주소 | Client | ☑ |
| `DATABASE_URL` | PostgreSQL 연결 문자열 | Server | ☑ |
| `REDIS_URL` | Redis 연결 문자열 | Server | ☑ |
| `AWS_S3_BUCKET` | S3 버킷명 | Server | ☑ |
| `AWS_S3_REGION` | S3 리전 | Server | ☑ |
| `AWS_ACCESS_KEY_ID` | AWS 인증 키 | Server | ☑ |
| `AWS_SECRET_ACCESS_KEY` | AWS 시크릿 키 | Server | ☑ |
| `CDN_URL` | CloudFront 도메인 | Client/Server | ☑ |
| `JWT_SECRET` | 익명 세션 토큰 시크릿 | Server | ☑ |
| `MAX_FILE_SIZE` | 최대 파일 업로드 크기 (MB) | Server | ☑ |

### 7.4 Pipeline Integration

| Phase | Status | Document Location | Command |
|-------|:------:|-------------------|---------|
| Phase 1 (Schema) | ☐ | `docs/01-plan/schema.md` | `/phase-1-schema` |
| Phase 2 (Convention) | ☐ | `docs/01-plan/conventions.md` | `/phase-2-convention` |

---

## 8. Feature Breakdown & Implementation Priority

### Phase 1 - MVP Core (Week 1-4)

| Priority | Feature | Dependencies |
|----------|---------|-------------|
| P0 | 프로젝트 세팅 (Monorepo, TypeScript, ESLint) | None |
| P0 | 서버 기본 구조 (Express + Socket.IO + PostgreSQL + Redis) | None |
| P0 | 익명 세션 시스템 (JWT 기반 임시 토큰) | Server |
| P0 | 채팅방 CRUD (생성, 목록, 상세, 삭제) | Server |
| P0 | 실시간 메시지 송수신 (Socket.IO) | Server + Client |
| P0 | 블랙 & 화이트 테마 시스템 | Client |
| P0 | 기본 UI (채팅방 목록 + 채팅 화면 + 메시지 입력) | Client |

### Phase 2 - 채팅방 관리 (Week 5-6)

| Priority | Feature | Dependencies |
|----------|---------|-------------|
| P1 | 채팅방 설정 (대문, 로고, 제목, 설명, 해시태그) | Phase 1 |
| P1 | 역할/권한 시스템 (방장, 부방장, 일반) | Phase 1 |
| P1 | 유저 관리 (강퇴, 밴, 뮤트) | 역할 시스템 |
| P1 | 유저 차단/차단 해제 | Phase 1 |
| P1 | 채팅방 검색 (해시태그, 제목) | Phase 1 |

### Phase 3 - 미디어 & 파일 (Week 7-8)

| Priority | Feature | Dependencies |
|----------|---------|-------------|
| P1 | 사진 전송 (S3 업로드 + 미리보기) | Phase 1 + S3 |
| P1 | 동영상 전송 (S3 + 스트리밍) | Phase 1 + S3 |
| P2 | 파일 전송 (100MB 제한) | Phase 1 + S3 |
| P2 | 미디어 갤러리 | 미디어 전송 |

### Phase 4 - 이모지 시스템 (Week 9-11)

| Priority | Feature | Dependencies |
|----------|---------|-------------|
| P1 | 기본 이모지 전송 (유니코드) | Phase 1 |
| P1 | 이모지 마켓플레이스 (업로드, 검색, 다운로드) | Phase 1 + S3 |
| P1 | 채팅방 이모지 팩 추가 (방장 전용) | 이모지 마켓 + 역할 시스템 |
| P1 | 이모지 팩 자동 다운로드 (접속 시) | 이모지 팩 시스템 |
| P1 | 채팅방별 이모지 격리 | 이모지 팩 시스템 |

### Phase 5 - 크로스플랫폼 최적화 (Week 12-13)

| Priority | Feature | Dependencies |
|----------|---------|-------------|
| P1 | React Native 모바일 최적화 | Phase 1-4 |
| P1 | PC 웹 반응형 UI | Phase 1-4 |
| P2 | 오프라인 메시지 캐싱 | Phase 1 |
| P2 | 성능 최적화 (가상 스크롤, 이미지 캐싱) | Phase 1-4 |

---

## 9. Data Model Overview

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│    Users     │────<│  RoomMembers │>────│    Rooms     │
│              │     │              │     │              │
│ id (uuid)    │     │ userId       │     │ id (uuid)    │
│ nickname     │     │ roomId       │     │ title        │
│ avatarUrl    │     │ role         │     │ description  │
│ sessionToken │     │ joinedAt     │     │ coverImage   │
│ createdAt    │     │ isMuted      │     │ logoImage    │
│ lastActiveAt │     │ isBanned     │     │ hashtags[]   │
└──────────────┘     └──────────────┘     │ maxMembers   │
       │                                   │ createdBy    │
       │                                   │ createdAt    │
       │             ┌──────────────┐     └──────────────┘
       │             │   Messages   │            │
       │             │              │            │
       └────────────>│ id (uuid)    │<───────────┘
                     │ roomId       │
                     │ userId       │
                     │ type         │  (text/image/video/file/emoji)
                     │ content      │
                     │ metadata     │  (JSONB: fileUrl, thumbUrl, etc.)
                     │ createdAt    │
                     │ deletedAt    │
                     └──────────────┘

┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  EmojiPacks  │────<│RoomEmojiPacks│>────│    Rooms     │
│              │     │              │     │              │
│ id (uuid)    │     │ packId       │     │              │
│ name         │     │ roomId       │     │              │
│ description  │     │ addedBy      │     │              │
│ creatorId    │     │ addedAt      │     │              │
│ thumbnailUrl │     └──────────────┘     └──────────────┘
│ downloadCount│
│ createdAt    │
└──────┬───────┘
       │
       │      ┌──────────────┐
       └─────>│   Emojis     │
              │              │
              │ id (uuid)    │
              │ packId       │
              │ name         │
              │ imageUrl     │
              │ order        │
              └──────────────┘

┌──────────────┐
│  UserBlocks  │
│              │
│ blockerId    │
│ blockedId    │
│ roomId       │  (채팅방 내 차단)
│ createdAt    │
└──────────────┘
```

---

## 10. Next Steps

1. [ ] Design 문서 작성 (`/pdca design anonymous-chat`)
2. [ ] Schema 정의 (Phase 1 - 데이터 모델 상세화)
3. [ ] Convention 문서 작성 (Phase 2 - 코딩 규칙)
4. [ ] 프로젝트 초기화 (Monorepo + TypeScript + ESLint)
5. [ ] 구현 시작

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-02-07 | Initial draft - Full planning document | AI Assistant |
