# 릴스 공장 (reels-factory)

**JSON 기획서 하나 → 게시할 수 있는 9:16 릴스 한 편.**
`reels/<id>/reel.json`에 누가, 어디서, 무엇을 하고, 무슨 말을 하는지만 쓰면 나머지는 공장이 만듭니다.

- 목소리 합성과 발음 검수
- 단어 단위 자막
- 입 모양과 3D 연기
- 카메라
- 배경음악과 효과음
- 마스터링
- 커버
- QA
- 게시 파일

Claude Code에는 이 공장을 위한 스킬·리뷰 에이전트·검증 훅이 붙어 있어서, "릴스 만들어"라고 하면 기획부터 게시 파일까지 이어서 진행합니다.

## 한눈에

```
reel.json ──check──▶ 컴파일러 (zod 스키마 + 연출 규칙 검사)
   │                     │  비트 → 절대 시간표, 동작 → 자세 트랙, 카메라 자동 배치
   ├─voice──▶ Supertonic TTS (대사마다 여러 테이크) ─▶ faster-whisper 받아쓰기
   │            가장 정확한 테이크 선택 + 단어 타이밍 ─▶ voice.json
   ├─plan───▶ timeline.json (목소리 길이를 반영한 최종 시간표)
   ├─audio──▶ 음악 합성(8 스타일) + 효과음 합성(53종) + 룸톤 + 덕킹 ─▶ mix.wav (-14 LUFS)
   ├─preview▶ 비트별 스틸 + 컨택트 시트 (구도 확인)
   ├─render─▶ Remotion + React Three Fiber ─▶ 1080×1920 30fps H.264
   ├─cover──▶ 커버 이미지 (4:5 그리드 크롭 안에 제목)
   ├─qa─────▶ 규격·라우드니스·발음 인식·자막 싱크·검은 화면 검사
   └─publish▶ renders/<id>/  mp4 · cover.jpg · srt · post.txt
```

`build <id>`는 위 단계를 순서대로 모두 실행하고, `batch`는 여러 편을 차례로 만듭니다.

## 만든 릴스

공장으로 만든 4편입니다. 기획서(`reels/<id>/reel.json`)가 곧 예제이며, 게시 파일은 `renders/<id>/`에 있습니다.

| 릴스 | 길이 | 내용 | 써 본 기능 |
|---|---|---|---|
| [**퇴근 1분 전 직장인의 뇌**](renders/office-exit/office-exit.mp4) · [기획서](reels/office-exit/reel.json) | 21.3초 | 17:59, 몸은 회사에 있지만 뇌는 이미 집에. 3·2·1 카운트다운에 칼퇴하려는 순간 문이 열리고 부장님이 "잠깐 얘기 좀 할까?" | 시계 인서트 + 큰 숫자 카운트다운, whip 전환, 문간 2인 샷, 카메라 보며 체념, 정지 화면 펀치 |
| [**여행 전날 J vs P**](renders/j-vs-p-trip/j-vs-p-trip.mp4) · [기획서](reels/j-vs-p-trip/reel.json) | 22.3초 | 위는 체크리스트 27개를 끝낸 J, 아래는 출발 전날 밤에야 캐리어를 여는 P. 다음 날 아침 정반대 결말 | 분할 화면(세트 2개 나란히), 화면 경계 자막, 던지기, 표정·포즈 대비 |
| [**택배 알림 반응 속도**](renders/parcel-arrived/parcel-arrived.mp4) · [기획서](reels/parcel-arrived/reel.json) | 22.0초 | 엄마가 불러도 꿈쩍 않던 아들이 택배 알림에는 0.2초 만에 현관으로. 거대한 상자 속엔 이어폰 고무 팁 하나 | 휴대폰 알림 카드, 달리기 + 문 열기 + 들기, 고정 카메라로 상자 속 내려다보기, 화면 밖 목소리 |
| [**엄마의 '잠깐 이리 와 봐'**](renders/mom-come-here/mom-come-here.mp4) · [기획서](reels/mom-come-here/reel.json) | 19.7초 | 그 말을 듣는 순간 지난 일주일의 죄가 스쳐 가고, 살금살금 갔더니 병뚜껑 따기. 안심한 순간 "온 김에 설거지도" | 생각 구름 3연속, 빨리 감기(speed 1.5) 살금살금, 건네기(give), 병뚜껑 열기, 2인 샷 역방향 |

만들면서 공장도 고쳤습니다. 이 개선은 다음 릴스부터 자동으로 적용됩니다.

- **카메라:** 다른 사람 머리가 얼굴을 반쯤 가리는 각도를 피합니다.
- **소품:** 옮긴 의자에 출연자가 제대로 앉습니다.
- **텍스트:** 큰 텍스트의 크기와 위치를 정할 수 있습니다(`size`·`y`).
- **커버:** 제목 위치를 정할 수 있고(`place`), 제목이 넘치면 자동으로 줄어듭니다.
- **분할 화면:** 자막을 화면 경계에 둡니다.
- **자막 줄바꿈:** 두 줄 길이를 맞추고, 쉼표·문장 끝에서 끊습니다.

## 설치

```bash
cd reels-factory
npm install

python3 -m venv .venv
.venv/bin/pip install -r scripts/py/requirements.txt   # supertonic, faster-whisper, numpy, scipy, soundfile, pyloudnorm

npm run factory -- doctor      # ffmpeg · 파이썬 패키지 · node_modules 확인
```

- 처음 `voice`를 실행하면 Supertonic 모델과 Whisper `small` 모델을 내려받습니다.
- 다른 파이썬을 쓰려면 `REELS_PYTHON=/path/to/python`을 지정하세요.
- 렌더는 헤드리스 크롬으로 합니다 (설치된 것이 없으면 Remotion이 내려받음). GPU 없이 동작합니다 (WebGL은 SwiftShader).

## 명령

```bash
npm run factory -- new office-exit --set office   # 템플릿
npm run factory -- check office-exit              # 검증
npm run factory -- voice office-exit              # 목소리 + 타이밍
npm run factory -- preview office-exit            # 스틸 → out/office-exit/preview.jpg
npm run factory -- build office-exit              # 끝까지
npm run factory -- batch                          # reels/ 전부
npm run factory -- list                           # 진행 상황
npm run factory -- catalog                        # docs/CATALOG.md 다시 만들기
npm run dev                                       # Remotion Studio (Reel / Cover)
```

| 명령 | 결과 |
|---|---|
| `check <id>` | 오류 / 경고 / 참고. 오류는 렌더를 막습니다 |
| `voice <id> [--takes 3]` | `public/reels/<id>/voice/*.wav`, `voice.json` (캐시: `.cache/voice`) |
| `plan <id>` | `public/reels/<id>/timeline.json` |
| `audio <id>` | `public/reels/<id>/mix.wav`, 스템: `out/<id>/stems/` |
| `preview <id> [--at 1,2.5]` | `out/<id>/preview/*.jpg`, `out/<id>/preview.jpg` |
| `render <id> [--scale 0.5]` | `out/<id>/<id>.mp4` |
| `cover <id>` | `out/<id>/cover.png` |
| `qa <id>` | `out/<id>/qa.json`, `out/<id>/contact.jpg` (실패가 있으면 종료 코드 1) |
| `publish <id>` | `renders/<id>/` |
| `build <id> [--no-voice] [--preview]` | 전부 |

렌더 속도는 CPU에서 초당 약 3.5프레임입니다 (20초 릴스 ≈ 3분).

## 기획서 쓰기

- [docs/SPEC.md](docs/SPEC.md): 작성 가이드 (출연자, 소품, 비트, 카메라, 동작, 텍스트, 효과음, 분할 화면, 연출 규칙)
- [docs/CATALOG.md](docs/CATALOG.md): 쓸 수 있는 이름 전체 (코드에서 자동 생성)

| 카탈로그 | 들어 있는 것 |
|---|---|
| 세트 5개 | 사무실 · 거실 · 주방 · 침실 · 스튜디오. 낮/저녁/밤 조명, 문, 마크 위치 |
| 소품 36종 | 문 · 냉장고 · 시계 · 휴대폰 · 택배 상자 · 캐리어 · 잼 병 … (상태 애니메이션 포함) |
| 캐릭터 | 룩 9개, 포즈 41개, 표정 29개, 제스처 23개 |
| 목소리 | 남녀 10개 |
| 카메라 | 샷 12종, 무브 8종. 가림 회피, 얼굴 방향 선택, 걷는 인물 추적 |
| 텍스트 | 스티커 15종, 텍스트 7종 (이름표 · 생각 구름 · 펀치 텍스트 · 배너 · 알림 · 메신저 · 카드) |
| 효과음 | 49종 + 바닥 재질별 발소리 4종 |
| 음악 | 8스타일 |

## Claude Code 통합

| 파일 | 하는 일 |
|---|---|
| [`.claude/skills/reel/SKILL.md`](../.claude/skills/reel/SKILL.md) | **reel 스킬**: 릴스 요청이 오면 기획 → 작성 → 목소리 → 미리보기 반복 → 빌드 → QA → 전달 순서와 작성 규칙·체크리스트를 Claude에게 줍니다 |
| [`.claude/agents/reel-reviewer.md`](../.claude/agents/reel-reviewer.md) | **reel-reviewer 서브에이전트**: 미리보기·컨택트 시트·QA·시간표를 보고, reel.json에 그대로 넣을 수정안을 비트·시간 단위로 돌려줍니다 (읽기 전용) |
| [`.claude/hooks/check-reel.sh`](../.claude/hooks/check-reel.sh) | **검증 훅** (PostToolUse · Write\|Edit): Claude가 `reels/*/reel.json`을 저장하는 순간 컴파일러가 검사합니다. 오류는 Claude에게 바로 돌려보내 고치게 하고(종료 코드 2), 경고는 참고로 전달합니다 |

## 구조

```
reels-factory/
├─ reels/<id>/reel.json        기획서 (사람/Claude가 쓰는 유일한 파일)
├─ src/
│  ├─ spec/schema.ts           reel.json 스키마 (zod)
│  ├─ engine/                  컴파일러 · 동작 굽기(bake) · 걸음(gait) · 카메라 · 소품 상태 · 카탈로그
│  ├─ character/               툰 캐릭터 리그 · 룩 · 포즈 · 표정 · 얼굴
│  ├─ world/                   세트 · 방 · 소품 모델 · 절차적 텍스처
│  ├─ overlay/                 자막 · 훅 · 이름표 · 스티커 · 생각 구름 · 알림 · 메신저 · 카드
│  ├─ Reel.tsx, Scene.tsx      Remotion 컴포지션 (Reel, Cover)
│  └─ fonts.ts
├─ scripts/
│  ├─ factory.ts               CLI
│  ├─ lib/remotion.ts          번들 · 렌더 · 스틸 (Node API)
│  └─ py/                      voice.py · audio.py · music.py · sfx.py · dsp.py · qa.py
├─ docs/                       SPEC.md · CATALOG.md
├─ public/fonts/               한글 글꼴 4종
└─ renders/<id>/               게시 파일
```

## 사용한 오픈소스

| 이름 | 쓰임 | 라이선스 |
|---|---|---|
| [Remotion](https://www.remotion.dev) 4 (`@remotion/three`, `media`, `fonts`, `renderer`, `bundler`) | 컴포지션 · 렌더 | Remotion License (개인·소규모 무료) |
| [three.js](https://threejs.org) + [React Three Fiber](https://r3f.docs.pmnd.rs) | 3D 장면 | MIT |
| [Supertonic](https://github.com/supertone-inc/supertonic) | 한국어 TTS (온디바이스) | MIT (코드) · OpenRAIL-M (모델) |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | 테이크 선택 · 단어 타이밍 · 발음 검수 | MIT |
| numpy · scipy · soundfile · pyloudnorm | 음악·효과음 합성, 믹스, 라우드니스 | BSD / MIT |
| zod | 스키마 검증 | MIT |
| FFmpeg | 마스터링 리미터 · 측정 · QA | LGPL/GPL |
| Black Han Sans · Jua · Do Hyeon · Nanum Pen Script (Google Fonts) | 자막 · 제목 글꼴 | SIL OFL |

배경음악과 효과음은 샘플 없이 전부 코드로 합성합니다. 세트·캐릭터·소품도 외부 3D 모델 없이 코드로 만듭니다.
