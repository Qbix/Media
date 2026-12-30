(function ($, window, undefined) {
	"use strict";

	/**
	 * Media/webrtc/diagnostics tool.
	 * Dashboard for host/co-hosts with diagnostics of WebRTC call participants collected by Q.Media.Diagnostics:
	 * device info, CPU pressure, main thread load, encoding/decoding performance, network quality and errors.
	 * Works during the call (polls new data) and after it ended (pick a session).
	 * @module Media
	 * @class Media webrtc diagnostics
	 * @constructor
	 * @param {Object} options
	 * @param {String} options.publisherId room stream publisher
	 * @param {String} options.streamName room stream name (Media/webrtc/...)
	 * @param {String} [options.sessionId] session to show, defaults to the latest
	 * @param {Number} [options.pollInterval=10000] ms between updates while the session is live
	 * @param {Boolean} [options.fullPageLink=false] show link to the dashboard page (meeting/diagnostics)
	 * @param {String} [options.kind="webrtc"] what to show: "webrtc" (the call) or "livestream" (livestreaming editor)
	 */
	Q.Tool.define("Media/webrtc/diagnostics", function (options) {
		var tool = this;
		tool.connections = {};
		tool.offsets = {};
		tool.sessions = [];
		tool.charts = [];
		tool.nameElements = {};
		tool.element.classList.add('Media_diagnostics');
		Q.addStylesheet('{{Media}}/css/tools/webrtcDiagnostics.css', function () {
			tool.createLayout();
			tool.load();
		});
	},
	{
		publisherId: null,
		streamName: null,
		sessionId: null,
		pollInterval: 10000,
		fullPageLink: false,
		kind: 'webrtc',
		onLoad: new Q.Event()
	},
	{
		createLayout: function () {
			var tool = this;
			var el = tool.element;
			el.innerHTML = '';
			var header = tool.headerEl = make('div', 'Media_diagnostics_header');
			var title = tool.titleEl = make('div', 'Media_diagnostics_title');
			tool.kindButtons = {};
			var kinds = make('div', 'Media_diagnostics_kinds');
			kinds.setAttribute('role', 'group');
			kinds.setAttribute('aria-label', 'Data');
			[['webrtc', 'Call'], ['livestream', 'Livestreaming']].forEach(function (k) {
				var button = tool.kindButtons[k[0]] = make('button', 'Media_diagnostics_kind', k[1]);
				button.type = 'button';
				button.addEventListener('click', function () {
					if (tool.state.kind === k[0]) return;
					tool.state.kind = k[0];
					tool.state.sessionId = null;
					tool.selectedKey = null;
					tool.updateKind();
					tool.load(true);
				});
				kinds.appendChild(button);
			});
			tool.sessionSelect = make('select', 'Media_diagnostics_session');
			tool.sessionSelect.setAttribute('aria-label', 'Session');
			tool.sessionSelect.addEventListener('change', function () {
				tool.state.sessionId = tool.sessionSelect.value;
				tool.selectedKey = null;
				tool.load(true);
			});
			tool.statusEl = make('span', 'Media_diagnostics_status');
			var refresh = make('button', 'Media_diagnostics_button', 'Refresh');
			refresh.addEventListener('click', function () { tool.load(); });
			var download = make('button', 'Media_diagnostics_button', 'Download JSON');
			download.addEventListener('click', function () { tool.download(); });
			header.appendChild(title);
			header.appendChild(kinds);
			header.appendChild(tool.sessionSelect);
			header.appendChild(tool.statusEl);
			header.appendChild(refresh);
			header.appendChild(download);
			if (tool.state.fullPageLink) {
				var link = tool.fullPageLinkEl = make('a', 'Media_diagnostics_button', 'Open full page');
				link.target = '_blank';
				link.rel = 'noopener';
				header.appendChild(link);
			}
			el.appendChild(header);

			tool.summaryEl = make('div', 'Media_diagnostics_summary');
			tool.tableEl = make('div', 'Media_diagnostics_tableWrap');
			tool.detailsEl = make('div', 'Media_diagnostics_details');
			el.appendChild(tool.summaryEl);
			el.appendChild(tool.tableEl);
			el.appendChild(tool.detailsEl);
			tool.updateKind();
		},

		updateKind: function () {
			var tool = this;
			var kind = tool.state.kind;
			tool.titleEl.textContent = kind === 'livestream'
				? tool.getText('livestreamDashboardTitle', 'Livestream diagnostics')
				: tool.getText('dashboardTitle', 'Call diagnostics');
			if (tool.fullPageLinkEl) {
				tool.fullPageLinkEl.href = Q.url('meeting/diagnostics') + '?publisherId=' + encodeURIComponent(tool.state.publisherId)
					+ '&room=' + encodeURIComponent(tool.state.streamName.replace('Media/webrtc/', ''))
					+ (kind === 'livestream' ? '&kind=livestream' : '');
			}
			Q.each(tool.kindButtons, function (k, button) {
				button.setAttribute('aria-pressed', k === kind ? 'true' : 'false');
				button.classList.toggle('Media_diagnostics_kindActive', k === kind);
			});
		},

		getText: function (key, fallback) {
			var text = Q.Text.collection[Q.Text.language] && Q.Text.collection[Q.Text.language]['Media/content'];
			return Q.getObject('webrtc.diagnostics.' + key, text) || fallback;
		},

		/**
		 * Load new data from server
		 * @method load
		 * @param {Boolean} [reset] drop loaded data (another session was selected)
		 */
		load: function (reset) {
			var tool = this;
			var state = tool.state;
			clearTimeout(tool.pollTimeout);
			if (reset) {
				tool.connections = {};
				tool.offsets = {};
			}
			tool.statusEl.textContent = 'Loading…';
			var requestKind = state.kind;
			Q.req('Media/webrtc', ['diagnostics'], function (err, response) {
				if (requestKind !== state.kind) return; //kind was switched while loading
				var msg = Q.firstErrorMessage(err, response && response.errors);
				if (msg) {
					tool.statusEl.textContent = msg;
					return;
				}
				var data = response.slots.diagnostics;
				if (state.sessionId && state.sessionId !== data.sessionId) {
					tool.connections = {};
					tool.offsets = {};
				}
				tool.sessions = data.sessions || [];
				state.sessionId = data.sessionId;
				tool.live = !!data.sessionId && data.sessionId === data.currentSessionId && data.roomActive;
				var more = tool.merge(data.connections || {});
				tool.render();
				if (more) {
					return tool.load();
				}
				if (tool.live && document.body.contains(tool.element)) {
					tool.pollTimeout = setTimeout(function () { tool.load(); }, state.pollInterval);
				}
				Q.handle(state.onLoad, tool, []);
			}, {
				method: 'get',
				fields: {
					publisherId: state.publisherId,
					streamName: state.streamName,
					sessionId: state.sessionId || '',
					kind: state.kind,
					offsets: JSON.stringify(tool.offsets)
				}
			});
		},

		merge: function (connections) {
			var tool = this;
			var more = false;
			Q.each(connections, function (key, item) {
				var c = tool.connections[key];
				if (!c) {
					var sep = key.lastIndexOf('_');
					c = tool.connections[key] = {
						key: key,
						userId: key.substring(0, sep),
						connectionId: key.substring(sep + 1),
						info: null,
						skew: 0,
						samples: [],
						errors: [],
						events: [],
						logs: []
					};
				}
				if (item.info) c.info = item.info;
				(item.records || []).forEach(function (r) {
					if (r.k === 'batch') {
						//records of batch are in client time; server time of batch corrects clock skew
						if (r.t && r.srv) c.skew = r.srv - r.t;
						return;
					}
					r.at = r.t + c.skew;
					if (r.k === 's') c.samples.push(r);
					else if (r.k === 'err') c.errors.push(r);
					else if (r.k === 'ev') c.events.push(r);
					else if (r.k === 'log') c.logs.push(r);
				});
				tool.offsets[key] = item.offset;
				if (item.more) more = true;
			});
			return more;
		},

		render: function () {
			var tool = this;
			tool.renderSessions();
			var keys = Object.keys(tool.connections).sort(function (a, b) {
				return tool.connections[a].connectionId - tool.connections[b].connectionId;
			});
			tool.statusEl.className = 'Media_diagnostics_status' + (tool.live ? ' Media_diagnostics_live' : '');
			tool.statusEl.textContent = tool.live ? '● Live, updated ' + formatTime(Date.now()) : (keys.length ? 'Session ended' : '');
			if (!keys.length) {
				tool.summaryEl.innerHTML = '';
				tool.tableEl.innerHTML = '';
				tool.detailsEl.innerHTML = '';
				tool.detailsEl.appendChild(make('div', 'Media_diagnostics_empty', tool.state.kind === 'livestream'
					? 'No livestreaming or recording diagnostics for this session. They are collected while the livestreaming editor streams or records.'
					: 'No diagnostics data for this session yet.'));
				return;
			}
			if (!tool.selectedKey || !tool.connections[tool.selectedKey]) tool.selectedKey = keys[0];
			var summaries = keys.map(function (k) { return summarize(tool.connections[k]); });
			tool.renderSummary(summaries);
			tool.renderTable(summaries);
			tool.renderDetails(tool.connections[tool.selectedKey]);
		},

		renderSessions: function () {
			var tool = this;
			var select = tool.sessionSelect;
			select.innerHTML = '';
			if (!tool.sessions.length) {
				select.appendChild(new Option('No sessions', ''));
				return;
			}
			tool.sessions.forEach(function (s) {
				var label = (s.startTime ? formatDateTime(s.startTime) : 'Session ' + s.id) + ' · ' + s.connections + ' connection' + (s.connections == 1 ? '' : 's');
				var option = new Option(label, s.id);
				if (s.id === tool.state.sessionId) option.selected = true;
				select.appendChild(option);
			});
		},

		renderSummary: function (summaries) {
			var el = this.summaryEl;
			el.innerHTML = '';
			var users = {};
			var errors = 0, devicePoor = 0, networkPoor = 0, outputErrors = 0;
			summaries.forEach(function (s) {
				users[s.userId] = true;
				errors += s.errors;
				outputErrors += s.outputErrors;
				if (s.deviceWorst === 'poor') devicePoor++;
				if (s.networkWorst === 'poor') networkPoor++;
			});
			var tiles = this.state.kind === 'livestream' ? [
				['Streamers', Object.keys(users).length, summaries.length + ' streaming / recording run' + (summaries.length == 1 ? '' : 's')],
				['Overloaded devices', devicePoor, 'had "poor" device health'],
				['Unstable streams', networkPoor, 'had "poor" stream connection'],
				['Output errors', outputErrors, 'from ffmpeg and RTMP endpoints'],
				['Errors', errors, 'console and uncaught errors']
			] : [
				['Participants', Object.keys(users).length, summaries.length + ' connections'],
				['Overloaded devices', devicePoor, 'had "poor" device health'],
				['Poor connections', networkPoor, 'had "poor" network health'],
				['Errors', errors, 'console and uncaught errors']
			];
			tiles.forEach(function (tile) {
				var t = make('div', 'Media_diagnostics_tile');
				t.appendChild(make('div', 'Media_diagnostics_tileLabel', tile[0]));
				t.appendChild(make('div', 'Media_diagnostics_tileValue', String(tile[1])));
				t.appendChild(make('div', 'Media_diagnostics_tileNote', tile[2]));
				el.appendChild(t);
			});
		},

		nameElement: function (c) {
			var tool = this;
			if (tool.nameElements[c.key]) return tool.nameElements[c.key];
			var el = Q.Tool.setUpElement('div', 'Users/avatar', { userId: c.userId, icon: 20, short: true });
			Q.activate(el);
			return tool.nameElements[c.key] = el;
		},

		renderTable: function (summaries) {
			var tool = this;
			var livestream = tool.state.kind === 'livestream';
			var extraColumns = livestream
				? [['Outputs', 'outputs'], ['Canvas fps (avg)', 'fps'], ['Output errors', 'outputErrors']]
				: [['Encoder', 'encoder'], ['Decoder', 'decoder'], ['Relay', 'relay']];
			var table = make('table', 'Media_diagnostics_table');
			var head = make('tr');
			[livestream ? 'Streamer' : 'Participant', 'Device', 'Browser', 'Cores / memory', livestream ? 'Started' : 'Joined', 'Duration',
				'Device now (worst)', livestream ? 'Stream now (worst)' : 'Network now (worst)'].concat(extraColumns.map(function (c) { return c[0]; }), ['Errors']).forEach(function (h) {
				head.appendChild(make('th', null, h));
			});
			var thead = make('thead');
			thead.appendChild(head);
			table.appendChild(thead);
			var tbody = make('tbody');
			summaries.forEach(function (s) {
				var c = tool.connections[s.key];
				var tr = make('tr', s.key === tool.selectedKey ? 'Media_diagnostics_selected' : null);
				tr.tabIndex = 0;
				var nameCell = make('td');
				nameCell.appendChild(tool.nameElement(c));
				if (s.online) nameCell.appendChild(make('span', 'Media_diagnostics_online', 'online'));
				tr.appendChild(nameCell);
				[s.device, s.browser, s.hardware, s.joined, s.duration].forEach(function (v) {
					tr.appendChild(make('td', null, v || '—'));
				});
				tr.appendChild(healthCell(s.deviceNow, s.deviceWorst));
				tr.appendChild(healthCell(s.networkNow, s.networkWorst));
				extraColumns.forEach(function (column) {
					var v = s[column[1]];
					tr.appendChild(make('td', column[1] === 'outputErrors' && v ? 'Media_diagnostics_errorsCount' : null, v || v === 0 ? String(v) : '—'));
				});
				tr.appendChild(make('td', s.errors ? 'Media_diagnostics_errorsCount' : null, String(s.errors)));
				var select = function () {
					tool.selectedKey = s.key;
					tool.render();
				};
				tr.addEventListener('click', select);
				tr.addEventListener('keydown', function (e) {
					if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
				});
				tbody.appendChild(tr);
			});
			table.appendChild(tbody);
			tool.tableEl.innerHTML = '';
			tool.tableEl.appendChild(table);
		},

		renderDetails: function (c) {
			var tool = this;
			var el = tool.detailsEl;
			el.innerHTML = '';
			tool.charts = [];
			var info = c.info || {};

			var infoEl = make('div', 'Media_diagnostics_info');
			var gpu = info.gpu ? info.gpu.renderer : null;
			[
				['OS', info.os ? [info.os.name, info.os.version].filter(Boolean).join(' ') : null],
				['Browser', info.browser ? [info.browser.name, info.browser.version].filter(Boolean).join(' ') : null],
				['CPU cores', info.cores],
				['Memory', info.memory ? info.memory + ' GB' + (info.memory >= 8 ? '+' : '') : null],
				['GPU', gpu],
				['Screen', info.screen ? info.screen.width + '×' + info.screen.height + ' @' + info.screen.dpr + 'x' : null],
				['Network', info.connection ? [info.connection.type, info.connection.effectiveType].filter(Boolean).join(' / ') : null],
				['Pressure API', info.pressureApi == null ? null : (info.pressureApi ? 'supported' : 'not supported')],
				['Video codecs', info.videoCodecs ? info.videoCodecs.map(function (m) { return m.replace('video/', ''); }).join(', ') : null],
				['Mobile', info.mobile == null ? null : (info.mobile ? 'yes' : 'no')],
				['Streaming codec', info.streamingCodec],
				['WebCodecs', info.webCodecs == null ? null : (info.webCodecs ? 'supported' : 'not supported')],
				['Canvas', canvasSize(c.samples)]
			].forEach(function (row) {
				if (row[1] == null || row[1] === '') return;
				var item = make('div', 'Media_diagnostics_infoItem');
				item.appendChild(make('span', 'Media_diagnostics_infoLabel', row[0]));
				item.appendChild(make('span', 'Media_diagnostics_infoValue', String(row[1])));
				infoEl.appendChild(item);
			});
			el.appendChild(infoEl);

			var samples = c.samples;
			if (!samples.length) {
				el.appendChild(make('div', 'Media_diagnostics_empty', 'No samples from this connection yet.'));
			} else {
				var domain = [samples[0].at, samples[samples.length - 1].at];
				if (domain[1] - domain[0] < 60000) domain[1] = domain[0] + 60000;
				var gap = 3 * Math.max(5000, medianInterval(samples));
				el.appendChild(tool.healthStrip(samples, domain, gap, tool.state.kind === 'livestream' ? 'Stream' : 'Network'));
				var grid = make('div', 'Media_diagnostics_charts');
				el.appendChild(grid);
				(tool.state.kind === 'livestream' ? livestreamChartDefinitions(samples) : chartDefinitions(samples)).forEach(function (def) {
					if (!def.series.some(function (s) { return s.points.some(function (p) { return p[1] != null; }); })) return;
					var chart = lineChart(Q.extend({ domain: domain, gap: gap, onHover: function (t) {
						tool.charts.forEach(function (ch) { ch.showAt(t); });
					} }, def));
					tool.charts.push(chart);
					grid.appendChild(chart.element);
				});
			}

			el.appendChild(tool.errorsList(c));
			el.appendChild(tool.eventsList(c));
		},

		healthStrip: function (samples, domain, gap, networkLabel) {
			var wrap = make('div', 'Media_diagnostics_strip');
			[['Device', 'd'], [networkLabel || 'Network', 'n']].forEach(function (row) {
				var line = make('div', 'Media_diagnostics_stripRow');
				line.appendChild(make('span', 'Media_diagnostics_stripLabel', row[0]));
				var bar = make('div', 'Media_diagnostics_stripBar');
				var span = domain[1] - domain[0];
				samples.forEach(function (s, i) {
					var level = s.h && s.h[row[1]];
					if (!level) return;
					var next = samples[i + 1];
					var end = next && next.at - s.at <= gap ? next.at : s.at + 5000;
					var seg = make('div', 'Media_diagnostics_seg Media_diagnostics_seg-' + level);
					seg.style.left = ((s.at - domain[0]) / span * 100) + '%';
					seg.style.width = Math.max(0.2, (end - s.at) / span * 100) + '%';
					seg.title = formatTime(s.at) + ': ' + level + (s.h.r && s.h.r.length ? ' (' + s.h.r.join(', ') + ')' : '');
					bar.appendChild(seg);
				});
				line.appendChild(bar);
				wrap.appendChild(line);
			});
			var legend = make('div', 'Media_diagnostics_legend');
			['good', 'fair', 'poor'].forEach(function (level) {
				var item = make('span', 'Media_diagnostics_legendItem');
				item.appendChild(make('span', 'Media_diagnostics_swatch Media_diagnostics_seg-' + level));
				item.appendChild(document.createTextNode(level));
				legend.appendChild(item);
			});
			wrap.appendChild(legend);
			return wrap;
		},

		errorsList: function (c) {
			var section = make('div', 'Media_diagnostics_section');
			var count = c.errors.reduce(function (sum, e) { return sum + (e.n || 1); }, 0);
			section.appendChild(make('h3', null, 'Errors (' + count + ')'));
			if (!c.errors.length) {
				section.appendChild(make('div', 'Media_diagnostics_empty', 'No errors.'));
				return section;
			}
			var list = make('div', 'Media_diagnostics_errors');
			c.errors.slice(-200).reverse().forEach(function (e) {
				var item = make('details', 'Media_diagnostics_error');
				var summary = make('summary');
				summary.appendChild(make('span', 'Media_diagnostics_time', formatTime(e.at)));
				summary.appendChild(make('span', 'Media_diagnostics_level', e.lvl));
				summary.appendChild(make('span', 'Media_diagnostics_message', e.msg + (e.n > 1 ? '  ×' + e.n : '')));
				item.appendChild(summary);
				var details = [e.src ? e.src + ':' + (e.line || '') + ':' + (e.col || '') : null, e.stack].filter(Boolean).join('\n');
				if (details) item.appendChild(make('pre', null, details));
				list.appendChild(item);
			});
			section.appendChild(list);
			return section;
		},

		eventsList: function (c) {
			var section = make('div', 'Media_diagnostics_section');
			section.appendChild(make('h3', null, 'Events'));
			var list = make('div', 'Media_diagnostics_events');
			var livestream = this.state.kind === 'livestream';
			var describe = {
				start: function () { return livestream ? 'Streaming / recording started' : 'Diagnostics started'; },
				stop: function () { return livestream ? 'Streaming / recording ended' : 'Left the call'; },
				'output-error': function (e) { return (e.o === 'rec' ? 'Server recording' : 'Stream') + ': ' + e.msg; },
				'output-exit': function (e) {
					return (e.o === 'rec' ? 'Server recording' : 'Stream') + ': ffmpeg on server ' + (e.ended ? 'stopped' : 'stopped unexpectedly')
						+ (e.code != null ? ' (code ' + e.code + ')' : '') + (e.signal ? ' (' + e.signal + ')' : '');
				},
				cpu: function (e) { return 'CPU pressure: ' + (e.prev || '—') + ' → ' + e.v; },
				health: function (e) { return 'Health: device ' + e.d + ', network ' + e.n + (e.r && e.r.length ? ' (' + e.r.join(', ') + ')' : ''); },
				notice: function (e) { return 'User was notified about ' + e.v + ' problems'; }
			};
			c.events.slice().sort(function (a, b) { return a.at - b.at; }).slice(-300).reverse().forEach(function (e) {
				var row = make('div', 'Media_diagnostics_event');
				row.appendChild(make('span', 'Media_diagnostics_time', formatTime(e.at)));
				row.appendChild(make('span', null, describe[e.e] ? describe[e.e](e) : e.e));
				list.appendChild(row);
			});
			section.appendChild(list);
			return section;
		},

		download: function () {
			var tool = this;
			var blob = new Blob([JSON.stringify({
				publisherId: tool.state.publisherId,
				streamName: tool.state.streamName,
				kind: tool.state.kind,
				sessionId: tool.state.sessionId,
				connections: tool.connections
			}, null, 1)], { type: 'application/json' });
			var a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = 'diagnostics-' + tool.state.kind + '-' + tool.state.streamName.replace(/\W+/g, '_') + '-' + tool.state.sessionId + '.json';
			document.body.appendChild(a);
			a.click();
			setTimeout(function () {
				URL.revokeObjectURL(a.href);
				a.remove();
			}, 1000);
		},

		Q: {
			beforeRemove: function () {
				clearTimeout(this.pollTimeout);
			}
		}
	});

	var LEVEL_INDEX = { good: 0, fair: 1, poor: 2 };
	var SERIES = ['var(--Media-diag-series-1)', 'var(--Media-diag-series-2)', 'var(--Media-diag-series-3)'];

	function make(tag, className, textContent) {
		var el = document.createElement(tag);
		if (className) el.className = className;
		if (textContent != null) el.textContent = textContent;
		return el;
	}

	function pad(n) {
		return n < 10 ? '0' + n : String(n);
	}

	function formatTime(t) {
		var d = new Date(t);
		return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
	}

	function formatDateTime(t) {
		var d = new Date(t);
		return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
	}

	function formatDuration(ms) {
		var s = Math.round(ms / 1000);
		var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
		return (h ? h + 'h ' : '') + m + 'm ' + (s % 60) + 's';
	}

	function healthCell(now, worst) {
		var td = make('td');
		if (!now) {
			td.textContent = '—';
			return td;
		}
		td.appendChild(make('span', 'Media_diagnostics_badge Media_diagnostics_seg-' + now, now));
		if (worst && worst !== now) td.appendChild(make('span', 'Media_diagnostics_worst', ' (' + worst + ')'));
		return td;
	}

	function unique(values) {
		return values.filter(function (v, i, a) { return v && a.indexOf(v) === i; });
	}

	function medianInterval(samples) {
		var d = [];
		for (var i = 1; i < samples.length && i < 50; i++) d.push(samples[i].at - samples[i - 1].at);
		d.sort(function (a, b) { return a - b; });
		return d.length ? d[Math.floor(d.length / 2)] : 5000;
	}

	function avg(values) {
		values = values.filter(function (v) { return v != null && isFinite(v); });
		return values.length ? values.reduce(function (a, b) { return a + b; }, 0) / values.length : null;
	}

	function max(values) {
		values = values.filter(function (v) { return v != null && isFinite(v); });
		return values.length ? Math.max.apply(null, values) : null;
	}

	function sum(values) {
		values = values.filter(function (v) { return v != null && isFinite(v); });
		return values.length ? values.reduce(function (a, b) { return a + b; }, 0) : null;
	}

	function summarize(c) {
		var info = c.info || {};
		var samples = c.samples;
		var first = samples[0], last = samples[samples.length - 1];
		var worst = { d: 0, n: 0 };
		var encoders = [], decoders = [], relay = false, outputs = [], fps = [];
		samples.forEach(function (s) {
			(s.o || []).forEach(function (o) {
				outputs.push(outputLabel(o));
			});
			(s.rec || []).forEach(function (r) {
				outputs.push({ video: 'video recording', audio: 'audio recording', local: 'local recording', p2p: 'p2p broadcast' }[r] || r);
			});
			if (s.r && s.r.fps != null) fps.push(s.r.fps);
			if (s.h) {
				worst.d = Math.max(worst.d, LEVEL_INDEX[s.h.d] || 0);
				worst.n = Math.max(worst.n, LEVEL_INDEX[s.h.n] || 0);
			}
			(s.out || []).forEach(function (o) {
				if (o.enc) encoders.push(o.enc + (o.pee ? ' (hw)' : ''));
			});
			(s.in || []).forEach(function (i) {
				if (i.dec) decoders.push(i.dec + (i.ped ? ' (hw)' : ''));
			});
			Q.each(s.peers || {}, function (k, p) {
				if (p.local === 'relay') relay = true;
			});
		});
		var stopped = c.events.some(function (e) { return e.e === 'stop'; });
		var startTime = first ? first.at : (info.startTime ? info.startTime + c.skew : null);
		return {
			key: c.key,
			userId: c.userId,
			online: !stopped && last && Date.now() - last.at < 60000,
			device: info.os ? [info.os.name, info.os.version].filter(Boolean).join(' ') + (info.mobile ? ' (mobile)' : '') : null,
			browser: info.browser ? [info.browser.name, info.browser.version ? String(info.browser.version).split('.')[0] : null].filter(Boolean).join(' ') : null,
			hardware: info.cores || info.memory ? (info.cores || '?') + ' / ' + (info.memory ? info.memory + ' GB' : '?') : null,
			joined: startTime ? formatTime(startTime) : null,
			duration: first ? formatDuration(last.at - first.at) : null,
			deviceNow: last && last.h ? last.h.d : null,
			networkNow: last && last.h ? last.h.n : null,
			deviceWorst: samples.length ? ['good', 'fair', 'poor'][worst.d] : null,
			networkWorst: samples.length ? ['good', 'fair', 'poor'][worst.n] : null,
			encoder: unique(encoders).slice(0, 3).join(', '),
			decoder: unique(decoders).slice(0, 3).join(', '),
			relay: samples.length ? (relay ? 'yes' : 'no') : null,
			outputs: unique(outputs).join(', '),
			fps: fps.length ? Math.round(avg(fps) * 10) / 10 : null,
			outputErrors: c.events.filter(function (e) { return e.e === 'output-error'; }).length,
			errors: c.errors.reduce(function (total, e) { return total + (e.n || 1); }, 0)
		};
	}

	/**
	 * Charts of a connection, one measure per chart
	 */
	function chartDefinitions(samples) {
		function series(name, color, fn) {
			return {
				name: name,
				color: color,
				points: samples.map(function (s) { return [s.at, fn(s)]; })
			};
		}
		function outVideo(s, src) {
			return (s.out || []).filter(function (o) { return o.k === 'video' && (!src || o.src === src || (src === 'camera' && !o.src)); });
		}
		function inVideo(s) {
			return (s.in || []).filter(function (i) { return i.k === 'video'; });
		}
		var cpuLevels = { nominal: 0, fair: 1, serious: 2, critical: 3 };
		return [
			{
				title: 'CPU pressure', unit: '', step: true, yMax: 3,
				yLabels: ['nominal', 'fair', 'serious', 'critical'],
				series: [series('CPU pressure', SERIES[0], function (s) { return s.cpu ? cpuLevels[s.cpu] : null; })]
			},
			{
				title: 'Main thread lag', unit: 'ms',
				series: [series('Max lag', SERIES[0], function (s) { return s.hidden ? null : s.lag; })]
			},
			{
				title: 'Encode time per frame', unit: 'ms',
				series: [
					series('Camera', SERIES[0], function (s) { return avg(outVideo(s, 'camera').map(function (o) { return o.encMs; })); }),
					series('Screen', SERIES[1], function (s) { return avg(outVideo(s, 'screen').map(function (o) { return o.encMs; })); })
				]
			},
			{
				title: 'Sent video limited by', unit: '%', yMax: 100,
				series: [
					series('CPU', SERIES[0], function (s) { return pct(max(outVideo(s).map(function (o) { return o.qCpu; }))); }),
					series('Bandwidth', SERIES[1], function (s) { return pct(max(outVideo(s).map(function (o) { return o.qBw; }))); })
				]
			},
			{
				title: 'Sent video frame rate', unit: 'fps',
				series: [
					series('Camera', SERIES[0], function (s) { return avg(outVideo(s, 'camera').map(function (o) { return o.fps; })); }),
					series('Screen', SERIES[1], function (s) { return avg(outVideo(s, 'screen').map(function (o) { return o.fps; })); })
				]
			},
			{
				title: 'Sent video height', unit: 'px',
				series: [
					series('Camera', SERIES[0], function (s) { return max(outVideo(s, 'camera').map(function (o) { return o.h; })); }),
					series('Screen', SERIES[1], function (s) { return max(outVideo(s, 'screen').map(function (o) { return o.h; })); })
				]
			},
			{
				title: 'Received video frame rate (average)', unit: 'fps',
				series: [series('Received', SERIES[0], function (s) { return avg(inVideo(s).map(function (i) { return i.fps; })); })]
			},
			{
				title: 'Received frames dropped', unit: '%',
				series: [series('Dropped', SERIES[0], function (s) {
					var frames = 0, dropped = 0;
					inVideo(s).forEach(function (i) {
						if (i.drop == null || !i.frames) return;
						frames += i.frames;
						dropped += i.frames * i.drop / 100;
					});
					return frames ? Math.round(dropped / frames * 1000) / 10 : null;
				})]
			},
			{
				title: 'Packet loss', unit: '%',
				series: [
					series('Sent (reported by receivers)', SERIES[0], function (s) { return avg((s.out || []).map(function (o) { return o.loss; })); }),
					series('Received', SERIES[1], function (s) { return avg((s.in || []).map(function (i) { return i.loss; })); })
				]
			},
			{
				title: 'Round trip time', unit: 'ms',
				series: [series('RTT (average of peers)', SERIES[0], function (s) {
					return avg(Object.keys(s.peers || {}).map(function (k) { return s.peers[k].rtt; }));
				})]
			},
			{
				title: 'Bitrate', unit: 'kbps',
				series: [
					series('Sent', SERIES[0], function (s) { return sum((s.out || []).map(function (o) { return o.kbps; })); }),
					series('Received', SERIES[1], function (s) { return sum((s.in || []).map(function (i) { return i.kbps; })); })
				]
			}
		];
	}

	function outputLabel(o) {
		if (o.type === 'rec') return 'Server recording';
		return 'Stream to ' + (o.tg && o.tg.length ? o.tg.join(' + ') : o.id);
	}

	function canvasSize(samples) {
		for (var i = samples.length - 1; i >= 0; i--) {
			if (samples[i].r && samples[i].r.w) return samples[i].r.w + '×' + samples[i].r.h;
		}
		return null;
	}

	/**
	 * Charts of a livestreaming / recording run, one measure per chart.
	 * Outputs (streams to RTMP endpoints, server recording) get series colors in order of appearance.
	 */
	function livestreamChartDefinitions(samples) {
		var cpuLevels = { nominal: 0, fair: 1, serious: 2, critical: 3 };
		var outputIds = [], labels = {};
		samples.forEach(function (s) {
			(s.o || []).forEach(function (o) {
				if (outputIds.indexOf(o.id) === -1) outputIds.push(o.id);
				if (!labels[o.id]) labels[o.id] = outputLabel(o);
			});
		});
		outputIds = outputIds.slice(0, SERIES.length);
		function series(name, color, fn) {
			return {
				name: name,
				color: color,
				points: samples.map(function (s) { return [s.at, fn(s)]; })
			};
		}
		function perOutput(fn) {
			return outputIds.map(function (id, i) {
				return series(labels[id], SERIES[i], function (s) {
					var o = (s.o || []).filter(function (o) { return o.id === id; })[0];
					return o ? fn(o) : null;
				});
			});
		}
		return [
			{
				title: 'CPU pressure', unit: '', step: true, yMax: 3,
				yLabels: ['nominal', 'fair', 'serious', 'critical'],
				series: [series('CPU pressure', SERIES[0], function (s) { return s.cpu ? cpuLevels[s.cpu] : null; })]
			},
			{
				title: 'Main thread lag', unit: 'ms',
				series: [series('Max lag', SERIES[0], function (s) { return s.hidden ? null : s.lag; })]
			},
			{
				title: 'Canvas frame rate', unit: 'fps',
				series: [
					series('Drawn', SERIES[0], function (s) { return s.r ? s.r.fps : null; }),
					series('Captured track', SERIES[1], function (s) { return s.trk ? s.trk.fps : null; })
				]
			},
			{
				title: 'Canvas draw time per frame', unit: 'ms',
				series: [
					series('Average', SERIES[0], function (s) { return s.r ? s.r.drawMs : null; }),
					series('Max', SERIES[1], function (s) { return s.r ? s.r.drawMax : null; })
				]
			},
			{
				title: 'Canvas frames not drawn in time', unit: '%',
				series: [
					series('Late', SERIES[0], function (s) { return s.r ? s.r.late : null; }),
					series('Skipped (previous frame still drawing)', SERIES[1], function (s) { return s.r ? s.r.skip : null; })
				]
			},
			{
				title: 'Encoded frame rate', unit: 'fps',
				series: perOutput(function (o) { return o.encFps; })
			},
			{
				title: 'Encoder behind real time', unit: 's',
				series: perOutput(function (o) { return o.behind; })
			},
			{
				title: 'Upload to server', unit: 'kbps',
				series: perOutput(function (o) { return o.kbps; })
			},
			{
				title: 'Upload backlog', unit: 'KB',
				series: perOutput(function (o) { return o.buf != null ? Math.round(o.buf / 1024) : null; })
			},
			{
				title: 'Server: ffmpeg speed (1 = real time)', unit: 'x',
				series: perOutput(function (o) { return o.srv && o.srv.speed != null ? o.srv.speed : null; })
			},
			{
				title: 'Server: ffmpeg output frame rate', unit: 'fps',
				series: perOutput(function (o) { return o.srv && o.srv.fps != null ? o.srv.fps : null; })
			},
			{
				title: 'Server: bitrate to RTMP endpoints', unit: 'kbps',
				series: perOutput(function (o) { return o.srv && o.srv.kbps != null ? o.srv.kbps : null; })
			}
		];
	}

	function pct(v) {
		return v == null ? null : Math.round(v * 100);
	}

	function formatTick(v) {
		if (v === 0) return '0';
		if (v >= 10) return String(Math.round(v));
		return String(Math.round(v * 100) / 100);
	}

	function niceMax(v) {
		if (!(v > 0)) return 1;
		var p = Math.pow(10, Math.floor(Math.log10(v)));
		var n = v / p;
		return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
	}

	/**
	 * Small SVG line chart with time axis, legend and crosshair tooltip
	 */
	function lineChart(o) {
		var W = 460, H = 150, M = { top: 10, right: 12, bottom: 22, left: o.yLabels ? 62 : 44 };
		var iw = W - M.left - M.right, ih = H - M.top - M.bottom;
		var ns = 'http://www.w3.org/2000/svg';
		var wrap = make('div', 'Media_diagnostics_chart');
		wrap.appendChild(make('div', 'Media_diagnostics_chartTitle', o.title + (o.unit ? ', ' + o.unit : '')));

		var all = [];
		o.series.forEach(function (s) {
			s.points.forEach(function (p) { if (p[1] != null) all.push(p[1]); });
		});
		//10% headroom so a line at the maximum doesn't run along the top edge
		var yMax = o.yMax != null ? o.yMax : niceMax(Math.max.apply(null, all.concat([0])) * 1.1);
		var x = function (t) { return M.left + (t - o.domain[0]) / (o.domain[1] - o.domain[0]) * iw; };
		var y = function (v) { return M.top + ih - v / yMax * ih; };

		function svgEl(tag, attrs) {
			var e = document.createElementNS(ns, tag);
			for (var k in attrs) e.setAttribute(k, attrs[k]);
			return e;
		}
		var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.title });

		//grid & y labels
		var ticks = o.yLabels ? o.yLabels.map(function (l, i) { return i; }) : [0, yMax / 2, yMax];
		ticks.forEach(function (v) {
			svg.appendChild(svgEl('line', { x1: M.left, x2: W - M.right, y1: y(v), y2: y(v), class: 'Media_diagnostics_grid' }));
			var label = svgEl('text', { x: M.left - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'Media_diagnostics_axis' });
			label.textContent = o.yLabels ? o.yLabels[v] : formatTick(v);
			svg.appendChild(label);
		});
		//x labels
		[o.domain[0], (o.domain[0] + o.domain[1]) / 2, o.domain[1]].forEach(function (t, i) {
			var label = svgEl('text', { x: x(t), y: H - 6, 'text-anchor': ['start', 'middle', 'end'][i], class: 'Media_diagnostics_axis' });
			label.textContent = formatTime(t);
			svg.appendChild(label);
		});

		o.series.forEach(function (s) {
			var d = '', prevT = null, prevV = null;
			s.points.forEach(function (p) {
				var t = p[0], v = p[1];
				if (v == null) { prevT = null; return; }
				var cmd = (prevT == null || t - prevT > o.gap) ? 'M' : 'L';
				if (o.step && cmd === 'L') d += 'L' + x(t).toFixed(1) + ' ' + y(prevV).toFixed(1);
				d += cmd + x(t).toFixed(1) + ' ' + y(v).toFixed(1);
				prevT = t;
				prevV = v;
			});
			svg.appendChild(svgEl('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
		});

		var cross = svgEl('line', { y1: M.top, y2: M.top + ih, class: 'Media_diagnostics_cross', visibility: 'hidden' });
		svg.appendChild(cross);
		var dots = o.series.map(function (s) {
			var c = svgEl('circle', { r: 4, fill: s.color, class: 'Media_diagnostics_dot', visibility: 'hidden' });
			svg.appendChild(c);
			return c;
		});
		var hit = svgEl('rect', { x: M.left, y: M.top, width: iw, height: ih, fill: 'transparent' });
		svg.appendChild(hit);

		var plot = make('div', 'Media_diagnostics_plot');
		plot.appendChild(svg);
		var tip = make('div', 'Media_diagnostics_tip');
		plot.appendChild(tip);
		wrap.appendChild(plot);

		if (o.series.length > 1) {
			var legend = make('div', 'Media_diagnostics_legend');
			o.series.forEach(function (s) {
				var item = make('span', 'Media_diagnostics_legendItem');
				var sw = make('span', 'Media_diagnostics_line');
				sw.style.background = s.color;
				item.appendChild(sw);
				item.appendChild(document.createTextNode(s.name));
				legend.appendChild(item);
			});
			wrap.appendChild(legend);
		}

		function nearest(points, t) {
			var best = null;
			points.forEach(function (p) {
				if (p[1] == null) return;
				if (!best || Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
			});
			return best && Math.abs(best[0] - t) <= o.gap ? best : null;
		}

		function showAt(t) {
			if (t == null) {
				cross.setAttribute('visibility', 'hidden');
				dots.forEach(function (d) { d.setAttribute('visibility', 'hidden'); });
				tip.style.display = 'none';
				return;
			}
			var cx = x(t);
			if (cx < M.left || cx > M.left + iw) return showAt(null);
			cross.setAttribute('x1', cx);
			cross.setAttribute('x2', cx);
			cross.setAttribute('visibility', 'visible');
			tip.innerHTML = '';
			tip.appendChild(make('div', 'Media_diagnostics_tipTime', formatTime(t)));
			var any = false;
			o.series.forEach(function (s, i) {
				var p = nearest(s.points, t);
				if (!p) {
					dots[i].setAttribute('visibility', 'hidden');
					return;
				}
				any = true;
				dots[i].setAttribute('cx', x(p[0]));
				dots[i].setAttribute('cy', y(p[1]));
				dots[i].setAttribute('visibility', 'visible');
				var row = make('div', 'Media_diagnostics_tipRow');
				var sw = make('span', 'Media_diagnostics_line');
				sw.style.background = s.color;
				row.appendChild(sw);
				row.appendChild(document.createTextNode(s.name + ': ' + (o.yLabels ? o.yLabels[p[1]] : p[1] + (o.unit ? ' ' + o.unit : ''))));
				tip.appendChild(row);
			});
			if (!any) tip.appendChild(make('div', null, 'no data'));
			tip.style.display = 'block';
			var left = cx / W * 100;
			tip.style.left = left > 60 ? '' : (left + 2) + '%';
			tip.style.right = left > 60 ? (100 - left + 2) + '%' : '';
		}

		hit.addEventListener('mousemove', function (e) {
			var rect = svg.getBoundingClientRect();
			var px = (e.clientX - rect.left) / rect.width * W;
			var t = o.domain[0] + (px - M.left) / iw * (o.domain[1] - o.domain[0]);
			o.onHover(t);
		});
		hit.addEventListener('mouseleave', function () {
			o.onHover(null);
		});

		return { element: wrap, showAt: showAt };
	}

})(Q.jQuery, window);
