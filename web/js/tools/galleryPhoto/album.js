(function (Q, $, window, undefined) {

var Users = Q.Users;

/**
 * @module Media-tools
 */

/**
 * Renders an album of a Media/gallery's related Media/galleryPhoto
 * streams -- structurally a copy of Streams/image/album.js (a thin
 * wrapper around the generic Streams/related tool), swapping the
 * relationType/creatable stream type to Media/galleryPhoto.
 * Streams/related's own generic toolName resolution
 * (streamType + '/preview') wires its composer to
 * Media/galleryPhoto/preview automatically, with no extra plumbing.
 * @class Media galleryPhoto album
 * @constructor
 * @param {Object} [options]
 *   @param {String} options.publisherId
 *   @param {String} options.streamName The Media/gallery's own stream name
 *   @param {Q.Event} [options.onPhotoStored] Forwarded into the composer's
 *     "creatable" options as onPhotoStored(manifest, rootKey,
 *     previewDataUrl, teaser) -- see Media/galleryPhoto/preview.js's own
 *     composer. The embedder (Media/galleryUpload) does the actual
 *     Media/dropGallery POST and then calls tool.refresh() to pick up the
 *     newly-related photo.
 */
Q.Tool.define("Media/galleryPhoto/album", function (options) {
	var tool = this;
	var state = tool.state;

	if (!Users.loggedInUser) {
		throw new Q.Error("Media/galleryPhoto/album: You are not logged in.");
	}
	if (!state.publisherId || !state.streamName) {
		throw new Q.Error("Media/galleryPhoto/album: missing publisherId or streamName");
	}

	// Q.Tool.setUpElement only BUILDS a detached element when given a tag
	// name -- it never inserts it anywhere (see its own doc comment: "For
	// example: $('container').append(Q.Tool.prepare('div', 'Streams/chat'))
	// .activate(...)"). Appending it here is required -- without it this
	// child tool is built but never enters the DOM, so it never activates
	// and the album silently renders empty. Confirmed live.
	var related = Q.Tool.setUpElement(
		'div',
		'Streams/related',
		{
			publisherId: state.publisherId,
			streamName: state.streamName,
			relationType: 'Media/galleryPhoto',
			isCategory: true,
			realtime: state.realtime,
			editable: state.editable,
			closeable: state.closeable,
			sortable: state.sortable,
			creatable: {
				'Media/galleryPhoto': {
					title: tool.text.galleryPhoto && tool.text.galleryPhoto.NewPhoto || "Add photo",
					onPhotoStored: function () {
						Q.handle(state.onPhotoStored, tool, arguments);
					}
				}
			},
			previewOptions: Q.extend({}, state.previewOptions, {
				editable: state.editable,
				closeable: state.closeable
			})
		},
		// Passing "_related" as id WITH tool.prefix as its own (5th) arg --
		// not "tool.prefix + '_related'" baked into one string as the id --
		// matters: the static Q.Tool.setUpElement/prepare ALSO auto-prepends
		// whichever prefix is in effect (here, tool.prefix, since this runs
		// from inside the album tool's own constructor) onto whatever id you
		// hand it. Baking the prefix into the id string ourselves doubled it
		// (confirmed live: the resulting id was tool.prefix repeated twice),
		// which silently broke every later this.child("_related") lookup in
		// refresh() below -- that computes exactly tool.prefix + "_related"
		// and found nothing, so refresh() was a no-op: a 2nd/3rd photo added
		// to an upload batch was already related server-side but never
		// appeared in the album until the user manually reloaded the page.
		"_related",
		tool.prefix
	);
	tool.element.appendChild(related);
	// Appending alone isn't reliably enough: this constructor is itself
	// running from within Q.activate's own recursive tool-discovery scan
	// (triggered by $album.tool(...).activate(...), not a server-rendered
	// initial page load), and when a tool's own JS file isn't already
	// loaded, Q.activate defers that tool's construction+recursion into
	// ITS children asynchronously (after the file loads) -- any element
	// appended here, synchronously, during THIS constructor, is never
	// re-discovered by that already-finished traversal. Explicitly
	// activating it ourselves is the same thing the one documented usage
	// example for Q.Tool.setUpElement itself shows: "$('container').append
	// (Q.Tool.prepare('div', 'Streams/chat')).activate(options)". Confirmed
	// live: without this line the element has the right classes/id but
	// never actually becomes a tool (absent from Q.Tool.active).
	//
	// Keeping a direct reference here (rather than looking it up later via
	// tool.child(...)) sidesteps Tp.child's own id/prefix bookkeeping --
	// confirmed live to NOT behave as its doc comment implies here (the
	// resulting id came out with tool.prefix duplicated even when passed
	// as the explicit prefix argument below, for reasons not fully run to
	// ground) -- Q.Tool.from() on the element we already hold a reference
	// to needs none of that.
	Q.activate(related, function () {
		tool.relatedTool = Q.Tool.from(related, 'Streams/related');
	});

}, {
	publisherId: null,
	streamName: null,
	realtime: false,
	editable: true,
	closeable: true,
	sortable: true,
	previewOptions: {},
	onPhotoStored: new Q.Event()
}, {
	refresh: function (onUpdate) {
		// See the constructor's own comment on why this is a direct
		// reference (tool.relatedTool) rather than a this.child(...) lookup.
		// Confirmed live: without a working way to reach the nested
		// Streams/related tool here, photos #2 and #3 in one upload batch
		// never appeared in the album until the user manually reloaded the
		// page -- even though the server had already related them -- only
		// the one photo present when the album tool itself first activated
		// ever showed.
		if (this.relatedTool) {
			this.relatedTool.refresh(onUpdate);
		}
	}
});

})(Q, Q.jQuery, window);
