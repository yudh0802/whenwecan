# When We Can — Design Spec

**Date**: 2026-06-24
**Author**: 유동현
**Status**: Approved (사용자가 모든 결정을 위임)

## 1. 개요

카카오 PlayMCP 카탈로그에 등록할 일정 조율 MCP 서버. 단톡방에서 "다 같이 가능한 시간"을 빠르게 찾는다. 폴 URL을 단톡방에 공유하면 멤버들이 클릭만으로 가용 슬롯을 체크한다.

**MCP 이름**: 다같이 가능한 시간
**MCP 식별자**: `whenwecan`
**인증**: 없음 (poll_id 추측 불가능한 8자 base62 랜덤 토큰으로 접근 제어)

## 2. 사용자 시나리오

1. 사용자가 카카오톡 AI 채팅창에서 "다음 주 평일 저녁 7-10시 중에 친구 5명 약속 잡아줘. 60분 미팅."
2. 호스트 LLM이 `create_poll` 호출 → 공개 폴 URL + 단톡방용 마크다운 카드 반환
3. 사용자가 URL을 단톡방에 공유. 멤버들은 클릭 → 닉네임 입력 → 가능한 슬롯 ✓ → 제출
4. 사용자가 "그 약속 결과 봐줘" → 호스트 LLM이 `get_poll_results` 호출 → 가용자 수 정렬 시간대 + 최선 슬롯 top 3
5. 사용자가 "화요일 8시로 확정" → `close_poll` → 톡캘린더 MCP가 등록 가능한 ISO 8601 형식 요약 반환

## 3. 아키텍처

```
Kakao AI Chat ── MCP/HTTP ──▶ Vercel Function (/api/mcp)
                                       │
                                       ▼
                              Upstash Redis (poll state)
                                       ▲
                                       │
멤버 브라우저 ──▶ Next.js Route (/p/[pollId]) ──┘
```

- 단일 Vercel 프로젝트 (Next.js 16 App Router)
- MCP 엔드포인트: `/api/mcp` (Streamable HTTP, Stateless)
- 폴 페이지: `/p/[pollId]` (Server Component + Client Form)
- 상태: Upstash Redis (Vercel Marketplace 통합으로 자동 프로비저닝)
- 도메인: Vercel 기본 도메인 (`whenwecan.vercel.app`) 또는 추후 커스텀

### 단위 분리 원칙

| 모듈 | 책임 | 의존 |
|------|------|------|
| `lib/poll.ts` | poll 생성/조회/응답 저장, ID 발급, TTL 관리 | Redis client만 |
| `lib/slots.ts` | 슬롯 생성(범위→슬롯 배열), 교집합 계산, top-N 추천 | 순수 함수, 의존 없음 |
| `lib/mcp.ts` | MCP 툴 정의 + 핸들러 (4개) | `lib/poll`, `lib/slots` |
| `app/api/mcp/route.ts` | Streamable HTTP transport 어댑터 | `lib/mcp` |
| `app/p/[pollId]/page.tsx` | 폴 페이지 (서버 컴포넌트로 데이터 로드) | `lib/poll` |
| `app/p/[pollId]/respond/route.ts` | 응답 제출 액션 | `lib/poll` |

각 단위는 독립 테스트 가능. `lib/slots`는 순수 함수라 단위 테스트 100% 커버.

## 4. 데이터 모델

### Redis 키

```
poll:{pollId}                       → JSON Poll
poll:{pollId}:resp:{participantName} → JSON Response
```

### Poll

```ts
type Poll = {
  id: string;            // 8자 base62
  title: string;
  durationMin: number;
  createdAt: string;     // ISO 8601
  expiresAt: string;     // ISO 8601 (기본 +30일)
  timezone: string;      // IANA, 기본 "Asia/Seoul"
  slots: Slot[];         // ordered
  pickedSlotId?: string; // close_poll 후 설정
  closedAt?: string;
};

type Slot = {
  id: string;            // 4자 short
  start: string;         // ISO 8601
  end: string;           // ISO 8601
};
```

### Response

```ts
type Response = {
  participantName: string;
  availableSlotIds: string[];
  note?: string;
  submittedAt: string;
};
```

TTL 30일 자동 만료. 청소 잡 불필요.

## 5. MCP 툴 인터페이스

가이드 규칙: name 영문/숫자/_/-, description 영문 권장 + 서비스명 영국문 병기, annotations 5개 필수, prefix 자동(우리는 식별자 자동 부착되므로 tool name에 서비스명 미포함).

### 5.1 `createPoll`

```yaml
description: |
  Create a new scheduling poll for finding times when everyone in a group chat can meet, via When We Can (다같이 가능한 시간). Returns a shareable URL that group members visit (no login) to mark their available slots. Use when the user wants to coordinate a meeting time among multiple people.
inputSchema:
  type: object
  required: [title, candidates]
  properties:
    title: { type: string, description: "Meeting title shown to participants. e.g. '6월 마지막 주 저녁 약속'" }
    durationMin: { type: integer, minimum: 15, default: 60, description: "Meeting duration in minutes" }
    timezone: { type: string, default: "Asia/Seoul", description: "IANA timezone name" }
    candidates:
      description: "Either explicit slots or a date+time-window range to auto-generate slots from"
      oneOf:
        - type: object
          required: [slots]
          properties:
            slots:
              type: array
              minItems: 1
              maxItems: 50
              items:
                type: object
                required: [start, end]
                properties:
                  start: { type: string, format: date-time }
                  end:   { type: string, format: date-time }
        - type: object
          required: [dateFrom, dateTo, timeWindow]
          properties:
            dateFrom: { type: string, format: date, description: "YYYY-MM-DD" }
            dateTo:   { type: string, format: date }
            timeWindow:
              type: object
              required: [start, end]
              properties:
                start: { type: string, pattern: "^[0-2][0-9]:[0-5][0-9]$" }
                end:   { type: string, pattern: "^[0-2][0-9]:[0-5][0-9]$" }
            stepMin: { type: integer, default: 30, description: "Slot step in minutes" }
            weekdaysOnly: { type: boolean, default: false }
annotations:
  title: "Create Scheduling Poll"
  readOnlyHint: false
  destructiveHint: false
  openWorldHint: true
  idempotentHint: false
```

Response (text content, markdown):
```
✅ 폴 생성 완료

**제목**: 6월 마지막 주 저녁 약속
**참여 URL**: https://whenwecan.vercel.app/p/aB3xK9mZ
**소요시간**: 60분
**후보 슬롯**: 12개 (6/30~7/4 저녁 7-10시, 30분 단위)

📋 단톡방 공유용
---
📅 **6월 마지막 주 저녁 약속** 시간 좀 잡아주세요!
가능한 시간 체크: https://whenwecan.vercel.app/p/aB3xK9mZ
(클릭 → 닉네임 → 가능한 시간 ✓ → 제출, 30초면 끝)
---
```

### 5.2 `getPollResults`

```yaml
description: |
  Fetch current responses and compute best slots (most-available first) for a scheduling poll on When We Can (다같이 가능한 시간). Returns participant list, per-slot availability, and top-3 recommended slots.
inputSchema:
  type: object
  required: [pollId]
  properties:
    pollId: { type: string, minLength: 6, maxLength: 12 }
annotations:
  title: "Get Poll Results"
  readOnlyHint: true
  destructiveHint: false
  openWorldHint: true
  idempotentHint: true
```

Response: structured slot rank + participant names per slot. Markdown card highlighting top-3 unanimous slots.

### 5.3 `addCandidateSlots`

```yaml
description: |
  Add more candidate slots to an existing scheduling poll on When We Can (다같이 가능한 시간). Use when the host wants to expand options after seeing initial responses.
inputSchema:
  type: object
  required: [pollId, slots]
  properties:
    pollId: { type: string }
    slots:
      type: array
      minItems: 1
      maxItems: 20
      items:
        type: object
        required: [start, end]
        properties:
          start: { type: string, format: date-time }
          end:   { type: string, format: date-time }
annotations:
  title: "Add Candidate Slots"
  readOnlyHint: false
  destructiveHint: false
  openWorldHint: true
  idempotentHint: false
```

### 5.4 `closePoll`

```yaml
description: |
  Close a scheduling poll on When We Can (다같이 가능한 시간) and finalize the picked slot. Returns a clean summary with ISO 8601 start/end suitable for calendar registration via other MCPs.
inputSchema:
  type: object
  required: [pollId, pickedSlotId]
  properties:
    pollId: { type: string }
    pickedSlotId: { type: string }
annotations:
  title: "Close Poll"
  readOnlyHint: false
  destructiveHint: true
  openWorldHint: true
  idempotentHint: true
```

## 6. 폴 페이지 (`/p/[pollId]`)

### UI
- 헤더: 제목 + 소요시간 + 응답자 수
- 닉네임 입력 (재제출 시 동일 닉네임으로 덮어쓰기)
- 슬롯 그리드: 날짜별 그룹핑, 체크박스
- 노트 textarea (선택)
- 제출 버튼

### 동작
- 마감된 폴(`closedAt` 존재): 결과만 표시, 입력 비활성
- 만료된 폴(Redis TTL 만료): 404
- 모바일 카톡 인앱 브라우저 우선

## 7. 보안·프라이버시

- poll_id: 8자 base62 (62^8 ≈ 218조) → 추측 공격 사실상 불가
- PII 0: 닉네임만 저장 (이메일·전화 X)
- 인증 없음. URL을 아는 사람만 조회/응답 가능
- Rate limit: Upstash Ratelimit으로 IP당 분당 30 req
- TTL 30일 → GDPR 비대상이지만 데이터 최소화 원칙 준수

## 8. PlayMCP 가이드 준수 체크리스트

- [x] Streamable HTTP only — Next.js Route Handler로 구현
- [x] Remote MCP (Vercel 공개 도메인)
- [x] Stateless MCP (요청-응답 한 사이클로 종료, Redis가 외부 상태)
- [x] OAuth/Key 인증 불필요 → "인증 사용하지 않음"
- [x] MCP 스펙 2025-03-26 ~ 2025-11-25 지원 (공식 SDK 최신 버전 사용)
- [x] "kakao" 단어 미사용 (서버명·툴명·식별자 모두)
- [x] MCP Inspector로 사전 점검 (출시 전 필수)
- [x] 공식 SDK 사용 (`@modelcontextprotocol/sdk`)
- [x] Tool 개수 4개 (3~10개 권장 범위)
- [x] 모든 툴: name + description + inputSchema + annotations(5필드)
- [x] description 영문 + 서비스명 영국문 병기 ("When We Can(다같이 가능한 시간)")
- [x] description 1024자 이내
- [x] tool name에 서비스명 미포함 (PlayMCP가 prefix 자동 처리)
- [x] result 마크다운 권장 형식
- [x] 응답속도: p99 3s — 모든 핸들러는 단일 Redis read/write + 순수 계산
- [x] 광고 0

## 9. 등록 정보

| 항목 | 값 |
|------|-----|
| MCP 이름 | 다같이 가능한 시간 |
| MCP 식별자 | whenwecan |
| MCP 설명 | 단톡방에서 다 같이 가능한 시간을 빠르게 찾아주는 일정 조율 도구입니다. 후보 시간대를 정해 폴 URL을 단톡방에 공유하면, 멤버들이 로그인 없이 가능한 시간만 체크해 제출합니다. 모두가 가능한 베스트 슬롯을 자동으로 추천하고, 톡캘린더 등 다른 MCP에 바로 전달할 수 있는 형식으로 결과를 반환합니다. |
| 대화 예시 1 | "다음 주 평일 저녁 7-10시 중에 친구 5명이랑 60분 약속 잡아줘" |
| 대화 예시 2 | "이번 주말 점심 후보 슬롯 만들어서 단톡방에 공유할 링크 줘" |
| 대화 예시 3 | "[폴 URL] 결과 확인하고 가장 많이 가능한 시간으로 확정해줘" |
| 인증 방식 | 인증 사용하지 않음 |
| MCP Endpoint | https://whenwecan.vercel.app/api/mcp |
| 대표 이미지 | nano_banana_pro로 생성, 달력 + 체크마크 모티프, 600x600 PNG |

## 10. 출시 후 V2 후보 (out of scope)

- 폴 마감 시각 자동 설정 (`closeAt`)
- 일정 변경 알림 (이메일/카톡 채널)
- 시간대 다중 지원
- 반복 일정 폴
- 회원 가입 + 내 폴 목록
- 폴 결과 공유 OG 이미지 자동 생성

## 11. 구현 순서 (1주 목표)

1. Day 1: Vercel 프로젝트 + Upstash Redis Marketplace 통합, `lib/slots.ts` + 단위 테스트
2. Day 2: `lib/poll.ts` + Redis 어댑터, `lib/mcp.ts` 툴 4개
3. Day 3: `/api/mcp` 라우트 + MCP Inspector로 로컬 검증
4. Day 4: `/p/[pollId]` 폴 페이지 + 응답 제출
5. Day 5: 모바일 UI 다듬기, 대표 이미지 최종, README
6. Day 6: 프로덕션 배포, end-to-end 수동 테스트
7. Day 7: PlayMCP 등록 및 심사 요청
