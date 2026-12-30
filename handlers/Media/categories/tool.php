<?php

/**
 * Renders a horizontally-scrolling bar of pills for the bare "categories"
 * attribute values currently carried by at least one Media/episode (see
 * Media::categoryList()), plus an "All" pill -- for linking to the
 * category-filtered /clips listing (Media_clips_response_column's own
 * ?category= handling). Pulled out of views/Media/column/clips.php so
 * any app/page composing episode listings can embed it (e.g. nested
 * inside Media/clip/search -- see its own "categories" option).
 * @param {array} $options
 * @param {string} [$options.category] The currently-selected category, if
 *   any (usually just threaded through from $_GET['category'] by the
 *   caller) -- highlights the matching pill and is always included in the
 *   list even if it falls outside the top-$limit-by-usage result, so a
 *   direct /clips?category=<name> link still highlights something.
 * @param {string} [$options.baseUrl] Base URL each pill links to, with
 *   "?category=<name>" appended (or nothing, for "All"). Defaults to
 *   Q_Request::baseUrl() . '/clips'.
 * @param {integer} [$options.limit=20] Max number of distinct categories
 *   to show, most-used first.
 * @return {string}
 */
function Media_categories_tool($options)
{
	$default = array(
		'category' => null,
		'baseUrl' => Q_Request::baseUrl() . '/clips',
		'limit' => 20
	);
	$options = array_merge($default, $options);

	$categoryList = Media::categoryList($options['limit']);

	// A direct /clips?category=<name> link (e.g. from a video's own
	// category tag) may name a category outside the top-N-by-usage list
	// above -- without this, visiting it would highlight nothing in the
	// bar at all.
	if (!empty($options['category']) && !in_array($options['category'], $categoryList)) {
		array_unshift($categoryList, $options['category']);
	}

	Q_Response::addStylesheet('{{Media}}/css/tools/categories.css', 'Media');
	Q_Response::addScript('{{Media}}/js/tools/categories.js', 'Media');
	Q_Response::setToolOptions($options);

	return Q::view('Media/tool/categories.php', array_merge($options, compact('categoryList')));
}
