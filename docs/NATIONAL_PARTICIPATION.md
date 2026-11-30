# 전크자 참여 설정

업체의 계정·연락처·계좌와 전크자 참여 상태는 분리한다. 계정을 비활성화하거나 과거 출품을 지우지 않고, 공통 업체 목록의 **전크자 참여**와 **지역**을 한 번 저장한다.

## 저장과 호환

- 기준 원장: `national-cre / setting / national-broadcasts`의 `participation[vendorId] = { enabled, region }`.
- `region`은 0~4 또는 null이다. 참여를 켤 때는 지역이 필요하다. 끌 때는 선택한 지역을 기억한다.
- 기존 데이터는 `regions[vendorId]`와 업체의 `broadcastRegion` / `bookingRegion`으로 읽는다. 기존 -1은 참여 제외이다. 새 저장 시 `regions`에도 호환 값을 기록한다.
- shared directory에는 참여 상태를 복사하지 않는다. 같은 업체가 씨랩 등 다른 경매에 참여할 권한은 바꾸지 않는다.

## 관리자 API

GET `/api/platform/operator-vendors`는 기존 자료와 함께 `participation: { version, regions, vendors: [{ id, enabled, region }] }`를 제공한다. `id`는 공통 프로필 ID가 아닌 national-cre의 업체 ID이다. 전크자 순환 설정이 없으면 null이다.

GET `/api/platform/channels/national-cre/broadcast-bookings`의 `vendors[].participation`도 같은 상태이며, 기존 `region` 필드는 참여 제외 시 -1을 유지한다.

POST 같은 broadcast-bookings 경로:

```json
{
  "type": "participation",
  "vendorId": "national-cre의 업체 ID",
  "enabled": true,
  "region": 1,
  "expectedVersion": 12,
  "requestId": "요청마다 생성한 UUID"
}
```

기존 관리자/주관사 인증과 CAS version을 사용한다. 같은 requestId의 같은 요청은 재시도해도 한 번만 반영된다. 변경된 내용으로 같은 ID를 재사용하거나 오래된 version을 저장하면 409이다. 저장 후 최신 조회 자료를 사용한다.

## 반영 범위

- 홍보 원고의 업체 선택, 전체/지역별 로고 명단은 현재 참여 기준을 읽는다. 새 명단에는 새 캐시 키를 사용하며 과거 포스터 파일은 수정하지 않는다.
- 미래의 준비 중 회차에 같은 directory identity를 연결한다. 참여 제외/지역 변경은 사용하지 않는 해당 회차 membership을 비활성화하고, 복귀 시 동일 membership을 복구한다.
- 예약, 사진, 제출 자료, 대기 개체는 삭제하거나 다른 날짜로 이동하지 않는다. 기존 예약은 `participationBlocked`로 표시되고 등록·수정·승인은 차단된다. 재참여하면 기존 자료와 슬롯을 다시 사용한다.
- 별도로 정한 패널/특별 참여 배정은 참여를 켠 업체에 한해서 유지한다. 참여 제외는 이 배정으로 우회할 수 없다.
- 과거 날짜, 보관/중지 회차, 진행·입찰·낙찰·배송 기록이 있는 회차는 membership까지 보존한다. 이 경우 이미 진행된 방송을 소급 수정하지 않는다.
- 대기 개체가 있는 준비 회차는 원본을 보관한다. workspace의 파생 `participationHold`로 운영자에게 보여주되 공개 송출 목록/진행 총수에서는 제외하고 송출 선택·경매 시작은 차단한다. 항목에 별도 저장 플래그를 쓰지 않아 복귀 즉시 원래 자료를 재사용한다.

## 원자성과 검수

락 순서는 root channel → child channel ID 오름차순 → directory이다. 참여 원장, 변경된 membership, directory 연결은 기존 CAS 트랜잭션으로 함께 저장한다. 실패 시 어느 한쪽만 바뀌지 않는다. 알림톡·문자를 발송하지 않는다.

`test/national-participation-state.test.js`는 off/on·지역 이동·기존 예약과 제출 보존·홍보 동기화·보류 송출/승인 차단·동시 요청·저장 실패·재시작·과거/진행 회차 경계를 검증한다. 실제 운영 데이터로 테스트하지 않는다.
