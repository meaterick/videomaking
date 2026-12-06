---
name: reel
description: 릴스·쇼츠(9:16 세로 영상)를 reels-factory로 만든다 — 주제 → reel.json 한 파일 → 목소리(Supertonic TTS)·Whisper 자막 타이밍·3D 연출(Remotion+R3F)·음악·효과음·마스터링·커버·QA·게시 파일까지 자동. "릴스 만들어", "쇼츠", "세로 영상", "reel", "Reels/Shorts/TikTok video", reels-factory/reels/*/reel.json 작성·수정, 릴스 미리보기·렌더·QA 요청에 사용.
---

# 릴스 공장으로 릴스 만들기

모든 명령은 `reels-factory/`에서 실행합니다: `npm run -s factory -- <명령> <id>`.
작성법은 `reels-factory/docs/SPEC.md`, 쓸 수 있는 이름(세트·소품·포즈·표정·제스처·효과음·음악·스티커·목소리)은 `reels-factory/docs/CATALOG.md`에 있습니다. **처음이면 둘 다 먼저 읽으세요.** 카탈로그에 없는 이름은 검증에서 오류가 납니다.

## 흐름

1. **기획 (파일 쓰기 전에)** — 한 줄 전제, 반전 하나, 15~30초.
   - 훅 문구(첫 1초): 결과나 갈등을 먼저 ("퇴근 1분 전 직장인의 뇌").
   - 비트 6~10개, 비트당 2~4초. 내레이션은 상황, 캐릭터는 반응.
   - 세트 1개(비교물은 분할 화면 2개), 출연자 1~3명, 음악 스타일 1개.
2. **작성** — `new <id> --set <preset>`으로 템플릿을 만들거나 `reels/<id>/reel.json`을 바로 씁니다. id = 폴더 이름 = 영문 소문자·하이픈.
   - 저장할 때마다 **PostToolUse 훅(`.claude/hooks/check-reel.sh`)이 자동 검증**합니다. 오류가 돌아오면 바로 고치고, 경고는 이유가 있을 때만 남깁니다.
   - 수동 검증: `check <id>`.
3. **목소리** — `voice <id>` : 대사마다 여러 테이크를 합성해 Whisper가 가장 정확한 테이크를 고르고 단어 타이밍을 잽니다. `.cache/voice`에 캐시되므로 대사를 안 바꾸면 다시 만들지 않습니다. 유사도 0.85 미만 경고가 나오면 `text`를 소리 나는 대로 고치세요 (숫자·영어 → 한글 발음, 보이는 표기는 `show`).
4. **미리보기 반복** — `preview <id>` → `out/<id>/preview.jpg`를 **Read로 직접 보고** 아래 체크리스트를 확인합니다. 고친 뒤 `plan <id>` → `preview <id>` (목소리는 캐시). 특정 순간은 `preview <id> --at 3.2,7.5`.
5. **완성** — `build <id>` : 검증 → 목소리 → 사운드 → 렌더 → 커버 → QA → 게시. 렌더는 초당 약 3.5프레임(20초 릴스 ≈ 3분)이라 **백그라운드로 실행**하세요. 여러 편은 `batch id1 id2 …`.
6. **확인** — `out/<id>/qa.json`(실패 0이어야 함), `out/<id>/contact.jpg`, `out/<id>/cover.png`를 봅니다. 중요한 릴스는 `reel-reviewer` 서브에이전트에게 2차 검토를 맡깁니다.
7. **전달** — `renders/<id>/` 의 `<id>.mp4`, `cover.jpg`, `<id>.srt`, `post.txt`.

## 작성 규칙 (품질을 가르는 것)

- **비트 길이는 자동**(대사 끝 + 0.35초). 한 컷이 6.5초를 넘으면 쪼개고, 같은 장소라도 wide → medium → close로 바꿉니다.
- **대사는 한 호흡(≤ 34자)**. 자막은 11자 정도에서 자동 줄바꿈. 이모지는 폰트에 없음 → `sticker`.
- **카메라**: 방을 가로지르는 이동은 `full`/`wide`에서. `close`/`medium` 중 2 m 넘게 걸으면 경고. 문간 대치는 `ots:a,b`. 반응은 `close:+crash`, 위압감은 `low`.
- **동작 순서**: 들고 떠날 물건은 `grab`을 `walk`보다 먼저 쓰거나 walk의 `at`을 0.3초 늦춥니다. 앉기는 `sit`만 쓰면 걸어가서 앉습니다.
- **펀치라인**: `speed: 0` + `fx: ["freeze"]` + `sfx: ["record-scratch"]` + 내레이션 + `big` 텍스트. 음악은 자동으로 멈췄다 이어집니다.
- **텍스트 종류**: 인물 소개 `label`, 감정 `sticker`, 속마음 `thought`, 펀치 `big`, 시간 경과 `banner`/`card`, 휴대폰 `notify`/`chat`.
- **끝**: 다시 보기를 노리면 `"end": "loop"`(첫 장면과 이어지게), 마무리 멘트면 `"hold"`, 시간 경과면 `"black"`.
- **비교물(J vs P, 기대 vs 현실)**: `set` 배열 2개 + `split` 라벨 + 비트 `shot`을 두 개짜리 배열로.
- **게시**: `post.caption`과 `post.hashtags`(5~8개)를 채웁니다. 커버 문구는 `cover.title`(기본: hook).

## 미리보기 체크리스트 (`preview.jpg`)

- [ ] 말하는 사람의 **얼굴이 보인다** (뒤통수·옆통수만 보이면 `angle`을 주거나 인물 `facing`/위치를 바꿈)
- [ ] 인물이 가구·벽·화면 가장자리에 잘리지 않는다
- [ ] 자막·텍스트·말풍선이 서로, 그리고 얼굴과 겹치지 않는다
- [ ] 위 230 px·아래 420 px·오른쪽 아이콘 줄(세이프존)에 중요한 것이 없다
- [ ] 소품이 이야기에 맞는 상태다 (시계 시간, 휴대폰 화면, 문 열림, 상자 크기)
- [ ] 컷마다 샷 크기나 각도가 바뀌어 단조롭지 않다

## 마무리 체크리스트

- [ ] `check` 오류 0, 남긴 경고는 의도한 것
- [ ] QA 실패 0: 1080×1920·30fps·H.264/AAC 48 kHz, -14 LUFS ±1, 트루피크 ≤ -1 dBTP, 발음 인식, 자막-음성 싱크
- [ ] 컨택트 시트에서 첫 프레임이 이미 상황을 보여 준다 (훅)
- [ ] 커버(`cover.png`)에서 제목이 다른 요소와 겹치지 않는다
- [ ] `renders/<id>/` 네 파일이 모두 있다

## 막힐 때

| 증상 | 해결 |
|---|---|
| `"x"는 출연자가 아닙니다` / 알 수 없는 이름 | CATALOG의 정확한 이름, `cast` 키 확인 |
| 파이썬·TTS 오류 | `npm run -s factory -- doctor` (venv: `reels-factory/.venv`, `scripts/py/requirements.txt`) |
| `음성 타이밍` QA 실패 | `voice` 뒤에 `plan`이 돌지 않음 → `plan <id>` 후 `audio`·`render` |
| 렌더가 느림 | `render <id> --scale 0.5`로 빠른 확인, 최종본만 원본 크기 |
| 대사가 어색하게 읽힘 | 쉼표·마침표로 호흡을 주고, `speed`(0.7~1.5) 조절, 숫자는 한글로 |
