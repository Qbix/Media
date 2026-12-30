<?php
/**
 * Creates/updates a Media/gallery stream and its Media/galleryPhoto
 * children from photos uploaded to Safecloud encrypted storage -- one
 * independent Safecloud upload per photo (see Media/galleryUpload tool /
 * Safecloud's Q.Safecloud.Client.store(), called directly by
 * Media/galleryPhoto/preview.js's composer).
 *
 * Several modes, distinguished by which fields/slots are present:
 *
 *  - CREATE GALLERY + FIRST PHOTO (no $_REQUEST.streamName, manifest+rootKey
 *    present): called right after the first photo's Safecloud upload
 *    finishes. Creates the gallery immediately as a draft
 *    (attributes.draft = true, attributes.visibility = 'private',
 *    readLevel = none) and creates+relates the first Media/galleryPhoto
 *    child in the same call -- mirrors Media/dropVideo's own "create a
 *    working draft before the details form is filled in" reasoning,
 *    extended here to "first photo" since a gallery's defining
 *    interaction is managing several photos, not one file.
 *
 *  - ADD PHOTO (streamName present, manifest+rootKey present, no "publish"
 *    field): creates+relates one more Media/galleryPhoto child into the
 *    existing (draft or already-published) gallery.
 *
 *  - PUBLISH (streamName present, $_REQUEST.publish truthy, no
 *    manifest/rootKey): updates title/content/categories/priceGallery/
 *    visibility, clears the draft flag, and applies every
 *    visibility-dependent relation (Media/galleries, the category search
 *    hub, the uploader's channel) -- re-applied on EVERY publish call, not
 *    just the first, exactly like Media/dropVideo/post.php's own publish
 *    branch, for the same reason (changing visibility later must actually
 *    take effect). Also cascades the gallery's own readLevel to every
 *    related photo.
 *
 *  - TEASER TOGGLE ("teaser" slot): flips one photo's free/teaser flag,
 *    independent of publish -- the owner can do this before OR after the
 *    gallery is first published.
 *
 *  - DELETE PHOTO / DELETE GALLERY ("deletePhoto"/"deleteGallery" slots):
 *    let the owner discard a single photo, or abandon the whole gallery,
 *    before (or after) publishing -- same "slot on the same action"
 *    pattern as Media/dropVideo's own "deleteVideo" slot (see
 *    Media/webrtc/post.php for the established precedent).
 *
 *  - PHOTO KEY ("photoKey" slot): lets the owner decrypt-and-view their OWN
 *    full-resolution photo while editing, instead of the blurred-unless-
 *    teaser placeholder baked into the stream's icon (which must stay
 *    blurred -- it's also what a non-paying viewer's locked thumbnail uses,
 *    see Media/gallery/response/column.php). Same owner-sees-their-own-
 *    content reasoning as Media::episodePaymentStatus()'s $isOwner check
 *    for video, just as an on-demand fetch here instead of a response-time
 *    disclosure, since the editor needs it for a stream it already has
 *    (not a freshly-rendered page).
 *
 * @class HTTP
 * @method post
 * @param {array} [$_REQUEST]
 *   @param {string} [$_REQUEST.streamName] Existing gallery's stream name --
 *     absent means "create a new draft gallery".
 *   @param {string} [$_REQUEST.publisherId] Defaults to the logged-in user.
 *   @param {string} [$_REQUEST.title] Gallery title (create/publish only)
 *   @param {string} [$_REQUEST.content] Optional description (create/publish only)
 *   @param {string} [$_REQUEST.coverPhoto] "data:image/jpeg;base64,..." data
 *     URL of the always-public cover photo -- NOT one of the paid photos,
 *     stored plain via the same Q_Image::postNewImage() path every stream
 *     icon upload goes through. Optional on create or publish.
 *   @param {string} [$_REQUEST.manifest] JSON-encoded Safecloud public
 *     manifest for ONE photo (create / add-photo only)
 *   @param {string} [$_REQUEST.rootKey] Safecloud root decryption key for
 *     that one photo, base64 (create / add-photo only)
 *   @param {string} [$_REQUEST.previewThumbnail] "data:image/jpeg;base64,..."
 *     data URL of a plain, unencrypted preview -- clear if the owner
 *     flagged this photo as a teaser, deliberately blurred otherwise
 *     (generated client-side, before encryption -- see
 *     Media/galleryPhoto/preview.js). Used as the photo's icon.
 *   @param {string} [$_REQUEST.teaser] "1" if this photo should always be
 *     freely viewable (create / add-photo / teaser-toggle)
 *   @param {string} [$_REQUEST.categories] JSON-encoded array of bare
 *     interest names (publish only)
 *   @param {string} [$_REQUEST.priceGallery] One-time price, in credits, to
 *     unlock every non-teaser photo. 0 or absent means free (publish only)
 *   @param {string} [$_REQUEST.visibility] "private" | "unlisted" | "public"
 *     (publish only)
 *   @param {string} [$_REQUEST.publish] Truthy marks this as the PUBLISH call
 *   @param {string} [$_REQUEST.photoStreamName] Which photo -- teaser-toggle
 *     / deletePhoto / photoKey slots only
 * @return {void}
 */
function Media_dropGallery_post($params = array())
{
	$params = array_merge($_REQUEST, $params);
	$publisherId = Q::ifset($params, 'publisherId', Users::loggedInUser(true)->id);
	$streamName = Q::ifset($params, 'streamName', null);

	if (Q_Request::slotName('deleteGallery')) {
		Media::deleteGallery($publisherId, $streamName, Users::loggedInUser(true));
		Q_Response::setSlot('deleteGallery', true);
		return;
	}

	if (Q_Request::slotName('deletePhoto')) {
		$photoStreamName = Q::ifset($params, 'photoStreamName', null);
		_Media_dropGallery_deletePhoto($publisherId, $streamName, $photoStreamName, Users::loggedInUser(true));
		Q_Response::setSlot('deletePhoto', true);
		return;
	}

	if (Q_Request::slotName('teaser')) {
		$photoStreamName = Q::ifset($params, 'photoStreamName', null);
		$teaser = filter_var(Q::ifset($params, 'teaser', false), FILTER_VALIDATE_BOOLEAN);
		_Media_dropGallery_teaserToggle($publisherId, $photoStreamName, $teaser, Users::loggedInUser(true));
		Q_Response::setSlot('teaser', true);
		return;
	}

	if (Q_Request::slotName('photoKey')) {
		$photoStreamName = Q::ifset($params, 'photoStreamName', null);
		$photoKey = _Media_dropGallery_photoKey($publisherId, $photoStreamName, Users::loggedInUser(true));
		Q_Response::setSlot('photoKey', $photoKey);
		return;
	}

	$publish = filter_var(Q::ifset($params, 'publish', false), FILTER_VALIDATE_BOOLEAN);

	if ($publish) {
		Q_Valid::requireFields(array('streamName'), $params, true);

		$categoriesJson = Q::ifset($params, 'categories', null);
		$categories = $categoriesJson ? json_decode($categoriesJson, true) : array();
		if (!is_array($categories)) {
			$categories = array();
		}
		$categories = array_values(array_filter(array_map('strval', $categories)));

		$priceGalleryInput = Q::ifset($params, 'priceGallery', null);
		$priceGallery = is_numeric($priceGalleryInput)
			? max(0, floatval($priceGalleryInput))
			: floatval(Q_Config::get('Media', 'gallery', 'payment', 'amount', 0));

		$visibility = _Media_dropGallery_visibility(Q::ifset($params, 'visibility', null));

		$gallery = _Media_dropGallery_publish(
			$publisherId, $streamName, $params, $categories, $priceGallery, $visibility
		);
		if (!$gallery) {
			// needPayment/needCredits slots already set below — same
			// early-return shape as Media/dropVideo/post.php.
			Q_Response::setSlot('stream', false);
			return;
		}
		Q_Response::setSlot('result', true);
		Q_Response::setSlot('stream', $gallery->exportArray());
		return;
	}

	if ($streamName) {
		// ADD PHOTO into an existing gallery
		$user = Users::loggedInUser(true);
		$gallery = Streams_Stream::fetch($user->id, $publisherId, $streamName, true);
		if (!$gallery->testWriteLevel('edit')) {
			throw new Users_Exception_NotAuthorized();
		}
		$photo = _Media_dropGallery_createPhoto($gallery, $params);
		Q_Response::setSlot('result', true);
		Q_Response::setSlot('stream', $gallery->exportArray());
		Q_Response::setSlot('photo', $photo->exportArray());
		return;
	}

	// CREATE GALLERY + FIRST PHOTO
	$gallery = _Media_dropGallery_createDraft($publisherId, $params);
	if (!$gallery) {
		// needPayment/needCredits slots already set below — same
		// early-return shape as Media/dropVideo/post.php. The fee is
		// per-gallery (checked once here), not per-photo — add-photo calls
		// (the other branch above) never re-check it.
		Q_Response::setSlot('stream', false);
		return;
	}
	$photo = _Media_dropGallery_createPhoto($gallery, $params);
	Q_Response::setSlot('result', true);
	Q_Response::setSlot('stream', $gallery->exportArray());
	Q_Response::setSlot('photo', $photo->exportArray());
}

/**
 * Validates a visibility value from the client, defaulting to "public" --
 * never trust an unrecognized value into readLevel/relation logic below.
 * Mirrors Media/dropVideo/post.php's own _Media_dropVideo_visibility().
 * @return {string} "private" | "unlisted" | "public"
 */
function _Media_dropGallery_visibility($visibility)
{
	$allowed = array('private', 'unlisted', 'public');
	return in_array($visibility, $allowed, true) ? $visibility : 'public';
}

/**
 * CREATE branch -- creates the draft Media/gallery stream itself (not yet
 * any photo -- see _Media_dropGallery_createPhoto(), called separately
 * right after this by Media_dropGallery_post()). A draft is always
 * genuinely Private (readLevel 'none', not just unlisted from any listing)
 * exactly like a freshly-uploaded Media/episode draft.
 * @return {Streams_Stream}
 */
function _Media_dropGallery_createDraft($publisherId, $params)
{
	$user = Users::loggedInUser(true);
	if (!Media::checkUploadFeeBalance('photo', $user->id)) {
		$fee = Media::uploadFee('photo');
		Q_Response::setSlot('result', 'needPayment');
		Q_Response::setSlot('needCredits', array(
			'amount' => $fee['amount'] - Assets_Credits::amount(null, $user->id),
			'currency' => $fee['currency']
		));
		return null;
	}

	$title = trim((string) Q::ifset($params, 'title', ''));
	if ($title === '') {
		$title = 'Untitled Gallery';
	}

	$gallery = Streams::create($publisherId, $publisherId, 'Media/gallery', array(
		'title' => $title,
		'content' => Q::ifset($params, 'content', null),
		'readLevel' => Streams::$READ_LEVEL['none'],
		'attributes' => array(
			'draft' => true,
			'visibility' => 'private',
			'categories' => array(),
			'payment' => array(
				'currency' => 'credits',
				'amount' => 0
			)
		)
	));

	$coverPhoto = Q::ifset($params, 'coverPhoto', null);
	if ($coverPhoto) {
		_Media_dropGallery_setCoverPhoto($gallery, $coverPhoto);
		$gallery = Streams_Stream::fetch($publisherId, $publisherId, $gallery->name, true);
	}

	return $gallery;
}

/**
 * Shared by both the create-draft call (first photo) and every later
 * add-photo call. Persists {manifest, rootKey} via
 * Media::safecloudVideoWrite() (content-type-agnostic despite the name --
 * see its own doc comment) and creates+relates one Media/galleryPhoto
 * child, inheriting the gallery's current readLevel -- a gallery's photos
 * are never individually more/less restricted than the gallery itself;
 * teaser/payment disclosure is enforced at the response layer instead (see
 * Media/gallery/response/column.php).
 * @return {Streams_Stream}
 */
function _Media_dropGallery_createPhoto($gallery, $params)
{
	$manifestJson = Q::ifset($params, 'manifest', null);
	$rootKey = Q::ifset($params, 'rootKey', null);
	$manifest = $manifestJson ? json_decode($manifestJson, true) : null;

	if (empty($manifest) || empty($rootKey)) {
		throw new Q_Exception_RequiredField(array('field' => 'manifest/rootKey'));
	}
	$rootCid = Q::ifset($manifest, 'rootCid', null);
	if (empty($rootCid)) {
		throw new Q_Exception_RequiredField(array('field' => 'manifest.rootCid'));
	}

	Media::safecloudVideoWrite($rootCid, $manifest, $rootKey);

	$teaser = filter_var(Q::ifset($params, 'teaser', false), FILTER_VALIDATE_BOOLEAN);

	$photo = Streams::create($gallery->publisherId, $gallery->publisherId, 'Media/galleryPhoto', array(
		'title' => Q::ifset($manifest, 'name', 'Photo'),
		'readLevel' => $gallery->readLevel,
		'attributes' => array(
			'photo' => array(
				'source' => 'safecloud',
				'rootCid' => $rootCid
			),
			'teaser' => $teaser
		)
	), array('relate' => array(
		'publisherId' => $gallery->publisherId,
		'streamName' => $gallery->name,
		'type' => 'Media/galleryPhoto',
		'weight' => microtime(true)
	)));

	// Maintained incrementally (see _Media_dropGallery_deletePhoto()'s
	// matching decrement) so Media/gallery/preview.js can show a photo
	// count on each card without an extra Streams/related request per
	// gallery just to count its children.
	$gallery->setAttribute('photoCount', (int) $gallery->getAttribute('photoCount', 0) + 1);
	$gallery->save();

	// The plain, unencrypted preview (clear-or-blurred, decided client-side
	// before encryption -- see Media/galleryPhoto/preview.js) -- same
	// Q_Image::postNewImage() path every other stream icon upload in this
	// app goes through (see Media/dropVideo/post.php's videoThumbnail
	// handling for the identical pattern). Re-fetch afterward since that
	// path saves to a separate PHP object instance, not this one.
	$previewDataUrl = Q::ifset($params, 'previewThumbnail', null);
	if ($previewDataUrl) {
		Q_Image::postNewImage(array(
			'icon' => array(
				'data' => $previewDataUrl,
				'path' => 'Q' . DS . 'uploads' . DS . 'Streams',
				'subpath' => Q_Utils::splitId($gallery->publisherId) . DS . $photo->name . DS . 'icon' . DS . time()
			),
			'save' => 'Media/galleryPhoto'
		));
		$photo = Streams_Stream::fetch($gallery->publisherId, $gallery->publisherId, $photo->name, true);
	}

	return $photo;
}

/**
 * Sets the gallery's own icon from an always-public, unencrypted cover
 * photo the owner uploaded explicitly -- NOT one of the paid photos (see
 * Media_dropGallery_post's own docblock, decision confirmed with the user:
 * the cover is a separate upload, reusing the same plain icon pipeline
 * every stream's icon already goes through).
 */
function _Media_dropGallery_setCoverPhoto($gallery, $coverPhotoDataUrl)
{
	Q_Image::postNewImage(array(
		'icon' => array(
			'data' => $coverPhotoDataUrl,
			'path' => 'Q' . DS . 'uploads' . DS . 'Streams',
			'subpath' => Q_Utils::splitId($gallery->publisherId) . DS . $gallery->name . DS . 'icon' . DS . time()
		),
		'save' => 'Media/gallery'
	));
}

/**
 * PUBLISH branch -- see Media_dropGallery_post's docblock. Updates an
 * existing gallery (draft or already-published -- Media/galleryEdit reuses
 * this same path) with the final details. Visibility is re-applied on
 * every save, not just the first publish, mirroring
 * Media/dropVideo/post.php's own _Media_dropVideo_publish() exactly.
 * @return {Streams_Stream}
 */
function _Media_dropGallery_publish($publisherId, $streamName, $params, $categories, $priceGallery, $visibility)
{
	$user = Users::loggedInUser(true);
	$gallery = Streams_Stream::fetch($user->id, $publisherId, $streamName, true);
	if (!$gallery->testWriteLevel('edit')) {
		throw new Users_Exception_NotAuthorized();
	}

	$wasDraft = (bool) $gallery->getAttribute('draft');

	if ($wasDraft) {
		try {
			Media::chargeUploadFee('photo', $user->id, $publisherId, $streamName);
		} catch (Assets_Exception_NotEnoughCredits $e) {
			$fee = Media::uploadFee('photo');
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
		$gallery->title = $title;
	}
	if (array_key_exists('content', $params)) {
		$gallery->content = Q::ifset($params, 'content', '');
	}

	$gallery->setAttribute('draft', false);
	$gallery->setAttribute('visibility', $visibility);
	if ($wasDraft) {
		$gallery->setAttribute('publishTime', time());
	}
	$gallery->setAttribute('categories', $categories);
	$gallery->setAttribute('payment', array(
		'currency' => 'credits',
		'amount' => $priceGallery
	));

	// Private = only the publisher can read at all. Unlisted/Public both
	// stay fully readable via direct link; what differs is purely which
	// places the gallery gets related into, below. Direct property
	// assignment, not ->set() -- see Media/dropVideo/post.php's own
	// extensive comment on why ->set() silently no-ops on a real column.
	$gallery->readLevel = ($visibility === 'private')
		? Streams::$READ_LEVEL['none']
		: Streams::$READ_LEVEL['max'];

	$coverPhoto = Q::ifset($params, 'coverPhoto', null);
	if ($coverPhoto) {
		_Media_dropGallery_setCoverPhoto($gallery, $coverPhoto);
	}

	$gallery->save();

	// Cascade readLevel to every related photo -- see this function's own
	// doc comment and _Media_dropGallery_createPhoto()'s.
	list(, $relatedPhotos) = Streams::related(
		$publisherId, $publisherId, $gallery->name, true,
		array('type' => 'Media/galleryPhoto', 'skipAccess' => true)
	);
	foreach ($relatedPhotos as $photo) {
		if ($photo->readLevel != $gallery->readLevel) {
			$photo->readLevel = $gallery->readLevel;
			$photo->save();
		}
	}

	$communityId = Users::communityId();
	$weight = time();

	// Site-wide galleries listing -- Public only. No fetchOneOrCreate() step
	// here -- Streams::relate()/relateTo() DOES require its target to
	// already exist as a real row (confirmed live: it throws
	// Q_Exception_MissingRow otherwise), so calling fetchOneOrCreate() on an
	// unregistered stream name (no "type" to fall back to) isn't a fix, it
	// just trades one exception for another. "Media/episodes" only ever
	// works here because scripts/Media/0.1-Streams.sql.php creates that
	// Streams/category row once, at install time -- see
	// scripts/Media/0.4.6-Streams.sql.php, which does the same for
	// "Media/galleries".
	_Media_dropGallery_ensureRelation(
		$gallery, $communityId, "Media/galleries", $gallery->type,
		$visibility === 'public', $weight
	);

	// Category search hub -- Public only.
	if ($categories) {
		$searchHub = Streams::fetchOne('Streams', 'Streams', 'Streams/search/all', true);
		if ($searchHub) {
			foreach ($categories as $category) {
				_Media_dropGallery_ensureRelation(
					$gallery, $searchHub->publisherId, $searchHub->name,
					'attribute/categories=' . $category,
					$visibility === 'public', $weight
				);
			}
		}
	}

	// Uploader's own channel -- Unlisted and Public, hidden for Private
	// (same semantics Media/dropVideo/post.php uses for episodes).
	Streams::fetchOneOrCreate($publisherId, $publisherId, 'Media/channel/main', array(
		'fields' => array('title' => Media::channelDefaultTitle($publisherId))
	));
	_Media_dropGallery_ensureRelation(
		$gallery, $publisherId, 'Media/channel/main', 'Media/gallery',
		$visibility !== 'private', $weight
	);

	// Chat thread -- bookkeeping, unaffected by visibility, related once.
	if ($wasDraft) {
		$gallery->relateTo((object) array("publisherId" => $communityId, "name" => "Streams/chats/main"), $gallery->type, $communityId, array(
			'skipAccess' => true,
			'weight' => $weight
		));
	}

	return $gallery;
}

/**
 * Relates or unrelates $gallery to/from a single (toPublisherId,
 * toStreamName, type) target so it matches $shouldBeRelated. Mirrors
 * Media/dropVideo/post.php's own _Media_dropVideo_ensureRelation().
 */
function _Media_dropGallery_ensureRelation($gallery, $toPublisherId, $toStreamName, $type, $shouldBeRelated, $weight)
{
	$existing = Streams_RelatedTo::select()->where(array(
		"toPublisherId" => $toPublisherId,
		"toStreamName" => $toStreamName,
		"type" => $type,
		"fromPublisherId" => $gallery->publisherId,
		"fromStreamName" => $gallery->name
	))->limit(1)->fetchDbRow();

	if ($shouldBeRelated && !$existing) {
		$gallery->relateTo((object) array("publisherId" => $toPublisherId, "name" => $toStreamName), $type, $toPublisherId, array(
			'skipAccess' => true,
			'weight' => $weight
		));
	} elseif (!$shouldBeRelated && $existing) {
		Streams::unrelate(
			$gallery->publisherId, $toPublisherId, $toStreamName, $type,
			$gallery->publisherId, $gallery->name,
			array('skipAccess' => true)
		);
	}
}

/**
 * Lets the owner flip one photo's free/teaser flag at any time -- before
 * or after the gallery is first published -- without going through the
 * whole publish path.
 */
function _Media_dropGallery_teaserToggle($publisherId, $photoStreamName, $teaser, $user)
{
	$photo = Streams_Stream::fetch($user->id, $publisherId, $photoStreamName, true);
	if (!$photo->testWriteLevel('edit')) {
		throw new Users_Exception_NotAuthorized();
	}
	$photo->setAttribute('teaser', $teaser);
	$photo->save();
}

/**
 * Lets the owner fetch their OWN photo's {manifest, rootKey} on demand, to
 * decrypt and show the real full-resolution image while editing -- the
 * stream's own icon attribute stays blurred-unless-teaser regardless (it's
 * also what a non-paying viewer's locked thumbnail uses, so it can't be
 * swapped to the real image without leaking it). Same testWriteLevel('edit')
 * check as _Media_dropGallery_teaserToggle() above -- same reasoning: only
 * someone who could edit this photo should ever get its decryption key this
 * way. Media::safecloudVideoRead() itself does no access checking of its
 * own (keyed purely by rootCid), so this check is the only thing standing
 * between any logged-in user and any photo's key if they guessed its
 * stream name -- never skip it.
 * @return {array|null} {manifest, rootKey}, or null if the photo/rootCid
 *   can't be found.
 */
function _Media_dropGallery_photoKey($publisherId, $photoStreamName, $user)
{
	$photo = Streams_Stream::fetch($user->id, $publisherId, $photoStreamName, true);
	if (!$photo || !$photo->testWriteLevel('edit')) {
		throw new Users_Exception_NotAuthorized();
	}
	$photoAttr = $photo->getAttribute('photo');
	$rootCid = Q::ifset($photoAttr, 'rootCid', null);
	if (!$rootCid) {
		return null;
	}
	return Media::safecloudVideoRead($rootCid);
}

/**
 * Lets the owner discard a single photo -- e.g. before ever Saving a new
 * gallery. Discards the server's own copy of that photo's Safecloud
 * manifest/rootKey (see Media::safecloudVideoDelete()) then hard-deletes
 * the Media/galleryPhoto stream itself.
 */
function _Media_dropGallery_deletePhoto($publisherId, $galleryStreamName, $photoStreamName, $user)
{
	$gallery = Streams_Stream::fetch($user->id, $publisherId, $galleryStreamName, true);
	if (!$gallery->testWriteLevel('edit')) {
		throw new Users_Exception_NotAuthorized();
	}
	$photo = Streams_Stream::fetch($user->id, $publisherId, $photoStreamName, true);
	$photoAttr = $photo->getAttribute('photo');
	$rootCid = Q::ifset($photoAttr, 'rootCid', null);
	if ($rootCid) {
		Media::safecloudVideoDelete($rootCid);
	}
	Streams::remove($publisherId, array($photoStreamName));

	// Matches _Media_dropGallery_createPhoto()'s increment.
	$gallery->setAttribute('photoCount', max(0, (int) $gallery->getAttribute('photoCount', 0) - 1));
	$gallery->save();
}
