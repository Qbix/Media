<?php
/**
 * Creates or publishes a Media/episodeAudio stream from an audio file
 * uploaded to Safecloud encrypted storage (see Media/audioUpload tool /
 * Safecloud/upload tool). A structural mirror of
 * Media/dropVideo/post.php — same create/publish split, same payment/
 * teaser/categories/relation logic — kept as its own file rather than
 * sharing dropVideo's functions, so building audio support can never
 * regress the already-working video path. See
 * plugins/Media/web/js/tools/audioUpload.js and that plan's own "do not
 * refactor dropVideo/post.php" note for why.
 *
 * Differences from dropVideo, driven purely by Media/episodeAudio being
 * its own Streams type (not an attribute-flavor of Media/episode):
 *  - Stores the safecloud reference under attributes.audio (not .video)
 *    and the duration under attributes.audioDuration (not .videoDuration).
 *  - No icon/thumbnail handling at create time — there's no video frame
 *    to grab; a fresh draft falls back to Media/episodeAudio's own
 *    type-level default icon until the creator picks real cover art via
 *    Media/episodeForm's enableCoverPicker() (wired from
 *    Media/audioUpload.js / Media/episodeEdit.js).
 *  - The channel relation uses relation type "Media/episodeAudio" (the
 *    stream's own real type), exactly the same pattern dropVideo uses
 *    for its own channel relation ("Media/episode") — not an artificial
 *    override, since the type itself is what differs here.
 *  - No relation into the site-wide "Media/episodes" hub — deliberately
 *    deferred (no site-wide "latest audio" page exists yet); this is
 *    also what keeps audio episodes out of /clips' "Most Recent"/"Most
 *    Viewed" sections and Media::mostViewedEpisodes(), which both gate
 *    on that exact relation.
 *
 * Two modes, distinguished by whether $_REQUEST.streamName is present —
 * see Media_dropVideo_post's own docblock for the full create/publish
 * rationale, identical here.
 *
 * @class HTTP
 * @method post
 * @param {array} [$_REQUEST] Parameters that can come from the request
 *   @param {string} [$_REQUEST.streamName] Existing episode's stream name —
 *     present means "publish/update", absent means "create a new draft".
 *   @param {string} [$_REQUEST.publisherId] Defaults to the logged-in user.
 *   @param {string} [$_REQUEST.title] Defaults to the uploaded file's name (create only)
 *   @param {string} [$_REQUEST.content] Optional description
 *   @param {string} [$_REQUEST.manifest] JSON-encoded Safecloud public manifest (create only)
 *   @param {string} [$_REQUEST.rootKey] Safecloud root decryption key, base64 (create only)
 *   @param {string} [$_REQUEST.categories] JSON-encoded array of bare interest names
 *   @param {string} [$_REQUEST.priceStream] One-time full-episode price, in credits.
 *   @param {string} [$_REQUEST.pricePerMinute] Price per minute listened, in credits.
 *   @param {string} [$_REQUEST.allowPerMinute] "1" if the creator checked "also allow per-minute"
 *   @param {string} [$_REQUEST.audioDuration] Audio length in seconds, if known
 *   @param {string} [$_REQUEST.visibility] "private" | "unlisted" | "public"
 *   @param {string} [$_REQUEST.allowTeaser] "1" if the creator checked "Allow teaser"
 *   @param {string} [$_REQUEST.teaserCapability] JSON-encoded grant-based teaser capability
 * @return {void}
 */
function Media_dropAudio_post($params = array())
{
	$params = array_merge($_REQUEST, $params);
	$publisherId = Q::ifset($params, 'publisherId', Users::loggedInUser(true)->id);
	$streamName = Q::ifset($params, 'streamName', null);

	// "Delete audio" for the upload form — lets the uploader abandon a
	// draft they haven't Saved yet (Media/episodeEdit's own "deleteVideo"
	// slot covers the already-published-episode case for either kind,
	// since Media::deleteEpisode() is attribute-generic).
	if (Q_Request::slotName('deleteAudio')) {
		Media::deleteEpisode($publisherId, $streamName, Users::loggedInUser(true));
		Q_Response::setSlot('deleteAudio', true);
		return;
	}

	// Same config/mechanism resolution as dropVideo — one config
	// (Media.episode.paymentMechanism) governs both kinds' upload forms.
	$mechanisms = Q_Config::get('Media', 'episode', 'paymentMechanism', array('perStream', 'perMinute'));
	$hasStream = in_array('perStream', $mechanisms);
	$hasMinute = in_array('perMinute', $mechanisms);

	$categoriesJson = Q::ifset($params, 'categories', null);
	$categories = $categoriesJson ? json_decode($categoriesJson, true) : array();
	if (!is_array($categories)) {
		$categories = array();
	}
	$categories = array_values(array_filter(array_map('strval', $categories)));

	$priceStreamInput = Q::ifset($params, 'priceStream', null);
	$priceStream = $hasStream
		? (is_numeric($priceStreamInput)
			? max(0, floatval($priceStreamInput))
			: floatval(Q_Config::get('Media', 'episode', 'payment', 'amount', 0)))
		: 0;

	if ($hasStream && $hasMinute) {
		// Per-minute derived from the full price and the audio's own
		// length — identical reasoning to dropVideo's own comment: a
		// tampered client field can't desync it from the real price.
		$allowPerMinute = filter_var(Q::ifset($params, 'allowPerMinute', false), FILTER_VALIDATE_BOOLEAN);
		$audioDuration = floatval(Q::ifset($params, 'audioDuration', 0));
		if ($allowPerMinute && $priceStream > 0 && $audioDuration > 0) {
			$durationMinutes = max(1, $audioDuration / 60);
			$pricePerMinute = round($priceStream / $durationMinutes, 2);
		} else {
			$pricePerMinute = 0;
		}
	} elseif ($hasMinute) {
		$pricePerMinuteInput = Q::ifset($params, 'pricePerMinute', null);
		$pricePerMinute = is_numeric($pricePerMinuteInput)
			? max(0, floatval($pricePerMinuteInput))
			: floatval(Q_Config::get('Media', 'episode', 'payment', 'perMinute', 0));
	} else {
		$pricePerMinute = 0;
	}

	$visibility = _Media_dropAudio_visibility(Q::ifset($params, 'visibility', null));

	if ($streamName) {
		$episode = _Media_dropAudio_publish(
			$publisherId, $streamName, $params, $categories, $priceStream, $pricePerMinute, $visibility
		);
	} else {
		$episode = _Media_dropAudio_createDraft($publisherId, $params, $categories, $priceStream, $pricePerMinute);
	}

	if (!$episode) {
		// needPayment/needCredits slots already set below — see dropVideo's
		// own identical early-return shape.
		return Q_Response::setSlot('stream', false);
	}

	Q_Response::setSlot('result', true);
	Q_Response::setSlot('stream', $episode->exportArray());
}

/**
 * @see _Media_dropVideo_visibility — identical validation.
 */
function _Media_dropAudio_visibility($visibility)
{
	$allowed = array('private', 'unlisted', 'public');
	return in_array($visibility, $allowed, true) ? $visibility : 'public';
}

/**
 * CREATE branch — see Media_dropAudio_post's docblock.
 * @return {Streams_Stream}
 */
function _Media_dropAudio_createDraft($publisherId, $params, $categories, $priceStream, $pricePerMinute)
{
	$user = Users::loggedInUser(true);
	if (!Media::checkUploadFeeBalance('audio', $user->id)) {
		$fee = Media::uploadFee('audio');
		Q_Response::setSlot('result', 'needPayment');
		Q_Response::setSlot('needCredits', array(
			'amount' => $fee['amount'] - Assets_Credits::amount(null, $user->id),
			'currency' => $fee['currency']
		));
		return null;
	}

	$manifestJson = Q::ifset($params, 'manifest', null);
	$rootKey = Q::ifset($params, 'rootKey', null);
	$manifest = $manifestJson ? json_decode($manifestJson, true) : null;
	$audioDuration = floatval(Q::ifset($params, 'audioDuration', 0));

	if (empty($manifest) || empty($rootKey)) {
		throw new Q_Exception_RequiredField(array('field' => 'manifest/rootKey'));
	}

	$title = trim((string) Q::ifset($params, 'title', ''));
	if ($title === '') {
		$title = Q::ifset($manifest, 'name', 'Untitled Audio Episode');
	}

	$rootCid = Q::ifset($manifest, 'rootCid', null);
	if (empty($rootCid)) {
		throw new Q_Exception_RequiredField(array('field' => 'manifest.rootCid'));
	}

	// Same reasoning as dropVideo's own comment: the full manifest is too
	// large for the attributes column, so it's persisted in a file keyed
	// by rootCid instead (Media::safecloudVideoWrite() is already
	// content-type-agnostic — see its own doc comment).
	Media::safecloudVideoWrite($rootCid, $manifest, $rootKey);

	$episode = Streams::create($publisherId, $publisherId, 'Media/episodeAudio', array(
		'title' => $title,
		'content' => Q::ifset($params, 'content', null),
		// Private at creation, exactly like a fresh video draft — only
		// the publisher can read it until the first Save/publish.
		'readLevel' => Streams::$READ_LEVEL['none'],
		'attributes' => array(
			'draft' => true,
			'visibility' => 'private',
			'audio' => array(
				'source' => 'safecloud',
				'rootCid' => $rootCid
			),
			'audioDuration' => $audioDuration,
			'categories' => $categories,
			'payment' => array(
				'currency' => 'credits',
				'amount' => $priceStream,
				'perMinute' => $pricePerMinute
			)
		)
		// no 'icon' set -> falls back to the Media/episodeAudio type's
		// own default icon (see config/plugin.json) until the creator
		// picks real cover art via episodeForm.js's enableCoverPicker().
	));

	return $episode;
}

/**
 * PUBLISH branch — see Media_dropAudio_post's docblock. Mirrors
 * _Media_dropVideo_publish() exactly, except for which attribute carries
 * the safecloud reference/duration and which relation type the channel
 * relation uses (see this file's own top comment).
 * @return {Streams_Stream}
 */
function _Media_dropAudio_publish($publisherId, $streamName, $params, $categories, $priceStream, $pricePerMinute, $visibility)
{
	$user = Users::loggedInUser(true);
	$episode = Streams_Stream::fetch($user->id, $publisherId, $streamName, true);
	if (!$episode->testWriteLevel('edit')) {
		throw new Users_Exception_NotAuthorized();
	}

	$wasDraft = (bool) $episode->getAttribute('draft');

	if ($wasDraft) {
		try {
			Media::chargeUploadFee('audio', $user->id, $publisherId, $streamName);
		} catch (Assets_Exception_NotEnoughCredits $e) {
			$fee = Media::uploadFee('audio');
			Q_Response::setSlot('result', 'needPayment');
			Q_Response::setSlot('needCredits', array(
				'amount' => $e->missing,
				'currency' => $fee['currency']
			));
			return null;
		}
	}

	$title = trim((string) Q::ifset($params, 'title', ''));
	if ($title !== '') {
		$episode->title = $title;
	}
	if (array_key_exists('content', $params)) {
		$episode->content = Q::ifset($params, 'content', '');
	}

	$episode->setAttribute('draft', false);
	$episode->setAttribute('visibility', $visibility);
	if ($wasDraft) {
		$episode->setAttribute('publishTime', time());
	}
	$episode->setAttribute('categories', $categories);
	$episode->setAttribute('payment', array(
		'currency' => 'credits',
		'amount' => $priceStream,
		'perMinute' => $pricePerMinute
	));

	// Teaser — identical mechanism to dropVideo's, keyed by rootCid
	// (Media::safecloudTeaserWrite() is already content-type-agnostic).
	$allowTeaser = filter_var(Q::ifset($params, 'allowTeaser', false), FILTER_VALIDATE_BOOLEAN);
	$episode->setAttribute('allowTeaser', $allowTeaser);
	$audio = $episode->getAttribute('audio') ?: array();
	$rootCid = Q::ifset($audio, 'rootCid', null);
	if ($rootCid) {
		if ($allowTeaser) {
			$teaserCapabilityJson = Q::ifset($params, 'teaserCapability', null);
			$teaserCapability = $teaserCapabilityJson ? json_decode($teaserCapabilityJson, true) : null;
			if ($teaserCapability) {
				Media::safecloudTeaserWrite($rootCid, $teaserCapability);
			}
		} else {
			Media::safecloudTeaserWrite($rootCid, null);
		}
	}

	// "Allow people to share a clip" — same switch as dropVideo's, same
	// meaning (Media/clip/preview.js's composer / Media_clip_post's
	// server-side re-check don't care which Streams type the episode is).
	$episode->setAttribute('allowClips', filter_var(Q::ifset($params, 'allowClips', false), FILTER_VALIDATE_BOOLEAN));

	// Same readLevel handling (and the same ->readLevel direct-property
	// gotcha dropVideo's own comment documents) as video.
	$episode->readLevel = ($visibility === 'private')
		? Streams::$READ_LEVEL['none']
		: Streams::$READ_LEVEL['max'];

	$episode->save();

	$communityId = Users::communityId();
	$weight = time();

	// Unlike dropVideo, deliberately no relation into the site-wide
	// "Media/episodes" hub — no site-wide "latest audio" page exists yet
	// (see this file's own top comment and the plan's "Explicitly
	// deferred" section). This is also what keeps audio out of /clips'
	// "Most Recent"/"Most Viewed" sections, which both gate on exactly
	// that relation.

	// Category search hub — shared with video, deliberately: a category
	// like "Comedy" reasonably spans both kinds, and Streams/related's
	// own preview resolution already picks the right per-item tool
	// (Media/episode/preview vs Media/episodeAudio/preview) by each
	// item's own type regardless of which hub surfaced it.
	if ($categories) {
		$hub = Streams::fetchOne('Streams', 'Streams', 'Streams/search/all', true);
		if ($hub) {
			foreach ($categories as $category) {
				Media::ensureStreamRelation(
					$episode, $hub->publisherId, $hub->name,
					'attribute/categories=' . $category,
					$visibility === 'public', $weight
				);
			}
		}
	}

	// Uploader's own channel — relation type is the stream's own real
	// type ("Media/episodeAudio"), exactly the same pattern dropVideo
	// uses for its own channel relation ("Media/episode") — this is what
	// lets the channel's "Audios" tab (Media/channel tool) cleanly
	// separate from "Videos" without touching any video data.
	Streams::fetchOneOrCreate($publisherId, $publisherId, 'Media/channel/main', array(
		'fields' => array('title' => Media::channelDefaultTitle($publisherId))
	));
	Media::ensureStreamRelation(
		$episode, $publisherId, 'Media/channel/main', 'Media/episodeAudio',
		$visibility !== 'private', $weight
	);

	// Chat thread — bookkeeping, unaffected by visibility, related once.
	if ($wasDraft) {
		$episode->relateTo((object) array("publisherId" => $communityId, "name" => "Streams/chats/main"), $episode->type, $communityId, array(
			'skipAccess' => true,
			'weight' => $weight
		));
	}

	return $episode;
}
