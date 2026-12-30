<?php
/**
 * The security-critical disclosure gate for a Media/gallery's photos.
 * Mirrors Media/clip/response/column.php's own payment-gating structure,
 * extended to N independent photos (each its own Safecloud rootCid) in one
 * response instead of one video: for each related Media/galleryPhoto,
 * independently decide whether THIS viewer gets its real manifest/rootKey
 * (teaser photos always; everything once fully paid; everything to the
 * owner) or nothing at all -- not even the rootCid reference, so a locked
 * photo can never be probed/queried client-side either.
 */
function Media_gallery_response_column(&$params, &$result)
{
	$url = Q_Request::url();
	$stream = $params['stream'];
	$loggedInUser = Users::loggedInUser(false, false);
	$isPublisher = $loggedInUser && $loggedInUser->id === $stream->publisherId;

	// Private gate -- checked FIRST, before metas/payment/any photo
	// disclosure, same structure as Media_clip_response_column's own gate.
	if (!$isPublisher && !$stream->testReadLevel('see')) {
		$text = Q_Text::get('Media/content');
		Q_Response::setSlot('title', Q::ifset($text, 'gallery', 'PrivateGalleryTitle', 'Private gallery'));
		return "<div class='Media_gallery_private' style='padding:64px 24px;text-align:center;"
			. "color:#888;font-size:15px;'>" . Q_Html::text(
				Q::ifset($text, 'gallery', 'PrivateGallery', 'This gallery is private.')) . "</div>";
	}

	$title = $stream->title;
	$description = $stream->content;
	$image = $stream->iconUrl("400");

	Q_Response::setCommonMetas(compact('title', 'description', 'image', 'url'));
	Q_Response::setSlot('title', $title);
	Q_Response::addStylesheet("{{Media}}/css/columns/gallery.css");

	// Reused as-is, zero modification -- keyed by publisherId/streamName/
	// attributes.payment, not by stream type (see Media::episodePaymentStatus's
	// own doc comment).
	$status = Media::episodePaymentStatus($stream, $loggedInUser ? $loggedInUser->id : null);
	$hasPrice = $status['perStreamAmount'] > 0;
	$paymentRequired = $hasPrice && !$status['fullyPaid'];

	Q_Response::setScriptData('Q.plugins.Media.gallery.payment', array(
		'required' => $paymentRequired,
		'upsell' => $paymentRequired ? array(
			'amount' => $status['remaining'],
			'currency' => $status['currency']
		) : null,
		'currency' => $status['currency']
	));

	// Not auto-loaded app-wide -- needed here so Q.Safecloud.* exists
	// client-side (see Media/dropVideo/response.php's identical reasoning).
	Q_Response::addScript('{{Safecloud}}/js/Safecloud.js', 'head');
	Q_Response::addScript('{{Safecloud}}/js/Safecloud/DataTrees.js', 'head');
	Q_Response::setScriptData('Q.plugins.Media.gallery.jetUrl',
		Q_Config::get('Safecloud', 'jetUrl',
			Q_Config::get('Q', 'node', 'url', Q_Request::baseUrl())));

	// Fetch related Media/galleryPhoto children, server-side, and build ONE
	// array with per-photo disclosure already decided -- this is the single
	// security-critical loop; everything downstream (client JS) only ever
	// sees what this loop decided to include.
	list($relations, $relatedPhotos) = Streams::related(
		$loggedInUser ? $loggedInUser->id : '', $stream->publisherId, $stream->name, true,
		array('type' => 'Media/galleryPhoto', 'orderBy' => true)
	);

	$photos = array();
	foreach ($relatedPhotos as $photo) {
		$isTeaser = (bool) $photo->getAttribute('teaser');
		$disclose = $isTeaser || !$paymentRequired || $isPublisher;

		$entry = array(
			'publisherId' => $photo->publisherId,
			'streamName' => $photo->name,
			// The plain, clear-or-blurred preview baked in at upload time --
			// always safe to send regardless of lock state (see
			// Media/galleryPhoto/preview.js's composer).
			'icon' => $photo->iconUrl(400),
			'teaser' => $isTeaser,
			'locked' => !$disclose
		);

		if ($disclose) {
			$photoAttr = $photo->getAttribute('photo');
			$rootCid = Q::ifset($photoAttr, 'rootCid', null);
			$safecloudPhoto = $rootCid ? Media::safecloudVideoRead($rootCid) : null;
			if ($safecloudPhoto) {
				// The ONLY branch that ever sends manifest/rootKey to the client.
				$entry['manifest'] = $safecloudPhoto['manifest'];
				$entry['rootKey'] = $safecloudPhoto['rootKey'];
			}
		}
		// else: no manifest, no rootKey, no rootCid at all -- a locked
		// photo's Safecloud reference must never reach a client that
		// hasn't earned it, same "withhold the key, don't just hide the
		// player" principle Media/clip/response/column.php's own payment
		// gate uses.

		$photos[] = $entry;
	}
	Q_Response::setScriptData('Q.plugins.Media.gallery.photos', $photos);

	$galleryParams = array_merge(array(
		'publisherId' => $stream->publisherId,
		'streamName' => $stream->name,
		'isOwner' => $isPublisher
	), Q::ifset($params, "galleryParams", array()));

	return Q::view('Media/column/gallery.php', compact('galleryParams'));
}
