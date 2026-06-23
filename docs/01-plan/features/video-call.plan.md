# Video Call Planning Document

> **Summary**: WebRTC 기반 영상 통화 기능 신규 추가 - 1:1 및 그룹 영상 통화 지원
>
> **Project**: Anonymous Chat (mobile_chat_2)
> **Version**: 1.0.0
> **Author**: AI Agent Team
> **Date**: 2026-03-14
> **Status**: Draft

---

## 1. Overview

### 1.1 Purpose

기존 음성 채팅 인프라(WebRTC P2P + coturn)를 활용하여 영상 통화 기능을 추가한다.
1:1 영상 통화와 소규모 그룹 영상 통화(최대 4명)를 지원하며,
화면 공유 기능을 영상 통화와 통합한다.

### 1.2 Background

- **기존 인프라**: WebRTC P2P, VP9 코덱 설정 존재, 카메라 토글/화면 공유 토글 UI 이미 구현
- **VideoGrid.tsx**: 반응형 비디오 그리드 컴포넌트 존재 (1~4 컬럼)
- **WebRTCManager.ts**: VP9 비디오 코덱 선호 설정, 비디오 품질 티어 정의 완료
  - Low: 320x240@15fps, Medium: 640x480@24fps, High: 1280x720@30fps
- **MeetingPanel.tsx**: 미팅 패널 UI 존재 (비디오/화이트보드/문서 탭)
- **현재 문제**:
  - 카메라/화면공유 토글은 있으나 실제 비디오 스트림 처리가 불완전
  - 영상 통화 전용 UI(통화 수신/발신 화면)가 없음
  - 영상 통화 중 오디오와 비디오 동기화 관리 부재
  - 1:1 다이렉트 영상 통화 기능 미구현 (채널 기반만 존재)

### 1.3 Related Documents

- Design: `docs/02-design/features/video-call.design.md` (생성 예정)
- 기존 비디오 관련: `apps/web/src/voice/VideoGrid.tsx`, `MeetingPanel.tsx`
- WebRTC 매니저: `apps/web/src/voice/WebRTCManager.ts`
- 화면 공유: `apps/web/src/voice/ScreenShareView.tsx`, `ScreenSourcePicker.tsx`

---

## 2. Scope

### 2.1 In Scope

- [ ] 1:1 다이렉트 영상 통화 (DM에서 발신/수신)
- [ ] 그룹 영상 통화 (음성 채널 내 4명까지)
- [ ] 영상 통화 수신/발신 UI (링/벨 화면)
- [ ] 비디오 스트림 관리 (카메라 전환, 품질 제어)
- [ ] 화면 공유 + 영상 통화 동시 사용
- [ ] PiP(Picture-in-Picture) 모드 (데스크탑)
- [ ] 비디오 품질 자동 조절 (bandwidth estimation)
- [ ] 백그라운드 블러/가상 배경 (선택적)
- [ ] 데스크탑 영상 통화 윈도우 (독립 창)

### 2.2 Out of Scope

- 대규모 화상 회의 (5명 이상) - SFU 필요
- 녹화/녹음 기능
- 가상 카메라/필터 (고급 기능)
- 모바일 영상 통화 (별도 PDCA)

---

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Status |
|----|-------------|----------|--------|
| FR-01 | 1:1 영상 통화: DM에서 비디오 콜 발신/수신 | High | Pending |
| FR-02 | 그룹 영상 통화: 음성 채널에서 카메라 ON 시 비디오 그리드 표시 | High | Pending |
| FR-03 | 통화 수신 UI: 수신 알림 + 수락/거절 버튼 | High | Pending |
| FR-04 | 통화 발신 UI: 발신 중 대기 화면 + 취소 버튼 | High | Pending |
| FR-05 | 비디오 품질 선택: Low/Medium/High 수동 전환 | Medium | Pending |
| FR-06 | 비디오 품질 자동 조절: 대역폭에 따른 해상도/프레임 자동 조절 | Medium | Pending |
| FR-07 | 화면 공유 + 카메라 동시 송출 (메인: 화면, 서브: 카메라) | Medium | Pending |
| FR-08 | PiP 모드: 데스크탑에서 항상 위 작은 창으로 영상 표시 | Medium | Pending |
| FR-09 | 카메라 전환: 전면/후면(모바일), 장치 목록에서 선택(데스크탑/웹) | Medium | Pending |
| FR-10 | 영상 통화 종료 시 음성 채팅으로 자동 전환 (채널 내) | Low | Pending |
| FR-11 | 통화 중 채팅 오버레이 (텍스트 메시지 확인) | Low | Pending |
| FR-12 | 백그라운드 블러 (Web Workers + Canvas) | Low | Pending |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method |
|----------|----------|-------------------|
| 비디오 지연 | 영상 지연 < 200ms (P2P) | WebRTC 통계 |
| 해상도 | 최소 320x240, 최대 1280x720 | 비디오 트랙 설정 |
| CPU | 1:1 영상 CPU < 20%, 4명 < 40% | 성능 모니터링 |
| 대역폭 | Low 300kbps, Medium 800kbps, High 2Mbps | 네트워크 모니터링 |
| 시작 시간 | 카메라 → 영상 표시 < 3초 | 수동 측정 |

---

## 4. Success Criteria

### 4.1 Definition of Done

- [ ] 1:1 영상 통화 발신/수신/종료 완전 동작
- [ ] 그룹 영상 통화 4명까지 안정 동작
- [ ] 화면 공유 + 카메라 동시 동작
- [ ] 데스크탑/웹 모두에서 테스트 완료
- [ ] 코드 리뷰 완료

### 4.2 Quality Criteria

- [ ] 1:1 통화 연결 성공률 > 95%
- [ ] 영상 끊김 없이 10분 연속 통화
- [ ] 빌드 성공 (웹 + 데스크탑)

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| 다자간 영상 P2P 대역폭 폭발 (N*(N-1) 연결) | High | High | 최대 4명 제한, SFU 후속 도입 |
| VP9 코덱 호환성 (구형 디바이스) | Medium | Low | H.264 폴백 설정 |
| 카메라 권한 거부 시 UX | Medium | Medium | 권한 안내 모달 + 음성 전용 폴백 |
| Electron PiP 윈도우 관리 복잡도 | Medium | Medium | 기존 multi-window 패턴(VoicePanelPage) 활용 |
| TURN 서버 비디오 릴레이 부하 | High | Medium | TURN 서버 스케일링 계획 수립 |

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
| 영상 전송 | P2P / SFU / MCU | P2P (4명 한도) | 기존 인프라 활용, SFU는 후속 |
| 비디오 코덱 | VP9 / H.264 / AV1 | VP9 (H.264 폴백) | 기존 설정 활용, 압축 효율 |
| 1:1 통화 시그널링 | Socket 이벤트 / REST | Socket 이벤트 | 실시간성, 기존 패턴 |
| 배경 블러 | MediaPipe / TensorFlow.js / Canvas | Canvas + Web Worker | 경량, 추가 의존성 최소 |
| PiP | Browser API / Electron BrowserWindow | Electron BrowserWindow | 데스크탑 네이티브 경험 |

### 6.3 Video Call Architecture

```
1:1 다이렉트 영상 통화:
┌──────┐  Socket: call:invite   ┌──────┐
│Caller│─────────────────────► │Callee│
│      │◄─────────────────────│      │
│      │  Socket: call:accept  │      │
│      │                       │      │
│      │◄═══ WebRTC P2P ═════►│      │
│ A+V  │   (Audio + Video)     │ A+V  │
└──────┘                       └──────┘

그룹 영상 (채널 내):
┌──────┐         ┌──────┐
│User A│◄═══════►│User B│
│ A+V  │╲       ╱│ A+V  │
└──────┘ ╲     ╱ └──────┘
          ╲   ╱
           ╲ ╱  P2P Mesh
           ╱ ╲  (≤4 peers)
          ╱   ╲
┌──────┐╱     ╲┌──────┐
│User C│◄═════►│User D│
│ A+V  │       │ A+V  │
└──────┘       └──────┘

Socket 이벤트 플로우:
call:invite → call:accept/reject → voice:signal(offer/answer/ice)
→ call:end / call:timeout
```

---

## 7. Convention Prerequisites

### 7.1 Existing Infrastructure to Extend

- [x] WebRTCManager.ts: VP9 선호, 비디오 품질 티어 정의
- [x] VideoGrid.tsx: 반응형 비디오 그리드
- [x] voice.store.ts: isCameraOn, isScreenSharing 상태
- [x] voice.handler.ts: voice:signal, voice:camera-on/off 이벤트
- [x] ScreenShareView.tsx, ScreenSourcePicker.tsx: 화면 공유 UI

### 7.2 New Conventions to Define

| Category | Current State | To Define | Priority |
|----------|---------------|-----------|:--------:|
| **통화 상태 머신** | 미정의 | idle→ringing→connecting→connected→ended | High |
| **Socket 이벤트 네이밍** | voice:* | call:* 접두사 추가 (1:1 통화용) | High |
| **비디오 트랙 관리** | 기본적 | 트랙 추가/제거/교체 패턴 표준화 | High |
| **에러 코드** | 미정의 | 통화 실패 에러 코드 체계 | Medium |

### 7.3 Environment Variables Needed

| Variable | Purpose | Scope | To Be Created |
|----------|---------|-------|:-------------:|
| `CALL_TIMEOUT_MS` | 통화 수신 대기 시간 (기본 30s) | Server | ☑ |
| `MAX_VIDEO_PARTICIPANTS` | 최대 영상 참가자 수 (기본 4) | Server | ☑ |
| `VIDEO_QUALITY_DEFAULT` | 기본 비디오 품질 (medium) | Client | ☑ |

---

## 8. Agent Team Configuration

### 8.1 Team Structure

| Role | Agent Type | Responsibility |
|------|-----------|---------------|
| **Lead** | cto-lead (opus) | WebRTC 영상 아키텍처 설계, 품질 관리 |
| **Frontend Dev** | general-purpose | 영상 UI (수신/발신 화면, VideoGrid 개선, PiP) |
| **Backend Dev** | general-purpose | Socket 이벤트 (call:*), 시그널링, 통화 상태 관리 |
| **Desktop Dev** | general-purpose | Electron PiP 윈도우, 카메라/화면 공유 통합 |

### 8.2 Work Distribution

| Phase | Lead | Frontend Dev | Backend Dev | Desktop Dev |
|-------|------|-------------|-------------|-------------|
| Plan | 설계/검토 | - | - | - |
| Design | 아키텍처 | 통화 UI 설계 | API/Socket 설계 | PiP 설계 |
| Do | 코드 리뷰 | 영상 UI 구현 | 서버 구현 | Electron 구현 |
| Check | 갭 분석 | UI 수정 | 서버 수정 | 데스크탑 수정 |

---

## 9. Implementation Priority

### Phase 1: 기반 (1:1 영상 통화)
1. Socket 이벤트 (`call:invite`, `call:accept`, `call:reject`, `call:end`)
2. 통화 수신/발신 UI
3. WebRTCManager 비디오 트랙 관리 개선
4. 1:1 영상 연결 + 종료

### Phase 2: 그룹 영상
1. 기존 음성 채널에서 카메라 ON → 비디오 그리드
2. VideoGrid 개선 (발화자 강조, 핀 기능)
3. 비디오 품질 자동 조절

### Phase 3: 고급 기능
1. PiP 모드 (데스크탑)
2. 화면 공유 + 카메라 동시
3. 백그라운드 블러 (선택적)

---

## 10. Next Steps

1. [ ] Write design document (`video-call.design.md`)
2. [ ] WebRTCManager 비디오 트랙 처리 프로토타입
3. [ ] Socket 이벤트 설계 (call:* 시리즈)
4. [ ] Team review and approval

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-03-14 | Initial draft | AI Agent Team |
