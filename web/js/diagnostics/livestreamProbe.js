(function (Q) {
	"use strict";

	/**
	 * Livestream probe for Q.Media.Diagnostics.Session (kind "livestream").
	 * Measures the livestreaming editor: canvas rendering (fps, slow/late/skipped frames), captured track,
	 * every output (upload to our server, encoded frames, backlog, reconnects) and ffmpeg on the server
	 * (fps, speed, bitrate, dropped frames, RTMP endpoint errors).
	 *
	 * It doesn't depend on WebRTC: everything comes from a source object, so the editor can be used without a call.
	 * @class Media.Diagnostics.probes.livestream
	 * @constructor
	 * @param {Object} source
	 * @param {Function} [source.renderStats] returns cumulative render counters {ticks, frames, skipped, late, drawMs, maxDrawMs, targetFps, active, width, height}
	 * @param {Function} [source.videoTrack] returns MediaStreamTrack captured from canvas (or null)
	 * @param {Function} [source.outputs] returns outputs with cumulative counters (see RTMPSender getDiagnostics())
	 * @param {Function} [source.recorders] returns names of active local recorders, e.g. ["mp4"]
	 */
	function livestreamProbe(source) {
		var D = Q.Media.Diagnostics;
		var round = D.round;
		var prevRender = null;
		var prevTrack = null;
		var prevOutputs = {};

		function call(fn) {
			try {
				return fn ? fn() : null;
			} catch (e) {
				return null;
			}
		}

		function delta(current, previous, key) {
			var d = (current[key] || 0) - (previous ? previous[key] || 0 : 0);
			return d < 0 ? current[key] || 0 : d; //counter was reset
		}

		var probe = {
			name: 'livestream',

			collect: function (session, interval) {
				var result = {};

				var render = call(source.renderStats);
				if (render && render.active) {
					var dTicks = delta(render, prevRender, 'ticks');
					var dFrames = delta(render, prevRender, 'frames');
					var dSkipped = delta(render, prevRender, 'skipped');
					var dLate = delta(render, prevRender, 'late');
					var dDraw = delta(render, prevRender, 'drawMs');
					result.r = {
						fps: round(dFrames / interval, 1),
						tgt: render.targetFps,
						drawMs: dFrames ? round(dDraw / dFrames, 1) : null,
						drawMax: round(render.maxDrawMs, 0),
						skip: dTicks ? round(dSkipped / dTicks * 100, 1) : 0,
						late: dFrames + dLate ? round(dLate / (dFrames + dLate) * 100, 1) : 0
					};
					if (render.width) {
						result.r.w = render.width;
						result.r.h = render.height;
					}
				}
				prevRender = render;

				//Chrome: MediaStreamTrack.stats of video track (frames delivered to sinks / discarded)
				var track = call(source.videoTrack);
				var trackStats = track && track.readyState === 'live' && track.stats;
				if (trackStats && trackStats.totalFrames != null) {
					var current = { id: track.id, delivered: trackStats.deliveredFrames, discarded: trackStats.discardedFrames, total: trackStats.totalFrames };
					if (prevTrack && prevTrack.id === current.id) {
						var dTotal = current.total - prevTrack.total;
						result.trk = {
							fps: round((current.delivered - prevTrack.delivered) / interval, 1),
							disc: dTotal > 0 ? round((current.discarded - prevTrack.discarded) / dTotal * 100, 1) : 0
						};
					}
					prevTrack = current;
				} else {
					prevTrack = null;
				}

				var outputs = call(source.outputs) || [];
				var seen = {};
				var t = Date.now();
				result.o = outputs.map(function (o) {
					var key = o.id + '|' + o.startTime;
					seen[key] = true;
					var prev = prevOutputs[key];
					var state = prev ? prev.state : {};
					var out = {
						id: o.id,
						type: o.type,
						conn: o.connected ? 1 : 0,
						kbps: Math.round(delta(o, prev, 'bytes') * 8 / 1000 / interval)
					};
					if (o.targets && o.targets.length) out.tg = o.targets;
					var skipped = delta(o, prev, 'bytesSkipped');
					if (skipped) out.lostKbps = Math.round(skipped * 8 / 1000 / interval);
					if (o.frames) {
						out.encFps = round(delta(o, prev, 'frames') / interval, 1);
						//how far encoded media time is behind wall clock, relative to the moment first frames came
						var wall = (t - o.startTime) / 1000;
						if (state.base == null) state.base = wall - o.mediaSec;
						out.behind = round(Math.max(0, wall - o.mediaSec - state.base), 1);
					}
					if (o.bufferedBytes != null) out.buf = o.bufferedBytes;
					if (o.bufferedPackets) out.bufPk = o.bufferedPackets;
					var disconnects = delta(o, prev, 'disconnects');
					if (disconnects) out.disc = disconnects;

					var reports = o.serverReports || [];
					var last = reports[reports.length - 1];
					if (last) {
						out.srv = { inKbps: last.inKbps, run: last.running ? 1 : 0 };
						if (last.ff) {
							out.srv.fps = last.ff.fps;
							out.srv.kbps = last.ff.kbps;
							out.srv.speed = last.ff.speed;
							out.srv.drop = last.ff.drop;
							out.srv.dup = last.ff.dup;
						}
						if (last.placeholder) out.srv.ph = 1;
						var stale = reports.reduce(function (n, r) { return n + (r.stale || 0); }, 0);
						if (stale) out.srv.stale = stale;
						if (prev && prev.srv && last.ff && prev.srv.drop != null) {
							out.srv.dropNew = Math.max(0, last.ff.drop - prev.srv.drop);
						}
					}
					var errors = 0;
					reports.forEach(function (r) {
						(r.errors || []).forEach(function (e) {
							errors++;
							session.record({ k: 'ev', t: e.t || r.t, e: 'output-error', o: o.id, msg: e.msg });
						});
						if (r.errorsSkipped) {
							errors += r.errorsSkipped;
							session.record({ k: 'ev', t: r.t, e: 'output-error', o: o.id, msg: r.errorsSkipped + ' more errors were not reported' });
						}
						if (r.exit) {
							session.record({ k: 'ev', t: r.t, e: 'output-exit', o: o.id, code: r.exit.code, signal: r.exit.signal, ended: r.exit.ended });
							if (!r.exit.ended) out.stopped = 1;
						}
					});
					if (errors) out.err = errors;

					prevOutputs[key] = {
						bytes: o.bytes,
						bytesSkipped: o.bytesSkipped,
						frames: o.frames,
						disconnects: o.disconnects,
						srv: last && last.ff ? { drop: last.ff.drop } : (prev ? prev.srv : null),
						state: state
					};
					return out;
				});
				Object.keys(prevOutputs).forEach(function (key) {
					if (!seen[key]) delete prevOutputs[key];
				});
				if (!result.o.length) delete result.o;

				var recorders = call(source.recorders);
				if (recorders && recorders.length) result.rec = recorders;
				return result;
			},

			evaluate: function (sample) {
				var findings = [];
				function add(aspect, level, reason) {
					findings.push({ aspect: aspect, level: level, reason: reason });
				}
				var r = sample.r;
				if (r && r.tgt) {
					if (r.fps < r.tgt * 0.5) add('device', 2, 'render-fps-low');
					else if (r.fps < r.tgt * 0.8) add('device', 1, 'render-fps-low');
					var budget = 1000 / r.tgt;
					if (r.drawMs != null) {
						if (r.drawMs > budget * 0.9) add('device', 2, 'render-slow');
						else if (r.drawMs > budget * 0.6) add('device', 1, 'render-slow');
					}
				}
				if (sample.trk && sample.trk.disc > 10) add('device', 1, 'captured-frames-discarded');
				(sample.o || []).forEach(function (o) {
					if (o.behind > 10) add('device', 2, 'encoder-behind');
					else if (o.behind > 4) add('device', 1, 'encoder-behind');

					if (!o.conn) add('network', 2, 'server-disconnected');
					if (o.lostKbps) add('network', 2, 'stream-data-lost');
					if (o.buf > 2 * 1048576) add('network', 2, 'upload-slow');
					else if (o.buf > 512 * 1024) add('network', 1, 'upload-slow');
					if (o.stopped) add('network', 2, 'stream-stopped');
					var srv = o.srv;
					if (srv) {
						if (srv.ph) add('network', 2, 'viewers-see-placeholder');
						if (srv.run && srv.speed != null) {
							if (srv.speed < 0.8) add('network', 2, 'stream-slower-than-realtime');
							else if (srv.speed < 0.95) add('network', 1, 'stream-slower-than-realtime');
						}
						if (srv.dropNew) add('network', 1, 'server-dropped-frames');
					}
					if (o.err) add('network', 1, 'endpoint-errors');
				});
				return findings;
			}
		};
		return probe;
	}

	Q.Media.Diagnostics.probes.livestream = livestreamProbe;

})(Q);
