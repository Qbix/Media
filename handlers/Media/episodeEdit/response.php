<?php
/**
 * Lets an episode's creator edit its title/description/categories/price —
 * the same Media/episodeForm UI Media/videoUpload's step 2 uses, pre-filled
 * from the episode's saved attributes. Reached from the "Edit video" button
 * Media/clip.js shows under the video player, creator-only.
 *
 * URL: /clip/:publisherId/:clipId/edit
 * Fills: content slot
 */
function Media_episodeEdit_response($params)
{
	if (!Q_Request::slotName('content')) {
		// An AJAX request for some other slot (e.g. episodeEdit/post.php's
		// "deleteVideo") doesn't carry :clipId in the URI the way the page's
		// own GET route does — nothing here is relevant to it.
		return;
	}

	$uri = Q_Dispatcher::uri();
	$publisherId = Q::ifset($uri, 'publisherId', Users::currentCommunityId(true));
	$clipId = Q::ifset($uri, 'clipId', null);
	if (!$clipId) {
		throw new Q_Exception_RequiredField(array('field' => 'clipId'));
	}

	// Same candidate-name resolution Media_clip_response uses, so this
	// route accepts the exact same URLs Media/clip.js's "Edit video" link
	// (tool.stream.url() + "/edit") produces -- for either a Media/episode
	// or a Media/episodeAudio stream.
	$stream = Streams_Stream::select()->where(array(
		"publisherId" => $publisherId,
		"name" => array("$clipId", "Media/clip/$clipId", "Media/episode/$clipId", "Media/episodeAudio/$clipId")
	))->fetchDbRow();
	if (empty($stream)) {
		throw new Q_Exception_MissingRow(array('table' => 'stream', 'criteria' => "publisherId=$publisherId, clipId=$clipId"));
	}

	$user = Users::loggedInUser(true);
	$episode = Streams_Stream::fetch($user->id, $publisherId, $stream->name, true);
	if (!$episode->testWriteLevel('edit')) {
		throw new Users_Exception_NotAuthorized();
	}

	// "audio" presence (not $episode->type) is the ground truth for which
	// kind this episode is -- works the same whether the type ends up
	// being "Media/episode" or "Media/episodeAudio".
	$kind = $episode->getAttribute('audio') ? 'audio' : 'video';
	$media = ($kind === 'audio')
		? ($episode->getAttribute('audio') ?: array())
		: ($episode->getAttribute('video') ?: array());
	$rootCid = Q::ifset($media, 'rootCid', null);
	$safecloud = $rootCid ? Media::safecloudVideoRead($rootCid) : null;
	$action = ($kind === 'audio') ? 'Media/dropAudio' : 'Media/dropVideo';
	// Passed through to Media/episodeForm under the same "videoDuration"
	// key either way -- see Media/episodeForm.js's own doc comment: that
	// field is really just "the media's duration in seconds," named for
	// its first (video) caller.
	$duration = ($kind === 'audio')
		? floatval($episode->getAttribute('audioDuration', 0))
		: floatval($episode->getAttribute('videoDuration', 0));

	$payment = $episode->getAttribute('payment') ?: array();
	$mechanisms = Q_Config::get('Media', 'episode', 'paymentMechanism', array('perStream', 'perMinute'));
	$hasStream = in_array('perStream', $mechanisms);
	$hasMinute = in_array('perMinute', $mechanisms);
	// Only meaningful in the "both" case — a nonzero saved perMinute price
	// there can only have come from the "allow per-minute" checkbox having
	// been checked (see Media/dropVideo/post.php's derivation), so that's
	// the faithful way to reconstruct the checkbox's own initial state.
	$allowPerMinute = ($hasStream && $hasMinute && floatval(Q::ifset($payment, 'perMinute', 0)) > 0);

	// Not auto-loaded app-wide — needed client-side for
	// Q.Safecloud.Client.createShareLink (the standalone-player link).
	Q_Response::addScript('{{Safecloud}}/js/Safecloud.js', 'head');
	Q_Response::addScript('{{Safecloud}}/js/Safecloud/DataTrees.js', 'head');

	// Falls back to Qbix's own node server (see
	// Media/dropVideo/response.php's identical fallback for why).
	$jetUrl = Q_Config::get('Safecloud', 'jetUrl',
		Q_Config::get('Q', 'node', 'url', Q_Request::baseUrl()));

	$text = Q_Text::get('Media/content');
	Q_Response::setSlot('title', Q::ifset($text, 'episodeEdit', 'PageTitle',
		$kind === 'audio' ? 'Edit audio episode' : 'Edit video'));

	$content = Q::view('Media/content/episodeEdit.php', array(
		'jetUrl' => $jetUrl,
		'kind' => $kind,
		'action' => $action,
		'publisherId' => $episode->publisherId,
		'streamName' => $episode->name,
		'title' => $episode->title,
		'content' => $episode->content,
		'categories' => $episode->getAttribute('categories') ?: array(),
		'visibility' => $episode->getAttribute('visibility') ?: 'public',
		'posterUrl' => $episode->iconUrl(400),
		'onSiteUrl' => $episode->url(),
		'videoDuration' => $duration,
		'priceStream' => floatval(Q::ifset($payment, 'amount', 0)),
		'pricePerMinute' => floatval(Q::ifset($payment, 'perMinute', 0)),
		'allowPerMinute' => $allowPerMinute,
		'allowTeaser' => (bool) $episode->getAttribute('allowTeaser'),
		'allowClips' => (bool) $episode->getAttribute('allowClips'),
		'manifest' => $safecloud ? $safecloud['manifest'] : null,
		'rootKey' => $safecloud ? $safecloud['rootKey'] : null
	));
	Q_Response::setSlot('content', $content);
}
