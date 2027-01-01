(function (Q, $, window) {

	/**
	 * The one device that plays the party's music. It has two decks, each a
	 * YouTube player. While one plays, the locked next song is loaded into the
	 * other: it plays muted and invisible for a moment so it buffers, then
	 * rewinds to the start and waits. Near the end of the current song the two
	 * cross over in picture and volume.
	 * Set the "fadeThrough" party setting to have only one video playing at a time.
	 * Lives inside a Media/jukebox tool, which supplies the data.
	 * @class Media jukebox player
	 * @constructor
	 * @param {Object} [options]
	 * @param {Number} [options.bufferSeconds=2] how long the hidden video plays to buffer
	 * @param {Number} [options.reportSeconds=5] how often the position is reported
	 * @param {Number} [options.stallSeconds=12] a video that hasn't started by then is
	 *  reloaded once, and skipped if it still doesn't start
	 * @param {Number} [options.skipWaitSeconds=5] after a skip, how long to wait for
	 *  the next video to buffer before cutting to it anyway
	 */
	Q.Tool.define("Media/jukebox/player", function () {
		var tool = this;
		tool.jukebox = Q.Tool.from($(tool.element).closest('.Media_jukebox_tool')[0], 'Media/jukebox');
		var text = tool.jukebox.text.jukebox;
		tool.playerId = Math.random().toString(36).slice(2, 14);
		tool.data = tool.jukebox.data;
		tool.decks = [];
		tool.active = 0;
		tool.fade = null;
		tool.log = [];

		var $stage = tool.$stage = $('<div class="Media_jukebox_stage" />').appendTo(tool.element);
		$('<button type="button" class="Q_button Media_jukebox_start" />')
			.text(text.StartPlayer)
			.on('click', function () { tool.start(); })
			.appendTo($stage);
	}, {
		bufferSeconds: 2,
		stallSeconds: 12,
		skipWaitSeconds: 5,
		reportSeconds: 5,
		onCrossfade: new Q.Event()
	}, {
		update: function (data) {
			this.data = data;
		},

		// ---------------------------------------------------- setting up

		start: function (takeOver) {
			var tool = this;
			tool.jukebox.send('put', {
				action: 'claim', playerId: tool.playerId, takeOver: takeOver ? 1 : ''
			}, function (msg, ok) {
				if (msg) {
					return;
				}
				if (!ok) {
					tool.$stage.find('.Media_jukebox_start')
						.text(tool.jukebox.text.jukebox.TakeOver)
						.off('click').on('click', function () { tool.start(true); });
					return;
				}
				tool.$stage.find('.Media_jukebox_start').remove();
				tool.loadApi(function () {
					tool.createDecks(function () {
						tool.interval = setInterval(function () { tool.tick(); }, 100);
					});
				});
				if (navigator.wakeLock) {
					navigator.wakeLock.request('screen').catch(function () {});
				}
			});
		},

		loadApi: function (callback) {
			if (!window.YT && !document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
				var script = document.createElement('script');
				script.src = 'https://www.youtube.com/iframe_api';
				document.head.appendChild(script);
			}
			var wait = setInterval(function () {
				if (window.YT && window.YT.Player) {
					clearInterval(wait);
					callback();
				}
			}, 100);
		},

		createDecks: function (callback) {
			var tool = this;
			var ready = 0;
			[0, 1].forEach(function (i) {
				var $deck = $('<div class="Media_jukebox_deck" />').attr('data-deck', i).appendTo(tool.$stage);
				var $target = $('<div />').appendTo($deck);
				var deck = tool.decks[i] = {
					$element: $deck, item: null, ready: false, failed: false,
					player: new window.YT.Player($target[0], {
						width: '100%',
						height: '100%',
						playerVars: {
							autoplay: 0, controls: 0, disablekb: 1, rel: 0,
							playsinline: 1, iv_load_policy: 3, fs: 0
						},
						events: {
							onReady: function () {
								++ready === 2 && callback();
							},
							onError: function (e) {
								deck.failed = e.data || true;
								tool.note('error', deck.item, e.data);
							}
						}
					})
				};
				tool.setLevel(deck, i === 0 ? 1 : 0);
			});
		},

		// ---------------------------------------------------- deck control

		note: function (event, item, extra) {
			this.log.push([Math.round(Date.now() / 100) / 10, event, item && item.r, extra]);
			this.log.length > 500 && this.log.shift();
		},

		/** picture and sound together, 0..1 */
		setLevel: function (deck, volume, opacity) {
			deck.volume = Math.round(volume * 100);
			deck.opacity = opacity === undefined ? volume : opacity;
			deck.$element.css('opacity', deck.opacity);
			if (deck.player.setVolume) {
				deck.player.setVolume(deck.volume);
			}
		},

		/** Play an item on a deck now, from a position */
		play: function (deck, item, position) {
			deck.item = item;
			deck.failed = false;
			deck.ready = true;
			deck.buffering = null;
			deck.played = false;
			deck.retried = false;
			deck.startedAt = Date.now();
			deck.$element.css('z-index', 1);
			deck.player.unMute();
			this.setLevel(deck, 1);
			deck.player.loadVideoById({ videoId: item.videoId, startSeconds: position || 0 });
			this.note('play', item, position);
		},

		/** Load an item on the idle deck: muted, invisible, then rewound */
		preload: function (deck, item) {
			deck.item = item;
			deck.failed = false;
			deck.ready = false;
			deck.buffering = null;
			deck.$element.css('z-index', 2);
			deck.player.mute();
			this.setLevel(deck, 0);
			deck.player.loadVideoById({ videoId: item.videoId, startSeconds: 0 });
			this.note('preload', item);
		},

		checkPreload: function (deck) {
			var tool = this;
			if (!deck.item || deck.ready || deck.failed) {
				return;
			}
			var playing = deck.player.getPlayerState() === window.YT.PlayerState.PLAYING;
			if (playing && !deck.buffering) {
				deck.buffering = Date.now();
			}
			if (deck.buffering && Date.now() - deck.buffering >= tool.state.bufferSeconds * 1000) {
				deck.player.pauseVideo();
				deck.player.seekTo(0, true);
				deck.ready = true;
				tool.note('ready', deck.item, deck.player.getVideoLoadedFraction());
			}
		},

		stop: function (deck) {
			deck.item = null;
			deck.ready = false;
			deck.buffering = null;
			deck.player.stopVideo();
			this.setLevel(deck, 0);
		},

		// ---------------------------------------------------- the loop

		tick: function () {
			var tool = this;
			var data = tool.data;
			var now = data.now;
			var active = tool.decks[tool.active];
			var idle = tool.decks[1 - tool.active];

			tool.report();
			if (tool.fade) {
				return tool.stepFade();
			}
			if (tool.advancing) {
				return; // wait for the server to say what is playing
			}
			if (!now) {
				active.item && tool.stop(active);
				idle.item && tool.stop(idle);
				if (data.next || data.queue.length || (data.starter && data.starter.length)) {
					tool.advance('', false);
				}
				return;
			}

			// bring the active deck in line with what the server says is playing
			if (!active.item || active.item.r !== now.r) {
				if (idle.item && idle.item.r === now.r) {
					tool.active = 1 - tool.active;
					active.item && tool.stop(active);
					if (idle.ready && !idle.failed) {
						idle.played = false;
						idle.retried = false;
						idle.startedAt = Date.now();
						tool.setLevel(idle, 1);
						idle.player.unMute();
						idle.player.playVideo();
					} else {
						// not buffered yet, so load it afresh rather than trust it
						tool.play(idle, now, 0);
					}
				} else {
					var position = now.position + (Date.now() / 1000 + data.skew - data.serverTime);
					tool.play(active, now, position > 3 && !now.paused ? position : (now.paused ? now.position : 0));
				}
				return;
			}
			if (active.failed) {
				return tool.advance(now.r, true);
			}

			var state = active.player.getPlayerState();
			if (state === window.YT.PlayerState.PLAYING) {
				active.played = true;
			} else if (!active.played && !now.paused && active.startedAt
			&& Date.now() - active.startedAt > tool.state.stallSeconds * 1000) {
				// never started: try once more, then give up on this video
				if (active.retried) {
					return tool.advance(now.r, true);
				}
				tool.note('retry', active.item, state);
				active.retried = true;
				active.startedAt = Date.now();
				active.player.loadVideoById({ videoId: active.item.videoId });
				return;
			}
			if (now.paused) {
				state === window.YT.PlayerState.PLAYING && active.player.pauseVideo();
				return;
			}
			if (state === window.YT.PlayerState.PAUSED) {
				active.player.playVideo();
			}

			if (data.next && (!idle.item || idle.item.r !== data.next.r)) {
				tool.preload(idle, data.next);
			} else if (!data.next && idle.item) {
				tool.stop(idle);
			}
			tool.checkPreload(idle);

			var duration = active.player.getDuration();
			if (!duration) {
				return;
			}
			var remaining = duration - active.player.getCurrentTime();
			var ended = state === window.YT.PlayerState.ENDED;
			var seconds = Math.min(data.settings.crossfadeSeconds, duration / 3);
			var due = ended || now.skip || remaining <= seconds + 0.2;
			if (!due) {
				return;
			}
			if (now.skip && (!tool.skipped || tool.skipped.r !== now.r)) {
				tool.skipped = { r: now.r, at: Date.now() };
			}
			// a skip shouldn't wait forever for a next video that won't buffer
			var gaveUp = now.skip && (idle.failed
				|| Date.now() - tool.skipped.at > tool.state.skipWaitSeconds * 1000);
			if (idle.item && idle.ready && !idle.failed) {
				tool.startFade(now, ended ? 0 : (now.skip ? data.settings.crossfadeSeconds : Math.max(0, remaining)));
			} else if (ended || gaveUp || (now.skip && !data.next) || remaining <= 0.3) {
				tool.advance(now.r, false);
			}
		},

		advance: function (current, failed) {
			var tool = this;
			tool.advancing = true;
			tool.note('advance', { r: current }, failed);
			tool.jukebox.send('put', {
				action: 'advance', playerId: tool.playerId, current: current, failed: failed ? 1 : ''
			}, function () {
				// keep waiting until the state that reflects this has arrived
				tool.jukebox.refresh(function () {
					tool.advancing = false;
				});
			});
		},

		startFade: function (now, seconds) {
			var tool = this;
			var out = tool.decks[tool.active];
			var incoming = tool.decks[1 - tool.active];
			var through = !!tool.data.settings.fadeThrough;
			tool.fade = { from: out, to: incoming, start: Date.now(), ms: seconds * 1000, through: through, began: false };
			tool.active = 1 - tool.active;
			incoming.played = false;
			incoming.retried = false;
			incoming.startedAt = Date.now();
			incoming.player.unMute();
			tool.setLevel(incoming, 0);
			if (!through) {
				incoming.player.playVideo();
				tool.fade.began = true;
			}
			tool.note('fade', incoming.item, seconds);
			Q.handle(tool.state.onCrossfade, tool, [out.item, incoming.item, seconds]);
			tool.advance(now.r, false);
			tool.stepFade();
		},

		stepFade: function () {
			var tool = this;
			var f = tool.fade;
			var t = f.ms ? Math.min(1, (Date.now() - f.start) / f.ms) : 1;
			if (f.through) {
				tool.setLevel(f.from, Math.max(0, 1 - 2 * t));
				if (t >= 0.5 && !f.began) {
					tool.stop(f.from);
					f.to.player.playVideo();
					f.began = true;
				}
				tool.setLevel(f.to, Math.max(0, 2 * t - 1));
			} else {
				// sound crosses both ways; the incoming picture dissolves in over
				// an opaque outgoing one, so the screen never dips to black
				tool.setLevel(f.from, 1 - t, t < 1 ? 1 : 0);
				tool.setLevel(f.to, t);
			}
			if (t >= 1) {
				f.from.item && tool.stop(f.from);
				f.to.$element.css('z-index', 1);
				tool.fade = null;
				tool.note('faded', f.to.item);
			}
		},

		report: function () {
			var tool = this;
			var every = tool.state.reportSeconds * 1000;
			var now = tool.data.now;
			var deck = tool.decks[tool.active];
			var playing = now && deck && deck.item && deck.item.r === now.r && !tool.advancing;
			var duration = playing ? deck.player.getDuration() : 0;
			// an unknown duration is sent as soon as the player knows it
			var urgent = duration && !now.duration && tool.reportedDuration !== now.r;
			if (!urgent && tool.reportedAt && Date.now() - tool.reportedAt < every) {
				return;
			}
			tool.reportedAt = Date.now();
			if (urgent) {
				tool.reportedDuration = now.r;
			}
			Q.req('Media/jukebox', 'result', function (err, response) {
				var result = response && response.slots && response.slots.result;
				var next = result && result.next || null;
				var known = tool.data.next && tool.data.next.r || null;
				if (urgent || (result && result.next !== undefined && next !== known)) {
					tool.jukebox.refresh();
				}
			}, {
				method: 'put',
				fields: tool.jukebox.fields(playing && duration ? {
					action: 'progress', playerId: tool.playerId, current: now.r,
					position: deck.player.getCurrentTime(), duration: duration
				} : { action: 'claim', playerId: tool.playerId })
			});
		},

		/**
		 * What each deck is doing, for tests and troubleshooting
		 * @method inspect
		 */
		inspect: function () {
			return {
				active: this.active,
				fading: !!this.fade,
				decks: this.decks.map(function (d) {
					var p = d.player;
					return {
						r: d.item && d.item.r,
						videoId: d.item && d.item.videoId,
						ready: d.ready,
						state: p.getPlayerState && p.getPlayerState(),
						time: p.getCurrentTime && p.getCurrentTime(),
						duration: p.getDuration && p.getDuration(),
						volume: p.getVolume && p.getVolume(),
						muted: p.isMuted && p.isMuted(),
						opacity: Number(d.$element.css('opacity'))
					};
				})
			};
		},

		Q: {
			beforeRemove: function () {
				clearInterval(this.interval);
				this.decks.forEach(function (d) { d.player.destroy(); });
			}
		}
	});

})(Q, Q.jQuery, window);
