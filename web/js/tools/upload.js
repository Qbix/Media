(function (Q, $) {
	/**
	 * Media Tools
	 * @module Media-tools
	 * @main
	 */

	/**
	 * Unified upload entry point: one drop zone/file-picker that accepts
	 * either a video or one-or-more photos, detects which kind was
	 * selected, and hands off to the existing Media/videoUpload or
	 * Media/galleryUpload tool -- unchanged -- with the file(s) already in
	 * hand, so each one skips straight past its own first-interaction step.
	 *
	 * Deliberately doesn't duplicate any encryption/upload/publish logic:
	 * this tool's only job is the single zone + MIME-sniff + dispatch;
	 * everything after that is the same Media/videoUpload /
	 * Media/galleryUpload / Media/episodeForm / Media/galleryForm code
	 * already used by Media/dropVideo and Media/dropGallery.
	 *
	 * @class Media upload
	 * @constructor
	 * @param {Object} [options]
	 *   @param {String} [options.jetUrl] Safecloud Jet server URL, passed through.
	 *   @param {String} [options.actionVideo='Media/dropVideo']
	 *   @param {String} [options.actionAudio='Media/dropAudio']
	 *   @param {String} [options.actionGallery='Media/dropGallery']
	 *   @param {Q.Event} [options.onSaved] Fires with (err, stream) after either flow's publish POST completes.
	 *   @param {Q.Event} [options.onError]
	 */
	Q.Tool.define("Media/upload", function (options) {
		var tool = this;
		tool.refresh();
	},

	{
		jetUrl: null,
		actionVideo: "Media/dropVideo",
		actionAudio: "Media/dropAudio",
		actionGallery: "Media/dropGallery",
		onSaved: new Q.Event(),
		onError: new Q.Event(function (err) {
			console.warn("Media/upload error:", err && err.message || err);
		})
	},

	{
		/**
		 * The one drop zone/file-picker, before anything has been chosen.
		 * @method refresh
		 */
		refresh: function () {
			var tool = this;
			var text = tool.text.upload || {};
			var $te = $(tool.element).empty()
				.removeClass("Media_upload_video Media_upload_gallery")
				.addClass("Media_upload_tool");

			$(
				"<div class='Media_upload_zone'>" +
					"<div class='Media_upload_icon'>&#x2B21;</div>" +
					"<div class='Media_upload_label'>" +
						(text.DropLabel || "Drop a video or photos here, or click to pick") +
					"</div>" +
					"<div class='Media_upload_sub'>" +
						(text.DropSub || "Encrypted with AES-256-GCM · Stored on Safecloud Drops") +
					"</div>" +
					"<input class='Media_upload_input' type='file' accept='video/*,audio/*,image/*' multiple style='display:none'>" +
				"</div>"
			).appendTo($te);

			tool.addEvents();
		},

		addEvents: function () {
			var tool = this;
			var $te = $(tool.element);

			$te.on(Q.Pointer.fastclick, '.Media_upload_zone', function (e) {
				if ($(e.target).is('input')) { return; }
				$te.find('.Media_upload_input')[0].click();
			});
			$te.on('change', '.Media_upload_input', function () {
				var files = Array.prototype.slice.call(this.files || []);
				this.value = '';
				if (files.length) { tool.handleFiles(files); }
			});
			$te.on('dragover', '.Media_upload_zone', function (e) {
				e.preventDefault();
				$(this).addClass('Media_upload_dragover');
			}).on('dragleave drop', '.Media_upload_zone', function (e) {
				$(this).removeClass('Media_upload_dragover');
			}).on('drop', '.Media_upload_zone', function (e) {
				e.preventDefault();
				var dt = e.originalEvent.dataTransfer;
				var files = Array.prototype.slice.call((dt && dt.files) || []);
				if (files.length) { tool.handleFiles(files); }
			});
		},

		/**
		 * Partitions the dropped/picked files using the same MIME-sniff
		 * idioms already used elsewhere (Safecloud/upload.js,
		 * Media/galleryUpload.js), then dispatches to whichever existing
		 * flow fits. A video, if present, always wins -- one episode per
		 * upload has no UI for more than one file -- then audio, then
		 * everything else selected alongside the winner is reported as
		 * ignored rather than silently dropped. Otherwise every image file
		 * becomes one gallery batch.
		 * @method handleFiles
		 * @param {Array} files
		 */
		handleFiles: function (files) {
			var tool = this;
			var videos = [];
			var audios = [];
			var images = [];
			files.forEach(function (f) {
				if (f.type && f.type.indexOf('video/') === 0) {
					videos.push(f);
				} else if (f.type && f.type.indexOf('audio/') === 0) {
					audios.push(f);
				} else if (/^image\//.test(f.type)) {
					images.push(f);
				}
			});

			if (videos.length) {
				tool._checkFeeThenShow('video', function () {
					tool.showVideo(videos[0], files.length - 1);
				});
			} else if (audios.length) {
				tool._checkFeeThenShow('audio', function () {
					tool.showAudio(audios[0], files.length - 1);
				});
			} else if (images.length) {
				tool._checkFeeThenShow('photo', function () {
					tool.showGallery(images, files.length - images.length);
				});
			} else {
				Q.handle(tool.state.onError, tool, [new Error(
					(tool.text.upload || {}).UnsupportedType
					|| "Please choose a video, audio, or image file."
				)]);
			}
		},

		/**
		 * Gates a dropped file's upload flow behind Media.checkUploadFee() --
		 * blocks with the standard Credits top-up dialog, before any file is
		 * read/uploaded, if Media.uploading.fee is enabled for this kind and
		 * the user's balance is short; calls `show` straight away otherwise.
		 * This is the earliest point in the whole upload flow where Media's
		 * own code runs (before any Safecloud/upload activity even starts),
		 * which is what makes the check meaningful here instead of only at
		 * the later draft-create POST (see Media::checkUploadFeeBalance()
		 * for that server-side safety net).
		 * @method _checkFeeThenShow
		 * @param {String} kind "video" | "audio" | "photo"
		 * @param {Function} show Called once the upload is allowed to proceed.
		 */
		_checkFeeThenShow: function (kind, show) {
			var tool = this;
			Q.Media.checkUploadFee(kind, function (allowed, fee, balance) {
				if (allowed) { return show(); }
				Q.Media.buyMissingCredits(fee.amount - (balance || 0), show, function () {
					Q.handle(tool.state.onError, tool, [new Error(
						(tool.text.upload || {}).NeedMoreCredits
						|| "You need more credits to start this upload."
					)]);
				});
			});
		},

		/**
		 * @method showVideo
		 * @param {File} file
		 * @param {Number} ignoredCount Other files selected alongside this one, if any.
		 */
		showVideo: function (file, ignoredCount) {
			var tool = this;
			var state = tool.state;
			var text = tool.text.upload || {};
			var $te = $(tool.element).empty().addClass("Media_upload_video");

			if (ignoredCount > 0) {
				$("<div class='Media_upload_notice'>").text(
					(text.VideoIgnoredOthers
						|| "Only one video can be uploaded at a time — {{count}} other file(s) were ignored.")
						.interpolate({ count: ignoredCount })
				).appendTo($te);
			}

			$("<div class='Media_upload_flow'>").appendTo($te).tool("Media/videoUpload", {
				jetUrl: state.jetUrl,
				action: state.actionVideo,
				initialFile: file,
				onSaved: state.onSaved,
				onError: state.onError
			}).activate();
		},

		/**
		 * @method showAudio
		 * @param {File} file
		 * @param {Number} ignoredCount Other files selected alongside this one, if any.
		 */
		showAudio: function (file, ignoredCount) {
			var tool = this;
			var state = tool.state;
			var text = tool.text.upload || {};
			var $te = $(tool.element).empty().addClass("Media_upload_audio");

			if (ignoredCount > 0) {
				$("<div class='Media_upload_notice'>").text(
					(text.AudioIgnoredOthers
						|| "Only one audio file can be uploaded at a time — {{count}} other file(s) were ignored.")
						.interpolate({ count: ignoredCount })
				).appendTo($te);
			}

			$("<div class='Media_upload_flow'>").appendTo($te).tool("Media/audioUpload", {
				jetUrl: state.jetUrl,
				action: state.actionAudio,
				initialFile: file,
				onSaved: state.onSaved,
				onError: state.onError
			}).activate();
		},

		/**
		 * @method showGallery
		 * @param {Array} files
		 * @param {Number} ignoredCount Non-image files selected alongside these, if any.
		 */
		showGallery: function (files, ignoredCount) {
			var tool = this;
			var state = tool.state;
			var text = tool.text.upload || {};
			var $te = $(tool.element).empty().addClass("Media_upload_gallery");

			if (ignoredCount > 0) {
				$("<div class='Media_upload_notice'>").text(
					(text.FilesIgnoredUnsupported || "{{count}} unsupported file(s) were ignored.")
						.interpolate({ count: ignoredCount })
				).appendTo($te);
			}

			$("<div class='Media_upload_flow'>").appendTo($te).tool("Media/galleryUpload", {
				jetUrl: state.jetUrl,
				action: state.actionGallery,
				initialFiles: files,
				onSaved: state.onSaved,
				onError: state.onError
			}).activate();
		}
	});

})(Q, Q.jQuery);
