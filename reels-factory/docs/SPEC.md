# reel.json 작성 가이드

릴스 한 편 = `reels/<id>/reel.json` 파일 하나입니다. 이 파일에 **누가, 어디서, 무엇을 하고, 무슨 말을 하는지**만 쓰면 공장이 나머지를 자동으로 만듭니다.

자동으로 만들어지는 것:

- 목소리(TTS)
- 단어 단위 자막 타이밍
- 입 모양
- 걷기·앉기·집기 동작
- 카메라 위치
- 발소리·문소리
- 배경음악
- 볼륨 마스터링
- 커버 이미지
- QA

쓸 수 있는 이름(세트·소품·포즈·표정·효과음·음악…)은 전부 [CATALOG.md](CATALOG.md)에 있습니다.

```bash
npm run factory -- new my-reel --set office   # 템플릿 만들기
npm run factory -- check my-reel              # 검증 (오류·경고·힌트)
npm run factory -- voice my-reel              # 목소리 합성 + 타이밍 확정
npm run factory -- preview my-reel            # 비트별 스틸 → out/my-reel/preview.jpg
npm run factory -- build my-reel              # 끝까지: 사운드·렌더·커버·QA·게시 파일
```

---

## 1. 가장 작은 예

```json
{
  "id": "late-again",
  "title": "또 지각",
  "hook": { "text": "알람 5개 맞춘 사람의\n최후" },
  "set": { "preset": "bedroom", "time": "day" },
  "narrator": { "voice": "M2" },
  "music": { "style": "comedy-pizz" },
  "cast": {
    "me": { "look": "pajama", "voice": "M1", "name": "나", "at": "center" }
  },
  "beats": [
    { "shot": "wide", "say": { "who": "narrator", "text": "알람이 다섯 번 울렸다." } },
    { "shot": "close:me+crash", "do": [{ "who": "me", "face": "shock" }],
      "say": { "who": "me", "text": "지금 몇 시야?!" },
      "text": [{ "kind": "sticker", "on": "me", "icon": "!" }] },
    { "shot": "medium:me", "speed": 0, "fx": ["freeze"], "sfx": ["record-scratch"],
      "say": { "who": "narrator", "text": "그는 오늘도 지각이다." },
      "text": [{ "kind": "big", "text": "지각 확정", "at": 0.4 }] }
  ]
}
```

---

## 2. 맨 위 항목

| 항목 | 필수 | 설명 |
|---|---|---|
| `id` | ✓ | 영문 소문자·숫자·하이픈. 폴더 이름과 같게 |
| `title` | ✓ | 제목 (게시 파일 post.txt 첫 줄) |
| `hook` | 권장 | 첫 1~3초의 큰 제목. `{"text": "줄1\n줄2", "sub": "작은 글씨", "dur": 2.6}`. 마지막 줄이 노란색. 끝나면 상단 헤더로 줄어들어 계속 보임 |
| `set` | ✓ | 세트 하나 `{"preset": "office", "time": "evening"}` 또는 배열(분할 화면용, 아래 7절) |
| `cast` | ✓ | 출연자들 (3절) |
| `props` |  | 세트에 없는 소품 추가 (4절) |
| `narrator` |  | `{"voice": "M2", "speed": 1.0, "name": "내레이션"}` — `who: "narrator"`로 말함 |
| `music` |  | `{"style": "office-groove", "bpm": 104, "gain": 1.0, "seed": 7}` — seed를 바꾸면 같은 스타일의 다른 멜로디 |
| `captions` |  | `{"style": "karaoke" \| "box" \| "plain", "y": 1290}` — 자막 세로 위치(900~1500) |
| `split` |  | 분할 화면 라벨 `{"labels": ["J", "P"], "colors": ["#4a90d9", "#e85d75"]}` |
| `beats` | ✓ | 비트(컷) 목록 (5절) |
| `cover` |  | 커버 프레임 `{"beat": "punch", "at": 0.5, "title": "커버\n문구", "place": "bottom"}` (기본: hook 문구). `place`는 제목 위치 `top`(기본)·`middle`(분할 화면 기본)·`bottom` — 얼굴 반대쪽을 고르세요. 제목은 가장 긴 줄이 한 줄에 들어가게 자동으로 줄어듭니다 |
| `end` |  | `"hold"`(기본) · `"loop"`(처음과 이어지게, 음악 엔딩 없음) · `"black"`(검게 페이드) |
| `post` |  | `{"caption": "게시글", "hashtags": ["직장인", "공감"]}` |

---

## 3. 출연자 (`cast`)

```json
"cast": {
  "me":   { "look": "worker", "voice": "M1", "name": "김대리", "at": "desk-front", "sit": "chair" },
  "boss": { "look": "boss", "voice": "M4", "name": "부장님", "at": "door-out", "hidden": true },
  "mom":  { "look": { "base": "mom", "topColor": "#88c" }, "voice": "F4", "at": [0.5, -0.4], "facing": "me" }
}
```

| 항목 | 설명 |
|---|---|
| `look` | 룩 이름 또는 `{"base": "worker", ...바꿀 것}` |
| `voice` | `M1`~`M5`, `F1`~`F5` (대사가 있으면 필수) |
| `speed` | 말 빠르기 0.7~1.5 (기본 1.05) |
| `name` | 라벨·자막 화자 이름 |
| `color` | 이 사람 자막 강조색 |
| `at` | 시작 위치. 세트의 mark 이름(`"door"`), 소품 이름, 또는 `[x, z]` |
| `facing` | 각도(0 = 카메라 쪽) 또는 바라볼 대상 |
| `sit` | 앉은 채 시작할 의자/소파 소품. 여러 자리면 `"sofa#2"`처럼 자리 번호(1부터) |
| `pose`, `face` | 시작 포즈·표정 |
| `hidden` | 숨긴 채 시작 → 나중에 `{"who": "boss", "show": true}` |

**좌표계:** x는 오른쪽 +, z는 카메라 쪽(+)과 안쪽 벽(-)입니다. 세트 크기는 대략 5~6 m이고, 가운데가 `[0, 0]` 근처입니다. 각도 0은 기본 카메라를 향하는 방향이며, 각도가 +이면 그 인물의 왼쪽으로 돕니다. 대부분은 mark 이름만으로 충분합니다.

---

## 4. 소품 (`props`)

세트에 기본 가구(책상·소파·냉장고·문…)가 이미 있으니, 이야기에 필요한 것만 추가합니다.

```json
"props": {
  "bag":    { "type": "bag", "on": "desk", "offset": [0.45, 0, 0.1] },
  "phone":  { "type": "phone", "held": "me", "state": { "screen": "chat" } },
  "box":    { "type": "box", "at": "door", "text": "택배", "scale": 1.3 },
  "clock":  { "type": "wall-clock", "state": { "time": "17:59:50" } }
}
```

- `at`: 바닥 위치(mark·`[x,z]`·`[x,y,z]`)
- `on`: 다른 소품 위에 올림
- `offset`: 위치 미세 조정
- `rot`: 회전(도)
- `held`: 처음부터 손에 듦 (`"me"` 오른손, `"me.L"` 왼손)
- `state`: 상태 — 문 `open`, 시계 `time`, 휴대폰 `screen` 등 ([CATALOG](CATALOG.md) 소품 표 참고)
- `text`: 라벨/화면 글씨
- `hidden`: 숨긴 채 시작

세트 기본 가구의 id(`desk`, `chair`, `door`, `sofa`, `fridge`…)를 그대로 다른 곳에서 가리킬 수 있습니다. 같은 id로 `props`에 다시 쓰면 덮어씁니다. `at`까지 쓰면 그 자리로 옮겨지고, 그 의자에 `sit`한 출연자도 옮긴 의자에 앉습니다 (예: 식탁 의자를 카메라를 보게 돌려 놓기 `"chair": {"type": "chair", "at": [0.15, -0.8], "rot": 0}`).

윗면이 없는 소품(소파 등)에는 `on`으로 물건을 올릴 수 없습니다. 근처 바닥에 `at` + `offset`으로 두세요.

---

## 5. 비트 (`beats`) — 컷 단위로 생각하기

비트 하나는 카메라 한 컷(또는 한 순간)입니다. **길이는 자동으로 정해집니다:** 대사·동작·텍스트·카드 중 가장 긴 것에 맞춥니다. 대사가 있으면 대사 끝 + 0.35초, 아무것도 없으면 1.6초입니다. 직접 정하려면 `"dur": 2.5`를 씁니다.

```json
{
  "id": "boss-enters",
  "shot": "two:me,boss",
  "cut": "whip",
  "say": { "who": "boss", "text": "잠깐 얘기 좀 할까?" },
  "do": [
    { "who": "boss", "show": true },
    { "prop": "door", "set": { "open": 1 }, "dur": 0.6 },
    { "who": "boss", "at": 0.5, "walk": "door" },
    { "who": "me", "at": 1.2, "face": "shock", "look": "boss" }
  ],
  "text": [{ "kind": "thought", "on": "me", "text": "안 돼...", "at": 1.4 }],
  "sfx": ["door-open", "gulp@1.6"],
  "music": "tense"
}
```

### 5-1. 카메라 `shot`

문자열 하나로 씁니다. 형식은 `"종류:대상+무브"`입니다.

| 예 | 뜻 |
|---|---|
| `"wide"` | 세트 전체 (설정 샷) |
| `"full:me"`, `"medium:me"`, `"close:me"`, `"xclose:me"` | 전신 / 허리 위 / 얼굴+어깨 / 얼굴 꽉 |
| `"two:me,boss"` | 두 사람 |
| `"ots:boss,me"` | boss 어깨 너머로 me |
| `"insert:clock+push"` | 소품 클로즈업 + 천천히 다가가기 |
| `"low:boss"`, `"top:me"`, `"pov:me"` | 올려다보기 / 내려다보기 / me의 시점 |
| `"close:me+crash"` | 순간 줌인 (충격) |

무브는 `push`, `pull`, `crash`, `orbit`, `shake`, `drift`, `rise` 중 하나를 붙입니다. 세밀하게 정하려면 객체로 씁니다: `{"type": "close", "on": "me", "angle": 30, "dist": 1.2, "dutch": 8}`.

| 객체 항목 | 뜻 |
|---|---|
| `angle` | 인물 정면 기준 각도(+ = 인물의 왼쪽). **정하면 자동 각도 찾기가 꺼집니다.** `two`에서는 두 사람을 잇는 선의 수직 방향 기준 — 기본 48°(세로 화면이라 비스듬히 겹쳐 찍음), `30`/`-30`이면 한쪽 얼굴이 더 잘 보입니다 |
| `dist`, `height`, `fov` | 거리 배율, 높이(m), 화각(도) |
| `move` | 위 무브 이름 |
| `{"type": "fixed", "pos": [x,y,z], "target": [x,y,z], "fov": 44}` | 고정 카메라. 상자 속처럼 자동 카메라가 시선을 못 찾는 곳(벽에 가린다고 판단)에 쓰세요 — 예: 열린 상자 위에서 내려다보기 |

`shot`을 생략하면 앞 비트의 카메라가 이어집니다 (같은 컷 안에서 대사가 이어질 때).

카메라는 자동으로 다음을 처리합니다.

- 벽이나 가구, 다른 사람 머리에 가리지 않는 각도를 찾습니다 (얼굴 가장자리까지 확인).
- 인물 얼굴이 보이는 쪽을 고릅니다 (얼굴이 향하는 쪽 — 다른 곳을 보는 `look`도 반영됩니다).
- 걸어가는 인물은 패닝으로 따라갑니다.

### 5-2. 전환 `cut`

`cut`(기본), `whip`(휙 — 자동 효과음), `flash`(하얀 번쩍), `fade`(검은 디졸브), `zoom`(줌 컷).

### 5-3. 속도 `speed`

1은 보통, 0.3은 슬로모션, 1.5는 빨리 감기(대사 없는 이동 장면을 줄일 때, 최대 2), **0은 정지 화면(freeze)**입니다. 정지 화면에서는 장면이 멈추지만 내레이션·텍스트·효과음은 흐릅니다. 음악은 자동으로 멈췄다가 다음 비트에서 다시 시작합니다. `"fx": ["freeze"]`를 함께 쓰면 테두리와 정지 아이콘이 나옵니다. 반전 펀치라인에 쓰세요.

### 5-4. 대사 `say`

하나는 객체, 여러 개는 배열로 씁니다.

```json
"say": [
  { "who": "mom", "text": "잠깐 이리 와 봐." },
  { "who": "me", "text": "왜, 왜요?", "speed": 1.2 },
  { "who": "narrator", "text": "십 년 경력의 아들은 안다.", "show": "10년 경력의 아들은 안다." }
]
```

- 대사는 앞 대사 끝 + 0.12초에 이어서 나옵니다. `"at": 1.5`(비트 시작 기준 초)로 직접 정할 수도 있습니다.
- `text`는 **읽을 문장**, `show`는 **자막에 보일 문장**입니다. 숫자·영어·기호는 소리 나는 대로 `text`에 쓰고, 보기 좋은 표기는 `show`에 쓰세요 (예: `"text": "오 분만 더"`, `"show": "5분만 더"`). 단순한 숫자(`1분`)는 그대로 둬도 대체로 잘 읽습니다.
- 자막은 한 줄 11자 정도로 자동 줄바꿈하고, 두 줄은 길이가 비슷하게 나눕니다 (쉼표·문장 끝에서 끊기 우선 — 마지막 한 글자만 둘째 줄로 떨어지지 않음). 34자가 넘으면 경고가 나오니 대사를 나누세요.
- `"caption": false`로 쓰면 자막 없이 소리만 납니다.
- 말하는 인물은 입이 자동으로 움직이고, 듣는 사람은 말하는 사람을 봅니다. 뒤에서 부르는데 돌아보면 안 되는 장면이면 시선을 직접 정하세요 (`{"who": "me", "look": "phone"}`). 직접 정한 시선은 `"look": "auto"` 전까지 유지됩니다.

### 5-5. 동작 `do`

`at`은 비트 시작부터 센 초입니다. `who`는 동작할 출연자, `prop`은 상태를 바꿀 소품입니다.

| 동작 | 예 | 설명 |
|---|---|---|
| 표정 | `{"who": "me", "face": "shock"}` | 표정 이름은 CATALOG |
| 포즈 | `{"who": "me", "pose": "arms-crossed", "fade": 0.4}` | 포즈 이름은 CATALOG |
| 시선 | `{"who": "me", "look": "boss"}` / `"camera"` / `"clock"` / `"auto"` | `"eyes": "boss"`는 곁눈질 |
| 이동 | `{"who": "me", "walk": "door"}` / `run` / `sneak` | 경유지 배열 가능, `"face_to": "boss"` |
| 앉기/서기 | `{"who": "me", "sit": "sofa"}` / `{"who": "me", "stand": true}` | 의자까지 걸어가서 앉음 |
| 집기 | `{"who": "me", "grab": "phone"}` | 손이 닿는 곳까지 자동으로 걸어감 |
| 놓기 | `{"who": "me", "put": {"prop": "phone", "on": "table"}}` / `"drop": "phone"` |  |
| 던지기 | `{"who": "me", "throw": {"prop": "pillow", "to": "boss"}}` |  |
| 건네기 | `{"who": "mom", "give": {"prop": "jar", "to": "me"}}` |  |
| 뻗기 | `{"who": "me", "reach": {"to": "door", "hand": "R"}}` |  |
| 제스처 | `{"who": "me", "gesture": "panic", "dur": 1.5}` | 포즈 위에 겹쳐짐 |
| 점프 | `{"who": "me", "jump": 0.4}` |  |
| 등장/퇴장 | `{"who": "boss", "show": true}` | 소품도 가능 |
| 소품 상태 | `{"prop": "door", "set": {"open": 1}, "dur": 0.6}` | 문·냉장고·병뚜껑·상자·시계·휴대폰 화면… |
| 소품 이동 | `{"prop": "box", "move": "center", "dur": 0.5}` |  |

**자연스러운 동작 팁**

- 동작은 `at` 순서로 처리됩니다 (같은 `at`이면 쓴 순서). 그래서 `throw`를 `grab`보다 이른 `at`에 쓰면 "들고 있지 않습니다" 오류가 납니다.
- 들고 떠날 물건은 **먼저 집고(grab) 그다음 걷게(walk)** 하세요. grab을 walk보다 위에 쓰거나 walk의 `at`을 0.3초쯤 늦추세요.
- 앉은 채 집을 수 있는 건 0.85 m 안의 물건뿐입니다. 더 멀면 일어나서 걸어갑니다 — 앉아 있어야 하는 장면이면 소품을 가까이 두세요.
- `give`(건네기)는 두 사람이 1.25 m보다 멀면 건네는 사람이 다가갑니다. 0.9~1.1 m 떨어져 서면 두 사람 샷에서 머리가 겹치지 않습니다.
- 카메라 쪽에서 상대에게 다가가면 두 사람이 앞뒤로 겹쳐 한쪽이 가립니다. **나란히(x축 방향으로) 서게** 다가가세요.
- 두 사람이 같은 곳으로 걸어가면 서로 겹치지 않게 앞에서 멈춥니다 (참고 메시지가 나옵니다).
- 방을 가로지르는 이동은 `full`/`wide` 샷에서 보여 주세요. `close`/`medium`에서 2 m 넘게 움직이면 경고가 나옵니다.

### 5-6. 화면 텍스트 `text`

| kind | 예 | 용도 |
|---|---|---|
| `label` | `{"kind": "label", "on": "me", "text": "김대리", "sub": "3년차"}` | 인물 소개 이름표 |
| `sticker` | `{"kind": "sticker", "on": "me", "icon": "sweat"}` | 머리 옆 만화 기호 (`!` `?` `anger` `sweat` `heart`…) |
| `thought` | `{"kind": "thought", "on": "me", "text": "안 돼..."}` | 생각 구름 |
| `big` | `{"kind": "big", "text": "퇴근 실패", "at": 0.3, "y": 0.6, "size": 1.2}` | 큰 펀치 텍스트. `y`는 세로 위치(0 = 세이프존 위, 1 = 아래, 기본 0.42), `size`는 배율(1 = 150 px). 펀치 컷에서는 얼굴 대신 가슴 쪽(`y` 0.55~0.65)에 두세요. 세이프존을 벗어나거나 너무 넓으면 경고 |
| `banner` | `{"kind": "banner", "text": "3시간 후"}` | 띠 배너 |
| `notify` | `{"kind": "notify", "from": "택배", "text": "문 앞에 놓았습니다"}` | 휴대폰 알림 카드 |
| `chat` | `{"kind": "chat", "from": "엄마", "text": "어디야", "side": "left"}` | 메신저 말풍선 (최대 4개 쌓임) |

공통 항목은 `at`(시작 초)과 `dur`(기본: 비트 끝까지)입니다. 분할 화면에서는 `"pane": "top"|"bottom"`을 씁니다. 팝 효과음은 자동으로 들어갑니다.

**이모지는 폰트에 없습니다.** 감정 기호가 필요하면 `sticker`를 쓰세요. 검증이 경고해 줍니다.

### 5-7. 효과음 `sfx`, 음악 큐 `music`, 카드 `card`, 화면 효과 `fx`

- `"sfx": ["door-knock", "gulp@1.2", {"name": "hit", "at": 0.5, "gain": 1.2}]`
  - 발소리·문·냉장고·앉기·집기·스티커 팝은 자동으로 들어가므로 쓸 필요 없습니다.
- `"music"` 큐 종류:
  - `"stop"` 뚝
  - `"resume"` 다시
  - `"hit"` 강조
  - `"drop"` 잔잔하게
  - `"tense"` 긴장
- `"card"` 종류:
  - `{"text": "17:59", "style": "time"}` 시계 알약
  - `{"text": "다음 날", "style": "black"}` 검은 전체 화면
  - `{"text": "제목", "style": "title"}`
- `"fx"`: `flash`, `shake`, `freeze`, `zoom-punch`, `speedlines`(집중선), `vignette`, `gray`(흑백 회상), `spotlight`

---

## 6. 릴스 연출 규칙 (검증이 잡아 주는 것 + 경험칙)

1. **첫 1초에 훅.** `hook` 문구는 결과나 갈등을 먼저 말합니다 ("퇴근 1분 전 직장인의 뇌"). 첫 비트도 바로 상황으로 들어갑니다.
2. **15~35초.** 7초 미만이나 45초 초과는 경고가 나옵니다.
3. **2~4초마다 컷.** 한 컷이 6.5초를 넘으면 경고가 나옵니다. 같은 장소라도 wide → medium → close로 바꿔 주세요.
4. **대사는 짧게.** 한 대사는 한 호흡(≤ 34자)으로 씁니다. 내레이션은 상황 설명, 캐릭터는 반응 위주로 씁니다.
5. **반전은 정지 화면 + 내레이션 + big 텍스트 + `record-scratch`.** 가장 확실한 릴스 문법입니다.
6. **세이프존.**
   - 위쪽 230 px와 아래쪽 420 px, 오른쪽 아이콘 줄에는 앱 UI가 덮입니다.
   - 자막·텍스트·말풍선은 자동으로 이 안쪽에 배치됩니다.
   - `captions.y`를 바꾸더라도 1500을 넘기지 마세요.
7. **문간 대치 장면.** 문 앞에 선 인물을 방 안에서 정면으로 찍기는 어렵습니다. `ots:boss,me`(boss 어깨 너머로 me)를 쓰거나, 인물이 방 안쪽을 보게 배치하세요.
8. **커버.** 얼굴이 크게 나온 표정 순간(충격·설렘)을 고르고 `place`로 제목을 얼굴 반대쪽에 두세요. 물건이 얼굴을 가린 순간은 피하세요.
9. **끝.**
   - 다시 보기를 노리면 `"end": "loop"`를 쓰고 첫 장면과 이어지게 만드세요.
   - 마무리 멘트가 있으면 `"hold"`(기본)를 씁니다.
   - 시간 경과로 끝내려면 `"black"`을 씁니다.

---

## 7. 분할 화면 (비교 릴스)

`set`을 배열로 두 개 쓰면 세트가 나란히 놓입니다. 각 세트의 mark와 가구에는 `id.`가 붙습니다 (`j.sofa`, `p.door`). 비트의 `shot`을 **두 개짜리 배열**로 쓰면 위아래로 분할됩니다.

```json
"set": [
  { "id": "j", "preset": "living", "time": "night" },
  { "id": "p", "preset": "living", "time": "night", "wall": "#e9dcef" }
],
"split": { "labels": ["J의 여행 전날", "P의 여행 전날"], "colors": ["#3d7bd9", "#e0567a"] },
"cast": {
  "jj": { "look": "worker", "at": "j.center", "voice": "M3", "name": "J" },
  "pp": { "look": { "base": "worker", "top": "hoodie" }, "at": "p.center", "voice": "M1", "name": "P" }
},
"beats": [
  { "shot": ["medium:jj", "medium:pp"], "say": [{ "who": "jj", "text": "체크리스트 3번 확인 완료." }] }
]
```

- 분할 화면에서는 자막·훅·채팅이 두 화면의 경계(y = 960)에 놓여 아래 인물의 얼굴을 가리지 않습니다. 위 화면 인물은 라벨 아래로 조금 내려 잡힙니다.
- 훅이 경계 자리를 쓰는 동안에는 자막이 뜨지 않습니다. 첫 대사는 `hook.dur` + 0.1초 뒤에 시작하세요 (검증이 경고합니다).
- 커버 제목은 기본으로 경계(가운데)에 놓입니다.

---

## 8. 제작 흐름과 결과물

| 단계 | 명령 | 결과 |
|---|---|---|
| 검증 | `check` | 오류(빨강)는 꼭 고쳐야 하고, 경고(노랑)는 권장, 참고(회색)는 자동으로 처리한 내용 |
| 목소리 | `voice` | 대사마다 3테이크를 합성하고 Whisper가 가장 정확한 테이크를 고름. `.cache/voice`에 캐시되어 같은 대사는 다시 만들지 않음 |
| 타임라인 | `plan` | `public/reels/<id>/timeline.json` (목소리 길이가 반영된 절대 시간표) |
| 미리보기 | `preview` | 비트마다 스틸 → `out/<id>/preview.jpg` (카메라·구도 확인) |
| 사운드 | `audio` | 음악·효과음·목소리 믹스 → -14 LUFS / -1.5 dBTP |
| 렌더 | `render` | `out/<id>/<id>.mp4` 1080×1920 30fps H.264 |
| 커버 | `cover` | `out/<id>/cover.png` (4:5 그리드 크롭 안에 제목) |
| QA | `qa` | 규격·라우드니스·발음 인식·싱크·검은 화면 → `out/<id>/qa.json`, 컨택트 시트 |
| 게시 | `publish` | `renders/<id>/` 에 mp4 · cover.jpg · srt · post.txt |

`build`는 위 단계를 순서대로 모두 실행합니다. `batch`는 `reels/` 안의 모든 릴스를 차례로 만듭니다.
