<?php
/**
 * Mirrors Media/after/Streams_create_Media_episode.php's own shape, much
 * simpler -- no clip auto-segmentation concept applies to a gallery. In
 * practice this is nearly always a no-op: every gallery is created as a
 * draft first (see Media/dropGallery/post.php's createDraft branch), so
 * the real relate-work happens in _Media_dropGallery_publish() instead,
 * same reasoning as the episode version.
 */
function Media_after_Streams_create_Media_gallery($params)
{
	$gallery = $params['stream'];
	if ($gallery->getAttribute("draft")) {
		return;
	}

	$communityId = Users::communityId();
	$weight = $gallery->getAttribute("publishTime") ?: time();

	if (empty(Streams_RelatedTo::select()->where(array(
		"toPublisherId" => $communityId,
		"toStreamName" => "Media/galleries",
		"type" => $gallery->type,
		"fromPublisherId" => $gallery->publisherId,
		"fromStreamName" => $gallery->name
	))->limit(1)->fetchDbRow())) {
		$gallery->relateTo((object) array("publisherId" => $communityId, "name" => "Media/galleries"), $gallery->type, $communityId, array(
			'skipAccess' => true,
			'weight' => $weight
		));
	}

	$gallery->relateTo((object) array("publisherId" => $communityId, "name" => "Streams/chats/main"), $gallery->type, $communityId, array(
		'skipAccess' => true,
		'weight' => $weight
	));
}
