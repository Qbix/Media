/**
 * Q.Media.Diagnostics - collects client diagnostics during a session (WebRTC call, livestream...)
 * and sends them to the server (Media/webrtc PUT, slot "diagnostics") with timestamps,
 * so the session can be replayed on the dashboard (Media/webrtc/diagnostics tool).
 *
 * The core is not tied to WebRTC. It collects:
 *  - public device info (OS, browser, cores, memory, GPU, screen, network type);
 *  - CPU pressure (Compute Pressure API, when available);
 *  - main thread load (event loop lag, long tasks), that works in every browser;
 *  - console errors, uncaught errors and unhandled promise rejections;
 *  - optionally debug logs.
 * Source-specific metrics come from probes (see Q.Media.Diagnostics.probes), e.g. the WebRTC
 * probe reads RTCPeerConnection.getStats(). A probe is an object with methods:
 *  - collect(session, intervalSeconds) -> Promise<Object> fields merged into the sample record;
 *  - evaluate(sample) -> Array of {aspect: "device"|"network", level: 0|1|2, reason: String};
 *  - start(session), stop(session) (optional).
 *
 * Every sample gets a health estimate {device, network} ("good", "fair", "poor"), smoothed so that a
 * single spike doesn't change it. Session emits events: "sample", "health", "notice", "error".
 *
 * @module Media
 * @class Media.Diagnostics
 */
(function (Q) {
	"use strict";

	var Media = Q.Media = Q.Media || {};
	if (Media.Diagnostics) {
		return;
	}

	var LEVELS = ['good', 'fair', 'poor'];
	var CPU_STATES = { nominal: 0, fair: 1, serious: 2, critical: 3 };
	var MAX_MESSAGE = 1000;
	var MAX_STACK = 3000;

	var _sessions = [];
	var _earlyErrors = []; // errors that happened before any session started
	var _hooksInstalled = false;
	var _reporting = false;

	function now() {
		return Date.now();
	}

	function truncate(s, max) {
		s = String(s == null ? '' : s);
		return s.length > max ? s.slice(0, max) + '…' : s;
	}

	function round(value, digits) {
		if (value == null || !isFinite(value)) return undefined;
		var m = Math.pow(10, digits || 0);
		return Math.round(value * m) / m;
	}

	/**
	 * Short, safe text representation of any value (limited depth, no cycles, no DOM dumps)
	 */
	function brief(value, depth) {
		depth = depth || 0;
		if (value == null || typeof value === 'number' || typeof value === 'boolean') return String(value);
		if (typeof value === 'string') return value;
		if (typeof value === 'function') return 'function ' + (value.name || '');
		if (value instanceof Error || (value && value.name && value.message !== undefined)) {
			return value.name + ': ' + value.message;
		}
		if (typeof Node !== 'undefined' && value instanceof Node) return '<' + value.nodeName + '>';
		if (depth > 1) return Array.isArray(value) ? '[Array(' + value.length + ')]' : '{…}';
		try {
			if (Array.isArray(value)) {
				return '[' + value.slice(0, 10).map(function (v) { return brief(v, depth + 1); }).join(', ')
					+ (value.length > 10 ? ', …' : '') + ']';
			}
			var keys = Object.keys(value).slice(0, 15);
			return '{' + keys.map(function (k) {
				return k + ': ' + brief(value[k], depth + 1);
			}).join(', ') + (Object.keys(value).length > 15 ? ', …' : '') + '}';
		} catch (e) {
			return Object.prototype.toString.call(value);
		}
	}

	function levelName(level) {
		return LEVELS[level] || 'good';
	}

	/**
	 * Report an error to all running sessions (or keep it until a session starts)
	 */
	function reportError(entry) {
		if (_reporting) return; //error thrown while reporting error
		_reporting = true;
		try {
			entry.t = entry.t || now();
			entry.msg = truncate(entry.msg, MAX_MESSAGE);
			if (entry.stack) entry.stack = truncate(entry.stack, MAX_STACK);
			var receivers = _sessions.filter(function (session) {
				return session.options.captureErrors !== false;
			});
			if (receivers.length) {
				receivers.forEach(function (session) {
					session.reportError(entry);
				});
			} else {
				_earlyErrors.push(entry);
				if (_earlyErrors.length > 50) _earlyErrors.shift();
			}
		} catch (e) {
		} finally {
			_reporting = false;
		}
	}

	function installHooks() {
		if (_hooksInstalled) return;
		_hooksInstalled = true;

		window.addEventListener('error', function (e) {
			//resource loading errors don't bubble to window, so these are script errors
			reportError({
				lvl: 'uncaught',
				msg: e.message || (e.error && e.error.message) || 'Script error',
				src: e.filename,
				line: e.lineno,
				col: e.colno,
				stack: e.error && e.error.stack
			});
		});

		window.addEventListener('unhandledrejection', function (e) {
			var reason = e.reason;
			reportError({
				lvl: 'rejection',
				msg: brief(reason),
				stack: reason && reason.stack
			});
		});

		var originalError = console.error;
		console.error = function () {
			try {
				var args = Array.prototype.slice.call(arguments);
				var errorArg = args.filter(function (a) { return a instanceof Error; })[0];
				reportError({
					lvl: 'console',
					msg: args.map(function (a) { return brief(a); }).join(' '),
					stack: errorArg ? errorArg.stack : (new Error()).stack.split('\n').slice(2).join('\n')
				});
			} catch (e) {}
			return originalError.apply(console, arguments);
		};
	}

	function parseOS(ua, uaData) {
		var os = { name: null, version: null };
		if (uaData && uaData.platform) {
			os.name = uaData.platform;
			os.version = uaData.platformVersion || null;
			if (os.name === 'Windows' && os.version) {
				//https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11
				os.version = parseInt(os.version) >= 13 ? '11' : '10';
			}
			return os;
		}
		var m;
		if ((m = ua.match(/Windows NT ([\d.]+)/))) {
			os.name = 'Windows';
			os.version = { '10.0': '10+', '6.3': '8.1', '6.2': '8', '6.1': '7' }[m[1]] || m[1];
		} else if ((m = ua.match(/(iPhone|iPad|iPod).*? OS ([\d_]+)/))) {
			os.name = 'iOS';
			os.version = m[2].replace(/_/g, '.');
		} else if ((m = ua.match(/Android ([\d.]+)/))) {
			os.name = 'Android';
			os.version = m[1];
		} else if ((m = ua.match(/Mac OS X ([\d_.]+)/))) {
			os.name = 'macOS';
			os.version = m[1].replace(/_/g, '.');
		} else if (/CrOS/.test(ua)) {
			os.name = 'Chrome OS';
		} else if (/Linux/.test(ua)) {
			os.name = 'Linux';
		}
		return os;
	}

	function parseBrowser(ua, uaData) {
		if (uaData && uaData.fullVersionList) {
			var preferred = ['Microsoft Edge', 'Opera', 'Brave', 'Google Chrome', 'Chromium'];
			for (var i = 0; i < preferred.length; i++) {
				for (var j = 0; j < uaData.fullVersionList.length; j++) {
					if (uaData.fullVersionList[j].brand === preferred[i]) {
						return { name: preferred[i], version: uaData.fullVersionList[j].version };
					}
				}
			}
		}
		var rules = [
			['Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/],
			['Opera', /OPR\/([\d.]+)/],
			['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
			['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
			['Safari', /Version\/([\d.]+).*Safari/]
		];
		for (var r = 0; r < rules.length; r++) {
			var m = ua.match(rules[r][1]);
			if (m) return { name: rules[r][0], version: m[1] };
		}
		return { name: null, version: null };
	}

	function getGPU() {
		try {
			var canvas = document.createElement('canvas');
			var gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
			if (!gl) return null;
			var ext = gl.getExtension('WEBGL_debug_renderer_info');
			var result = {
				vendor: gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
				renderer: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
			};
			var lose = gl.getExtension('WEBGL_lose_context');
			if (lose) lose.loseContext();
			return result;
		} catch (e) {
			return null;
		}
	}

	function getConnectionInfo() {
		var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
		if (!c) return null;
		return { type: c.type, effectiveType: c.effectiveType, downlink: c.downlink, rtt: c.rtt, saveData: c.saveData };
	}

	/**
	 * Collect public info about the device and browser
	 * @method collectDeviceInfo
	 * @static
	 * @return {Promise} resolves with info object
	 */
	function collectDeviceInfo() {
		var nav = navigator;
		var ua = nav.userAgent;
		var info = {
			ua: ua,
			language: nav.language,
			timezone: (function () {
				try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return null; }
			})(),
			cores: nav.hardwareConcurrency || null,
			memory: nav.deviceMemory || null, //GB, rounded and capped at 8 by browsers
			touchPoints: nav.maxTouchPoints || 0,
			mobile: Q.info ? !!Q.info.isMobile : null,
			cordova: Q.info ? !!Q.info.isCordova : null,
			screen: {
				width: screen.width,
				height: screen.height,
				dpr: window.devicePixelRatio || 1
			},
			gpu: getGPU(),
			connection: getConnectionInfo(),
			pressureApi: typeof PressureObserver !== 'undefined',
			pageStartTime: (performance && performance.timeOrigin) ? Math.round(performance.timeOrigin) : null
		};
		var finish = function (uaData) {
			info.os = parseOS(ua, uaData);
			info.browser = parseBrowser(ua, uaData);
			if (uaData) {
				info.architecture = uaData.architecture || null;
				info.bitness = uaData.bitness || null;
				info.model = uaData.model || null;
				if (uaData.mobile != null) info.mobile = uaData.mobile;
			}
			return info;
		};
		if (nav.userAgentData && nav.userAgentData.getHighEntropyValues) {
			return nav.userAgentData.getHighEntropyValues(
				['platform', 'platformVersion', 'architecture', 'bitness', 'model', 'fullVersionList']
			).then(finish, function () {
				return finish(null);
			});
		}
		return Promise.resolve(finish(null));
	}

	/**
	 * A diagnostics session
	 * @class Media.Diagnostics.Session
	 * @constructor
	 * @param {Object} options
	 * @param {String} options.publisherId room stream publisher
	 * @param {String} options.streamName room stream name
	 * @param {String} options.connectionId id of this connection (e.g. time of joining the room)
	 * @param {String} [options.kind="webrtc"]
	 * @param {Number} [options.sampleInterval=5000] ms between samples
	 * @param {Number} [options.uploadInterval=15000] ms between uploads; the first upload is sent right after
	 *  the first sample, so short connections are stored too
	 * @param {Boolean} [options.captureLogs=false] whether to store debug logs (see log())
	 * @param {Object} [options.info] extra info merged into device info
	 * @param {Number} [options.noticeCooldown=300000] min ms between notices of the same kind
	 * @param {Boolean} [options.captureErrors=true] store console and uncaught errors of the page;
	 *  set false when another session of the page already stores them
	 */
	function Session(options) {
		this.options = Q.extend({}, Session.defaults, options);
		this.queue = [];
		this.probes = [];
		this.handlers = {};
		this.health = { device: 0, network: 0, reasons: [] };
		this._smoothing = {};
		this._lastNotice = {};
		this._errorKeys = {};
		this._rate = { errors: { start: 0, count: 0, suppressed: 0 }, logs: { start: 0, count: 0, suppressed: 0 } };
		this.pressure = { supported: false, state: null, worst: null };
		this.mainThread = { maxLag: 0, longTasks: 0 };
		this.running = false;
		this.infoSent = false;
		this.failures = 0;
	}

	Session.defaults = {
		kind: 'webrtc',
		sampleInterval: 5000,
		uploadInterval: 15000,
		captureLogs: false,
		captureErrors: true,
		maxQueue: 3000,
		maxRequestChars: 200000,
		errorsPerMinute: 30,
		logsPerMinute: 300,
		noticeCooldown: 5 * 60 * 1000,
		//samples in a row needed to raise / to lower the health level
		worsenAfter: 2,
		improveAfter: 3
	};

	Session.prototype.on = function (name, handler) {
		(this.handlers[name] = this.handlers[name] || []).push(handler);
		return this;
	};

	Session.prototype.off = function (name, handler) {
		var list = this.handlers[name];
		if (!list) return this;
		var i = list.indexOf(handler);
		if (i > -1) list.splice(i, 1);
		return this;
	};

	Session.prototype.emit = function (name, data) {
		var list = (this.handlers[name] || []).slice();
		for (var i = 0; i < list.length; i++) {
			try {
				list[i].call(this, data);
			} catch (e) {
				console.warn('Media.Diagnostics: "' + name + '" handler failed', e);
			}
		}
	};

	/**
	 * Add a probe (see class description). Can be called before or after start().
	 * @method addProbe
	 * @param {Object} probe
	 */
	Session.prototype.addProbe = function (probe) {
		this.probes.push(probe);
		if (this.running && probe.start) probe.start(this);
		return this;
	};

	Session.prototype.start = function () {
		if (this.running) return this;
		var self = this;
		this.running = true;
		this.startTime = now();
		this.lastSampleTime = this.startTime;
		_sessions.push(this);

		installHooks();
		if (this.options.captureErrors !== false) {
			_earlyErrors.splice(0).forEach(function (entry) {
				self.reportError(entry);
			});
		}

		collectDeviceInfo().then(function (info) {
			self.info = Q.extend(info, self.options.info || {}, {
				kind: self.options.kind,
				startTime: self.startTime
			});
			self.emit('info', self.info);
		});

		this._startPressure();
		this._startMainThreadMonitor();
		this.probes.forEach(function (probe) {
			if (probe.start) probe.start(self);
		});

		this._sampleTimer = setInterval(function () {
			self.sample();
		}, this.options.sampleInterval);
		this._uploadTimer = setInterval(function () {
			self.upload();
		}, this.options.uploadInterval);

		this._onPageHide = function () {
			self.upload(true);
		};
		window.addEventListener('pagehide', this._onPageHide);

		this._firstUploadPending = true;
		this.record({ k: 'ev', t: this.startTime, e: 'start' });
		return this;
	};

	/**
	 * Stop collecting and send everything that is left
	 * @method stop
	 * @param {Function} [callback] called when the last upload finished
	 */
	Session.prototype.stop = function (callback) {
		if (!this.running) return Q.handle(callback);
		var self = this;
		this.running = false;
		clearInterval(this._sampleTimer);
		clearInterval(this._uploadTimer);
		clearInterval(this._lagTimer);
		window.removeEventListener('pagehide', this._onPageHide);
		if (this._longTaskObserver) this._longTaskObserver.disconnect();
		if (this.pressureObserver) {
			try { this.pressureObserver.disconnect(); } catch (e) {}
		}
		this.probes.forEach(function (probe) {
			if (probe.stop) probe.stop(self);
		});
		var index = _sessions.indexOf(this);
		if (index > -1) _sessions.splice(index, 1);
		this.record({ k: 'ev', t: now(), e: 'stop' });
		this.uploading = false;
		this.retryAt = 0;
		this.upload(false, callback);
	};

	Session.prototype._startPressure = function () {
		var self = this;
		if (typeof PressureObserver === 'undefined') return;
		try {
			this.pressure.supported = true;
			this.pressureObserver = new PressureObserver(function (records) {
				var last = records[records.length - 1];
				if (!last) return;
				var previous = self.pressure.state;
				self.pressure.state = last.state;
				if (last.ownContributionEstimate != null) {
					self.pressure.own = last.ownContributionEstimate;
				}
				records.forEach(function (r) {
					if (self.pressure.worst == null || CPU_STATES[r.state] > CPU_STATES[self.pressure.worst]) {
						self.pressure.worst = r.state;
					}
				});
				if (previous !== last.state) {
					self.record({ k: 'ev', t: now(), e: 'cpu', v: last.state, prev: previous });
				}
			});
			var result = this.pressureObserver.observe('cpu', { sampleInterval: 2000 });
			if (result && result.catch) {
				result.catch(function (e) {
					self.pressure.supported = false;
					self.pressure.error = e && e.name;
				});
			}
		} catch (e) {
			//e.g. NotAllowedError in iframe without "compute-pressure" permission policy
			this.pressure.supported = false;
			this.pressure.error = e && e.name;
		}
	};

	Session.prototype._startMainThreadMonitor = function () {
		var self = this;
		var step = 500;
		var expected = performance.now() + step;
		this._lagTimer = setInterval(function () {
			var t = performance.now();
			var lag = Math.max(0, t - expected);
			expected = t + step;
			//timers of hidden tabs are throttled by browser, it's not device load
			if (document.visibilityState === 'hidden') return;
			if (lag > self.mainThread.maxLag) self.mainThread.maxLag = lag;
		}, step);

		try {
			if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes
				&& PerformanceObserver.supportedEntryTypes.indexOf('longtask') !== -1) {
				this._longTaskObserver = new PerformanceObserver(function (list) {
					list.getEntries().forEach(function (entry) {
						self.mainThread.longTasks += entry.duration;
					});
				});
				this._longTaskObserver.observe({ type: 'longtask', buffered: false });
			}
		} catch (e) {}
	};

	/**
	 * Take a sample: core metrics + metrics from probes; evaluate health; queue it for upload
	 * @method sample
	 * @return {Promise}
	 */
	Session.prototype.sample = function () {
		var self = this;
		if (this._sampling) return Promise.resolve();
		this._sampling = true;
		var t = now();
		var interval = Math.max(0.001, (t - this.lastSampleTime) / 1000);
		this.lastSampleTime = t;

		var sample = { k: 's', t: t };
		if (this.pressure.supported) {
			sample.cpu = this.pressure.worst || this.pressure.state;
			if (this.pressure.own != null) sample.cpuOwn = round(this.pressure.own, 2);
			this.pressure.worst = null;
		}
		sample.lag = Math.round(this.mainThread.maxLag);
		if (this._longTaskObserver) sample.lt = round(Math.min(1, this.mainThread.longTasks / 1000 / interval), 2);
		this.mainThread.maxLag = 0;
		this.mainThread.longTasks = 0;
		if (performance.memory) sample.heap = Math.round(performance.memory.usedJSHeapSize / 1048576);
		if (document.visibilityState === 'hidden') sample.hidden = 1;
		var connection = getConnectionInfo();
		if (connection && connection.effectiveType) sample.ect = connection.effectiveType;

		var probeResults = this.probes.map(function (probe) {
			return Promise.resolve()
				.then(function () {
					return probe.collect ? probe.collect(self, interval) : null;
				})
				.then(function (fields) {
					if (fields) Q.extend(sample, fields);
				}, function (e) {
					sample.probeError = truncate(brief(e), 200);
				});
		});

		return Promise.all(probeResults).then(function () {
			var raw = self.evaluate(sample);
			self._updateHealth(raw, t);
			sample.h = {
				d: levelName(self.health.device),
				n: levelName(self.health.network)
			};
			if (raw.reasons.length) sample.h.r = raw.reasons;
			self.record(sample);
			self.emit('sample', sample);
			if (self._firstUploadPending && self.running) {
				//don't wait for uploadInterval: connections shorter than it would otherwise
				//depend only on the final upload when the page closes, which can fail
				self._firstUploadPending = false;
				self.upload();
			}
		}).then(function () {
			self._sampling = false;
		}, function (e) {
			self._sampling = false;
			console.warn('Media.Diagnostics: sample failed', e);
		});
	};

	/**
	 * Raw (not smoothed) health of the sample
	 * @method evaluate
	 * @param {Object} sample
	 * @return {Object} {device: level, network: level, reasons: [String]}
	 */
	Session.prototype.evaluate = function (sample) {
		var findings = [];
		if (sample.cpu === 'critical') findings.push({ aspect: 'device', level: 2, reason: 'cpu-critical' });
		else if (sample.cpu === 'serious') findings.push({ aspect: 'device', level: 1, reason: 'cpu-serious' });
		if (!sample.hidden) {
			if (sample.lag > 1000) findings.push({ aspect: 'device', level: 2, reason: 'main-thread-blocked' });
			else if (sample.lag > 300) findings.push({ aspect: 'device', level: 1, reason: 'main-thread-blocked' });
			if (sample.lt > 0.5) findings.push({ aspect: 'device', level: 2, reason: 'long-tasks' });
			else if (sample.lt > 0.25) findings.push({ aspect: 'device', level: 1, reason: 'long-tasks' });
		}
		this.probes.forEach(function (probe) {
			if (!probe.evaluate) return;
			try {
				findings = findings.concat(probe.evaluate(sample) || []);
			} catch (e) {}
		});
		var result = { device: 0, network: 0, reasons: [] };
		findings.forEach(function (f) {
			if (f.level > result[f.aspect]) result[f.aspect] = f.level;
			if (f.level > 0 && result.reasons.indexOf(f.reason) === -1) result.reasons.push(f.reason);
		});
		return result;
	};

	Session.prototype._updateHealth = function (raw, t) {
		var self = this;
		var changed = false;
		['device', 'network'].forEach(function (aspect) {
			var s = self._smoothing[aspect] = self._smoothing[aspect] || { worse: 0, better: 0 };
			var current = self.health[aspect];
			var level = raw[aspect];
			if (level > current) {
				s.better = 0;
				if (++s.worse >= self.options.worsenAfter) {
					self.health[aspect] = level;
					s.worse = 0;
				}
			} else if (level < current) {
				s.worse = 0;
				if (++s.better >= self.options.improveAfter) {
					self.health[aspect] = level;
					s.better = 0;
				}
			} else {
				s.worse = s.better = 0;
			}
			if (self.health[aspect] !== current) changed = true;
		});
		this.health.reasons = raw.reasons;
		if (!changed) return;

		var health = this.getHealth();
		this.record({ k: 'ev', t: t, e: 'health', d: health.device, n: health.network, r: raw.reasons });
		this.emit('health', health);

		['device', 'network'].forEach(function (aspect) {
			if (self.health[aspect] < 2) return;
			var last = self._lastNotice[aspect] || 0;
			if (t - last < self.options.noticeCooldown) return;
			self._lastNotice[aspect] = t;
			self.record({ k: 'ev', t: t, e: 'notice', v: aspect });
			self.emit('notice', { aspect: aspect, health: health });
		});
	};

	/**
	 * Current smoothed health
	 * @method getHealth
	 * @return {Object} {device: "good"|"fair"|"poor", network: ..., reasons: [String]}
	 */
	Session.prototype.getHealth = function () {
		return {
			device: levelName(this.health.device),
			network: levelName(this.health.network),
			reasons: this.health.reasons.slice()
		};
	};

	/**
	 * Queue a record for upload
	 * @method record
	 * @param {Object} record must have "k" (kind) and "t" (timestamp in ms)
	 */
	Session.prototype.record = function (record) {
		this.queue.push(record);
		if (this.queue.length > this.options.maxQueue) {
			//keep the newest; drop samples first so errors survive longer
			var dropIndex = -1;
			for (var i = 0; i < this.queue.length; i++) {
				if (this.queue[i].k === 's' || this.queue[i].k === 'log') {
					dropIndex = i;
					break;
				}
			}
			this.queue.splice(dropIndex > -1 ? dropIndex : 0, 1);
		}
	};

	Session.prototype._allow = function (type, t) {
		var limit = type === 'errors' ? this.options.errorsPerMinute : this.options.logsPerMinute;
		var rate = this._rate[type];
		if (t - rate.start > 60000) {
			if (rate.suppressed) {
				this.record({ k: type === 'errors' ? 'err' : 'log', t: t, lvl: 'suppressed', msg: rate.suppressed + ' ' + type + ' were not stored (rate limit)', n: rate.suppressed });
			}
			rate.start = t;
			rate.count = 0;
			rate.suppressed = 0;
		}
		if (rate.count >= limit) {
			rate.suppressed++;
			return false;
		}
		rate.count++;
		return true;
	};

	/**
	 * Store an error. Repeated errors that weren't uploaded yet are counted instead of duplicated.
	 * @method reportError
	 * @param {Object} entry {lvl, msg, stack, src, line, col, t}
	 */
	Session.prototype.reportError = function (entry) {
		var key = entry.lvl + '|' + entry.msg + '|' + (entry.src || '') + '|' + (entry.line || '');
		var existing = this._errorKeys[key];
		if (existing && this.queue.indexOf(existing) !== -1) {
			existing.n = (existing.n || 1) + 1;
			existing.last = entry.t;
			return;
		}
		if (!this._allow('errors', entry.t)) return;
		var record = Q.extend({ k: 'err' }, entry);
		this._errorKeys[key] = record;
		this.record(record);
		this.emit('error', record);
	};

	/**
	 * Store a debug log line (only if options.captureLogs)
	 * @method log
	 * @param {String} source e.g. file name
	 * @param {Array} args console.log arguments
	 */
	Session.prototype.log = function (source, args) {
		if (!this.options.captureLogs || !this.running) return;
		var t = now();
		if (!this._allow('logs', t)) return;
		var text = Array.prototype.map.call(args || [], function (a) { return brief(a); }).join(' ');
		this.record({ k: 'log', t: t, src: source, msg: truncate(text, 500) });
	};

	Session.prototype._fields = function (data) {
		return {
			publisherId: this.options.publisherId,
			streamName: this.options.streamName,
			connectionId: this.options.connectionId,
			kind: this.options.kind,
			data: JSON.stringify(data)
		};
	};

	/**
	 * Send queued records to server
	 * @method upload
	 * @param {Boolean} [useBeacon] use navigator.sendBeacon (page is being closed)
	 * @param {Function} [callback]
	 */
	Session.prototype.upload = function (useBeacon, callback) {
		var self = this;
		var t = now();
		var includeInfo = !this.infoSent && this.info;
		if ((!this.queue.length && !includeInfo) || (!useBeacon && (this.uploading || t < (this.retryAt || 0)))) {
			return Q.handle(callback);
		}

		var maxChars = useBeacon ? 60000 : this.options.maxRequestChars; //sendBeacon payload limit is 64KB
		var count = Math.min(this.queue.length, 1000);
		var data, json;
		while (true) {
			data = { sentTime: t, records: this.queue.slice(0, count) };
			if (includeInfo) data.info = this.info;
			json = JSON.stringify(data);
			if (json.length <= maxChars || count <= 1) break;
			count = Math.floor(count / 2);
		}
		if (json.length > maxChars) {
			//single huge record, drop it
			this.queue.splice(0, count);
			return Q.handle(callback);
		}
		var batch = this.queue.splice(0, count);

		if (useBeacon) {
			if (navigator.sendBeacon) {
				var form = new FormData();
				var fields = this._fields(data);
				for (var k in fields) form.append(k, fields[k]);
				var url = Q.ajaxExtend(Q.action('Media/webrtc'), 'diagnostics', { method: 'PUT' });
				if (!navigator.sendBeacon(url, form)) this.queue = batch.concat(this.queue);
			}
			return Q.handle(callback);
		}

		this.uploading = true;
		Q.req('Media/webrtc', ['diagnostics'], function (err, response) {
			self.uploading = false;
			var msg = Q.firstErrorMessage(err, response && response.errors);
			if (msg) {
				self.failures++;
				self.queue = batch.concat(self.queue);
				//back off: 15s, 30s, ... up to 5 min
				self.retryAt = now() + Math.min(300000, self.options.uploadInterval * self.failures);
				console.warn('Media.Diagnostics: upload failed: ' + msg);
				return Q.handle(callback);
			}
			self.failures = 0;
			self.retryAt = 0;
			if (includeInfo) self.infoSent = true;
			if (self.queue.length && !self.running) {
				//stopped: send the rest now
				return self.upload(false, callback);
			}
			Q.handle(callback);
		}, {
			method: 'put',
			fields: this._fields(data)
		});
	};

	Media.Diagnostics = {
		Session: Session,
		LEVELS: LEVELS,
		probes: {},
		collectDeviceInfo: collectDeviceInfo,
		parseOS: parseOS,
		parseBrowser: parseBrowser,
		brief: brief,
		round: round,
		reportError: reportError,
		installHooks: installHooks,
		/**
		 * Sessions that are running now
		 * @method sessions
		 * @return {Array}
		 */
		sessions: function () {
			return _sessions.slice();
		}
	};

	//capture errors from the moment this file is loaded
	installHooks();

})(Q);
