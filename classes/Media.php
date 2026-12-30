<?php
/**
 * Media
 * @module Media
 * @main Media
 */
/**
 * Static methods for the Media plugin
 * @class Media
 * @abstract
 */
abstract class Media
{
	/**
	 * The default title for a user's own Media/channel/main stream, used
	 * (instead of config/streams.json's static "My Clips") whenever that
	 * stream is created for the first time, so a brand-new channel starts
	 * out looking personalized rather than generic. Only ever applies at
	 * creation time -- every Media/channel/main creation path in this
	 * plugin goes through Streams::fetchOneOrCreate()/Streams::create(),
	 * which never touches an already-existing stream's fields, so this
	 * has no effect on a channel whose title has already been set (either
	 * by this same default on a previous creation, or by the owner
	 * renaming it since).
	 * @method channelDefaultTitle
	 * @param {string} $userId
	 * @return {string}
	 */
	static function channelDefaultTitle($userId)
	{
		$avatar = Streams_Avatar::fetch($userId, $userId);
		return $avatar ? $avatar->displayName() : $userId;
	}

	/**
	 * Fetch or create presentation stream
	 * @method presentationStream
	 * @param {string} [$asUserId=null]
	 *   The id of the user who is trying to obtain it. Defaults to logged-in user.
	 * @param {boolean} [$publisherId] the community publishing the stream
	 * @param {boolean} [$experienceId] a string describing which experience the presentation belongs to
	 *   (may correspond to a single location + area, or be syndicated across multiple ones).
	 *   The corresponding "Streams/experience/:experienceId" stream must exist.
	 * @throws {Users_Exception_NotLoggedIn} If user is not logged in and
	 *   $throwIfNotLoggedIn is true
	 */
	static function presentationStream($asUserId, $publisherId, $experienceId)
	{
		Streams_Stream::fetchOrCreate($asUserId, $publisherId, "Media/presentation/$experienceId", array(
			'type' => 'Media/presentation',
			'relate' => array(
				'publisherId' => $publisherId,
				'streamName' => "Streams/experience/$experienceId"
			)
		));
	}

	/**
	 * Fetch or create user recordings stream
	 * @method presentationStream
	 * @param {string} [$asUserId=null]
	 *   The id of the user who is trying to obtain it. Defaults to logged-in user.
	 * @param {boolean} [$publisherId] the community publishing the stream
	 * @param {boolean} [$experienceId] a string describing which experience the presentation belongs to
	 *   (may correspond to a single location + area, or be syndicated across multiple ones).
	 *   The corresponding "Streams/experience/:experienceId" stream must exist.
	 * @throws {Users_Exception_NotLoggedIn} If user is not logged in and
	 *   $throwIfNotLoggedIn is true
	 */
	static function userRecordingsStream($userId)
	{
		Streams_Stream::fetchOrCreate($userId, $userId, "Media/user/recordings");
	}

	/**
	 * Select feeds related to community
	 * @method filterFeeds
	 * @param {string} [$params.communityId]
	 * @param {string} [$params.offset]
	 * @param {string} [$params.limit]
	 * @return {array} The streams, filtered by the above parameters
	 */
	static function filterFeeds ($params = array()) {
		$loggedUser = Users::loggedInUser();
		$communityId = Q::ifset($params, 'communityId', Users::currentCommunityId(true));
		$isAdmin = self::isFeedsAdmin(null, $communityId);

		if (!$loggedUser) {
			return null;
		}

		if (!$isAdmin) {
			$relations = Streams::related(
				$loggedUser->id,
				$loggedUser->id,
				"Media/feeds",
				true,
				array(
					"limit" => Q::ifset($params, 'limit', Q_Config::get('Media', 'pageSizes', 'feeds', 'limit', 100)),
					"offset" => Q::ifset($params, 'offset', 0),
					"orderBy" => false,
					"type" => "Media/feed",
					"relationsOnly" => true
				)
			);

			return $relations;
		}

		$usersInvolved = Users_Contact::select()->where(array(
			"userId" => $communityId
		))->fetchDbRows();

		$used = array();
		$relations = array();
		foreach ($usersInvolved as $user) {
			if (in_array($user->contactUserId, $used)) {
				continue;
			}
			$used[] = $user->contactUserId;

			$relations = array_merge($relations, Streams::related(
				Q::ifset($options, 'asUserId', null),
				$user->contactUserId,
				"Media/feeds",
				true,
				array(
					"limit" => Q::ifset($params, 'limit', Q_Config::get('Media', 'pageSizes', 'feeds', 'limit', 100)),
					"offset" => Q::ifset($params, 'offset', 0),
					"orderBy" => false,
					"type" => "Media/feed",
					"relationsOnly" => true
				)
			));
		}

		return $relations;
	}

	/**
	 * Check whether user authorized to create new feed
	 * @method newFeedAuthorized
	 * @param {string} [$userId=null] User id need to check. If null - logged user.
	 * @param {string} [$communityId=null] Community id. If null - current community.
	 * @return boolean
	 */
	static function newFeedAuthorized ($userId = null, $communityId = null) {
		if (!$userId) {
			$user = Users::loggedInUser();

			if (!$user) {
				return false;
			}
			$userId = $user->id;
		}

		$anyoneNewFeed = Q_Config::get('Media', 'feeds', 'anyoneNewFeed', false);
		if ($anyoneNewFeed) {
			return true;
		}

		$communityId = $communityId ?: Users::currentCommunityId();

		$labelsAuthorized = Q_Config::get("Media", "access", "feeds", "admins", null);
		if ($labelsAuthorized) {
			// check if user have permissions in current community
			if (!empty(Users::roles($communityId, $labelsAuthorized, array(), $userId))) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Whether user have feeds permissions
	 * @method isFeedsAdmin
	 * @param {string} [$userId=null] User id need to check. If null - logged user.
	 * @return boolean
	 */
	static function isFeedsAdmin ($userId = null, $communityId = null) {
		if (!$userId) {
			$user = Users::loggedInUser(false, false);

			if (!$user) {
				return false;
			}
			$userId = $user->id;
		}

		$communityId = $communityId ? $communityId : Users::currentCommunityId();

		$labelsAuthorized = Q_Config::get("Media", "access", "feeds", "admins", null);
		if ($labelsAuthorized && !empty(Users::roles($communityId, $labelsAuthorized, array(), $userId))) {
			return true;
		}

		return false;
	}

	/**
	 * Fetch or create stream
	 * @method getOrCreateStream
	 * @param {string} $publisherId
	 * @param {string} [$streamType] If empty, means stream already exists and $fields["streamName"] must defined.
	 * @param {array} $fields Stream fields
	 * @param {string} [$fields.streamName] If empty, means need to create new srteam and $streamType must defined.
	 * @return Streams_Stream
	 */
	static function getOrCreateStream($publisherId, $streamName=null, $streamType=null, $fields=array()) {
		if (!$publisherId) {
			throw new Q_Exception_RequiredField(array('field' => 'publisherId'));
		}
		return Streams_Stream::fetchOrCreate($publisherId, $publisherId, $streamName, array(
			'type' => $streamType
		));
	}

	/**
	 * Create Media/clip stream and relate to feed
	 * @method createClip
	 * @param {array} $params
	 * @param {string} [$params[video]] Path to video file
	 * @param {string} [$params[publisherId]] Feed and clip streams publisher
	 * @param {string} [$params[feedId]] Last part of feed stream name
	 * @param {string} [$params[image]] Path to thumbnail file
	 * @param {string} [$params[duration]] video duration in milliseconds
	 */
	static function createClip ($params) {
		if (empty($params["video"]) || !is_file($params["video"])) {
			throw new Exception("wrong video path");
		}
		if (empty($params["publisherId"])) {
			throw new Exception("publisherId undefined");
		}
		if (empty($params["feedId"])) {
			throw new Exception("feedId undefined");
		}
		if (empty($params["duration"])) {
			throw new Exception("duration undefined");
		}

		$streamType = $relationType = "Media/clip";

		$stream = Streams::create($params["publisherId"], $params["publisherId"], $streamType, array(
			"attributes" => array("duration" => $params["duration"])
		));

		// attach file to stream
		$res = Websites_File::saveStreamFile($stream, $params["video"], "file", true);
		$stream->setAttribute("Q.file.url", $res["url"]);
		$stream->save();

		// set icon
		if (!empty($params["image"]) && is_file($params["image"])) {
			$res = Websites_File::saveStreamFile($stream, $params["image"], "icon", true);
			$stream->icon = $res["url"];
			$stream->save();
		}

		// relate to feed
		// need to relate exactly after video file attach, because client may get Streams/relatedTo message before file attached
		Streams::relate(
			$params["publisherId"],
			$params["publisherId"],
			"Media/feed/".$params["feedId"],
			$relationType,
			$stream->publisherId,
			$stream->name,
			array(
				'weight' => time()
			)
		);
	}

	/**
	 * Check if user participatd to stream and participate if not
	 * @method joinIfNotJoined
	 * @param {string} $publisherId
	 * @param {string} $streamName
	 * @param {string|object|null} [$user] If null use logged in user.
	 */
	static function joinIfNotJoined ($publisherId, $streamName, $userId=null) {
		if (empty($userId)) {
			$userId = Users::loggedInUser();
		}
		if (gettype($userId) == "object") {
			$userId = Q::ifset($userId, "id", null);
		}

		// user not logged in
		if (empty($userId)) {
			return;
		}

		// join to Media/feeds category to get messages
		$participated = Streams_Participant::select("count(*) as res")->where(array(
			"publisherId" => $publisherId,
			"streamName" => $streamName,
			"userId" => $userId,
			"state" => 'participating'
		))->execute()->fetchAll(PDO::FETCH_ASSOC)[0]["res"];
		if ($participated == 0) {
			Streams::join($userId, $publisherId, array($streamName), array("skipRelationMessages" => true));
		}
	}

	/**
	 * Private method to create Media/live streams and all needed actions including related streams
	 * @method createLiveStream
	 * @return  Streams_Stream
	 */
	private static function createLiveStream () {
		$communityId = Users::currentCommunityId(true);

		// create live stream
		$livestream = Streams::create($communityId, $communityId, "Media/live", array(
			"attributes" => array(
				"video" => Q_Config::get("Media", "liveShow", "video", null),
				"audio" => Q_Config::get("Media", "liveShow", "audio", null)
			)
		), array('relate' => array(
			"publisherId" => $communityId,
			"streamName" => "Media/live",
			"type" => "Media/live",
			"weight" => time()
		)));

		// create main webrtc stream and relate to livestream
		$relationTypes = Q_Config::expect("Media", "clip", "webrtc", "relations");
		$webrtcStream = Streams::create($communityId, $communityId, 'Media/webrtc', array(
			'readLevel' => 40,
			'writeLevel' => 0,
			'adminLevel' => 0,
			'attributes' => array(
				'resumeClosed' => true
			)
		), array('relate' => array(
			"publisherId" => $livestream->publisherId,
			"streamName" => $livestream->name,
			"type" => $relationTypes["main"],
			"inheritAccess" => false
		)));

		foreach(array('mic', 'camera', 'screen') as $permissionName) {
			$webrtcStream->addPermission($permissionName);
		}
		$webrtcStream->changed();
		$webrtcStream->save();

		// set full access to Users/hosts
		$access = new Streams_Access();
		$access->publisherId = $webrtcStream->publisherId;
		$access->streamName = $webrtcStream->name;
		$access->ofContactLabel = "Users/hosts";
		$access->readLevel = 40;
		$access->writeLevel = 30;
		$access->adminLevel = 30;
		$access->save();

		return $livestream;
	}

	/**
	 * Get current live show stream.
	 * @method getCurrentLiveShow
	 * @return  Streams_Stream
	 */
	static function getCurrentLiveShow () {
		$communityId = Users::currentCommunityId(true);

		$stream = Streams_Stream::select()->where(array(
			"publisherId" => $communityId,
			"type" => "Media/live"
		))
		->ignoreCache()
		->options(array("dontCache" => true))
		->orderBy('insertedTime', false)
		->limit(1)
		->fetchDbRow();

		if ($stream) {
			$stream = Streams::fetchOne($stream->publisherId, $stream->publisherId, $stream->name);

			// if last stream created today, return one
			if (date('Ymd') == date('Ymd', strtotime($stream->insertedTime))) {
				return $stream;
			}
		}

		return self::createLiveStream();
	}

	/**
	 * Get current live show stream.
	 * @method getCurrentLiveShow
	 * @return  Streams_Stream
	 */
	static function getCurrentLiveShowWebrtc () {
		$liveShow = self::getCurrentLiveShow();
		$relationTypes = Q_Config::expect("Media", "clip", "webrtc", "relations");

		$streams = Streams::related($liveShow->publisherId, $liveShow->publisherId, $liveShow->name, true, array(
			'limit' => 1,
			'streamsOnly' => true
		));
		return $streams ? reset($streams) : null;
	}


	/**
	 * Format time in milliseconds to time like hh:mm:ss
	 * @method formatTime
	 * @param {string|integer} $time - time in milliseconds
	 * @param {boolean} [$options.emptyHours=false] - show empty hours like 00
	 * @param {boolean} [$options.emptyMinutes=true] - show empty minutes like 00
	 * @return  string
	 */
	static function formatTime ($time, $options = array()) {
		$options = array_merge(array(
			"emptyHours" => false,
			"emptyMinutes" => true
		), $options);

		$time = $time/1000;
		$seconds = bcmod($time, 60);
		$minutes = bcmod(intdiv($time, 60), 60);
		$hours = intdiv($time, 3600);
		$items = array();
		if ($hours != "0" || $options["emptyHours"]) {
			$items[] = $hours;
		}
		if ($minutes != "0" || !empty($hours) || $options["emptyMinutes"]) {
			$items[] = $minutes;
		}
		$items[] = $seconds;

		$items = array_map(function($value){
			return strlen($value) == 1 ? "0".$value : $value;
		}, $items);

		return implode(":", $items);
	}

	/**
	 * Path to the file holding a Safecloud video's manifest + rootKey.
	 *
	 * The full manifest (including its bindingProof signature/publicKey,
	 * serialized as verbose per-byte objects) is far larger than the 1023-
	 * character hard limit on Streams_Stream::$attributes
	 * (Base_Streams_Stream::beforeSet_attributes()), so it can't be stored
	 * directly on the stream. Only a tiny reference (source + rootCid) lives
	 * on the stream's "video" attribute; the actual manifest + rootKey live
	 * in a file keyed by rootCid, read back by Media/clip/response/column.php
	 * and handed to the client via script data for that one page — the
	 * same pattern already used for AI transcript files in that same file.
	 * @method safecloudVideoFile
	 * @static
	 * @param {string} $rootCid
	 * @return {string}
	 */
	static function safecloudVideoFile($rootCid)
	{
		return APP_FILES_DIR . DS . 'Media' . DS . 'safecloud' . DS . "{$rootCid}.json";
	}

	/**
	 * Despite the name, this is content-type-agnostic -- keyed purely by
	 * rootCid -- and is also used by Media/galleryPhoto (see
	 * Media_dropGallery_post.php) for photo manifests/rootKeys, not just video.
	 * @method safecloudVideoWrite
	 * @static
	 * @param {string} $rootCid
	 * @param {array} $manifest
	 * @param {string} $rootKey
	 */
	static function safecloudVideoWrite($rootCid, $manifest, $rootKey)
	{
		$file = self::safecloudVideoFile($rootCid);
		$dir = dirname($file);
		if (!is_dir($dir)) {
			mkdir($dir, 0755, true);
		}
		file_put_contents($file, Q::json_encode(array(
			'manifest' => $manifest,
			'rootKey' => $rootKey
		)));
	}

	/**
	 * @method safecloudVideoRead
	 * @static
	 * @param {string} $rootCid
	 * @return {array|null} {manifest, rootKey} or null if not found/unreadable
	 */
	static function safecloudVideoRead($rootCid)
	{
		$file = self::safecloudVideoFile($rootCid);
		if (!$rootCid || !is_file($file)) {
			return null;
		}
		$json = file_get_contents($file);
		$data = $json ? json_decode($json, true) : null;
		return $data ?: null;
	}

	/**
	 * Updates just the teaserCapability field of an existing safecloud
	 * video's on-disk file, preserving its manifest/rootKey — used for the
	 * "watch 15 seconds before signing in" feature. The capability itself
	 * (a grant-based, time-range-limited decryption capability — see
	 * Safecloud's Client/createShareLink.js teaser mode and
	 * Client/grant.js) is computed client-side, in the creator's own
	 * browser at save time (it needs the rootKey, which the server never
	 * holds in memory outside a page load), and posted here for storage —
	 * this never touches the rootKey itself.
	 * @method safecloudTeaserWrite
	 * @static
	 * @param {string} $rootCid
	 * @param {array|null} $teaserCapability Pass null to remove/disable the teaser.
	 */
	static function safecloudTeaserWrite($rootCid, $teaserCapability)
	{
		$file = self::safecloudVideoFile($rootCid);
		if (!$rootCid || !is_file($file)) {
			return;
		}
		$data = self::safecloudVideoRead($rootCid) ?: array();
		if ($teaserCapability) {
			$data['teaserCapability'] = $teaserCapability;
		} else {
			unset($data['teaserCapability']);
		}
		file_put_contents($file, Q::json_encode($data));
	}

	/**
	 * Path to a per-viewer shared clip's own grant-based capability file —
	 * separate from safecloudVideoFile() (keyed by rootCid, shared by every
	 * viewer) because a clip's capability is scoped to one specific
	 * (clipPublisherId, clipStreamName) "Media/clip" stream: each viewer who
	 * shares a clip of the same episode gets their own range and their own
	 * capability, and "at most one clip per user per video" (enforced in
	 * Media_clip_post via a relation lookup) is exactly what keeps this
	 * naturally 1:1 with that viewer's own clip stream.
	 * @method safecloudClipCapabilityFile
	 * @static
	 * @param {string} $clipPublisherId
	 * @param {string} $clipStreamName
	 * @return {string}
	 */
	static function safecloudClipCapabilityFile($clipPublisherId, $clipStreamName)
	{
		return APP_FILES_DIR . DS . 'Media' . DS . 'safecloud' . DS . 'clips' . DS
			. Q_Utils::splitId($clipPublisherId) . DS
			. Q_Utils::normalize($clipStreamName) . '.json';
	}

	/**
	 * @method safecloudClipCapabilityWrite
	 * @static
	 * @param {string} $clipPublisherId
	 * @param {string} $clipStreamName
	 * @param {array} $capability Grant-based capability limited to the
	 *   clip's own [clipStart, clipEnd) range — see
	 *   Q.Safecloud.Client.createShareLink's teaser mode (a clip is just a
	 *   teaser with an arbitrary, viewer-chosen range instead of always
	 *   starting at 0), computed client-side since only a viewer who
	 *   already holds the episode's rootKey (i.e. has paid/it's free) can
	 *   compute one.
	 */
	static function safecloudClipCapabilityWrite($clipPublisherId, $clipStreamName, $capability)
	{
		$file = self::safecloudClipCapabilityFile($clipPublisherId, $clipStreamName);
		$dir = dirname($file);
		if (!is_dir($dir)) {
			mkdir($dir, 0755, true);
		}
		file_put_contents($file, Q::json_encode($capability));
	}

	/**
	 * @method safecloudClipCapabilityRead
	 * @static
	 * @param {string} $clipPublisherId
	 * @param {string} $clipStreamName
	 * @return {array|null}
	 */
	static function safecloudClipCapabilityRead($clipPublisherId, $clipStreamName)
	{
		$file = self::safecloudClipCapabilityFile($clipPublisherId, $clipStreamName);
		if (!is_file($file)) {
			return null;
		}
		$json = file_get_contents($file);
		$data = $json ? json_decode($json, true) : null;
		return $data ?: null;
	}

	/**
	 * @method safecloudClipCapabilityDelete
	 * @static
	 * @param {string} $clipPublisherId
	 * @param {string} $clipStreamName
	 */
	static function safecloudClipCapabilityDelete($clipPublisherId, $clipStreamName)
	{
		$file = self::safecloudClipCapabilityFile($clipPublisherId, $clipStreamName);
		if (is_file($file)) {
			unlink($file);
		}
	}

	/**
	 * Deletes the server's own copy of a Safecloud video's manifest/rootKey.
	 * This is the one thing that actually enforces "delete this video" —
	 * Safecloud has no mechanism for an owner to instruct every Drop that
	 * might be caching a rootCid's ciphertext to erase it (Drops only ever
	 * evict passively, by their own local storage pressure); once this file
	 * is gone, any ciphertext still sitting on some Drop is unrecoverable
	 * without the key this app just discarded — permanently undecryptable,
	 * even though the raw bytes may not be physically erased everywhere.
	 * @method safecloudVideoDelete
	 * @static
	 * @param {string} $rootCid
	 */
	static function safecloudVideoDelete($rootCid)
	{
		$file = self::safecloudVideoFile($rootCid);
		if ($rootCid && is_file($file)) {
			unlink($file);
		}
	}

	/**
	 * Deletes a Media/episode (or Media/clip) stream created via Safecloud
	 * upload — the "Delete video" action, shared by two entry points that
	 * each reuse whichever POST action their own page already talks to
	 * (Media/dropVideo's "deleteVideo" slot for the upload form, still on a
	 * fresh draft; Media/episodeEdit's "deleteVideo" slot for the edit
	 * page, on an already-published episode) rather than a standalone
	 * route of its own.
	 *
	 * Discards the server's own copy of the Safecloud manifest/rootKey (see
	 * safecloudVideoDelete()'s own doc comment for why that's the actual
	 * enforcement here), then hard-deletes the stream itself via
	 * Streams::remove() — not the softer close() used by
	 * Media/channel/delete.php and Media/feed/delete.php — since the intent
	 * is to actually free things up (relations, messages, the uploads
	 * directory), not leave a closed stream around for subscribers who
	 * might still want its last messages.
	 * @method deleteEpisode
	 * @static
	 * @param {string} $publisherId
	 * @param {string} $streamName
	 * @param {Users_User} $user The logged-in user requesting the delete
	 * @throws {Users_Exception_NotAuthorized} If $user isn't the publisher or a community admin
	 */
	static function deleteEpisode($publisherId, $streamName, $user)
	{
		$episode = Streams_Stream::fetch($user->id, $publisherId, $streamName, true);

		$adminLabels = Q_Config::get('Users', 'communities', 'admins', null);
		if ($publisherId != $user->id
		&& !(bool) Users::roles(null, $adminLabels, array(), $user->id)) {
			throw new Users_Exception_NotAuthorized();
		}

		// Falls back to the 'audio' attribute for a Media/episodeAudio
		// stream (see Media/dropAudio/post.php) -- both kinds store their
		// safecloud rootCid the same shape, just under a different
		// attribute key, and deleteEpisode() is shared by both.
		$media = $episode->getAttribute('video') ?: $episode->getAttribute('audio');
		$rootCid = Q::ifset($media, 'rootCid', null);
		if ($rootCid) {
			self::safecloudVideoDelete($rootCid);
		}

		Streams::remove($publisherId, array($streamName));
	}

	/**
	 * Relates or unrelates $stream to/from a single (toPublisherId,
	 * toStreamName, type) target so it matches $shouldBeRelated, without
	 * disturbing an already-correct relation's weight (only a NEW relate
	 * call sets $weight; nothing re-touches one that already exists).
	 * Generic lift of the same idempotent logic
	 * Media_dropVideo_post.php's own private
	 * _Media_dropVideo_ensureRelation() already uses -- added here, as new
	 * code, for Media/dropAudio/post.php to call; dropVideo's own copy is
	 * left exactly as it was (see that file's own comments for why).
	 * @method ensureStreamRelation
	 * @static
	 * @param {Streams_Stream} $stream
	 * @param {string} $toPublisherId
	 * @param {string} $toStreamName
	 * @param {string} $type
	 * @param {boolean} $shouldBeRelated
	 * @param {integer} $weight
	 */
	static function ensureStreamRelation($stream, $toPublisherId, $toStreamName, $type, $shouldBeRelated, $weight)
	{
		$existing = Streams_RelatedTo::select()->where(array(
			"toPublisherId" => $toPublisherId,
			"toStreamName" => $toStreamName,
			"type" => $type,
			"fromPublisherId" => $stream->publisherId,
			"fromStreamName" => $stream->name
		))->limit(1)->fetchDbRow();

		if ($shouldBeRelated && !$existing) {
			$stream->relateTo((object) array("publisherId" => $toPublisherId, "name" => $toStreamName), $type, $toPublisherId, array(
				'skipAccess' => true,
				'weight' => $weight
			));
		} elseif (!$shouldBeRelated && $existing) {
			Streams::unrelate(
				$stream->publisherId, $toPublisherId, $toStreamName, $type,
				$stream->publisherId, $stream->name,
				array('skipAccess' => true)
			);
		}
	}

	/**
	 * Deletes a Media/gallery stream created via Media/dropGallery, along
	 * with every related Media/galleryPhoto child and each child's own
	 * Safecloud manifest/rootKey file (see safecloudVideoDelete() -- the
	 * same reasoning applies: once that file is gone, any ciphertext a Drop
	 * might still be caching for that photo is permanently undecryptable).
	 * Mirrors deleteEpisode()'s own shape/authorization check.
	 * @method deleteGallery
	 * @static
	 * @param {string} $publisherId
	 * @param {string} $streamName
	 * @param {Users_User} $user The logged-in user requesting the delete
	 * @throws {Users_Exception_NotAuthorized} If $user isn't the publisher or a community admin
	 */
	static function deleteGallery($publisherId, $streamName, $user)
	{
		$gallery = Streams_Stream::fetch($user->id, $publisherId, $streamName, true);

		$adminLabels = Q_Config::get('Users', 'communities', 'admins', null);
		if ($publisherId != $user->id
		&& !(bool) Users::roles(null, $adminLabels, array(), $user->id)) {
			throw new Users_Exception_NotAuthorized();
		}

		list($relations, $relatedStreams) = Streams::related(
			$user->id, $publisherId, $streamName, true,
			array('type' => 'Media/galleryPhoto', 'skipAccess' => true)
		);
		$photoNames = array();
		foreach ($relatedStreams as $photo) {
			$photoAttr = $photo->getAttribute('photo');
			$rootCid = Q::ifset($photoAttr, 'rootCid', null);
			if ($rootCid) {
				self::safecloudVideoDelete($rootCid);
			}
			$photoNames[] = $photo->name;
		}
		if ($photoNames) {
			Streams::remove($publisherId, $photoNames);
		}

		Streams::remove($publisherId, array($streamName));
	}

	/**
	 * Computes the one-time-purchase payment status of a Media/episode
	 * stream for a given viewer, reading prices straight off the stream's
	 * own "payment" attribute (never off current config — see
	 * Media.episode.paymentMechanism's docs: config only shapes new
	 * uploads, playback always reads each episode's saved attribute).
	 *
	 * "paidSoFar" and "fullyPaid" come from Assets_Credits::getPaymentsInfo(),
	 * which sums ALL credit payments the viewer has made toward this stream
	 * regardless of reason — so a one-time "EpisodeAccess" purchase and
	 * accrued "WatchPaidEpisode" per-minute charges both count toward the
	 * same total, and cumulative per-minute payments that reach the full
	 * price make fullyPaid become true on their own, with no separate
	 * "unlocked" flag anywhere.
	 *
	 * @method episodePaymentStatus
	 * @static
	 * @param {Streams_Stream} $stream
	 * @param {string|null} $userId Logged-in viewer's id, or null if not logged in
	 * @return {array} {perStreamAmount, perMinuteAmount, currency, paidSoFar, remaining, fullyPaid, isOwner}
	 */
	static function episodePaymentStatus($stream, $userId = null)
	{
		$payment = $stream->getAttribute('payment');
		$perStreamAmount = floatval(Q::ifset($payment, 'amount', 0));
		$perMinuteAmount = floatval(Q::ifset($payment, 'perMinute', 0));
		$currency = Q::ifset($payment, 'currency', 'credits');

		$isOwner = $userId && $userId === $stream->publisherId;
		$paidSoFar = 0;
		$fullyPaid = $isOwner || $perStreamAmount <= 0;

		if (!$isOwner && $perStreamAmount > 0 && $userId) {
			$info = Assets_Credits::getPaymentsInfo($userId, array(
				'publisherId' => $stream->publisherId,
				'streamName' => $stream->name
			));
			$paidSoFar = floatval(Q::ifset($info, 'conclusion', 'amount', 0));
			$fullyPaid = !empty(Q::ifset($info, 'conclusion', 'fullyPaid', false));
		}

		// Estimate only — the actual charge (Assets::pay(), via Assets/pay)
		// independently applies any discounts at charge time, so this can be
		// a slight over-estimate for a user with a referral/inviter discount;
		// good enough for what's just a displayed "how much is left" label.
		$remaining = $fullyPaid ? 0 : max(0, $perStreamAmount - $paidSoFar);

		return array(
			'perStreamAmount' => $perStreamAmount,
			'perMinuteAmount' => $perMinuteAmount,
			'currency' => $currency,
			'paidSoFar' => $paidSoFar,
			'remaining' => $remaining,
			'fullyPaid' => $fullyPaid,
			'isOwner' => $isOwner
		);
	}

	/**
	 * Reads the configured per-upload fee for a given content kind, charged
	 * once on first Publish (see Media::chargeUploadFee()). Config shape
	 * mirrors Media.clip.createCost/Media.episode.payment.
	 *
	 * @method uploadFee
	 * @static
	 * @param {string} $kind One of "video", "audio", "photo"
	 * @return {array} {enabled, amount, currency}
	 */
	static function uploadFee($kind)
	{
		return Q_Config::get("Media", "uploading", "fee", $kind, array(
			'enabled' => false,
			'amount' => 0,
			'currency' => 'credits'
		));
	}

	/**
	 * Read-only check: does this user currently have enough credits to cover
	 * the configured upload fee for $kind? Used as a server-side safety net
	 * at draft-create time — the primary gate is the client-side pre-flight
	 * check before a drop zone accepts a file at all. Always true when the
	 * fee is disabled or zero.
	 *
	 * @method checkUploadFeeBalance
	 * @static
	 * @param {string} $kind One of "video", "audio", "photo"
	 * @param {string} $userId
	 * @return {boolean}
	 */
	static function checkUploadFeeBalance($kind, $userId)
	{
		$fee = self::uploadFee($kind);
		if (empty($fee['enabled']) || empty($fee['amount'])) {
			return true;
		}
		return Assets_Credits::amount(null, $userId) >= $fee['amount'];
	}

	/**
	 * Charges the configured upload fee for $kind, if enabled. Meant to be
	 * called once, on first Publish of a draft (never on a later re-save —
	 * callers gate this on their own $wasDraft flag). No-op when the fee is
	 * disabled or zero. Lets Assets_Exception_NotEnoughCredits propagate for
	 * the caller to catch (mirrors Media_clip_chargeForWatching()).
	 *
	 * @method chargeUploadFee
	 * @static
	 * @param {string} $kind One of "video", "audio", "photo"
	 * @param {string} $userId
	 * @param {string} $publisherId
	 * @param {string} $streamName
	 * @throws {Assets_Exception_NotEnoughCredits}
	 */
	static function chargeUploadFee($kind, $userId, $publisherId, $streamName)
	{
		$fee = self::uploadFee($kind);
		if (empty($fee['enabled']) || empty($fee['amount'])) {
			return;
		}
		// This is a tax on uploading, not a payment to the stream's own
		// publisher -- for a personal upload, $publisherId is $userId, and
		// passing that as toPublisherId would make spend() credit the same
		// stream it just debited, netting +amount instead of -amount. Let
		// toPublisherId default to the community (mirrors the 'withdrawal'
		// reason in Assets/creditsWithdraw/post.php); keep streamName only
		// as ledger metadata.
		Assets_Credits::spend(null, $fee['amount'], "MediaUploadFee", $userId, array(
			'streamName' => $streamName,
			'kind' => $kind
		));
	}

	/**
	 * Most-viewed Media/episode streams, ranked by a time-decayed score
	 * computed from streams_metrics — one row per (userId, publisherId,
	 * streamName) ever, with updatedTime refreshed on every watch tick (see
	 * Streams.Metrics client-side and Streams_metrics_post()). Since that
	 * table has no per-event log, this necessarily measures "how recently
	 * each distinct logged-in viewer engaged," not raw play count — a
	 * viewer who rewatched 10 times this week contributes the same as one
	 * who watched once. Anonymous viewers are never recorded at all, by
	 * streams_metrics' own write path (Streams_metrics_post() returns
	 * immediately for a logged-out request).
	 *
	 * Score = SUM over distinct viewers of 0.5^(daysSinceLastWatch / halfLifeDays)
	 * — a viewer active today contributes 1.0, one active $halfLifeDays ago
	 * contributes 0.5, continuously decaying rather than a hard cutoff at
	 * $windowDays (which $windowDays still bounds, just as a query-size
	 * limit, not the actual ranking signal).
	 *
	 * Results are scoped to episodes currently related to $episodesStream
	 * under one of $relationType — joined against Streams_RelatedTo, the
	 * same relation an episode gets when it's posted (see
	 * Streams_create_Media_episode.php for 'Media/episode', and
	 * Media_YoutubeClipGenerator for 'Media/episode/youtube'). Without this
	 * join, the ranking would match s.type='Media/episode' rows from any
	 * publisher/hub in the whole install, not just this community's own
	 * listing — pass an array to rank several relation types (e.g. both
	 * platform uploads and YouTube imports) together in one list.
	 * @method mostViewedEpisodes
	 * @static
	 * @param {Streams_Stream} $episodesStream The hub stream episodes are
	 *   related to under $relationType (e.g. the community's Media/episodes
	 *   stream).
	 * @param {string|array} [$relationType='Media/episode'] One relation
	 *   type, or an array of them, to match against Streams_RelatedTo.type.
	 * @param {integer} [$limit=10]
	 * @param {integer} [$windowDays=30] Only consider viewer activity at least
	 *   this recent — purely a bound on how much of the table to scan;
	 *   the decay curve (not this cutoff) is what actually shapes the ranking.
	 * @param {float} [$halfLifeDays=5] How many days until a viewer's
	 *   contribution to a stream's score halves.
	 * @return {array} Each: {publisherId, streamName, score}, ordered by
	 *   score descending. Empty array if nothing qualifies.
	 */
	static function mostViewedEpisodes(
		$episodesStream, $relationType = 'Media/episode',
		$limit = 10, $windowDays = 30, $halfLifeDays = 5
	)
	{
		$limit = (int)$limit;
		$windowDays = (int)$windowDays;
		$halfLifeDays = (float)$halfLifeDays;
		$relationTypes = is_array($relationType) ? $relationType : array($relationType);

		$rows = Streams_Metrics::select(
			"m.publisherId, m.streamName, "
			. "SUM(POW(0.5, DATEDIFF(NOW(), m.updatedTime) / $halfLifeDays)) score",
			'm'
		)->join(Streams_Stream::table(true, 's'), array(
			's.publisherId' => 'm.publisherId',
			's.name' => 'm.streamName'
		))->join(Streams_RelatedTo::table(true, 'r'), array(
			'r.fromPublisherId' => 'm.publisherId',
			'r.fromStreamName' => 'm.streamName'
		))->where(array(
			'm.updatedTime' => new Db_Range(
				new Db_Expression("NOW() - INTERVAL $windowDays DAY"), true, false, null
			),
			's.type' => 'Media/episode',
			's.closedTime' => null,
			'r.toPublisherId' => $episodesStream->publisherId,
			'r.toStreamName' => $episodesStream->name,
			'r.type' => $relationTypes
		))->groupBy('m.publisherId, m.streamName')
		  ->orderBy('score', false)
		  ->limit($limit)
		  ->fetchAll(PDO::FETCH_ASSOC);

		return $rows ?: array();
	}

	/**
	 * The bare "categories" attribute values currently carried by at least
	 * one Media/episode, most-used first — powers the Media/categories
	 * tool's pills bar. Every Media/episode gets auto-related to this
	 * shared, platform-wide "Streams/search/all" hub per its "categories"
	 * attribute (see the "syncRelations" config on Media/episode +
	 * registerRelations() call in Media/scripts/Media/0.4.4-Streams.sql.php),
	 * so this is one query against that hub's relations rather than a scan
	 * of every episode. The categories attribute an episode actually
	 * carries is a bare LEAF interest name chosen in the upload form (e.g.
	 * "Travel Blogging", not a taxonomy's top-level group name), so this
	 * list is whichever bare values currently have at least one related
	 * episode, not a fixed taxonomy.
	 *
	 * Cached (APC/APCu, same community-wide result for every visitor and
	 * every page the tool is embedded on) since it's a GROUP BY aggregate
	 * over Streams_RelatedTo — cheap on its own, but not something that
	 * needs to re-run on every single page load everywhere the tool
	 * appears. Falls back to running it uncached if Q_Cache isn't
	 * connected (see Q_Cache::connected()).
	 * @method categoryList
	 * @static
	 * @param {integer} [$limit=20]
	 * @return {array} Bare category name strings, most-used first.
	 */
	static function categoryList($limit = 20)
	{
		$limit = (int)$limit;
		$cacheKey = "Media/categoryList/$limit";
		$categoryList = Q_Cache::get($cacheKey, null, $found);
		if ($found) {
			return $categoryList;
		}

		$categoryList = array();
		try {
			$hub = Streams::fetchOne('Streams', 'Streams', 'Streams/search/all', true);
			if ($hub) {
				// fetchAll(), not fetchDbRows() -- this is an aggregate
				// GROUP BY report, not real Streams_RelatedTo rows, and
				// fetchDbRows() unconditionally tries to construct a
				// Streams_RelatedTo model object per row via
				// Db_Row::init(), which throws the moment the select list
				// doesn't carry every one of that model's primary-key
				// columns.
				$rows = Streams_RelatedTo::select('type, COUNT(*) as cnt')
					->where(array(
						'toPublisherId' => $hub->publisherId,
						'toStreamName'  => $hub->name,
						'type LIKE '    => 'attribute/categories=%'
					))
					->groupBy('type')
					->orderBy('cnt', false)
					->limit($limit)
					->fetchAll(PDO::FETCH_ASSOC);
				$prefixLen = strlen('attribute/categories=');
				foreach ($rows as $row) {
					$categoryList[] = substr($row['type'], $prefixLen);
				}
			}
		} catch (Exception $e) {}

		Q_Cache::set($cacheKey, $categoryList, 300);
		return $categoryList;
	}

	static $columns = array();
	static $options = array();
}