(function (Q, $) {

	/**
	 * Add a song: paste a YouTube link, or search. Searching happens only when
	 * the person presses Search, because each search uses API quota.
	 * Built on Websites/lookup.
	 * @class Media jukebox add
	 * @constructor
	 */
	Q.Tool.define("Media/jukebox/add", function () {
		var tool = this;
		tool.jukebox = Q.Tool.from($(tool.element).closest('.Media_jukebox_tool')[0], 'Media/jukebox');
		var jukebox = tool.jukebox;
		var text = jukebox.text.jukebox;
		var $el = $(tool.element);
		$('<h2 />').text(text.AddSong).appendTo($el);
		var lookup = Q.Tool.setUpElement('div', 'Websites/lookup', {
			platforms: ['youtube'],
			searchOnSubmit: true,
			submitLabel: text.Search,
			request: {
				uri: 'Media/jukeboxSearch',
				slot: 'results',
				fields: jukebox.fields()
			},
			filter: { fullscreen: false, placeholder: text.SearchOrPaste },
			onSubmitQuery: function (query) {
				if (!/youtu\.?be|^[A-Za-z0-9_-]{11}$/.test(query)) {
					return true;
				}
				tool.add(query);
				return false;
			},
			onResults: function (results) {
				return results.map(function (v) {
					return Q.extend({
						platform: 'youtube',
						url: 'https://youtu.be/' + v.videoId,
						icon: 'https://i.ytimg.com/vi/' + v.videoId + '/default.jpg'
					}, v);
				});
			},
			onChoose: function (element) {
				tool.add($(element).attr('data-videoId'));
			}
		}, tool.prefix + 'lookup');
		$el.append(lookup);
		Q.activate(lookup);
	}, {
	}, {
		add: function (video) {
			var tool = this;
			if (tool.adding) {
				return;
			}
			tool.adding = true;
			tool.jukebox.send('post', { action: 'add', video: video }, function (msg) {
				tool.adding = false;
				if (msg) {
					return;
				}
				$(tool.element).find('input').val('').trigger('blur');
				$(tool.element).find('.Q_filter_results').empty();
				tool.jukebox.toast(tool.jukebox.text.jukebox.Added);
			});
		},
		update: function () {}
	});

})(Q, Q.jQuery);
