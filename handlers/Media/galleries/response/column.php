<?php
/**
 * Builds the left "sibling galleries" column shown next to a gallery's own
 * page -- the list of photo galleries published by the ONE channel the
 * opened gallery belongs to. Mirrors Media/clips/response/column.php's own
 * "sibling clips" column next to a clip, but scoped per-channel instead of
 * community-wide: galleries are related to their uploader's own
 * Media/channel/main stream with relationType "Media/gallery" (see
 * Media/dropGallery/post.php's _Media_dropGallery_publish(), ~line 417-421),
 * so Streams/related here just follows that same relation.
 */
function Media_galleries_response_column($params) {
	$publisherId = $params['publisherId'];
	$channelStream = Streams::fetchOneOrCreate($publisherId, $publisherId, 'Media/channel/main', array(
		'fields' => array('title' => Media::channelDefaultTitle($publisherId))
	));

	// The channel's own stream title is just a static default (e.g. "My
	// Clips", see config/streams.json) -- never personalized -- so the
	// human-readable name has to come from the publisher's own Avatar,
	// same as galleryView.js's own _renderMeta() does client-side via
	// Q.Streams.Avatar.get()+displayName().
	$loggedInUser = Users::loggedInUser(false, false);
	$avatar = Streams_Avatar::fetch($loggedInUser ? $loggedInUser->id : '', $publisherId);
	$displayName = $avatar ? $avatar->displayName() : $publisherId;

	$text = Q_Text::get('Media/content');
	$title = Q::text(Q::ifset($text, 'gallery', 'ChannelPhotosTitle', "{{1}}'s photos"), array($displayName));

	return Q::view('Media/column/galleries.php', compact('channelStream', 'title'));
}
