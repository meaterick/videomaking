# videomaking

## 프로젝트

| 폴더 | 내용 |
| --- | --- |
| [`hiker-tumble/`](hiker-tumble/) | **초고속 하산 ~ 데굴산 등반기 ~** — 등산객이 정상에서 굴러 떨어지는 62초 3D 코미디 애니메이션 (한국어 대사 + 자막). Remotion + React Three Fiber, Supertonic TTS, Whisper. 결과물: [`hiker-tumble/renders/hiker-tumble.mp4`](hiker-tumble/renders/hiker-tumble.mp4) |
| [`reels-snooze/`](reels-snooze/) | **알람 5개도 못 이기는 사람 특** — 24초 세로형(9:16) 릴스. 알람 5개를 다 버티다 지각인 줄 알고 뛰쳐나갔더니 토요일. 150 BPM 오리지널 배경음악에 맞춘 컷, 무음 시청용 자막, 무한 반복 구조, 커버 포함. 결과물: [`reels-snooze/renders/snooze-reel.mp4`](reels-snooze/renders/snooze-reel.mp4) |
| [`night-hunter/`](night-hunter/) | **한밤의 사냥꾼 — 야생 인간 관찰 다큐** — 83초 16:9 자연 다큐멘터리 패러디. 다이어트 선언 6시간 만에 새벽 2시 냉장고로 "사냥"을 나선 아저씨를 차분한 내레이터가 해설. 한국어 내레이션 + 방송 자막, IK로 발이 바닥에 붙는 자연스러운 동작, 다큐 촬영 문법(적외선·냉장고 안·숨은 카메라), 직접 합성한 다큐 스코어·앰비언스·폴리. 결과물: [`night-hunter/renders/night-hunter.mp4`](night-hunter/renders/night-hunter.mp4) |
| [`reels-factory/`](reels-factory/) | **릴스 공장** — 제작 자동화 시스템. `reel.json` 기획서 하나로 9:16 3D 코미디 릴스를 끝까지 만듭니다: Supertonic 목소리(Whisper로 테이크 선택·단어 타이밍), 3D 연기·카메라 자동 배치, 합성 배경음악 8스타일·효과음, -14 LUFS 마스터링, 커버, QA, 게시 파일(mp4·srt·post.txt). Claude Code 스킬(`reel`)·리뷰 에이전트(`reel-reviewer`)·저장 즉시 검증 훅 포함. 사용법: [`reels-factory/README.md`](reels-factory/README.md). 만든 릴스 4편: [퇴근 1분 전](reels-factory/renders/office-exit/office-exit.mp4) · [여행 전날 J vs P](reels-factory/renders/j-vs-p-trip/j-vs-p-trip.mp4) · [택배 알림 반응 속도](reels-factory/renders/parcel-arrived/parcel-arrived.mp4) · [엄마의 '잠깐 이리 와 봐'](reels-factory/renders/mom-come-here/mom-come-here.mp4) |

## 자동 푸시 (Claude Code)

이 저장소에서 Claude Code가 커밋하면 `.claude/hooks/push-to-main.sh` 훅이 곧바로 `origin/main`에 푸시합니다. 강제 푸시는 하지 않으며, `main`이 앞서 나가 있으면 푸시를 멈추고 Claude에게 알려 병합 후 다시 올리게 합니다. 끄려면 `.claude/settings.json`에서 해당 훅을 지우거나 `/hooks` 메뉴에서 비활성화하세요.

## 릴스 기획서 검증 (Claude Code)

Claude Code가 `reels-factory/reels/<id>/reel.json`을 저장하면 `.claude/hooks/check-reel.sh` 훅이 바로 컴파일러로 검사합니다. 오류는 Claude에게 돌려보내 즉시 고치게 하고, 경고는 참고로 전달합니다. 릴스 제작 순서와 규칙은 `.claude/skills/reel/SKILL.md`(reel 스킬), 게시 전 검토는 `.claude/agents/reel-reviewer.md`(reel-reviewer 서브에이전트)에 있습니다.
