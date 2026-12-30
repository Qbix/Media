<?php
/**
 * Shows one Media/gallery's own page, resolving it from the URI and
 * dispatching Media/gallery/response/column (the gating/disclosure logic
 * lives there -- see that file). Mirrors Media/clip/response.php's own
 * two-column shape: a left "sibling galleries" column (the opened gallery's
 * own channel -- see Media/galleries/response/column.php) plus the gallery
 * column itself on the right, exactly like a clip's own "clips" + "clip"
 * pair -- so a direct gallery URL renders via Q/columns with both, the same
 * as a direct clip URL does, instead of the gallery tool alone.
 *
 * URL: /gallery/:publisherId/:galleryId
 * Fills: content, column slots
 */
function Media_gallery_response($params)
{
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
		throw new Exception("Gallery not found");
	}

	$params['publisherId'] = $publisherId;
	$params['stream'] = $stream;
	$params['streamName'] = $stream->name;

	$text = Q_Text::get('Media/content');
	$galleriesColumn = Q::event('Media/galleries/response/column', compact('publisherId'));
	Media::$columns = array(
		'galleries' => array(
			'title' => Q::ifset($text, 'gallery', 'Galleries', 'Photos'),
			'column' => $galleriesColumn,
			'columnClass' => 'Media_column_galleries'
		)
	);

	$galleryColumn = Q::event('Media/gallery/response/column', $params);
	Media::$columns['gallery'] = array(
		'title' => $stream->title,
		'column' => $galleryColumn,
		'columnClass' => 'Media_column_gallery'
	);

	Q_Response::setSlot('title', $stream->title);
	Q_Response::setSlot('column', $galleryColumn);

	if (Q_Request::slotName('content')) {
		$content = Q::view('Media/content/columns.php', $params);
		Q_Response::setSlot('content', $content);
	}
	return true;
}
