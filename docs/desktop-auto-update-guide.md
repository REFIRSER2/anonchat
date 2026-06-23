# AnonChat Desktop - 자동 업데이트 인프라 구축 가이드

## 목차

1. [개요](#1-개요)
2. [업데이트 서버 구축](#2-업데이트-서버-구축)
3. [빌드 및 퍼블리시 설정](#3-빌드-및-퍼블리시-설정)
4. [코드 서명](#4-코드-서명)
5. [CI/CD 통합](#5-cicd-통합)
6. [업데이트 서버 예제](#6-업데이트-서버-예제)
7. [자동 업데이트 테스트](#7-자동-업데이트-테스트)
8. [문제 해결](#8-문제-해결)

---

## 1. 개요

### electron-updater 동작 원리

AnonChat Desktop은 `electron-updater` 패키지를 사용하여 자동 업데이트를 구현한다. Electron 기본 내장 `autoUpdater`와 달리, `electron-updater`는 코드 서명 없이도 동작하며 generic(정적 파일) 서버, GitHub Releases, S3 등 다양한 배포 방식을 지원한다.

### 업데이트 라이프사이클

```
앱 시작 (3초 후)
    │
    ▼
checkForUpdates()
    │
    ├─── 서버에서 latest.yml 다운로드
    │    (https://releases.anonchat.app/desktop/latest.yml)
    │
    ▼
현재 버전과 비교
    │
    ├─── 동일 버전 → 종료 (업데이트 없음)
    │
    ├─── 새 버전 발견 → 'update-available' 이벤트
    │         │
    │         ▼
    │    자동 다운로드 시작 (autoDownload: true)
    │         │
    │         ├─── 'download-progress' 이벤트 (진행률)
    │         │
    │         ▼
    │    다운로드 완료 → 'update-downloaded' 이벤트
    │         │
    │         ├─── 사용자가 "지금 설치" 클릭
    │         │         → quitAndInstall()
    │         │
    │         └─── 앱 종료 시 자동 설치
    │              (autoInstallOnAppQuit: true)
    │
    └─── 오류 발생 → 'error' 이벤트
```

### 현재 코드 구조

**메인 프로세스** (`apps/desktop/main.js`):

```javascript
// 프로덕션에서만 autoUpdater 로드
let autoUpdater = null;
try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch (_) {}

// 앱 준비 후 업데이트 체크
if (!isDev && autoUpdater) {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info) => { /* 모든 창에 알림 */ });
  autoUpdater.on('download-progress', (progress) => { /* 진행률 전파 */ });
  autoUpdater.on('update-downloaded', (info) => { /* 설치 준비 알림 */ });
  autoUpdater.on('error', (err) => { /* 에러 로깅 */ });

  setTimeout(() => autoUpdater.checkForUpdates(), 3000);
}
```

**프리로드** (`apps/desktop/preload.js`):

```javascript
// 렌더러에 노출된 API
electronAPI.onUpdateAvailable(callback)   // 업데이트 발견 시
electronAPI.onDownloadProgress(callback)  // 다운로드 진행률
electronAPI.onUpdateDownloaded(callback)  // 다운로드 완료 시
electronAPI.installUpdate()               // 즉시 설치 (quitAndInstall)
```

---

## 2. 업데이트 서버 구축

### 2.1 Generic Provider (정적 파일 호스팅)

현재 `package.json`에 설정된 방식이다. 단순 HTTP 서버에 파일을 올려두면 된다.

```jso nbn
{ mn,n
  "build": {
    "publish": {
      "provider": "generic",
      "url": "https://releases.anonchat.app/desktop"
    }
  }
}
```

#### 필요한 디렉토리 구조

빌드 후 생성되는 아티팩트를 서버에 업로드해야 한다. 플랫폼별 파일 구조:

**Windows (NSIS)**:
```
https://releases.anonchat.app/desktop/
├── latest.yml                          # 버전 메타데이터 (필수)
├── AnonChat-Setup-0.2.0.exe           # 설치 파일
├── AnonChat-Setup-0.2.0.exe.blockmap  # 델타 업데이트용 블록맵
```

**macOS (DMG)**:
```
https://releases.anonchat.app/desktop/
├── latest-mac.yml                      # macOS 버전 메타데이터
├── AnonChat-0.2.0.dmg                 # DMG 설치 이미지
├── AnonChat-0.2.0-mac.zip             # ZIP (자동 업데이트용, 필수)
├── AnonChat-0.2.0-mac.zip.blockmap    # 델타 업데이트용 블록맵
```

**Linux (AppImage)**:
```
https://releases.anonchat.app/desktop/
├── latest-linux.yml                    # Linux 버전 메타데이터
├── AnonChat-0.2.0.AppImage            # AppImage 파일
```

#### latest.yml 파일 형식

`electron-builder`가 빌드 시 자동 생성한다. 수동으로 만들 필요는 없지만 구조를 이해해두면 디버깅에 유용하다:

```yaml
version: 0.2.0
files:
  - url: AnonChat-Setup-0.2.0.exe
    sha512: <base64-encoded-sha512-hash>
    size: 78643200
    blockMapSize: 81920
path: AnonChat-Setup-0.2.0.exe
sha512: <base64-encoded-sha512-hash>
releaseDate: '2025-01-15T10:30:00.000Z'
```

> **중요**: `latest.yml` 파일의 `sha512` 해시가 실제 파일과 일치하지 않으면 업데이트가 실패한다. 빌드 아티팩트를 그대로 업로드하고 수동으로 수정하지 말 것.

### 2.2 GitHub Releases Provider

GitHub 저장소의 Release 기능을 활용하는 방식이다. 소규모 프로젝트에 가장 간단하다.

```json
{
  "build": {
    "publish": {
      "provider": "github",
      "owner": "your-org",
      "repo": "anonchat-desktop"
    }
  }
}
```

장점:
- 별도 서버 불필요
- GitHub Actions와 자연스럽게 통합
- 릴리스 노트 관리 용이

단점:
- GitHub API rate limit 제한 (인증 없이 시간당 60회)
- 프라이빗 저장소는 `GH_TOKEN` 필요
- 대용량 파일(2GB 이상) 업로드 제한

### 2.3 S3 Provider

AWS S3를 직접 사용하는 방식이다:

```json
{
  "build": {
    "publish": {
      "provider": "s3",
      "bucket": "anonchat-releases",
      "region": "ap-northeast-2",
      "path": "/desktop"
    }
  }
}
```

환경변수:
```bash
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...
```

### 2.4 Provider 비교

| 항목 | Generic | GitHub Releases | S3 |
|------|---------|-----------------|-----|
| 설정 난이도 | 중간 | 쉬움 | 중간 |
| 비용 | 서버 비용 | 무료 (공개 저장소) | S3 요금 |
| CDN | 직접 구성 | GitHub CDN | CloudFront 연동 |
| 접근 제어 | 직접 구현 | GitHub 권한 | IAM 정책 |
| 대역폭 | 서버 의존 | GitHub 제한 | 거의 무제한 |
| 적합한 경우 | 자체 인프라 | 오픈소스/소규모 | 대규모 배포 |

---

## 3. 빌드 및 퍼블리시 설정

### 3.1 현재 electron-builder 설정

`apps/desktop/package.json`의 `build` 섹션:

```json
{
  "build": {
    "appId": "com.anonchat.desktop",
    "productName": "AnonChat",
    "directories": {
      "output": "dist-electron"
    },
    "files": [
      "main.js",
      "preload.js",
      "preload-notification.js",
      "notification.html",
      "icons/**/*"
    ],
    "extraResources": [
      {
        "from": "../web/dist",
        "to": "web"
      }
    ],
    "win": {
      "target": "nsis",
      "icon": "icons/icon.ico"
    },
    "mac": {
      "target": "dmg",
      "icon": "icons/icon.icns.png"
    },
    "linux": {
      "target": "AppImage",
      "icon": "icons/icon.png"
    },
    "publish": {
      "provider": "generic",
      "url": "https://releases.anonchat.app/desktop"
    },
    "nsis": {
      "oneClick": true,
      "perMachine": false,
      "allowElevation": true,
      "createDesktopShortcut": true,
      "createStartMenuShortcut": true,
      "deleteAppDataOnUninstall": true,
      "runAfterFinish": true
    }
  }
}
```

### 3.2 빌드 아티팩트 생성

웹 앱을 먼저 빌드한 후 Electron 빌드를 실행한다:

```bash
# 1. 웹 앱 빌드 (Electron이 extraResources로 포함)
cd apps/web
pnpm run build

# 2. 플랫폼별 Electron 빌드
cd apps/desktop

# Windows
pnpm run build:win
# 출력: dist-electron/AnonChat-Setup-0.1.0.exe
#        dist-electron/AnonChat-Setup-0.1.0.exe.blockmap
#        dist-electron/latest.yml

# macOS
pnpm run build:mac
# 출력: dist-electron/AnonChat-0.1.0.dmg
#        dist-electron/AnonChat-0.1.0-mac.zip
#        dist-electron/latest-mac.yml

# Linux
pnpm run build:linux
# 출력: dist-electron/AnonChat-0.1.0.AppImage
#        dist-electron/latest-linux.yml
```

### 3.3 퍼블리시 (서버에 업로드)

`electron-builder`의 `--publish` 플래그를 사용하면 빌드 후 자동으로 업로드할 수 있다:

```bash
# 빌드 + 업로드 동시 실행
pnpm run build:win -- --publish always

# 또는 package.json에 스크립트 추가
```

`--publish` 옵션:

| 값 | 동작 |
|----|------|
| `always` | 항상 퍼블리시 |
| `onTag` | Git 태그 푸시 시에만 퍼블리시 |
| `onTagOrDraft` | 태그 또는 드래프트 릴리스 시 |
| `never` | 퍼블리시 안 함 (기본값) |

`package.json`에 퍼블리시 스크립트를 추가하는 것을 권장한다:

```json
{
  "scripts": {
    "publish:win": "electron-builder --win --publish always",
    "publish:mac": "electron-builder --mac --publish always",
    "publish:linux": "electron-builder --linux --publish always"
  }
}
```

### 3.4 버전 관리

`package.json`의 `version` 필드가 업데이트 기준이 된다. 새 업데이트를 배포하려면:

```bash
# 버전 올리기
cd apps/desktop
npm version patch    # 0.1.0 → 0.1.1 (버그 수정)
npm version minor    # 0.1.0 → 0.2.0 (기능 추가)
npm version major    # 0.1.0 → 1.0.0 (주요 변경)
```

> **주의**: `electron-updater`는 semver 비교로 업데이트 여부를 판단한다. 서버의 `latest.yml`에 명시된 버전이 현재 설치된 버전보다 높아야 업데이트가 트리거된다.

### 3.5 델타 업데이트 (Blockmap)

`.blockmap` 파일이 있으면 `electron-updater`는 전체 설치 파일 대신 변경된 블록만 다운로드한다. 이는 `electron-builder`가 빌드 시 자동으로 생성하며, 업데이트 크기를 크게 줄여준다.

델타 업데이트가 동작하려면:
1. `.exe`와 `.exe.blockmap` 파일이 모두 서버에 있어야 한다
2. 이전 버전과 현재 버전 모두 blockmap이 있어야 한다
3. 서버가 `Range` 요청을 지원해야 한다 (대부분의 HTTP 서버 지원)

---

## 4. 코드 서명

코드 서명은 자동 업데이트의 보안에 핵심적이다. 서명되지 않은 앱은 OS 보안 경고가 나타나며, macOS에서는 실행 자체가 차단될 수 있다.

### 4.1 Windows 코드 서명

#### 인증서 종류

| 종류 | 가격 | SmartScreen 신뢰 | 적합한 경우 |
|------|------|-------------------|-------------|
| OV (Organization Validation) | ~$200/년 | 시간이 걸림 (평판 누적) | 소규모 프로젝트 |
| EV (Extended Validation) | ~$400/년 | 즉시 신뢰 | 프로덕션 배포 |

> **권장**: EV 인증서. Windows SmartScreen 필터를 즉시 통과할 수 있다. OV 인증서는 충분한 다운로드 수가 누적될 때까지 "알 수 없는 게시자" 경고가 표시된다.

#### 인증서 발급처

- DigiCert (가장 일반적)
- Sectigo (구 Comodo)
- GlobalSign
- SSL.com (가장 저렴한 EV 옵션)

#### 서명 설정

`electron-builder`에서 Windows 코드 서명은 환경변수로 설정한다:

```bash
# PFX 파일 방식
CSC_LINK=path/to/certificate.pfx
CSC_KEY_PASSWORD=your-certificate-password

# 또는 Windows 인증서 저장소 방식 (EV 인증서, 하드웨어 토큰)
CSC_NAME="Your Company Name"        # 인증서 Subject Name
WIN_CSC_LINK=path/to/certificate.pfx
WIN_CSC_KEY_PASSWORD=your-password
```

`package.json`에서 서명 설정:

```json
{
  "build": {
    "win": {
      "target": "nsis",
      "icon": "icons/icon.ico",
      "signingHashAlgorithms": ["sha256"],
      "certificateSubjectName": "Your Company Name"
    }
  }
}
```

#### EV 인증서 + 하드웨어 토큰 (USB)

EV 인증서는 보통 하드웨어 토큰(SafeNet eToken 등)에 저장된다. CI/CD에서 사용하려면:

```bash
# signtool.exe 직접 사용 (Windows)
signtool sign /tr http://timestamp.digicert.com /td sha256 /fd sha256 /a "AnonChat-Setup-0.2.0.exe"
```

CI/CD 환경에서는 클라우드 서명 서비스를 사용하는 것이 편리하다:
- **Azure SignTool**: Azure Key Vault에 인증서 저장
- **AWS CloudHSM**: AWS에서 HSM 기반 서명
- **SSL.com eSigner**: 클라우드 기반 EV 서명

### 4.2 macOS 코드 서명 및 공증

#### 필요 사항

1. **Apple Developer 계정** ($99/년)
2. **Developer ID Application 인증서** (Xcode 또는 Apple Developer 포털에서 생성)
3. **Apple 공증 (Notarization)** - macOS 10.15 Catalina부터 필수

#### 인증서 설정

```bash
# 환경변수
CSC_NAME="Developer ID Application: Your Company (TEAMID)"
# 또는
CSC_LINK=path/to/certificate.p12
CSC_KEY_PASSWORD=your-password

# 공증을 위한 추가 설정
APPLE_ID=your-apple-id@example.com
APPLE_APP_SPECIFIC_PASSWORD=xxxx-xxxx-xxxx-xxxx   # appleid.apple.com에서 생성
APPLE_TEAM_ID=YOUR_TEAM_ID
```

`package.json`에서 macOS 설정:

```json
{
  "build": {
    "mac": {
      "target": "dmg",
      "icon": "icons/icon.icns.png",
      "category": "public.app-category.social-networking",
      "hardenedRuntime": true,
      "gatekeeperAssess": false,
      "entitlements": "build/entitlements.mac.plist",
      "entitlementsInherit": "build/entitlements.mac.plist"
    },
    "afterSign": "scripts/notarize.js"
  }
}
```

#### entitlements.mac.plist

macOS 앱의 권한을 정의하는 파일이다. `apps/desktop/build/entitlements.mac.plist`로 생성:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>com.apple.security.cs.allow-jit</key>
    <true/>
    <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
    <true/>
    <key>com.apple.security.cs.disable-library-validation</key>
    <true/>
</dict>
</plist>
```

#### 공증 스크립트

`apps/desktop/scripts/notarize.js`:

```javascript
const { notarize } = require('@electron/notarize');

exports.default = async function notarizing(context) {
  const { electronPlatformName, appOutDir } = context;
  if (electronPlatformName !== 'darwin') return;

  const appName = context.packager.appInfo.productFilename;

  console.log(`[Notarize] Notarizing ${appName}...`);

  await notarize({
    appBundleId: 'com.anonchat.desktop',
    appPath: `${appOutDir}/${appName}.app`,
    appleId: process.env.APPLE_ID,
    appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
    teamId: process.env.APPLE_TEAM_ID,
  });

  console.log('[Notarize] Done.');
};
```

필요한 패키지:
```bash
cd apps/desktop
pnpm add -D @electron/notarize
```

### 4.3 코드 서명이 자동 업데이트에 미치는 영향

| 상황 | Windows | macOS | Linux |
|------|---------|-------|-------|
| 서명 없음 | SmartScreen 경고, 업데이트는 동작 | Gatekeeper 차단, 업데이트 불가 | 제한 없음 |
| OV 서명 | 경고 점점 줄어듦 | N/A (macOS는 Apple 인증서만) | N/A |
| EV 서명 | 경고 없음 | N/A | N/A |
| Apple Developer ID | N/A | 경고 없이 동작 | N/A |
| Apple Developer ID + 공증 | N/A | 완전히 신뢰됨 | N/A |

> **핵심**: Windows에서 `electron-updater`는 코드 서명 없이도 동작한다. 하지만 사용자 경험과 보안을 위해 서명을 강력히 권장한다. macOS에서는 코드 서명 + 공증이 사실상 필수다.

---

## 5. CI/CD 통합

### 5.1 GitHub Actions 워크플로우

`.github/workflows/desktop-release.yml`:

```yaml
name: Desktop Release

on:
  push:
    tags:
      - 'desktop-v*'  # desktop-v0.2.0 태그 푸시 시 트리거

# 전체 저장소 내용에 대한 권한
permissions:
  contents: write

jobs:
  build:
    strategy:
      matrix:
        include:
          - os: windows-latest
            platform: win
          - os: macos-latest
            platform: mac
          - os: ubuntu-latest
            platform: linux

    runs-on: ${{ matrix.os }}

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: 9

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Build shared package
        run: pnpm --filter @anon-chat/shared build

      - name: Build web app
        run: pnpm --filter @anon-chat/web build

      - name: Build & Publish Desktop (${{ matrix.platform }})
        env:
          # GitHub token (자동 제공)
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}

          # Windows 코드 서명
          CSC_LINK: ${{ secrets.WIN_CSC_LINK }}
          CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_KEY_PASSWORD }}

          # macOS 코드 서명 + 공증
          CSC_NAME: ${{ secrets.MAC_CSC_NAME }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_APP_SPECIFIC_PASSWORD: ${{ secrets.APPLE_APP_SPECIFIC_PASSWORD }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}

        working-directory: apps/desktop
        run: pnpm run build:${{ matrix.platform }} -- --publish always

      - name: Upload artifacts
        uses: actions/upload-artifact@v4
        with:
          name: desktop-${{ matrix.platform }}
          path: |
            apps/desktop/dist-electron/*.exe
            apps/desktop/dist-electron/*.exe.blockmap
            apps/desktop/dist-electron/*.dmg
            apps/desktop/dist-electron/*.zip
            apps/desktop/dist-electron/*.AppImage
            apps/desktop/dist-electron/latest*.yml
          if-no-files-found: ignore

  # Generic provider를 사용하는 경우: 아티팩트를 릴리스 서버에 업로드
  deploy:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - name: Download all artifacts
        uses: actions/download-artifact@v4
        with:
          path: release-files
          merge-multiple: true

      - name: Upload to release server
        run: |
          # S3 업로드 예시
          aws s3 sync release-files/ s3://anonchat-releases/desktop/ \
            --exclude "*" \
            --include "*.exe" \
            --include "*.exe.blockmap" \
            --include "*.dmg" \
            --include "*.zip" \
            --include "*.zip.blockmap" \
            --include "*.AppImage" \
            --include "latest*.yml"
        env:
          AWS_ACCESS_KEY_ID: ${{ secrets.AWS_ACCESS_KEY_ID }}
          AWS_SECRET_ACCESS_KEY: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          AWS_DEFAULT_REGION: ap-northeast-2
```

### 5.2 필요한 GitHub Secrets

| Secret | 설명 | 필수 여부 |
|--------|------|-----------|
| `GH_TOKEN` | GitHub Personal Access Token (GitHub Releases 사용 시) | GitHub provider만 |
| `WIN_CSC_LINK` | Windows 코드 서명 인증서 (Base64 인코딩된 PFX) | Windows 서명 시 |
| `WIN_CSC_KEY_PASSWORD` | Windows 인증서 비밀번호 | Windows 서명 시 |
| `MAC_CSC_NAME` | macOS Developer ID 인증서 이름 | macOS 서명 시 |
| `APPLE_ID` | Apple ID 이메일 | macOS 공증 시 |
| `APPLE_APP_SPECIFIC_PASSWORD` | Apple 앱 전용 비밀번호 | macOS 공증 시 |
| `APPLE_TEAM_ID` | Apple 팀 ID | macOS 공증 시 |
| `AWS_ACCESS_KEY_ID` | AWS 액세스 키 (S3 업로드 시) | S3 사용 시 |
| `AWS_SECRET_ACCESS_KEY` | AWS 시크릿 키 | S3 사용 시 |

### 5.3 인증서를 Secret에 등록하는 방법 (Windows)

PFX 파일을 Base64로 인코딩하여 GitHub Secret에 저장한다:

```bash
# PFX → Base64 인코딩
base64 -i certificate.pfx -o certificate-base64.txt

# GitHub Secret에 certificate-base64.txt 내용을 WIN_CSC_LINK로 등록
```

### 5.4 릴리스 프로세스

```bash
# 1. 버전 올리기
cd apps/desktop
npm version minor  # 0.1.0 → 0.2.0

# 2. 커밋 & 태그
git add apps/desktop/package.json
git commit -m "chore(desktop): bump version to 0.2.0"
git tag desktop-v0.2.0

# 3. 푸시 (CI/CD 트리거)
git push origin main --tags
```

---

## 6. 업데이트 서버 예제

### 6.1 Nginx 정적 파일 서버

가장 간단한 방식. Nginx로 빌드 아티팩트를 그대로 서빙한다.

**/etc/nginx/sites-available/releases.anonchat.app**:

```nginx
server {
    listen 443 ssl http2;
    server_name releases.anonchat.app;

    ssl_certificate /etc/letsencrypt/live/releases.anonchat.app/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/releases.anonchat.app/privkey.pem;

    root /var/www/releases;

    # 업데이트 파일 서빙
    location /desktop/ {
        autoindex off;

        # CORS 허용 (electron-updater 요구사항)
        add_header Access-Control-Allow-Origin "*";
        add_header Access-Control-Allow-Methods "GET, HEAD";

        # Content-Type 자동 설정
        types {
            application/x-yaml          yml;
            application/octet-stream    exe AppImage;
            application/x-apple-diskimage dmg;
            application/zip             zip;
            application/octet-stream    blockmap;
        }

        # 캐시 설정 (latest.yml은 캐시 안 함)
        location ~* latest.*\.yml$ {
            add_header Cache-Control "no-cache, no-store, must-revalidate";
            add_header Access-Control-Allow-Origin "*";
        }

        # 설치 파일은 1시간 캐시
        location ~* \.(exe|dmg|AppImage|zip)$ {
            add_header Cache-Control "public, max-age=3600";
            add_header Access-Control-Allow-Origin "*";
        }

        # Range 요청 지원 (델타 업데이트에 필요)
        # Nginx는 기본적으로 지원하므로 별도 설정 불필요
    }
}

# HTTP → HTTPS 리다이렉트
server {
    listen 80;
    server_name releases.anonchat.app;
    return 301 https://$server_name$request_uri;
}
```

파일 배포:

```bash
# 빌드 아티팩트를 서버에 업로드
scp apps/desktop/dist-electron/latest.yml \
    apps/desktop/dist-electron/AnonChat-Setup-*.exe \
    apps/desktop/dist-electron/AnonChat-Setup-*.exe.blockmap \
    user@server:/var/www/releases/desktop/
```

### 6.2 AWS S3 + CloudFront

대규모 배포에 적합한 구성이다.

#### S3 버킷 생성

```bash
# 버킷 생성
aws s3 mb s3://anonchat-releases --region ap-northeast-2

# 퍼블릭 액세스 허용 정책
aws s3api put-bucket-policy --bucket anonchat-releases --policy '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::anonchat-releases/desktop/*"
    }
  ]
}'
```

#### CloudFront 배포

```bash
# CloudFront 배포 생성
aws cloudfront create-distribution \
  --origin-domain-name anonchat-releases.s3.ap-northeast-2.amazonaws.com \
  --default-root-object index.html \
  --query 'Distribution.DomainName'
```

CloudFront 설정 포인트:
- **원본 경로**: `/desktop`
- **캐시 정책**: `latest*.yml` 파일은 TTL 0 (캐시 안 함), 나머지는 24시간
- **커스텀 도메인**: `releases.anonchat.app`
- **HTTPS**: ACM 인증서 연결

#### 캐시 무효화 (새 버전 배포 시)

```bash
# latest.yml 캐시 무효화
aws cloudfront create-invalidation \
  --distribution-id E1234567890 \
  --paths "/desktop/latest.yml" "/desktop/latest-mac.yml" "/desktop/latest-linux.yml"
```

> **중요**: CloudFront 캐시 때문에 `latest.yml` 업데이트가 지연될 수 있다. 새 버전 배포 후 반드시 캐시를 무효화하거나, `latest.yml`에 대해 캐시 TTL을 0으로 설정한다.

#### S3에 업로드하는 스크립트

`apps/desktop/scripts/upload-release.sh`:

```bash
#!/bin/bash
set -e

BUCKET="anonchat-releases"
PREFIX="desktop"
DIST_DIR="dist-electron"

echo "=== Uploading release files to S3 ==="

# latest.yml 파일 (캐시 안 함)
for f in "$DIST_DIR"/latest*.yml; do
  if [ -f "$f" ]; then
    echo "Uploading $(basename $f)..."
    aws s3 cp "$f" "s3://$BUCKET/$PREFIX/$(basename $f)" \
      --cache-control "no-cache, no-store, must-revalidate" \
      --content-type "application/x-yaml"
  fi
done

# 설치 파일
for f in "$DIST_DIR"/*.exe "$DIST_DIR"/*.dmg "$DIST_DIR"/*.AppImage "$DIST_DIR"/*.zip; do
  if [ -f "$f" ]; then
    echo "Uploading $(basename $f)..."
    aws s3 cp "$f" "s3://$BUCKET/$PREFIX/$(basename $f)" \
      --cache-control "public, max-age=86400"
  fi
done

# Blockmap 파일
for f in "$DIST_DIR"/*.blockmap; do
  if [ -f "$f" ]; then
    echo "Uploading $(basename $f)..."
    aws s3 cp "$f" "s3://$BUCKET/$PREFIX/$(basename $f)" \
      --cache-control "public, max-age=86400"
  fi
done

echo "=== Upload complete ==="

# CloudFront 캐시 무효화 (선택)
if [ -n "$CLOUDFRONT_DISTRIBUTION_ID" ]; then
  echo "Invalidating CloudFront cache..."
  aws cloudfront create-invalidation \
    --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" \
    --paths "/$PREFIX/latest.yml" "/$PREFIX/latest-mac.yml" "/$PREFIX/latest-linux.yml"
fi
```

### 6.3 Cloudflare R2

S3 호환이면서 이그레스(아웃바운드) 비용이 없는 대안이다:

```bash
# rclone 설정 후 업로드
rclone sync dist-electron/ r2:anonchat-releases/desktop/ \
  --include "*.exe" \
  --include "*.exe.blockmap" \
  --include "*.dmg" \
  --include "*.zip" \
  --include "*.AppImage" \
  --include "latest*.yml"
```

`package.json` 설정 (S3 호환):

```json
{
  "build": {
    "publish": {
      "provider": "generic",
      "url": "https://releases.anonchat.app/desktop"
    }
  }
}
```

R2에 커스텀 도메인을 연결하면 generic provider로 그대로 사용 가능하다.

### 6.4 Node.js 커스텀 업데이트 서버

업데이트 배포에 추가 로직(A/B 테스트, 점진적 롤아웃, 통계 등)이 필요한 경우:

```javascript
const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const RELEASES_DIR = path.join(__dirname, 'releases');

// 최신 버전 정보 (latest.yml 대신 동적 생성)
app.get('/desktop/latest.yml', (req, res) => {
  const platform = req.query.platform || 'win';
  const channel = req.query.channel || 'stable';

  let ymlFile;
  switch (platform) {
    case 'mac':
      ymlFile = 'latest-mac.yml';
      break;
    case 'linux':
      ymlFile = 'latest-linux.yml';
      break;
    default:
      ymlFile = 'latest.yml';
  }

  // 채널별 파일 (stable, beta 등)
  const channelFile = channel !== 'stable'
    ? ymlFile.replace('latest', `${channel}`)
    : ymlFile;

  const filePath = path.join(RELEASES_DIR, channelFile);

  if (!fs.existsSync(filePath)) {
    // 채널 파일이 없으면 stable로 폴백
    const stablePath = path.join(RELEASES_DIR, ymlFile);
    if (!fs.existsSync(stablePath)) {
      return res.status(404).send('No release found');
    }
    return res.sendFile(stablePath);
  }

  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/x-yaml');
  res.sendFile(filePath);
});

// 바이너리 파일 다운로드
app.get('/desktop/:filename', (req, res) => {
  const { filename } = req.params;

  // 허용된 확장자만 서빙
  const allowedExtensions = ['.exe', '.dmg', '.AppImage', '.zip', '.blockmap', '.yml'];
  const ext = path.extname(filename);
  if (!allowedExtensions.some(e => filename.endsWith(e))) {
    return res.status(403).send('Forbidden');
  }

  const filePath = path.join(RELEASES_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  // 다운로드 통계 기록 (선택)
  console.log(`[Download] ${filename} from ${req.ip}`);

  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(filePath);
});

// 업데이트 통계 엔드포인트 (선택)
app.post('/desktop/stats', express.json(), (req, res) => {
  const { version, platform, action } = req.body;
  console.log(`[Stats] ${action}: v${version} on ${platform}`);
  res.json({ ok: true });
});

app.listen(3080, () => {
  console.log('Update server running on port 3080');
});
```

---

## 7. 자동 업데이트 테스트

### 7.1 로컬 테스트

자동 업데이트를 로컬에서 테스트하는 방법이다.

#### 방법 1: dev-app-update.yml 사용

개발 모드에서 업데이트를 테스트하려면 `apps/desktop/dev-app-update.yml`을 생성한다:

```yaml
provider: generic
url: http://localhost:8080/desktop
updaterCacheDirName: anonchat-desktop-updater
```

`main.js`에서 개발 모드 업데이트 테스트 코드를 추가:

```javascript
if (isDev && autoUpdater) {
  // 개발 모드에서 로컬 업데이트 서버 테스트
  autoUpdater.forceDevUpdateConfig = true;
  // dev-app-update.yml 파일을 읽어 업데이트 URL 설정
}
```

로컬 서버 실행:

```bash
# 빌드 아티팩트가 있는 폴더를 서빙
npx http-server ./test-releases -p 8080 --cors
```

`test-releases/desktop/` 폴더 구조:

```
test-releases/desktop/
├── latest.yml              # 테스트할 새 버전의 메타데이터
├── AnonChat-Setup-0.2.0.exe
└── AnonChat-Setup-0.2.0.exe.blockmap
```

#### 방법 2: 실제 빌드된 앱으로 테스트

더 현실적인 테스트:

```bash
# 1. 현재 버전(0.1.0)으로 빌드 & 설치
cd apps/desktop
pnpm run build:win
# dist-electron/AnonChat-Setup-0.1.0.exe를 설치

# 2. 버전을 올려서 다시 빌드
# package.json의 version을 0.2.0으로 변경
pnpm run build:win
# dist-electron/ 폴더의 아티팩트를 테스트 서버에 복사

# 3. 설치된 0.1.0 앱을 실행 → 자동으로 0.2.0 업데이트 감지
```

#### 방법 3: electron-updater 로깅 활성화

```javascript
if (!isDev && autoUpdater) {
  // 상세 로그 활성화
  autoUpdater.logger = require('electron-log');
  autoUpdater.logger.transports.file.level = 'info';
  // 로그 위치: %APPDATA%/AnonChat/logs/main.log
}
```

### 7.2 스테이징 vs 프로덕션 채널

업데이트 채널을 분리하여 베타 테스트를 할 수 있다.

#### 채널 설정

`package.json`에서 채널 지정:

```json
{
  "version": "0.2.0-beta.1",
  "build": {
    "publish": {
      "provider": "generic",
      "url": "https://releases.anonchat.app/desktop",
      "channel": "beta"
    }
  }
}
```

이렇게 하면 `beta.yml` 파일이 생성된다 (`latest.yml` 대신).

#### 채널별 서버 파일 구조

```
https://releases.anonchat.app/desktop/
├── latest.yml                    # stable 채널
├── beta.yml                      # beta 채널
├── AnonChat-Setup-0.1.0.exe     # stable 버전
├── AnonChat-Setup-0.2.0-beta.1.exe  # beta 버전
```

#### 앱에서 채널 전환

```javascript
// 사용자가 베타 채널을 선택한 경우
autoUpdater.channel = 'beta';
autoUpdater.allowPrerelease = true;

// 안정 채널로 복귀
autoUpdater.channel = 'latest';
autoUpdater.allowPrerelease = false;
```

### 7.3 롤백 전략

문제가 있는 업데이트를 배포했을 때의 대응:

#### 즉시 롤백 (서버 측)

```bash
# 이전 버전의 latest.yml로 되돌리기
cp latest.yml.bak latest.yml
# 또는 이전 버전의 아티팩트를 다시 업로드

# latest.yml의 version을 이전 버전보다 높은 새 패치 버전으로 설정
# 예: 0.2.0에 문제 → 0.2.1을 빌드하여 배포 (0.1.0으로 다운그레이드는 불가)
```

> **주의**: `electron-updater`는 기본적으로 다운그레이드를 지원하지 않는다. 문제가 있는 0.2.0을 롤백하려면 0.2.1 핫픽스를 빌드하여 배포해야 한다. 다운그레이드를 강제하려면 `allowDowngrade: true`를 설정해야 하지만 권장하지 않는다.

#### 단계적 롤아웃

위험을 줄이기 위해 단계적으로 배포하는 방식:

```javascript
// 커스텀 업데이트 서버에서 롤아웃 비율 제어
app.get('/desktop/latest.yml', (req, res) => {
  const rolloutPercentage = 10; // 10%의 사용자에게만 배포
  const userHash = hashFunction(req.query.userId || req.ip);
  const shouldUpdate = (userHash % 100) < rolloutPercentage;

  if (shouldUpdate) {
    res.sendFile(path.join(RELEASES_DIR, 'latest.yml'));
  } else {
    res.sendFile(path.join(RELEASES_DIR, 'latest-previous.yml'));
  }
});
```

---

## 8. 문제 해결

### 8.1 자주 발생하는 문제

#### "Cannot check for updates" 오류

```
Error: net::ERR_CONNECTION_REFUSED
```

**원인**: 업데이트 서버에 접근 불가
**해결**:
- 서버 URL 확인: `https://releases.anonchat.app/desktop/latest.yml`에 브라우저로 접근 가능한지 확인
- HTTPS 인증서 확인
- 방화벽/프록시 설정 확인

#### "sha512 checksum mismatch" 오류

```
Error: sha512 checksum mismatch, expected XXX, got YYY
```

**원인**: 서버의 파일이 `latest.yml`에 기록된 해시와 불일치
**해결**:
- 빌드 아티팩트를 수동으로 수정하지 말 것
- `latest.yml`과 `.exe` 파일을 동일 빌드에서 생성된 것으로 함께 업로드
- CDN 캐시가 오래된 파일을 서빙하고 있는지 확인

#### "ENOENT: no such file or directory" (업데이트 다운로드 실패)

**원인**: 임시 다운로드 경로 문제
**해결**:
```javascript
// 다운로드 캐시 경로를 명시적으로 지정
autoUpdater.updateCacheDirName = 'anonchat-updater';
```

#### Windows SmartScreen 차단

**원인**: 코드 서명 없음 또는 OV 인증서의 평판 부족
**해결**:
- EV 인증서 사용 (즉시 SmartScreen 통과)
- 또는 OV 인증서로 꾸준히 배포하여 평판 누적

#### macOS "앱이 손상되었습니다" 오류

**원인**: 코드 서명이 없거나 공증이 안 됨
**해결**:
- Developer ID Application 인증서로 서명
- `@electron/notarize`로 공증 완료 후 배포
- `hardenedRuntime: true` 설정 확인

#### 업데이트가 감지되지 않음

**원인**: 서버의 버전이 현재 버전보다 낮거나 같음
**해결**:
- `latest.yml`의 `version` 필드 확인
- `package.json`의 `version`보다 높은지 확인
- semver 형식이 올바른지 확인 (예: `0.2.0`, `1.0.0-beta.1`)

#### 프록시 환경에서 업데이트 불가

```javascript
// 프록시 설정
app.on('ready', () => {
  const { session } = require('electron');
  session.defaultSession.setProxy({
    proxyRules: 'http://proxy.company.com:8080'
  });
});
```

### 8.2 로깅 및 디버깅

#### electron-log 활용

```bash
# 먼저 패키지 설치
cd apps/desktop
pnpm add electron-log
```

`main.js`에서 로거 설정:

```javascript
const log = require('electron-log');

if (!isDev && autoUpdater) {
  // electron-updater 로그를 파일로 저장
  autoUpdater.logger = log;
  autoUpdater.logger.transports.file.level = 'debug';

  // 로그 파일 위치
  // Windows: %APPDATA%/AnonChat/logs/main.log
  // macOS:   ~/Library/Logs/AnonChat/main.log
  // Linux:   ~/.config/AnonChat/logs/main.log
  console.log('[AutoUpdater] Log file:', log.transports.file.getFile().path);
}
```

#### 업데이트 관련 이벤트 전체 로깅

```javascript
autoUpdater.on('checking-for-update', () => {
  log.info('[AutoUpdater] Checking for update...');
});

autoUpdater.on('update-available', (info) => {
  log.info('[AutoUpdater] Update available:', JSON.stringify(info));
});

autoUpdater.on('update-not-available', (info) => {
  log.info('[AutoUpdater] No update available. Current:', info.version);
});

autoUpdater.on('download-progress', (progress) => {
  log.info(`[AutoUpdater] Download: ${progress.percent.toFixed(1)}% ` +
    `(${(progress.bytesPerSecond / 1024).toFixed(0)} KB/s)`);
});

autoUpdater.on('update-downloaded', (info) => {
  log.info('[AutoUpdater] Update downloaded:', info.version);
});

autoUpdater.on('error', (err) => {
  log.error('[AutoUpdater] Error:', err.message);
  log.error('[AutoUpdater] Stack:', err.stack);
});
```

#### 수동 업데이트 체크 (디버깅용)

렌더러에서 수동으로 업데이트를 체크하는 IPC를 추가할 수 있다:

```javascript
// main.js
ipcMain.handle('check-for-updates', async () => {
  if (!autoUpdater) return { error: 'autoUpdater not available' };
  try {
    const result = await autoUpdater.checkForUpdates();
    return {
      currentVersion: app.getVersion(),
      latestVersion: result?.updateInfo?.version,
      updateAvailable: result?.updateInfo?.version !== app.getVersion(),
    };
  } catch (err) {
    return { error: err.message };
  }
});

// preload.js
checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
```

### 8.3 디버그 체크리스트

문제 발생 시 순서대로 확인:

| # | 확인 항목 | 확인 방법 |
|---|----------|-----------|
| 1 | 서버에 `latest.yml` 존재 | 브라우저로 URL 직접 접근 |
| 2 | `latest.yml`의 version이 현재보다 높음 | 파일 내용 확인 |
| 3 | `latest.yml`의 파일명/해시가 정확 | 빌드 아티팩트 원본과 비교 |
| 4 | 설치 파일이 서버에 존재 | URL로 다운로드 시도 |
| 5 | HTTPS 인증서 유효 | `curl -v` 또는 브라우저 |
| 6 | CDN 캐시 최신 | `Cache-Control` 헤더 확인 |
| 7 | 앱이 프로덕션 모드 | `app.isPackaged` === `true` |
| 8 | autoUpdater 로그 파일 확인 | `%APPDATA%/AnonChat/logs/` |

### 8.4 업데이트 서버 헬스 체크

```bash
# latest.yml 접근 확인
curl -I https://releases.anonchat.app/desktop/latest.yml

# 예상 응답:
# HTTP/2 200
# content-type: application/x-yaml
# cache-control: no-cache

# latest.yml 내용 확인
curl https://releases.anonchat.app/desktop/latest.yml

# 설치 파일 존재 확인 (HEAD 요청)
curl -I https://releases.anonchat.app/desktop/AnonChat-Setup-0.2.0.exe

# 예상 응답:
# HTTP/2 200
# content-length: 78643200
# accept-ranges: bytes    ← 델타 업데이트에 필요
```

---

## 참고 자료

- [electron-updater 공식 문서](https://www.electron.build/auto-update)
- [electron-builder 퍼블리시 설정](https://www.electron.build/configuration/publish)
- [코드 서명 가이드](https://www.electron.build/code-signing)
- [@electron/notarize](https://github.com/electron/notarize)
- [electron-log](https://github.com/megahertz/electron-log)
