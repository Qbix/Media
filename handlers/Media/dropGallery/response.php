<?php
/**
 * Upload a photo gallery to Safecloud encrypted storage (one photo per
 * independent Safecloud upload) and turn it into a Media/gallery stream.
 *
 * URL: /Media/dropGallery
 * Fills: content slot
 */
function Media_dropGallery_response($params)
{
	// Not auto-loaded app-wide -- see Media/dropVideo/response.php's
	// identical comment for why this page must load it explicitly.
	Q_Response::addScript('{{Safecloud}}/js/Safecloud.js', 'head');
	Q_Response::addScript('{{Safecloud}}/js/Safecloud/DataTrees.js', 'head');
	Q_Response::addScript('{{Media}}/js/pages/dropGallery.js');

	// Falls back to Qbix's own node server -- see Media/dropVideo/response.php's
	// identical fallback for why.
	$jetUrl = Q_Config::get('Safecloud', 'jetUrl',
		Q_Config::get('Q', 'node', 'url', Q_Request::baseUrl()));
	Q_Response::setScriptData('Q.plugins.Media.dropGallery.jetUrl', $jetUrl);

	$text = Q_Text::get('Media/content');
	Q_Response::setSlot('title', Q::ifset($text, 'dropGallery', 'PageTitle', 'Create a photo gallery'));

	$content = Q::view('Media/content/dropGallery.php', compact('jetUrl'));
	Q_Response::setSlot('content', $content);
}
