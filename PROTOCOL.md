# Media WebRTC Protocol

This document describes what Media clients say to each other and to the Node server in a WebRTC room (a mesh, `web/js/tools/webrtc/app.js`) and in a broadcast tree (a P2P livestream, `web/js/tools/webrtc/broadcast.js` and `classes/Media/WebRTC/WebcastServer.js`). Size reports (`videoQualityHints`) are part of this protocol: every client sends them, and every sender acts on them.

## 1. Join info

When a client joins, it sends an `info` object with `Media/webrtc/joined` (room) or `Media/broadcast/joined` (tree). The server passes it to the other side with every offer, where it becomes `participant.localInfo`.

| Field | Meaning |
|---|---|
| `isMobile`, `platform`, `browserName`, `browserVersion`, `usesUnifiedPlan`, `isCordova`, `ua` | Device and browser |
| `supportedVideoMimeTypes` | What `MediaRecorder` can produce |
| `protocol` | Protocol versions this client speaks: `{videoQuality: 1}`, plus `tierStreams: 1` when experimental tier streams are on and supported |
| `cores` | `navigator.hardwareConcurrency`, used to choose a codec |
| `connectionType` | `navigator.connection.type` where the browser reports it (`wifi`, `ethernet`, `cellular`) |

A client whose `info` has no `protocol` runs code from before size reports. Senders give it full-size copies, limited only by their upload budget, and keep the browser's codec order.

## 2. Data channel messages

Each peer connection has one data channel for control messages. Messages are JSON: `{"type": "...", "content": ...}`. A client ignores types it does not know, so new types can be added without breaking older clients.

### 2.1 videoQualityHints (rooms and trees)

Sent by a receiver to each participant whose video it receives, at most once a second and immediately after a tile is resized, scrolled, shown or hidden, or when the page goes to the background. Sent again every 5 seconds if nothing changed. A sender ignores hints older than 15 seconds and falls back to sending the full-size copy.

```json
{"type": "videoQualityHints", "content": {"v": 1, "s": {
  "<stream id>": {"t": "<track id>", "w": 640, "h": 360, "v": 1, "m": 0, "f": 0, "c": 0, "s": 0, "p": 0, "k": 600}
}}}
```

`content.v` is the protocol version. `content.s` maps each stream id (the `msid` of the sender's stream, the same on both sides) to one hint:

| Field | Meaning |
|---|---|
| `t` | The receiver's id for the track, used when the stream id does not match |
| `w`, `h` | Size the receiver displays the video at, in device pixels (CSS pixels times `devicePixelRatio`, at most 2). `0` and `0` mean "full size" (a recorder, a compositor that did not report sizes, or a tile not placed yet) |
| `v` | 1 if displayed. 0 when the tile is hidden, scrolled away, in audio view, or the page is in a background tab. The sender then stops encoding that copy |
| `m` | 1 if this is the receiver's main tile: the only one, at least twice the size of the next one, or in fullscreen |
| `f` | 1 if the receiver needs full quality whatever it displays (for example while compositing a livestream without reporting sizes) |
| `c` | 1 if the element uses `object-fit: contain` (the whole frame must fit), 0 for `cover` (the frame must fill the box) |
| `s` | 1 if the receiver asked to speak |
| `p` | 1 if the receiver follows the speaker and keeps this participant at a standby size, because it spoke in the last 30 seconds |
| `k` | Optional cap in kbps: everything the receiver was asked to show adds up to more than it should download, or it is dropping frames |

What a sender does with the hints, for every pair of (local video track, receiver):

1. Pick the smallest copy that still covers the displayed box (`scaleResolutionDownBy` on a ladder of 1, 1.5, 2, 3, 4, 6, 8). The main tile and screen shares get no less than their size; thumbnails may be up to 15% smaller. Camera copies are at most 720p.
2. Step down further if the receiver set `k`.
3. While the sum of all copies is over the upload budget (2500 kbps, 1200 on phones, 1.6 times that while this participant is the one speaking, less while its encoder is CPU-limited), step down the copy with the highest cost per unit of priority. Priority, from highest: recorders and compositors, screen shares on the main tile, the main tile and receivers who asked to speak, standby speakers, other screen shares, everything else. Each kind has a floor it is not stepped below.
4. Copies under 240p run at 15 fps. Still screen shares run at 10 fps and keep their resolution; when the screen shows moving content, they run at up to 30 fps.
5. Apply with `RTCRtpSender.setParameters()`: `scaleResolutionDownBy`, `maxBitrate`, `maxFramerate`, `active`, and `degradationPreference`.

A receiver that pauses a video (`v: 0`) marks the track `pausedByReceiver`. The `mute` event that follows is expected and is not passed to the UI, so the tile keeps its video element instead of switching to the avatar. If the track is still muted 4 seconds after the tile is shown again, the camera really is off, and the `trackMuted` event is fired then. A new track is not paused before it has been displayed once, or before 10 seconds have passed, so the UI can place it first.

Anything that draws remote videos outside the call UI reports the sizes it draws them at with `Q.Media.VideoQuality.setExtraSizes(reason, {streamId: {width, height}})`. Each video is then requested at the larger of its tile and that size, and is never paused while it is drawn. The livestream composer reports its canvas rectangles this way.

In a broadcast tree, a viewer that relays the stream sends its donor the merge of its own hint and the hints of the viewers it feeds: the largest size, `v: 1` (a relay never pauses, whatever its own tile or tab is doing), and every flag any of them set. It then scales each copy it sends to what that viewer asked for.

### 2.2 Other room messages (app.js)

| Type | Content | Read by |
|---|---|---|
| `online` | `{micIsEnabled, cameraIsEnabled}`, every second | app.js, broadcast.js |
| `service` | `{audioNotWork: true}`: the receiver hears nothing although the mic is on | app.js |
| `remoteScreensharingStarting`, `remoteScreensharingStarted`, `remoteScreensharingFailed` | `{streamId}` for started | app.js |
| `screensharingTrackIsBeingAdded` | `{screensharing}` | app.js |
| `afterCamerasToggle` | | app.js |
| `liveStreamingStarted`, `liveStreamingEnded` | the platform | app.js, broadcast.js |
| `localAudioRecordingStarted` | recording info | app.js |
| `webcastStarted`, `webcastEnded` | the broadcast room id | app.js |
| `parallelWebcastExists` | the broadcast room id | app.js |

Sent but not read by any client: `beforeCamerasToggle`, `beforeAudioInputToggle`, `remoteScreensharingStopped`, `localRecordingEnded`, `recordingOnSeverStarted`, `recordingOnSeverEnded`. `localRecordingStarted` is read by broadcast.js only, and `screensharingStarted` is sent by broadcast.js and read by nobody.

### 2.3 Other tree messages (broadcast.js)

`screensharingStarting`, `screensharingFailed`, `afterCamerasToggle`, `trackIsBeingAdded`, `liveStreamingStarted`, `liveStreamingEnded`, `localRecordingStarted`, `online`, `service`. In data channel mode, binary messages carry fMP4 segments from `MediaRecorder`; relays pass them on unchanged, so in that mode copies are not scaled per viewer.

## 3. Broadcast tree: server messages

| Message | Direction | Content |
|---|---|---|
| `Media/broadcast/joined` | client to server | `{role: "publisher" or "receiver", room, info}` |
| `Media/broadcast/participantConnected` | server to donor | `{broadcastRole: "receiver", sid}`: start feeding this viewer |
| `Media/broadcast/detach` | server to both ends | `{sid}`: close the connection to this participant (used when the tree is reordered) |
| `Media/broadcast/participantDisconnected` | server to room | the sid of a client that left |
| `Media/broadcast/viewerInfo` | viewer to server | `{area, speak, uplinkKbps}`: its own tile area in device pixels, whether it asked to speak, its upload |
| `Media/broadcast/uplinkProbe` | viewer to server, with acknowledgment | random bytes; the server acknowledges with the byte count |

A viewer measures its upload once, when it joins: it times a 256-byte round trip, then 64 KB, then 512 KB if the link is fast. The bandwidth is assumed to hold for the rest of the call.

The server gives each participant a number of viewers it may feed: the publisher `maxRootChildren` (2), a viewer `measured upload × 0.8 / streamKbps` (1700), between 0 and `maxRelayChildren` (3). Before its upload is measured, a viewer on wifi or ethernet gets `maxChildren` (2) and one on cellular or a phone `maxMobileChildren` (1).

Placement and order:

1. A new viewer takes the free slot closest to the publisher on a branch that reaches it, preferring participants with more slots. If every slot is taken, a participant with at least one slot may take one viewer more, so nobody waits. A viewer that measures less upload than the viewers it already feeds hands the extra ones on.
2. Viewers closer to the publisher should be, in this order: those who asked to speak (least delay, so they can reply in real time), those with more upload (they feed more viewers, which keeps the tree shallow), those who show the stream larger (sizes then only shrink going down).
3. Every `reorderIntervalMs` (5 s) the server makes at most one move toward that order: a viewer waiting to speak moves to a free slot closer to the publisher, or takes the place of a closer viewer that feeds nobody; otherwise a viewer that clearly outranks the one feeding it trades places with it. Nobody is moved in its first `settleMs` (10 s) or within `minStayMs` (30 s) of its last move.
4. Every move attaches the new connection first and detaches the old one `swapStepMs` (3 s) later. Relays switch their outgoing copies to the new donor's track with `replaceTrack`, so the picture does not stop. The order of steps never forms a loop.

## 4. Codecs and audio

In rooms, each side of a connection sends with the codec the other side lists first, so both sides compute the same choice from the two `info` objects (`VideoQuality.pairCodec`): H.264 if either side is a phone or Safari, VP9 if both are desktops with at least 4 cores, VP8 otherwise. Connections to clients without `info.protocol`, and to the server's recorder, keep the browser's order. Each side asks the other for Opus DTX (`usedtx=1`), and senders cap Opus at 32 kbps. Broadcast trees keep the browser's codec order. Audio is never paused, in rooms or trees.

## 5. Tier streams (experimental, off by default)

With `encodeOncePerTier`, a sender encodes its camera once per size in use (full, half, quarter) with WebCodecs, instead of once per peer, and sends each size over a second data channel to the peers assigned to it. Only between two clients that both announce `info.protocol.tierStreams`, which needs `MediaStreamTrackProcessor` and `MediaStreamTrackGenerator` (Chromium browsers today).

The channel is created by both sides with `{negotiated: true, id: 1001, ordered: true}`. Binary messages from sender to receiver: 1 byte version (1), 1 byte flags (bit 0 keyframe), 4 bytes sequence, 8 bytes timestamp in microseconds (float64), then the VP8 frame. Text messages: `{"k":1}` from receiver to sender asks for a keyframe; `{"stop":1}` from sender to receiver means it switched that receiver back to RTP. A receiver starts decoding at a keyframe and plays the frames in the tile's video element; the RTP video track for that sender is paused meanwhile.
