# Media Plugin

Video conferencing, livestreaming, presentations, webcasting, content channels, social feeds, clips, call centers, whiteboards, and live shows for the Qbix platform. Media builds on Streams, Users, Websites, and Calendars to provide a complete real-time media stack — WebRTC rooms with waiting rooms and role-based permissions, ordinary mesh calls, controlled limited-speaker calls over a self-healing peer tree, livestream broadcasting with audience tracking, one-way peer-to-peer webcasting, slide presentations with real-time navigation, video clip management with feeds, and YouTube integration. No custom database tables; everything is built on Streams infrastructure.

## Core Concepts

### WebRTC Video Conferencing

`Media/webrtc` streams represent video conferencing rooms. `Media_WebRTC::getOrCreateRoomStream()` creates or fetches a room with configurable access levels and permissions (mic, camera, screen). Rooms support `resumeClosed` — reopening a previously closed stream rather than creating a new one, which preserves the stream name and relations.

**Access model:** Each room auto-creates `Streams_Access` rows for `Users/hosts` (full admin/write/read) and `Users/screeners` (read + edit). The `accessType` attribute controls whether a room is `"open"` (public access levels) or `"trusted"` (locked down, participants need individual access grants).

**Waiting rooms:** `Media/webrtc/waitingRoom` streams let users request entry to a trusted room. The host calls `Media_WebRTC::admitUserToRoom()` to grant access (creates a per-user `Streams_Access` row) or `closeWaitingRoom()` to dismiss. The admitted user's waiting room receives a `Media/webrtc/admit` message that triggers the client to join the main room.

**Scheduling:** `Media_WebRTC::scheduleOrUpdateRoomStream()` creates or updates a scheduled meeting with invited attendees, optional livestream, start/end times, timezone, and topic. Handles invite management — compares current vs. new attendee lists, removes stale invites, sends new ones.

**Recording:** Client-side recordings are stored per-user per-call. `Media_WebRTC::mergeRecordings()` uses ffmpeg to combine parallel recordings from multiple participants into a single audio file, handling time offsets between users who joined at different times. Recordings are stored in the user's `Media/user/recordings` category stream.

**TURN servers:** `Media_WebRTC::getTwilioTurnCredentials()` fetches ICE server credentials from Twilio for NAT traversal.

**Node.js signaling:** `classes/Media/WebRTC/signaling.js` runs a WebSocket signaling server on the Qbix Node.js process, managing room membership, SDP exchange, and ICE candidate relay. Supporting modules handle client management, rate limiting, local recording coordination, and streaming.

#### Conference topology modes

The browser `topology` option accepts `"auto"`, `"mesh"`, or `"limited"`. `"auto"` is the backward-compatible default and ordinary rooms continue to use the existing mesh. The high-level client loads the limited protocol only when `topology: "limited"` is explicitly requested.

| Mode | Activation | Media topology |
|---|---|---|
| Ordinary mesh | Room is not in `Media.webrtc.limitedTestRooms`; use `"auto"` or `"mesh"` | Existing participant mesh and allocator |
| Limited shared tree | **Limited mode** is ticked in the room's Limits settings (`limits.limitedMode`), or the room is in `limitedTestRooms`; slot limits are on. Clients use `"auto"` or `"limited"` | Stable fanout-three membership tree plus direct links among active publishers |
| Limited direct fallback | Also place the room in `limitedDirectRooms` | Each active publisher sends directly to room members; no relay tree |
| Peer-to-peer webcast | `WebRTCWebcastClient` with publisher/receiver roles | One program distributed through the webcast donor tree |

There is no ring mode. Limited tree rooms reuse the same donor planner as webcast. The stable membership backbone is independent of who currently has a microphone, camera, or screen grant, so speaker promotion does not rebuild the audience tree. Joins, departures, and failed links are repaired without creating a full participant mesh. In a healthy balanced tree, propagation depth grows logarithmically; failures or blocked links can require deeper repair paths.

A room keeps the topology it started with until everyone has left it, so turning limited mode on or off in the room settings applies the next time the room starts.

Slots are always time-limited: when someone is waiting, the longest holder keeps the slot for at least `minimalTimeOfUsingSlot`, then gets `timeBeforeForceUserToDisconnect` to finish before the slot is taken away. A `limits.timeLimits` value saved by older settings forms is ignored.

Limited mode is deliberately gated as a controlled-test mode. The server requires protocol 5, active finite audio/video limits, content read access, a single locked topology for the active room, and no more than 20 admitted members. Server-authoritative allocator grants—not browser media-enabled notifications—decide which sources may enter the topology.

#### Limited-stage handoff

When a participant is reserved to receive a microphone slot, the default 10-second prewarm keeps the existing tree route playing while direct receive candidates from current stage publishers connect. It does **not** grant the incoming participant a microphone early. Video is switched only after a decoded frame is available; audio uses a short overlap and crossfade. The browser commits the new route only after replacement succeeds, and a failed replacement leaves the old route intact.

This is a make-before-break route change, not playback-rate adjustment or time stretching. By switching to current direct media before the microphone handoff, the incoming speaker sheds accumulated tree latency without speeding up the stream. Set `Media.webrtc.limitedStagePreserveDelay` to `true` to suppress those direct candidates and deliberately keep the participant's existing tree delay. That opt-in does not add a fixed delay or change slot timing.

Microphone, camera, and display grants are independently budgeted. A missing `limits.screen` value defaults to the video budget; `0` disables display sharing. Queued display capture remains local until the server grant and matching topology arrive. Optional camera previews and frozen recent-speaker frames require explicit participant consent; screen frames are never retained.

A message of a type that the page does not know is ignored. The types that reach the room's event bus are `screensharingStarting`, `screensharingFailed`, `afterCamerasToggle` and `presence` (small numbers about the person's attention, sent by the Calendars plugin to the people who run an event).

### Livestreaming

`Media/webrtc/livestream` streams represent a broadcast layer on top of a WebRTC room. `Media_Livestream::createOrUpdateLivestreamStream()` creates the livestream stream and relates it to the WebRTC room via `Media/webrtc/livestream` relation type.

**Destinations:** `Media/livestream/dest` streams represent RTMP output destinations (YouTube Live, Facebook Live, custom RTMP). Each destination is related to the livestream stream.

**Audience tracking:** `Media_Livestream::joinAudience()` tracks viewers with race-condition-safe SQL using `JSON_SET` with `CAST(COALESCE(...) AS UNSIGNED) + 1` to atomically increment the audience count in stream attributes. On disconnect, a Node.js event handler calls `leaveAudience()` to decrement.

**Reminders:** Per-user reminder preferences stored in participant extras. `updateReminders()` sets/unsets reminder times, and subscription rules deliver notifications via the `livestream` channel.

### Presentations

`Media/presentation` streams support slide-based presentations with real-time navigation across all viewers. Features include slide show/navigate commands, graph/table updates, and a background gallery with Ken Burns pan-and-zoom effects.

`Media_WebRTC::getOrCreatePresentation()` creates a presentation stream related to a WebRTC room, along with a `Streams/chat` "tool stream" for sending commands (slide navigation, graph updates). The tool stream inherits access from the WebRTC room. Commands are sent as chat messages on the tool stream and received by all presentation viewers.

Message types: `Media/presentation/show`, `Media/presentation/start`, `Media/presentation/end`, `Media/presentation/graph/update`, `Media/presentation/table/update`, `Media/slide/build`.

### Webcasting

`Media/webcast` streams provide one-way peer-to-peer broadcasting. `Media_Webcast` offers the standard fetch/create/getOrCreate pattern without conference waiting-room or microphone-slot behavior. The `RTMPMediaServer.js` and `WebcastServer.js` handle the server-side streaming infrastructure.

The webcast wire protocol retains its existing `publisher` and `receiver` roles. Only the designated publisher injects media. Receivers may relay that same program to downstream receivers, but relaying never gives them permission to publish their own microphone or camera. With the guarded webcast transform installed, receiver joins and departures use `WebcastTree.js` for stable fanout-three distribution and self-healing branch repair while preserving the existing `/broadcast` event names.

### Channels & Clips

`Media/channel` streams serve as content directories for video clips. Each user has `Media/channels/main` (category of all their channels) and `Media/channel/main` (default channel).

`Media/clip` streams hold individual video content. `Media::createClip()` creates a clip stream, attaches the video file via `Websites_File::saveStreamFile()`, sets the icon from a thumbnail, and relates the clip to its feed with `weight = time()`.

`Media/episode` streams group clips into episodes (e.g. dated shows).

### Feeds

`Media/feed` streams provide social-media-style content feeds. `Media::filterFeeds()` returns feeds for the current user, or all community feeds for admins (controlled by `Media.access.feeds.admins` config). `Media::newFeedAuthorized()` checks whether a user can create feeds (either admin role or `Media.feeds.anyoneNewFeed` config).

### Live Shows

`Media/live` streams represent daily live broadcasts. `Media::getCurrentLiveShow()` fetches or creates today's live stream (one per day per community), with a main WebRTC room auto-created and related. The WebRTC room gets full access for `Users/hosts` and permissions for mic/camera/screen.

### Call Center

`Media/calls/main` is a community-level stream (auto-created via `Streams.onInsert.community`) for managing incoming calls. The newer `Media/webrtc/callCenter/client` and `Media/webrtc/callCenter/manager` tools relate per-caller waiting rooms through `Media/webrtc/callCenter/call`.

Broadcast viewers do not request a microphone from the webcast tree. They click **Request to Join**, enter a private waiting room, and can chat with a host or screener. A manager may interview, mark approved, hold, decline, or accept the caller. Interview and approval are optional—the accept handler can admit directly. A user who already has `contribute` access sees **Go on Stage** and bypasses the call queue. Once admitted to the WebRTC stage, that room's normal microphone-slot queue and countdown apply; the audience remains a one-way broadcast tree.

Call-center admission and conference topology selection are separate. `admitUserToRoom()` grants access but does not choose a transport. A caller entering a configured limited room must still start a protocol-5 client with `topology: "limited"`; the bundled call-center switch path currently uses the default `"auto"`, so deployments must wire limited topology into that stage-entry path before enabling this combination.

### Whiteboards

`Media/whiteboard` streams provide collaborative drawing surfaces, created via POST and updated via PUT handlers.

### Games

Game-related streams and handlers support interactive game content within the media infrastructure.

### YouTube Integration

`Media_YoutubeClipGenerator` handles YouTube clip generation. Webhook routes handle YouTube callbacks, and clips can be imported from YouTube with video IDs.

## Stream Types

| Type | Purpose |
|---|---|
| `Media/webrtc` | WebRTC video conferencing room |
| `Media/webrtc/livestream` | Livestream broadcast layer on a WebRTC room |
| `Media/webrtc/waitingRoom` | Waiting room for trusted-access WebRTC rooms |
| `Media/livestream/dest` | RTMP output destination for a livestream |
| `Media/webcast` | One-way broadcast stream |
| `Media/presentation` | Slide presentation with real-time navigation |
| `Media/clip` | Individual video clip |
| `Media/episode` | Episode grouping clips |
| `Media/channel` | Content directory for clips |
| `Media/feed` | Social-media-style content feed |
| `Media/live` | Daily live show stream |
| `Media/calls` | Call center category |
| `Media/whiteboard` | Collaborative drawing surface |

## User Streams

| Stream Name | Purpose |
|---|---|
| `Media/calls/main` | Community call center (auto-created) |
| `Media/user/recordings` | Personal recordings category |
| `Media/channels/main` | Category of user's channels |
| `Media/channel/main` | Default user channel |

## Roles

`Media/admins` — Full media management, can grant/revoke hosts and screeners. `Users/hosts` — Show hosts with broad permissions (can grant members/guests/screeners, full access to WebRTC rooms). `Users/screeners` — Call screeners with read + edit access to WebRTC rooms.

## Database

No custom tables. All data lives in Streams infrastructure — stream attributes (startTime, endTime, audience, scheduledStartTime, accessType, resumeClosed, isWaitingRoom), participant extras (listener, reminders), relations (Media/webrtc/livestream, Media/presentation, Media/presentation/tool, Media/livestream/dest, Media/clip, Media/feed, Media/live), and access rows.

## Configuration

```json
{
    "Media": {
        "twilio": { "accountSid": "...", "apiKey": "...", "apiSecret": "...", "authToken": "..." },
        "access": { "feeds": { "admins": ["Media/admins", "Users/owners"] } },
        "feeds": { "anyoneNewFeed": false },
        "clip": { "webrtc": { "relations": { "main": "Media/webrtc" } } },
        "webrtc": {
            "limitedTestRooms": ["publisher_room"],
            "limitedDirectRooms": [],
            "limitedPreviewRooms": [],
            "limitedShadowRooms": [],
            "limitedStagePrewarmMs": 10000,
            "limitedStagePreserveDelay": false
        }
    },
    "Users": {
        "quotas": { "Media/webrtc": { "86400": { "": 10, "Users/owners": 1000 } } }
    }
}
```

Configuration room lists use the signaling key `${publisherId}_${roomId}`, shown as `publisher_room` above. A limited room also needs a finite `limits` attribute on its `Media/webrtc` stream, for example:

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

`limitedDirectRooms`, `limitedPreviewRooms`, and `limitedStagePreserveDelay` only refine rooms already in limited mode (through the room setting or `limitedTestRooms`). `limitedPreviewRooms` permits at most one extra consented transition camera preview; omit it when the configured video limit must remain strict. `limitedShadowRooms` observes eligible ordinary rooms for diagnostics without replacing their mesh transport.

## Controlled-test Installation and Verification

The guarded overlay currently targets Media base commit `a7c7abdff0adcf2c1ef6ce379b165bc6e01ae9ef`. Applying the overlay or cumulative patch adds the limited implementation, but intentionally does not overwrite six pinned upstream allocator, screen-control, and webcast files. Verify and apply those transforms from the Media root before configuring a limited room:

```sh
node tests/webrtc-limited/install.cjs --check
node tests/webrtc-limited/install.cjs
node --test tests/webrtc-limited/*.test.js
```

The installer validates every original Git blob before writing, refuses unrelated edits, and rolls back earlier writes if a later transform fails. Do not apply both an overlay ZIP and its cumulative patch. See [`tests/webrtc-limited/RELEASE.md`](tests/webrtc-limited/RELEASE.md) for browser fixtures, rollout, rollback, formulas, and current certification limits. Ordinary mesh, limited shared-tree, limited direct, and peer-to-peer webcast modes remain available.
