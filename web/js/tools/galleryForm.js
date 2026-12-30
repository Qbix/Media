(function (Q, $) {
	/**
	 * Media Tools
	 * @module Media-tools
	 * @main
	 */

	/**
	 * The title/description/categories/price form shared by
	 * Media/galleryUpload (right after the first photo is stored) and
	 * Media/galleryEdit (editing an existing gallery's details later) --
	 * same two-column layout idea as Media/episodeForm, trimmed down to
	 * what a static photo gallery actually needs: a single flat "unlock
	 * all photos" price (no per-minute concept, no 15-second teaser
	 * checkbox -- a gallery's teaser is a PER-PHOTO flag the owner sets in
	 * the album editor, not a form field here), and no standalone-player
	 * link (a gallery has no single-file player).
	 *
	 * This tool never talks to the server itself -- it only collects and
	 * validates input and fires state.onSave with the result, same
	 * contract as Media/episodeForm.
	 *
	 * @class Media galleryForm
	 * @constructor
	 * @param {Object} [options]
	 *   @param {String} [options.title]
	 *   @param {String} [options.content]
	 *   @param {Array} [options.categories] Pre-selected bare interest names.
	 *   @param {String} [options.coverUrl] Cover photo <img> src
	 *   @param {Number} [options.priceGallery] Initial one-time "unlock all photos" price
	 *   @param {String} [options.onSiteUrl] Link to this gallery's own page. Pass null while unknown.
	 *   @param {String} [options.visibility="public"] "private" | "unlisted" | "public"
	 *   @param {String} [options.saveLabel] Overrides the Save button's label
	 *   @param {Q.Event} [options.onSave] Fires with (fields) when Save is clicked and validation passes
	 *   @param {Q.Event} [options.onDelete] Fires (after the user confirms) when Delete gallery is clicked
	 *   @param {Q.Event} [options.onChangeCover] Fires when the cover photo image is clicked --
	 *     the embedder does the actual file-pick/upload, then calls tool.setCoverUrl()
	 */
	Q.Tool.define("Media/galleryForm", function (options) {
		var tool = this;
		tool.refresh();
	},

	{
		title: '',
		content: '',
		categories: [],
		coverUrl: null,
		priceGallery: 0,
		onSiteUrl: null,
		visibility: 'public',
		saveLabel: null,
		onSave: new Q.Event(),
		onDelete: new Q.Event(),
		onChangeCover: new Q.Event()
	},

	{
		refresh: function () {
			var tool = this;
			var state = tool.state;
			var text = tool.text.galleryForm || {};
			var $te = $(tool.element).addClass("Media_galleryForm_tool").empty();

			// See Media/episodeForm.js's own identical comment on why this
			// stays keyed by "Category: Interest" internally while only the
			// bare interest name actually gets saved.
			tool.selectedCategories = {};
			tool.savedCategories = state.categories || [];
			tool.unresolvedCategories = [];

			var $columns = $("<div class='Media_galleryForm_columns'>").appendTo($te);
			var $left = $("<div class='Media_galleryForm_left'>").appendTo($columns);
			var $right = $("<div class='Media_galleryForm_right'>").appendTo($columns);

			$(
				"<label class='Media_galleryForm_label Media_galleryForm_titleLabel'>" +
					"<span>" + (text.Title || "Title") + "</span>" +
					"<input type='text' class='Media_galleryForm_title' required/>" +
				"</label>"
			).appendTo($left);
			$(
				"<label class='Media_galleryForm_label Media_galleryForm_descriptionLabel'>" +
					"<span>" + (text.Description || "Description") + "</span>" +
					"<textarea class='Media_galleryForm_description'></textarea>" +
				"</label>"
			).appendTo($left);

			var visibilityOptions = [
				['public',   text.VisibilityPublic   || 'Public',   text.VisibilityPublicDesc   || 'Listed normally on the galleries page and your channel.'],
				['unlisted', text.VisibilityUnlisted || 'Unlisted', text.VisibilityUnlistedDesc || 'Not listed on the galleries page, but visible on your channel and accessible via link.'],
				['private',  text.VisibilityPrivate  || 'Private',  text.VisibilityPrivateDesc  || 'Only you can view this gallery’s page.']
			];
			var $visibilityLabel = $(
				"<div class='Media_galleryForm_label Media_galleryForm_visibilityLabel'>" +
					"<span>" + (text.Visibility || "Visibility") + "</span>" +
					"<div class='Media_galleryForm_visibility'></div>" +
				"</div>"
			).appendTo($left);
			var $visibility = $(".Media_galleryForm_visibility", $visibilityLabel);
			visibilityOptions.forEach(function (opt) {
				var id = tool.prefix + "Media_galleryForm_visibility_" + opt[0];
				$(
					"<label class='Media_galleryForm_visibilityOption' for='" + id + "'>" +
						"<input type='radio' name='" + tool.prefix + "Media_galleryForm_visibility'" +
							" id='" + id + "' value='" + opt[0] + "'/>" +
						"<span class='Media_galleryForm_visibilityOptionTitle'>" + opt[1] + "</span>" +
						"<span class='Media_galleryForm_visibilityOptionDesc'>" + opt[2] + "</span>" +
					"</label>"
				).appendTo($visibility);
			});
			$visibility.find("input[value='" + (state.visibility || 'public') + "']").prop("checked", true);

			$(
				"<div class='Media_galleryForm_label Media_galleryForm_categoriesLabel'>" +
					"<span>" + (text.Categories || "Categories") + "</span>" +
					"<div class='Media_galleryForm_categories'></div>" +
				"</div>"
			).appendTo($left);

			$(
				"<label class='Media_galleryForm_label Media_galleryForm_priceLabel'>" +
					"<span>" + (text.PriceGallery || "Full gallery price (credits, 0 = free)") + "</span>" +
					"<input type='number' min='0' step='1' class='Media_galleryForm_priceGallery'/>" +
				"</label>"
			).appendTo($left).find(".Media_galleryForm_priceGallery").val(state.priceGallery || 0);

			var $title = $(".Media_galleryForm_title", $left).val(state.title || "");
			var $description = $(".Media_galleryForm_description", $left).val(state.content || "");
			var $priceGallery = $(".Media_galleryForm_priceGallery", $left);

			var $cover = $("<img class='Media_galleryForm_cover' alt=''/>")
				.attr("src", state.coverUrl || "")
				.appendTo($right);
			$cover.on(Q.Pointer.fastclick, function () {
				Q.handle(state.onChangeCover, tool);
			});
			$("<div class='Media_galleryForm_changeCoverHint'>" +
				(text.ChangeCover || "Click to change cover photo") + "</div>").appendTo($right);

			var $row = $("<div class='Media_galleryForm_linkRow Media_galleryForm_onSiteRow'>").appendTo($right);
			$("<span class='Media_galleryForm_linkLabel'>").text(text.OnSiteLink || "Share link").appendTo($row);
			var $value = $("<div class='Media_galleryForm_linkValue'>").appendTo($row);
			var $onSiteLink = $("<a class='Media_galleryForm_link' target='_blank' rel='noopener'>").appendTo($value);
			tool.setLinks(state.onSiteUrl);

			var $footer = $("<div class='Media_galleryForm_footer'>").appendTo($left);
			var $delete = $("<button type='button' class='Q_button Media_galleryForm_delete'>" +
				(text.Delete || "Delete gallery") + "</button>").appendTo($footer);
			var $error = $("<div class='Media_galleryForm_error'>").appendTo($footer);
			var $save = $("<button class='Q_button Media_galleryForm_save' disabled>" +
				(state.saveLabel || text.Save || "Save") + "</button>").appendTo($footer);

			tool.elements = {
				title: $title, description: $description, cover: $cover,
				onSiteLink: $onSiteLink, save: $save, error: $error, delete: $delete
			};

			$delete.on(Q.Pointer.fastclick, function () {
				Q.confirm(text.DeleteConfirm
					|| "Delete this gallery? This cannot be undone.", function (result) {
					if (!result) { return; }
					tool.setDeleting(true);
					Q.handle(state.onDelete, tool);
				});
			});

			$(".Media_galleryForm_categories", $left).tool("Streams/interests", {
				canAdd: false,
				all: false,
				onReady: function () {
					var interests = this;
					interests.$(".Streams_interest_title.Q_selected").removeClass("Q_selected");

					tool.savedCategories.forEach(function (saved) {
						var category, interest;
						var colonIndex = saved.indexOf(": ");
						if (colonIndex >= 0) {
							category = saved.slice(0, colonIndex);
							interest = saved.slice(colonIndex + 2);
						} else {
							interest = saved;
							category = tool.findCategoryForInterest(interest);
							if (!category) {
								tool.unresolvedCategories.push(interest);
								return;
							}
						}
						tool.selectedCategories[category + ": " + interest] = interest;
					});

					interests.$(".Q_expandable_tool").each(function () {
						var expandable = this.Q && this.Q("Q/expandable");
						if (expandable) {
							expandable.state.count = "";
							expandable.stateChanged(["count"]);
							expandable.state.autoCollapseSiblings = false;
						}
					});
					Object.keys(tool.selectedCategories).forEach(function (key) {
						var normalized = Q.normalize(key);
						var $el = interests.$("#Streams_interest_title_" + normalized);
						if (!$el.length) { return; }
						$el.addClass("Q_selected");
						var $expandable = $el.closest(".Q_expandable_tool");
						if ($expandable.length) {
							var expandable = $expandable[0].Q("Q/expandable");
							if (expandable) {
								expandable.expand({autoCollapseSiblings: false});
								var count = $expandable.find(".Streams_interest_title.Q_selected").length;
								expandable.state.count = count || "";
								expandable.stateChanged(["count"]);
							}
						}
					});
				},
				onClick: function (element, normalizedTitle, category, interest, wasSelected) {
					if (normalizedTitle === "*") {
						return false;
					}
					tool.toggleCategory(category, interest, element);
					return false;
				}
			}).activate();

			function updateSaveState() {
				$save.prop("disabled", !$.trim($title.val()));
			}
			$title.on("input", updateSaveState);
			updateSaveState();

			$save.on(Q.Pointer.fastclick, function () {
				if ($save.prop("disabled")) { return; }
				$error.text("");
				var seen = {}, categoriesToSave = [];
				Q.each(tool.selectedCategories, function (key, interest) {
					if (!seen[interest]) { seen[interest] = true; categoriesToSave.push(interest); }
				});
				(tool.unresolvedCategories || []).forEach(function (interest) {
					if (!seen[interest]) { seen[interest] = true; categoriesToSave.push(interest); }
				});
				var fields = {
					title: $title.val(),
					content: $description.val(),
					categories: categoriesToSave,
					visibility: $visibility.find("input:checked").val() || 'public',
					priceGallery: Math.max(0, parseFloat($priceGallery.val()) || 0)
				};
				tool.setSaving(true);
				Q.handle(state.onSave, tool, [fields]);
			});
		},

		// Identical to Media/episodeForm.js's own method -- see its comment.
		findCategoryForInterest: function (interest) {
			var communityId = Q.Users.communityId;
			var all = Q.getObject([communityId], Q.Streams.Interests.all) || {};
			for (var category in all) {
				var buckets = all[category];
				for (var subcategory in buckets) {
					if (buckets[subcategory]
					&& Object.prototype.hasOwnProperty.call(buckets[subcategory], interest)) {
						return category;
					}
				}
			}
			return null;
		},

		// Identical to Media/episodeForm.js's own method -- see its comment.
		toggleCategory: function (category, interest, element) {
			var tool = this;
			var $el = $(element);
			var key = category + ": " + interest;

			if (tool.selectedCategories[key]) {
				delete tool.selectedCategories[key];
				$el.removeClass("Q_selected");
			} else {
				tool.selectedCategories[key] = interest;
				$el.addClass("Q_selected");
			}

			var $expandable = $el.closest(".Q_expandable_tool");
			var expandable = $expandable.length && $expandable[0].Q("Q/expandable");
			if (expandable) {
				var count = $expandable.find(".Streams_interest_title.Q_selected").length;
				expandable.state.count = count || "";
				expandable.stateChanged(["count"]);
			}
		},

		/**
		 * @method setLinks
		 * @param {String} [onSiteUrl] Pass null/empty to show a "Creating…" placeholder.
		 */
		setLinks: function (onSiteUrl) {
			var tool = this;
			var text = tool.text.galleryForm || {};
			var placeholder = text.LinkPending || "Creating…";
			var $link = tool.elements && tool.elements.onSiteLink;
			if (!$link) { return; }
			if (onSiteUrl) {
				$link.attr("href", onSiteUrl).text(onSiteUrl);
			} else {
				$link.removeAttr("href").text(placeholder);
			}
		},

		/**
		 * @method setCoverUrl
		 * @param {String} url
		 */
		setCoverUrl: function (url) {
			var tool = this;
			if (tool.elements && tool.elements.cover) {
				tool.elements.cover.attr("src", url || "");
			}
		},

		setSaving: function (saving) {
			var tool = this;
			var text = tool.text.galleryForm || {};
			if (!tool.elements) { return; }
			tool.elements.save
				.prop("disabled", saving)
				.text(saving ? (text.Saving || "Saving…") : (tool.state.saveLabel || text.Save || "Save"));
			tool.elements.delete.prop("disabled", saving);
		},

		setDeleting: function (deleting) {
			var tool = this;
			var text = tool.text.galleryForm || {};
			if (!tool.elements) { return; }
			tool.elements.delete
				.prop("disabled", deleting)
				.text(deleting ? (text.Deleting || "Deleting…") : (text.Delete || "Delete gallery"));
			tool.elements.save.prop("disabled", deleting);
		},

		showError: function (message) {
			var tool = this;
			tool.setSaving(false);
			tool.setDeleting(false);
			if (tool.elements) { tool.elements.error.text(message || ""); }
		}
	});

})(Q, Q.jQuery);
