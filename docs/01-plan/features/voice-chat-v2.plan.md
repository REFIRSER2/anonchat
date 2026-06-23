# Voice Chat V2 Planning Document

> **Summary**: 기존 WebRTC P2P 음성 채팅의 품질 개선, 안정성 강화, UX 향상
>
> **Project**: Anonymous Chat (mobile_chat_2)
> **Version**: 1.0.0
> **Author**: AI Agent Team
> **Date**: 2026-03-14
> **Status**: Draft

---

## 1. Overview

### 1.1 Purpose

기존 음성 채팅 기능의 안정성, 음질, UX를 전면 개선한다.
현재 P2P 구조의 한계를 보완하고, 대규모 참여자 지원을 위한 SFU 아키텍처 도입을 검토한다.
데스크탑과 웹에서의 음성 채팅 경험을 통합적으로 향상시킨다.

### 1.2 Background

- **현재 구현**: WebRTC P2P + coturn TURN 릴레이, Opus 32kbps + DTX
- **20개 음성 컴포넌트**: WebRTCManager, VoiceChannelPage, VoicePanelPage, VoiceControlBar 등
- **데스크탑 PTT**: uiohook-napi로 F13 키 후크
- **협업 기능**: 화이트보드(CollabWhiteboard), 문서 공동 편집(CollabDocument)
- **문제점**:
  - P2P 구조로 3명 이상에서 연결 불안정
  - ICE 재시작 로직이 단순 (3초 딜레이)
  - 네트워크 변경 시 재연결 실패 가능
  - 음성 품질 피드백 없음 (비트레이트, 패킷 손실 등)
  - 모바일에서의 음성 채팅 미구현

### 1.3 Related Documents

- Design: `docs/02-design/features/voice-chat-v2.design.md` (생성 예정)
- 기존 음성 코드: `apps/web/src/voice/`
- 서버 핸들러: `server/src/socket/voice.handler.ts`
- TURN 설정: `server/turnserver.conf`

---

## 2. Scope

### 2.1 In Scope

- [ ] 음성 연결 안정성 강화 (ICE 재시작 개선, 네트워크 전환 대응)
- [ ] 음질 개선 (적응형 비트레이트, 노이즈 억제, 에코 캔슬링 강화)
- [ ] 음성 채팅 UX 개선 (참가자 그리드, 볼륨 인디케이터, 연결 상태 표시)
- [ ] SFU(Selective Forwarding Unit) 도입 검토 및 하이브리드 아키텍처
- [ ] 데스크탑 PTT 개선 (키 커스터마이징, 시각적 피드백)
- [ ] 음성 통계 대시보드 (비트레이트, 지연시간, 패킷 손실 모니터링)
- [ ] 오디오 장치 핫스왑 (장치 변경 시 자동 전환)
- [ ] 음성 채널 참가자 상한 관리 개선

### 2.2 Out of Scope

- 영상 통화 (별도 PDCA: video-call)
- 화이트보드/문서 공동편집 기능 변경 (기존 유지)
- 모바일 음성 채팅 (별도 고려)
- 녹음/녹화 기능

---

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Status |
|----|-------------|----------|--------|
| FR-01 | 적응형 비트레이트: 네트워크 상태에 따라 16~128kbps 자동 조절 | High | Pending |
| FR-02 | ICE 재시작 개선: exponential backoff + 연결 상태 모니터링 | High | Pending |
| FR-03 | WebRTC 통계 수집: RTCStatsReport에서 비트레이트/지연/손실 추출 | High | Pending |
| FR-04 | 음성 활동 감지(VAD) 개선: 현재 speaking detection 고도화 | Medium | Pending |
| FR-05 | 노이즈 게이트 UI 개선: 실시간 레벨 미터 시각화 | Medium | Pending |
| FR-06 | 오디오 장치 핫스왑: devicechange 이벤트 감지 + 자동 전환 | Medium | Pending |
| FR-07 | PTT 키 커스터마이징: 데스크탑 설정에서 키 변경 가능 | Medium | Pending |
| FR-08 | 연결 품질 인디케이터: 참가자별 네트워크 상태 시각화 (좋음/보통/나쁨) | High | Pending |
| FR-09 | 자동 재연결: 네트워크 전환 시 자동으로 재연결 시도 | High | Pending |
| FR-10 | SFU 하이브리드 모드: 4명 이상 시 P2P → SFU 자동 전환 | Low | Pending |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method |
|----------|----------|-------------------|
| 지연시간 | 음성 지연 < 150ms (P2P), < 300ms (TURN) | WebRTC 통계 |
| 안정성 | 30분 연속 통화 시 연결 유지율 > 99% | 스트레스 테스트 |
| 음질 | Opus 적응형 인코딩, DTX 유지 | 청취 테스트 |
| CPU | 음성 처리 CPU < 10% (4명 기준) | 성능 모니터링 |

---

## 4. Success Criteria

### 4.1 Definition of Done

- [ ] ICE 재시작 개선 구현 및 테스트
- [ ] 적응형 비트레이트 구현
- [ ] 통계 대시보드 UI 구현
- [ ] 오디오 장치 핫스왑 구현
- [ ] 데스크탑/웹 모두에서 30분 연속 통화 테스트 통과

### 4.2 Quality Criteria

- [ ] 3명 이상 동시 통화 안정성 확인
- [ ] 네트워크 전환 시나리오 테스트 통과
- [ ] 빌드 성공 (웹 + 데스크탑)

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| SFU 서버 도입 시 인프라 복잡도 증가 | High | Medium | 초기 P2P 개선에 집중, SFU는 후속 단계 |
| WebRTC API 브라우저 호환성 차이 | Medium | Low | Electron Chromium 통일, adapter.js 사용 |
| 적응형 비트레이트 품질 저하 | Medium | Medium | 최소 비트레이트 16kbps 보장, 사용자 설정 가능 |
| coturn 서버 리소스 부족 | Medium | Medium | TURN 릴레이 모니터링, 리소스 알림 |

---

## 6. Architecture Considerations

### 6.1 Project Level Selection

| Level | Characteristics | Recommended For | Selected |
|-------|-----------------|-----------------|:--------:|
| **Starter** | Simple structure | Static sites | ☐ |
| **Dynamic** | Feature-based modules | Web apps | ☐ |
| **Enterprise** | Strict layer separation | High-traffic systems | ☑ |

### 6.2 Key Architectural Decisions

| Decision | Options | Selected | Rationale |
|----------|---------|----------|-----------|
| 미디어 서버 | P2P only / SFU(mediasoup) / MCU | P2P + SFU 하이브리드 | 소규모 P2P, 대규모 SFU |
| 통계 수집 | RTCStatsReport / 서버 로그 | RTCStatsReport | 클라이언트에서 직접 수집 |
| 노이즈 억제 | Web Audio API / RNNoise WASM | Web Audio API | 추가 의존성 최소화 |
| 재연결 전략 | 단순 재시도 / Exponential Backoff | Exponential Backoff | 안정성 향상 |

### 6.3 Voice Architecture Overview

```
현재 구조:
┌──────┐     WebRTC P2P     ┌──────┐
│User A│◄──────────────────►│User B│
└──┬───┘                    └──┬───┘
   │  Socket.IO signaling      │
   └────────┐  ┌───────────────┘
            ▼  ▼
        ┌────────┐
        │ Server │ (signaling only)
        │ coturn │ (TURN relay)
        └────────┘

개선 목표 (하이브리드):
┌──────┐  P2P (≤3명)  ┌──────┐
│User A│◄────────────►│User B│
└──────┘              └──────┘

┌──────┐  SFU (4명+)  ┌──────────┐  ┌──────┐
│User A│◄────────────►│ mediasoup │◄►│User C│
└──────┘              └──────────┘  └──────┘
```

---

## 7. Convention Prerequisites

### 7.1 Existing Voice Code Conventions

- [x] WebRTCManager.ts: 클래스 기반 싱글톤 패턴
- [x] voice.store.ts: Zustand 스토어
- [x] Socket 이벤트: `voice:` 접두사 (voice:join, voice:leave 등)
- [x] 타입 정의: `packages/shared/src/types/voice.ts`

### 7.2 Conventions to Define/Verify

| Category | Current State | To Define | Priority |
|----------|---------------|-----------|:--------:|
| **WebRTC 에러 처리** | 기본적 | 체계적 에러 코드 + 사용자 메시지 | High |
| **통계 데이터 포맷** | 미정의 | RTCStats 추출 필드 표준화 | High |
| **오디오 설정 상수** | WebRTCManager 내부 | constants 파일로 분리 | Medium |
| **연결 상태 enum** | 문자열 리터럴 | 정식 enum 타입 정의 | Medium |

---

## 8. Agent Team Configuration

### 8.1 Team Structure

| Role | Agent Type | Responsibility |
|------|-----------|---------------|
| **Lead** | cto-lead (opus) | 아키텍처 설계, WebRTC 전략 결정, 품질 관리 |
| **Frontend Dev** | general-purpose | 음성 UI 컴포넌트, 통계 대시보드, VoiceControlBar |
| **Backend Dev** | general-purpose | Socket 핸들러 개선, SFU 서버 설정, TURN 관리 |

### 8.2 Work Distribution

| Phase | Lead | Frontend Dev | Backend Dev |
|-------|------|-------------|-------------|
| Plan | 설계/검토 | - | - |
| Design | WebRTC 아키텍처 | UI 설계 | 서버 설계 |
| Do | 코드 리뷰 | 클라이언트 구현 | 서버/SFU 구현 |
| Check | 갭 분석 | UI 수정 | 서버 수정 |

---

## 9. Next Steps

1. [ ] Write design document (`voice-chat-v2.design.md`)
2. [ ] WebRTC 통계 수집 프로토타입
3. [ ] SFU(mediasoup) 도입 가능성 검증
4. [ ] Team review and approval

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-03-14 | Initial draft | AI Agent Team |
