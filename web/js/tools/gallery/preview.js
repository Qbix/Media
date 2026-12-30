(function (Q, $, window, undefined) {

/**
 * Renders one Media/gallery stream as a simple card -- cover photo, title --
 * for use inside a Streams/related grid (see Media/channel.js's "photos"
 * tab). Streams/related resolves this tool automatically by naming
 * convention (streamType + "/preview"), the same way Media/episode/preview
 * is resolved for "Media/episode" streams.
 *
 * Deliberately much simpler than Media/episode/preview.js: that tool
 * supports several layouts (cards/largeThumbCard/searchResultCard/default)
 * because Media/episode content needs a duration badge, views count, author
 * byline, etc. A gallery card needs none of that -- a photo gallery's own
 * cover + title is the whole card, and clicking it just navigates to the
 * gallery's own page.
 * @class Media gallery preview
 * @constructor
 */
Q.Tool.define("Media/gallery/preview", ["Streams/preview"], function (options, preview) {
	var tool = this;
	tool.preview = preview;
	preview.state.onRefresh.add(tool.refresh.bind(tool), tool);
}, {
	onInvoke: function () {
		// Same Q.Media.loadGallery()/Q.invoke() pattern Media/episode/
		// preview.js's own openFullEpisode() uses for clips (Q.Media.loadClip)
		// -- lets Q/columns open this in a column alongside whatever's
		// already open (e.g. the channel column this card lives in) instead
		// of Q.handle(url)'s plain full-content AJAX reload, which never
		// pushed a new column at all.
		var tool = this;
		var stream = tool.stream;
		if (!stream) {
			return;
		}
		Q.Media.loadGallery(stream.fields.name.split('/').pop(), {
			publisherId: stream.fields.publisherId,
			trigger: tool.element,
			replace: true
		});
	}
}, {
	refresh: function (stream) {
		var tool = this;
		if (!Q.Streams.isStream(stream)) {
			return;
		}
		tool.stream = stream;

		var photoCount = stream.getAttribute('photoCount') || 0;

		Q.Template.render('Media/gallery/card', {
			iconURL: stream.iconUrl(400),
			title: stream.fields.title,
			photoCount: photoCount,
			photoCountText: photoCount + ' photo' + (photoCount === 1 ? '' : 's')
		}, function (err, html) {
			if (err) {
				return;
			}
			tool.element.innerHTML = html;
		});

		// See Media/episode/preview.js's own identical comment: refresh()
		// re-runs on this same element on every stream update (it's wired
		// as a direct onRefresh handler), so without .off() first, each
		// re-run would stack another fastclick handler here.
		$(tool.element).off(Q.Pointer.fastclick).on(Q.Pointer.fastclick, function () {
			Q.handle(tool.state.onInvoke, tool);
		});
	}
});

Q.Template.set("Media/gallery/card", `
<div class="Media_gallery_card_con">
	<div class="Media_gallery_card_inner">
		<div class="Media_gallery_card_bg" style="background-image: url({{iconURL}});"></div>
		<div class="Media_gallery_card_title">
			{{{title}}}
			<div class="Media_gallery_card_count">{{photoCountText}}</div>
		</div>
	</div>
</div>`);

})(Q, Q.jQuery, window);
