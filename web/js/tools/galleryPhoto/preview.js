(function (Q, $, window, undefined) {

/**
 * @module Media-tools
 */

/**
 * Renders one photo inside a Media/galleryPhoto/album -- the owner-only
 * editor view. Structurally modeled on Streams/image/preview.js, with two
 * differences: (1) the VIEW side shows a small "teaser" toggle (this photo
 * is always freely viewable vs. locked behind payment), and (2) the
 * COMPOSER side deliberately does NOT use the generic Q/imagepicker
 * plugin or Q.Streams.create() the way Streams/image/preview.js's own
 * composer does -- a photo's Media/galleryPhoto stream only gets created
 * SERVER-SIDE, atomically, once its manifest/rootKey already exist (see
 * Media/dropGallery/post.php's _Media_dropGallery_createPhoto()), so this
 * composer instead: picks a file with its own plain <input>, builds a
 * plain/unencrypted preview thumbnail client-side via <canvas> (clear if
 * the owner checked "free preview", deliberately blurred otherwise --
 * decision: non-teaser is the default disclosure state), calls
 * Q.Safecloud.Client.store() directly (the same generic primitive
 * Safecloud/upload.js itself calls, bypassing that tool's own video-frame-
 * grab-shaped onStore contract), then hands the result up to whichever
 * embedder actually knows the gallery's streamName and POSTs it (see
 * Media/galleryPhoto/album.js's "onPhotoStored" passthrough and
 * Media/galleryUpload.js's own photoStored()). Once that POST succeeds,
 * the embedder re-fetches the album's related-stream list -- this
 * composer element itself never transitions into "created" the way
 * Streams/image/preview.js's does; it just stays available for the next photo.
 * @class Media galleryPhoto preview
 * @constructor
 */
Q.Tool.define("Media/galleryPhoto/preview", "Streams/preview", function (options, preview) {
	var tool = this;
	var state = tool.state;
	var ps = preview.state;
	tool.preview = preview;

	ps.onRefresh.add(tool.refresh.bind(tool), tool);
	ps.onComposer.add(tool.composer.bind(tool), tool);
},

{
	onInvoke: new Q.Event()
},

{
	refresh: function (stream, onLoad) {
		var tool = this;
		var ps = tool.preview.state;
		var sf = stream.fields;
		var teaser = !!stream.getAttribute('teaser');

		var p = Q.pipe(['icon'], function () {
			Q.handle(onLoad, tool);
		});

		var tpl = (ps.editable !== false && stream.testWriteLevel('suggest')) ? 'edit' : 'view';
		Q.Template.render(
			'Media/galleryPhoto/preview/' + tpl,
			{ teaser: teaser, teaserLabel: tool.text.galleryPhoto && tool.text.galleryPhoto.TeaserBadge || 'Teaser' },
			function (err, html) {
				if (err) return;
				Q.replace(tool.element, html);
				Q.activate(tool, function () {
					var $img = tool.$('img.Media_galleryPhoto_preview_icon');
					tool.preview.icon($img[0], p.fill('icon'));
				});

				if (tpl === 'edit') {
					tool.$('.Media_galleryPhoto_teaserToggle').on(Q.Pointer.fastclick, function () {
						var next = !teaser;
						Q.req('Media/dropGallery', ['teaser'], function (err2, response) {
							var msg = Q.firstErrorMessage(err2, response && response.errors);
							if (msg) { return; }
							Q.Streams.Stream.refresh(sf.publisherId, sf.name, null, { messages: true });
						}, {
							method: 'post',
							fields: {
								photoStreamName: sf.name,
								publisherId: sf.publisherId,
								teaser: next ? '1' : ''
							}
						});
					});

					// Replace the stream's own icon (blurred-unless-teaser --
					// it has to stay that way, since it's also what a
					// non-paying viewer's locked thumbnail uses) with the
					// real decrypted photo, for the OWNER only, while
					// they're editing. Mirrors Media/galleryView.js's own
					// openLightbox() decrypt call exactly, just swapping an
					// <img> src in place instead of opening a dialog. Looks
					// up the <img> itself (rather than closing over the one
					// from the Q.activate callback above) since that runs in
					// its own callback scope.
					tool._loadOwnerPreview(sf);
				}

				$(tool.element).off([Q.Pointer.fastclick, '.Media_galleryPhoto_preview'])
				.on([Q.Pointer.fastclick, '.Media_galleryPhoto_preview'], function (e) {
					if ($(e.target).closest('.Media_galleryPhoto_teaserToggle').length) { return; }
					Q.handle(tool.state.onInvoke, tool, [stream]);
				});
			}
		);
	},

	/**
	 * Fetches this photo's {manifest, rootKey} (server checks the
	 * requester actually has edit access to it -- see
	 * Media/dropGallery/post.php's "photoKey" slot) and decrypts it
	 * client-side, same Q.Safecloud.Client.fetch() call
	 * Media/galleryView.js's own openLightbox() makes, then swaps the
	 * tile's <img> from the (possibly blurred) stream icon to the real
	 * photo. Never throws outward -- on any failure the tile is left
	 * showing the icon it already had, same honesty as the lightbox's
	 * own error handling.
	 * @method _loadOwnerPreview
	 * @param {Object} sf The stream's fields (publisherId, name)
	 */
	_loadOwnerPreview: function (sf) {
		var tool = this;
		Q.req('Media/dropGallery', ['photoKey'], function (err, response) {
			var msg = Q.firstErrorMessage(err, response && response.errors);
			var photoKey = Q.getObject(['slots', 'photoKey'], response);
			if (msg || !photoKey || !photoKey.manifest || !photoKey.rootKey) {
				return;
			}
			Q.Safecloud.Client.fetch(photoKey.manifest, { rootKey: photoKey.rootKey },
				{ start: 0, end: photoKey.manifest.chunkCount },
				function (err2, blob) {
					if (err2) { return; }
					var $img = tool.$('img.Media_galleryPhoto_preview_icon');
					if (!$img.length) { return; }
					if (tool._ownerPreviewUrl) {
						URL.revokeObjectURL(tool._ownerPreviewUrl);
					}
					tool._ownerPreviewUrl = URL.createObjectURL(blob);
					$img.attr('src', tool._ownerPreviewUrl);
				}
			);
		}, {
			method: 'post',
			quiet: true,
			fields: {
				photoStreamName: sf.name,
				publisherId: sf.publisherId
			}
		});
	},

	composer: function () {
		var tool = this;
		var ps = tool.preview.state;
		var creatable = ps.creatable || {};

		Q.Template.render('Media/galleryPhoto/preview/composer', {
			addLabel: creatable.title || (tool.text.galleryPhoto && tool.text.galleryPhoto.NewPhoto) || 'Add photo',
			teaserLabel: (tool.text.galleryPhoto && tool.text.galleryPhoto.MarkTeaser) || 'Free preview photo'
		}, function (err, html) {
			if (err) return;
			Q.replace(tool.element, html);
			Q.activate(tool, function () {
				tool._wireComposer(creatable);
			});
		});

		var $container = tool.$('.Streams_preview_container');
		$container.off([Q.Pointer.fastclick, '.Streams_image_preview']);
		$container.off([Q.Pointer.fastclick, '.Streams_preview']);
		return false;
	},

	_wireComposer: function (creatable) {
		var tool = this;
		var $te = $(tool.element);
		var $input = tool.$('.Media_galleryPhoto_fileInput');
		var $teaserCheckbox = tool.$('.Media_galleryPhoto_composerTeaser');

		$te.on(Q.Pointer.fastclick, '.Media_galleryPhoto_composerZone', function (e) {
			if ($(e.target).is('input[type=checkbox]') || $(e.target).closest('label.Media_galleryPhoto_teaserLabel').length) {
				return;
			}
			$input[0].click();
		});

		$input.on('change', function () {
			var file = this.files && this.files[0];
			this.value = '';
			if (file) { tool._storeFile(file, $teaserCheckbox.prop('checked'), creatable); }
		});
	},

	_storeFile: function (file, teaser, creatable) {
		var tool = this;
		var $te = $(tool.element);
		var text = tool.text.galleryPhoto || {};
		$te.addClass('Media_galleryPhoto_uploading');
		tool.setStatus(text.Preparing || 'Preparing…', 'working');

		tool._buildPreview(file, teaser, function (previewDataUrl) {
			tool.setStatus(text.Encrypting || 'Encrypting…', 'working');
			Q.Safecloud.Client.store({
				data: file, name: file.name, type: file.type
			}, {
				chunkSize: 256 * 1024,
				onProgress: function (stored, total) {
					tool.setProgress(Math.round(stored / total * 100));
				}
			}, function (err, result) {
				$te.removeClass('Media_galleryPhoto_uploading');
				if (err) {
					tool.setStatus((text.UploadFailed || 'Upload failed') + ': ' + (err.message || err), 'error');
					return;
				}
				tool.setStatus(text.Uploaded || 'Uploaded', 'ok');
				tool.setProgress(100);
				Q.handle(creatable && creatable.onPhotoStored, tool, [result.manifest, result.rootKey, previewDataUrl, !!teaser]);
			});
		});
	},

	/**
	 * Builds a plain, unencrypted preview data URL from the original File
	 * -- clear if teaser is true, deliberately blurred otherwise (locked
	 * photos never reveal their real content via the thumbnail). Never
	 * throws -- calls back with null on any failure.
	 * @method _buildPreview
	 */
	_buildPreview: function (file, teaser, callback) {
		var objectUrl;
		var img = new Image();

		function finish(dataUrl) {
			if (objectUrl) { URL.revokeObjectURL(objectUrl); }
			callback(dataUrl || null);
		}

		try {
			objectUrl = URL.createObjectURL(file);
		} catch (e) {
			return finish(null);
		}

		img.onerror = function () { finish(null); };
		img.onload = function () {
			try {
				var maxSide = 800;
				var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
				var canvas = document.createElement('canvas');
				canvas.width = Math.max(1, Math.round(img.width * scale));
				canvas.height = Math.max(1, Math.round(img.height * scale));
				var ctx = canvas.getContext('2d');
				if (teaser) {
					ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
				} else if ('filter' in ctx) {
					ctx.filter = 'blur(18px)';
					ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
				} else {
					// Cheap fallback blur for browsers without ctx.filter:
					// downscale hard, then stretch back up.
					var small = document.createElement('canvas');
					small.width = Math.max(1, Math.round(canvas.width / 16));
					small.height = Math.max(1, Math.round(canvas.height / 16));
					small.getContext('2d').drawImage(img, 0, 0, small.width, small.height);
					ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
				}
				finish(canvas.toDataURL('image/jpeg', 0.82));
			} catch (e) {
				finish(null);
			}
		};
		img.src = objectUrl;
	},

	setStatus: function (msg, cls) {
		this.$('.Media_galleryPhoto_status').text(msg || '').removeClass('working ok error').addClass(cls || '');
	},

	setProgress: function (pct) {
		pct = Math.min(Math.max(Math.round(pct), 0), 100);
		this.$('.Media_galleryPhoto_progress_fill').css('width', pct + '%');
	}
}

);

Q.Template.set('Media/galleryPhoto/preview/view',
	'<div class="Streams_preview_container Media_galleryPhoto_preview Q_clearfix">'
	+ '<img alt="" class="Media_galleryPhoto_preview_icon">'
	+ '{{#if teaser}}<span class="Media_galleryPhoto_badge">{{teaserLabel}}</span>{{/if}}'
	+ '</div>'
);

Q.Template.set('Media/galleryPhoto/preview/edit',
	'<div class="Streams_preview_container Media_galleryPhoto_preview Q_clearfix">'
	+ '<img alt="" class="Media_galleryPhoto_preview_icon Q_no_lazyload">'
	+ '{{#if teaser}}<span class="Media_galleryPhoto_badge">{{teaserLabel}}</span>{{/if}}'
	+ '<label class="Media_galleryPhoto_teaserToggle">'
	+ '<input type="checkbox" {{#if teaser}}checked{{/if}}>'
	+ '<span>{{teaserLabel}}</span>'
	+ '</label>'
	+ '</div>'
);

Q.Template.set('Media/galleryPhoto/preview/composer',
	'<div class="Streams_preview_container Media_galleryPhoto_composer Q_clearfix">'
	+ '<div class="Media_galleryPhoto_composerZone">'
	+ '<div class="Media_galleryPhoto_composerIcon">+</div>'
	+ '<div class="Media_galleryPhoto_composerLabel">{{addLabel}}</div>'
	+ '<input class="Media_galleryPhoto_fileInput" type="file" accept="image/*" style="display:none">'
	+ '</div>'
	+ '<label class="Media_galleryPhoto_teaserLabel">'
	+ '<input type="checkbox" class="Media_galleryPhoto_composerTeaser">'
	+ '<span>{{teaserLabel}}</span>'
	+ '</label>'
	+ '<div class="Media_galleryPhoto_progress"><div class="Media_galleryPhoto_progress_fill"></div></div>'
	+ '<div class="Media_galleryPhoto_status"></div>'
	+ '</div>'
);

})(Q, Q.jQuery, window);
