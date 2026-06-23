# SMS 인증 서비스 도입 가이드

AnonChat의 전화번호 기반 SMS 인증 서비스 실제 도입 및 테스트 가이드.
LINE과 동일한 OTP 기반 전화번호 인증 프로세스를 사용합니다.

---

## 목차

1. [LINE 스타일 SMS 인증 비교](#1-line-스타일-sms-인증-비교)
2. [현재 시스템 아키텍처](#2-현재-시스템-아키텍처)
3. [SMS 프로바이더 선택](#3-sms-프로바이더-선택)
4. [CoolSMS 도입 가이드 (권장)](#4-coolsms-도입-가이드-권장)
5. [sms.service.ts 구현](#5-smsservicets-구현)
6. [환경 변수 설정](#6-환경-변수-설정)
7. [단계별 테스트](#7-단계별-테스트)
8. [전화번호 포맷 정규화](#8-전화번호-포맷-정규화)
9. [Rate Limiting 구현](#9-rate-limiting-구현)
10. [비용 산정](#10-비용-산정)
11. [프로덕션 배포 체크리스트](#11-프로덕션-배포-체크리스트)
12. [모니터링 및 로깅](#12-모니터링-및-로깅)
13. [트러블슈팅](#13-트러블슈팅)
14. [기타 프로바이더 연동 참고](#14-기타-프로바이더-연동-참고)

---

## 1. LINE 스타일 SMS 인증 비교

### LINE의 전화번호 인증 플로우

```
LINE 가입 프로세스:
┌─────────────────────────────────────────────────┐
│ 1. 전화번호 입력                                   │
│    └─ 국가코드 + 전화번호 (예: +82 10-1234-5678) │
│                                                   │
│ 2. SMS 인증번호 수신 (6자리)                       │
│    └─ "LINE 인증번호: 123456"                     │
│                                                   │
│ 3. 인증번호 입력 및 검증                            │
│    └─ 만료시간: 약 5~10분                          │
│                                                   │
│ 4. 프로필 설정 (닉네임, 프로필 사진)               │
│                                                   │
│ 5. 비밀번호 설정                                   │
│                                                   │
│ 6. 계정 생성 완료                                  │
└─────────────────────────────────────────────────┘
```

### AnonChat vs LINE 비교

| 항목 | LINE | AnonChat | 비고 |
|------|------|----------|------|
| 전화번호 입력 | 국가코드 선택 + 번호 | 번호 직접 입력 (10~20자) | 동일 패턴 |
| 인증번호 자릿수 | 6자리 | 6자리 | 동일 |
| 인증번호 유효시간 | ~5분 | 10분 | AnonChat이 여유 |
| 인증번호 전송 | SMS 게이트웨이 | 콘솔 출력 (개발) / SMS (프로덕션) | **변경 필요** |
| 중복 번호 처리 | 기존 계정 비활성화 | 기존 계정 삭제 선택 | 유사 |
| 비밀번호 설정 | 인증 후 설정 | 인증 후 설정 | 동일 |
| VPN 감지 | IP/GPS 비교 | IP/GPS 비교 | 동일 |
| 2FA 로그인 | 선택적 | 미구현 (전화번호+비밀번호) | 추후 확장 |

### 결론

AnonChat의 인증 플로우는 LINE과 거의 동일한 구조입니다. **유일한 차이점은 실제 SMS 전송이 구현되지 않았다는 것**입니다. `sms.service.ts`에 실제 SMS 게이트웨이를 연동하면 LINE과 동일한 인증 경험을 제공할 수 있습니다.

---

## 2. 현재 시스템 아키텍처

### 인증 플로우 (이미 구현됨)

```
클라이언트 (Web/Mobile/Desktop)
    │
    ▼
[POST /api/auth/send-code]  ──▶  auth.service.sendVerificationCode()
    │                                    │
    │                            PhoneVerification DB 생성
    │                                    │
    │                            sms.service.sendSms()
    │                                    │
    │                     ┌──────────────┴──────────────┐
    │                     │                             │
    │              SMS_PROVIDER 설정됨           SMS_PROVIDER 미설정
    │              (프로덕션)                    (개발 모드)
    │                     │                             │
    │              SMS 게이트웨이 전송          콘솔에 코드 출력
    │                     │                             │
    ▼                     ▼                             ▼
[POST /api/auth/verify-code]  ──▶  auth.service.verifyCode()
    │
    ▼
[POST /api/auth/register]  ──▶  auth.service.register()
    │
    ▼
JWT 토큰 발급 (accessToken + refreshToken)
```

### 관련 파일

| 파일 | 역할 | 변경 필요 |
|------|------|-----------|
| `server/src/services/sms.service.ts` | SMS 전송 로직 | **수정 필요** |
| `server/src/services/auth.service.ts` | 인증 코드 생성, 검증, 회원가입 | 변경 없음 |
| `server/src/routes/auth.routes.ts` | HTTP 엔드포인트 정의 | 변경 없음 |
| `server/src/validators/auth.schema.ts` | Zod 유효성 검사 스키마 | 변경 없음 |
| `server/prisma/schema.prisma` | PhoneVerification 모델 정의 | 변경 없음 |
| `server/.env` | SMS 프로바이더 환경 변수 | **추가 필요** |

---

## 3. SMS 프로바이더 선택

### 한국 시장 SMS 프로바이더 비교

| 프로바이더 | 건당 비용 | API 난이도 | 국제 발송 | Node.js SDK | 추천 |
|-----------|----------|----------|----------|-------------|------|
| **CoolSMS** | ~20원 | 쉬움 | O | 공식 SDK | **최우선 권장** |
| NHN Cloud | ~20원 | 보통 | O | REST API | 대기업 프로젝트 |
| Aligo | ~16원 | 보통 | X | REST API | 최저가 |
| Twilio | ~$0.08 (~110원) | 쉬움 | O | 공식 SDK | 글로벌 서비스 |
| NCP (네이버) | ~20원 | 보통 | O | REST API | 네이버 클라우드 사용 시 |

### 권장: CoolSMS

**선택 이유:**
1. **공식 Node.js SDK** (`coolsms-node-sdk`) — 가장 간편한 연동
2. **합리적 가격** — SMS 건당 ~20원, LMS/MMS도 지원
3. **국제 발송 지원** — 해외 사용자에게도 SMS 전송 가능
4. **발신번호 등록** — 웹 콘솔에서 간편 등록 (사업자 번호 불필요한 개인 인증 제공)
5. **무료 테스트 크레딧** — 가입 시 300원 제공 (약 15건 테스트 가능)
6. **안정적 인프라** — 국내 통신 3사 직접 연동

---

## 4. CoolSMS 도입 가이드 (권장)

### 4.1 계정 생성

1. **CoolSMS 회원가입**: https://coolsms.co.kr 접속 → 회원가입
2. **본인 인증**: 휴대폰 인증 완료
3. **API Key 발급**:
   - 로그인 → **개발/연동** → **API Key 관리**
   - "새 API Key 생성" 클릭
   - `API Key`와 `API Secret` 복사 (한 번만 표시됨)

### 4.2 발신번호 등록

SMS 발송 시 발신번호(sender number)가 필수입니다.

1. CoolSMS 콘솔 → **문자보내기** → **발신번호 관리**
2. "발신번호 등록" 클릭
3. 인증 방식 선택:
   - **휴대폰 인증**: 개인 번호로 인증 (가장 간편)
   - **ARS 인증**: 유선전화 인증
   - **서류 인증**: 사업자등록증 + 통신서비스이용증명원 (법인)
4. 등록 완료 → 발신번호 상태 "승인됨" 확인

> **주의**: 발신번호로 등록되지 않은 번호로 SMS 발송 시 전송 실패합니다.

### 4.3 크레딧 충전

1. CoolSMS 콘솔 → **충전하기**
2. 충전 방법: 신용카드, 계좌이체, 가상계좌
3. **테스트 권장 충전액**: 최소 5,000원 (~250건)
4. **프로덕션 권장**: 월 예상 인증 건수 x 25원으로 산정

### 4.4 패키지 설치

```bash
cd server
pnpm add coolsms-node-sdk
```

> **참고**: `coolsms-node-sdk`는 TypeScript 타입 정의를 포함하고 있어 별도의 `@types` 패키지가 불필요합니다.

---

## 5. sms.service.ts 구현

### 5.1 멀티 프로바이더 지원 구현

아래 코드로 `server/src/services/sms.service.ts`를 교체합니다:

```typescript
// server/src/services/sms.service.ts

import axios from 'axios';

// ─── 타입 정의 ───

type SmsProvider = 'coolsms' | 'nhn' | 'aligo' | 'twilio' | '';

interface SmsResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

// ─── 프로바이더 감지 ───

const SMS_PROVIDER = (process.env.SMS_PROVIDER || '').toLowerCase() as SmsProvider;

if (SMS_PROVIDER) {
  console.log(`[SMS] Provider: ${SMS_PROVIDER}`);
} else {
  console.log('[SMS] No provider configured. Running in development mode (console output).');
}

// ─── 메인 전송 함수 ───

export async function sendSms(phone: string, code: string): Promise<void> {
  const message = `[AnonChat] 인증번호: ${code} (10분 내 입력해주세요)`;

  if (!SMS_PROVIDER) {
    // 개발 모드: 콘솔 출력
    console.log(`\n========================================`);
    console.log(`  SMS Verification Code`);
    console.log(`  Phone: ${phone}`);
    console.log(`  Code:  ${code}`);
    console.log(`========================================\n`);
    return;
  }

  let result: SmsResult;

  switch (SMS_PROVIDER) {
    case 'coolsms':
      result = await sendViaCoolSms(phone, message);
      break;
    case 'nhn':
      result = await sendViaNhn(phone, message);
      break;
    case 'aligo':
      result = await sendViaAligo(phone, message);
      break;
    case 'twilio':
      result = await sendViaTwilio(phone, message);
      break;
    default:
      console.error(`[SMS] Unknown provider: ${SMS_PROVIDER}`);
      throw new Error(`Unknown SMS provider: ${SMS_PROVIDER}`);
  }

  if (!result.success) {
    console.error(`[SMS] Failed to send to ${phone}: ${result.error}`);
    throw new Error(`SMS 전송 실패: ${result.error}`);
  }

  console.log(`[SMS] Sent to ${phone} via ${SMS_PROVIDER} (messageId: ${result.messageId})`);
}

// ─── CoolSMS 구현 (권장) ───

async function sendViaCoolSms(phone: string, message: string): Promise<SmsResult> {
  try {
    // coolsms-node-sdk v4
    const { default: coolsms } = await import('coolsms-node-sdk');
    const messageService = new coolsms(
      process.env.COOLSMS_API_KEY!,
      process.env.COOLSMS_API_SECRET!
    );

    const response = await messageService.sendOne({
      to: phone,
      from: process.env.COOLSMS_SENDER_NUMBER!,
      text: message,
      // autoTypeDetect: true → 90바이트 초과 시 자동 LMS 전환
    });

    return {
      success: true,
      messageId: response.messageId || response.groupId,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || JSON.stringify(err),
    };
  }
}

// ─── NHN Cloud SMS 구현 ───

async function sendViaNhn(phone: string, message: string): Promise<SmsResult> {
  try {
    const appKey = process.env.NHN_SMS_APP_KEY!;
    const response = await axios.post(
      `https://api-sms.cloud.toast.com/sms/v3.0/appKeys/${appKey}/sender/sms`,
      {
        body: message,
        sendNo: process.env.NHN_SMS_SENDER_NUMBER!,
        recipientList: [{ recipientNo: phone }],
      },
      {
        headers: {
          'Content-Type': 'application/json;charset=UTF-8',
          'X-Secret-Key': process.env.NHN_SMS_SECRET_KEY!,
        },
      }
    );

    const body = response.data;
    if (body.header?.isSuccessful) {
      return { success: true, messageId: body.body?.data?.requestId };
    }
    return { success: false, error: body.header?.resultMessage || 'Unknown NHN error' };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─── Aligo SMS 구현 ───

async function sendViaAligo(phone: string, message: string): Promise<SmsResult> {
  try {
    const formData = new URLSearchParams();
    formData.append('key', process.env.ALIGO_API_KEY!);
    formData.append('user_id', process.env.ALIGO_USER_ID!);
    formData.append('sender', process.env.ALIGO_SENDER_NUMBER!);
    formData.append('receiver', phone);
    formData.append('msg', message);

    const response = await axios.post(
      'https://apis.aligo.in/send/',
      formData.toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const body = response.data;
    if (body.result_code === '1') {
      return { success: true, messageId: body.msg_id };
    }
    return { success: false, error: body.message || 'Unknown Aligo error' };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─── Twilio 구현 ───

async function sendViaTwilio(phone: string, message: string): Promise<SmsResult> {
  try {
    const twilio = (await import('twilio')).default;
    const client = twilio(
      process.env.TWILIO_ACCOUNT_SID!,
      process.env.TWILIO_AUTH_TOKEN!
    );

    const result = await client.messages.create({
      body: message,
      from: process.env.TWILIO_FROM_NUMBER!,
      to: phone,
    });

    return { success: true, messageId: result.sid };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
```

### 5.2 코드 변경 요약

| 변경 전 | 변경 후 |
|---------|---------|
| `SMS_API_KEY` 하나로 분기 | `SMS_PROVIDER`로 프로바이더 선택 |
| 프로덕션에서도 console.log만 | 실제 SMS 게이트웨이 호출 |
| 에러 처리 없음 | `SmsResult` 타입으로 통일된 에러 처리 |
| 단일 프로바이더만 가능 | 4개 프로바이더 switch 분기 |
| 발송 결과 추적 불가 | `messageId` 로깅으로 추적 가능 |

---

## 6. 환경 변수 설정

### 6.1 CoolSMS (권장)

```bash
# server/.env

# SMS 프로바이더 선택
SMS_PROVIDER=coolsms

# CoolSMS 설정
COOLSMS_API_KEY=your-api-key-here
COOLSMS_API_SECRET=your-api-secret-here
COOLSMS_SENDER_NUMBER=01012345678    # 등록된 발신번호
```

### 6.2 NHN Cloud

```bash
SMS_PROVIDER=nhn
NHN_SMS_APP_KEY=your-app-key
NHN_SMS_SECRET_KEY=your-secret-key
NHN_SMS_SENDER_NUMBER=01012345678
```

### 6.3 Aligo

```bash
SMS_PROVIDER=aligo
ALIGO_API_KEY=your-api-key
ALIGO_USER_ID=your-user-id
ALIGO_SENDER_NUMBER=01012345678
```

### 6.4 Twilio

```bash
SMS_PROVIDER=twilio
TWILIO_ACCOUNT_SID=AC1234567890abcdef
TWILIO_AUTH_TOKEN=your-auth-token
TWILIO_FROM_NUMBER=+821012345678
```

### 6.5 개발 모드 (기본)

```bash
# SMS_PROVIDER 미설정 또는 빈 값 → 콘솔 출력 모드
SMS_PROVIDER=
```

> **기존 `SMS_API_KEY` 환경변수**: 더 이상 사용하지 않습니다. `SMS_PROVIDER`로 교체합니다.

---

## 7. 단계별 테스트

### 7.1 Phase 1: 개발 모드 테스트 (로컬, SMS 미발송)

```bash
# 1. 환경 설정 확인 (SMS_PROVIDER 비워둠)
# server/.env:
# SMS_PROVIDER=

# 2. 서버 시작
docker compose up -d
cd server && pnpm run dev

# 3. 인증번호 발송 요청
curl -X POST http://localhost:3001/api/auth/send-code \
  -H "Content-Type: application/json" \
  -d '{"phone": "01012345678", "type": "register"}'

# 4. 서버 콘솔에서 인증번호 확인
# ========================================
#   SMS Verification Code
#   Phone: 01012345678
#   Code:  847291
# ========================================

# 5. 인증번호 검증
curl -X POST http://localhost:3001/api/auth/verify-code \
  -H "Content-Type: application/json" \
  -d '{"phone": "01012345678", "code": "847291", "type": "register"}'

# 6. 회원가입
curl -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"phone": "01012345678", "password": "Test1234", "nickname": "테스트"}'
```

**확인 포인트:**
- [ ] 인증번호가 서버 콘솔에 출력되는가?
- [ ] verify-code가 `{ verified: true }` 응답하는가?
- [ ] register가 JWT 토큰과 함께 user 정보를 반환하는가?

### 7.2 Phase 2: SMS 실제 발송 테스트 (CoolSMS)

```bash
# 1. 패키지 설치
cd server && pnpm add coolsms-node-sdk

# 2. 환경 변수 설정
# server/.env:
# SMS_PROVIDER=coolsms
# COOLSMS_API_KEY=NCSXXXXXXXXXXXXXXX
# COOLSMS_API_SECRET=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
# COOLSMS_SENDER_NUMBER=01012345678

# 3. sms.service.ts 교체 (위 5.1의 코드로)

# 4. 서버 재시작
pnpm run dev

# 5. 본인 번호로 테스트
curl -X POST http://localhost:3001/api/auth/send-code \
  -H "Content-Type: application/json" \
  -d '{"phone": "01098765432", "type": "register"}'

# 6. 실제 SMS가 수신되는지 확인

# 7. 수신된 인증번호로 검증
curl -X POST http://localhost:3001/api/auth/verify-code \
  -H "Content-Type: application/json" \
  -d '{"phone": "01098765432", "code": "수신된코드", "type": "register"}'
```

**확인 포인트:**
- [ ] 실제 휴대폰에 SMS가 도착하는가?
- [ ] 발신자 번호가 등록한 번호로 표시되는가?
- [ ] 인증번호 내용이 올바른가? (`[AnonChat] 인증번호: XXXXXX (10분 내 입력해주세요)`)
- [ ] 서버 로그에 `[SMS] Sent to ... via coolsms (messageId: ...)` 출력되는가?
- [ ] 인증번호 검증이 정상 동작하는가?
- [ ] CoolSMS 콘솔에서 발송 이력이 확인되는가?

### 7.3 Phase 3: UI 통합 테스트

```bash
# 1. 웹 클라이언트 실행
pnpm run dev:web

# 2. 브라우저에서 접속
# http://localhost:5175 (또는 설정된 포트)

# 3. 회원가입 화면에서 테스트
#    - 실제 전화번호 입력
#    - "인증번호 발송" 클릭
#    - 수신된 SMS의 코드 입력
#    - 회원가입 완료
```

**확인 포인트:**
- [ ] 웹 UI에서 인증번호 발송 버튼이 동작하는가?
- [ ] SMS 수신 후 코드 입력이 정상 검증되는가?
- [ ] 기존 계정이 있는 번호에 대해 existingAccount 모달이 표시되는가?
- [ ] 회원가입 완료 후 자동 로그인되는가?

### 7.4 Phase 4: 에러 케이스 테스트

```bash
# 1. 잘못된 인증번호 입력
curl -X POST http://localhost:3001/api/auth/verify-code \
  -H "Content-Type: application/json" \
  -d '{"phone": "01098765432", "code": "000000", "type": "register"}'
# Expected: 400 INVALID_CODE

# 2. 만료된 인증번호 (10분 대기 후)
# Expected: 400 INVALID_CODE

# 3. 이미 사용된 인증번호 재사용
# Expected: 400 INVALID_CODE

# 4. 존재하지 않는 프로바이더
# SMS_PROVIDER=unknown → 서버 시작 시 에러 로그

# 5. 잘못된 API Key
# COOLSMS_API_KEY=invalid → 발송 실패 에러
```

### 7.5 Phase 5: 모바일 테스트

```bash
# 1. Expo 개발 서버 시작
cd apps/mobile && npx expo start

# 2. 실제 기기에서 테스트
#    - EXPO_PUBLIC_API_URL이 서버의 외부 IP를 가리키는지 확인
#    - 회원가입 플로우 전체 테스트
```

---

## 8. 전화번호 포맷 정규화

### 현재 상태

현재 시스템은 전화번호를 클라이언트가 보내는 그대로 저장합니다 (예: `01012345678`).
국제 서비스로 확장할 경우, E.164 형식으로 정규화하는 것을 권장합니다.

### 권장: E.164 포맷 정규화 유틸리티

```typescript
// server/src/utils/phone.ts

/**
 * 전화번호를 E.164 형식으로 정규화합니다.
 * 입력: "010-1234-5678", "01012345678", "+821012345678"
 * 출력: "+821012345678"
 */
export function normalizePhone(phone: string, defaultCountryCode = '82'): string {
  // 숫자와 +만 남김
  let cleaned = phone.replace(/[^0-9+]/g, '');

  // 이미 국가코드가 있으면 그대로
  if (cleaned.startsWith('+')) {
    return cleaned;
  }

  // 한국 번호: 앞의 0 제거 후 +82 붙임
  if (cleaned.startsWith('0')) {
    cleaned = cleaned.substring(1);
  }

  return `+${defaultCountryCode}${cleaned}`;
}

/**
 * 전화번호 유효성 검사 (E.164 형식)
 */
export function isValidPhone(phone: string): boolean {
  // E.164: + 뒤에 1~15자리 숫자
  return /^\+[1-9]\d{1,14}$/.test(phone);
}
```

### 적용 시점

전화번호 포맷 정규화는 **별도 마이그레이션이 필요**하므로, SMS 프로바이더 연동 후 안정화된 이후에 적용합니다:

1. SMS 프로바이더 연동 및 테스트 완료
2. `normalizePhone()` 유틸리티 추가
3. `auth.service.ts`의 `sendVerificationCode()`, `verifyCode()`, `register()`, `login()`에 적용
4. 기존 사용자 전화번호 마이그레이션 스크립트 작성
5. 클라이언트 인증 화면에 국가코드 선택 UI 추가

---

## 9. Rate Limiting 구현

SMS 발송은 비용이 발생하므로 남용 방지를 위한 Rate Limiting이 필수입니다.

### 9.1 권장 Rate Limit 설정

| 엔드포인트 | 제한 | 이유 |
|-----------|------|------|
| `/api/auth/send-code` | 같은 번호 1분 1회, 1시간 5회 | SMS 비용 방지 |
| `/api/auth/verify-code` | 같은 번호 1분 5회 | 브루트포스 방지 |
| `/api/auth/login` | 같은 IP 5분 10회 | 로그인 공격 방지 |
| `/api/auth/register` | 같은 IP 1시간 5회 | 대량 가입 방지 |

### 9.2 Redis 기반 Rate Limiter 예시

```typescript
// server/src/middleware/sms-rate-limit.middleware.ts

import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

interface RateLimitConfig {
  windowMs: number;   // 시간 윈도우 (밀리초)
  maxRequests: number; // 최대 요청 수
  keyPrefix: string;   // Redis 키 프리픽스
}

export function smsRateLimit(config: RateLimitConfig) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const phone = req.body?.phone;
    if (!phone) return next();

    const key = `${config.keyPrefix}:${phone}`;
    const current = await redis.incr(key);

    if (current === 1) {
      await redis.pexpire(key, config.windowMs);
    }

    if (current > config.maxRequests) {
      const ttl = await redis.pttl(key);
      const retryAfterSec = Math.ceil(ttl / 1000);

      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: `요청이 너무 많습니다. ${retryAfterSec}초 후 다시 시도해주세요.`,
          retryAfter: retryAfterSec,
        },
      });
      return;
    }

    next();
  };
}

// 사용 예시 (auth.routes.ts에 적용):
//
// router.post('/send-code',
//   smsRateLimit({ windowMs: 60_000, maxRequests: 1, keyPrefix: 'sms:send:min' }),
//   smsRateLimit({ windowMs: 3600_000, maxRequests: 5, keyPrefix: 'sms:send:hour' }),
//   validate(sendCodeSchema),
//   authController.sendCode
// );
//
// router.post('/verify-code',
//   smsRateLimit({ windowMs: 60_000, maxRequests: 5, keyPrefix: 'sms:verify' }),
//   validate(verifyCodeSchema),
//   authController.verifyCode
// );
```

---

## 10. 비용 산정

### CoolSMS 기준 비용표 (2026년 1월 기준)

| 메시지 유형 | 설명 | 건당 비용 |
|-----------|------|----------|
| SMS | 90바이트 이하 단문 | ~20원 |
| LMS | 2,000바이트 이하 장문 | ~50원 |
| MMS | 이미지 포함 | ~200원 |
| 국제 SMS | 해외 발송 | 국가별 상이 (~50~300원) |

### 인증 SMS 비용 (90바이트 이하 → SMS 적용)

```
메시지 예시: "[AnonChat] 인증번호: 123456 (10분 내 입력해주세요)"
바이트 수: ~52바이트 (UTF-8 한글 기준)
→ SMS 단문 적용 (90바이트 이하)
```

### 월별 비용 예측

| 월간 가입자 수 | 인증 발송 횟수 (평균 1.5회/인) | 월 비용 |
|-------------|------------------------|--------|
| 100명 | 150건 | ~3,000원 |
| 500명 | 750건 | ~15,000원 |
| 1,000명 | 1,500건 | ~30,000원 |
| 5,000명 | 7,500건 | ~150,000원 |
| 10,000명 | 15,000건 | ~300,000원 |

> **참고**: 로그인 시 SMS 인증을 추가하면 인증 발송 횟수가 약 3~5배 증가합니다.
> 현재는 회원가입 시에만 SMS 인증을 사용합니다.

### 비용 절감 팁

1. **SMS 재발송 방지**: 동일 번호 1분 내 재발송 차단 (Rate Limiting)
2. **인증번호 캐싱**: 30초 내 동일 요청 시 기존 코드 재전송 (새 코드 생성하지 않음)
3. **개발 환경 분리**: `SMS_PROVIDER=` 비워서 개발 시 SMS 미발송
4. **국제 발송 제한**: 필요 시에만 국제 발송 활성화

---

## 11. 프로덕션 배포 체크리스트

### 필수 항목

- [ ] `SMS_PROVIDER` 환경변수 설정 (coolsms / nhn / aligo / twilio)
- [ ] SMS 프로바이더 API Key/Secret 설정
- [ ] 발신번호 등록 및 승인 완료
- [ ] SMS 크레딧 충전
- [ ] Rate Limiting 미들웨어 적용 (`/send-code`, `/verify-code`)
- [ ] `JWT_SECRET`, `JWT_REFRESH_SECRET` 강력한 랜덤 문자열로 변경
- [ ] `DATABASE_URL`을 프로덕션 DB로 변경
- [ ] `NODE_ENV=production` 설정
- [ ] HTTPS 적용 (SSL/TLS)
- [ ] CORS 설정: `origin: true` → 특정 도메인만 허용

### 권장 항목

- [ ] 일일 SMS 발송량 모니터링 알림 설정
- [ ] SMS 발송 실패 로그 수집 (Sentry, DataDog 등)
- [ ] CoolSMS 콘솔에서 발송 잔액 부족 알림 설정
- [ ] 만료된 PhoneVerification 레코드 자동 정리 (cron)
- [ ] 프로덕션 로그에서 인증번호 제거 (보안)
- [ ] SMS 발송 실패 시 fallback 전략 수립 (예: 이메일 인증)

### 프로덕션 로그에서 인증번호 제거

`sms.service.ts`에서 프로덕션 환경일 때 코드 자체를 로그에 남기지 않도록 수정:

```typescript
// 프로덕션에서는 인증번호를 로그에 남기지 않음
if (process.env.NODE_ENV === 'production') {
  console.log(`[SMS] Sent to ${phone.slice(0, 5)}**** via ${SMS_PROVIDER}`);
} else {
  console.log(`[SMS] Sent to ${phone} via ${SMS_PROVIDER} (messageId: ${result.messageId})`);
}
```

---

## 12. 모니터링 및 로깅

### 12.1 SMS 발송 로그 형식

```
[SMS] Provider: coolsms                           ← 서버 시작 시
[SMS] Sent to 01012345678 via coolsms (messageId: MSG123456)  ← 발송 성공
[SMS] Failed to send to 01012345678: Insufficient balance     ← 발송 실패
```

### 12.2 CoolSMS 콘솔 모니터링

CoolSMS 웹 콘솔에서 확인 가능한 항목:
- **발송 이력**: 날짜별/번호별 발송 내역
- **발송 상태**: 성공/실패/대기 상태
- **잔액 현황**: 남은 크레딧
- **통계**: 일별/월별 발송 건수 추이

### 12.3 헬스체크 엔드포인트 (선택)

SMS 프로바이더 연결 상태를 확인하는 헬스체크:

```typescript
// server/src/routes/health.routes.ts 에 추가

router.get('/api/health/sms', async (req, res) => {
  const provider = process.env.SMS_PROVIDER;

  if (!provider) {
    return res.json({
      status: 'development',
      provider: 'none (console mode)',
    });
  }

  // CoolSMS 잔액 확인 예시
  if (provider === 'coolsms') {
    try {
      const { default: coolsms } = await import('coolsms-node-sdk');
      const messageService = new coolsms(
        process.env.COOLSMS_API_KEY!,
        process.env.COOLSMS_API_SECRET!
      );
      const balance = await messageService.getBalance();

      return res.json({
        status: 'ok',
        provider: 'coolsms',
        balance: balance,
      });
    } catch (err: any) {
      return res.status(503).json({
        status: 'error',
        provider: 'coolsms',
        error: err.message,
      });
    }
  }

  res.json({ status: 'ok', provider });
});
```

---

## 13. 트러블슈팅

### SMS가 발송되지 않음

```
원인 1: SMS_PROVIDER 환경변수가 설정되지 않음
해결: server/.env에서 SMS_PROVIDER=coolsms 설정

원인 2: API Key/Secret이 잘못됨
해결: CoolSMS 콘솔에서 API Key 재확인, 오타 체크

원인 3: 발신번호가 미등록
해결: CoolSMS 콘솔 → 발신번호 관리에서 등록 및 승인 확인

원인 4: 크레딧(잔액) 부족
해결: CoolSMS 콘솔에서 크레딧 충전

원인 5: 수신 번호가 잘못된 형식
해결: 하이픈 없이 숫자만 (예: 01012345678)
```

### "유효하지 않거나 만료된 인증번호입니다" 오류

```
원인 1: 인증번호 10분 초과
해결: /send-code로 새 인증번호 발급

원인 2: 인증번호 이미 사용됨
해결: /send-code로 새 인증번호 발급

원인 3: type 불일치 (register로 발급, login으로 확인)
해결: send-code와 verify-code의 type 파라미터 일치 확인
```

### "이미 등록된 전화번호입니다" 오류

```
원인: 동일 전화번호로 이미 회원가입됨
해결 1: /login으로 로그인
해결 2: verify-code에서 existingAccount 정보 확인 후
        delete-account-by-phone으로 기존 계정 삭제 후 재가입
```

### "VPN이 감지되었습니다" 오류

```
원인: IP 기반 국가와 GPS 국가가 다름
해결: VPN/프록시 비활성화 후 재시도
참고: gpsCountry 파라미터를 보내지 않으면 VPN 검사 건너뜀
```

### CoolSMS 특정 에러

```
에러: "InvalidApiKey"
해결: API Key를 콘솔에서 재발급

에러: "NotEnoughBalance"
해결: CoolSMS 콘솔에서 크레딧 충전

에러: "InvalidSenderNumber"
해결: 발신번호 등록 상태 확인 (승인됨 상태인지)

에러: "RecipientNotAvailable"
해결: 수신번호 유효성 확인 (실제 사용 중인 번호인지)
```

### 데이터베이스 인증 코드 정리

만료된 인증 코드가 쌓이는 경우 주기적으로 정리:

```sql
-- 만료된 인증 코드 삭제 (30일 이상 경과)
DELETE FROM phone_verifications
WHERE created_at < NOW() - INTERVAL '30 days';
```

또는 cron 작업으로 자동화:

```bash
# crontab -e
0 3 * * * psql $DATABASE_URL -c "DELETE FROM phone_verifications WHERE created_at < NOW() - INTERVAL '30 days';"
```

---

## 14. 기타 프로바이더 연동 참고

### NHN Cloud SMS

**가입 및 설정:**
1. https://www.nhncloud.com 접속 → 회원가입
2. 조직 생성 → 프로젝트 생성
3. **Notification** → **SMS** 서비스 활성화
4. 발신번호 등록 (서류 인증 필요)
5. App Key, Secret Key 복사

**장점**: 대기업 수준의 안정성, 대량 발송에 유리
**단점**: 설정이 복잡, 사업자 인증 필요

### Aligo

**가입 및 설정:**
1. https://smartsms.aligo.in 접속 → 회원가입
2. 발신번호 등록
3. API Key 발급

**장점**: 국내 최저가 (~16원/건)
**단점**: 국제 발송 미지원, SDK 미제공

### Twilio

**가입 및 설정:**
1. https://www.twilio.com 접속 → 회원가입
2. 전화번호 구매 (한국번호: $1/월)
3. Account SID, Auth Token 복사

**장점**: 글로벌 서비스, 뛰어난 문서, Node.js SDK
**단점**: 한국 발송 비용이 비쌈 (~$0.08/건 = ~110원)

```bash
# Twilio 패키지 설치
cd server && pnpm add twilio
```

---

## 부록: 데이터베이스 스키마

### PhoneVerification 모델

```prisma
model PhoneVerification {
  id        String    @id @default(uuid())
  phone     String    @db.VarChar(20)
  code      String    @db.VarChar(6)
  type      String    @db.VarChar(20)    // "register" | "login"
  expiresAt DateTime  @map("expires_at")  // 생성 후 10분
  usedAt    DateTime? @map("used_at")     // 사용 시 기록
  createdAt DateTime  @default(now()) @map("created_at")

  @@index([phone, code])
  @@map("phone_verifications")
}
```

### User 모델 (인증 관련 필드)

```prisma
model User {
  phone           String   @unique @db.VarChar(20)
  passwordHash    String   @map("password_hash")
  isPhoneVerified Boolean  @default(false) @map("is_phone_verified")
  country         String?  @db.VarChar(2)     // IP 기반 국가 코드
  registeredIp    String?  @map("registered_ip")
  // ...
}
```

### 유효성 검사 규칙

| 필드 | 규칙 |
|------|------|
| 전화번호 | 10~20자, trim |
| 인증번호 | 정확히 6자리 숫자 |
| 비밀번호 | 8~100자, 소문자+대문자+숫자 필수 |
| 닉네임 | 2~20자, trim |
| 인증번호 유효시간 | 10분 |

### API 엔드포인트

| 메서드 | 경로 | 설명 | 인증 필요 |
|--------|------|------|-----------|
| POST | `/api/auth/send-code` | 인증번호 발송 | X |
| POST | `/api/auth/verify-code` | 인증번호 확인 | X |
| POST | `/api/auth/register` | 회원가입 | X |
| POST | `/api/auth/login` | 로그인 | X |
| POST | `/api/auth/refresh` | 토큰 갱신 | X |
| DELETE | `/api/auth/delete-account-by-phone` | 계정 삭제 (인증 후) | X |
| DELETE | `/api/auth/reset-account` | 계정 초기화 (개발 전용) | X |
