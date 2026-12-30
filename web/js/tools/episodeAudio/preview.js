(function (Q, $, window, undefined) {

/**
 * Format a duration in seconds as "m:ss" (or "h:mm:ss" past an hour) —
 * copy of Media/episode/preview.js's own private _formatDuration(), kept
 * local rather than shared since that one isn't exported.
 * @method _formatDuration
 * @private
 * @param {Number} seconds
 * @return {String}
 */
function _formatDuration(seconds) {
	seconds = Math.max(0, Math.round(seconds || 0));
	var h = Math.floor(seconds / 3600);
	var m = Math.floor((seconds % 3600) / 60);
	var s = seconds % 60;
	var ss = (s < 10 ? "0" : "") + s;
	if (h > 0) {
		return h + ":" + (m < 10 ? "0" : "") + m + ":" + ss;
	}
	return m + ":" + ss;
}

/**
 * Renders one Media/episodeAudio stream as a card, for use inside a
 * Streams/related grid (see Media/channel.js's "audios" tab) or the
 * category-filtered /clips listing. Streams/related resolves this tool
 * automatically by naming convention (streamType + "/preview"), the same
 * way Media/episode/preview is resolved for "Media/episode" streams.
 *
 * Deliberately reuses Media/episode/preview.js's own "largeThumbCard"
 * layout structure and CSS classes (Media_episode_largeThumbCard_*) rather
 * than inventing a parallel set — avatar, author, date, the responsive
 * grid behavior (keyed off the shared .Media_episodes_cards container,
 * not off any per-card class), and the html.Media_clip (episode-detail-
 * page sidebar) row-collapse (keyed directly off .Media_episode_
 * largeThumbCard, this template's own root) all already apply here for
 * free. The Q_selected/hover tint is the one piece that's normally scoped
 * to ".Media_episode_preview_tool" instead (see Fans.css) — replicated
 * directly against this tool's own real class, Media_episodeAudio_
 * preview_tool, in episodeAudioPreview.css, rather than just adding that
 * class name here: a class ending in "_tool" is Q's own live signal to
 * activate a SECOND, real tool by that name on this same element (see
 * Q.Tool's generic className-scanning activation) — confirmed live as
 * exactly that: adding "Media_episode_preview_tool" silently instantiated
 * an actual second Media/episode/preview tool instance alongside this
 * one, which then overwrote this tool's own rendered HTML with its own
 * (video-oriented, non-audio-aware) one.
 *
 * The other real content difference from video is the thumbnail's own
 * fit mode (see the Media_episode_largeThumbCard_thumb_audio modifier
 * class and episodeAudioPreview.css) — cover art is typically a square
 * logo/portrait, not an edge-to-edge photo like a video frame, so it's
 * shown letterboxed (contain) instead of cropped (cover).
 * @class Media episodeAudio preview
 * @constructor
 */
Q.Tool.define("Media/episodeAudio/preview", ["Streams/preview"], function (options, preview) {
	var tool = this;
	tool.preview = preview;
	preview.state.onRefresh.add(tool.refresh.bind(tool), tool);
}, {
	// Same config/default Media/episode/preview.js reads -- only the
	// "largeThumbCard" rendering is actually implemented below (the only
	// one any app here has configured so far), but the option itself
	// isn't hardcoded/ignored, so a caller's explicit layout (or a config
	// change) is at least recognized rather than silently overridden.
	layout: Q.getObject("Media.clip.episodePreviewLayout", Q.plugins) || "default",
	onInvoke: function () {
		// Same Q.Media.loadClip()/Q.invoke() pattern Media/episode/
		// preview.js's own openFullEpisode() uses — an audio episode opens
		// through the exact same Media/clip page a video episode does.
		var tool = this;
		var stream = tool.stream;
		if (!stream) {
			return;
		}
		Q.Media.loadClip(stream.fields.name.split('/').pop(), {
			publisherId: stream.fields.publisherId,
			trigger: tool.element,
			replace: !!Q.getObject("Media.clip.episodePreviewReplaceColumn", Q.plugins)
		});
	}
}, {
	refresh: function (stream) {
		var tool = this;
		if (!Q.Streams.isStream(stream)) {
			return;
		}
		tool.stream = stream;
		var publisherId = stream.fields.publisherId;

		// Same publishTime/insertedTime fallback Media/episode/preview.js
		// uses — publishTime is set once, on first publish, by
		// Media/dropAudio/post.php's own _Media_dropAudio_publish().
		var publishTime = stream.getAttribute("publishTime");
		var publishDate = publishTime
			? new Date(parseInt(publishTime, 10) * 1000)
			: (stream.fields && stream.fields.insertedTime
				? new Date(stream.fields.insertedTime.replace(' ', 'T') + 'Z')
				: null);

		var audioDuration = stream.getAttribute('audioDuration');
		var duration = audioDuration ? _formatDuration(audioDuration) : null;

		Q.Template.render('Media/episode/largeThumbCard', {
			iconURL: stream.iconUrl(400),
			title: stream.fields.title,
			duration: duration,
			thumbClass: 'Media_episode_largeThumbCard_thumb_audio'
		}, function (err, html) {
			if (err) {
				return;
			}

			tool.element.innerHTML = html;

			// icon-only avatar (contents:false hides the name)
			$('.Media_episode_largeThumbCard_avatar', tool.element).tool('Users/avatar', {
				userId: publisherId,
				icon: 40,
				contents: false
			}).activate();

			// name-only avatar (icon:false hides the icon image)
			$('.Media_episode_largeThumbCard_author', tool.element).tool('Users/avatar', {
				userId: publisherId,
				icon: false,
				"short": true
			}).activate();

			if (publishDate) {
				$('.Media_episode_largeThumbCard_date', tool.element).tool('Q/timestamp', {
					time: Math.floor(publishDate.getTime() / 1000)
				}).activate();
			}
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

// Duplicate of Media/episode/preview.js's own "Media/episode/largeThumbCard"
// template registration — needed here too since this tool only declares
// "Streams/preview" as a dependency, not "Media/episode/preview" (doing
// that would instantiate a second, unwanted tool on this same element,
// not just load its file), so nothing else guarantees that file (and
// thus this Q.Template.set call) has actually run before refresh() above
// renders this same template name. Q.Template.set is idempotent — whichever
// of the two copies runs is harmless — but if the markup/classes in the
// real one ever change, update this copy too (same spirit as this file's
// own local _formatDuration() above).
Q.Template.set("Media/episode/largeThumbCard", `
<div class="Media_episode_largeThumbCard">
    <div class="Media_episode_largeThumbCard_thumb {{thumbClass}}"
         style="background-image: url({{iconURL}});">
        {{#if duration}}
        <span class="Media_episode_largeThumbCard_duration">{{duration}}</span>
        {{/if}}
    </div>
    <div class="Media_episode_largeThumbCard_meta">
        <div class="Media_episode_largeThumbCard_avatar"></div>
        <div class="Media_episode_largeThumbCard_text">
            <div class="Media_episode_largeThumbCard_title">{{{title}}}</div>
            <div class="Media_episode_largeThumbCard_sub">
                <span class="Media_episode_largeThumbCard_author"></span>
                <span class="Media_episode_largeThumbCard_date"></span>
            </div>
        </div>
    </div>
</div>`);

})(Q, Q.jQuery, window);
