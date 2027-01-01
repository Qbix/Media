(function (Q, $) {

	/**
	 * Shows a Media/jukebox stream inside Media/presentation, on the big screen.
	 * @class Media presentation jukebox
	 * @constructor
	 * @param {Object} options
	 * @param {String} options.publisherId
	 * @param {String} options.streamName
	 */
	Q.Tool.define("Media/presentation/jukebox", function (options) {
		var element = Q.Tool.setUpElement('div', 'Media/jukebox', {
			publisherId: this.state.publisherId,
			streamName: this.state.streamName,
			view: 'screen'
		}, this.prefix + 'jukebox');
		$(this.element).empty().append(element);
		Q.activate(element);
	}, {
		publisherId: null,
		streamName: null
	});

})(Q, Q.jQuery);
