(function (Q, $) {
	/**
	 * Media Tools
	 * @module Media-tools
	 * @main
	 */

	/**
	 * Horizontally-scrolling bar of category pills (see
	 * handlers/Media/categories/tool.php for the server-rendered markup
	 * this activates). Pure behavior on top of already-rendered HTML --
	 * drag-to-scroll by pointer, since .Media_categories_bar is just a
	 * plain overflow-x: auto flex row with no native way to drag it with
	 * a mouse (only a scrollbar or shift+wheel). Pointer Events (not
	 * separate mouse/touch handlers) cover mouse, touch and pen uniformly;
	 * touch-action: none in categories.css stops the browser's own native
	 * touch panning from fighting over the same gesture.
	 *
	 * pointermove/pointerup are bound on document, not captured on the bar
	 * via setPointerCapture -- capturing on the bar breaks clicking a pill
	 * entirely, not just dragging: once an element holds pointer capture,
	 * the browser can retarget the paired click to the CAPTURING element
	 * instead of the actual link underneath the pointer, so the anchor
	 * never sees a real click to navigate from, drag or no drag. Binding
	 * on document avoids that retargeting altogether, at the cost of
	 * needing an explicit per-instance namespace torn down in beforeRemove
	 * instead of letting a fresh DOM make stale listeners moot.
	 * @class Media/categories
	 * @constructor
	 * @param {Object} [options] Unused for now -- the pill list itself is
	 *   rendered server-side (see Media::categoryList()); this tool only
	 *   wires up drag-to-scroll on top of it.
	 */
	Q.Tool.define("Media/categories", function (options) {
		var tool = this;
		var $bar = $('.Media_categories_bar', tool.element);
		if (!$bar.length) {
			return;
		}
		var el = $bar[0];
		var isDown = false;
		var moved = false;
		var startX = 0;
		var startScrollLeft = 0;
		// Below this, a pointerdown+pointerup is a click, not a drag --
		// without this, a pill's own link would never navigate at all
		// once dragging is wired up, even for someone who never meant to
		// drag.
		var DRAG_THRESHOLD = 5;
		var NS = tool.ns = '.Media_categories_dragScroll_' + tool.id;

		// Starting the gesture on a pill, not the empty space between
		// them, lets the browser's own native "drag this link" behavior
		// (anchors are draggable by default) take over a few pixels into
		// the move; suppressing dragstart here is what fixes it, and the
		// click-vs-drag distinction below is a separate, unrelated guard.
		$bar.on('dragstart' + NS, function (e) {
			e.preventDefault();
		});

		$bar.on('pointerdown' + NS, function (e) {
			var oe = e.originalEvent;
			if (oe.button !== undefined && oe.button !== 0) {
				return; // only the primary mouse button
			}
			isDown = true;
			moved = false;
			startX = oe.clientX;
			startScrollLeft = el.scrollLeft;
			el.classList.add('Media_categories_bar_dragging');
		});

		$(document).on('pointermove' + NS, function (e) {
			if (!isDown) {
				return;
			}
			var oe = e.originalEvent;
			var dx = oe.clientX - startX;
			if (Math.abs(dx) > DRAG_THRESHOLD) {
				moved = true;
			}
			el.scrollLeft = startScrollLeft - dx;
			e.preventDefault();
		});

		$(document).on('pointerup' + NS + ' pointercancel' + NS, function () {
			isDown = false;
			el.classList.remove('Media_categories_bar_dragging');
		});

		// A drag that crossed the threshold shouldn't also navigate the
		// pill it started/ended on -- pointerup fires before the
		// browser's own click for the same gesture, so "moved" is still
		// correct when this runs.
		$bar.on('click' + NS, 'a', function (e) {
			if (moved) {
				e.preventDefault();
			}
		});
	}, {
		// The pill list is server-rendered -- see Media::categoryList();
		// no client-side options needed yet.
	}, {
		Q: {
			beforeRemove: function () {
				var tool = this;
				$(document).off(tool.ns);
			}
		}
	});

})(Q, Q.jQuery);
