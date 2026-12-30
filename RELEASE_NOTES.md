# Media release notes

## Changes made for the Calendars app (December 2026)

### Changed

- `tools/webrtc/broadcast.js`: `processDataTrackMessage` passes a `presence` message to the room's event bus (`app.event`, reachable as `conference.getWebrtcSignalingLib().event.on('presence', fn)`) as it does `afterCamerasToggle`. The Calendars plugin sends three numbers a second from the people in a room to the people who run it. Sending is done by the sender on the data channels it chooses: `sendDataTrackMessage(type, content, participant)` sends to everybody in the room when the participant it is given has no open channel, so a message that must not reach everybody should be sent on `participant.dataTrack` directly.
