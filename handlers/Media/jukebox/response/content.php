<?php

/**
 * The jukebox page. The same address serves the big screen and the phones;
 * the tool decides which to draw.
 */
function Media_jukebox_response_content($params)
{
	Q_Session::start();
	$uri = Q_Dispatcher::uri();
	$publisherId = Q::ifset($uri, 'publisherId', Q::ifset($_REQUEST, 'publisherId', null));
	$jukeboxId = Q::ifset($uri, 'jukeboxId', Q::ifset($_REQUEST, 'jukeboxId', null));
	$jukebox = Media_Jukebox::fetch($publisherId, $jukeboxId);
	Q_Response::setMeta(array(
		array('name' => 'name', 'value' => 'title', 'content' => $jukebox->title),
		array('name' => 'name', 'value' => 'description', 'content' => 'Pick a song for the party'),
		array('name' => 'property', 'value' => 'og:title', 'content' => $jukebox->title),
		array('name' => 'property', 'value' => 'og:description', 'content' => 'Pick a song for the party')
	));
	Q_Response::setSlot('title', $jukebox->title);
	return Q::tool('Media/jukebox', array(
		'publisherId' => $jukebox->publisherId,
		'streamName' => $jukebox->name
	));
}
