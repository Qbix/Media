(function (Q, $, window) {

	/**
	 * Start a party, and get back to the ones you started.
	 * @class Media jukebox start
	 * @constructor
	 * @param {Object} [options]
	 * @param {Array} [options.parties] of {title, url}
	 */
	Q.Tool.define("Media/jukebox/start", function () {
		var tool = this;
		var text = tool.text.jukebox;
		Q.addStylesheet('{{Media}}/css/tools/jukebox.css', { slotName: 'Media' });
		var $el = $(tool.element).empty();
		var $form = $('<form class="Media_jukebox_join" />').appendTo($el);
		$('<h1 />').text('YouMixer').appendTo($form);
		$('<p />').text(text.Tagline).appendTo($form);
		if (!Q.Users.loggedInUserId()) {
			$('<button type="button" class="Q_button" />').text(text.LogIn).on('click', function () {
				Q.Users.login({ onSuccess: function () { window.location.reload(); } });
			}).appendTo($form);
		} else {
			var $title = $('<input name="title" maxlength="80" required />')
				.attr('placeholder', text.PartyName).appendTo($form);
			var $when = $('<input name="when" type="datetime-local" required />')
				.attr('aria-label', text.When).appendTo($form);
			var soon = new Date(Date.now() + 3600000 - new Date().getTimezoneOffset() * 60000);
			$when.val(soon.toISOString().slice(0, 16));
			$('<button type="submit" class="Q_button" />').text(text.StartParty).appendTo($form);
		}
		$form.on('submit', function (e) {
			e.preventDefault();
			Q.req('Media/jukebox', 'result', function (err, response) {
				var msg = Q.firstErrorMessage(err, response && response.errors);
				if (msg) {
					return window.alert(msg);
				}
				window.location.href = response.slots.result.url;
			}, {
				method: 'post',
				fields: { action: 'party', title: $title.val(), timezoneName: Intl.DateTimeFormat().resolvedOptions().timeZone, startTime: Math.floor(new Date($when.val()).getTime() / 1000) }
			});
		});
		if (!Q.isEmpty(tool.state.parties)) {
			var $list = $('<nav class="Media_jukebox_parties" />').appendTo($el);
			$('<h2 />').text(text.YourParties).appendTo($list);
			Q.each(tool.state.parties, function (i, party) {
				$('<a />').attr('href', party.url).text(party.title).appendTo($list);
			});
		}
	}, {
		parties: []
	});

})(Q, Q.jQuery, window);
