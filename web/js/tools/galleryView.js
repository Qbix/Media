(function (Q, $) {
	/**
	 * Media Tools
	 * @module Media-tools
	 * @main
	 */

	/**
	 * Displays one Media/gallery's own page, opened in a column exactly like
	 * Media/clip's own playerOnly layout (see Media.loadGallery() /
	 * Media/gallery/preview.js's onInvoke): the gallery's title is shown as
	 * the column's own title (set server-side, see
	 * Media/gallery/response/column.php's Q_Response::setSlot('title', ...)
	 * -- not duplicated inside this tool), then a description block, then a
	 * channel-info/edit/share meta row (same data/partials as Media/clip.js's
	 * own .Media_clip_meta block -- avatar+name+followers+Follow button, an
	 * Edit link for the owner, a Share button), then a grid of photo
	 * thumbnails (teaser/paid ones clear and clickable -- opens a lightbox
	 * with the full decrypted photo; locked ones blurred with a lock overlay
	 * and no click handler at all), and a "Buy access" button when payment is
	 * required. Much simpler than Media/clip.js overall -- no chat/webrtc/
	 * metrics/player-layout-switching, since a gallery has no player.
	 *
	 * Named "Media/galleryView", not "Media/gallery" -- that name is
	 * already taken by the unrelated B-roll presentation slideshow tool
	 * (web/js/tools/gallery.js, used by Media/presentation.js), which this
	 * feature has nothing to do with.
	 *
	 * All per-photo disclosure (which photos' manifest/rootKey this viewer
	 * actually gets) is decided server-side, once, in
	 * Media/gallery/response/column.php -- this tool only ever renders
	 * what Q.plugins.Media.gallery.photos already contains; it never
	 * guesses or requests a locked photo's key itself.
	 * @class Media galleryView
	 * @constructor
	 * @param {Object} [options]
	 *   @param {String} options.publisherId
	 *   @param {String} options.streamName
	 */
	Q.Tool.define("Media/galleryView", function (options) {
		var tool = this;
		tool.refresh();
	}, {
		publisherId: null,
		streamName: null
	}, {
		refresh: function () {
			var tool = this;
			var state = tool.state;

			Q.Streams.get(state.publisherId, state.streamName, function (err) {
				if (err) { return; }
				tool.stream = this;
				tool._render();
			});
		},

		_render: function () {
			var tool = this;
			var stream = tool.stream;
			var $te = $(tool.element).empty().addClass('Media_galleryView_tool');

			// No in-body cover/title here -- the title is already shown as
			// the column's own title (see this file's own class comment).
			if (stream.fields.content) {
				$("<div class='Media_galleryView_description'>").text(stream.fields.content).appendTo($te);
			}

			tool._renderMeta($te);

			var payment = Q.getObject("Media.gallery.payment", Q.plugins) || {};
			var photos = Q.getObject("Media.gallery.photos", Q.plugins) || [];

			tool._renderGrid($te, photos);

			tool._renderChat($te);

			if (payment.required && payment.upsell) {
				tool._renderBuyButton($te, payment);
			}
		},

		/**
		 * Channel-info + edit/share row, directly under the description --
		 * same data and shared partials as Media/clip.js's own
		 * .Media_clip_meta_author block (uploader's avatar/name/followers/
		 * Follow button) and its Edit/Share action pair, just under
		 * independent Media_galleryView_*-prefixed classes (own CSS in
		 * columns/gallery.css) instead of reusing clip.css's own
		 * tool-scoped ".Media_clip_tool[data-layout=playerOnly] ..."
		 * selectors, which this tool's markup doesn't match anyway.
		 * @method _renderMeta
		 */
		_renderMeta: function ($te) {
			var tool = this;
			var stream = tool.stream;
			var state = tool.state;
			var text = tool.text.gallery || {};

			var $meta = $("<div class='Media_galleryView_meta'>").appendTo($te);
			var $metaAuthor = $("<div class='Media_galleryView_meta_author'>").appendTo($meta);
			var $metaActions = $("<div class='Media_galleryView_meta_actions'>").appendTo($meta);

			if (stream.testWriteLevel('edit')) {
				$("<a class='Media_galleryView_edit Q_button'>")
					.attr('href', stream.url() + '/edit')
					.text(text.EditGallery || 'Edit gallery')
					.appendTo($metaActions);
			}

			$("<button class='Media_galleryView_share_btn Q_button' type='button'>")
				.html(
					'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
					+ '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/>'
					+ '<polyline points="16 6 12 2 8 6"/>'
					+ '<line x1="12" y1="2" x2="12" y2="15"/>'
					+ '</svg>'
					+ '<span>' + (tool.text.channels.Share || 'Share') + '</span>'
				)
				.on(Q.Pointer.fastclick, function () {
					Q.Streams.invite(state.publisherId, state.streamName, { dontAutoAccept: false });
				})
				.appendTo($metaActions);

			// Uploader's own channel -- avatar, name, optional followers
			// count + Follow button. Mirrors Media/clip.js's own refresh()
			// block almost verbatim, including using the channel's own
			// icon/title in place of the uploader's personal avatar/name
			// once it has both of its own (see Q.Media.channelAuthorInfo's
			// own doc comment in Media.js).
			var authorUserId = stream.fields.publisherId;
			Q.Media.channelAuthorInfo(authorUserId, tool, function (info) {
				var name = info.name;
				var iconUrl = info.iconUrl;
				var channelStream = info.channelStream;

				var $authorLink = channelStream
					? $('<a class="Media_galleryView_author_link">').attr('href', channelStream.url())
					: $('<span class="Media_galleryView_author_link">');
				$authorLink.appendTo($metaAuthor);
				$('<img class="Media_galleryView_author_icon">').attr('src', iconUrl).appendTo($authorLink);
				var $authorInfo = $('<div class="Media_galleryView_author_info">').appendTo($authorLink);
				$('<span class="Media_galleryView_author_name">').text(name).appendTo($authorInfo);

				if (!channelStream) {
					return;
				}

				var allowFollow = !!Q.getObject("Media.channel.allowFollow", Q.plugins);
				if (!allowFollow || channelStream.testWriteLevel('close')) {
					return; // never shown to the channel's own owner
				}

				var $followersCount = $('<span class="Media_galleryView_author_followersCount"></span>').appendTo($authorInfo);
				Q.req('Media/channel', ['followersCount'], function (err, response) {
					var count = !err && response && response.slots
						? response.slots.followersCount : 0;
					var ctext = tool.text.channels;
					$followersCount.text(count + ' ' + (count === 1 ? ctext.Follower : ctext.Followers));
				}, {
					method: 'get',
					fields: { publisherId: authorUserId, streamName: 'Media/channel/main' }
				});

				Q.Template.render('Media/followButton', {
					channelsText: tool.text.channels
				}, function (err, html) {
					if (err) {
						return;
					}
					var $follow = $(html).appendTo($metaAuthor);
					Q.Media.wireFollowButton(tool, $follow, channelStream);
				});
			});
		},

		_renderGrid: function ($te, photos) {
			var tool = this;
			var $grid = $("<div class='Media_galleryView_grid'>").appendTo($te);
			photos.forEach(function (photo) {
				var $cell = $("<div class='Media_galleryView_cell'>").appendTo($grid);
				var $img = $("<img alt=''/>").attr('src', photo.icon).appendTo($cell);
				if (photo.locked) {
					$cell.addClass('Media_galleryView_locked');
					$("<div class='Media_galleryView_lockOverlay'>&#x1F512;</div>").appendTo($cell);
					// No click handler at all for a locked cell -- there is
					// nothing it could show (see column.php: a locked
					// photo's manifest/rootKey were never even sent).
				} else {
					$cell.on(Q.Pointer.fastclick, function () {
						tool.openLightbox(photo);
					});
					// photo.icon is a PREVIEW BAKED ONCE AT UPLOAD TIME
					// (Media/galleryPhoto/preview.js's _buildPreview) --
					// clear if the uploader checked "teaser" at that exact
					// moment, deliberately blurred otherwise. That baked
					// choice never changes again: toggling "teaser" later
					// (_Media_dropGallery_teaserToggle() in dropGallery/
					// post.php) only flips the stream attribute, and the
					// server CAN'T regenerate the preview from that alone --
					// it only ever saw the plaintext image once, client-side,
					// before this viewer's own browser encrypted it. So a
					// non-teaser photo's icon stays blurred forever, even for
					// a viewer who has since fully earned the real photo (a
					// free gallery, or one they paid for) -- confirmed live
					// on a free gallery (Media.gallery.payment.required:
					// false) where every photo.locked was already correctly
					// false, yet a non-teaser photo's grid cell still showed
					// its stale blurred icon. Since this viewer is disclosed
					// (!photo.locked), they already have manifest/rootKey in
					// hand -- the exact same ones openLightbox() above uses --
					// so decrypt once now and swap the thumbnail to the real
					// photo instead of leaving the baked placeholder up.
					if (photo.manifest && photo.rootKey) {
						tool._revealThumbnail($img, photo);
					}
				}
			});
		},

		/**
		 * Swaps a disclosed grid cell's placeholder <img> for the real,
		 * decrypted photo -- see _renderGrid()'s own comment for why the
		 * baked photo.icon can't be trusted to already be the right thing
		 * to show once a viewer is disclosed. Silently keeps the
		 * placeholder on failure (same as openLightbox()'s own handling).
		 * @method _revealThumbnail
		 * @param {jQuery} $img
		 * @param {Object} photo {manifest, rootKey, ...}
		 */
		_revealThumbnail: function ($img, photo) {
			Q.Safecloud.Client.fetch(photo.manifest, { rootKey: photo.rootKey },
				{ start: 0, end: photo.manifest.chunkCount },
				function (err, blob) {
					if (err) {
						return;
					}
					$img.attr('src', URL.createObjectURL(blob));
				}
			);
		},

		/**
		 * Chat tool, directly under the photo grid -- same pattern as
		 * Media/clip.js's own trailing `{{{tool "Streams/chat" ...}}}`
		 * template helper (every one of clip.js's 4 layout templates ends
		 * with it): attached directly to the gallery's OWN stream (this
		 * tool's own publisherId/streamName), not a separate related "chat"
		 * stream -- Streams/chat's built-in message log just lives on that
		 * same stream, letting viewers discuss the gallery itself. This
		 * tool builds its DOM with plain jQuery rather than Handlebars
		 * templates, so it uses the equivalent direct `.tool().activate()`
		 * call instead (same pattern Communities.js's own chat mounting
		 * uses) rather than clip.js's `{{tool}}` helper.
		 * @method _renderChat
		 */
		_renderChat: function ($te) {
			var state = this.state;
			$("<div class='Media_galleryView_chat'>").appendTo($te)
				.tool('Streams/chat', {
					publisherId: state.publisherId,
					streamName: state.streamName
				}).activate();
		},

		_renderBuyButton: function ($te, payment) {
			var tool = this;
			var state = tool.state;
			var text = tool.text.gallery || {};
			var label = (text.BuyAccess || "Unlock all photos for {{amount}} {{currency}}")
				.interpolate(payment.upsell);
			var $button = $("<button class='Q_button Media_galleryView_buy'>").text(label).appendTo($te);
			var $status = $("<div class='Media_galleryView_buy_status'>").appendTo($te);

			$button.on(Q.Pointer.fastclick, function () {
				$button.prop('disabled', true);
				Q.Assets.pay({
					amount: payment.upsell.amount,
					currency: payment.upsell.currency,
					reason: "EpisodeAccess",
					toStream: {
						publisherId: state.publisherId,
						streamName: state.streamName
					},
					onSuccess: function () {
						// Same re-fetch-just-the-column-slot pattern as
						// Media/clip/safecloudPlayer.js's renderPaywall --
						// the server withholds every locked photo's
						// manifest/rootKey entirely while payment.required
						// is true, so a pure client-side refresh has
						// nothing new to show without this round trip.
						var url = Q.url('gallery/' + state.publisherId + '/'
							+ state.streamName.split('/').pop());
						Q.req(url, ['column'], function (err, response) {
							var msg = Q.firstErrorMessage(err);
							if (msg) {
								$status.text(msg);
								$button.prop('disabled', false);
								return;
							}
							Q.Response.processScriptDataAndLines(response);
							tool.refresh();
						}, { method: 'get', quiet: true });
					},
					onFailure: function () {
						$button.prop('disabled', false);
					}
				});
			});
		},

		/**
		 * Fetches/decrypts the one photo the viewer clicked and shows it
		 * full-size in an overlay -- not a download. This is a UX nicety
		 * sitting on top of access already correctly gated server-side
		 * (see Media/gallery/response/column.php); once decrypted into a
		 * Blob/<img>, a sufficiently motivated viewer can always
		 * screenshot it, same honesty the rest of Safecloud's client-side
		 * decryption already has.
		 * @method openLightbox
		 * @param {Object} photo {manifest, rootKey, ...} -- never called
		 *   for a locked cell, which has no click handler and no manifest/
		 *   rootKey to begin with.
		 */
		openLightbox: function (photo) {
			var tool = this;
			var text = tool.text.gallery || {};
			if (!photo.manifest || !photo.rootKey) { return; }

			var $content = $("<div class='Media_galleryView_lightbox_loading'>")
				.text(text.Loading || 'Loading…');

			Q.Dialogs.push({
				className: 'Media_galleryView_lightbox_dialog',
				content: $content[0],
				removeOnClose: true,
				onClose: function () {
					if (tool._lightboxObjectUrl) {
						URL.revokeObjectURL(tool._lightboxObjectUrl);
						tool._lightboxObjectUrl = null;
					}
				}
			});

			Q.Safecloud.Client.fetch(photo.manifest, { rootKey: photo.rootKey },
				{ start: 0, end: photo.manifest.chunkCount },
				function (err, blob) {
					if (err) {
						$content.text(text.LoadFailed || 'Could not load image.');
						return;
					}
					tool._lightboxObjectUrl = URL.createObjectURL(blob);
					var $img = $("<img class='Media_galleryView_lightbox_img'>")
						.attr('src', tool._lightboxObjectUrl)
						.attr('draggable', false);
					$content.empty().append($img);
				}
			);
		}
	});

})(Q, Q.jQuery);
