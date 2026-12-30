<?php

/**
 * Renders the Media/clip/search tool's root element. The search bar
 * itself is built entirely client-side (clipSearch.js's buildUI()) --
 * this handler exists only so the optional "categories" option can embed
 * a server-rendered Media/categories tool (see its own tool.php) inside
 * the same root element, in a slot clipSearch.js preserves across its own
 * rebuild (see its own "categoriesSlot" comment).
 * @param {array} $options
 *   @param {boolean|array} [$options.categories=false] When truthy,
 *     composes a Media/categories tool into this tool's element --
 *     passed through as that tool's own options when given as an array.
 *     Off by default so existing call sites (e.g. the sitewide
 *     Media/clip/search instance in a dashboard header) are unaffected
 *     unless they opt in.
 * @return {string}
 */
function Media_clip_search_tool($options)
{
	$categories = Q::ifset($options, 'categories', false);
	unset($options['categories']);

	Q_Response::setToolOptions($options);
	Q_Response::addStylesheet('{{Media}}/css/tools/clipSearch.css', 'Media');
	Q_Response::addScript('{{Media}}/js/tools/clipSearch.js', 'Media');

	if (empty($categories)) {
		return '';
	}

	$categoriesOptions = is_array($categories) ? $categories : array();
	return '<div class="Media_clip_search_categories_slot">'
		. Q::tool('Media/categories', $categoriesOptions)
		. '</div>';
}
