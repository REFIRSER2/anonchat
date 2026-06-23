# UI/UX Improvement Planning Document

> **Summary**: 데스크탑(Electron)과 웹 앱의 UI/UX 전면 개선 - 모던 디자인 시스템 도입 및 사용성 향상
>
> **Project**: Anonymous Chat (mobile_chat_2)
> **Version**: 1.0.0
> **Author**: AI Agent Team
> **Date**: 2026-03-14
> **Status**: Draft

---

## 1. Overview

### 1.1 Purpose

현재 Tailwind CSS + 커스텀 CSS 변수 기반의 UI를 모던하고 일관성 있는 디자인 시스템으로 개선한다.
25개 이상의 페이지와 20개 이상의 음성 관련 컴포넌트의 UX를 통합적으로 개선하여
데스크탑과 웹 모두에서 일관된 사용 경험을 제공한다.

### 1.2 Background

- 현재 UI: Tailwind CSS + Lucide React 아이콘, shadcn/ui 등 컴포넌트 라이브러리 미사용
- 25+ 페이지가 개별적으로 스타일링되어 있어 디자인 일관성 부족
- 데스크탑(Electron)과 웹 간 UI 차이 존재 (TitleBar, 알림, 오버레이 등)
- 다크 모드 지원은 있으나 테마 시스템이 CSS 변수 수준으로만 구현됨
- 모바일(React Native)은 별도 UI이므로 이번 스코프에서 제외

### 1.3 Related Documents

- Design: `docs/02-design/features/ui-ux-improvement.design.md` (생성 예정)
- 기존 테마: `packages/shared/src/theme/`
- 현재 컴포넌트: `apps/web/src/components/`

---

## 2. Scope

### 2.1 In Scope

- [ ] 공통 디자인 시스템 컴포넌트 구축 (Button, Input, Modal, Card, Toast 등)
- [ ] 주요 페이지 UI 리디자인 (ChatPage, RoomListPage, AuthPage, ProfilePage 등)
- [ ] 네비게이션/레이아웃 개선 (MainLayout, 사이드바, 탭바)
- [ ] 데스크탑 전용 UI 개선 (TitleBar, 트레이 메뉴, 알림 팝업, 스플래시)
- [ ] 다크/라이트 테마 시스템 고도화
- [ ] 반응형 디자인 개선 (데스크탑 ↔ 웹 해상도 대응)
- [ ] 애니메이션 및 트랜지션 추가 (framer-motion 또는 CSS)
- [ ] 접근성(a11y) 기본 준수 (키보드 네비게이션, ARIA 라벨)

### 2.2 Out of Scope

- 모바일(React Native) UI 개선 (별도 PDCA)
- 서버/API 변경
- 새로운 기능 추가 (기존 기능의 UI/UX만 개선)
- 성능 최적화 (별도 태스크)

---

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Status |
|----|-------------|----------|--------|
| FR-01 | 재사용 가능한 디자인 시스템 컴포넌트 라이브러리 구축 | High | Pending |
| FR-02 | ChatPage 채팅 UI 리디자인 (메시지 버블, 입력바, 첨부파일) | High | Pending |
| FR-03 | RoomListPage 리스트/그리드 뷰 개선 | High | Pending |
| FR-04 | AuthPage 로그인/회원가입 폼 UX 개선 | Medium | Pending |
| FR-05 | ProfilePage/SettingsPage 레이아웃 개선 | Medium | Pending |
| FR-06 | MainLayout 사이드바 접기/펼치기 및 네비게이션 개선 | High | Pending |
| FR-07 | 데스크탑 TitleBar 디자인 통합 | Medium | Pending |
| FR-08 | 데스크탑 알림/오버레이 토스트 디자인 개선 | Medium | Pending |
| FR-09 | 데스크탑 스플래시 스크린 리디자인 | Low | Pending |
| FR-10 | 이모지/반응 UI 개선 (EmojiMarketPage, 반응 피커) | Medium | Pending |
| FR-11 | 다크/라이트 테마 전환 시 부드러운 트랜지션 | Low | Pending |
| FR-12 | 게시판(BoardListPage, BoardDetailPage) UI 개선 | Medium | Pending |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method |
|----------|----------|-------------------|
| Performance | 페이지 전환 < 300ms, 첫 렌더링 < 1s | Lighthouse, React DevTools |
| 접근성 | WCAG 2.1 AA 기본 준수 | axe DevTools |
| 반응형 | 360px ~ 2560px 해상도 지원 | 수동 테스트 |
| 일관성 | 디자인 토큰 기반 색상/간격/타이포 통일 | 코드 리뷰 |

---

## 4. Success Criteria

### 4.1 Definition of Done

- [ ] 디자인 시스템 컴포넌트 10종 이상 구현
- [ ] 주요 5개 페이지 UI 리디자인 완료
- [ ] 데스크탑 전용 UI 3종 개선 완료
- [ ] 웹/데스크탑 일관성 확인
- [ ] 코드 리뷰 완료

### 4.2 Quality Criteria

- [ ] 디자인 토큰 일관성 100%
- [ ] 주요 페이지 Lighthouse 접근성 70+ 점
- [ ] 빌드 성공 (웹 + 데스크탑)

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| 기존 Tailwind 클래스와 신규 디자인 시스템 충돌 | Medium | Medium | 점진적 마이그레이션, 네임스페이스 분리 |
| 데스크탑 HTML 템플릿(notification.html 등) 스타일 불일치 | Medium | High | 공유 CSS 변수 파일 추출 |
| 25+ 페이지 동시 수정 시 회귀 버그 | High | Medium | 페이지별 점진적 적용, PR 단위 리뷰 |
| Electron 렌더링 차이 (Chromium 버전) | Low | Low | 주요 CSS 호환성 확인 |

---

## 6. Architecture Considerations

### 6.1 Project Level Selection

| Level | Characteristics | Recommended For | Selected |
|-------|-----------------|-----------------|:--------:|
| **Starter** | Simple structure | Static sites | ☐ |
| **Dynamic** | Feature-based modules, BaaS | Web apps with backend | ☐ |
| **Enterprise** | Strict layer separation, microservices | High-traffic systems | ☑ |

### 6.2 Key Architectural Decisions

| Decision | Options | Selected | Rationale |
|----------|---------|----------|-----------|
| 컴포넌트 라이브러리 | shadcn/ui / Radix UI / 자체 구축 | shadcn/ui + Radix UI | Tailwind 기반 호환, 커스터마이징 용이 |
| 상태 관리 | Zustand (기존) | Zustand | 이미 12개 스토어 운용 중 |
| 스타일링 | Tailwind CSS (기존) | Tailwind CSS + CSS 변수 | 기존 코드베이스 호환 |
| 애니메이션 | framer-motion / CSS Transitions | framer-motion | 복잡한 페이지 전환, 모달 애니메이션 |
| 아이콘 | Lucide React (기존) | Lucide React | 기존 일관성 유지 |

### 6.3 Clean Architecture Approach

```
Selected Level: Enterprise

UI/UX 개선 구조:
┌─────────────────────────────────────────────────────┐
│ packages/shared/src/theme/                          │
│   ├── tokens/     → 디자인 토큰 (색상, 간격, 폰트) │
│   ├── components/ → 공통 UI 컴포넌트 (shadcn 기반)  │
│   └── presets/    → 테마 프리셋                      │
├─────────────────────────────────────────────────────┤
│ apps/web/src/components/ui/                         │
│   → shadcn/ui 기반 컴포넌트 (웹 전용 확장)           │
├─────────────────────────────────────────────────────┤
│ apps/desktop/                                       │
│   → Electron HTML 템플릿 스타일 통합                 │
└─────────────────────────────────────────────────────┘
```

---

## 7. Convention Prerequisites

### 7.1 Existing Project Conventions

- [x] `CLAUDE.md` has coding conventions section
- [ ] `docs/01-plan/conventions.md` exists
- [ ] `CONVENTIONS.md` exists at project root
- [ ] ESLint configuration (`.eslintrc.*`)
- [x] Prettier configuration
- [x] TypeScript configuration (`tsconfig.json`)

### 7.2 Conventions to Define/Verify

| Category | Current State | To Define | Priority |
|----------|---------------|-----------|:--------:|
| **컴포넌트 네이밍** | PascalCase 사용 중 | UI 컴포넌트 접두사 규칙 | High |
| **폴더 구조** | pages/ + components/ | ui/ 디렉토리 추가 | High |
| **CSS 클래스 순서** | 비정형 | Tailwind 클래스 정렬 규칙 | Medium |
| **테마 변수 네이밍** | dark-bg-* 패턴 | 체계적 토큰 네이밍 | High |
| **컴포넌트 API** | 비표준 | Props 인터페이스 표준화 | Medium |

### 7.3 Environment Variables Needed

| Variable | Purpose | Scope | To Be Created |
|----------|---------|-------|:-------------:|
| 기존 변수 모두 유지 | - | - | ☐ |
| (UI/UX 개선에 새 환경변수 불필요) | - | - | - |

---

## 8. Agent Team Configuration

### 8.1 Team Structure

| Role | Agent Type | Responsibility |
|------|-----------|---------------|
| **Lead** | cto-lead (opus) | 계획 수립, 설계, 태스크 분배, 품질 관리 |
| **Frontend Dev** | general-purpose | 웹 UI 컴포넌트 개발, 페이지 리디자인 |
| **Desktop Dev** | general-purpose | Electron HTML 템플릿, 데스크탑 전용 UI |

### 8.2 Work Distribution

| Phase | Lead | Frontend Dev | Desktop Dev |
|-------|------|-------------|-------------|
| Plan | 설계/검토 | - | - |
| Design | 아키텍처 | 컴포넌트 설계 | 데스크탑 UI 설계 |
| Do | 코드 리뷰 | 웹 페이지 구현 | Electron 템플릿 |
| Check | 갭 분석 | 수정 | 수정 |

---

## 9. Next Steps

1. [ ] Write design document (`ui-ux-improvement.design.md`)
2. [ ] Team review and approval
3. [ ] Start implementation (디자인 시스템 → 페이지별 적용)

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-03-14 | Initial draft | AI Agent Team |
