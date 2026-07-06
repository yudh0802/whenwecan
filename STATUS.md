# whenwecan 진행 상황 (리비짓용)

**최종 업데이트**: 2026-07-06
**목표**: 카카오 PlayMCP에 등록할 "단톡방 일정 조율" MCP 서버 MVP 구축·배포

## 한줄 요약

MVP 완성 + 프로덕션 배포까지 끝난 상태. **PlayMCP "임시 등록" 폼 제출만 남음**. 임시 등록은 사용자가 카카오 계정으로 직접 하는 단계라 자동화 불가.

## 지금 상태

| 항목 | 값 | 상태 |
|------|-----|------|
| 코드베이스 | `~/Dropbox/dev/whenwecan/` | ✅ 커밋 2개, main push 완료 |
| GitHub | https://github.com/yudh0802/whenwecan | ✅ public repo |
| Vercel 프로젝트 | `larrys-projects-906b1057/whenwecan` | ✅ GitHub 연동 (main push → 자동 배포) |
| 프로덕션 도메인 | https://whenwecan.vercel.app | ✅ alias 활성 |
| MCP 엔드포인트 | https://whenwecan.vercel.app/api/mcp | ✅ 검증 통과 |
| Upstash Redis | `upstash-kv-byzantine-grass` | ✅ Marketplace 자동 프로비저닝 |
| env (Production) | `KV_REST_API_URL/TOKEN`, `KV_URL`, `REDIS_URL`, `KV_REST_API_READ_ONLY_TOKEN`, `WHENWECAN_PUBLIC_URL` | ✅ 자동 주입 + 수동 1개 |
| 테스트 폴 (실사용) | https://whenwecan.vercel.app/p/dpnhSqnW | ✅ 배포 확인용 (만료 7/26경) |
| 대표 이미지 | `public/icon.png` (1024×1024 PNG, 달력+체크마크) | ✅ Higgsfield nano_banana_pro 생성 |
| PlayMCP 등록 | 임시 등록 대기 | 🟡 사용자 액션 필요 |

## 남은 액션 (사용자가 직접 해야 함)

### PlayMCP 임시 등록 (5분)

1. https://playmcp.kakao.com 로그인 → 개발자 콘솔 → **새로운 MCP 서버 등록**
2. 다음 값 그대로 입력:

| 필드 | 값 |
|------|-----|
| 팀프로필 이름 | 유동현 |
| 대표 이미지 | `~/Dropbox/dev/whenwecan/public/icon.png` |
| MCP 이름 | `다같이 가능한 시간` |
| MCP 식별자 | `whenwecan` |
| MCP 설명 | (아래 §설명 텍스트 복사) |
| 대화 예시 1 | `다음 주 평일 저녁 7-10시 중에 친구 5명이랑 60분 약속 잡아줘` |
| 대화 예시 2 | `이번 주말 점심 후보 슬롯 만들어서 단톡방에 공유할 링크 줘` |
| 대화 예시 3 | `[폴 URL] 결과 확인하고 가장 많이 가능한 시간으로 확정해줘` |
| 인증 방식 | 인증 사용하지 않음 |
| MCP Endpoint | `https://whenwecan.vercel.app/api/mcp` |

3. Endpoint 입력 후 **"정보 불러오기"** 클릭 → 4개 툴 자동 로드 확인
4. **"임시 등록"** 버튼 (심사 요청 X, 본인만 테스트 가능)
5. 카카오톡 AI 채팅창에서 활성화 → "다음 주 저녁에 친구랑 약속 잡아줘"로 테스트

### 설명 텍스트 (복사용)

```
단톡방에서 다 같이 가능한 시간을 빠르게 찾아주는 일정 조율 도구입니다. 후보 시간대를 정해 폴 URL을 단톡방에 공유하면, 멤버들이 로그인 없이 가능한 시간만 체크해 제출합니다. 모두가 가능한 베스트 슬롯을 자동으로 추천하고, 톡캘린더 등 다른 MCP에 바로 전달할 수 있는 형식으로 결과를 반환합니다.
```

## 아키텍처 (30초 요약)

```
Kakao AI Chat ─(Streamable HTTP JSON-RPC)─▶ Vercel Function /api/mcp
                                                     │
                                                     ▼
                                            Upstash Redis (poll state)
                                                     ▲
                                                     │
멤버 브라우저 ─▶ Next.js /p/[pollId] 페이지 ─▶ /p/[pollId]/respond POST ─┘
```

- **단일 Vercel 프로젝트** (Next.js 16 App Router)
- MCP: Stateless HTTP, `@modelcontextprotocol/sdk` v1.29 + `fetch-to-node` 어댑터
- 상태: Upstash Redis, TTL 30일 자동 만료
- Poll ID: 8자 base62 (62^8 ≈ 218조, 추측 공격 불가)
- 인증 0 (URL을 아는 사람만 접근)

## 파일 트리 (핵심만)

```
whenwecan/
├── app/
│   ├── api/mcp/route.ts         # MCP Streamable HTTP 엔드포인트
│   ├── p/[pollId]/
│   │   ├── page.tsx             # Server Component 폴 페이지
│   │   ├── PollForm.tsx         # 클라이언트 폼
│   │   ├── respond/route.ts     # 응답 제출 POST
│   │   └── not-found.tsx
│   ├── layout.tsx, page.tsx, globals.css
├── lib/
│   ├── mcp.ts                   # 4개 툴 정의 (annotations 5필드 명시)
│   ├── poll.ts                  # Upstash Redis 어댑터
│   ├── slots.ts + slots.test.ts # 순수 함수 + vitest 9/9
│   └── format.ts                # 한국어 포맷, 마크다운 카드
├── public/icon.png              # 1024×1024 대표 이미지
├── docs/superpowers/specs/2026-06-24-whenwecan-design.md
├── README.md
├── STATUS.md                    # 이 문서
├── package.json, tsconfig.json, next.config.ts, vitest.config.ts
└── .env.local                   # Vercel Marketplace가 자동 생성
```

## MCP 툴 4개

| Tool | Purpose | 상태 |
|------|---------|------|
| `createPoll` | 폴 생성 (명시 슬롯 or 날짜범위+시간창 자동생성) | ✅ E2E 검증 |
| `getPollResults` | 응답 집계 + TOP 3 베스트 슬롯 | ✅ E2E 검증 |
| `addCandidateSlots` | 폴에 후보 슬롯 추가 | ✅ 코드 완성 (실 사용 미검증) |
| `closePoll` | 폴 마감 + ISO 8601 확정 슬롯 반환 | ✅ 코드 완성 (실 사용 미검증) |

## 재개 시 유용한 명령어

```bash
cd ~/Dropbox/dev/whenwecan

# 개발 서버
npm run dev

# 로컬 MCP Inspector
npm run inspector
# = npx @modelcontextprotocol/inspector http://localhost:3000/api/mcp

# 프로덕션 MCP 스모크 테스트
curl -s -X POST https://whenwecan.vercel.app/api/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# 재배포 (git push만 하면 Vercel 자동 배포됨)
git push origin main

# 명시 배포
vercel deploy --prod --yes

# env 확인
vercel env ls

# Upstash 대시보드
open https://vercel.com/d/dashboard/integrations/upstash/icfg_96x2Th6lp6N7YIQRYx96ZimJ/resources/store_NCyI9MvEBBhO7034
```

## 커밋 히스토리

```
10cf9b7 Support both UPSTASH_* and KV_REST_API_* env names
b0042c7 Initial whenwecan MCP server
```

## 회고 · 핵심 학습

1. **PlayMCP는 개별 MCP끼리 데이터 공유 불가** — 카카오톡 나챗방/톡캘린더 MCP는 다른 개발자가 만든 별개 MCP이고, 우리 MCP는 카카오톡 단톡방 내부에 접근할 수 없다. 그래서 "폴 URL을 단톡방에 붙여넣기"라는 우회로가 최적해.
2. **가이드 조건 필수 준수**: (1) Streamable HTTP, (2) Stateless, (3) Remote, (4) MCP 이름·툴명·식별자에 `kakao` 단어 금지, (5) 툴 annotations 5필드 전부 명시, (6) description 영문 권장 + 서비스명 영/국 병기.
3. **Upstash 자동 주입 env 이름은 `KV_REST_API_URL/TOKEN`** — `@upstash/redis`의 `Redis.fromEnv()`가 인식하는 `UPSTASH_REDIS_REST_URL/TOKEN`과 다름. `poll.ts`에서 양쪽 다 지원하도록 명시 생성자로 전환함.
4. **Next.js 16 App Router에서 MCP Streamable HTTP 어댑팅**: 자작 `CollectingServerResponse`는 chunk 인코딩 실패 → `fetch-to-node`(`toReqRes`/`toFetchResponse`)로 갈아치우니 unhandled rejection도 사라짐. `req.text()` 먼저 읽고 새 Request로 passthrough하는 패턴이 안전.
5. **Vercel Marketplace 통합 약관은 브라우저 1회 클릭 필수** — CLI 비대화형 모드에서 우회 불가.

## 향후 확장 후보 (V2, 아직 not started)

- 폴 자동 마감 시각 설정 (`closeAt`)
- 이메일/카톡 채널 리마인더
- 시간대 다중 지원
- 반복 일정 폴
- 회원 로그인 + 내 폴 대시보드
- 폴 결과 공유 OG 이미지 자동 생성
- 톡캘린더 MCP와의 실사용 체이닝 예시 문서화
