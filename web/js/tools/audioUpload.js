(function (Q, $) {
	/**
	 * Media Tools
	 * @module Media-tools
	 * @main
	 */

	/**
	 * Upload an audio file to Safecloud encrypted storage, then collect
	 * title/description/categories/price and POST to Media/dropAudio to
	 * turn it into a Media/episodeAudio stream. A structural mirror of
	 * Media/videoUpload — see that tool's own doc comment for the shared
	 * draft-first upload UX rationale, identical here.
	 *
	 * Unlike video, there's no frame to auto-capture for a poster image —
	 * instead, once the draft is created, this tool calls the embedded
	 * Media/episodeForm's enableCoverPicker() so the creator can upload
	 * real cover art directly (same generic icon-upload mechanism
	 * Media/channel's own cover image uses).
	 *
	 * @class Media audioUpload
	 * @constructor
	 * @param {Object} [options]
	 *   @param {String} [options.jetUrl] Safecloud Jet server URL, passed through to Safecloud/upload
	 *   @param {String} [options.action='Media/dropAudio'] Q.req endpoint used for both
	 *     the initial draft-creation POST (no streamName) and the publish-on-Save
	 *     POST (with streamName) — see Media/dropAudio/post.php.
	 *   @param {File} [options.initialFile] Skip this tool's own Safecloud/upload
	 *     drop zone and immediately store this file — used by Media/upload, whose
	 *     unified drop zone has already picked out the file before this tool
	 *     is even created.
	 *   @param {String} [options.posterUrl] Placeholder cover shown until the
	 *     creator picks real cover art via enableCoverPicker().
	 *   @param {Q.Event} [options.onSaved] Fires with (err, stream) after the publish POST completes.
	 *   @param {Q.Event} [options.onError]
	 */
	Q.Tool.define("Media/audioUpload", function (options) {
		var tool = this;
		tool.refresh();
	},

	{
		jetUrl: null,
		action: "Media/dropAudio",
		initialFile: null,
		posterUrl: "{{Media}}/img/icons/Media/episodeAudio/400.png",
		onSaved: new Q.Event(),
		onError: new Q.Event(function (err) {
			console.warn("Media/audioUpload error:", err && err.message || err);
		})
	},

	{
		/**
		 * Step 1 — just the Safecloud/upload drop area.
		 * @method refresh
		 */
		refresh: function () {
			var tool = this;
			var state = tool.state;
			var $te = $(tool.element);

			$te.empty()
				.removeClass("Media_audioUpload_step2")
				.addClass("Media_audioUpload_step1");

			$("<div class='Media_audioUpload_drop'>").appendTo($te)
				.tool("Safecloud/upload", {
					jetUrl: state.jetUrl,
					accept: "audio/*",
					onStore: tool.audioStored.bind(tool),
					onError: function (err) {
						Q.handle(state.onError, tool, [err]);
					}
				}).activate(function () {
					// Media/upload's unified drop zone already picked out
					// this exact file before this tool was created — go
					// straight to encrypting/storing instead of waiting for
					// a click/drop on this tool's own (now redundant) zone.
					if (state.initialFile) {
						this.storeFile(state.initialFile);
					}
				});
		},

		/**
		 * Step 2 — creates the episode as a draft right away, then shows the
		 * shared Media/episodeForm (title/description/categories/price +
		 * share links + cover picker) once the file has finished uploading
		 * and encrypting.
		 * @method audioStored
		 * @param {Object} manifest
		 * @param {String} rootKey
		 * @param {String} [audioThumbnail] Unused for audio — Safecloud/upload's
		 *   captureVideoThumbnail only ever fires for a video track; kept as a
		 *   parameter purely to mirror videoStored's signature.
		 * @param {Number} [audioDuration] Audio length in seconds, if known —
		 *   used with priceStream to derive a per-minute price when both
		 *   payment mechanisms are enabled (see Media.episode.paymentMechanism).
		 */
		audioStored: function (manifest, rootKey, audioThumbnail, audioDuration) {
			var tool = this;
			var state = tool.state;

			tool.manifest = manifest;
			tool.rootKey = rootKey;
			tool.audioDuration = audioDuration || 0;
			tool.draftStream = null;

			var $te = $(tool.element);
			$te.empty()
				.removeClass("Media_audioUpload_step1")
				.addClass("Media_audioUpload_step2");

			var defaultTitle = String(manifest.name || "").replace(/\.[^.\/]+$/, "");
			var posterUrl = Q.url(state.posterUrl);

			var $form = $("<div class='Media_audioUpload_form'>").appendTo($te);
			$form.tool("Media/episodeForm", {
				title: defaultTitle,
				posterUrl: posterUrl,
				videoDuration: tool.audioDuration,
				visibility: 'public',
				saveLabel: (tool.text.audioUpload || {}).Publish || "Save",
				onSave: function (fields) {
					tool.publish(fields);
				},
				onDelete: function () {
					tool.deleteAudio();
				}
			}).activate(function () {
				tool.formTool = this;

				// Standalone player link only needs the manifest/rootKey we
				// already have in memory — no server round trip.
				if (Q.Safecloud && Q.Safecloud.Client && Q.Safecloud.Client.createShareLink) {
					Q.Safecloud.Client.createShareLink(manifest, rootKey, {
						embed: true,
						jetUrl: state.jetUrl
					}).then(function (r) {
						tool.standaloneUrl = r && r.embedUrl;
						tool.formTool.setLinks(tool.onSiteUrl, tool.standaloneUrl);
					}).catch(function () {});
				}

				// Create the draft episode right away so the "share on
				// site" link (and Save itself, which just updates this
				// same stream) both work as soon as possible.
				if (!state.action) {
					return;
				}
				(function createDraft() {
					Q.req(state.action, ["result", "stream"], function (err, response) {
						var msg = Q.firstErrorMessage(err, response && response.errors);
						if (msg) {
							Q.handle(state.onError, tool, [new Error(msg)]);
							return;
						}
						// See Media/videoUpload.js's own identical
						// needPayment race-condition handling here.
						if (Q.getObject(["slots", "result"], response) === "needPayment") {
							var needCredits = Q.getObject(["slots", "needCredits"], response) || {};
							Q.Media.buyMissingCredits(needCredits.amount, createDraft);
							return;
						}
						var stream = Q.getObject(["slots", "stream"], response);
						if (!stream) { return; }
						tool.draftStream = stream;
						tool.onSiteUrl = stream.url;
						tool.formTool.setLinks(tool.onSiteUrl, tool.standaloneUrl);

						// No auto-captured frame exists for audio — let the
						// creator upload real cover art now that the backing
						// draft stream exists (enableCoverPicker needs a real
						// publisherId/streamName to save the icon against).
						if (tool.formTool.enableCoverPicker) {
							tool.formTool.enableCoverPicker(stream.publisherId, stream.name);
						}
					}, {
						method: "post",
						fields: {
							title: defaultTitle,
							manifest: JSON.stringify(manifest),
							rootKey: rootKey,
							audioDuration: tool.audioDuration
						}
					});
				})();
			});
		},

		/**
		 * Publishes the draft episode created in audioStored() with the
		 * final details from Media/episodeForm, then shows a confirmation
		 * dialog with the finished episode's links.
		 * @method publish
		 * @param {Object} fields From Media/episodeForm's onSave — see its docs.
		 */
		publish: function (fields) {
			var tool = this;
			var state = tool.state;

			if (!state.action || !tool.draftStream) {
				tool.formTool.showError(
					(tool.text.audioUpload || {}).NotReady
					|| "Still preparing your upload — please wait a moment and try again."
				);
				return;
			}

			// Only the creator's own browser holds the rootKey needed to
			// compute a teaser capability — same reasoning as
			// Media/videoUpload.js's own publish().
			var teaserPromise = (fields.allowTeaser && Q.Safecloud && Q.Safecloud.Client
				&& Q.Safecloud.Client.createShareLink)
				? Q.Safecloud.Client.createShareLink(tool.manifest, tool.rootKey, { teaser: 15 })
					.then(function (r) { return r && r.capability ? JSON.stringify(r.capability) : ""; })
					.catch(function () { return ""; })
				: Promise.resolve("");

			teaserPromise.then(function (teaserCapabilityJson) {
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
					Q.handle(state.onSaved, tool, [null, stream]);
					tool.showPublishedDialog(stream);
				}, {
					method: "post",
					fields: {
						streamName: tool.draftStream.name,
						publisherId: tool.draftStream.publisherId,
						title: fields.title,
						content: fields.content,
						categories: JSON.stringify(fields.categories),
						visibility: fields.visibility,
						priceStream: fields.priceStream,
						pricePerMinute: fields.pricePerMinute,
						allowPerMinute: fields.allowPerMinute ? "1" : "",
						allowTeaser: fields.allowTeaser ? "1" : "",
						teaserCapability: teaserCapabilityJson,
						allowClips: fields.allowClips ? "1" : "",
						audioDuration: fields.videoDuration
					}
				});
			});
		},

		/**
		 * Discards the draft episode created in audioStored() — lets the
		 * uploader abandon an in-progress upload before ever clicking Save.
		 * @method deleteAudio
		 */
		deleteAudio: function () {
			var tool = this;
			if (!tool.draftStream) {
				location.href = Q.url('clips');
				return;
			}
			// "deleteAudio" is a slot on the SAME Media/dropAudio action
			// this page posts its Save to (see handlers/Media/dropAudio/post.php).
			Q.req(tool.state.action, ["deleteAudio"], function (err, response) {
				var msg = Q.firstErrorMessage(err, response && response.errors);
				if (msg) {
					tool.formTool.showError(msg);
					return;
				}
				location.href = Q.url('clips');
			}, {
				method: "post",
				fields: {
					streamName: tool.draftStream.name,
					publisherId: tool.draftStream.publisherId
				}
			});
		},

		/**
		 * @method showPublishedDialog
		 * @param {Object} stream The published episode's exported stream fields
		 */
		showPublishedDialog: function (stream) {
			var tool = this;
			var text = tool.text.audioUpload || {};
			var posterUrl = stream.icon
				? Q.Streams.iconUrl(stream.icon, 400)
				: Q.url(tool.state.posterUrl);
			var duration = _formatDuration(tool.audioDuration);
			var uploadedOn = new Date().toLocaleDateString();

			var $content = $(
				"<div class='Media_audioUpload_published'>" +
					"<div class='Media_audioUpload_publishedSummary'>" +
						"<div class='Media_audioUpload_publishedThumb'>" +
							"<img alt=''/>" +
							"<span class='Media_audioUpload_publishedDuration'></span>" +
						"</div>" +
						"<div class='Media_audioUpload_publishedInfo'>" +
							"<div class='Media_audioUpload_publishedTitle'></div>" +
							"<div class='Media_audioUpload_publishedDate'></div>" +
						"</div>" +
					"</div>" +
					"<div class='Media_audioUpload_publishedLinks'></div>" +
					"<div class='Media_audioUpload_publishedFooter'>" +
						"<button class='Q_button Media_audioUpload_publishedClose'>" +
							(text.Close || "Close") +
						"</button>" +
					"</div>" +
				"</div>"
			);
			$(".Media_audioUpload_publishedThumb img", $content).attr("src", posterUrl);
			$(".Media_audioUpload_publishedDuration", $content).text(duration);
			$(".Media_audioUpload_publishedTitle", $content).text(stream.title || "");
			$(".Media_audioUpload_publishedDate", $content)
				.text((text.UploadedOn || "Uploaded {{date}}").interpolate({date: uploadedOn}));

			function linkRow(labelText, url) {
				if (!url) { return; }
				var $row = $("<div class='Media_audioUpload_publishedLinkRow'>").appendTo(
					$(".Media_audioUpload_publishedLinks", $content));
				$("<span class='Media_audioUpload_publishedLinkLabel'>").text(labelText).appendTo($row);
				var $value = $("<div class='Media_audioUpload_publishedLinkValue'>").appendTo($row);
				$("<a target='_blank' rel='noopener'>").attr("href", url).text(url).appendTo($value);
				var copyLabel = text.Copy || "Copy";
				var $copy = $("<button type='button' class='Media_audioUpload_publishedCopy' title='" +
					copyLabel + "'>&#x29C9;</button>").appendTo($value);
				$copy.on(Q.Pointer.fastclick, function () {
					if (!navigator.clipboard) { return; }
					navigator.clipboard.writeText(url).then(function () {
						$copy.addClass("Media_audioUpload_publishedCopied");
						setTimeout(function () {
							$copy.removeClass("Media_audioUpload_publishedCopied");
						}, 1500);
					}).catch(function () {});
				});
			}
			linkRow(text.OnSiteLink || "Share link", tool.onSiteUrl || stream.url);
			linkRow(text.StandaloneLink || "Standalone player link", tool.standaloneUrl);

			var dialog = Q.Dialogs.push({
				title: text.PublishedTitle || "Audio episode published",
				className: "Media_audioUpload_publishedDialog",
				content: $content[0],
				removeOnClose: true,
				onActivate: function () {
					$(".Media_audioUpload_publishedClose", $content).on(Q.Pointer.fastclick, function () {
						Q.Dialogs.pop();
						location.href = stream.url || tool.onSiteUrl || Q.url('clips');
					});
				}
			});
			return dialog;
		}
	});

	function _formatDuration(seconds) {
		seconds = Math.max(0, Math.round(seconds || 0));
		var m = Math.floor(seconds / 60);
		var s = seconds % 60;
		return m + ":" + (s < 10 ? "0" : "") + s;
	}

})(Q, Q.jQuery);
