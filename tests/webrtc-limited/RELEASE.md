# Media WebRTC — shared tree overlay

Controlled-test release, not a production certification. The ZIP is an overlay for a fresh Qbix/Media checkout, not a complete plugin checkout. Ordinary mesh retains its topology and allocator. Limited rooms use the shared webcast tree by default.

## Install over Qbix/Media

Stop Node and drain active rooms before upgrading. Extract the overlay at the root of a fresh or clean `Qbix/Media` checkout. It replaces three existing files and adds the tree, transport, stage and test files; it requires no deletions. Automatic clients use ordinary mesh unless the room is explicitly configured for limited mode. To enable the shared tree, configure active finite limits, add the room to `limitedTestRooms`, and use `topology: "limited"`. The `limitedDirectRooms` fallback remains available.

`DirectedTransport.js` provides directed-edge negotiation, sender lifecycle, origin manifests and display clones. Limited data continues to use the server adapter. Tree signaling uses `edgeId`, `limitedEdgeFailed`, `limitedError`, and the `media-limited-tree-v1` readiness channel. Client integrations use `app.limitedTransport()` and `app.refreshLimitedAccess()`.

## Architecture

`classes/Media/WebRTC/WebcastTree.js` is the common donor/receiver planner. The guarded installer replaces the old `WebcastServer.js` donor functions with its adapter and changes the root and relay child budgets from 2/1 to 3/3. Existing `/broadcast` events, publisher/receiver roles and single-program media behavior remain. Receiver-first joins, branch repair and shallowest available donor selection are shared with conference distribution. The old array-versus-count comparison is removed with the old donor functions.

`web/js/tools/webrtc/BroadcastTracks.js` is the common raw-track sender lifecycle. The original `broadcast.js` uses its legacy one-audio/one-video program adapter through the two existing Qbix loaders. Standalone webcast clients without the new helper retain the original sender implementation. Conference senders are keyed by original member/source, not by kind, so independent cameras and displays coexist. UI display clones are never used as relay tracks.

Limited conferencing maintains a membership-owned, bidirectional backbone with stable edge IDs; the existing directed negotiation uses two PCs per backbone link. Active publishers receive direct peer-to-peer links to one another. During the final configurable prewarm window (10 seconds by default), a real microphone reservation adds direct receive candidates from every active stage publisher to the incoming speaker without making that speaker a publisher or reparenting any audience node. The normal tree route remains primary while the candidate connects and decodes. For that short interval an origin may have one primary and one candidate route; the candidate becomes primary only after the browser completes its local replacement and sends an authenticated, incarnation-scoped commit. Direct publisher feeds are preferred; tree paths can repair failed direct links. Promotions and demotions change origin routing and direct overlay edges, not the physical audience backbone. A blocked backbone link is repaired using the shared donor planner. A failed link is eligible again after ten seconds, but a healthy repaired tree need not switch back. An entirely disconnected network cannot be repaired by topology alone.

For a connected healthy tree with N members, K active publishers and R simultaneously warming microphone reservations, at most `2*(N-1)+K*(K-1)+K*R` directed PCs are needed (some direct edges overlap the backbone). Webcast alone uses N-1 directed links. The per-origin conference depth is bounded by the backbone diameter; a fresh balanced fanout-three webcast reaches 1,000 members in six hops. The simulation with 1,000 conference members and four arbitrary publishers used 2,010 directed PCs and seven maximum hops. The graph simulation is not a live capacity measurement. Sparse blocked networks can require additional repair links or remain unreachable. Relays still decode/re-encode, and may forward every active media source to their children. Mobile preference and recent advisory candidate-pair RTT/available outgoing bitrate break equal-depth donor ties; estimates are not measured end-to-end capacity or trusted authorization. Reports are bounded, rate limited and expire after 60 seconds; they do not reparent intact branches.

## Installation

Base commit: `a7c7abdff0adcf2c1ef6ce379b165bc6e01ae9ef`. Apply the cumulative patch from the Media root (`git apply --check` first), or overlay the `Media/` directory from the ZIP on the existing plugin. Do not apply both. Review local modifications first. The following original upstream files are deliberately not copied into the overlay; the combined installer verifies their exact Git blob IDs before changing any of them:

| Original file | Git blob |
|---|---|
| `classes/Media/WebRTC/limitsManager.js` | `80d6628e2b7a04e95621ed4efb1e8daae3d96588` |
| `web/js/tools/webrtc/video.js` | `7e3ac6dc0ca69fd298759e96a0191a4e83eb7bb3` |
| `classes/Media/WebRTC/WebcastServer.js` | `39c1bfba7da7be7564a10e9711b4ec038012a2ef` |
| `web/js/tools/webrtc/broadcast.js` | `c03f84384ebdd02ee7cabb934f70bc104bdd6592` |
| `web/js/tools/webrtc/livestream.js` | `f3e52a9fa7e441381f0a51e86c63d48716147096` |
| `web/js/tools/webrtc/livestreamingEditor/PeerToPeerStreaming.js` | `bfa5c55e022f5d1d05dfd27a31c5a51eefc8779b` |

From the Media root on a complete checkout:

```sh
# Optional original-source service-double harnesses (before installation).
node tests/webrtc-limited/upstream-allocator.cjs
node tests/webrtc-limited/upstream-webcast.cjs
# Verify all six original files and transforms before modifying any.
node tests/webrtc-limited/install.cjs --check
node tests/webrtc-limited/install.cjs
node --test tests/webrtc-limited/*.test.js
```

The installer accepts already-instrumented v14 allocator/video files if the pinned original is available in local Git and the transformed bytes match exactly. It refuses unrelated edits and attempts rollback of completed writes if a later write fails. Use a clean Git worktree or backup. It does not fetch or commit anything. The four new webcast transforms were checked against the exact GitHub blobs in a separate V8 isolate; the original WebcastServer join and repair paths were executed with service doubles there. The six-file installer itself could not run on the incomplete local overlay. The overlay/patch includes the installer; applying the patch alone does not instrument these six files.

Merge into `local/app.json` (replace `publisher_room` with the actual room key):

```json
{"Media":{"webrtc":{"limitedTestRooms":["publisher_room"],"limitedPreviewRooms":["publisher_room"],"limitedStagePrewarmMs":10000}}}
```

Shared tree mode is now the default for admitted limited rooms. `limitedTreeRooms` from v14 is redundant; add the room to `limitedDirectRooms` for explicit direct-publisher-only rollback. Omit `limitedPreviewRooms` for strict video limits without extra camera previews. The room stream's `limits` attribute can be:

```json
{"active":true,"audio":2,"video":4,"screen":3,"minimalTimeOfUsingSlot":20000,"timeBeforeForceUserToDisconnect":10000}
```

Use `topology: "limited"` in the conference options. Restart Node and refresh all browser assets together; the route-candidate extension requires limited protocol 5 on both client and server. The 20-member experimental cap remains. Direct script consumers should load `BroadcastTracks.js` before `DirectedTransport.js` (the normal Qbix loaders do this; DirectedTransport can also request it via Q.addScript). A missing screen budget defaults to video; zero disables screens. A mic-only publisher still consumes an avatar/video slot. Each participant can publish one display plus camera and microphone. Screen system audio is excluded. Queued displays remain local until granted; preview and frozen camera frames require explicit consent. Screen frames are not retained. The stage uses a configurable 10-second prewarm (`Media.webrtc.limitedStagePrewarmMs`), incoming/outgoing countdowns and recent-participant strip.

The normal behavior catches an incoming speaker up by switching to decoded direct media during the countdown; it does not time-stretch live WebRTC media. To opt into retaining the participant's existing audience-tree latency instead, set the following falsy-default option:

```json
{"Media":{"webrtc":{"limitedStagePreserveDelay":true}}}
```

This suppresses countdown direct-route candidates without changing the microphone reservation or granting media early. It applies to shared-tree rooms; direct-only rooms have no indirect audience path to preserve. The amount of retained latency is whatever the participant's existing tree route produces, not a fixed or server-injected delay.

## Verification

```sh
for suite in stage_browser snapshot_browser conference_stage_browser preview_sender_browser screen_stage_browser screen_sender_browser app_screen_browser webcast_sender_browser unified_transport_browser; do
  python tests/webrtc-limited/$suite.py || exit 1
done
# Actual ICE/DTLS, synthetic sources; run on a machine with browser networking:
python tests/webrtc-limited/unified_transport_browser.py --live
python tests/webrtc-limited/browser_test.py
python tests/webrtc-limited/live_screens_browser.py
```

The deterministic Node suite includes route-handoff tests that delay candidate usability, hold the replacement callback open, verify the old display remains live until replacement completes, atomically switch a speaker's audio and video, authenticate the signaling commit, and prove that playback rejection rolls back without a commit. The unified browser test runs the actual Node topology planner, actual browser transport and real Chromium canvas/audio tracks, with an in-memory peer connection double that delivers cloned tracks. It now also withholds direct candidate offers, verifies that every old logical source stays selected, releases the candidates, waits for decoded-frame replacements and asserts that no selected source is removed during commit. It checks eight participants, two microphones, one camera and two screens, original source identity, relay/display isolation, unchanged backbone PC identities, handoff, link failure, departure, join, screen-only stop and data routing. It is not a real ICE/RTP call. The `--live` option replaces only the peer connection double with actual RTCPeerConnection and is a runnable real-network acceptance fixture. In this environment Chromium was unavailable and its download endpoint was blocked, so the strengthened browser fixture was syntax-checked but could not be executed. The complete Qbix Platform/app and Socket.IO dependencies are also not present. No authenticated Qbix call, actual display chooser, production webcast playback, recording, Safari/Cordova, TURN or geographically distributed relay performance is certified.

## Before production

Run the above on a complete Qbix app with actual authenticated users. Test legacy single-publisher webcast (including receiver-first join, publisher/relay departures, parallel webcast switching and recording), ordinary mesh calls, and limited tree calls. Verify actual decoded video/audio, concurrent displays, countdowns, cancellation, access changes, reconnect, forced expiry, TURN, restrictive networks, and mobile/Safari. The transport now enforces make-before-break logically: candidate audio is crossfaded, candidate video must decode before the shared display stream drops the old track, callback failure retains the old tree route, and the server retires that route only after commit. Actual device/browser rendering still requires the browser acceptance run above; this is not a claim of sample-perfect synchronization on every platform. Runtime limit changes still suspend experimental grants and require room restart. Do not raise the 20-member ceiling until real-network tests establish capacity. Browser relay is not an encoded SFU.

Rollback limited rooms by using `limitedDirectRooms` or removing them from `limitedTestRooms` and restarting Node. To roll back the webcast extraction, restore the four webcast files from the reviewed pinned baseline (and refresh assets); to remove all experimental code, revert the overlay and all six guarded installer changes. Never overwrite unrelated local changes.
