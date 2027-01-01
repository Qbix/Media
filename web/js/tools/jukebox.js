(function (Q, $, window) {

	/**
	 * @module Media-tools
	 */

	/**
	 * The jukebox of a Calendars event. On a host's wide screen it shows the player
	 * with the queue beside it; everywhere else it shows what is
	 * playing, the queue, and a way to add a song.
	 * This tool holds the only copy of the party's state and hands it to the
	 * Media/jukebox/player, Media/jukebox/queue and Media/jukebox/add tools.
	 * @class Media jukebox
	 * @constructor
	 * @param {Object} options
	 * @param {String} options.publisherId
	 * @param {String} options.streamName
	 * @param {String} [options.view] "screen" or "remote". Chosen automatically if not given.
	 * @param {Number} [options.pollSeconds=8] fallback in case a realtime message is missed
	 */
	Q.Tool.define("Media/jukebox", function (options) {
		var tool = this;
		var state = tool.state;
		tool.data = null;
		tool.$element = $(tool.element);
		if (!state.view) {
			var m = window.location.search.match(/[?&]view=(screen|remote)/);
			state.view = m && m[1];
		}
		Q.addStylesheet('{{Media}}/css/tools/jukebox.css', function () {
			tool.refresh(function () {
				tool.render();
				tool.listen();
			});
		}, { slotName: 'Media' });
	}, {
		publisherId: null,
		streamName: null,
		view: null,
		pollSeconds: 8,
		onData: new Q.Event()
	}, {
		fields: function (extra) {
			return Q.extend({
				publisherId: this.state.publisherId,
				streamName: this.state.streamName
			}, extra);
		},

		/**
		 * Fetch the state again. Calls arriving during a fetch cause exactly one more.
		 * @method refresh
		 */
		refresh: function (callback) {
			var tool = this;
			callback && (tool.waiting = tool.waiting || []).push(callback);
			if (tool.fetching) {
				tool.again = true;
				return;
			}
			tool.fetching = true;
			Q.req('Media/jukebox', 'state', function (err, response) {
				tool.fetching = false;
				var msg = Q.firstErrorMessage(err, response && response.errors);
				if (msg) {
					tool.toast(msg);
				} else {
					var data = response.slots.state;
					data.skew = data.serverTime - Date.now() / 1000;
					tool.data = data;
					var waiting = tool.waiting || [];
					tool.waiting = [];
					Q.each(waiting, function (i, fn) { fn(data); });
					Q.handle(tool.state.onData, tool, [data]);
					tool.update();
				}
				if (tool.again) {
					tool.again = false;
					tool.refresh();
				}
			}, { fields: tool.fields() });
		},

		/**
		 * Send a change to the server, then fetch the state.
		 * @method send
		 * @param {String} method "post", "put" or "delete"
		 */
		send: function (method, fields, callback) {
			var tool = this;
			Q.req('Media/jukebox', 'result', function (err, response) {
				var msg = Q.firstErrorMessage(err, response && response.errors);
				if (msg) {
					tool.toast(msg);
				}
				tool.refresh();
				Q.handle(callback, tool, [msg, response && response.slots && response.slots.result]);
			}, { method: method, fields: tool.fields(fields) });
		},

		toast: function (message) {
			var $t = $('<div class="Media_jukebox_toast" role="status" />').text(message).appendTo('body');
			setTimeout(function () { $t.remove(); }, 3500);
		},

		listen: function () {
			var tool = this;
			var state = tool.state;
			var update = Q.throttle(function () { tool.refresh(); }, 400, true);
			if (tool.data.me.userId) {
				Q.Streams.get(state.publisherId, state.streamName, function (err) {
					if (err) {
						return;
					}
					this.observe();
					Q.Streams.Stream.onMessage(state.publisherId, state.streamName, 'Media/jukebox/changed')
						.set(update, tool);
				});
			}
			tool.pollInterval = setInterval(function () {
				if (!document.hidden || tool.isScreen()) {
					tool.refresh();
				}
			}, state.pollSeconds * 1000);
			$(document).on('visibilitychange.Media_jukebox', function () {
				document.hidden || tool.refresh();
			});
		},

		isScreen: function () {
			var view = this.state.view;
			if (!this.data.me.isHost) {
				return false;
			}
			return view ? view === 'screen' : window.innerWidth >= 900 && !Q.info.isMobile;
		},

		render: function () {
			var tool = this;
			var data = tool.data;
			var text = tool.text.jukebox;
			tool.$element.empty();
			// inside a presentation the surrounding page stays as it is
			if (!tool.$element.closest('.Media_presentation_tool').length) {
				$('body').addClass('Media_jukebox_page');
			}
			var screen = tool.isScreen();
			tool.rendered = data.me.canAdd;
			tool.$access = tool.$info = tool.$pause = null;
			tool.$element.toggleClass('Media_jukebox_screen', screen)
				.toggleClass('Media_jukebox_remote', !screen);
			$('body').toggleClass('Media_jukebox_fullPage', screen);

			var $main = $('<div class="Media_jukebox_main" />').appendTo(tool.element);
			var $side = $('<div class="Media_jukebox_side" />').appendTo(tool.element);
			var $head = $('<header class="Media_jukebox_head" />').appendTo(screen ? $side : $main);
			$('<h1 />').text(data.title).appendTo($head);

			var children = {};
			if (screen) {
				children.player = $(Q.Tool.setUpElement('div', 'Media/jukebox/player', {}, tool.prefix + 'player'))
					.appendTo($main)[0];
				tool.$info = $('<div class="Media_jukebox_info" />').appendTo($main);
			} else {
				tool.$info = $('<div class="Media_jukebox_info" />').appendTo($main);
				tool.$access = $('<div class="Media_jukebox_access" />').appendTo($main);
				if (data.me.canAdd) {
					children.add = $(Q.Tool.setUpElement('div', 'Media/jukebox/add', {}, tool.prefix + 'add'))
						.appendTo($main)[0];
				}
			}
			children.queue = $(Q.Tool.setUpElement('div', 'Media/jukebox/queue', {}, tool.prefix + 'queue'))
				.appendTo($side)[0];
			if (data.me.isHost) {
				tool.renderHostControls($side);
			}
			Q.activate(tool.element, function () {
				tool.update();
			});
			tool.update();
		},

		/**
		 * What this person can do here, which follows their RSVP and check-in
		 */
		renderAccess: function () {
			var tool = this;
			var me = tool.data.me;
			var text = tool.text.jukebox;
			var $a = tool.$access.empty();
			if (!me.userId) {
				$('<button type="button" class="Q_button Media_jukebox_login" />').text(text.LogIn)
					.on('click', function () {
						Q.Users.login({ onSuccess: function () { window.location.reload(); } });
					}).appendTo($a);
			} else if (!me.canAdd) {
				$('<a class="Q_button Media_jukebox_rsvp" />').text(text.Rsvp)
					.attr('href', tool.data.eventUrl).appendTo($a);
			} else if (!me.isHost) {
				$('<p />').text((me.checkedIn ? text.CheckedIn : text.NotCheckedIn)
					.interpolate({ pending: me.pending, max: me.maxPending })).appendTo($a);
			}
		},

		renderHostControls: function ($into) {
			var tool = this;
			var text = tool.text.jukebox;
			var $box = $('<section class="Media_jukebox_host" />').appendTo($into);
			function button(label, cls, fn) {
				return $('<button type="button" />').addClass('Q_button ' + cls).text(label)
					.on('click', fn).appendTo($box);
			}
			tool.$pause = button(text.Pause, 'Media_jukebox_pause', function () {
				var now = tool.data.now;
				now && tool.send('put', { action: now.paused ? 'resume' : 'pause' });
			});
			button(text.Skip, 'Media_jukebox_skip', function () {
				var now = tool.data.now;
				now && tool.send('put', { action: 'skip', current: now.r });
			});
			button(text.Settings, 'Media_jukebox_settingsButton', function () {
				tool.settings();
			});
			button(tool.isScreen() ? text.ShowRemote : text.ShowScreen, 'Media_jukebox_switch', function () {
				var view = tool.isScreen() ? 'remote' : 'screen';
				window.location.search = '?view=' + view;
			});
		},

		settings: function () {
			var tool = this;
			var text = tool.text.jukebox;
			var s = tool.data.settings;
			var $form = $('<form class="Media_jukebox_settings" />');
			var numbers = {
				crossfadeSeconds: text.Crossfade,
				lockSeconds: text.LockBefore,
				maxPending: text.MaxPending,
				maxPendingCheckedIn: text.MaxPendingCheckedIn,
				addsPerHour: text.AddsPerHour,
				maxSeconds: text.MaxMinutes
			};
			Q.each(numbers, function (name, label) {
				$('<label />').text(label)
					.append($('<input type="number" />').attr('name', name).val(s[name]))
					.appendTo($form);
			});
			var boxes = {
				includeNonMusic: [text.IncludeNonMusic, s.includeNonMusic],
				strict: [text.Strict, s.safeSearch === 'strict'],
				fadeThrough: [text.FadeThrough, s.fadeThrough]
			};
			Q.each(boxes, function (name, info) {
				$('<label class="Media_jukebox_check" />')
					.append($('<input type="checkbox" />').attr('name', name).prop('checked', !!info[1]))
					.append($('<span />').text(info[0]))
					.appendTo($form);
			});
			var links = tool.data.starter || [];
			$('<label />').text(text.Starter)
				.append($('<textarea name="starter" rows="4" />').val(links.map(function (v) {
					return 'https://youtu.be/' + v.videoId;
				}).join('\n')))
				.appendTo($form);
			$('<button type="submit" class="Q_button" />').text(text.Save).appendTo($form);
			Q.Dialogs.push({
				title: text.Settings,
				className: 'Media_jukebox_settingsDialog',
				content: $form[0]
			});
			$form.on('submit', function (e) {
				e.preventDefault();
				var changes = {};
				Q.each(numbers, function (name) {
					changes[name] = $form.find('[name=' + name + ']').val();
				});
				Q.each(['includeNonMusic', 'fadeThrough'], function (i, name) {
					changes[name] = $form.find('[name=' + name + ']').prop('checked') ? 1 : '';
				});
				changes.safeSearch = $form.find('[name=strict]').prop('checked') ? 'strict' : 'moderate';
				tool.send('put', {
					action: 'settings',
					settings: changes,
					starter: $form.find('[name=starter]').val()
				}, function (msg) {
					msg || Q.Dialogs.pop();
				});
			});
		},

		/**
		 * Redraw the parts that follow the state
		 * @method update
		 */
		update: function () {
			var tool = this;
			var data = tool.data;
			if (!data || !tool.$info) {
				return;
			}
			var text = tool.text.jukebox;
			// RSVP and check-in change what the page offers
			if (tool.$access) {
				if (!!data.me.canAdd !== !!tool.child('add') && tool.rendered !== data.me.canAdd) {
					tool.rendered = data.me.canAdd;
					tool.infoKey = null;
					Q.Tool.clear(tool.element);
					return tool.render();
				}
				tool.renderAccess();
			}
			var now = data.now;
			var key = now ? [now.r, now.title, data.next && data.next.r].join() : '';
			if (key !== tool.infoKey) {
				tool.infoKey = key;
				tool.$info.empty();
				var $now = $('<div class="Media_jukebox_now" />').appendTo(tool.$info);
				if (now) {
					if (!tool.isScreen()) {
						$('<img alt="" />').attr('src', 'https://i.ytimg.com/vi/' + now.videoId + '/mqdefault.jpg').appendTo($now);
					}
					var $t = $('<div />').appendTo($now);
					$('<small />').text(text.NowPlaying).appendTo($t);
					$('<strong />').text(now.title || '').appendTo($t);
					now.by && $('<span />').text(text.AddedBy.interpolate({ name: now.by })).appendTo($t);
				} else {
					$('<div />').append($('<strong />').text(text.Nothing)).appendTo($now);
				}
			}
			tool.$pause && tool.$pause.text(now && now.paused ? text.Resume : text.Pause);
			Q.each(['player', 'queue', 'add'], function (i, name) {
				var child = tool.child(name);
				child && child.update(data);
			});
		},

		child: function (name) {
			var id = this.prefix + name;
			var tools = Q.Tool.active[id];
			return tools && tools['media_jukebox_' + name];
		},

		Q: {
			beforeRemove: function () {
				clearInterval(this.pollInterval);
				$(document).off('visibilitychange.Media_jukebox');
				$('body').removeClass('Media_jukebox_fullPage Media_jukebox_page');
			}
		}
	});

})(Q, Q.jQuery, window);
