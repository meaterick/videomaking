# 카탈로그 (자동 생성)

`npm run factory -- catalog`가 코드에서 만듭니다 — 직접 고치지 마세요.
reel.json에 쓸 수 있는 이름 전체 목록입니다. 작성법은 [SPEC.md](SPEC.md).

## 세트 (set.preset)

### `office` — 사무실: 주인공 책상(모니터·키보드·머그·서류) + 바퀴 의자, 왼쪽 벽 시계, 오른쪽 출입문, 뒤쪽 창문과 동료 책상
- 바닥: carpet · 창밖: city
- 자리(mark): `center` 사무실 가운데 · `desk-front` 책상 앞 (앉은 사람과 마주 봄) · `aisle` 책상 옆 통로 · `door` 문 안쪽 (방 안을 봄) · `door-out` 문 밖 (복도)
- 가구(prop id): `desk`(desk), `chair`(office-chair), `monitor`(monitor), `keyboard`(keyboard), `mug`(mug), `papers`(papers), `bag`(bag), `clock`(wall-clock), `whiteboard`(whiteboard), `desk2`(desk), `monitor2`(monitor), `desk3`(desk), `monitor3`(monitor), `partition`(partition), `plant`(plant), `plant2`(plant)
- 문(prop id): `door` — 열기 `{"prop": "door", "set": {"open": 1}}`

### `living` — 거실: 뒤쪽 벽 3인용 소파(정면을 봄) + 테이블 + 러그, 앞쪽(카메라 뒤) TV, 오른쪽 현관문, 왼쪽 창문
- 바닥: wood · 창밖: garden
- 자리(mark): `center` 거실 가운데 · `front` TV 쪽에서 소파를 봄 · `door` 현관문 안쪽 · `door-out` 현관문 밖 · `window` 창가
- 가구(prop id): `sofa`(sofa), `table`(coffee-table), `rug`(rug), `tv`(tv), `lamp`(floor-lamp), `plant`(plant), `shelf`(shelf), `frame`(frame), `frame2`(frame)
- 문(prop id): `door` — 열기 `{"prop": "door", "set": {"open": 1}}`

### `kitchen` — 주방: 뒤쪽 벽 조리대(싱크대·상부장) + 창문, 오른쪽 냉장고, 가운데 식탁과 의자 2개, 왼쪽 벽 통로(거실로 이어짐)
- 바닥: tile · 창밖: garden
- 자리(mark): `center` 주방 가운데 · `counter` 조리대 앞 (조리대를 봄) · `sink` 싱크대 앞 · `fridge-front` 냉장고 앞 · `doorway` 통로 안쪽 · `doorway-out` 통로 밖 (거실 쪽)
- 가구(prop id): `counter`(counter), `fridge`(fridge), `table`(dining-table), `chair`(chair), `chair2`(chair), `jar`(jar), `plates`(plates)
- 문 없는 통로: `doorway` (mark `doorway`·`doorway-out`로 드나듦)

### `bedroom` — 침실: 침대(가장자리에 앉기 가능) + 협탁, 뒤쪽 창문, 오른쪽 문
- 바닥: wood · 창밖: garden
- 자리(mark): `center` · `door` · `door-out`
- 가구(prop id): `bed`(bed), `nightstand`(nightstand), `clock`(digital-clock), `rug`(rug), `plant`(plant)
- 문(prop id): `door` — 열기 `{"prop": "door", "set": {"open": 1}}`

### `studio` — 스튜디오: 벽 없는 단색 배경 (유형별 비교, 설명형 릴스용)
- 바닥: studio · 창밖: none
- 자리(mark): `center` · `left` · `right` · `back`
- 가구(prop id): 없음

## 소품 종류 (props.<id>.type)

| type | 설명 |
|---|---|
| `desk` | 사무용 책상 (서랍 포함) (위에 놓기) |
| `office-chair` | 바퀴 달린 사무용 의자 (앉기 가능) (앉기) |
| `monitor` | 모니터 (state.screen: work\|off\|game\|text, text: 화면 문구) — 상태: screen="work", glow=1 |
| `keyboard` | 키보드 |
| `mug` | 머그컵 (잡기 가능) (들기) |
| `wall-clock` | 벽시계 (state.time: "17:59:30", run: true, rate: 시간 배속) — 벽에 걸림 — 상태: time="10:10:00", run=true, rate=1 (벽걸이) |
| `digital-clock` | 탁상 디지털 시계 (state.time) — 상태: time="07:00", run=true, rate=1 |
| `bag` | 백팩 (잡기 가능: 한 손) (들기) |
| `papers` | 서류 더미 |
| `plant` | 화분 |
| `partition` | 사무실 칸막이 |
| `whiteboard` | 화이트보드 (text: 적힌 글씨) — 벽에 걸림 (벽걸이) |
| `door` | 여닫이 문 (state.open: 0~1) — 세트에 기본 포함 — 상태: open=0 |
| `sofa` | 3인용 소파 (앉기 가능: 왼/가운데/오른쪽 자리) (앉기) |
| `coffee-table` | 거실 테이블 (위에 놓기) |
| `tv` | TV (state.screen: off\|show\|game\|news) — 상태: screen="show", glow=1 |
| `rug` | 러그 |
| `floor-lamp` | 스탠드 조명 |
| `shelf` | 책장 |
| `frame` | 액자 (text: 그림 대신 글씨, color) — 벽에 걸림 (벽걸이) |
| `bed` | 침대 (가장자리에 앉기 가능) (앉기·위에 놓기) |
| `nightstand` | 협탁 (위에 놓기) |
| `counter` | 주방 조리대 (싱크대 + 상부장, 길이 3.2m) (위에 놓기) |
| `fridge` | 냉장고 (state.open: 0~1) — 상태: open=0 |
| `dining-table` | 식탁 (위에 놓기) |
| `chair` | 식탁 의자 (앉기 가능) (앉기) |
| `jar` | 잼 병 (state.lid: 0 닫힘 ~ 1 뚜껑 열림, 잡기 가능) — 상태: lid=0 (들기) |
| `plates` | 설거지할 그릇 더미 |
| `phone` | 휴대폰 (state.screen: off\|home\|feed\|notify\|chat\|video\|call, text: 화면 문구) — 잡기 가능 — 상태: screen="feed" (들기) |
| `box` | 택배 상자 (state.open: 0~1, text: 송장 문구, scale로 크기) — 두 손으로 들기 — 상태: open=0 (들기) |
| `tiny-item` | 아주 작은 물건 (기대 vs 현실용 손톱만 한 상자) (들기) |
| `suitcase` | 여행 캐리어 (state.open: 0~1 펼침, full: 0~1 짐 양) — 상태: open=0, full=1 (들기) |
| `clothes` | 옷 더미 (throw로 던지기 가능) (들기) |
| `clipboard` | 체크리스트 클립보드 (text: 목록, 잡기 가능) (들기) |
| `passport` | 여권 (들기) |
| `sign` | 팻말 (text: 문구, 잡기 가능) (들기) |

## 캐릭터 룩 (cast.<id>.look)

| look | 설명 |
|---|---|
| `dad` | 잠옷 아저씨 (대머리 바코드 머리, 콧수염, 파란 줄무늬 잠옷, 맨발) — 이전 작품의 주인공 |
| `worker` | 평범한 직장인 (단정한 머리, 흰 셔츠, 남색 넥타이, 사원증, 구두) |
| `boss` | 부장님 (대머리 + 옆머리, 안경, 콧수염, 정장, 빨간 넥타이) |
| `mom` | 엄마 (올림머리, 분홍 카디건, 앞치마, 슬리퍼) |
| `son` | 20대 아들 (부스스한 머리, 초록 후드티, 반바지, 양말) |
| `planner` | 계획형 J (가르마 머리, 안경, 하늘색 체크 셔츠, 면바지) |
| `freestyle` | 즉흥형 P (까치집 머리, 주황 반팔티, 반바지, 맨발) |
| `daughter` | 20대 딸 (단발, 노란 맨투맨, 청바지) |
| `grandma` | 할머니 (뽀글 파마 흰머리, 꽃무늬 조끼 느낌, 몸빼 바지) |

룩은 `{"base": "worker", "top": "hoodie", "topColor": "#4a7"}`처럼 일부만 바꿀 수 있습니다.

## 목소리 (voice)

| voice | 설명 |
|---|---|
| `M1` | 남성 1 — 젊고 밝음 |
| `M2` | 남성 2 — 차분한 중저음 (내레이터 추천) |
| `M3` | 남성 3 — 또렷한 청년 |
| `M4` | 남성 4 — 굵고 묵직함 (부장님) |
| `M5` | 남성 5 — 다큐 내레이터 톤 |
| `F1` | 여성 1 — 밝고 경쾌함 |
| `F2` | 여성 2 — 부드러움 |
| `F3` | 여성 3 — 또렷함 (아나운서) |
| `F4` | 여성 4 — 따뜻함 (엄마) |
| `F5` | 여성 5 — 차분함 |

## 포즈 (pose)

| pose | 설명 |
|---|---|
| `idle` | 편하게 서 있기 (기본) |
| `straight` | 차렷, 꼿꼿이 |
| `proud` | 허리에 손 (당당) |
| `arms-crossed` | 팔짱 |
| `shrug` | 어깨 으쓱 (몰라~) |
| `facepalm` | 이마 짚기 (하...) |
| `think` | 턱 괴고 고민 |
| `point` | 앞을 가리키기 |
| `point-up` | 위를 가리키기 (아이디어!) |
| `point-self` | 나? (자기 가리키기) |
| `wave` | 손 흔들기 (gesture wave와 함께) |
| `cheer` | 만세 |
| `fist-pump` | 주먹 불끈 (아싸!) |
| `flex` | 알통 자랑 |
| `stop` | 잠깐! (손바닥 앞으로) |
| `hands-cheeks` | 양손으로 볼 감싸기 (나홀로 집에 충격) |
| `scream` | 비명 (팔 벌리고 몸 젖힘) |
| `cover-mouth` | 입 막기 (헉) |
| `plead` | 두 손 모아 애원 |
| `hold-phone` | 휴대폰 보기 (오른손, grab phone과 함께) |
| `phone-ear` | 전화 받기 (오른손을 귀에) |
| `carry` | 두 손으로 상자 들기 |
| `sneak` | 살금살금 (몸 웅크리고 손 앞으로) |
| `run` | 달리기 상체 (walk speed run과 함께 자동 적용됨) |
| `slump` | 축 처짐 (좌절) |
| `flinch` | 움찔 (뒤로 젖힘) |
| `peek` | 빼꼼 (몸 기울여 엿보기) |
| `bow` | 꾸벅 인사 |
| `reach` | 두 손 뻗기 |
| `offer` | 한 손으로 내밀기 (grab한 물건 건네기) |
| `hand-raise` | 손 들기 (저요!) |
| `shh` | 쉿! (검지를 입에) |
| `head-scratch` | 머리 긁적 (민망) |
| `hands-up` | 두 손 들기 (항복 / 패닉) |
| `stretch` | 기지개 |
| `thumbs-up` | 엄지 척 |
| `peace` | 브이 (V) |
| `type` | 타자 치기 (책상 앞, gesture type과 함께) |
| `sit-relaxed` | 앉아서 손은 허벅지 위 |
| `sit-slouch` | 앉아서 늘어짐 |
| `sit-phone` | 앉아서 휴대폰 보기 |

## 표정 (face)

| face | 설명 |
|---|---|
| `neutral` | 무표정 |
| `happy` | 기분 좋은 미소 |
| `joy` | 눈웃음 + 활짝 (기쁨) |
| `laugh` | 박장대소 |
| `grin` | 능글맞은 이빨 웃음 |
| `smug` | 의기양양, 썩소 |
| `excited` | 초롱초롱 신남 |
| `dreamy` | 황홀, 기대감 (반짝이는 눈) |
| `love` | 하트 눈 |
| `proud` | 뿌듯 |
| `relief` | 안도 (눈 감고 미소) |
| `shock` | 충격 (눈 왕방울, 입 O) |
| `scared` | 겁먹음 |
| `panic` | 패닉 (비명) |
| `nervous` | 초조, 식은땀 |
| `sad` | 시무룩 |
| `cry` | 오열 (눈물 줄줄) |
| `angry` | 버럭 |
| `annoyed` | 짜증, 못마땅 |
| `tired` | 피곤, 영혼 없음 |
| `sleepy` | 꾸벅꾸벅 졸림 |
| `bored` | 심심, 무관심 |
| `confused` | 갸우뚱 |
| `suspicious` | 의심 (실눈) |
| `focused` | 집중 |
| `determined` | 결연 (불타는 눈빛) |
| `embarrassed` | 민망, 부끄 |
| `dead` | 멘탈 붕괴 (X 눈) |
| `disgust` | 질색 |

## 제스처 (gesture)

| gesture | 설명 |
|---|---|
| `nod` | 끄덕끄덕 (2번) · 기본 0.9초 |
| `shake` | 도리도리 (아니야) · 기본 1초 |
| `tremble` | 부들부들 떨기 · 기본 1.5초 |
| `laugh` | 어깨 들썩이며 웃기 · 기본 1.6초 |
| `sob` | 흐느끼기 (어깨 들썩) · 기본 1.8초 |
| `wave` | 손 흔들기 (wave 포즈와 함께) · 기본 1.4초 |
| `type` | 타자 치기 (type 포즈와 함께) · 기본 2초 |
| `scroll` | 휴대폰 스크롤 (엄지) · 기본 2초 |
| `clap` | 박수 · 기본 1.2초 |
| `chew` | 우물우물 먹기 · 기본 1.6초 |
| `bounce` | 신나서 들썩들썩 (춤) · 기본 1.6초 |
| `panic` | 허둥지둥 (팔 휘적) · 기본 1.4초 |
| `look-around` | 두리번두리번 · 기본 1.6초 |
| `sigh` | 한숨 (어깨 올렸다 축) · 기본 1.2초 |
| `shiver` | 덜덜 (추위/공포) · 기본 1.4초 |
| `head-tilt` | 고개 갸웃 · 기본 0.8초 |
| `double-take` | 다시 보기 (고개 휙 돌렸다 다시) · 기본 0.9초 |
| `strain` | 용쓰기 (힘주며 부들) · 기본 1.4초 |
| `twist` | 손목 비틀기 (병뚜껑 따기) · 기본 0.8초 |
| `throw` | 던지는 팔 동작 · 기본 0.6초 |
| `stomp` | 발 동동 (발 구르기) · 기본 1초 |
| `shrug` | 어깨 으쓱 (짧게) · 기본 0.8초 |
| `breathe` | 숨 몰아쉬기 (헉헉) · 기본 1.6초 |

## 카메라 샷 (shot)

| type | 설명 |
|---|---|
| `wide` | 세트 전체 설정 샷 (on 없이) 또는 인물을 멀리서 |
| `full` | 인물 전신 |
| `medium` | 인물 허리 위 (대화 기본) |
| `close` | 인물 얼굴+어깨 (반응) |
| `xclose` | 얼굴 꽉 차게 (눈빛, 충격) |
| `two` | 두 인물 함께 (on: "a,b") |
| `ots` | a 어깨 너머로 b 보기 (on: "a,b") |
| `insert` | 소품 클로즈업 (on: 소품) |
| `top` | 위에서 내려다보기 |
| `low` | 아래에서 올려다보기 (위압감) |
| `pov` | 인물 시점 (그 인물의 시선 대상) |
| `fixed` | pos/target 직접 지정 |

## 카메라 무브 (shot의 +move)

| move | 설명 |
|---|---|
| `none` | 고정 (기본: 아주 약한 핸드헬드) |
| `push` | 천천히 다가가기 |
| `pull` | 천천히 멀어지기 |
| `crash` | 순간 확 줌인 (충격) |
| `orbit` | 인물 주위를 살짝 돌기 |
| `shake` | 카메라 흔들림 |
| `drift` | 옆으로 천천히 흐름 |
| `rise` | 아래에서 위로 상승 |

## 스티커 (text.kind = sticker, icon)

| icon | 설명 |
|---|---|
| `!` | 느낌표 (깜짝) |
| `?` | 물음표 (의아) |
| `!?` | 느낌표+물음표 |
| `anger` | 빡침 💢 |
| `sweat` | 땀방울 💦 |
| `sparkle` | 반짝 ✨ |
| `heart` | 하트 ❤ |
| `zzz` | 졸음 Zzz |
| `bulb` | 전구 💡 (아이디어) |
| `shock` | 충격선 (번개) |
| `music` | 음표 ♪ |
| `dots` | ... (말잇못) |
| `steam` | 콧김 (씩씩) |
| `tear` | 눈물 한 방울 |
| `skull` | 영혼 탈출 👻 |

## 효과음 (sfx)

| sfx | 설명 |
|---|---|
| `pop` | 뽁 (스티커·등장) |
| `pop-soft` | 작은 뽁 |
| `ding` | 띵! (깨달음·정답) |
| `ding-dong` | 초인종 띵동 |
| `notify` | 휴대폰 알림음 |
| `msg` | 메시지 도착 톡 |
| `vibrate` | 진동 지잉 |
| `whoosh` | 휙 (빠른 움직임·전환) |
| `swoosh` | 슉 (카드·자막 전환) |
| `hit` | 쿵! (강조 임팩트) |
| `boom` | 둥 (밈 스타일 묵직한 한 방) |
| `record-scratch` | 레코드 긁힘 (정지 화면) |
| `sad-trombone` | 빠밤바밤~ (실패) |
| `boing` | 띠용 |
| `slip` | 미끄덩 |
| `thud` | 털썩/쿵 (떨어짐) |
| `door-open` | 문 열림 (끼익) |
| `door-close` | 문 닫힘 (쾅) |
| `door-knock` | 똑똑 |
| `box-open` | 상자 테이프 뜯기 |
| `jar-pop` | 병뚜껑 뻥 |
| `zip` | 지퍼 |
| `seal-pop` | 냉장고 문 열림 |
| `door-thump` | 냉장고 문 닫힘 |
| `clock-tick` | 째깍 (한 번) |
| `clock-ticking` | 째깍째깍 (1.5초) |
| `clock-ding` | 땡! (정각) |
| `heartbeat` | 두근두근 |
| `gulp` | 꿀꺽 (긴장) |
| `sparkle` | 반짝 ✨ |
| `crash-zoom` | 휙 줌인 |
| `tape-stop` | 음악 늘어지며 멈춤 |
| `rumble` | 우르르 (흔들림) |
| `typing` | 타자 소리 (1.5초) |
| `chair-squeak` | 의자 삐걱 |
| `cloth` | 옷 스침 (앉기/일어서기) |
| `grab` | 물건 집는 소리 |
| `land` | 착지 |
| `step` | 발소리 (자동: 바닥 재질에 맞춤) |
| `cheer` | 와~ (환호) |
| `aww` | 아이고~ (탄식) |
| `laugh` | 관객 웃음 |
| `bell` | 학교 종 / 퇴근 종 |
| `cash` | 돈 소리 (찰칭) |
| `camera` | 카메라 셔터 |
| `wind` | 썰렁한 바람 (휑~) |
| `crow` | 까악 (정적) |
| `spotlight` | 조명 탁 |
| `dramatic` | 두둥! (극적) |

발소리(`step-wood`·`step-tile`·`step-carpet`), 문·냉장고·상자 소리, 앉기/일어서기, 집기, 스티커·말풍선 팝은 자동으로 들어갑니다.

## 음악 (music.style)

| style | 설명 |
|---|---|
| `comedy-pizz` | 통통 튀는 피치카토 + 바순 (일상 코미디 기본) · 116 bpm |
| `office-groove` | 가벼운 일렉피아노 그루브 (직장/일상) · 104 bpm |
| `tension-tick` | 째깍째깍 긴장감 (기다림, 카운트다운) · 120 bpm |
| `upbeat-pop` | 신나는 팝 (드럼 + 베이스 + 신스) · 124 bpm |
| `lofi-chill` | 로파이 칠 (편안, 감성) · 82 bpm |
| `chaos-polka` | 정신없는 폴카/서커스 (난장판, 허둥지둥) · 150 bpm |
| `doc-nature` | 자연 다큐 오케스트라 (진지한 척 패러디) · 72 bpm |
| `sad-piano` | 슬픈 피아노 (짠함, 반전 웃음) · 70 bpm |

비트별 음악 큐 (`beats[].music`): `stop` 뚝 끊기 · `resume` 다시 시작 · `hit` 강조 한 방 · `drop` 리듬 빠지고 잔잔하게 · `tense` 긴장 모드. 정지 화면(speed 0)에서는 자동으로 멈췄다가 다음 비트에서 다시 시작합니다.
