/**
 * Experimental: encode each size of the local camera once, and send it to every peer that shows it at
 * that size, instead of running one encoder per peer.
 *
 * In a mesh, a sender normally encodes its camera once per peer (RTCPeerConnection), even when many
 * peers show it at the same size. Here the sender keeps up to three WebCodecs encoders (full, half and
 * quarter size), and sends their output over a data channel (negotiated, id 1001) to each peer
 * assigned to that size. The peer decodes with WebCodecs and plays the frames as a video track
 * (MediaStreamTrackGenerator). The peer's RTP video sender is turned off meanwhile; audio stays on RTP.
 *
 * Off by default (videoQuality.encodeOncePerTier). Used only between two peers that both announce
 * support in their join info (info.protocol.tierStreams), which today means Chrome and other
 * Chromium browsers: Firefox and Safari lack MediaStreamTrackProcessor and MediaStreamTrackGenerator.
 *
 * Wire format on the channel:
 *   binary, sender to receiver: 1 byte version (1), 1 byte flags (bit 0: keyframe),
 *     4 bytes sequence (uint32), 8 bytes timestamp in microseconds (float64), then the VP8 frame
 *   text, receiver to sender: {"k":1} asks for a keyframe
 *   text, sender to receiver: {"stop":1} the sender switched this peer back to RTP
 *
 * @module Media
 * @class Media.WebRTC.VideoQuality.TierStreams
 */
(function () {

    var TierStreams = {};
    TierStreams.CHANNEL_ID = 1001;
    TierStreams.CHANNEL_LABEL = 'videoQualityTiers';
    TierStreams.TIERS = [1, 2, 4]; // downscale factors that get their own encoder
    var HEADER = 14;

    /**
     * Whether this browser can send and receive tier streams.
     * @method supported
     * @static
     * @return {Boolean}
     */
    TierStreams.supported = function () {
        return typeof MediaStreamTrackProcessor === 'function' && typeof MediaStreamTrackGenerator === 'function'
            && typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function' && typeof EncodedVideoChunk === 'function';
    };

    /**
     * The tier that gives at least the resolution the allocation asked for.
     * @method tierFor
     * @static
     * @param {Number} scale from VideoQuality.allocate
     * @return {Number}
     */
    TierStreams.tierFor = function (scale) {
        var tier = TierStreams.TIERS[0];
        for (var i = 0; i < TierStreams.TIERS.length; i++) {
            if (TierStreams.TIERS[i] <= scale + 1e-6) {
                tier = TierStreams.TIERS[i];
            }
        }
        return tier;
    };

    /**
     * The tier data channel of a peer connection, created on first use. Both sides create it with the
     * same id, so no renegotiation and no "datachannel" event happen.
     * @method channelFor
     * @static
     * @param {RTCPeerConnection} pc
     * @return {RTCDataChannel|null}
     */
    TierStreams.channelFor = function (pc) {
        if (!pc || pc.connectionState === 'closed' || typeof pc.createDataChannel !== 'function') {
            return null;
        }
        if (!pc._videoQualityTierChannel) {
            try {
                var channel = pc.createDataChannel(TierStreams.CHANNEL_LABEL, { negotiated: true, id: TierStreams.CHANNEL_ID, ordered: true });
                channel.binaryType = 'arraybuffer';
                pc._videoQualityTierChannel = channel;
            } catch (e) {
                return null;
            }
        }
        return pc._videoQualityTierChannel;
    };

    /**
     * Encodes one local video track once per tier in use, and sends each tier to its peers.
     * @class Sender
     * @constructor
     * @param {MediaStreamTrack} track
     * @param {Object} [options]
     * @param {Function} [options.log]
     */
    TierStreams.Sender = function (track, options) {
        this.track = track;
        this.options = options || {};
        this.tiers = {};
        this.peers = {}; // peer key -> {channel, tier, synced}
        this.seq = 0;
        this.running = false;
    };

    var Sp = TierStreams.Sender.prototype;

    Sp.log = function () {
        if (this.options.log) {
            this.options.log.apply(null, arguments);
        }
    };

    /**
     * Assign a peer to a tier, or take it off tier streams (tier null).
     * @method setPeer
     * @param {String} key
     * @param {RTCDataChannel} channel
     * @param {Number|null} tier one of TierStreams.TIERS
     * @param {Number} kbps bitrate for that tier
     */
    Sp.setPeer = function (key, channel, tier, kbps) {
        var peer = this.peers[key];
        if (!tier) {
            if (peer) {
                if (peer.channel.readyState === 'open') {
                    try { peer.channel.send('{"stop":1}'); } catch (e) {}
                }
                delete this.peers[key];
                this._prune();
            }
            return;
        }
        if (!peer) {
            peer = this.peers[key] = { channel: channel, tier: null, synced: false };
            var self = this;
            channel.addEventListener('message', function (event) {
                if (typeof event.data === 'string' && event.data.indexOf('"k"') !== -1 && self.peers[key]) {
                    self.peers[key].synced = false;
                    self._wantKey(self.peers[key].tier);
                }
            });
        }
        peer.channel = channel;
        var t = this._ensureTier(tier, kbps);
        if (peer.tier !== tier) {
            peer.tier = tier;
            peer.synced = false; // a peer starts (or switches size) at a keyframe
            t.wantKey = true;
            this._prune();
        }
        this.start();
    };

    Sp._wantKey = function (tier) {
        if (tier && this.tiers[tier]) {
            this.tiers[tier].wantKey = true;
        }
    };

    Sp._ensureTier = function (tier, kbps) {
        var self = this;
        var settings = this.track.getSettings ? this.track.getSettings() : {};
        var width = Math.max(16, Math.round((settings.width || 640) / tier / 2) * 2);
        var height = Math.max(16, Math.round((settings.height || 480) / tier / 2) * 2);
        var t = this.tiers[tier];
        var bitrate = Math.max(50, kbps || 300) * 1000;
        if (t && t.width === width && t.height === height && Math.abs(t.bitrate - bitrate) < 0.2 * bitrate) {
            return t;
        }
        if (!t) {
            t = this.tiers[tier] = { tier: tier, encoder: null, wantKey: true };
            t.encoder = new VideoEncoder({
                output: function (chunk) { self._output(t, chunk); },
                error: function (e) {
                    self.log('tierStreams: encoder error ' + (e && e.message));
                    t.broken = true;
                }
            });
        }
        t.width = width;
        t.height = height;
        t.bitrate = bitrate;
        t.encoder.configure({
            codec: 'vp8',
            width: width,
            height: height,
            bitrate: bitrate,
            framerate: settings.frameRate || 30,
            latencyMode: 'realtime'
        });
        t.wantKey = true;
        return t;
    };

    Sp._prune = function () {
        var used = {};
        for (var k in this.peers) {
            used[this.peers[k].tier] = true;
        }
        for (var tier in this.tiers) {
            if (!used[tier]) {
                try { this.tiers[tier].encoder.close(); } catch (e) {}
                delete this.tiers[tier];
            }
        }
        if (!Object.keys(this.peers).length) {
            this.stop();
        }
    };

    Sp._output = function (t, chunk) {
        var data = new Uint8Array(HEADER + chunk.byteLength);
        var view = new DataView(data.buffer);
        var key = chunk.type === 'key';
        view.setUint8(0, 1);
        view.setUint8(1, key ? 1 : 0);
        view.setUint32(2, (this.seq++) >>> 0);
        view.setFloat64(6, chunk.timestamp);
        chunk.copyTo(data.subarray(HEADER));
        for (var k in this.peers) {
            var peer = this.peers[k];
            if (peer.tier !== t.tier || peer.channel.readyState !== 'open') {
                continue;
            }
            if (key) {
                peer.synced = true;
            }
            if (!peer.synced) {
                continue;
            }
            if (peer.channel.bufferedAmount > 1500000) {
                // the path to this peer cannot keep up: skip ahead to the next keyframe
                peer.synced = false;
                t.wantKey = true;
                continue;
            }
            try {
                peer.channel.send(data);
            } catch (e) {
                peer.synced = false;
            }
        }
    };

    /**
     * Start reading frames from the track (done automatically when a peer is assigned).
     * @method start
     */
    Sp.start = function () {
        if (this.running || this.track.readyState === 'ended') {
            return;
        }
        this.running = true;
        var self = this;
        var processor = new MediaStreamTrackProcessor({ track: this.track });
        this.reader = processor.readable.getReader();
        var pump = function () {
            if (!self.running) {
                return;
            }
            self.reader.read().then(function (result) {
                if (result.done || !self.running) {
                    if (result.value) {
                        result.value.close();
                    }
                    self.running = false;
                    return;
                }
                var frame = result.value;
                for (var tier in self.tiers) {
                    var t = self.tiers[tier];
                    if (t.broken || t.encoder.state !== 'configured' || t.encoder.encodeQueueSize > 2) {
                        continue; // encoder behind: drop this frame for this tier only
                    }
                    t.encoder.encode(frame, { keyFrame: !!t.wantKey });
                    t.wantKey = false;
                }
                frame.close();
                pump();
            }).catch(function () {
                self.running = false;
            });
        };
        pump();
    };

    /**
     * Stop reading and close all encoders.
     * @method stop
     */
    Sp.stop = function () {
        this.running = false;
        if (this.reader) {
            try { this.reader.cancel(); } catch (e) {}
            this.reader = null;
        }
        for (var tier in this.tiers) {
            try { this.tiers[tier].encoder.close(); } catch (e) {}
        }
        this.tiers = {};
    };

    /**
     * Decodes a peer's tier stream into a video track.
     * @class Receiver
     * @constructor
     * @param {RTCDataChannel} channel
     * @param {Function} onTrack called with the generated MediaStreamTrack when the first frame is decoded,
     *   and with null when the sender switches back to RTP
     */
    TierStreams.Receiver = function (channel, onTrack) {
        this.channel = channel;
        this.onTrack = onTrack;
        this.synced = false;
        this.frames = 0;
        this.lastKeyRequest = 0;
        this.generator = null;
        this.writer = null;
        this.decoder = null;
        var self = this;
        this._onMessage = function (event) { self._message(event.data); };
        channel.addEventListener('message', this._onMessage);
    };

    var Rp = TierStreams.Receiver.prototype;

    Rp._setup = function () {
        var self = this;
        if (!this.generator) {
            this.generator = new MediaStreamTrackGenerator({ kind: 'video' });
            this.writer = this.generator.writable.getWriter();
        }
        this.decoder = new VideoDecoder({
            output: function (frame) {
                self.frames++;
                self.writer.write(frame).catch(function () {
                    try { frame.close(); } catch (e) {}
                });
                if (self.frames === 1 && self.onTrack) {
                    self.onTrack(self.generator);
                }
            },
            error: function () {
                self.synced = false;
                self.decoder = null;
                self._askKey();
            }
        });
        this.decoder.configure({ codec: 'vp8', optimizeForLatency: true });
    };

    Rp._askKey = function () {
        var now = Date.now();
        if (now - this.lastKeyRequest < 500 || this.channel.readyState !== 'open') {
            return;
        }
        this.lastKeyRequest = now;
        try { this.channel.send('{"k":1}'); } catch (e) {}
    };

    Rp._message = function (data) {
        if (typeof data === 'string') {
            if (data.indexOf('"stop"') !== -1) {
                this.synced = false;
                this.frames = 0;
                if (this.onTrack) {
                    this.onTrack(null);
                }
            }
            return;
        }
        var view = new DataView(data);
        if (data.byteLength <= HEADER || view.getUint8(0) !== 1) {
            return;
        }
        var key = (view.getUint8(1) & 1) === 1;
        if (!this.decoder || this.decoder.state === 'closed') {
            this._setup();
        }
        if (!this.synced && !key) {
            this._askKey();
            return;
        }
        if (this.decoder.decodeQueueSize > 5) {
            this.synced = false; // decoding cannot keep up: drop frames until the next keyframe
            this._askKey();
            return;
        }
        if (key) {
            this.synced = true;
        }
        try {
            this.decoder.decode(new EncodedVideoChunk({
                type: key ? 'key' : 'delta',
                timestamp: view.getFloat64(6),
                data: new Uint8Array(data, HEADER)
            }));
        } catch (e) {
            this.synced = false;
            this._askKey();
        }
    };

    /**
     * Stop decoding.
     * @method stop
     */
    Rp.stop = function () {
        this.channel.removeEventListener('message', this._onMessage);
        if (this.decoder && this.decoder.state !== 'closed') {
            try { this.decoder.close(); } catch (e) {}
        }
        if (this.writer) {
            try { this.writer.close(); } catch (e) {}
        }
    };

    if (typeof Q !== 'undefined' && Q.Media && Q.Media.VideoQuality) {
        Q.Media.VideoQuality.TierStreams = TierStreams;
    }
})();
