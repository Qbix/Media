(function (Q, $) {
	/**
	 * Media Tools
	 * @module Media-tools
	 * @main
	 */

	/**
	 * Upload a photo gallery to Safecloud encrypted storage -- one
	 * independent Safecloud upload per photo -- then collect title/
	 * description/categories/price and manage the album via
	 * Media/galleryForm + Media/galleryPhoto/album.
	 *
	 * Unlike Media/videoUpload's two-step flow (one file, then the form),
	 * a gallery's defining interaction is managing SEVERAL photos at once,
	 * so this tool renders the cover picker, the photo album editor, and
	 * the details form together, in one view, as soon as a gallery exists
	 * to attach them to. The very first photo is a special case (see
	 * photoStored() below): nothing server-side exists yet to relate a
	 * photo into, so a small standalone "upload your first photo" zone is
	 * shown until that first upload's resulting POST creates the draft
	 * gallery AND its first photo together, in one call -- after that,
	 * every further photo goes through the normal
	 * Media/galleryPhoto/album composer.
	 *
	 * Also serves Media/galleryEdit (pass options.streamName for an
	 * already-published gallery): the bootstrap step is skipped entirely
	 * since the gallery (and its album) already exist.
	 *
	 * @class Media galleryUpload
	 * @constructor
	 * @param {Object} [options]
	 *   @param {String} [options.jetUrl] Safecloud Jet server URL
	 *   @param {String} [options.action='Media/dropGallery'] Q.req endpoint
	 *     for every create/add-photo/publish/delete call -- see
	 *     Media/dropGallery/post.php.
	 *   @param {String} [options.publisherId] Defaults to the logged-in user.
	 *   @param {String} [options.streamName] Pass for Media/galleryEdit --
	 *     an already-published gallery's stream name. Leave null for a
	 *     fresh upload.
	 *   @param {Array} [options.initialFiles] Skip the bootstrap zone's own
	 *     click/drop step and immediately queue these files -- used by
	 *     Media/upload, whose unified drop zone has already picked out
	 *     these photos before this tool is even created.
	 *   @param {String} [options.title]
	 *   @param {String} [options.content]
	 *   @param {Array} [options.categories]
	 *   @param {String} [options.visibility]
	 *   @param {Number} [options.priceGallery]
	 *   @param {String} [options.coverUrl] Existing cover photo <img> src (edit only)
	 *   @param {String} [options.onSiteUrl] Existing gallery's own page link (edit only)
	 *   @param {String} [options.posterUrl] Placeholder cover shown before one is chosen
	 *   @param {Q.Event} [options.onSaved]
	 *   @param {Q.Event} [options.onError]
	 */
	Q.Tool.define("Media/galleryUpload", function (options) {
		var tool = this;
		tool.refresh();
	},

	{
		jetUrl: null,
		action: "Media/dropGallery",
		publisherId: null,
		streamName: null,
		initialFiles: null,
		title: '',
		content: '',
		categories: [],
		visibility: 'public',
		priceGallery: 0,
		coverUrl: null,
		onSiteUrl: null,
		posterUrl: "{{Media}}/img/icons/Media/episode/400.png",
		onSaved: new Q.Event(),
		onError: new Q.Event(function (err) {
			console.warn("Media/galleryUpload error:", err && err.message || err);
		})
	},

	{
		refresh: function () {
			var tool = this;
			var state = tool.state;

			tool.publisherId = state.publisherId || Q.Users.loggedInUserId();
			tool.pendingCoverDataUrl = null;

			if (state.streamName) {
				tool.draftStream = { publisherId: tool.publisherId, name: state.streamName };
				tool.renderFull();
			} else {
				tool.draftStream = null;
				tool.renderBootstrap();
			}
		},

		/**
		 * Shown before any photo has been uploaded -- nothing server-side
		 * exists yet for an album editor to attach to.
		 * @method renderBootstrap
		 */
		renderBootstrap: function () {
			var tool = this;
			var state = tool.state;
			var text = tool.text.galleryUpload || {};
			var $te = $(tool.element).empty().addClass("Media_galleryUpload_tool")
				.removeClass("Media_galleryUpload_full").addClass("Media_galleryUpload_bootstrap");

			// .Media_galleryUpload_tool itself is `display:flex` (a row, by
			// default) so it can center a single child -- see renderFull()'s
			// own single .Media_galleryUpload_full child, and videoUpload's
			// own single .Safecloud_upload_tool child. Appending the drop
			// zone, progress bar and status line here as three SEPARATE
			// top-level children instead laid them out side by side in that
			// same row, not stacked -- confirmed live: the progress bar
			// rendered beside the drop zone, not below it. Wrapping them in
			// one plain (non-flex) div restores normal top-to-bottom block
			// stacking inside that single flex item.
			$(
				"<div class='Media_galleryUpload_bootstrapInner'>" +
					"<div class='Media_galleryUpload_firstZone'>" +
						"<div class='Media_galleryUpload_firstIcon'>&#x2B21;</div>" +
						"<div class='Media_galleryUpload_firstLabel'>" +
							(text.AddFirstPhoto || "Upload your first photo to begin") +
						"</div>" +
						"<input class='Media_galleryUpload_firstInput' type='file' accept='image/*' multiple style='display:none'>" +
					"</div>" +
					"<div class='Media_galleryUpload_progress'><div class='Media_galleryUpload_progress_fill'></div></div>" +
					"<div class='Media_galleryUpload_status'></div>" +
				"</div>"
			).appendTo($te);

			// Delegated binding on $te itself -- NOT `$(selector, $zone)`,
			// which only matches DESCENDANTS of $zone: since the zone div
			// was itself one of several top-level siblings in the HTML
			// string just appended (not a descendant of anything), that
			// selector matched zero elements and silently bound the click
			// handler to nothing. Confirmed live: clicking/dropping on the
			// zone did nothing at all. Delegation also covers drag-and-drop,
			// which the previous version never wired up either (mirrors
			// Safecloud/upload.js's own addEvents()).
			$te.on(Q.Pointer.fastclick, '.Media_galleryUpload_firstZone', function (e) {
				if ($(e.target).is('input')) { return; }
				$te.find('.Media_galleryUpload_firstInput')[0].click();
			});
			$te.on('change', '.Media_galleryUpload_firstInput', function () {
				var files = Array.prototype.slice.call(this.files || []);
				this.value = '';
				if (files.length) { tool._queueFiles(files); }
			});
			$te.on('dragover', '.Media_galleryUpload_firstZone', function (e) {
				e.preventDefault();
				$(this).addClass('Media_galleryUpload_dragover');
			}).on('dragleave drop', '.Media_galleryUpload_firstZone', function (e) {
				$(this).removeClass('Media_galleryUpload_dragover');
			}).on('drop', '.Media_galleryUpload_firstZone', function (e) {
				e.preventDefault();
				var dt = e.originalEvent.dataTransfer;
				var files = Array.prototype.slice.call((dt && dt.files) || [])
					.filter(function (f) { return /^image\//.test(f.type); });
				if (files.length) { tool._queueFiles(files); }
			});

			// Media/upload's unified drop zone already picked out these
			// exact photos before this tool was created -- queue them
			// immediately and hide the now-redundant "upload your first
			// photo" zone (nothing left for the uploader to click/drop on).
			if (state.initialFiles && state.initialFiles.length) {
				$te.find('.Media_galleryUpload_firstZone').hide();
				tool._queueFiles(state.initialFiles);
			}
		},

		/**
		 * Uploads one or more photos, one at a time -- the FIRST one always
		 * goes through the "create gallery + first photo" branch (nothing
		 * server-side exists yet to relate the rest into); every subsequent
		 * one goes through the normal "add photo" branch, which requires
		 * tool.draftStream to already be set by the previous one's response
		 * -- hence strictly sequential, not parallel. Lets dropping/picking
		 * several files at once on the bootstrap zone actually upload all
		 * of them, not just the first (confirmed live: previously only
		 * files[0] was ever read).
		 * @method _queueFiles
		 */
		_queueFiles: function (files) {
			var tool = this;
			var total = files.length;
			var index = 0;
			// Reveals .Media_galleryUpload_progress, hidden by default (see
			// galleryUpload.css) -- only relevant for the very first file,
			// since a successful first upload replaces this whole view via
			// renderFull() anyway; left set afterward is harmless (nothing
			// here to show it on once that happens).
			$(tool.element).find('.Media_galleryUpload_bootstrapInner').addClass('Media_galleryUpload_uploading');
			function next() {
				if (index >= files.length) { return; }
				var n = ++index;
				tool._storeFile(files[n - 1], false, next, total > 1 ? { index: n, total: total } : null);
			}
			next();
		},

		/**
		 * Builds a preview via <canvas> -- clear if teaser, deliberately
		 * blurred otherwise (locked photos never reveal their real content
		 * via the thumbnail, which this upload path also uses as the
		 * stream's actual icon) -- same logic as
		 * Media/galleryPhoto/preview.js's own _buildPreview -- duplicated
		 * rather than shared, since each file stays small and independently
		 * readable this way. Shared by every file _queueFiles() processes.
		 * An earlier version of this method never blurred at all (reasoning
		 * at the time: "the very first photo has no teaser checkbox yet" --
		 * but unchecked/no-checkbox-yet is exactly the non-teaser, LOCKED
		 * case, which must default to blurred, not clear). Confirmed live:
		 * every gallery's first photo -- and, after _queueFiles() started
		 * letting several files upload from the bootstrap zone at once,
		 * every one of them -- was fully visible to non-paying viewers on
		 * the published gallery page regardless of its teaser flag.
		 * @method _storeFile
		 * @param {File} file
		 * @param {Boolean} teaser
		 * @param {Function} [callback] Called once this file's whole round
		 *   trip (store + POST) has settled, success or failure, so
		 *   _queueFiles() can chain to the next one.
		 * @param {Object} [progressInfo] {index, total} -- prefixes the
		 *   status line when uploading more than one file at once.
		 */
		_storeFile: function (file, teaser, callback, progressInfo) {
			var tool = this;
			var text = tool.text.galleryUpload || {};
			var objectUrl;
			var img = new Image();
			var prefix = progressInfo ? (progressInfo.index + '/' + progressInfo.total + ': ') : '';

			function setStatus(msg, cls) {
				tool._queueStatus(msg, cls);
			}
			function setProgress(pct) {
				pct = Math.min(Math.max(Math.round(pct), 0), 100);
				$(tool.element).find('.Media_galleryUpload_progress_fill').css('width', pct + '%');
			}
			function finishPreview(dataUrl) {
				if (objectUrl) { URL.revokeObjectURL(objectUrl); }
				store(dataUrl || null);
			}

			setStatus(prefix + (text.Preparing || 'Preparing…'), 'working');
			try {
				objectUrl = URL.createObjectURL(file);
			} catch (e) {
				return finishPreview(null);
			}
			img.onerror = function () { finishPreview(null); };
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
					finishPreview(canvas.toDataURL('image/jpeg', 0.82));
				} catch (e) {
					finishPreview(null);
				}
			};
			img.src = objectUrl;

			function store(previewDataUrl) {
				setStatus(prefix + (text.Encrypting || 'Encrypting…'), 'working');
				Q.Safecloud.Client.store({
					data: file, name: file.name, type: file.type
				}, {
					chunkSize: 256 * 1024,
					onProgress: function (stored, total) {
						setProgress(Math.round(stored / total * 100));
					}
				}, function (err, result) {
					if (err) {
						setStatus(prefix + (text.UploadFailed || 'Upload failed') + ': ' + (err.message || err), 'error');
						Q.handle(tool.state.onError, tool, [err]);
						return callback && callback();
					}
					setStatus(prefix + (text.Uploaded || 'Uploaded'), 'ok');
					setProgress(100);
					tool.photoStored(result.manifest, result.rootKey, previewDataUrl, teaser, callback);
				});
			}
		},

		/**
		 * Shows upload status in the bootstrap zone's own status line while
		 * it's still visible (the first file in a queued batch); once the
		 * view has transitioned to "full" (renderFull(), triggered by that
		 * first file's own response), falls back to the small status strip
		 * above the album, for any further queued files.
		 * @method _queueStatus
		 */
		_queueStatus: function (msg, cls) {
			var $te = $(this.element);
			var $status = $te.find('.Media_galleryUpload_status');
			if (!$status.length) {
				$status = $te.find('.Media_galleryUpload_queueStatus');
			}
			$status.text(msg || '').removeClass('working ok error').addClass(cls || '');
		},

		/**
		 * Called for EVERY photo -- the first one (from renderBootstrap's
		 * standalone zone) and every subsequent one (from
		 * Media/galleryPhoto/album's composer, via its onPhotoStored
		 * passthrough). Posts to Media/dropGallery: creates the draft
		 * gallery + this photo together if none exists yet, otherwise just
		 * adds this photo to the existing gallery.
		 * @method photoStored
		 * @param {Function} [callback] Called once the request settles,
		 *   success or failure -- lets _queueFiles() chain to the next file.
		 */
		photoStored: function (manifest, rootKey, previewDataUrl, teaser, callback) {
			var tool = this;
			var state = tool.state;
			if (!state.action) { return callback && callback(); }

			var fields = {
				publisherId: tool.publisherId,
				manifest: JSON.stringify(manifest),
				rootKey: rootKey,
				previewThumbnail: previewDataUrl || "",
				teaser: teaser ? "1" : ""
			};
			var isFirst = !tool.draftStream;
			if (isFirst) {
				fields.title = (tool.text.galleryUpload || {}).DefaultTitle || "";
				if (tool.pendingCoverDataUrl) {
					fields.coverPhoto = tool.pendingCoverDataUrl;
				}
			} else {
				fields.streamName = tool.draftStream.name;
			}

			(function postPhoto() {
				Q.req(state.action, ["result", "stream", "photo"], function (err, response) {
					var msg = Q.firstErrorMessage(err, response && response.errors);
					if (msg) {
						Q.handle(state.onError, tool, [new Error(msg)]);
						return callback && callback();
					}
					// Only the first (gallery-create) call can ever get this
					// -- see Media::checkUploadFeeBalance()'s safety-net
					// check in dropGallery/post.php's create-draft branch;
					// the primary gate is Media.checkUploadFee() in
					// Media/upload.js's handleFiles(), before any photo was
					// even read. Retrying this exact call after topping up
					// is safe -- the photo's already-uploaded manifest/
					// rootKey are still in `fields`.
					if (Q.getObject(["slots", "result"], response) === "needPayment") {
						var needCredits = Q.getObject(["slots", "needCredits"], response) || {};
						Q.Media.buyMissingCredits(needCredits.amount, postPhoto, function () {
							callback && callback();
						});
						return;
					}
					var stream = Q.getObject(["slots", "stream"], response);
					if (!stream) { return callback && callback(); }
					tool.draftStream = stream;
					if (isFirst) {
						tool.pendingCoverDataUrl = null;
						tool.renderFull();
					} else if (tool.albumTool) {
						tool.albumTool.refresh();
					}
					if (callback) { callback(); }
				}, {
					method: "post",
					fields: fields
				});
			})();
		},

		/**
		 * Shown once a gallery exists to attach to (immediately, for
		 * Media/galleryEdit; right after the first photo's POST succeeds,
		 * for a fresh upload). Renders the photo album editor and the
		 * details form (which owns the ONE cover-photo picker -- see its
		 * own onChangeCover doc comment) together. Does not render its own
		 * separate cover picker: an earlier version did, duplicating
		 * Media/galleryForm's own cover column (same image, same "click to
		 * change" affordance, shown twice) -- confirmed live. The hidden
		 * file input below is the only thing this tool still owns for that;
		 * Media/galleryForm's cover image is what the owner actually sees
		 * and clicks.
		 * @method renderFull
		 */
		renderFull: function () {
			var tool = this;
			var state = tool.state;
			var $te = $(tool.element).empty().addClass("Media_galleryUpload_tool")
				.removeClass("Media_galleryUpload_bootstrap").addClass("Media_galleryUpload_full");

			var coverUrl = state.coverUrl || Q.url(state.posterUrl);
			var $coverInput = $("<input type='file' accept='image/*' style='display:none'>").appendTo($te);
			$coverInput.on('change', function () {
				var file = this.files && this.files[0];
				this.value = '';
				if (file) { tool._pickCover(file); }
			});

			$("<div class='Media_galleryUpload_queueStatus'></div>").appendTo($te);

			var $album = $("<div class='Media_galleryUpload_album'>").appendTo($te);
			$album.tool("Media/galleryPhoto/album", {
				publisherId: tool.draftStream.publisherId,
				streamName: tool.draftStream.name,
				onPhotoStored: tool.photoStored.bind(tool)
			}).activate(function () {
				tool.albumTool = this;
			});

			var $form = $("<div class='Media_galleryUpload_form'>").appendTo($te);
			$form.tool("Media/galleryForm", {
				title: state.title,
				content: state.content,
				categories: state.categories,
				visibility: state.visibility,
				priceGallery: state.priceGallery,
				coverUrl: coverUrl,
				onSiteUrl: state.onSiteUrl || tool.draftStream.url,
				saveLabel: (tool.text.galleryUpload || {}).Publish || "Save",
				onSave: function (fields) {
					tool.publish(fields);
				},
				onDelete: function () {
					tool.deleteGallery();
				},
				onChangeCover: function () {
					$coverInput[0].click();
				}
			}).activate(function () {
				tool.formTool = this;
			});
		},

		_pickCover: function (file) {
			var tool = this;
			var objectUrl;
			var img = new Image();
			try {
				objectUrl = URL.createObjectURL(file);
			} catch (e) { return; }
			img.onerror = function () { URL.revokeObjectURL(objectUrl); };
			img.onload = function () {
				try {
					var maxSide = 1200;
					var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
					var canvas = document.createElement('canvas');
					canvas.width = Math.max(1, Math.round(img.width * scale));
					canvas.height = Math.max(1, Math.round(img.height * scale));
					canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
					var dataUrl = canvas.toDataURL('image/jpeg', 0.88);
					tool.pendingCoverDataUrl = dataUrl;
					if (tool.formTool) { tool.formTool.setCoverUrl(dataUrl); }
				} catch (e) {}
				URL.revokeObjectURL(objectUrl);
			};
			img.src = objectUrl;
		},

		/**
		 * Publishes the draft/edited gallery with the final details from
		 * Media/galleryForm, then shows a confirmation dialog.
		 * @method publish
		 * @param {Object} fields From Media/galleryForm's onSave.
		 */
		publish: function (fields) {
			var tool = this;
			var state = tool.state;

			if (!state.action || !tool.draftStream) {
				tool.formTool.showError(
					(tool.text.galleryUpload || {}).NotReady
					|| "Still preparing your upload — please wait a moment and try again."
				);
				return;
			}

			var postFields = {
				streamName: tool.draftStream.name,
				publisherId: tool.draftStream.publisherId,
				title: fields.title,
				content: fields.content,
				categories: JSON.stringify(fields.categories),
				visibility: fields.visibility,
				priceGallery: fields.priceGallery,
				publish: "1"
			};
			if (tool.pendingCoverDataUrl) {
				postFields.coverPhoto = tool.pendingCoverDataUrl;
			}

			Q.req(state.action, ["result", "stream"], function (err, response) {
				var msg = Q.firstErrorMessage(err, response && response.errors);
				if (msg) {
					tool.formTool.showError(msg);
					Q.handle(state.onError, tool, [new Error(msg)]);
					return;
				}
				// See Media/videoUpload.js's own publish()'s identical
				// needPayment handling.
				if (Q.getObject(["slots", "result"], response) === "needPayment") {
					var needCredits = Q.getObject(["slots", "needCredits"], response) || {};
					Q.Media.buyMissingCredits(needCredits.amount, function () {
						tool.publish(fields);
					}, function () {
						tool.formTool.setSaving(false);
					});
					return;
				}
				var stream = Q.getObject(["slots", "stream"], response);
				tool.formTool.setSaving(false);
				tool.pendingCoverDataUrl = null;
				Q.handle(state.onSaved, tool, [null, stream]);
				tool.showPublishedDialog(stream);
			}, {
				method: "post",
				fields: postFields
			});
		},

		/**
		 * Discards the draft gallery created in photoStored() -- lets the
		 * uploader abandon an in-progress gallery before ever clicking
		 * Save, or an already-published one from Media/galleryEdit.
		 * @method deleteGallery
		 */
		deleteGallery: function () {
			var tool = this;
			if (!tool.draftStream) {
				location.href = Q.url('Media/dropGallery');
				return;
			}
			Q.req(tool.state.action, ["deleteGallery"], function (err, response) {
				var msg = Q.firstErrorMessage(err, response && response.errors);
				if (msg) {
					if (tool.formTool) { tool.formTool.showError(msg); }
					return;
				}
				location.href = Q.url('Media/dropGallery');
			}, {
				method: "post",
				fields: {
					streamName: tool.draftStream.name,
					publisherId: tool.draftStream.publisherId
				}
			});
		},

		/**
		 * Mirrors Media/videoUpload.js's own showPublishedDialog() --
		 * same preview/title/date/share-link shape, minus the two things
		 * that are irreducibly video-specific (a duration badge, and the
		 * standalone-player link a gallery has no equivalent of).
		 * @method showPublishedDialog
		 * @param {Object} stream The published gallery's exported stream fields
		 */
		showPublishedDialog: function (stream) {
			var tool = this;
			var text = tool.text.galleryUpload || {};
			var posterUrl = stream.icon
				? Q.Streams.iconUrl(stream.icon, 400)
				: Q.url(tool.state.posterUrl);
			var publishedOn = new Date().toLocaleDateString();

			var $content = $(
				"<div class='Media_galleryUpload_published'>" +
					"<div class='Media_galleryUpload_publishedSummary'>" +
						"<div class='Media_galleryUpload_publishedThumb'>" +
							"<img alt=''/>" +
						"</div>" +
						"<div class='Media_galleryUpload_publishedInfo'>" +
							"<div class='Media_galleryUpload_publishedTitle'></div>" +
							"<div class='Media_galleryUpload_publishedDate'></div>" +
						"</div>" +
					"</div>" +
					"<div class='Media_galleryUpload_publishedLinks'></div>" +
					"<div class='Media_galleryUpload_publishedFooter'>" +
						"<button class='Q_button Media_galleryUpload_publishedClose'>" +
							(text.Close || "Close") +
						"</button>" +
					"</div>" +
				"</div>"
			);
			$(".Media_galleryUpload_publishedThumb img", $content).attr("src", posterUrl);
			$(".Media_galleryUpload_publishedTitle", $content).text(stream.title || "");
			$(".Media_galleryUpload_publishedDate", $content)
				.text((text.PublishedOn || "Published {{date}}").interpolate({date: publishedOn}));

			function linkRow(labelText, url) {
				if (!url) { return; }
				var $row = $("<div class='Media_galleryUpload_publishedLinkRow'>").appendTo(
					$(".Media_galleryUpload_publishedLinks", $content));
				$("<span class='Media_galleryUpload_publishedLinkLabel'>").text(labelText).appendTo($row);
				var $value = $("<div class='Media_galleryUpload_publishedLinkValue'>").appendTo($row);
				$("<a target='_blank' rel='noopener'>").attr("href", url).text(url).appendTo($value);
				var copyLabel = text.Copy || "Copy";
				var $copy = $("<button type='button' class='Media_galleryUpload_publishedCopy' title='" +
					copyLabel + "'>&#x29C9;</button>").appendTo($value);
				$copy.on(Q.Pointer.fastclick, function () {
					if (!navigator.clipboard) { return; }
					navigator.clipboard.writeText(url).then(function () {
						$copy.addClass("Media_galleryUpload_publishedCopied");
						setTimeout(function () {
							$copy.removeClass("Media_galleryUpload_publishedCopied");
						}, 1500);
					}).catch(function () {});
				});
			}
			linkRow(text.OnSiteLink || "Share link", stream.url || tool.state.onSiteUrl);

			Q.Dialogs.push({
				title: text.PublishedTitle || "Gallery published",
				className: "Media_galleryUpload_publishedDialog",
				content: $content[0],
				removeOnClose: true,
				onActivate: function () {
					$(".Media_galleryUpload_publishedClose", $content).on(Q.Pointer.fastclick, function () {
						Q.Dialogs.pop();
						location.href = stream.url || Q.url('Media/dropGallery');
					});
				}
			});
		}
	});

})(Q, Q.jQuery);
