/**
 * Per-peer video quality for WebRTC rooms (mesh) and broadcast trees.
 *
 * Every receiver tells every sender, over the data channel, how large it displays each of that
 * sender's video streams ("videoQualityHints", see PROTOCOL.md). Every sender then fits each copy
 * it encodes to what its receiver displays, within an upload budget, using
 * RTCRtpSender.setParameters() (scaleResolutionDownBy, maxBitrate, maxFramerate, active).
 *
 * Receiver side, once a second and whenever a tile is resized or scrolled:
 *   - measure the element that shows each remote video, and whether it is visible at all
 *   - if all requested streams together exceed what this device should download, or decoding
 *     falls behind, attach a kbps cap to each request
 *   - when the layout follows the speaker, ask for recent speakers at a larger "standby" size
 *   - a relay (broadcast tree) adds what the viewers below it asked for, and never pauses
 * Sender side, once a second and whenever hints arrive:
 *   - allocate the upload budget across every (local video, receiver) pair (VideoQuality.allocate)
 *   - favor the receiver's main tile, screen shares, receivers who asked to speak, and recorders
 *   - shrink the budget while the encoder is CPU-limited; enlarge it while this person is speaking
 *   - raise the frame rate of a screen share while its content is moving
 *   - cap Opus audio, and never pause audio
 *
 * VideoQuality.allocate and VideoQuality.mergeHints are pure and can be tested without a browser.
 *
 * @module Media
 * @class Media.WebRTC.VideoQuality
 */
(function (factory) {
    var VideoQuality = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = VideoQuality;
    }
    if (typeof Q !== 'undefined' && Q.Media) {
        Q.Media.VideoQuality = VideoQuality; // pages without the WebRTC tool (e.g. a livestream viewer) use this
        if (Q.Media.WebRTC) {
            Q.Media.WebRTC.VideoQuality = VideoQuality;
        }
    }
})(function () {

    var VideoQuality = {};

    /**
     * Version of the size-report protocol this file implements. Clients announce it in the
     * "info" they send when joining a room (info.protocol.videoQuality).
     * @property PROTOCOL_VERSION
     * @type {Number}
     */
    VideoQuality.PROTOCOL_VERSION = 1;

    /**
     * Default options. Override any of them with the "videoQuality" option of the room client,
     * which WebRTC.js fills from the Media/webrtc/videoQuality config.
     * @property defaults
     * @type {Object}
     */
    VideoQuality.defaults = {
        uploadBudgetKbps: 2500,           // total video upload a desktop sender aims for, across all peers
        mobileUploadBudgetKbps: 1200,     // same, for phones and tablets
        speakerBudgetMultiplier: 1.6,     // the current dominant speaker gets this much more budget
        downloadBudgetKbps: 8000,         // total video a desktop receiver asks for, across all senders
        mobileDownloadBudgetKbps: 3000,   // same, for phones and tablets
        cellularDownloadBudgetKbps: 1500, // same, when the browser reports a cellular or slow connection
        cameraMaxHeight: 720,             // never send a camera copy whose short side is larger than this
        screenMaxWidth: 1920,             // never send a screen-share copy wider than this
        screenMaxFramerate: 10,           // screen shares of text and slides: resolution matters more than motion
        screenMotionMaxFramerate: 30,     // screen shares whose content is moving (e.g. a video being played)
        thumbnailMaxFramerate: 15,        // camera copies smaller than thumbnailMaxHeight run at this frame rate
        thumbnailMaxHeight: 240,
        standbySpeakers: 2,               // when the layout follows the speaker, recent speakers kept at standby size
        captureWidth: 1280,               // ideal camera capture size; senders scale down per peer from here
        captureHeight: 720,
        captureFrameRate: 30,
        audioMaxBitrateKbps: 32,          // Opus speech is clear at 32 kbps; 0 leaves the browser default
        disableAudioDtx: false,           // true keeps Opus sending packets during silence
        codecPreference: 'auto',          // 'auto', 'vp8', 'vp9', 'h264', 'av1', or 'none' to keep the browser order
        encodeOncePerTier: false,         // experimental (tierStreams.js): encode the camera once per size, not once per peer
        hintIntervalMs: 1000,
        hintKeepaliveMs: 5000,
        hintTtlMs: 15000,                 // a sender ignores hints older than this and falls back to defaults
        applyIntervalMs: 1000,
        statsIntervalMs: 2000,
        disable: false,                   // true turns the whole controller off
        keepVideoInBackgroundTab: false,  // true keeps receiving video while the page is in a background tab
        debug: false
    };

    /**
     * Downscale factors a sender may use. Each step is roughly a halving of pixels or less.
     * @property ladder
     * @type {Array}
     */
    VideoQuality.ladder = [1, 1.5, 2, 3, 4, 6, 8];

    /**
     * Smallest short side (in pixels) that a copy may be scaled down to.
     * @property minShortSide
     * @type {Number}
     */
    VideoQuality.minShortSide = 90;

    /**
     * Merge user options over the defaults. Arrays (PHP's empty config) are treated as empty objects.
     * @method options
     * @static
     * @param {Object} [options]
     * @return {Object}
     */
    VideoQuality.options = function (options) {
        var result = {};
        var key;
        for (key in VideoQuality.defaults) {
            result[key] = VideoQuality.defaults[key];
        }
        if (options && typeof options === 'object' && !Array.isArray(options)) {
            for (key in options) {
                if (options[key] !== null && options[key] !== undefined) {
                    result[key] = options[key];
                }
            }
        }
        return result;
    };

    /**
     * Rough upper bound of the bitrate a copy needs, in kbps.
     * Camera: about 220 kbps at 320x180@30, 600 at 640x360, 1700 at 1280x720.
     * Still screen content compresses far better, so it gets its own, flatter curve.
     * @method estimateKbps
     * @static
     * @param {Number} width
     * @param {Number} height
     * @param {Number} fps
     * @param {Boolean} [isStillScreen] screen share whose content is not moving
     * @return {Number}
     */
    VideoQuality.estimateKbps = function (width, height, fps, isStillScreen) {
        var pixels = Math.max(1, width * height);
        var kbps;
        if (isStillScreen) {
            kbps = 1100 * Math.pow(pixels / (1920 * 1080), 0.7) * Math.pow(Math.max(fps, 1) / 10, 0.3);
        } else {
            kbps = 220 * Math.pow(pixels / (320 * 180), 0.737) * Math.pow(Math.max(fps, 1) / 30, 0.6);
        }
        return Math.max(50, Math.round(kbps));
    };

    /**
     * The downscale factor that makes the source just cover the display box.
     * With object-fit "contain" the whole frame must fit inside the box, so the larger ratio wins;
     * with "cover" (or "fill") the frame must fill the box, so the smaller ratio wins.
     * @method desiredScale
     * @static
     * @param {Number} srcW
     * @param {Number} srcH
     * @param {Number} boxW display width in device pixels
     * @param {Number} boxH display height in device pixels
     * @param {String} [fit] "contain" or anything else
     * @return {Number} at least 1
     */
    VideoQuality.desiredScale = function (srcW, srcH, boxW, boxH, fit) {
        if (!boxW || !boxH || !srcW || !srcH) {
            return 1;
        }
        var sx = srcW / boxW;
        var sy = srcH / boxH;
        var s = (fit === 'contain') ? Math.max(sx, sy) : Math.min(sx, sy);
        return Math.max(1, s);
    };

    function _rungsFor(item) {
        var srcW = item.srcW;
        var srcH = item.srcH;
        var short = Math.min(srcW, srcH);
        var minScale = 1;
        if (item.isScreen) {
            if (item.maxWidth && Math.max(srcW, srcH) > item.maxWidth) {
                minScale = Math.max(srcW, srcH) / item.maxWidth;
            }
        } else if (item.maxHeight && short > item.maxHeight) {
            minScale = short / item.maxHeight;
        }
        var rungs = [];
        if (VideoQuality.ladder.indexOf(minScale) === -1) {
            rungs.push(minScale);
        }
        for (var i = 0; i < VideoQuality.ladder.length; i++) {
            var s = VideoQuality.ladder[i];
            if (s < minScale) {
                continue;
            }
            if (rungs.length && short / s < VideoQuality.minShortSide) {
                break;
            }
            rungs.push(s);
        }
        rungs.sort(function (a, b) { return a - b; });
        return rungs;
    }

    function _fpsFor(item, scale, options) {
        var srcFps = item.srcFps > 0 ? item.srcFps : 30;
        if (item.isScreen) {
            return Math.min(srcFps, item.motion ? options.screenMotionMaxFramerate : options.screenMaxFramerate);
        }
        var short = Math.min(item.srcW, item.srcH) / scale;
        if (!item.main && !item.full && !item.speak && short < options.thumbnailMaxHeight) {
            return Math.min(srcFps, options.thumbnailMaxFramerate);
        }
        return Math.min(srcFps, 30);
    }

    function _floorShortSide(item) {
        if (item.full) {
            return 360;
        }
        if (item.isScreen) {
            return item.main ? 540 : VideoQuality.minShortSide;
        }
        if (item.main || item.speak) {
            return 270;
        }
        if (item.standby) {
            return 180;
        }
        return VideoQuality.minShortSide;
    }

    function _weight(item) {
        if (item.full) {
            return 8;
        }
        if (item.isScreen) {
            return item.main ? 4 : 2;
        }
        if (item.main || item.speak) {
            return 3;
        }
        return item.standby ? 2 : 1;
    }

    function _cost(state, options) {
        var item = state.item;
        var scale = state.rungs[state.index];
        var fps = _fpsFor(item, scale, options);
        return VideoQuality.estimateKbps(item.srcW / scale, item.srcH / scale, fps, item.isScreen && !item.motion);
    }

    /**
     * Decide, for every (local video track, remote receiver) pair, what to send.
     *
     * Each item starts at the scale its receiver asked for (the smallest copy that still covers the
     * displayed box), lowered further if the receiver capped the bitrate. While the total is over
     * budget, the item with the highest cost per unit of priority steps down one rung of the ladder,
     * never below its floor. Hidden items are turned off.
     *
     * @method allocate
     * @static
     * @param {Object} input
     * @param {Number} input.budgetKbps
     * @param {Array} input.items Each item is an object with
     *   id, isScreen, srcW, srcH, srcFps, visible, boxW, boxH, fit,
     *   main (largest tile), full (recorder or compositor), speak (receiver asked to speak),
     *   standby (recent speaker kept ready), motion (moving screen content), capKbps (receiver's cap)
     * @param {Object} [options] see VideoQuality.defaults
     * @return {Object} map from item id to
     *   {active, scale, width, height, maxFramerate, maxBitrate (bps), kbps}
     */
    VideoQuality.allocate = function (input, options) {
        options = VideoQuality.options(options);
        var result = {};
        var states = [];
        var items = input.items || [];
        var total = 0;
        var i, item, state, r;

        for (i = 0; i < items.length; i++) {
            item = Object.assign({}, items[i]);
            item.srcW = item.srcW > 0 ? item.srcW : 640;
            item.srcH = item.srcH > 0 ? item.srcH : 480;
            item.maxHeight = item.isScreen ? null : options.cameraMaxHeight;
            item.maxWidth = item.isScreen ? options.screenMaxWidth : null;

            if (!item.visible && !item.full) {
                result[item.id] = { active: false, scale: null, width: 0, height: 0, maxFramerate: null, maxBitrate: null, kbps: 0 };
                continue;
            }

            var rungs = _rungsFor(item);
            var desired = item.full ? 1 : VideoQuality.desiredScale(item.srcW, item.srcH, item.boxW, item.boxH, item.fit);
            // thumbnails may be up to 15% smaller than their tile; the main tile and screen shares get no less than their size
            var tolerance = (item.main || item.isScreen) ? 1 : 1.15;
            var index = 0;
            for (r = 0; r < rungs.length; r++) {
                if (rungs[r] <= desired * tolerance + 1e-6) {
                    index = r;
                }
            }
            var floorShort = _floorShortSide(item);
            var srcShort = Math.min(item.srcW, item.srcH);
            var floor = index;
            for (r = index; r < rungs.length; r++) {
                if (srcShort / rungs[r] >= Math.min(floorShort, srcShort)) {
                    floor = r;
                }
            }
            state = { item: item, rungs: rungs, index: index, floor: floor, weight: _weight(item) };
            state.cost = _cost(state, options);
            // the receiver's own cap (what it can download or decode) overrides priorities and floors
            while (item.capKbps > 0 && state.cost > item.capKbps && state.index < rungs.length - 1) {
                state.index++;
                state.cost = _cost(state, options);
            }
            if (state.floor < state.index) {
                state.floor = state.index;
            }
            total += state.cost;
            states.push(state);
        }

        var budget = input.budgetKbps > 0 ? input.budgetKbps : Infinity;
        while (total > budget) {
            var pick = null;
            for (i = 0; i < states.length; i++) {
                state = states[i];
                if (state.index >= state.floor) {
                    continue;
                }
                if (!pick || state.cost / state.weight > pick.cost / pick.weight) {
                    pick = state;
                }
            }
            if (!pick) {
                break; // everything is at its floor; congestion control takes it from here
            }
            total -= pick.cost;
            pick.index++;
            pick.cost = _cost(pick, options);
            total += pick.cost;
        }

        for (i = 0; i < states.length; i++) {
            state = states[i];
            item = state.item;
            var scale = state.rungs[state.index];
            result[item.id] = {
                active: true,
                scale: Math.round(scale * 1000) / 1000,
                width: Math.round(item.srcW / scale),
                height: Math.round(item.srcH / scale),
                maxFramerate: _fpsFor(item, scale, options),
                maxBitrate: state.cost * 1000,
                kbps: state.cost
            };
        }
        return result;
    };

    /**
     * Combine several hints for the same stream into one: the largest size, visible if anyone shows it,
     * and every priority flag anyone set. A relay in a broadcast tree sends its donor the merge of its
     * own hint and the hints of the viewers it feeds.
     * @method mergeHints
     * @static
     * @param {Array} hints objects in the wire format {t, w, h, v, m, f, c, k, s, p}
     * @return {Object|null}
     */
    VideoQuality.mergeHints = function (hints) {
        var out = null;
        for (var i = 0; i < hints.length; i++) {
            var h = hints[i];
            if (!h) {
                continue;
            }
            if (!out) {
                out = { t: h.t, w: 0, h: 0, v: 0, m: 0, f: 0, c: 1, k: null, s: 0, p: 0 };
            }
            var unsized = !h.w || !h.h; // 0x0 means "full size"
            out.w = (out.w === -1 || unsized) ? -1 : Math.max(out.w, h.w);
            out.h = (out.h === -1 || unsized) ? -1 : Math.max(out.h, h.h);
            out.v = (out.v || h.v) ? 1 : 0;
            out.m = (out.m || h.m) ? 1 : 0;
            out.f = (out.f || h.f) ? 1 : 0;
            out.s = (out.s || h.s) ? 1 : 0;
            out.p = (out.p || h.p) ? 1 : 0;
            out.c = (out.c && h.c) ? 1 : 0; // "cover" needs at least as many pixels as "contain"
            out.k = (out.k === 0 || !h.k) ? 0 : Math.max(out.k || 0, h.k); // anyone uncapped means uncapped
        }
        if (out) {
            if (out.w === -1 || out.h === -1) {
                out.w = 0;
                out.h = 0;
            }
            if (!out.k) {
                delete out.k;
            }
        }
        return out;
    };

    /**
     * Reasons, by name, for which this page needs full-quality video from everyone,
     * when it cannot say what size it needs. Kept on the class so it survives a reconnect
     * that replaces the room client.
     * @property fullQualityRequests
     * @type {Object}
     */
    VideoQuality.fullQualityRequests = {};

    /**
     * Sizes at which this page draws remote videos outside the call UI, by reason, then by stream id,
     * e.g. the livestream composer's rectangles in its 1920x1080 canvas.
     * @property extraSizes
     * @type {Object}
     */
    VideoQuality.extraSizes = {};

    /**
     * Ask every sender for full-quality video (or withdraw the request).
     * @method requireFullQuality
     * @static
     * @param {String} reason any name, e.g. "livestreamComposer"
     * @param {Boolean} required
     */
    VideoQuality.requireFullQuality = function (reason, required) {
        if (required) {
            VideoQuality.fullQualityRequests[reason] = true;
        } else {
            delete VideoQuality.fullQualityRequests[reason];
        }
        _refreshAll();
    };

    /**
     * Report the sizes at which this page draws remote videos outside the call UI.
     * Each remote video is then requested at the larger of its tile and these sizes,
     * and is never paused while it appears here.
     * @method setExtraSizes
     * @static
     * @param {String} reason any name, e.g. "livestreamComposer"
     * @param {Object|null} sizes map from stream id to {width, height} in canvas pixels; null to clear
     */
    VideoQuality.setExtraSizes = function (reason, sizes) {
        if (sizes) {
            VideoQuality.extraSizes[reason] = sizes;
        } else {
            delete VideoQuality.extraSizes[reason];
        }
        _refreshAll();
    };

    function _fullQualityRequested() {
        for (var k in VideoQuality.fullQualityRequests) {
            if (VideoQuality.fullQualityRequests[k]) {
                return true;
            }
        }
        return false;
    }

    function _extraSizeFor(streamId) {
        var best = null;
        for (var reason in VideoQuality.extraSizes) {
            var s = VideoQuality.extraSizes[reason] && VideoQuality.extraSizes[reason][streamId];
            if (s && (!best || s.width * s.height > best.width * best.height)) {
                best = s;
            }
        }
        return best;
    }

    function _withIdeal(value, ideal) {
        if (value == null) {
            return { ideal: ideal };
        }
        if (typeof value === 'object' && value.ideal == null && value.exact == null) {
            var v = {};
            for (var k in value) {
                v[k] = value[k];
            }
            v.ideal = ideal;
            if (v.max != null && v.ideal > v.max) {
                v.ideal = v.max;
            }
            if (v.min != null && v.ideal < v.min) {
                v.ideal = v.min;
            }
            return v;
        }
        return value; // a number or an object with exact/ideal: the caller decided
    }

    /**
     * Camera constraints that ask for the ideal capture size without ever failing.
     * Keeps deviceId, groupId and anything else already in the constraints. Adds an ideal
     * width and height (also inside existing min/max ranges), and caps the frame rate.
     * Without an ideal, browsers pick their default of 640x480.
     * @method cameraConstraints
     * @static
     * @param {Object|Boolean} [base] existing video constraints, or true
     * @param {Object} [options] see VideoQuality.defaults
     * @return {Object}
     */
    VideoQuality.cameraConstraints = function (base, options) {
        options = VideoQuality.options(options);
        var c = {};
        if (base && typeof base === 'object') {
            for (var k in base) {
                c[k] = base[k];
            }
        }
        c.width = _withIdeal(c.width, options.captureWidth);
        c.height = _withIdeal(c.height, options.captureHeight);
        if (c.frameRate == null) {
            c.frameRate = { ideal: options.captureFrameRate, max: options.captureFrameRate };
        }
        return c;
    };

    /**
     * What this client announces about itself when joining, so peers can pick codecs and know
     * that it sends size reports. Merge into the "info" object of the join message.
     * @method localInfo
     * @static
     * @return {Object}
     */
    VideoQuality.localInfo = function (options) {
        var connection = (typeof navigator !== 'undefined') && (navigator.connection || navigator.mozConnection || navigator.webkitConnection);
        var protocol = { videoQuality: VideoQuality.PROTOCOL_VERSION };
        if (VideoQuality.options(options).encodeOncePerTier && VideoQuality.TierStreams && VideoQuality.TierStreams.supported()) {
            protocol.tierStreams = 1;
        }
        return {
            protocol: protocol,
            cores: (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || null,
            connectionType: connection && connection.type ? connection.type : null
        };
    };

    /**
     * The video codec both sides of a connection should prefer. Each side sends with the codec the
     * other side lists first, so both sides must compute the same answer from the same facts:
     * H.264 if either side is a phone or Safari (hardware encoders, battery), VP9 if both are
     * desktops with at least 4 cores (about a third less bitrate than VP8), VP8 otherwise.
     * @method pairCodec
     * @static
     * @param {Object} localInfo this client's info (isMobile, browserName, cores)
     * @param {Object} remoteInfo the other side's info
     * @param {Object} [options] see VideoQuality.defaults (codecPreference)
     * @return {String|null} "vp8", "vp9", "h264", "av1", or null to keep the browser's order
     */
    VideoQuality.pairCodec = function (localInfo, remoteInfo, options) {
        options = VideoQuality.options(options);
        var pref = options.codecPreference;
        if (pref === 'none' || !pref) {
            return null;
        }
        if (pref !== 'auto') {
            return pref;
        }
        localInfo = localInfo || {};
        remoteInfo = remoteInfo || {};
        if (!remoteInfo.protocol) {
            return null; // the other side runs older code; keep the browser's order on both sides
        }
        var appleOrPhone = function (info) {
            return !!info.isMobile || info.browserName === 'Safari';
        };
        if (appleOrPhone(localInfo) || appleOrPhone(remoteInfo)) {
            return 'h264';
        }
        if ((localInfo.cores || 0) >= 4 && (remoteInfo.cores || 0) >= 4) {
            return 'vp9';
        }
        return 'vp8';
    };

    var _mimeTypes = { vp8: 'video/VP8', vp9: 'video/VP9', h264: 'video/H264', av1: 'video/AV1' };

    /**
     * Put the chosen codec first on every video transceiver of a connection that has not been set
     * yet. Call before createOffer and createAnswer. Takes effect at that negotiation.
     * @method preferCodec
     * @static
     * @param {RTCPeerConnection} pc
     * @param {String|null} codec from pairCodec
     * @return {Boolean} whether any transceiver was changed
     */
    VideoQuality.preferCodec = function (pc, codec) {
        if (!codec || !pc || typeof pc.getTransceivers !== 'function' || typeof RTCRtpReceiver === 'undefined'
            || !RTCRtpReceiver.getCapabilities || typeof RTCRtpTransceiver === 'undefined'
            || typeof RTCRtpTransceiver.prototype.setCodecPreferences !== 'function') {
            return false;
        }
        var caps = RTCRtpReceiver.getCapabilities('video');
        var mime = _mimeTypes[codec];
        if (!caps || !mime) {
            return false;
        }
        var first = caps.codecs.filter(function (c) { return c.mimeType === mime; });
        if (!first.length) {
            return false;
        }
        if (codec === 'h264') {
            // packetization-mode=1 and constrained baseline first: what hardware encoders produce
            first.sort(function (a, b) {
                var sa = (a.sdpFmtpLine || '');
                var sb = (b.sdpFmtpLine || '');
                var score = function (s) {
                    return (s.indexOf('packetization-mode=1') !== -1 ? 2 : 0) + (s.indexOf('42e01f') !== -1 ? 1 : 0);
                };
                return score(sb) - score(sa);
            });
        } else if (codec === 'vp9') {
            first.sort(function (a, b) {
                return ((a.sdpFmtpLine || '').indexOf('profile-id=0') !== -1 ? -1 : 0)
                    - ((b.sdpFmtpLine || '').indexOf('profile-id=0') !== -1 ? -1 : 0);
            });
        }
        var ordered = first.concat(caps.codecs.filter(function (c) { return c.mimeType !== mime; }));
        var changed = false;
        pc.getTransceivers().forEach(function (t) {
            if (t.stopped || !t.receiver || !t.receiver.track || t.receiver.track.kind !== 'video' || t._videoQualityCodec === codec) {
                return;
            }
            try {
                t.setCodecPreferences(ordered);
                t._videoQualityCodec = codec;
                changed = true;
            } catch (e) {}
        });
        return changed;
    };

    /**
     * Turn on Opus DTX in a session description: while a microphone is silent, the other side
     * sends a packet every 400 ms instead of every 20 ms. Silence is still heard as silence.
     * @method withOpusDtx
     * @static
     * @param {String} sdp
     * @return {String}
     */
    VideoQuality.withOpusDtx = function (sdp) {
        if (typeof sdp !== 'string') {
            return sdp;
        }
        var match = sdp.match(/a=rtpmap:(\d+) opus\/48000/i);
        if (!match) {
            return sdp;
        }
        var pt = match[1];
        var fmtp = new RegExp('(a=fmtp:' + pt + ' )([^\\r\\n]*)');
        if (fmtp.test(sdp)) {
            return sdp.replace(fmtp, function (all, head, params) {
                return params.indexOf('usedtx=') !== -1 ? all : head + params + ';usedtx=1';
            });
        }
        return sdp.replace(new RegExp('(a=rtpmap:' + pt + ' opus/48000[^\\r\\n]*\\r?\\n)', 'i'), '$1a=fmtp:' + pt + ' usedtx=1\r\n');
    };

    var _controllers = [];

    function _refreshAll() {
        for (var i = 0; i < _controllers.length; i++) {
            _controllers[i].refresh();
        }
    }

    /**
     * Runs the receiver and sender loops for one room client (mesh) or broadcast client (tree).
     * @class Media.WebRTC.VideoQuality.Controller
     * @constructor
     * @param {Object} client
     * @param {Function} client.localParticipant
     * @param {Function} client.roomParticipants
     * @param {Function} client.sendTo function (participant, type, content) returns true if sent
     * @param {Function} client.dispatchTrackMuted function (track, participant)
     * @param {Function} [client.downstreamHints] function (track, participant) returns the merged hint of
     *   viewers this client relays the track to, or null. A track with downstream hints is never paused.
     * @param {Function} [client.sourceFor] function (mediaStreamTrack, participant) returns {stream, isScreen}
     *   for a track this client sends but did not capture (e.g. a relayed track)
     * @param {Function} [client.log]
     * @param {Boolean} [client.isMobile]
     * @param {Object} [options] see VideoQuality.defaults
     */
    VideoQuality.Controller = function (client, options) {
        this.client = client;
        this.options = VideoQuality.options(options);
        this.applied = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
        this.capabilities = { degradationPreference: true, maxFramerate: true };
        this.lastAllocation = {};
        this.lastHints = {};
        this.dominant = false;
        this.followSpeaker = false;
        this.speech = { local: 0, remoteMax: 0, hits: 0, misses: 0, spokeAt: {} };
        this.cpuFactor = 1;
        this.cpuCalm = 0;
        this.decodeFactor = 1;
        this.decodeCalm = 0;
        this.motion = {};
        this.stats = { peers: {}, at: 0 };
        this.timers = [];
        this.started = false;
        this.observed = (typeof WeakSet !== 'undefined') ? new WeakSet() : null;
        this.tierSenders = {};   // local track id -> TierStreams.Sender
        this.tierReceivers = {}; // participant sid -> TierStreams.Receiver
    };

    var Cp = VideoQuality.Controller.prototype;

    // whether this client and that participant both use tier streams (experimental, tierStreams.js)
    Cp._tiersWith = function (participant) {
        var TS = VideoQuality.TierStreams;
        return !!(this.options.encodeOncePerTier && TS && TS.supported() && participant.sid !== 'recording'
            && participant.localInfo && participant.localInfo.protocol && participant.localInfo.protocol.tierStreams);
    };

    // receiver side: decode the tier stream a participant sends us, and hand the track to the client
    Cp._ensureTierReceiver = function (participant) {
        if (this.tierReceivers[participant.sid] || !this._tiersWith(participant)) {
            return;
        }
        var channel = VideoQuality.TierStreams.channelFor(participant.RTCPeerConnection);
        if (!channel) {
            return;
        }
        var client = this.client;
        this.tierReceivers[participant.sid] = new VideoQuality.TierStreams.Receiver(channel, function (track) {
            if (client.onTierTrack) {
                client.onTierTrack(participant, track);
            }
        });
    };

    Cp.log = function () {
        if (!this.options.debug || !this.client.log) {
            return;
        }
        var args = Array.prototype.slice.call(arguments);
        args[0] = 'videoQuality: ' + args[0];
        this.client.log.apply(null, args);
    };

    /**
     * Start the loops. Does nothing when options.disable is true.
     * @method start
     */
    Cp.start = function () {
        if (this.started || this.options.disable) {
            return;
        }
        this.started = true;
        _controllers.push(this);
        var self = this;
        this.timers.push(setInterval(function () { self.sendHints(); }, this.options.hintIntervalMs));
        this.timers.push(setInterval(function () { self.applyAll(); }, this.options.applyIntervalMs));
        this.timers.push(setInterval(function () { self.pollStats(); }, this.options.statsIntervalMs));
        if (typeof document !== 'undefined') {
            this._onLayout = function () { self.refresh(); };
            document.addEventListener('visibilitychange', this._onLayout);
            document.addEventListener('fullscreenchange', this._onLayout);
            window.addEventListener('resize', this._onLayout);
            if (typeof ResizeObserver !== 'undefined') {
                this.resizeObserver = new ResizeObserver(this._onLayout);
            }
            if (typeof IntersectionObserver !== 'undefined') {
                this.intersectionObserver = new IntersectionObserver(this._onLayout, { threshold: [0, 0.01] });
            }
        }
    };

    /**
     * Stop the loops.
     * @method stop
     */
    Cp.stop = function () {
        for (var i = 0; i < this.timers.length; i++) {
            clearInterval(this.timers[i]);
        }
        this.timers = [];
        var index = _controllers.indexOf(this);
        if (index !== -1) {
            _controllers.splice(index, 1);
        }
        if (this._onLayout && typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', this._onLayout);
            document.removeEventListener('fullscreenchange', this._onLayout);
            window.removeEventListener('resize', this._onLayout);
        }
        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }
        if (this.intersectionObserver) {
            this.intersectionObserver.disconnect();
            this.intersectionObserver = null;
        }
        if (typeof WeakSet !== 'undefined') {
            this.observed = new WeakSet();
        }
        for (var t in this.tierSenders) {
            this.tierSenders[t].stop();
        }
        for (var r in this.tierReceivers) {
            this.tierReceivers[r].stop();
        }
        this.tierSenders = {};
        this.tierReceivers = {};
        this.started = false;
    };

    /**
     * Re-measure and re-apply soon (debounced), e.g. after a layout change.
     * Hints are only sent if they changed, so peers reacting to each other cannot loop.
     * @method refresh
     */
    Cp.refresh = function () {
        if (!this.started || this._refreshTimer) {
            return;
        }
        var self = this;
        this._refreshTimer = setTimeout(function () {
            self._refreshTimer = null;
            self.sendHints();
            self.applyAll();
        }, 150);
    };

    /**
     * Re-apply sender parameters soon (debounced), e.g. after hints arrive.
     * @method refreshSenders
     */
    Cp.refreshSenders = function () {
        if (!this.started || this._applyTimer) {
            return;
        }
        var self = this;
        this._applyTimer = setTimeout(function () {
            self._applyTimer = null;
            self.applyAll();
        }, 100);
    };

    /**
     * Tell the controller whether the layout enlarges whoever is speaking, so it keeps recent
     * speakers at a larger standby size and the switch is sharp immediately.
     * @method setFollowSpeaker
     * @param {Boolean} follow
     */
    Cp.setFollowSpeaker = function (follow) {
        follow = !!follow;
        if (this.followSpeaker !== follow) {
            this.followSpeaker = follow;
            this.refresh();
        }
    };

    // ------------------------------------------------------------------
    // Receiver side
    // ------------------------------------------------------------------

    function _rendered(el) {
        if (!el || !el.isConnected || !el.getClientRects || el.getClientRects().length === 0) {
            return null;
        }
        var rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) {
            return null;
        }
        var style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.opacity === '0') {
            return null;
        }
        return { rect: rect, style: style };
    }

    function _inViewport(rect) {
        var margin = 50;
        var vw = window.innerWidth || document.documentElement.clientWidth;
        var vh = window.innerHeight || document.documentElement.clientHeight;
        return rect.right > -margin && rect.bottom > -margin && rect.left < vw + margin && rect.top < vh + margin;
    }

    Cp._observe = function (el) {
        if (!el || !this.observed || this.observed.has(el)) {
            return;
        }
        this.observed.add(el);
        if (this.resizeObserver) {
            this.resizeObserver.observe(el);
        }
        if (this.intersectionObserver) {
            this.intersectionObserver.observe(el);
        }
    };

    /**
     * Find where a remote video track is displayed.
     * Prefers the element that renders the pixels (video, or the canvas used on iOS 17+), and falls
     * back to the tile's container while the UI shows something else in it (e.g. a loader).
     * @method measureTrack
     * @param {Object} track instance of the room client's Track
     * @return {Object} {visible, width, height, area, fit, fullscreen, el}
     */
    Cp.measureTrack = function (track) {
        var hidden = { visible: false, width: 0, height: 0, area: 0 };
        if (typeof document === 'undefined') {
            return hidden;
        }
        var screen = track.parentScreen;
        var container = screen && screen.videoScreen && screen.videoScreen.videoCon;
        var candidates = [track.trackEl];
        if (screen && screen.videoCanvasEl) {
            candidates.push(screen.videoCanvasEl);
        }
        for (var c = 0; c < candidates.length; c++) {
            this._observe(candidates[c]);
        }
        this._observe(container);
        var best = null;
        var bestEl = null;
        for (var i = 0; i < candidates.length; i++) {
            var r = _rendered(candidates[i]);
            if (r && (!best || r.rect.width * r.rect.height > best.rect.width * best.rect.height)) {
                best = r;
                bestEl = candidates[i];
            }
        }
        if (!best && screen && screen.activeScreenType !== 'audio' && container) {
            best = _rendered(container);
            bestEl = container;
        }
        if (!best) {
            // The track is played in another element: a page with its own player (e.g. a livestream viewer),
            // or the Limited-mode speaker stage, which hides the conference's tiles. Such elements are
            // often sized by the video itself (max-width: 100%), which would shrink with every smaller
            // stream, so measure the space the element's container offers instead.
            var videos = document.getElementsByTagName('video');
            for (var v = 0; v < videos.length; v++) {
                var src = videos[v].srcObject;
                if (!src || !src.getVideoTracks || src.getVideoTracks().indexOf(track.mediaStreamTrack) === -1) {
                    continue;
                }
                var parent = videos[v].parentElement;
                this._observe(parent);
                var pr = _rendered(videos[v]) && _rendered(parent);
                if (pr && (!best || pr.rect.width * pr.rect.height > best.rect.width * best.rect.height)) {
                    best = { rect: pr.rect, style: { objectFit: 'contain' } };
                    bestEl = parent;
                }
            }
        }
        var pip = document.pictureInPictureElement && document.pictureInPictureElement === track.trackEl;
        if (pip) {
            return { visible: true, width: 640, height: 360, area: 640 * 360, fit: 'contain', fullscreen: false, el: track.trackEl };
        }
        if (!best) {
            return hidden;
        }
        if (document.visibilityState === 'hidden' && !this.options.keepVideoInBackgroundTab) {
            return hidden;
        }
        if (!_inViewport(best.rect)) {
            return hidden;
        }
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var fs = document.fullscreenElement || document.webkitFullscreenElement;
        return {
            visible: true,
            width: Math.round(best.rect.width * dpr),
            height: Math.round(best.rect.height * dpr),
            area: best.rect.width * best.rect.height,
            fit: (best.style.objectFit === 'contain') ? 'contain' : 'cover',
            fullscreen: !!(fs && fs.contains(bestEl)),
            el: bestEl
        };
    };

    function _quantize(n) {
        return Math.max(16, Math.round(n)); // exact pixels; _hintsDiffer ignores changes under 10%
    }

    function _differs(x, y) {
        return Math.abs(x - y) > 0.1 * Math.max(x, y);
    }

    function _hintsDiffer(a, b) {
        if (!a || !b) {
            return true;
        }
        var ka = Object.keys(a);
        var kb = Object.keys(b);
        if (ka.length !== kb.length) {
            return true;
        }
        for (var i = 0; i < ka.length; i++) {
            var x = a[ka[i]];
            var y = b[ka[i]];
            if (!y || x.v !== y.v || x.m !== y.m || x.f !== y.f || x.c !== y.c || x.s !== y.s || x.p !== y.p) {
                return true;
            }
            if (_differs(x.w, y.w) || _differs(x.h, y.h) || _differs(x.k || 0, y.k || 0)) {
                return true;
            }
        }
        return false;
    }

    /**
     * How much video this device should download in total, in kbps.
     * @method downloadBudgetKbps
     * @return {Number}
     */
    Cp.downloadBudgetKbps = function () {
        var o = this.options;
        var connection = (typeof navigator !== 'undefined') && (navigator.connection || navigator.mozConnection || navigator.webkitConnection);
        var base = this.client.isMobile ? o.mobileDownloadBudgetKbps : o.downloadBudgetKbps;
        if (connection && (connection.saveData || connection.type === 'cellular'
            || ['slow-2g', '2g', '3g'].indexOf(connection.effectiveType) !== -1)) {
            base = Math.min(base, o.cellularDownloadBudgetKbps);
        }
        return Math.round(base * this.decodeFactor);
    };

    /**
     * Measure every remote video track and tell each sender what this page displays.
     * @method sendHints
     * @param {Boolean} [force] send even if nothing changed
     */
    Cp.sendHints = function (force) {
        var client = this.client;
        var participants = client.roomParticipants();
        var full = _fullQualityRequested();
        var measured = [];
        var viewportArea = (typeof window !== 'undefined') ? window.innerWidth * window.innerHeight : 0;
        var now = Date.now();
        var i, j, p;

        for (i = 0; i < participants.length; i++) {
            p = participants[i];
            if (p.isLocal || p.online === false) {
                continue;
            }
            if (p.RTCPeerConnection && this._tiersWith(p)) {
                this._ensureTierReceiver(p); // both sides must open the tier channel for it to connect
            }
            var tracks = p.tracks || [];
            for (j = 0; j < tracks.length; j++) {
                var t = tracks[j];
                if (t.kind !== 'video' || !t.mediaStreamTrack || t.mediaStreamTrack.readyState === 'ended' || !t.stream) {
                    continue;
                }
                var m = full ? { visible: true, width: 0, height: 0, area: 0, full: true } : this.measureTrack(t);
                if (!t._videoQualityFirstSeen) {
                    t._videoQualityFirstSeen = now;
                }
                if (m.visible) {
                    t._videoQualityShown = true;
                } else if (!t._videoQualityShown
                    && !(t.trackEl && t.trackEl.videoWidth > 0 && now - t._videoQualityFirstSeen > 3000)
                    && now - t._videoQualityFirstSeen < 10000) {
                    // A new track must reach the UI (first frame decoded, tile placed) before it may be paused,
                    // otherwise the UI could wait forever for a frame that is never sent. After 10 seconds of
                    // frames the UI has had its chance (e.g. it is in audio view), so it may be paused.
                    m = { visible: true, width: 0, height: 0, area: 0, unplaced: true };
                }
                // drawn somewhere else on this page too (e.g. the livestream composer's canvas)
                var extra = !full && _extraSizeFor(t.stream.id);
                if (extra) {
                    m.visible = true;
                    m.unplaced = false;
                    if (extra.width * extra.height > (m.width || 0) * (m.height || 0)) {
                        m.width = extra.width;
                        m.height = extra.height;
                        m.fit = 'cover';
                    }
                    m.extra = true;
                }
                measured.push({ participant: p, track: t, m: m });
            }
        }

        // The main tile: the only visible remote video, or one at least twice the size of the next
        // and covering a tenth of the viewport. Anything in fullscreen is main.
        var placed = measured.filter(function (x) { return x.m.visible && !x.m.unplaced && !x.m.full; });
        var areas = placed.map(function (x) { return x.m.area; });
        areas.sort(function (a, b) { return b - a; });
        var mainEntry = null;
        for (i = 0; i < measured.length; i++) {
            var mm = measured[i].m;
            mm.main = !!mm.fullscreen || (mm.visible && !mm.unplaced && !mm.full && areas.length > 0 && mm.area === areas[0]
                && (areas.length === 1 || mm.area >= 2 * areas[1]) && mm.area >= 0.1 * viewportArea);
            if (mm.main && !mainEntry) {
                mainEntry = measured[i];
            }
        }

        // When the layout follows the speaker, keep the most recent speakers at half the main tile's
        // size, so when the layout switches to them their stream is already sharp.
        if (this.followSpeaker && mainEntry) {
            var spokeAt = this.speech.spokeAt;
            var recent = measured.filter(function (x) {
                return x !== mainEntry && !x.track.screensharing && spokeAt[x.participant.sid] && now - spokeAt[x.participant.sid] < 30000;
            }).sort(function (a, b) {
                return spokeAt[b.participant.sid] - spokeAt[a.participant.sid];
            }).slice(0, this.options.standbySpeakers);
            for (i = 0; i < recent.length; i++) {
                var rm = recent[i].m;
                rm.standby = true;
                rm.visible = true;
                rm.unplaced = false;
                var sw = Math.round(mainEntry.m.width / 2);
                var sh = Math.round(mainEntry.m.height / 2);
                if (sw * sh > (rm.width || 0) * (rm.height || 0)) {
                    rm.width = sw;
                    rm.height = sh;
                }
            }
        }

        // If everything requested together is more than this device should download, cap each stream.
        var budget = this.downloadBudgetKbps();
        var demand = [];
        for (i = 0; i < measured.length; i++) {
            var dm = measured[i].m;
            if (!dm.visible || dm.full) {
                continue;
            }
            var screenTrack = !!measured[i].track.screensharing;
            demand.push({
                id: i,
                isScreen: screenTrack,
                srcW: screenTrack ? 1920 : 1280,
                srcH: screenTrack ? 1080 : 720,
                visible: true,
                boxW: dm.unplaced ? 0 : dm.width,
                boxH: dm.unplaced ? 0 : dm.height,
                fit: dm.fit,
                main: dm.main,
                standby: dm.standby
            });
        }
        var wanted = VideoQuality.allocate({ budgetKbps: 0, items: demand }, this.options);
        var wantedTotal = 0;
        for (var w in wanted) {
            wantedTotal += wanted[w].kbps;
        }
        var caps = wantedTotal > budget ? VideoQuality.allocate({ budgetKbps: budget, items: demand }, this.options) : null;

        var byParticipant = {};
        for (i = 0; i < measured.length; i++) {
            var x = measured[i];
            var sid = x.participant.sid;
            if (!byParticipant[sid]) {
                byParticipant[sid] = { participant: x.participant, hints: {}, tracks: [] };
            }
            var unsized = x.m.full || x.m.unplaced;
            var hint = {
                t: x.track.mediaStreamTrack.id,
                w: unsized ? 0 : _quantize(x.m.width),
                h: unsized ? 0 : _quantize(x.m.height),
                v: x.m.visible ? 1 : 0,
                m: x.m.main ? 1 : 0,
                f: x.m.full ? 1 : 0,
                c: x.m.fit === 'contain' ? 1 : 0,
                s: client.requestedToSpeak && client.requestedToSpeak() ? 1 : 0,
                p: x.m.standby ? 1 : 0
            };
            if (caps && caps[i] && caps[i].kbps) {
                hint.k = caps[i].kbps;
            }
            // a relay asks for whatever the viewers below it need, and never pauses
            var downstream = client.downstreamHints ? client.downstreamHints(x.track, x.participant) : null;
            if (downstream) {
                hint = VideoQuality.mergeHints([hint, Object.assign({}, downstream, { v: 1 })]);
                x.relaying = true;
            }
            byParticipant[sid].hints[x.track.stream.id] = hint;
            byParticipant[sid].tracks.push(x);
        }

        for (var k in byParticipant) {
            var entry = byParticipant[k];
            p = entry.participant;
            var state = p._videoQualityReceiver || (p._videoQualityReceiver = { sent: null, at: 0 });
            var changed = _hintsDiffer(entry.hints, state.sent);
            var sent = false;
            if (force || changed || now - state.at > this.options.hintKeepaliveMs) {
                sent = client.sendTo(p, 'videoQualityHints', { v: VideoQuality.PROTOCOL_VERSION, s: entry.hints });
                if (sent) {
                    state.sent = entry.hints;
                    state.at = now;
                    if (changed) {
                        this.log('hints sent to ' + p.sid, entry.hints);
                    }
                }
            } else {
                sent = true; // the last hints already reached the sender
            }
            this.lastHints[p.sid] = entry.hints;
            for (j = 0; j < entry.tracks.length; j++) {
                var et = entry.tracks[j];
                this._setPaused(et.track, p, sent && !et.relaying && !entry.hints[et.track.stream.id].v);
            }
        }
    };

    /**
     * Remember which remote tracks this page asked to pause, so the UI does not treat the resulting
     * "mute" as the remote camera being turned off. If a mute arrived while paused and the track is
     * still muted a few seconds after resuming, the camera really is off: replay the mute then.
     * @method _setPaused
     * @private
     */
    Cp._setPaused = function (track, participant, paused) {
        if (paused) {
            track.pausedByReceiver = true;
            return;
        }
        if (!track.pausedByReceiver) {
            return;
        }
        track.pausedByReceiver = false;
        var client = this.client;
        if (track._resumeCheck) {
            clearTimeout(track._resumeCheck);
        }
        track._resumeCheck = setTimeout(function () {
            track._resumeCheck = null;
            if (!track.pausedByReceiver && track.muteSwallowed && track.mediaStreamTrack
                && track.mediaStreamTrack.muted && track.mediaStreamTrack.readyState !== 'ended') {
                track.muteSwallowed = false;
                client.dispatchTrackMuted(track, participant);
            }
        }, 4000);
    };

    /**
     * Called by the client when a participant sends hints.
     * @method onHints
     * @param {Object} participant
     * @param {Object} content
     */
    Cp.onHints = function (participant, content) {
        if (!content || !content.s) {
            return;
        }
        participant._videoQualityHints = { byStream: content.s, at: Date.now() };
        this.refreshSenders();
        if (this.client.onDownstreamChanged) {
            this.client.onDownstreamChanged(participant);
        }
    };

    // ------------------------------------------------------------------
    // Sender side
    // ------------------------------------------------------------------

    function _findLocalTrack(local, mediaStreamTrack, participant, client) {
        var tracks = local.tracks || [];
        for (var i = 0; i < tracks.length; i++) {
            var t = tracks[i];
            if (t.mediaStreamTrack === mediaStreamTrack) {
                return { track: t, stream: t.stream, isScreen: !!t.screensharing };
            }
            var proc = t.videoProcessors && participant && t.videoProcessors[participant.sid];
            if (proc && proc.processedTrack && proc.processedTrack.mediaStreamTrack === mediaStreamTrack) {
                return { track: t, stream: proc.processedTrack.stream, isScreen: !!t.screensharing, processed: true };
            }
        }
        if (client.sourceFor) {
            var s = client.sourceFor(mediaStreamTrack, participant);
            if (s) {
                return { track: null, stream: s.stream, isScreen: !!s.isScreen, relayed: true };
            }
        }
        return null;
    }

    /**
     * The hint a participant sent for one of our streams, if it is fresh.
     * @method hintFor
     * @param {Object} participant
     * @param {String} streamId
     * @param {String} trackId
     * @return {Object|null}
     */
    Cp.hintFor = function (participant, streamId, trackId) {
        var h = participant._videoQualityHints;
        if (!h || Date.now() - h.at > this.options.hintTtlMs) {
            return null;
        }
        if (streamId && h.byStream[streamId]) {
            return h.byStream[streamId];
        }
        for (var k in h.byStream) {
            if (h.byStream[k].t === trackId) {
                return h.byStream[k];
            }
        }
        return null;
    };

    function _needsFull(participant) {
        return participant.sid === 'recording'
            || participant.fbLiveStreamingActive === true
            || (participant.filtersToApply && participant.filtersToApply.length > 0);
    }

    /**
     * Upload budget for this tick, in kbps.
     * @method budgetKbps
     * @return {Number}
     */
    Cp.budgetKbps = function () {
        var base = this.client.isMobile ? this.options.mobileUploadBudgetKbps : this.options.uploadBudgetKbps;
        return Math.round(base * (this.dominant ? this.options.speakerBudgetMultiplier : 1) * this.cpuFactor);
    };

    /**
     * Compute the allocation for every video sender, apply what changed, and cap audio senders.
     * @method applyAll
     */
    Cp.applyAll = function () {
        var client = this.client;
        var local = client.localParticipant();
        if (!local) {
            return;
        }
        var participants = client.roomParticipants();
        var items = [];
        var refs = {};
        var nextId = 0;
        var i, j;

        var localTracks = local.tracks || [];
        for (i = 0; i < localTracks.length; i++) {
            var lt = localTracks[i];
            if (lt.kind === 'video' && lt.mediaStreamTrack && 'contentHint' in lt.mediaStreamTrack) {
                var wantHint = lt.screensharing ? (this.motion[lt.mediaStreamTrack.id] && this.motion[lt.mediaStreamTrack.id].on ? 'motion' : 'detail') : 'motion';
                if (lt.mediaStreamTrack.contentHint !== wantHint && (lt.screensharing || !lt.mediaStreamTrack.contentHint)) {
                    try {
                        lt.mediaStreamTrack.contentHint = wantHint;
                    } catch (e) {}
                }
            }
        }

        for (i = 0; i < participants.length; i++) {
            var p = participants[i];
            var pc = p.RTCPeerConnection;
            if (p.isLocal || !pc || pc.connectionState === 'closed' || typeof pc.getSenders !== 'function') {
                continue;
            }
            var senders = pc.getSenders();
            for (j = 0; j < senders.length; j++) {
                var sender = senders[j];
                if (!sender.track || typeof sender.setParameters !== 'function') {
                    continue;
                }
                if (sender.track.kind === 'audio') {
                    this.applyAudio(sender);
                    continue;
                }
                var found = _findLocalTrack(local, sender.track, p, client);
                var isScreen = found ? found.isScreen : sender.track.contentHint === 'detail';
                var settings = sender.track.getSettings ? sender.track.getSettings() : {};
                var streamId = found && found.stream ? found.stream.id : null;
                var motion = isScreen && this.motion[sender.track.id] && this.motion[sender.track.id].on;
                var item = {
                    id: nextId++,
                    isScreen: isScreen,
                    motion: !!motion,
                    srcW: settings.width,
                    srcH: settings.height,
                    srcFps: settings.frameRate,
                    visible: true,
                    boxW: 0,
                    boxH: 0,
                    fit: 'cover',
                    main: false,
                    full: false,
                    speak: !!p.requestedToSpeak
                };
                if (_needsFull(p) || (found && found.processed)) {
                    item.full = true;
                } else {
                    var hint = this.hintFor(p, streamId, sender.track.id);
                    if (hint) {
                        item.visible = !!hint.v;
                        item.full = !!hint.f;
                        item.main = !!hint.m;
                        item.standby = !!hint.p;
                        item.speak = item.speak || !!hint.s;
                        item.boxW = hint.w;
                        item.boxH = hint.h;
                        item.fit = hint.c ? 'contain' : 'cover';
                        item.capKbps = hint.k || 0;
                    }
                    // with no hint (older client, or not measured yet) the copy is sent at full size,
                    // and only the budget limits it
                }
                items.push(item);
                refs[item.id] = { sender: sender, participant: p, isScreen: isScreen, motion: !!motion, streamId: streamId,
                    local: !!(found && found.track && !found.processed) };
            }
        }

        var allocation = VideoQuality.allocate({ budgetKbps: this.budgetKbps(), items: items }, this.options);
        var summary = {};
        for (var id in allocation) {
            var ref = refs[id];
            if (this._tiersWith(ref.participant)) {
                this._ensureTierReceiver(ref.participant);
            }
            if (this._applyTier(ref, allocation[id], items[id])) {
                // this peer gets the camera from a shared encoder over the tier channel; RTP video is off
                this.applyToSender(ref.sender, { active: false }, false);
            } else {
                this.applyToSender(ref.sender, allocation[id], ref.isScreen && !ref.motion);
            }
            var key = ref.participant.sid;
            (summary[key] = summary[key] || []).push({
                streamId: ref.streamId,
                isScreen: ref.isScreen,
                item: items[id],
                allocation: allocation[id]
            });
        }
        this.lastAllocation = summary;
    };

    // sender side: put a peer on the shared encoder for its size, or take it off; true if it is on
    Cp._applyTier = function (ref, a, item) {
        var TS = VideoQuality.TierStreams;
        var track = ref.sender.track;
        var tierSender = track && this.tierSenders[track.id];
        var eligible = this._tiersWith(ref.participant) && !ref.isScreen && ref.local && a.active;
        var channel = eligible ? TS.channelFor(ref.participant.RTCPeerConnection) : null;
        if (!eligible || !channel || channel.readyState !== 'open') {
            if (tierSender) {
                tierSender.setPeer(ref.participant.sid, null);
            }
            return false;
        }
        if (!tierSender) {
            tierSender = this.tierSenders[track.id] = new TS.Sender(track, { log: this.client.log });
        }
        var tier = TS.tierFor(a.scale);
        var kbps = VideoQuality.estimateKbps(item.srcW / tier, item.srcH / tier, a.maxFramerate || 30, false);
        tierSender.setPeer(ref.participant.sid, channel, tier, kbps);
        return true;
    };

    Cp._state = function (sender) {
        var state = this.applied ? this.applied.get(sender) : sender._videoQualityState;
        if (!state) {
            state = { key: null, pending: false, failures: 0 };
            if (this.applied) {
                this.applied.set(sender, state);
            } else {
                sender._videoQualityState = state;
            }
        }
        return state;
    };

    /**
     * Cap an audio sender's bitrate. Audio is never paused.
     * @method applyAudio
     * @param {RTCRtpSender} sender
     */
    Cp.applyAudio = function (sender) {
        var kbps = this.options.audioMaxBitrateKbps;
        var state = this._state(sender);
        var key = 'audio:' + kbps;
        if (!kbps || state.pending || state.key === key || state.failedKey === key) {
            return;
        }
        var params;
        try {
            params = sender.getParameters();
        } catch (e) {
            return;
        }
        if (!params || !params.encodings || !params.encodings.length) {
            return;
        }
        params.encodings[0].maxBitrate = kbps * 1000;
        state.pending = true;
        sender.setParameters(params).then(function () {
            state.pending = false;
            state.key = key;
        }).catch(function (e) {
            state.pending = false;
            state.failures++;
            if (!(e && e.name === 'InvalidStateError') || state.failures >= 10) {
                state.failedKey = key;
            }
        });
    };

    /**
     * Apply one allocation to one RTCRtpSender, if it differs from what was applied last.
     * @method applyToSender
     * @param {RTCRtpSender} sender
     * @param {Object} a allocation from VideoQuality.allocate
     * @param {Boolean} keepResolution true for still screen content (text must stay sharp)
     */
    Cp.applyToSender = function (sender, a, keepResolution) {
        var self = this;
        var state = this._state(sender);
        var key = a.active
            ? [1, a.scale, Math.round(a.maxBitrate / 25000), a.maxFramerate, keepResolution ? 'r' : 'b'].join(':')
            : '0';
        if (state.pending || state.key === key || state.failedKey === key) {
            return;
        }
        var params;
        try {
            params = sender.getParameters();
        } catch (e) {
            return;
        }
        if (!params || !params.encodings || !params.encodings.length) {
            return; // not negotiated yet; try again next tick
        }
        var enc = params.encodings[0];
        enc.active = !!a.active;
        if (a.active) {
            enc.scaleResolutionDownBy = a.scale;
            enc.maxBitrate = a.maxBitrate;
            if (this.capabilities.maxFramerate) {
                enc.maxFramerate = a.maxFramerate;
            }
        }
        if (this.capabilities.degradationPreference) {
            params.degradationPreference = keepResolution ? 'maintain-resolution' : 'balanced';
        }
        state.pending = true;
        sender.setParameters(params).then(function () {
            state.pending = false;
            state.key = key;
            state.failures = 0;
            self.log('applied ' + key);
        }).catch(function (e) {
            state.pending = false;
            state.failures++;
            self.log('setParameters failed: ' + (e && e.name) + ' ' + (e && e.message));
            if (e && e.name === 'InvalidStateError' && state.failures < 10) {
                return; // e.g. renegotiation in progress; the next tick tries again
            }
            // Some browsers reject fields they do not support. Drop them one at a time, then give up on this key.
            if (self.capabilities.degradationPreference) {
                self.capabilities.degradationPreference = false;
            } else if (self.capabilities.maxFramerate) {
                self.capabilities.maxFramerate = false;
            } else if (state.failures >= 3) {
                state.failedKey = key;
            }
        });
    };

    // ------------------------------------------------------------------
    // Stats: bitrates, who is speaking, CPU and decode health, moving screen content
    // ------------------------------------------------------------------

    function _rms(prev, energy, duration) {
        if (!prev || duration <= prev.duration) {
            return null;
        }
        return Math.sqrt(Math.max(0, energy - prev.energy) / (duration - prev.duration));
    }

    function _delta(now, before, field) {
        return (before && now[field] != null && before[field] != null) ? now[field] - before[field] : null;
    }

    /**
     * Read getStats() from every peer connection and update: bytes and frame sizes sent to each peer,
     * who is speaking (local and remote), whether encoding is CPU-limited, whether decoding keeps up,
     * and whether each local screen share is showing moving content.
     * @method pollStats
     * @return {Promise}
     */
    Cp.pollStats = function () {
        var self = this;
        var client = this.client;
        var participants = client.roomParticipants();
        var local = client.localParticipant();
        var screenTrackIds = {};
        ((local && local.tracks) || []).forEach(function (t) {
            if (t.kind === 'video' && t.screensharing && t.mediaStreamTrack) {
                screenTrackIds[t.mediaStreamTrack.id] = true;
            }
        });
        var jobs = [];
        participants.forEach(function (p) {
            var pc = p.RTCPeerConnection;
            if (p.isLocal || !pc || pc.connectionState === 'closed' || typeof pc.getStats !== 'function') {
                return;
            }
            jobs.push(pc.getStats(null).then(function (stats) {
                return { participant: p, stats: stats };
            }).catch(function () {
                return null;
            }));
        });
        return Promise.all(jobs).then(function (results) {
            var now = Date.now();
            var localLevel = null;
            var remoteMax = 0;
            var cpuLimited = false;
            var framesDropped = 0, framesReceived = 0, decodeSeconds = 0, framesDecoded = 0;
            var screenBits = {};
            var peers = {};
            results.forEach(function (r) {
                if (!r) {
                    return;
                }
                var p = r.participant;
                var prev = self.stats.peers[p.sid] || { outbound: {}, inbound: {}, inboundAudio: null, localAudio: null };
                var entry = { sid: p.sid, identity: p.identity, outbound: {}, inbound: {}, inboundAudio: null, localAudio: null, sentKbps: 0 };
                var sources = {};
                r.stats.forEach(function (s) {
                    if (s.type === 'media-source' && s.kind === 'video') {
                        sources[s.id] = s.trackIdentifier;
                    }
                });
                r.stats.forEach(function (s) {
                    if (s.type === 'outbound-rtp' && s.kind === 'video') {
                        var before = prev.outbound[s.id];
                        var dt = before ? s.timestamp - before.timestamp : 0;
                        var bytes = _delta(s, before, 'bytesSent');
                        var kbps = (dt > 0 && bytes != null) ? bytes * 8 / dt : null;
                        entry.outbound[s.id] = {
                            timestamp: s.timestamp,
                            bytesSent: s.bytesSent,
                            framesEncoded: s.framesEncoded,
                            kbps: kbps,
                            frameWidth: s.frameWidth,
                            frameHeight: s.frameHeight,
                            framesPerSecond: s.framesPerSecond,
                            qualityLimitationReason: s.qualityLimitationReason,
                            trackId: sources[s.mediaSourceId] || null
                        };
                        if (kbps) {
                            entry.sentKbps += kbps;
                        }
                        if (s.qualityLimitationReason === 'cpu') {
                            cpuLimited = true;
                        }
                        var trackId = sources[s.mediaSourceId];
                        var frames = _delta(s, before, 'framesEncoded');
                        if (trackId && screenTrackIds[trackId] && frames > 0 && bytes != null && s.frameWidth) {
                            var bpp = bytes * 8 / frames / (s.frameWidth * s.frameHeight);
                            screenBits[trackId] = Math.max(screenBits[trackId] || 0, bpp);
                        }
                    } else if (s.type === 'inbound-rtp' && s.kind === 'video') {
                        var ib = prev.inbound[s.id];
                        entry.inbound[s.id] = s;
                        framesDropped += Math.max(0, _delta(s, ib, 'framesDropped') || 0);
                        framesReceived += Math.max(0, _delta(s, ib, 'framesReceived') || 0);
                        decodeSeconds += Math.max(0, _delta(s, ib, 'totalDecodeTime') || 0);
                        framesDecoded += Math.max(0, _delta(s, ib, 'framesDecoded') || 0);
                    } else if (s.type === 'inbound-rtp' && s.kind === 'audio' && s.totalAudioEnergy != null) {
                        entry.inboundAudio = { energy: s.totalAudioEnergy, duration: s.totalSamplesDuration };
                        var level = _rms(prev.inboundAudio, s.totalAudioEnergy, s.totalSamplesDuration);
                        if (level != null) {
                            remoteMax = Math.max(remoteMax, level);
                            if (level > 0.02) {
                                self.speech.spokeAt[p.sid] = now;
                            }
                        }
                    } else if (s.type === 'media-source' && s.kind === 'audio' && s.totalAudioEnergy != null) {
                        entry.localAudio = { energy: s.totalAudioEnergy, duration: s.totalSamplesDuration };
                        var mine = _rms(prev.localAudio, s.totalAudioEnergy, s.totalSamplesDuration);
                        if (mine != null) {
                            localLevel = localLevel == null ? mine : Math.max(localLevel, mine);
                        }
                    }
                });
                peers[p.sid] = entry;
            });
            self.stats = { peers: peers, at: now };
            self._updateCpu(cpuLimited);
            self._updateDecode(framesReceived ? framesDropped / framesReceived : 0, framesDecoded ? decodeSeconds / framesDecoded : 0);
            self._updateMotion(screenBits);
            self._updateDominant(localLevel || 0, remoteMax);
            return self.stats;
        });
    };

    // While any encoder is held back by CPU, shrink the upload budget; recover slowly once it is not.
    Cp._updateCpu = function (limited) {
        var before = this.cpuFactor;
        if (limited) {
            this.cpuFactor = Math.max(0.4, this.cpuFactor * 0.8);
            this.cpuCalm = 0;
        } else if (++this.cpuCalm >= 3 && this.cpuFactor < 1) {
            this.cpuFactor = Math.min(1, this.cpuFactor * 1.1);
            this.cpuCalm = 0;
        }
        if (before !== this.cpuFactor) {
            this.log('cpu factor ' + this.cpuFactor.toFixed(2));
            this.refreshSenders();
        }
    };

    // While this device drops frames or decodes slowly, ask senders for less; recover slowly.
    Cp._updateDecode = function (dropRatio, secondsPerFrame) {
        var before = this.decodeFactor;
        if (dropRatio > 0.1 || secondsPerFrame > 0.025) {
            this.decodeFactor = Math.max(0.3, this.decodeFactor * 0.8);
            this.decodeCalm = 0;
        } else if (++this.decodeCalm >= 5 && this.decodeFactor < 1) {
            this.decodeFactor = Math.min(1, this.decodeFactor * 1.1);
            this.decodeCalm = 0;
        }
        if (before !== this.decodeFactor) {
            this.log('decode factor ' + this.decodeFactor.toFixed(2));
            this.refresh();
        }
    };

    // A screen share whose frames keep costing many bits per pixel is showing moving content.
    Cp._updateMotion = function (screenBits) {
        var changed = false;
        for (var id in screenBits) {
            var m = this.motion[id] || (this.motion[id] = { on: false, hi: 0, lo: 0 });
            if (screenBits[id] > 0.02) {
                m.hi++;
                m.lo = 0;
            } else {
                m.lo++;
                m.hi = 0;
            }
            if (!m.on && m.hi >= 2) {
                m.on = true;
                changed = true;
            } else if (m.on && m.lo >= 4) {
                m.on = false;
                changed = true;
            }
        }
        if (changed) {
            this.log('screen motion', this.motion);
            this.refreshSenders();
        }
    };

    Cp._updateDominant = function (local, remoteMax) {
        var speaking = local > 0.02 && local > 1.25 * remoteMax;
        if (speaking) {
            this.speech.hits++;
            this.speech.misses = 0;
        } else {
            this.speech.misses++;
            this.speech.hits = 0;
        }
        var was = this.dominant;
        if (!was && this.speech.hits >= 2) {
            this.dominant = true;
        } else if (was && this.speech.misses >= 3) {
            this.dominant = false;
        }
        this.speech.local = local;
        this.speech.remoteMax = remoteMax;
        if (was !== this.dominant) {
            this.log('dominant speaker: ' + this.dominant);
            this.applyAll();
        }
    };

    /**
     * What this page is sending to whom, and what it asked for, for debugging and tests.
     * @method getReport
     * @return {Object}
     */
    Cp.getReport = function () {
        var peers = [];
        var totalKbps = 0;
        for (var sid in this.lastAllocation) {
            var s = this.stats.peers[sid];
            var measured = [];
            if (s) {
                for (var id in s.outbound) {
                    measured.push(s.outbound[id]);
                }
                totalKbps += s.sentKbps;
            }
            peers.push({ sid: sid, allocations: this.lastAllocation[sid], measured: measured });
        }
        return {
            budgetKbps: this.budgetKbps(),
            downloadBudgetKbps: this.downloadBudgetKbps(),
            cpuFactor: this.cpuFactor,
            decodeFactor: this.decodeFactor,
            dominant: this.dominant,
            followSpeaker: this.followSpeaker,
            speech: this.speech,
            motion: this.motion,
            measuredSendKbps: Math.round(totalKbps),
            hintsSent: this.lastHints,
            tierStreams: Object.keys(this.tierSenders).map(function (id) {
                var sender = this.tierSenders[id];
                var peers = {};
                for (var k in sender.peers) {
                    peers[k] = sender.peers[k].tier;
                }
                return { track: id, encoders: Object.keys(sender.tiers).length, peers: peers };
            }, this),
            peers: peers
        };
    };

    return VideoQuality;
});
