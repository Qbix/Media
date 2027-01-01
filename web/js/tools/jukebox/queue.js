(function (Q, $) {

	/**
	 * The locked next song and the waiting songs, with vote buttons.
	 * Lives inside a Media/jukebox tool, which supplies the data.
	 * @class Media jukebox queue
	 * @constructor
	 */
	Q.Tool.define("Media/jukebox/queue", function () {
		this.jukebox = Q.Tool.from($(this.element).closest('.Media_jukebox_tool')[0], 'Media/jukebox');
		this.jukebox && this.jukebox.data && this.update(this.jukebox.data);
	}, {
	}, {
		update: function (data) {
			var tool = this;
			var jukebox = tool.jukebox;
			var text = jukebox.text.jukebox;
			var key = JSON.stringify([data.next, data.queue]);
			if (key === tool.key) {
				return;
			}
			tool.key = key;
			var $el = $(tool.element).empty();

			function row(item, locked, index) {
				var $li = $('<li class="Media_jukebox_item" />').attr('data-request', item.r);
				$('<img alt="" loading="lazy" />')
					.attr('src', 'https://i.ytimg.com/vi/' + item.videoId + '/default.jpg')
					.appendTo($li);
				var $t = $('<div class="Media_jukebox_itemText" />').appendTo($li);
				$('<strong />').text(item.title).appendTo($t);
				$('<span />').text(text.AddedBy.interpolate({
					name: item.mine ? text.You : item.by
				})).appendTo($t);
				var $actions = $('<div class="Media_jukebox_actions" />').appendTo($li);
				function button(label, symbol, cls, fn) {
					return $('<button type="button" />')
						.addClass(cls).attr({ 'aria-label': label, title: label }).text(symbol)
						.on('click', function () {
							var $b = $(this).prop('disabled', true);
							fn(function () { $b.prop('disabled', false); });
						}).appendTo($actions);
				}
				function vote(direction) {
					return function (done) {
						jukebox.send('put', { action: 'vote', request: item.r, direction: direction }, done);
					};
				}
				if (data.me.isHost || (item.mine && !locked)) {
					button(text.Remove, '✕', 'Media_jukebox_remove', function (done) {
						jukebox.send('delete', { request: item.r }, done);
					});
				}
				if (!locked) {
					button(text.Earlier, '▲', 'Media_jukebox_up', vote(-1))
						.prop('disabled', index === 0);
					button(text.Later, '▼', 'Media_jukebox_down', vote(1))
						.prop('disabled', index === data.queue.length - 1);
				}
				return $li;
			}

			if (data.next) {
				$('<h2 />').text(text.UpNext + ' · ' + text.LockedIn).appendTo($el);
				$('<ol class="Media_jukebox_next" />').append(row(data.next, true)).appendTo($el);
			}
			$('<h2 />').text(text.Queue).appendTo($el);
			if (!data.queue.length) {
				$('<p class="Media_jukebox_empty" />').text(text.EmptyQueue).appendTo($el);
				return;
			}
			var $ol = $('<ol class="Media_jukebox_list" />').appendTo($el);
			Q.each(data.queue, function (i, item) {
				row(item, false, i).appendTo($ol);
			});
		}
	});

})(Q, Q.jQuery);
