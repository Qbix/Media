(function (Q, $) {

	/**
	 * The jukebox card on a Calendars event page. Staff can add a jukebox to the
	 * event and open its screen; attendees go to it to pick songs.
	 * @class Media jukebox event
	 * @constructor
	 * @param {Object} options
	 * @param {String} options.publisherId of the event
	 * @param {String} options.hostStreamName of the event
	 */
	Q.Tool.define("Media/jukebox/event", function () {
		var tool = this;
		Q.addStylesheet('{{Media}}/css/tools/jukebox.css', function () {
			tool.refresh();
		}, { slotName: 'Media' });
	}, {
		publisherId: null,
		hostStreamName: null
	}, {
		refresh: function () {
			var tool = this;
			var fields = { publisherId: tool.state.publisherId, streamName: tool.state.hostStreamName };
			var text = tool.text.jukebox;
			Q.req('Media/jukeboxCard', 'card', function (err, response) {
				if (Q.firstErrorMessage(err, response && response.errors)) {
					return;
				}
				var card = response.slots.card;
				var $el = $(tool.element).empty();
				if (card.url) {
					$('<a class="Q_button Media_jukebox_open" />').attr('href', card.url)
						.text((card.isHost ? text.OpenJukebox : text.PickSongs).interpolate({ waiting: card.waiting }))
						.appendTo($el);
				} else if (card.isHost) {
					$('<button type="button" class="Q_button Media_jukebox_setup" />').text(text.SetUp)
						.on('click', function () {
							Q.req('Media/jukebox', 'result', function (err, response) {
								var msg = Q.firstErrorMessage(err, response && response.errors);
								if (msg) {
									return window.alert(msg);
								}
								tool.refresh();
							}, { method: 'post', fields: Q.extend({ action: 'create' }, fields) });
						}).appendTo($el);
				}
			}, { fields: fields });
		}
	});

})(Q, Q.jQuery);
