/**
 * WebRTC probe for Q.Media.Diagnostics.Session.
 * Periodically reads RTCPeerConnection.getStats() of every peer connection of the WebRTC app
 * (Q.Media.WebRTC app.js instance) and adds to every sample:
 *  - out: outbound streams (per peer): resolution, fps, bitrate, encode time per frame,
 *    qualityLimitationReason and share of time limited by cpu/bandwidth, encoderImplementation,
 *    powerEfficientEncoder, rtt/loss reported by the receiver;
 *  - in: inbound streams (per peer): resolution, fps, bitrate, decode time per frame, dropped frames,
 *    freezes, packet loss, jitter, decoderImplementation, powerEfficientDecoder, audio concealment;
 *  - peers: connection state, rtt, available bitrate and candidate type (relay or not) per peer.
 * Counters are converted to per-interval values (deltas), so the dashboard can chart them directly.
 *
 * It also exchanges the smoothed health with other participants through the data channel
 * ("diagnostics" message), so every participant can show a quality icon on others' screens.
 * Emits on the session: "peerQuality" {participant, device, network, reasons}.
 *
 * @class Media.Diagnostics.probes.webrtc
 * @constructor
 * @param {Object} app WebRTC app (webrtcSignalingLib)
 */
(function (Q) {
	"use strict";

	var Diagnostics = Q.Media.Diagnostics;
	var round = Diagnostics.round;
	var LEVELS = Diagnostics.LEVELS;

	var PURPOSE = {
		regularVideo: 'camera',
		screenVideo: 'screen',
		micAudio: 'mic',
		screenAudio: 'screenAudio'
	};

	function identityKey(participant) {
		//"userId\tjoinTime" -> "userId_joinTime" (same as connection key on the server)
		return participant && participant.identity ? String(participant.identity).replace('\t', '_') : null;
	}

	function delta(cur, prev, key) {
		if (!prev || cur[key] == null || prev[key] == null) return null;
		return cur[key] - prev[key];
	}

	function median(values) {
		values = values.filter(function (v) { return v != null && isFinite(v); }).sort(function (a, b) { return a - b; });
		if (!values.length) return null;
		var mid = Math.floor(values.length / 2);
		return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
	}

	function levelIndex(name) {
		var i = LEVELS.indexOf(name);
		return i < 0 ? 0 : i;
	}

	function WebRTCProbe(app, options) {
		this.app = app;
		this.options = Q.extend({ statusInterval: 10000, remoteStatusTTL: 30000 }, options);
		this.previous = new WeakMap(); //RTCPeerConnection -> {statsId: report}
		this.remoteStatus = {}; //identityKey -> {d, n, r, t}
		this.linkQuality = {}; //identityKey -> level of what we receive from this peer
	}

	WebRTCProbe.prototype.start = function (session) {
		var self = this;
		this.session = session;
		this._onStatus = function (e) {
			var key = identityKey(e.participant);
			if (!key || !e.content) return;
			self.remoteStatus[key] = { d: e.content.d, n: e.content.n, r: e.content.r || [], t: Date.now() };
			self._emitPeerQuality(e.participant);
		};
		this.app.event.on('diagnosticsStatus', this._onStatus);

		this._onHealth = function () {
			self.sendStatus();
		};
		session.on('health', this._onHealth);
		//also periodically, so participants who joined later get it
		this._statusTimer = setInterval(function () {
			self.sendStatus();
		}, this.options.statusInterval);

		this._onParticipantConnected = function (participant) {
			setTimeout(function () { self.sendStatus(); }, 2000);
		};
		this.app.event.on('participantConnected', this._onParticipantConnected);
	};

	WebRTCProbe.prototype.stop = function (session) {
		clearInterval(this._statusTimer);
		this.app.event.off('diagnosticsStatus', this._onStatus);
		this.app.event.off('participantConnected', this._onParticipantConnected);
		session.off('health', this._onHealth);
	};

	/**
	 * Send own health to other participants
	 * @method sendStatus
	 */
	WebRTCProbe.prototype.sendStatus = function () {
		if (!this.session || !this.app.signalingDispatcher || !this.app.signalingDispatcher.sendDataTrackMessage) return;
		var health = this.session.getHealth();
		try {
			this.app.signalingDispatcher.sendDataTrackMessage('diagnostics', {
				d: health.device,
				n: health.network,
				r: health.reasons
			});
		} catch (e) {}
	};

	/**
	 * Quality of remote participant as seen by local user: device health reported by participant himself,
	 * network health = worse of what he reports and what we receive from him.
	 * @method qualityOf
	 * @param {Object} participant
	 * @return {Object} {device, network, reasons}
	 */
	WebRTCProbe.prototype.qualityOf = function (participant) {
		var key = identityKey(participant);
		var status = this.remoteStatus[key];
		if (status && Date.now() - status.t > this.options.remoteStatusTTL) status = null;
		var link = this.linkQuality[key] || { level: 0, reasons: [] };
		var reasons = (status ? status.r : []).slice();
		link.reasons.forEach(function (r) {
			if (reasons.indexOf(r) === -1) reasons.push(r);
		});
		return {
			device: status ? status.d : 'good',
			network: LEVELS[Math.max(status ? levelIndex(status.n) : 0, link.level)],
			reasons: reasons
		};
	};

	WebRTCProbe.prototype._emitPeerQuality = function (participant) {
		if (!this.session) return;
		var q = this.qualityOf(participant);
		this.session.emit('peerQuality', Q.extend({ participant: participant }, q));
	};

	WebRTCProbe.prototype._purpose = function (participant, mid, direction) {
		if (mid == null) return null;
		var t, i;
		if (direction === 'in' && participant.transceiversMap && participant.transceiversMap.get) {
			t = participant.transceiversMap.get(mid);
			if (t && t.type) return PURPOSE[t.type] || t.type;
		}
		var list = participant.transceivers || [];
		for (i = list.length - 1; i >= 0; i--) {
			t = list[i];
			if ((t.instance && t.instance.mid == mid) || (direction === 'in' && t.mid == mid)) {
				return PURPOSE[t.type] || t.type;
			}
		}
		return null;
	};

	WebRTCProbe.prototype.collect = function (session, interval) {
		var self = this;
		var app = this.app;
		var local = app.localParticipant ? app.localParticipant() : null;
		var participants = (app.roomParticipants ? app.roomParticipants() : []).filter(function (p) {
			return p && p !== local && p.RTCPeerConnection && p.RTCPeerConnection.connectionState !== 'closed';
		});

		return Promise.all(participants.map(function (p) {
			var pc = p.RTCPeerConnection;
			return pc.getStats().then(function (stats) {
				return self._readStats(p, pc, stats);
			}, function () {
				return null;
			});
		})).then(function (results) {
			var out = [], inbound = [], peers = {};
			results.forEach(function (r) {
				if (!r) return;
				out = out.concat(r.out);
				inbound = inbound.concat(r.in);
				peers[r.peer] = r.link;
			});
			var fields = { out: out, in: inbound, peers: peers };
			self._updateLinkQuality(participants, inbound);
			return fields;
		});
	};

	WebRTCProbe.prototype._readStats = function (participant, pc, stats) {
		var self = this;
		var peer = identityKey(participant);
		var prev = this.previous.get(pc) || {};
		var cur = {};
		var reports = [];
		stats.forEach(function (report) {
			cur[report.id] = report;
			reports.push(report);
		});
		this.previous.set(pc, cur);

		var out = [], inbound = [];
		var remoteInboundByLocalId = {};
		reports.forEach(function (r) {
			if (r.type === 'remote-inbound-rtp' && r.localId) remoteInboundByLocalId[r.localId] = r;
		});

		reports.forEach(function (r) {
			var p = prev[r.id];
			if (!p || (r.type !== 'outbound-rtp' && r.type !== 'inbound-rtp')) return;
			var dt = (r.timestamp - p.timestamp) / 1000;
			if (!(dt > 0)) return;
			var bytes = r.type === 'outbound-rtp' ? delta(r, p, 'bytesSent') : delta(r, p, 'bytesReceived');
			if (!bytes) return; //nothing flows (inactive transceiver)

			var item = {
				p: peer,
				k: r.kind,
				src: self._purpose(participant, r.mid, r.type === 'outbound-rtp' ? 'out' : 'in') || undefined,
				kbps: round(bytes * 8 / dt / 1000, 0)
			};

			if (r.type === 'outbound-rtp') {
				if (r.kind === 'video') {
					var frames = delta(r, p, 'framesEncoded');
					var encodeTime = delta(r, p, 'totalEncodeTime');
					item.w = r.frameWidth;
					item.h = r.frameHeight;
					item.fps = r.framesPerSecond != null ? round(r.framesPerSecond, 1) : round(frames / dt, 1);
					if (frames > 0 && encodeTime != null) item.encMs = round(encodeTime * 1000 / frames, 1);
					item.qlr = r.qualityLimitationReason;
					if (r.qualityLimitationDurations && p.qualityLimitationDurations) {
						var cpu = (r.qualityLimitationDurations.cpu || 0) - (p.qualityLimitationDurations.cpu || 0);
						var bw = (r.qualityLimitationDurations.bandwidth || 0) - (p.qualityLimitationDurations.bandwidth || 0);
						item.qCpu = round(Math.min(1, Math.max(0, cpu / dt)), 2);
						item.qBw = round(Math.min(1, Math.max(0, bw / dt)), 2);
					} else if (r.qualityLimitationReason) {
						item.qCpu = r.qualityLimitationReason === 'cpu' ? 1 : 0;
						item.qBw = r.qualityLimitationReason === 'bandwidth' ? 1 : 0;
					}
					var resChanges = delta(r, p, 'qualityLimitationResolutionChanges');
					if (resChanges) item.resChanges = resChanges;
					item.enc = r.encoderImplementation;
					if (r.powerEfficientEncoder != null) item.pee = r.powerEfficientEncoder;
					if (r.scalabilityMode) item.svc = r.scalabilityMode;
					var pli = delta(r, p, 'pliCount');
					if (pli) item.pli = pli;
					var nack = delta(r, p, 'nackCount');
					if (nack) item.nack = nack;
					if (r.targetBitrate) item.target = round(r.targetBitrate / 1000, 0);
				}
				var ri = remoteInboundByLocalId[r.id];
				if (ri) {
					if (ri.roundTripTime != null) item.rtt = round(ri.roundTripTime * 1000, 0);
					if (ri.fractionLost != null) item.loss = round(ri.fractionLost * 100, 1);
					if (ri.jitter != null) item.jit = round(ri.jitter * 1000, 0);
				}
				out.push(item);
			} else {
				var received = delta(r, p, 'packetsReceived') || 0;
				var lost = Math.max(0, delta(r, p, 'packetsLost') || 0);
				if (received + lost > 0) item.loss = round(lost / (received + lost) * 100, 1);
				if (r.jitter != null) item.jit = round(r.jitter * 1000, 0);
				var jbDelay = delta(r, p, 'jitterBufferDelay'), jbCount = delta(r, p, 'jitterBufferEmittedCount');
				if (jbCount > 0) item.jbMs = round(jbDelay * 1000 / jbCount, 0);
				if (r.kind === 'video') {
					var decoded = delta(r, p, 'framesDecoded');
					var decodeTime = delta(r, p, 'totalDecodeTime');
					var framesReceived = delta(r, p, 'framesReceived');
					var dropped = delta(r, p, 'framesDropped');
					item.w = r.frameWidth;
					item.h = r.frameHeight;
					item.fps = r.framesPerSecond != null ? round(r.framesPerSecond, 1) : round(decoded / dt, 1);
					if (decoded > 0 && decodeTime != null) item.decMs = round(decodeTime * 1000 / decoded, 1);
					if (framesReceived > 0 && dropped != null) item.drop = round(Math.max(0, dropped) / framesReceived * 100, 1);
					item.frames = framesReceived || 0;
					var freezes = delta(r, p, 'freezeCount');
					if (freezes) {
						item.freeze = freezes;
					}
					var freezeTime = delta(r, p, 'totalFreezesDuration');
					if (freezeTime) item.freezeMs = round(freezeTime * 1000, 0);
					item.dec = r.decoderImplementation;
					if (r.powerEfficientDecoder != null) item.ped = r.powerEfficientDecoder;
				} else if (r.kind === 'audio') {
					var concealed = delta(r, p, 'concealedSamples'), samples = delta(r, p, 'totalSamplesReceived');
					if (samples > 0) item.conceal = round(Math.max(0, concealed) / samples * 100, 1);
				}
				inbound.push(item);
			}
		});

		return {
			peer: peer,
			out: out,
			in: inbound,
			link: this._link(pc, reports, cur)
		};
	};

	WebRTCProbe.prototype._link = function (pc, reports, byId) {
		var link = { state: pc.connectionState || pc.iceConnectionState };
		var pair = null;
		reports.forEach(function (r) {
			if (r.type === 'transport' && r.selectedCandidatePairId && byId[r.selectedCandidatePairId]) {
				pair = byId[r.selectedCandidatePairId];
			}
		});
		if (!pair) {
			reports.forEach(function (r) {
				if (r.type === 'candidate-pair' && (r.selected || (r.nominated && r.state === 'succeeded'))) pair = r;
			});
		}
		if (pair) {
			if (pair.currentRoundTripTime != null) link.rtt = round(pair.currentRoundTripTime * 1000, 0);
			if (pair.availableOutgoingBitrate != null) link.outKbps = round(pair.availableOutgoingBitrate / 1000, 0);
			if (pair.availableIncomingBitrate != null) link.inKbps = round(pair.availableIncomingBitrate / 1000, 0);
			var localCandidate = byId[pair.localCandidateId];
			if (localCandidate) {
				link.local = localCandidate.candidateType;
				link.proto = localCandidate.relayProtocol || localCandidate.protocol;
			}
			var remoteCandidate = byId[pair.remoteCandidateId];
			if (remoteCandidate) link.remote = remoteCandidate.candidateType;
		}
		return link;
	};

	/**
	 * Quality of the link with each peer judged by what we receive from him
	 */
	WebRTCProbe.prototype._updateLinkQuality = function (participants, inbound) {
		var self = this;
		participants.forEach(function (participant) {
			var key = identityKey(participant);
			var items = inbound.filter(function (i) { return i.p === key; });
			var level = 0, reasons = [];
			items.forEach(function (i) {
				if (i.loss > 10) { level = Math.max(level, 2); reasons.push('packet-loss'); }
				else if (i.loss > 3) { level = Math.max(level, 1); reasons.push('packet-loss'); }
				if (i.freezeMs > 1000) { level = Math.max(level, 2); reasons.push('video-freezes'); }
				else if (i.freeze) { level = Math.max(level, 1); reasons.push('video-freezes'); }
			});
			var state = participant.RTCPeerConnection && participant.RTCPeerConnection.connectionState;
			if (state === 'disconnected' || state === 'failed') { level = 2; reasons.push('connection'); }
			self.linkQuality[key] = { level: level, reasons: reasons.filter(function (r, i, a) { return a.indexOf(r) === i; }) };
			self._emitPeerQuality(participant);
		});
	};

	/**
	 * Raw health findings of local user based on WebRTC stats
	 * @method evaluate
	 * @param {Object} sample
	 * @return {Array}
	 */
	WebRTCProbe.prototype.evaluate = function (sample) {
		var findings = [];
		var outVideo = (sample.out || []).filter(function (i) { return i.k === 'video'; });
		var inVideo = (sample.in || []).filter(function (i) { return i.k === 'video'; });

		//device: encoder is limited by cpu or doesn't fit in frame time
		var cpuLimited = Math.max.apply(null, [0].concat(outVideo.map(function (i) { return i.qCpu || 0; })));
		if (cpuLimited >= 0.5) findings.push({ aspect: 'device', level: 2, reason: 'encoder-cpu-limited' });
		else if (cpuLimited >= 0.2) findings.push({ aspect: 'device', level: 1, reason: 'encoder-cpu-limited' });
		outVideo.forEach(function (i) {
			if (!i.fps || i.encMs == null) return;
			var budget = i.encMs / (1000 / i.fps);
			if (budget > 0.9) findings.push({ aspect: 'device', level: 2, reason: 'slow-encoding' });
			else if (budget > 0.6) findings.push({ aspect: 'device', level: 1, reason: 'slow-encoding' });
		});

		//device: decoder drops frames
		var framesReceived = 0, framesDropped = 0;
		inVideo.forEach(function (i) {
			if (i.drop == null || !i.frames) return;
			framesReceived += i.frames;
			framesDropped += i.frames * i.drop / 100;
		});
		if (framesReceived >= 30) {
			var dropRate = framesDropped / framesReceived * 100;
			if (dropRate > 25) findings.push({ aspect: 'device', level: 2, reason: 'dropped-frames' });
			else if (dropRate > 10) findings.push({ aspect: 'device', level: 1, reason: 'dropped-frames' });
		}

		//network: when most of peers see loss/latency, the problem is on our side
		var peers = sample.peers || {};
		var keys = Object.keys(peers);
		var outLoss = median(keys.map(function (k) {
			return Math.max.apply(null, [-1].concat((sample.out || []).filter(function (i) { return i.p === k && i.loss != null; }).map(function (i) { return i.loss; })));
		}).filter(function (v) { return v >= 0; }));
		var inLoss = median(keys.map(function (k) {
			return Math.max.apply(null, [-1].concat((sample.in || []).filter(function (i) { return i.p === k && i.loss != null; }).map(function (i) { return i.loss; })));
		}).filter(function (v) { return v >= 0; }));
		var loss = Math.max(outLoss || 0, inLoss || 0);
		if (loss > 10) findings.push({ aspect: 'network', level: 2, reason: 'packet-loss' });
		else if (loss > 3) findings.push({ aspect: 'network', level: 1, reason: 'packet-loss' });

		var rtt = median(keys.map(function (k) { return peers[k].rtt; }));
		if (rtt > 800) findings.push({ aspect: 'network', level: 2, reason: 'high-latency' });
		else if (rtt > 400) findings.push({ aspect: 'network', level: 1, reason: 'high-latency' });

		var bwLimited = Math.max.apply(null, [0].concat(outVideo.map(function (i) { return i.qBw || 0; })));
		if (bwLimited >= 0.8) findings.push({ aspect: 'network', level: 1, reason: 'bandwidth-limited' });

		if (keys.length) {
			var broken = keys.filter(function (k) { return peers[k].state === 'disconnected' || peers[k].state === 'failed'; });
			if (broken.length > keys.length / 2) findings.push({ aspect: 'network', level: 2, reason: 'connection' });
		}
		return findings;
	};

	Diagnostics.probes.webrtc = function (app, options) {
		return new WebRTCProbe(app, options);
	};
	Diagnostics.probes.webrtc.WebRTCProbe = WebRTCProbe;

})(Q);
