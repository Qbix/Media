# Media Plugin — LLM Coding Primer

Supplement to Q Framework, Streams, Users, Websites, and Calendars primers. Covers
WebRTC rooms, ordinary mesh and limited-speaker topology, livestreaming,
peer-to-peer webcasting, stage admission, presentations, clips/feeds/channels,
and live shows.

---

## 1. WebRTC Rooms

```php
// Create or fetch a WebRTC room
$stream = Media_WebRTC::getOrCreateRoomStream(
    $publisherId,           // room owner
    $roomId,                // null = auto-generate, or explicit ID
    $resumeClosed,          // true = reopen existing closed stream
    array(                  // access levels
        'readLevel'  => 40, // max
        'writeLevel' => 23, // relate
        'adminLevel' => 20  // invite
    ),
    array('mic', 'camera', 'screen')  // permissions added to stream
);
// Auto-creates Streams_Access rows for Users/hosts and Users/screeners
// Stream name: Media/webrtc/{roomId}

// Schedule a meeting with invited attendees
$result = Media_WebRTC::scheduleOrUpdateRoomStream(
    $streamName,       // null = create new
    $publisherId,      // null = create new
    array(
        'topic'              => 'Weekly Standup',
        'startTimeTs'        => $startTimestamp * 1000,  // milliseconds
        'endTimeTs'          => $endTimestamp * 1000,
        'timeZoneString'     => 'America/New_York',
        'accessType'         => 'trusted',    // 'trusted' or 'open'
        'scheduleLivestream' => true,          // auto-create livestream
        'invitedAttendeesIds'=> array($userId1, $userId2)  // or 'none'
    )
);
// Returns: ['webrtcStream' => ..., 'livestreamStream' => ...]

// Fetch an existing room
$stream = Media_WebRTC::fetchStream($publisherId, $roomId, $resumeClosed);

// Waiting room flow (trusted access rooms)
$waitingRoom = Media_WebRTC::createWaitingRoomStream();
// Sets attribute isWaitingRoom=true

// Host admits user from waiting room
Media_WebRTC::admitUserToRoom($publisherId, $streamName, $waitingRoomStreamName, $userIdToAdmit);
// Creates per-user Streams_Access row with read=max, write=relate, admin=invite
// Posts Media/webrtc/admit message to waiting room

// Host puts participant back in waiting room
Media_WebRTC::cancelAccessToRoom($publisherId, $streamName, $userId);
// Sets readLevel=none on user's access row
// Sends putInWaitingRoom command to Node.js signaling

// Host dismisses waiting room
Media_WebRTC::closeWaitingRoom($publisherId, $streamName, $waitingRoomStreamName, $waitingRoomUserId);

// TURN server credentials
$iceServers = Media_WebRTC::getTwilioTurnCredentials();
// Returns Twilio ICE server array for WebRTC NAT traversal
```

### WebRTC topology selection

The high-level browser client has three topology request values:

| `topology` | Meaning |
|---|---|
| `"auto"` | Backward-compatible default. Ordinary rooms negotiate the existing mesh. This value does not make the high-level loader import the limited client. |
| `"mesh"` | Explicitly request the existing participant mesh. A server-configured limited room rejects this request rather than mixing modes. |
| `"limited"` | Load and advertise limited protocol 5. The server accepts it only for an explicitly configured room with active finite limits. |

```js
// Enter an explicitly configured limited room.
const room = Q.Media.WebRTC({
    roomId: 'room',
    roomPublisherId: 'publisher',
    topology: 'limited',
    startWith: {audio: false, video: false}
});
room.start();

// Once connected, these expose the selected transport and refresh trusted
// access after a Streams permission message. Do not fabricate grants here.
const signaling = room.getWebrtcSignalingLib();
const transport = signaling.limitedTransport();
signaling.refreshLimitedAccess();
```

`classes/Media/WebRTC/signaling.js` computes the configuration key as
`${publisherId}_${roomId}`. Configure that key in `local/app.json`:

```json
{
  "Media": {
    "webrtc": {
      "limitedTestRooms": ["publisher_room"],
      "limitedDirectRooms": [],
      "limitedPreviewRooms": [],
      "limitedShadowRooms": [],
      "limitedStagePrewarmMs": 10000,
      "limitedStagePreserveDelay": false
    }
  }
}
```

The corresponding `Media/webrtc` stream needs an active finite `limits`
attribute:

```json
{
  "active": true,
  "audio": 2,
  "video": 4,
  "screen": 3,
  "minimalTimeOfUsingSlot": 20000,
  "timeBeforeForceUserToDisconnect": 10000
}
```

Shared-tree mode is the limited-room default. `limitedDirectRooms` is an
explicit direct-publisher-only fallback, not a ring. `limitedPreviewRooms`
allows at most one extra consented transition camera preview; omit it when the
configured video limit must remain strict. `limitedShadowRooms` observes eligible ordinary rooms without changing
their mesh transport. A missing screen limit defaults to the video limit;
zero disables displays.

Limited admission is fail-closed: protocol 5 is required, the room mode is
locked while active, read access is checked, the allocator must expose finite
audio/video budgets, and the current controlled-test ceiling is 20 members.
Cordova clients advertise protocol 0 and cannot enter a limited room.

### Limited topology architecture

Do not reintroduce a ring or build a second donor planner. The implementation
has these ownership boundaries:

| File | Responsibility |
|---|---|
| `classes/Media/WebRTC/WebcastTree.js` | Shared stable donor/receiver planner, branch repair, mobile preference, and advisory relay-quality tie-breaking |
| `classes/Media/WebRTC/limitedTree.js` | Maps each authorized conference origin over the shared membership backbone and direct publisher overlay |
| `classes/Media/WebRTC/limitedAtomic.js` | Authoritative atomic audio/video allocator projection and independent display allocator |
| `classes/Media/WebRTC/limitedTopology.js` | Validates grants and reservations, emits incarnation-scoped edges, and authenticates route commits |
| `classes/Media/WebRTC/limitedShadow.js` | Projects trusted allocator state into topology; diagnostic-only in shadow rooms |
| `web/js/tools/webrtc/DirectedTransport.js` | Negotiates directed edges and relays raw tracks without attaching physical edges to logical participants |
| `web/js/tools/webrtc/LimitedTransport.js` | Applies grants, source manifests, display lifecycle, data routing, and route transitions |
| `web/js/tools/webrtc/BroadcastTracks.js` | Shared sender replacement and relay-stat helpers for conference and webcast |
| `web/js/tools/webrtc/LimitedConferenceStage.js` | Stage UI, countdowns, consent controls, previews, displays, and recent-speaker rendering |

The shared-tree room has a stable, bidirectional fanout-three membership
backbone. Each backbone adjacency currently uses two directed peer
connections. Active publishers get direct links to other active publishers;
their authorized origins then traverse the tree to listeners. Promotion and
demotion change origin routes, not audience membership edges. Joins, leaves,
and endpoint-reported failures trigger bounded repair. Relay statistics are
advisory, rate-limited, expire after 60 seconds, and never grant publication.

Only trusted allocator output may call `LimitedTopology.setState()`. Never
derive grants from client `micEnabled`, `cameraEnabled`, queue estimates, relay
statistics, or received tracks. Signaling is accepted only for a current
incarnation, edge ID, endpoint pair, and offer/answer direction. Logical source
identity is the server-issued `memberId`; Socket.IO IDs may change on reconnect.

### Countdown prewarm and seamless route handoff

A real microphone reservation prewarms the incoming participant during the
last `limitedStagePrewarmMs` milliseconds, 10 seconds by default. The incoming
participant remains receive-only. The existing tree route stays primary while
direct candidate routes from active stage publishers connect and produce usable
media.

The client uses make-before-break semantics:

1. Keep the current display/audio route playing.
2. Establish the candidate edge and verify its source manifest.
3. Wait for candidate audio playback or a decoded candidate video frame.
4. Crossfade audio over the short overlap and replace video only after decode.
5. Send an incarnation-scoped `limitedRouteCommitted` message.
6. Retire the old origin route only after the server validates that commit.

This intentionally does **not** use `playbackRate`, time stretching, or early
microphone publication. Switching to current direct media drops accumulated
tree latency. If replacement or playback fails, no commit is sent and the old
tree route remains selected.

Set `Media.webrtc.limitedStagePreserveDelay` to `true` to opt into retaining
the existing audience-tree latency. That suppresses direct countdown
candidates but does not change the reservation, countdown, grant time, or add
a fixed server-side delay. It has no practical effect in a direct-only room.

Audio, camera, and display slots remain independent. Screen capture stays
local until a generation-scoped grant and matching topology arrive, and screen
system audio is stripped. Camera previews and frozen recent-speaker frames
require explicit consent; never retain screen frames. UI display clones must
not be reused as relay tracks.

---

## 2. Livestreaming

```php
// Create or update a livestream (related to a WebRTC room)
$livestreamStream = Media_Livestream::createOrUpdateLivestreamStream(
    $publisherId,     // WebRTC room publisher
    $streamName,      // WebRTC room stream name (Media/webrtc/xxx)
    $startTimestamp   // unix seconds (null = use scheduled time or now)
);
// Creates Media/webrtc/livestream stream
// Relates to WebRTC room via 'Media/webrtc/livestream' type

// Get existing livestream for a room
$livestreamStream = Media_Livestream::getLivestreamStream($publisherId, $streamName);

// Manage RTMP destinations (YouTube Live, Facebook, custom)
$destStream = Media_Livestream::createOrUpdateChannel(
    $livestreamPublisherId,
    $livestreamStreamName,
    json_encode(array(
        'destId'   => 'youtube_main',
        'platform' => 'youtube',
        'rtmpUrl'  => 'rtmp://...',
        'streamKey'=> '...'
    )),
    false  // true = remove destination
);
// Creates Media/livestream/dest/{destId} stream, relates to livestream

// Audience tracking (race-condition-safe)
Media_Livestream::joinAudience($publisherId, $streamName, $socketId);
// Atomically increments $.audience in stream attributes via JSON_SET SQL
// Registers Node.js disconnect handler to auto-decrement

Media_Livestream::leaveAudience($publisherId, $streamName);
// Atomically decrements $.audience (min 0)

// Reminders
$reminders = Media_Livestream::updateReminders($publisherId, $streamName, '3600', 'set');
// Stores in participant extra.reminders = {'3600': false, ...}
// Sets subscription rule for 'livestream' delivery
```

---

## 3. Presentations

```php
// Create or fetch presentation + commands chat for a WebRTC room
$result = Media_WebRTC::getOrCreatePresentation($webrtcStreamName, $publisherId);
// Returns:
// 'presentationStream'  — Media/presentation stream
// 'commandsChatStream'  — Streams/chat for slide navigation commands
// 'publisherId', 'streamName', 'calendarId', 'isHost',
// 'toolPublisherId', 'toolStreamName', 'writeLevel'

// Presentation stream includes attributes:
// mode='broadcast', backgroundGallery with Ken Burns settings

// Commands sent as chat messages on the tool stream:
// Media/presentation/show    — navigate to slide
// Media/presentation/start   — start presentation
// Media/presentation/end     — end presentation
// Media/presentation/graph/update — update a chart
// Media/presentation/table/update — update a table
// Media/slide/build           — build slide animation

// Fetch or create presentation for an experience
Media::presentationStream($asUserId, $publisherId, $experienceId);
// Creates Media/presentation/{experienceId}, relates to Streams/experience/{experienceId}
```

---

## 4. Webcasting

```php
// One-way peer-to-peer broadcast. The stream object is separate from the
// WebRTC conference stage and has no microphone-slot queue.
$stream = Media_Webcast::getOrCreateStream($publisherId, $roomId, array(
    'readLevel'  => 40,
    'writeLevel' => 23,
    'adminLevel' => 20
));
// Stream name: Media/webcast/{roomId}

$stream = Media_Webcast::fetchStream($publisherId, $roomId, $resumeClosed);
$stream = Media_Webcast::createStream($publisherId, $roomId, $accessLevels);
```

```js
// Only the publisher injects local media. Receivers may relay that same
// program downstream, but they cannot publish their own microphone.
const publisher = new WebRTCWebcastClient({
    roomName: 'program',
    role: 'publisher',
    streams: [programStream]
});
const receiver = new WebRTCWebcastClient({
    roomName: 'program',
    role: 'receiver'
});
```

With the guarded webcast transform installed, `WebcastServer.js` uses the same
`WebcastTree` planner as limited conferencing while preserving the existing
`/broadcast` messages and publisher/receiver behavior. Fanout is three for the
root and relays. Receiver-first joins, departures, and orphaned branches are
reconciled without changing the single-program semantics. Standalone clients
that do not load `BroadcastTracks.js` retain the legacy sender fallback.

### Audience request-to-stage flow

An audience receiver does not request a microphone from the webcast transport.
The livestream UI calls `Media/webrtc/callCenter/client.requestCall()`:

1. Create a private caller-owned waiting room related with
   `Media/webrtc/callCenter/call`.
2. Let the caller wait and text-chat with hosts.
3. A manager may interview, mark approved, hold, decline, or accept.
4. `acceptHandler` calls `Media_WebRTC::admitUserToRoom()` and posts
   `Media/webrtc/accepted`.
5. The caller joins the WebRTC stage with audio requested; any stage slot limit
   and countdown applies there, not in the audience tree.

Interview and approval are optional; acceptance does not require either.
Users who already have `contribute` access see **Go on Stage** and skip the call
queue. Admission does not select a media topology. A caller entering a room in
`limitedTestRooms` must still instantiate protocol 5 with
`topology: "limited"`. The bundled call-center room-switch path currently uses
`"auto"`; an integration must propagate the limited option before combining
that path with a limited stage.

---

## 5. Clips, Channels & Feeds

```php
// Create a video clip and relate to a feed
Media::createClip(array(
    'video'       => '/path/to/video.mp4',
    'publisherId' => $publisherId,
    'feedId'      => 'main',         // last part of Media/feed/{feedId}
    'image'       => '/path/to/thumb.jpg',  // optional thumbnail
    'duration'    => 120000          // milliseconds
));
// Creates Media/clip stream
// Attaches video via Websites_File::saveStreamFile()
// Sets icon from thumbnail
// Relates to Media/feed/{feedId} with weight=time()

// Get feeds for the current user (or all community feeds for admins)
$relations = Media::filterFeeds(array(
    'communityId' => $communityId,
    'limit'       => 100,
    'offset'      => 0
));

// Check feed creation permission
$authorized = Media::newFeedAuthorized($userId, $communityId);
// Checks Media.access.feeds.admins roles or Media.feeds.anyoneNewFeed config

// Check admin status
$isAdmin = Media::isFeedsAdmin($userId, $communityId);
```

---

## 6. Live Shows

```php
// Get or create today's live show (one per day per community)
$liveStream = Media::getCurrentLiveShow();
// Fetches most recent Media/live stream
// If created today → returns it
// Otherwise → creates new one with WebRTC room, Users/hosts access

// Get the WebRTC room for the current live show
$webrtcStream = Media::getCurrentLiveShowWebrtc();

// Live shows auto-create:
// 1. Media/live stream with video/audio config attributes
// 2. Media/webrtc room related via configured relation type
// 3. Streams_Access for Users/hosts with full permissions
// 4. mic/camera/screen permissions on the WebRTC stream
```

---

## 7. Recordings

```php
// Merge parallel recordings from a WebRTC call
Media_WebRTC::mergeRecordings($publisherId, $roomId);
// Scans {files_dir}/Media/webrtc_rec/{roomId}/{startTime}/
// Each participant has a JSON metadata file with timing info
// Uses ffmpeg to mix audio tracks with proper time offsets
// Output: audio.mp3 in the call directory

// User recordings category
Media::userRecordingsStream($userId);
// Creates/fetches Media/user/recordings stream
```

---

## 8. Integration with Calendars

```php
// WebRTC rooms relate to Calendars/event via 'Calendars/event/webrtc'
// Livestreams relate to events via 'Media/livestream'
// See Calendars_Event::create() with teleconference=true

// When a WebRTC room participant joins/leaves, Media_WebRTC::postEventMessage()
// posts notification messages to the related event stream:
// Calendars/event/webrtc/started   — first participant joins
// Calendars/event/webrtc/ended     — last participant leaves
// Media/livestream/started — livestream begins
// Media/livestream/ended   — livestream ends
```

---

## 9. Video Quality in Rooms and Broadcast Trees

The wire format is specified in `PROTOCOL.md`. `web/js/tools/webrtc/videoQuality.js` implements it for both the room client (`app.js`, a mesh) and the broadcast client (`broadcast.js`, a relay tree).

Every receiver measures where it displays each remote video, once a second and right after a tile is resized or scrolled, and sends the size to that sender over the data channel (`videoQualityHints`). Every sender fits each copy it encodes to what that receiver displays, within an upload budget, with `RTCRtpSender.setParameters()`, and stops encoding copies nobody displays (hidden tile, audio view, scrolled away, background tab). The main tile, screen shares, receivers who asked to speak and recorders are trimmed last; the participant who is speaking gets a larger budget; the budget shrinks while the encoder is CPU-limited. Receivers cap what they ask for when everything together is more than the device should download or decode. When the layout follows the speaker, recent speakers are kept at a standby size. Screen shares run at 10 fps for slides and up to 30 fps while the content moves.

```js
var vq = webrtcSignalingLib.videoQuality;   // or broadcastClient.videoQuality
vq.getReport();          // budgets, speaker, CPU and decode factors, hints sent, allocation per peer, measured kbps
vq.refresh();            // re-measure now (updateLayout() and a ResizeObserver already do this)
vq.setFollowSpeaker(on); // WebRTC.js calls this when the screens mode is "loudest" or "loudestExceptMe"

// anything that draws remote videos in its own canvas reports the sizes it draws them at
Q.Media.VideoQuality.setExtraSizes('myCompositor', { [stream.id]: { width: 960, height: 540 } });   // null when done
Q.Media.VideoQuality.requireFullQuality('myCompositor', true);  // only when sizes are unknown

webrtcSignalingLib.cameraConstraints({ deviceId: { exact: id } });   // adds the ideal capture size (1280x720)
broadcastClient.tree.setRequestedToSpeak(true);   // a viewer moves closest to the publisher
```

Codecs are chosen per pair from both sides' join `info` (H.264 with phones and Safari, VP9 between desktops with 4 or more cores, VP8 otherwise), Opus is capped at 32 kbps with DTX. People waiting for a mic or camera slot (`cameraRequested`, `micRequested`) are marked `participant.requestedToSpeak` and favored by senders.

Broadcast trees (`classes/Media/WebRTC/WebcastServer.js`): a relay asks its donor for the largest size any viewer below it needs, scales each copy it sends, and never pauses audio or video. Each viewer measures its upload once when it joins; the server turns it into 0 to 3 slots. The server keeps viewers who asked to speak closest to the publisher, then those with more upload, then those with larger tiles, making at most one make-before-break move every few seconds.

Experimental, off by default: `encodeOncePerTier` (`tierStreams.js`) encodes the camera once per size with WebCodecs and sends it to every peer at that size over a second data channel, between Chromium browsers that both enable it.

---

## 10. Common Mistakes

| Wrong | Right |
|-------|-------|
| Creating WebRTC streams with `Streams::create()` | Use `Media_WebRTC::getOrCreateRoomStream()` — handles permissions, access rows, resumeClosed |
| Manually tracking audience count with read-increment-write | Use `Media_Livestream::joinAudience()` — race-condition-safe JSON_SET SQL |
| Creating presentations without a commands chat stream | Use `Media_WebRTC::getOrCreatePresentation()` — creates both and relates them |
| Forgetting `resumeClosed` when reopening a room | Pass `$resumeClosed = true` to reopen existing streams; otherwise a new stream is created |
| Setting access on WebRTC streams without host/screener rows | `getOrCreateRoomStream()` auto-creates access for `Users/hosts` and `Users/screeners` |
| Creating clips without attaching the video file | Use `Media::createClip()` — handles `Websites_File::saveStreamFile()`, icon, and feed relation |
| Admitting users to open rooms | `admitUserToRoom()` is only for `"trusted"` access rooms; open rooms have public access levels |
| Scheduling meetings without `accessType` | Must specify `'trusted'` or `'open'`; determines whether waiting rooms are used |
| Missing Twilio config for TURN | `Media.twilio.accountSid/apiKey/apiSecret/authToken` required for `getTwilioTurnCredentials()` |
| Calling `getUserMedia` for a camera with only `min`/`max` sizes | Pass the constraints through `webrtcSignalingLib.cameraConstraints()`; without an `ideal`, browsers open the camera at 640x480 |
| Drawing remote videos into a canvas at a larger size than their tiles | Report the sizes with `Q.Media.VideoQuality.setExtraSizes(name, sizes)` while drawing, or senders will send tile-sized copies |
| Enabling `topology: "limited"` only in the browser | Also configure the exact `${publisherId}_${roomId}` in `limitedTestRooms`, set active finite stream limits, and install the guarded transforms |
| Assuming `"auto"` loads limited mode | The high-level loader imports `LimitedTransport` only for explicit `"limited"`; `"auto"` preserves ordinary mesh behavior |
| Rebuilding the tree when the speaker changes | Keep the membership backbone stable; change authorized origins and direct publisher overlays only |
| Treating a relay as a speaker | A relay forwards authorized raw sources; only an allocator grant permits local publication |
| Granting a mic during its countdown | Countdown prewarm is receive-only; publish only after the authoritative allocator grant |
| Dropping the tree route when a direct candidate appears | Wait for playback/decoded video, replace locally, then commit; failure must retain the old route |
| Speeding up incoming media to catch up | Do not time-stretch; use the decoded direct-route handoff, or opt into preserved tree delay |
| Charging display sharing against camera slots | Limited displays use independent `limits.screen` slots and generation-scoped grants |
| Assuming call-center acceptance selects limited topology | Admission grants room access only; the stage-entry client must separately request `topology: "limited"` |

---

## 11. Stream Types Quick Reference

```
Media/webrtc              — Video conferencing room (permissions: mic, camera, screen)
Media/webrtc/livestream   — Broadcast layer on a WebRTC room
Media/webrtc/waitingRoom  — Waiting room for trusted-access rooms
Media/livestream/dest     — RTMP output destination (YouTube, Facebook, etc.)
Media/webcast             — One-way broadcast (simpler than WebRTC)
Media/presentation        — Slides with real-time navigation and Ken Burns backgrounds
Media/clip                — Video clip with file attachment and thumbnail
Media/episode             — Episode grouping clips
Media/channel             — Content directory for clips
Media/feed                — Social content feed
Media/live                — Daily live show (one per day per community)
Media/calls               — Call center category
Media/whiteboard          — Collaborative drawing

User streams:
  Media/calls/main        — Community call center (onInsert: community)
  Media/user/recordings   — Personal recordings
  Media/channels/main     — Channels category
  Media/channel/main      — Default channel
```

---

## 12. Configuration Reference

```
Media.webrtc.videoQuality.uploadBudgetKbps        — Total video upload a desktop sender aims for, all peers together (2500)
Media.webrtc.videoQuality.mobileUploadBudgetKbps  — Same for phones and tablets (1200)
Media.webrtc.videoQuality.speakerBudgetMultiplier — Extra budget for the current speaker (1.6)
Media.webrtc.videoQuality.cameraMaxHeight         — Largest camera copy sent, short side (720)
Media.webrtc.videoQuality.screenMaxFramerate      — Screen share frame rate cap (10)
Media.webrtc.videoQuality.thumbnailMaxFramerate   — Frame rate of camera copies under thumbnailMaxHeight (15, under 240)
Media.webrtc.videoQuality.captureWidth/Height     — Ideal camera capture size (1280x720)
Media.webrtc.videoQuality.keepVideoInBackgroundTab — true keeps receiving video while the tab is in the background
Media.webrtc.videoQuality.downloadBudgetKbps      — Total video a desktop receiver asks for (8000; mobile 3000, cellular 1500)
Media.webrtc.videoQuality.audioMaxBitrateKbps     — Opus cap (32); disableAudioDtx true turns DTX off
Media.webrtc.videoQuality.codecPreference         — 'auto' (per pair), 'vp8', 'vp9', 'h264', 'av1', or 'none'
Media.webrtc.videoQuality.screenMotionMaxFramerate — Screen share frame rate while its content moves (30)
Media.webrtc.videoQuality.standbySpeakers         — Recent speakers kept at standby size when the layout follows the speaker (2)
Media.webrtc.videoQuality.encodeOncePerTier       — Experimental: one encoder per size instead of per peer (false)
Media.webrtc.videoQuality.disable                 — true turns per-peer sizing off (capture stays at the browser default)
Media.webrtc.broadcast.maxRootChildren            — Viewers the livestream publisher feeds directly (2)
Media.webrtc.broadcast.maxChildren                — Viewers one on wifi or ethernet relays to, until its upload is measured (2)
Media.webrtc.broadcast.maxMobileChildren          — Viewers a phone or cellular connection relays to, until its upload is measured (1)
Media.webrtc.broadcast.maxRelayChildren           — Most viewers one viewer relays to, however fast its upload (3)
Media.webrtc.broadcast.streamKbps                 — Upload one relayed copy needs; measured upload x 0.8 / this = slots (1700)
Media.webrtc.broadcast.reorderIntervalMs          — At most one move toward the preferred order per interval (5000)
Media.webrtc.broadcast.swapStepMs                 — How long a new connection runs before the old one closes (3000)
Media.webrtc.broadcast.minStayMs / settleMs       — No move within this long of the last one (30000), or of joining (10000)
Media.twilio.accountSid           — Twilio account for TURN
Media.twilio.apiKey               — Twilio API key
Media.twilio.apiSecret            — Twilio API secret
Media.twilio.authToken            — Twilio auth token
Media.access.feeds.admins         — Labels that can manage feeds
Media.feeds.anyoneNewFeed         — Allow any user to create feeds
Media.liveShow.video              — Default video config for live shows
Media.liveShow.audio              — Default audio config for live shows
Media.clip.webrtc.relations.main  — Relation type for live show WebRTC rooms
Users.quotas.Media/webrtc.86400   — Daily room creation limits by role
```

Limited topology configuration:

```
Media.webrtc.limitedTestRooms          — Signaling room keys admitted to protocol-5 limited mode
Media.webrtc.limitedDirectRooms        — Limited rooms using direct publisher-to-member fallback instead of relays
Media.webrtc.limitedPreviewRooms       — Limited rooms with one consented transition camera-preview slot
Media.webrtc.limitedShadowRooms        — Diagnostic allocator projection for eligible ordinary rooms
Media.webrtc.limitedStagePrewarmMs     — Countdown receive prewarm, default 10000, allowed 0..60000
Media.webrtc.limitedStagePreserveDelay — Falsy default; true retains the existing tree route during countdown
```

Room list entries are `${publisherId}_${roomId}`, not stream names. The options
other than `limitedTestRooms` refine an admitted limited room; they do not
activate one. Runtime audio/video budget changes suspend experimental grants
and require restarting the room.

---

## 13. Limited Overlay Installation and Verification

The controlled-test overlay targets base commit
`a7c7abdff0adcf2c1ef6ce379b165bc6e01ae9ef`. Applying its files does not by
itself instrument the six pinned upstream allocator, screen-control, and
webcast sources. From the Media root:

```sh
# Verify all six original Git blobs and transforms without writing.
node tests/webrtc-limited/install.cjs --check

# Apply the guarded transforms. It is idempotent and rejects unrelated edits.
node tests/webrtc-limited/install.cjs

# Deterministic allocator, topology, signaling, sender, stage, and webcast tests.
node --test tests/webrtc-limited/*.test.js
```

Do not apply both the overlay ZIP and its cumulative patch. The installer
validates every input before the first write and rolls back completed writes if
a later write fails. Use a clean worktree or backup and drain active rooms
before deploying.

Browser fixtures are documented in `tests/webrtc-limited/RELEASE.md`. They
cover stage rendering, snapshots, screen queues, sender behavior, webcast
sender behavior, and the unified transport. `unified_transport_browser.py --live`,
`browser_test.py`, and `live_screens_browser.py` require browser
networking and a suitable Chromium installation. Before production, also run
an authenticated Qbix app test with TURN, actual devices, display selection,
ordinary mesh, the call-center admission path, peer-to-peer webcast churn,
mobile/Safari, and geographically distributed relays. Browser relays decode
and re-encode; this is not an encoded SFU.
