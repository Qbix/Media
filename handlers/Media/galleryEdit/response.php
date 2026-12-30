<?php
/**
 * Lets a gallery's creator edit its title/description/categories/price and
 * manage its photos (add/remove/reorder/teaser-toggle) -- the album tool
 * directly bound to the existing streamName, no draft-creation branch
 * needed since the gallery already exists. Mirrors
 * Media/episodeEdit/response.php's own shape.
 *
 * URL: /gallery/:publisherId/:galleryId/edit
 * Fills: content slot
 */
function Media_galleryEdit_response($params)
{
	if (!Q_Request::slotName('content')) {
		return;
	}

	$uri = Q_Dispatcher::uri();
	$publisherId = Q::ifset($uri, 'publisherId', Users::currentCommunityId(true));
	$galleryId = Q::ifset($uri, 'galleryId', null);
	if (!$galleryId) {
		throw new Q_Exception_RequiredField(array('field' => 'galleryId'));
	}

	$stream = Streams_Stream::select()->where(array(
		"publisherId" => $publisherId,
		"name" => array("$galleryId", "Media/gallery/$galleryId")
	))->fetchDbRow();
	if (empty($stream)) {
		throw new Q_Exception_MissingRow(array('table' => 'stream', 'criteria' => "publisherId=$publisherId, galleryId=$galleryId"));
	}

	$user = Users::loggedInUser(true);
	$gallery = Streams_Stream::fetch($user->id, $publisherId, $stream->name, true);
	if (!$gallery->testWriteLevel('edit')) {
		throw new Users_Exception_NotAuthorized();
	}

	$payment = $gallery->getAttribute('payment') ?: array();

	// Not auto-loaded app-wide -- needed client-side so the album editor
	// can add more photos via Q.Safecloud.Client.store() directly.
	Q_Response::addScript('{{Safecloud}}/js/Safecloud.js', 'head');
	Q_Response::addScript('{{Safecloud}}/js/Safecloud/DataTrees.js', 'head');
	$jetUrl = Q_Config::get('Safecloud', 'jetUrl',
		Q_Config::get('Q', 'node', 'url', Q_Request::baseUrl()));

	$text = Q_Text::get('Media/content');
	Q_Response::setSlot('title', Q::ifset($text, 'galleryEdit', 'PageTitle', 'Edit gallery'));

	$content = Q::view('Media/content/galleryEdit.php', array(
		'jetUrl' => $jetUrl,
		'publisherId' => $gallery->publisherId,
		'streamName' => $gallery->name,
		'title' => $gallery->title,
		'content' => $gallery->content,
		'categories' => $gallery->getAttribute('categories') ?: array(),
		'visibility' => $gallery->getAttribute('visibility') ?: 'public',
		'coverUrl' => $gallery->iconUrl(400),
		'onSiteUrl' => $gallery->url(),
		'priceGallery' => floatval(Q::ifset($payment, 'amount', 0))
	));
	Q_Response::setSlot('content', $content);
}
