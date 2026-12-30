<?php
/**
 * Unified upload page: one drop zone that detects whether a video or
 * photo(s) were dropped/picked, then runs the matching existing flow --
 * see Media/videoUpload and Media/galleryUpload (composed by the
 * Media/upload tool) and their own Media/dropVideo / Media/dropGallery
 * POST actions, all unchanged by this page.
 *
 * URL: media/safecloud/upload
 * Fills: content slot
 */
function Media_upload_response($params)
{
	// Not auto-loaded app-wide -- see Media/dropVideo/response.php's
	// identical comment for why this page must load it explicitly.
	Q_Response::addScript('{{Safecloud}}/js/Safecloud.js', 'head');
	Q_Response::addScript('{{Safecloud}}/js/Safecloud/DataTrees.js', 'head');
	Q_Response::addScript('{{Media}}/js/pages/upload.js');

	// Falls back to Qbix's own node server -- see Media/dropVideo/response.php's
	// identical fallback for why.
	$jetUrl = Q_Config::get('Safecloud', 'jetUrl',
		Q_Config::get('Q', 'node', 'url', Q_Request::baseUrl()));
	Q_Response::setScriptData('Q.plugins.Media.upload.jetUrl', $jetUrl);

	$text = Q_Text::get('Media/content');
	Q_Response::setSlot('title', Q::ifset($text, 'upload', 'PageTitle', 'Upload'));

	$content = Q::view('Media/content/upload.php', compact('jetUrl'));
	Q_Response::setSlot('content', $content);
}
