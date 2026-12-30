/**
 * Media plugin's front end code
 *
 * @module Media
 * @class Media
 */
"use strict";
/* jshint -W014 */
(function(Q, $) {
	/**
	 * Text for Media plugin, will be overridden by loaded language file
	 * @property Q.text.Media
	 * @type {Object}
	 */
	Q.text.Media = {

	};
	Q.Text.addFor(
		['Q.Tool.define', 'Q.Template.set'],
		'Media/', ["Media/content"]
	);
	Q.Tool.define({
		"Media/presentation": {
			js: "{{Media}}/js/tools/presentation.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/image": {
			js: "{{Media}}/js/tools/presentation/image.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/video": {
			js: "{{Media}}/js/tools/presentation/video.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/audio": {
			js: "{{Media}}/js/tools/presentation/audio.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/pdf": {
			js: "{{Media}}/js/tools/presentation/pdf.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/webpage": {
			js: "{{Media}}/js/tools/presentation/webpage.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/question": {
			js: "{{Media}}/js/tools/presentation/question.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/slide": {
			js: "{{Media}}/js/tools/presentation/slide.js",
			css: "{{Media}}/css/tools/presentation.css"
		},
		"Media/presentation/commands": {
			js: "{{Media}}/js/tools/presentation/commands.js",
			css: "{{Media}}/css/tools/presentation/commands.css"
		},
		"Media/clip": {
			js: "{{Media}}/js/tools/clip.js",
			css: "{{Media}}/css/tools/clip.css",
			text: ["Streams/content", "Media/content"]
		},
		"Media/clip/safecloudPlayer": {
			js: "{{Media}}/js/tools/clip/safecloudPlayer.js",
			text: ["Media/content"]
		},
		"Media/clip/preview": {
			js: "{{Media}}/js/tools/clip/preview.js",
			css: "{{Media}}/css/tools/episodePreview.css"
		},
		"Media/clip/search": {
			js: "{{Media}}/js/tools/clipSearch.js",
			css: "{{Media}}/css/tools/clipSearch.css",
			text: ["Streams/content", "Media/content"]
		},
		"Media/categories": {
			js: "{{Media}}/js/tools/categories.js",
			css: "{{Media}}/css/tools/categories.css"
		},
		"Media/episode": {
			js: "{{Media}}/js/tools/episode.js",
			css: "{{Media}}/css/tools/episode.css"
		},
		"Media/videoUpload": {
			js: "{{Media}}/js/tools/videoUpload.js",
			css: "{{Media}}/css/tools/videoUpload.css",
			text: ["Media/content"]
		},
		"Media/audioUpload": {
			js: "{{Media}}/js/tools/audioUpload.js",
			css: "{{Media}}/css/tools/audioUpload.css",
			text: ["Media/content"]
		},
		"Media/upload": {
			js: "{{Media}}/js/tools/upload.js",
			css: "{{Media}}/css/tools/upload.css",
			text: ["Media/content"]
		},
		"Media/episodeForm": {
			js: "{{Media}}/js/tools/episodeForm.js",
			css: "{{Media}}/css/tools/episodeForm.css",
			text: ["Media/content"]
		},
		"Media/episodeEdit": {
			js: "{{Media}}/js/tools/episodeEdit.js",
			css: "{{Media}}/css/tools/episodeEdit.css",
			text: ["Media/content"]
		},
		"Media/episode/preview": {
			js: "{{Media}}/js/tools/episode/preview.js",
			css: "{{Media}}/css/tools/episodePreview.css"
		},
		"Media/episodeAudio/preview": {
			js: "{{Media}}/js/tools/episodeAudio/preview.js",
			// episodePreview.css is the one that actually defines
			// .Media_episodes_cards's grid (columns/gaps) -- shared as-is,
			// same reasoning as Media/gallery/preview's own identical
			// comment just below.
			css: ["{{Media}}/css/tools/episodePreview.css", "{{Media}}/css/tools/episodeAudioPreview.css"]
		},
		"Media/channel/preview": {
			js: "{{Media}}/js/tools/channel/preview.js",
			css: "{{Media}}/css/tools/channelPreview.css"
		},
		"Media/channel": {
			js: "{{Media}}/js/tools/channel.js",
			css: "{{Media}}/css/tools/channel.css"
		},
		"Media/galleryUpload": {
			js: "{{Media}}/js/tools/galleryUpload.js",
			css: "{{Media}}/css/tools/galleryUpload.css",
			text: ["Media/content"]
		},
		"Media/galleryForm": {
			js: "{{Media}}/js/tools/galleryForm.js",
			css: "{{Media}}/css/tools/galleryForm.css",
			text: ["Media/content"]
		},
		"Media/galleryView": {
			js: "{{Media}}/js/tools/galleryView.js",
			css: "{{Media}}/css/columns/gallery.css",
			text: ["Media/content"]
		},
		"Media/galleryPhoto/album": {
			js: "{{Media}}/js/tools/galleryPhoto/album.js",
			css: "{{Media}}/css/tools/galleryPhoto.css"
		},
		"Media/galleryPhoto/preview": {
			js: "{{Media}}/js/tools/galleryPhoto/preview.js",
			css: "{{Media}}/css/tools/galleryPhoto.css",
			text: ["Media/content"]
		},
		"Media/gallery/preview": {
			js: "{{Media}}/js/tools/gallery/preview.js",
			// episodePreview.css is the one that actually defines
			// .Media_episodes_cards's grid (columns/gaps) -- shared as-is
			// (see Media/channel.js's "photos" tab, which reuses that same
			// container class/tool unchanged). Without it, landing directly
			// on a channel's /photos URL would never load it at all, since
			// Media/episode/preview (the OTHER tool that normally pulls it
			// in) never activates on that tab.
			css: ["{{Media}}/css/tools/episodePreview.css", "{{Media}}/css/tools/galleryPreview.css"]
		},
		"Media/feed": "{{Media}}/js/tools/feed.js",
		"Media/feed/composer": "{{Media}}/js/tools/feed/composer.js",
		"Media/audioVisualization"	 : "{{Media}}/js/tools/webrtc/audioVisualization.js",
		"Media/webrtc"	   : "{{Media}}/js/tools/webrtc/webrtc.js",
		"Media/webrtc/scheduler"  : {
			js: "{{Media}}/js/tools/webrtc/webrtcScheduler.js",
			css: "{{Media}}/css/tools/webrtcScheduler.css",
		},
		"Media/webrtc/preview" : "{{Media}}/js/tools/webrtc/preview.js",
		"Media/webrtc/default/preview" : "{{Media}}/js/tools/webrtc/default/preview.js",
		"Media/webrtc/call/preview" : "{{Media}}/js/tools/webrtc/call/preview.js",
		"Media/webrtc/settings"  : "{{Media}}/js/tools/webrtc/webrtcSettings.js",
		"Media/webrtc/diagnostics"  : "{{Media}}/js/tools/webrtc/diagnosticsDashboard.js",
		"Media/webrtc/recordings"  : {
			js: "{{Media}}/js/tools/webrtc/recordings.js",
			css: "{{Media}}/css/tools/webrtcRecordings.css"
		},
		"Media/webrtc/preparingDialog"  : {
			js: "{{Media}}/js/tools/webrtc/preparingDialog.js",
			css: "{{Media}}/css/tools/preparingDialog.css"
		},
		"Media/webrtc/controls"  : "{{Media}}/js/tools/webrtc/controls.js",
		"Media/webrtc/participants"  : "{{Media}}/js/tools/webrtc/participants.js",
		"Media/webrtc/waitingRoomList"  : "{{Media}}/js/tools/webrtc/waitingRoomList.js",
		"Media/webrtc/permissionsManager"  : "{{Media}}/js/tools/webrtc/permissionsManager.js",
		"Media/webrtc/limitsManager"  : "{{Media}}/js/tools/webrtc/limitsManager.js",
		"Media/webrtc/video"  : "{{Media}}/js/tools/webrtc/video.js",
		"Media/webrtc/video2"  : "{{Media}}/js/tools/webrtc/video2.js",
		"Media/webrtc/audio"  : "{{Media}}/js/tools/webrtc/audio.js",
		"Media/webrtc/audio2"  : "{{Media}}/js/tools/webrtc/audio2.js",
		"Media/webrtc/livestreaming"  : {
			js: "{{Media}}/js/tools/webrtc/livestreamingEditor/livestreamingEditor.js",
			css: "{{Media}}/css/tools/livestreamingEditor.css",
		},
		"Media/webrtc/clipEditor"  : {
			js: "{{Media}}/js/tools/webrtc/clipEditor/clipEditorTool.js",
			css: "{{Media}}/css/tools/clipEditor.css",
		},
		"Media/webrtc/livestream"  : "{{Media}}/js/tools/webrtc/livestream.js",
		"Media/webrtc/callCenter/manager"  : "{{Media}}/js/tools/webrtc/callCenter/manager.js",
		"Media/webrtc/callCenter/client"  : "{{Media}}/js/tools/webrtc/callCenter/client.js",
		"Media/webrtc/popupDialog"  : "{{Media}}/js/tools/webrtc/popupDialog.js",
		"Media/webrtc/chat": "{{Media}}/js/tools/webrtc/chat.js",
		"Media/webrtc/event": "{{Media}}/js/tools/webrtc/event.js",
		"Media/livestream/event": "{{Media}}/js/tools/livestream/event.js",
		"Media/calls": "{{Media}}/js/tools/calls.js",
		"Media/calls/call": "{{Media}}/js/tools/call.js",
		"Games/teams": "{{Media}}/js/tools/games/teams.js",
		"Games/quickdraw": "{{Media}}/js/tools/games/quickdraw.js",
		"Media/whiteboard": "{{Media}}/js/tools/games/whiteboard.js",



		// Presentation card wrappers
		"Media/presentation/card/glossary":   { js: "{{Media}}/js/tools/presentation/card/glossary.js",   css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },
		"Media/presentation/card/stat":       { js: "{{Media}}/js/tools/presentation/card/stat.js",       css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },
		"Media/presentation/card/profile":    { js: "{{Media}}/js/tools/presentation/card/profile.js",    css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },
		"Media/presentation/card/quote":      { js: "{{Media}}/js/tools/presentation/card/quote.js",      css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },
		"Media/presentation/card/article":    { js: "{{Media}}/js/tools/presentation/card/article.js",    css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },
		"Media/presentation/card/comparison": { js: "{{Media}}/js/tools/presentation/card/comparison.js", css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },
		"Media/presentation/card/slide":      { js: "{{Media}}/js/tools/presentation/card/slide.js",      css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },

		// Presentation chart wrappers
		"Media/presentation/chart/bar":  { js: "{{Media}}/js/tools/presentation/chart/bar.js",  css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },
		"Media/presentation/chart/line": { js: "{{Media}}/js/tools/presentation/chart/line.js", css: ["{{Media}}/css/tools/presentation.css","{{Q}}/css/tools/cards.css"] },

		// B-roll gallery
		"Media/gallery": { js: "{{Media}}/js/tools/gallery.js", css: "{{Media}}/css/tools/presentation.css" },

		// Chat composer extensions
		"Media/card/chat":  { js: "{{Media}}/js/tools/card/chat.js",  css: "{{Media}}/css/tools/card/chat.css" },
		"Media/chart/chat": { js: "{{Media}}/js/tools/chart/chat.js", css: ["{{Media}}/css/tools/card/chat.css","{{Media}}/css/tools/chart/chat.css"] }

	});

	var Media = Q.Media = Q.plugins.Media = {
		loadClip: function (clipId, options) {
			options = options || {};
			var url = Q.url('clip/' + (options.publisherId ? options.publisherId + '/' : '') + clipId);
			var columns = options.columns || Q.Tool.byId('Q_columns-Media');
			Q.invoke({
				title: '&#8987 ...',
				url: url,
				trigger: options.trigger,
				className: 'Streams_chat_streams_video',
				// See Q/columns open()'s own "replace" option doc comment:
				// updates an already-open clip column's content in place
				// instead of closing it and animating in a new one, so
				// switching between clips has no close/reopen flash. Opt-in
				// per caller (see Media/episode/preview.js's own use of
				// this, driven by the Media.clip.episodePreviewReplaceColumn
				// config) -- off by default here.
				replace: !!options.replace
			});

			/*var textFillTools = $('.Q_textfill_tool');

            $(textFillTools).each(function () {
                var textfillTool = Q.Tool.from(this, "Q/textfill");
                if(textfillTool) textfillTool.remove();
                setTimeout(function () {
                    $(textfillTool.element).tool('Q/textfill').activate();
                }, 2000);
            });*/
		},
		// Same Q.invoke()-based pattern as loadClip() above, just a "gallery/"
		// url instead of "clip/" -- Q/columns' own Q.invoke.handlers entry
		// (plugins/Q/web/js/tools/columns.js) is what actually decides,
		// based on whether "trigger" sits inside a .Q_columns_column, between
		// pushing/replacing an in-place column (AJAX-fetching this url
		// through the normal Media/gallery response chain) or falling back
		// to a plain dialog -- so a gallery card click opens in a column
		// exactly the way a clip card click already does, with no special
		// casing needed here.
		loadGallery: function (galleryId, options) {
			options = options || {};
			var url = Q.url('gallery/' + (options.publisherId ? options.publisherId + '/' : '') + galleryId);
			Q.invoke({
				title: '&#8987 ...',
				url: url,
				trigger: options.trigger,
				className: 'Media_galleryView_column',
				replace: !!options.replace
			});
		},
		pushFeedColumn: function (stream, $trigger, startDate, endDate) {
			$trigger = $($trigger || this.element);
			var publisherId = stream.fields.publisherId;
			var streamName = stream.fields.name;
			var min = parseInt($trigger.closest('.Q_columns_column').data('index')) + 1;
			var columns = Q.Tool.from($trigger.closest('.Q_columns_tool')[0], "Q/columns");
			columns.close({min: min}, null, {animation: {duration: 0}});
			columns.push({
				title: "",//stream.fields.title
				name: "feed",
				column: Q.Tool.setUpElement('div', 'Media/feed', {
					publisherId: publisherId,
					streamName: streamName,
					startDate: startDate,
					endDate: endDate
				}),
				columnClass: 'Media_column_feed',
				onActivate: function () {

				},
				onClose: function () {
					$trigger.removeClass("Q_current");
				}
			});
		},
		pushChannelColumn: function (stream, $trigger) {
			$trigger = $($trigger || this.element);
			var publisherId = stream.fields.publisherId;
			var streamName = stream.fields.name;
			var min = parseInt($trigger.closest('.Q_columns_column').data('index')) + 1;
			var columns = Q.Tool.from($trigger.closest('.Q_columns_tool')[0], "Q/columns");
			columns.close({min: min}, null, {animation: {duration: 0}});
			columns.push({
				title: stream.fields.title,
				name: "channel",
				// Deliberately pagePushUrl (a string), not url: Q/columns'
				// open() treats a bare "url" option as something to fetch
				// the column's title/content FROM via Q.loadUrl -- it
				// would start a redundant AJAX request that re-renders
				// over the Media/channel tool already being built
				// directly below via "column". Passing the url through
				// pagePushUrl instead (see that option's own branch,
				// checked first and independently of "url") only feeds
				// Q.Page.push()'s history.pushState call once the column
				// activates -- no reload, no second request for content
				// that's already right here.
				pagePushUrl: stream.url(),
				column: Q.Tool.setUpElement('div', 'Media/channel', {
					publisherId: publisherId,
					streamName: streamName
				}),
				columnClass: 'Media_column_channel',
				onActivate: function () {

				},
				onClose: function () {

				}
			});
		},
		/**
		 * Generate RTMP link for this stream
		 * @method getRTMPlink
		 * @param {Streams_Stream} stream
		 */
		getRTMPlink: function (stream) {
			var parsedUrl = Q.baseUrl().parseUrl();
			var host = parsedUrl.host;
			var port = Q.Media.rtmp.port;

			return "rtmp://" + host + ":" + port + "/live/" + stream.fields.publisherId + "_" + stream.fields.name.split("/").pop();
		},
		/**
		 * Wires up a Follow button rendered from the 'Media/followButton'
		 * template: Follow -> Followed (dropdown: Mute/Subscribe +
		 * Unfollow), reading/writing state via the already-secure
		 * Streams.Stream subscribe()/unsubscribe()/leave() methods.
		 * Shared between Media/channel.js (the channel's own Follow
		 * button) and Media/clip.js (the 'playerOnly' layout's author
		 * byline) -- takes the relevant Media/channel stream explicitly
		 * rather than always reading tool.stream, since on the clip page
		 * that's the episode, not the channel.
		 * @method wireFollowButton
		 * @param {Q.Tool} tool any Media tool whose own text.channels has
		 *   the Follow/Followed/Mute/Subscribe/Unfollow keys (every Media
		 *   tool's text does, since they all load the same Media/content)
		 * @param {jQuery} $follow the rendered 'Media/followButton' markup
		 * @param {Streams_Stream} stream the Media/channel stream to
		 *   follow/subscribe/mute/unfollow
		 */
		wireFollowButton: function (tool, $follow, stream) {
			if ($follow.data('wired')) {
				return;
			}
			$follow.data('wired', true);

			var $btn = $follow.find('.Media_channel_follow_btn');
			var $label = $follow.find('.Media_channel_follow_btn_label');
			var text = tool.text.channels;
			var contextualWired = false;
			var $toggleItem = null;

			var _participantState = function () {
				var p = stream.participant;
				if (!p || p.state !== 'participating') {
					return 'none';
				}
				return p.subscribed === 'yes' ? 'subscribed' : 'muted';
			};

			// Q.Contextual.itemSelectHandler calls our item's handler and
			// THEN, right after, calls Q.Contextual.hide() itself
			// (contextual.js ~line 530) -- so items must never remove the
			// trigger synchronously from inside their own handler (that
			// crashes hide(), which still expects the just-removed
			// collection entry). The trigger is only ever built/torn down
			// from _render(), called from the subscribe/unsubscribe/leave
			// AJAX callbacks -- i.e. a later tick, never from inside the
			// click handler itself.
			var _ensureContextual = function () {
				if (contextualWired) {
					return;
				}
				contextualWired = true;

				$toggleItem = $("<li />");
				$toggleItem.data('handler', function () {
					_participantState() === 'subscribed' ? _unsubscribe() : _subscribe();
				});
				var $unfollowItem = $("<li />").html(text.Unfollow);
				$unfollowItem.data('handler', function () {
					_unfollow();
				});

				$btn.plugin('Q/contextual', {
					elements: [$toggleItem[0], $unfollowItem[0]],
					className: 'Media_channel_follow_contextual',
					fadeTime: 300
				});
			};

			var _removeContextual = function () {
				if (!contextualWired) {
					return;
				}
				contextualWired = false;
				$toggleItem = null;
				$btn.plugin('Q/contextual', 'remove');
				// plugin(..., 'remove') tears down the popup but leaves jQuery's own
				// "already applied" data marker on $btn -- without clearing it, the
				// next plugin(..., {options}) call (see _ensureContextual) finds that
				// stale marker, assumes it's already constructed, and tries to self-
				// heal by calling remove() again on a now-dangling cid, which throws
				// and silently aborts the real reconstruction (Q.js's own
				// jQueryPluginConstructor, ~line 5864-5869).
				$btn.removeData(Q.normalize.memoized('Q/contextual') + ' state');
			};

			var _render = function () {
				var s = _participantState();
				$follow.attr('data-state', s);
				$label.html(s === 'none' ? text.Follow : text.Followed);

				if (s === 'none') {
					_removeContextual();
				} else {
					_ensureContextual();
					$toggleItem.html(s === 'subscribed' ? text.Mute : text.Subscribe);
				}
			};

			var _afterAction = function (err, participant) {
				if (err) {
					console.warn(Q.firstErrorMessage(err));
					return _render();
				}
				stream.participant = participant;
				_render();
			};

			var _subscribe = function () {
				$follow.attr('data-state', 'loading');
				stream.subscribe(_afterAction, {permissions: {device: false}});
			};

			var _unsubscribe = function () {
				$follow.attr('data-state', 'loading');
				stream.unsubscribe(_afterAction);
			};

			var _unfollow = function () {
				$follow.attr('data-state', 'loading');
				stream.leave(_afterAction);
			};

			_render();

			$btn.on(Q.Pointer.fastclick, function () {
				if (!Q.Users.loggedInUserId()) {
					Q.Users.login();
					return false;
				}

				if ($follow.attr('data-state') === 'none') {
					_subscribe();
				}
				// otherwise, the Q/contextual trigger wired on $btn by
				// _ensureContextual() already opens the dropdown for this
				// same click -- nothing else to do here.

				return false;
			});
		},

		/**
		 * Resolves the avatar+name to show for an episode's or gallery's
		 * uploader byline: the uploader's own Media/channel/main stream's
		 * icon and/or title, wherever each has been customized away from
		 * Media/channel's own configured defaults ("Streams/category"
		 * icon, "My Clips" title -- see config/streams.json); the
		 * uploader's personal avatar/displayName fills in whichever of
		 * the two the channel hasn't customized (today's original
		 * behavior for that field only). The two fields are resolved
		 * independently on purpose -- a channel that's only half set up
		 * (e.g. a real custom icon but still the default "My Clips"
		 * title) should still show its own icon, with just the name
		 * filled in from the uploader's personal name, rather than
		 * hiding a perfectly real channel icon just because the title
		 * hasn't been changed yet.
		 *
		 * Shared between Media/clip.js's author byline and Media/
		 * galleryView.js's own -- the exact same rule governs both.
		 * @method channelAuthorInfo
		 * @param {String} authorUserId the episode's/gallery's publisherId
		 * @param {Q.Tool} tool used to retain the Media/channel/main stream
		 *   for the tool's lifetime (so a Follow button wired onto it keeps
		 *   updating a live object, not one evicted from cache mid-session)
		 * @param {Function} callback(info) info = {name, iconUrl, channelStream}
		 *   channelStream is null if the uploader has no Media/channel/main
		 *   stream at all -- callers that link to the channel or show a
		 *   Follow button already treat a null channelStream as "nothing
		 *   to link to".
		 */
		channelAuthorInfo: function (authorUserId, tool, callback) {
			Q.Streams.retainWith(tool).get(authorUserId, 'Media/channel/main', function (err) {
				var channelStream = Q.Streams.isStream(this) ? this : null;

				// Same "/Q/plugins/" built-in-icon-path detection Media/
				// channel/preview.js's own mediaChannel row already uses
				// to tell "still the default" apart from "an admin set a
				// real one" -- stream.fields.icon holds an already-
				// expanded platform path, not the short symbolic default
				// name, so that's what has to be checked.
				var hasOwnIcon = !!(channelStream && channelStream.fields.icon
					&& channelStream.fields.icon.indexOf('/Q/plugins/') === -1);
				// Media/channel/main's configured default title is the
				// literal string "My Clips", written once into fields.title
				// at stream-creation time and never re-derived -- an exact
				// match reliably means "never renamed".
				var hasOwnTitle = !!(channelStream && channelStream.fields.title
					&& channelStream.fields.title !== 'My Clips');

				if (hasOwnIcon && hasOwnTitle) {
					return Q.handle(callback, null, [{
						name: channelStream.fields.title,
						iconUrl: channelStream.iconUrl(40),
						channelStream: channelStream
					}]);
				}

				Q.Streams.Avatar.get(authorUserId, function (err, avatar) {
					var avatarIconUrl = (!err && avatar) ? avatar.iconUrl(40) : Q.Users.iconUrl(authorUserId, 40);
					var avatarName = (!err && avatar) ? avatar.displayName() : authorUserId;
					Q.handle(callback, null, [{
						name: hasOwnTitle ? channelStream.fields.title : avatarName,
						iconUrl: hasOwnIcon ? channelStream.iconUrl(40) : avatarIconUrl,
						channelStream: channelStream
					}]);
				});
			});
		}
	};

	/**
	 * Markup for the Follow/Followed/Mute/Subscribe/Unfollow button,
	 * shared (via {{> Media/followButton}}) between Media/channel's own
	 * template and Media/clip's 'playerOnly' layout -- wired up by
	 * Q.Media.wireFollowButton above. Reads channelsText.* rather than
	 * text.* since the two parent templates each already use their own
	 * "text" field for a different purpose (Media/channel's whole text
	 * context is already tool.text.channels; Media/clip's is tool.text)
	 * -- both pass channelsText: tool.text.channels explicitly instead,
	 * so this partial isn't tied to either parent's own convention.
	 */
	Q.Template.set('Media/followButton',
		'<div class="Media_channel_follow" data-state="none">'
		+ '	<button class="Media_channel_follow_btn Q_button" type="button">'
		+ '		<svg class="Media_channel_follow_btn_bell_on" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5.82474 13.934L5.09976 13.2452L5.82474 13.934ZM8 9C8 6.79086 9.79086 5 12 5V3C8.68629 3 6 5.68629 6 9H8ZM8 11.7564V9H6V11.7564H8ZM6 16C6 15.4658 6.20812 14.9823 6.54971 14.6228L5.09976 13.2452C4.41915 13.9616 4 14.9329 4 16H6ZM7 16H6V18H7V16ZM17 16H7V18H17V16ZM18 16H17V18H18V16ZM17.4503 14.6228C17.7919 14.9823 18 15.4658 18 16H20C20 14.9329 19.5809 13.9616 18.9002 13.2452L17.4503 14.6228ZM16 9V11.7564H18V9H16ZM12 5C14.2091 5 16 6.79086 16 9H18C18 5.68629 15.3137 3 12 3V5ZM18.9002 13.2452C18.2923 12.6054 18 12.1579 18 11.7564H16C16 13.05 16.8905 14.0336 17.4503 14.6228L18.9002 13.2452ZM4 16C4 17.1046 4.89543 18 6 18V16H4ZM18 18C19.1046 18 20 17.1046 20 16H18V18ZM6 11.7564C6 12.1579 5.70766 12.6054 5.09976 13.2452L6.54971 14.6228C7.10947 14.0336 8 13.05 8 11.7564H6Z" fill="currentColor"/><path d="M13.7976 19.8767C13.6312 20.2179 13.3712 20.5046 13.048 20.7035C12.7247 20.9023 12.3516 21.0051 11.9721 20.9998C11.5926 20.9945 11.2224 20.8813 10.9049 20.6735C10.5873 20.4657 10.3354 20.1718 10.1786 19.8262" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3V4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
		+ '		<svg class="Media_channel_follow_btn_bell_off" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" clip-rule="evenodd" d="M6.90904 5.82325C6.33296 6.7445 6 7.83337 6 9V11.7564C6 12.1579 5.70766 12.6054 5.09976 13.2452C4.41915 13.9616 4 14.9329 4 16C4 17.1046 4.89543 18 6 18H7H16C16.8342 18 17.5492 17.4892 17.8492 16.7634L16 14.9142V16H7H6C6 15.4658 6.20812 14.9823 6.54971 14.6228C7.10947 14.0336 8 13.05 8 11.7564V9C8 8.3901 8.1365 7.81208 8.38062 7.29483L6.90904 5.82325ZM16 12.0858V9C16 6.79086 14.2091 5 12 5C11.1288 5 10.3226 5.27854 9.66565 5.75143L8.23901 4.3248C9.26789 3.49606 10.576 3 12 3C15.3137 3 18 5.68629 18 9V14.0858L16 12.0858Z" fill="currentColor"/><path d="M3 3L21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.7976 19.8767C13.6312 20.2179 13.3712 20.5046 13.048 20.7035C12.7247 20.9023 12.3516 21.0051 11.9721 20.9998C11.5926 20.9945 11.2224 20.8813 10.9049 20.6735C10.5873 20.4657 10.3354 20.1718 10.1786 19.8262" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3V4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
		+ '		<span class="Media_channel_follow_btn_label">{{channelsText.Follow}}</span>'
		+ '		<i class="Media_channel_follow_btn_caret"></i>'
		+ '	</button>'
		+ '</div>'
	);

	Media.Presentation = {
		pages: {},
		onShowTool: new Q.Event()
	};

	Media.Presentation.Slide = {
		invoke: function (preview) {
			var ps = preview.state;
			Q.Streams.get(ps.publisherId, ps.streamName, function () {
				var className = 'Media_presentation_slide_dialog';
				var editable = this.testWriteLevel('edit');
				if (editable) {
					className += 'Media_presentation_slide_editable'
				}
				var element = Q.Tool.setUpElement('div', 'Media/presentation/slide', {
					publisherId: ps.publisherId,
					streamName: ps.streamName
				});
				Q.Dialogs.push({
					emoji: '📄',
					title: this.fields.title,
					content: element,
					className: className,
					apply: editable,
					onActivate: function () {
						if (editable) {
							element.Q.tool.forEachChild('Streams/html', function () {
								this.state.onFroalaEditor.add(function () {
									this.focus();
								}, this)
							});
						}
					}
				});
			});
		}
	};

	Media.Episode = {
		toolName: function (streamType, options) {
			return 'Streams/default/preview';
		}
	}

	var columnsOptions = {
		scrollbarsAutoHide: false,
		handlers: {
			feeds: "{{Media}}/js/columns/feeds.js",
			feed: "{{Media}}/js/columns/feed.js",
			newFeed: "{{Media}}/js/columns/newFeed.js",
			channels: "{{Media}}/js/columns/channels.js",
			//clips: "{{Media}}/js/columns/clips.js",
		}
	};

	Q.Tool.define.options('Q/columns', columnsOptions);
	Q.Tool.define.options('Streams/chat', {
		handleTheirOwnClicks: ["Media/webrtc/preview"]
	});
	Q.Tool.define.options('Media/presentation', {
		displayTools: {
			'Media/card/glossary':   'Media/presentation/card/glossary',
			'Media/card/stat':       'Media/presentation/card/stat',
			'Media/card/profile':    'Media/presentation/card/profile',
			'Media/card/quote':      'Media/presentation/card/quote',
			'Media/card/article':    'Media/presentation/card/article',
			'Media/card/comparison': 'Media/presentation/card/comparison',
			'Media/chart/bar':       'Media/presentation/chart/bar',
			'Media/chart/line':      'Media/presentation/chart/line',
			'Media/card/slide':  	 'Media/presentation/card/slide',
			'Media/card/map':        'Places/directions',
			'Media/gallery':         'Media/gallery'
		}
	});
	Q.Tool.define.options('Streams/chat', {
		messageTypes: {
			'Media/presentation/card/show': {
				html: function (message) {
					if (typeof Media_card_chat_messageHandler !== 'function') return null;
					var result = null;
					Media_card_chat_messageHandler(message, function (html) { result = html; });
					return result;
				}
			}
		}
	});

	Q.Streams.Tool.highlightPreviews('Media/episode');
	Q.Streams.Tool.highlightPreviews('Media/channel');

	// listen for Media/feed/closed message and remove preview tool
	Q.Streams.onMessage('Media/feed', 'Media/feed/access')
	.set(function (message) {
		var streamName = message.streamName || '';
		var publisherId = message.publisherId || '';
		var instructions = message.getAllInstructions();

		if (publisherId !== Q.Users.loggedInUserId()) {
			return;
		}

		var pipe = new Q.Pipe(["stream", "avatar", "text"], function (params, subjects) {
			var text = params.text[1];
			var stream = subjects.stream;
			var avatar = subjects.avatar;

			try {
				var template = Q.Template.compile(text.notifications["Media/feed/access"], 'handlebars');
				var html = template({
					stream: stream,
					avatar: avatar,
					instructions: instructions
				});
				Q.Notices.add({
					content: html,
					timeout: 5
				});
			} catch (e) {
				console.warn(e);
			}

		});
		Q.Streams.get(publisherId, streamName, pipe.fill("stream"));
		Q.Streams.Avatar.get(message.byUserId, pipe.fill("avatar"));
		Q.Text.get("Media/content", pipe.fill("text"));
	}, "Media.feed");


	// show Q.Notice when somebody opened webrtc in chat where current user participated
	Q.Streams.onMessage('', 'Streams/relatedTo')
	.set(function (message) {
		var publisherId = message.publisherId;
		var streamName = message.streamName;
		var toUrl = message.getInstruction('toUrl');
		var conversationUrl;

		// only relation type Media/webrtc and not for myself
		if (message.getInstruction('type') !== 'Media/webrtc'
		|| publisherId === Q.Users.loggedInUserId()
		|| !toUrl) {
			return;
		}

		// skip messages older than 24 hours
		var timeDiff = Math.abs((new Date(message.sentTime).getTime() - new Date().getTime()))/1000;
		if (timeDiff >= parseInt(Q.Streams.notifications.notices.expired)) {
			return;
		}

		toUrl += '?startWebRTC';

		Q.Text.get("Streams/content", function (err, text) {
			Q.Streams.showNoticeIfSubscribed({
				publisherId: publisherId,
				streamName: streamName,
				messageType: message.type,
				callback: function () {
					Q.Template.render('Media/chat/webrtc/available', {
						avatar: Q.Tool.setUpElementHTML('div', 'Users/avatar', {
							userId: publisherId,
							icon: false,
							short: true
						}),
						text: text.chat.startedConversation
					}, function (err, html) {
						if (err) {
							return;
						}

						Q.Notices.add({
							content: html,
							handler: function () {
								if (window.location.href.includes(conversationUrl)) {
									var tool = Q.Tool.from($(".Q_tool.Streams_chat_tool[data-streams-chat*='" + streamName + "']"), "Streams/chat");

									if (tool) {
										return tool.startWebRTC && tool.startWebRTC();
									}
								}

								Q.handle(toUrl);
							}
						});
					});
				}
			});
		});
	}, "Media.chat.webrtc");

	Media.closeAllLivestreamTools = function (except) {
		return new Promise(function (resolve, reject) {
			let existingLivestreamTools = Q.Tool.byName('Media/webrtc/livestream');
			
			//Just in case. Probably this should never happen when there are multiple livestream tools opened on one page
			//custom removeTool() method is used (instead of Q.Tool.remove())as it returns promise that resolves when animation of clising the tool ended
			const removals = Object.values(existingLivestreamTools).map(function (tool) {
				let skip = except.find(function(streamInfo) {
					return streamInfo.publisherId == tool.state.publisherId && streamInfo.streamName == tool.state.streamName;
				})
				if(!skip) return tool.removeTool()
			});

			console.log('removals', removals)
			if (removals.length != 0) {
				Promise.all(removals).then(function () {
					resolve();
				})
			} else {
				resolve();
			}
		});
	}
	
	/**
	 * Client-side pre-flight for Media.uploading.fee (see
	 * Media/before/Q_responseExtras.php, which mirrors the server config to
	 * Q.plugins.Media.uploading.fee) -- meant to gate a drop zone BEFORE any
	 * file is read/uploaded, not just before the draft-create POST, since
	 * that POST only fires after Safecloud has already stored the file's
	 * raw bytes. The server (Media::checkUploadFeeBalance(), called from
	 * each dropVideo/dropAudio/dropGallery draft-create branch) re-checks
	 * independently as a safety net -- this is only the primary, fast gate.
	 * @method checkUploadFee
	 * @param {string} kind One of "video", "audio", "photo"
	 * @param {Function} callback Receives (allowed, fee, balance)
	 */
	Media.checkUploadFee = function (kind, callback) {
		var fee = Q.getObject(["Media", "uploading", "fee", kind], Q.plugins) || {};
		if (!fee.enabled || !fee.amount) {
			return callback(true, fee, null);
		}
		Q.Assets.Credits.getStream(function (err) {
			var balance = err ? 0 : this.getAttribute("amount");
			callback(balance >= fee.amount, fee, balance);
		});
	};

	/**
	 * Shows the standard "you need N more credits" purchase dialog (the same
	 * Q.Assets.Credits.buy() modal used everywhere else in this app), then
	 * calls onSuccess once the user has topped up. Used by both the upload
	 * pre-flight check (Media.checkUploadFee) and the needPayment retry path
	 * on Publish (see Media/drop{Video,Audio,Gallery}/post.php, which do the
	 * actual fee charge server-side via Media::chargeUploadFee()) -- this
	 * only tops up the general wallet, it never pays toward any particular
	 * destination itself, so there's no risk of double-charging on retry
	 * (unlike Q.Assets.pay(), which always targets a specific toStream/
	 * toUserId and would have performed the real charge a second time).
	 * Credits.buy() prices its dialog in a real-world currency, not credits
	 * directly, so this converts using the same exchange rate Q.Assets.pay()
	 * itself uses for a "credits"-denominated shortfall.
	 * @method buyMissingCredits
	 * @param {Number} missingCredits
	 * @param {Function} onSuccess
	 * @param {Function} [onFailure]
	 */
	Media.buyMissingCredits = function (missingCredits, onSuccess, onFailure) {
		var buyCurrency = Q.getObject(["Assets", "Credits", "defaultCurrency"], Q) || "USD";
		var rate = Q.getObject(["exchange", buyCurrency], Q.Assets.Credits);
		if (!rate) {
			return Q.alert(Q.text.Assets.credits.ErrorInvalidCurrency.interpolate({ currency: buyCurrency }));
		}
		Q.Assets.Credits.buy({
			missing: true,
			currency: buyCurrency,
			amount: missingCredits / rate,
			onSuccess: onSuccess,
			onFailure: onFailure
		});
	};

	Media.openLivestreamTool = function (publisherId, streamName, options) {
		if(!options) options = {};
		return new Promise(function (resolve, reject) {
			let existingLivestreamTools = Q.Tool.byName('Media/webrtc/livestream');
			let tools = Object.values(existingLivestreamTools)
			let alreadyActive = tools.find(function (tool) {
				return publisherId == tool.state.publisherId && streamName == tool.state.streamName;
			})

			if(alreadyActive) {
				console.warn('Tool for this livestream already exists');
				resolve();
				return;
			}

			Q.Media.closeAllLivestreamTools([{ publisherId: publisherId, streamName:streamName }]).then(function () {
				var pageEl = document.getElementById('page');
				var livestreamElement = document.createElement('DIV');
				livestreamElement.style.display = 'none'; //should be none to prevent unwanted showing of body.s scrollbar for a split second when tool is in activating process
				livestreamElement.style.width = '100%';
				livestreamElement.style.height = 'inherit';
				pageEl.appendChild(livestreamElement);

				Q.activate(
					Q.Tool.setUpElement(livestreamElement, 'Media/webrtc/livestream', {
						publisherId: publisherId,
						streamName: streamName,
						mode: options.mode != null ? options.mode : 'compact',
					}),
					{},
					function () {
						resolve();
					}
				);
			});
		});
	}

    Media.startWebRTCRoom = function (options) {
        var WebConference = Q.Media.WebRTC({
            element: document.body,
            roomId: options.streamName,
            roomPublisherId: options.publisherId,
            resumeClosed: true,
            defaultDesktopViewMode: 'maximizedStatic',
            defaultMobileViewMode: 'audio',
            mode: 'node',
            startWith: {video: false, audio: true},
            audioOnlyMode: false,
            openLivestreamingOnStart: options.openLivestreamingOnStart
        });

		WebConference.start();
    };

	/**
	 * Media's transcript-context contributor. Loads the PDF page corpus for the
	 * presentation and, on each utterance, attaches the slide index and any new
	 * pages to the outgoing context. register() hooks it onto the Streams emit;
	 * unregister() removes it.
	 *
	 * @class Q.Media.Transcript
	 */
	Q.Media.Transcript = Q.Media.Transcript || {};
	
	/**
	 * @param {Object} options { publisherId, streamName, slideIndex }
	 * @return {Object} { register, unregister, setState, ready }
	 */
	Q.Media.Transcript.create = function (options) {
		var publisherId = options.publisherId;
		var streamName  = options.streamName;
	
		var _slideIndex   = options.slideIndex || 0;
		var _pdfCorpus    = {};    // key -> [{ index, text }]
		var _pdfLoading   = {};    // key -> Promise
		var _contextDirty = true;  // resend the corpus to the server next utterance
	
		function _pdfKey(pub, name) { return pub + ':' + name; }
	
		function _loadPdfCorpus(pub, name, url) {
			var key = _pdfKey(pub, name);
			if (_pdfCorpus[key]) return Promise.resolve(_pdfCorpus[key]);
			if (_pdfLoading[key]) return _pdfLoading[key];
	
			var pdfjsLib = window['pdfjs-dist/build/pdf'] || window.pdfjsLib
				|| (window.Q && Q.getObject('PDF.lib'));
			if (!pdfjsLib || !pdfjsLib.getDocument) {
				return Promise.resolve([]);
			}
	
			var promise = pdfjsLib.getDocument({ url: url }).promise.then(function (doc) {
				var numPages = doc.numPages;
				var pages = [];
				var chain = Promise.resolve();
				for (var i = 1; i <= numPages; i++) {
					(function (pageNum) {
						chain = chain.then(function () {
							return doc.getPage(pageNum).then(function (page) {
								return page.getTextContent().then(function (content) {
									var text = content.items
										.map(function (item) { return item.str; })
										.join(' ')
										.replace(/\s+/g, ' ')
										.trim()
										.slice(0, 400);
									pages.push({ index: pageNum - 1, text: text.toLowerCase() });
									page.cleanup();
								});
							});
						});
					})(i);
				}
				return chain.then(function () {
					doc.destroy();
					_pdfCorpus[key] = pages;
					delete _pdfLoading[key];
					_contextDirty = true;
					return pages;
				});
			}).catch(function () {
				delete _pdfLoading[key];
				return [];
			});
	
			_pdfLoading[key] = promise;
			return promise;
		}
	
		function _loadAllPdfCorpora() {
			return new Promise(function (resolve) {
				Q.Streams.related(
					Q.Users.loggedInUserId(), publisherId, streamName,
					function (err, result) {
						if (err || !result || !result.streams) return resolve();
						var promises = [];
						Q.each(result.streams, function (i, s) {
							if (s.fields && s.fields.type === 'Media/pdf') {
								var url = s.fileUrl ? s.fileUrl() : null;
								if (url) {
									promises.push(_loadPdfCorpus(s.fields.publisherId, s.fields.name, url));
								}
							}
						});
						Promise.all(promises).then(function () { resolve(); });
					}
				);
			});
		}
	
		// Flatten the corpus for the server, but only when it changed since the last
		// send. Returns undefined when there is nothing new to ship.
		function _pdfContextDelta() {
			if (!_contextDirty) return undefined;
			var pages = [];
			Q.each(_pdfCorpus, function (key, list) {
				var parts = key.split(':');
				var pub  = parts[0];
				var name = parts.slice(1).join(':');
				list.forEach(function (p) {
					pages.push({ publisherId: pub, streamName: name, index: p.index, text: p.text });
				});
			});
			if (!pages.length) return undefined;
			_contextDirty = false;
			return { pages: pages };
		}
	
		// The hook handler — adds Media's properties to the shared context.
		function _enrich(context) {
			context.slideIndex = _slideIndex;
			var delta = _pdfContextDelta();
			if (delta) { context.pdf = delta; }
		}
	
		_loadAllPdfCorpora();
	
		return {
			register:   function () { Q.Streams.Transcript.onContext.set(_enrich, 'Media'); },
			unregister: function () { Q.Streams.Transcript.onContext.remove('Media'); },
			setState:   function (s) { if (s && s.slideIndex != null) { _slideIndex = s.slideIndex; } },
			ready:      function () { return _loadAllPdfCorpora(); },
			refreshContext: function () { _contextDirty = true; }
		};
	};

	Q.page('', function () {
		var fsc = Q.first(document.getElementsByClassName('Media_fullscreen_capable'));
		if (fsc instanceof Element) {
			fsc.style.cursor = 'pointer';
			fsc.addEventListener('click', function () {
				var oFsc = {navigationUI: 'hide'};
				if (fsc.requestFullScreen) {
					fsc.requestFullscreen(oFsc);
				} else if (fsc.mozRequestFullScreen) {
					fsc.mozRequestFullScreen(oFsc);
				} else if (fsc.webkitRequestFullScreen) {
					fsc.webkitRequestFullScreen(oFsc);
				}
			});
		}
	}, 'Media');

	Q.page('', function () {
        var url = new URL(location.href);
        if (url.searchParams.has("Q.Media.livestream")) {
            var livestream = url.searchParams.get("Q.Media.livestream");
            var decodedData;
            try {
                decodedData = decodeURIComponent(livestream);
            } catch (e) {
                console.warn('Invalid livestream parameter');
                return;
            }
            var webrtcStreamInfo = decodedData.split('\t');
            var publisherId = webrtcStreamInfo[0];
            var streamName = webrtcStreamInfo[1];

            if (!publisherId || !streamName) {
                console.warn('Q.Media.livestream does not contain publisherId or/and streamName');
                return;
            }

            if(streamName.indexOf('Media/webrtc') !== 0) streamName = 'Media/webrtc/' + streamName;
                
            if (!Q.Users.loggedInUser) {
                var currentUrl = window.location.href;
                Q.Users.login({
                    successUrl: currentUrl
                });

                Q.Users.onComplete.setOnce(function () {
                    Q.handle(currentUrl);
                });
            } else {
                if(Q.Media.WebRTCRooms != null && Q.Media.WebRTCRooms.length != 0) {                   
                    for(var r in Q.Media.WebRTCRooms) {
                        let streamOfRoom = Q.Media.WebRTCRooms[r].roomStream();
                        if(streamOfRoom.fields.publisherId == publisherId && streamOfRoom.fields.name == streamName) {
                            console.warn('Prevented connecting to the same room')
                            return;
                        }
                    }
                }

                Media.startWebRTCRoom({
                    publisherId: publisherId,
                    streamName: streamName,
                    openLivestreamingOnStart: true
                });
            }
        }

        
	}, 'Media-livestream-start');

	Q.Streams.Chat.extensions.push('Media/webrtc/chat', 'Media/card/chat', 'Media/chart/chat');

	/**
	 * Registry of things that can be added to a chat from the + menu as a
	 * "visualization" (cards, charts...). The chat extensions register their
	 * composers here and share a single "Visualizations" menu item that opens
	 * a picker dialog, instead of each adding its own item to the menu.
	 * @class Media.Visualizations
	 * @static
	 */
	Media.Visualizations = {
		items: [],
		/**
		 * @method register
		 * @param {Object} item
		 * @param {String} item.key Unique key, registering the same key again replaces it
		 * @param {String} item.title Label shown in the picker
		 * @param {String} [item.emoji] Emoji shown beside the label
		 * @param {Number} [item.weight=0] Lower weights are listed first
		 * @param {Function} item.handler Called when the user picks this item
		 */
		register: function (item) {
			for (var i = 0; i < this.items.length; ++i) {
				if (this.items[i].key === item.key) {
					this.items[i] = item;
					return;
				}
			}
			this.items.push(item);
		},
		/**
		 * Adds the one shared menu item to a Streams/chat tool. Safe to call
		 * from several extensions, only the first call adds the item.
		 * @method addMenuItem
		 * @param {Q.Tool} chatTool The Streams/chat tool
		 */
		addMenuItem: function (chatTool) {
			var viz = this;
			return chatTool.addMenuItem('visualizations', {
				title:     'Visualizations',
				emoji:     '📊',
				className: 'Media_visualizations_chat',
				handler:   function () { viz.pick(); }
			});
		},
		/**
		 * Opens the dialog listing all registered visualizations
		 * @method pick
		 */
		pick: function () {
			var $list = $('<ul class="Media_card_picker"></ul>');
			var items = this.items.map(function (item, i) {
				return { item: item, i: i };
			}).sort(function (a, b) {
				return ((a.item.weight || 0) - (b.item.weight || 0)) || (a.i - b.i);
			});
			Q.each(items, function (j, entry) {
				var item = entry.item;
				$('<li class="Media_card_picker_item"></li>')
					.append($('<span class="Media_card_picker_emoji"></span>').text(item.emoji || ''))
					.append($('<span class="Media_card_picker_title"></span>').text(item.title))
					.on(Q.Pointer.fastclick, function () {
						Q.Dialogs.pop();
						item.handler();
					})
					.appendTo($list);
			});
			Q.Dialogs.push({
				title: 'Visualizations',
				className: 'Media_card_picker_dialog',
				content: $list
			});
		}
	};

	Q.Template.set('Media/chat/webrtc/available',
		'<div class="Streams_chat_webrtc_available">'+
		'	{{{avatar}}} {{text}}'+
		'</div>'
	);

	Q.onInit.add(function () {
		Q.Text.get('Media/content', function (err, text) {
			if (!text) {
				return;
			}
			Q.extend(Q.text.Media, 10, text);
		});
	}, 'Media');
})(Q, Q.jQuery);
