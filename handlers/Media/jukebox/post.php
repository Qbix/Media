<?php

/**
 * @module Media
 */

/**
 * Give an event a jukebox, start a party, or add a song.
 * @class HTTP Media/jukebox
 * @method post
 * @param {string} $_REQUEST.action "party" (title, startTime), "create" (publisherId and
 *  streamName of a Calendars/event) or "add" (publisherId and streamName of a jukebox, video)
 */
function Media_jukebox_post()
{
	Q_Valid::nonce(true);
	$action = Q::ifset($_REQUEST, 'action', 'add');
	if ($action === 'party') {
		$jukebox = Media_Jukebox::party(Q::ifset($_REQUEST, 'title', ''), Q::ifset($_REQUEST, 'startTime', 0),
			Q::ifset($_REQUEST, 'timezoneName', null));
		Q_Response::setSlot('result', array('url' => Media_Jukebox::url($jukebox)));
		return;
	}
	Q_Valid::requireFields(array('publisherId', 'streamName'), $_REQUEST, true);
	if ($action === 'create') {
		$userId = Users::loggedInUser(true)->id;
		$event = Streams_Stream::fetch($userId, $_REQUEST['publisherId'], $_REQUEST['streamName'], true);
		Q_Response::setSlot('result', array('url' => Media_Jukebox::url(Media_Jukebox::create($event))));
		return;
	}
	$jukebox = Media_Jukebox::fetch($_REQUEST['publisherId'], $_REQUEST['streamName']);
	Q_Response::setSlot('result', Media_Jukebox::add($jukebox, Q::ifset($_REQUEST, 'video', '')));
}
