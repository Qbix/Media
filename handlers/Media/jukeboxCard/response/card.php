<?php

/**
 * @module Media
 */

/**
 * What the jukebox card on an event page shows
 * @param {string} $_REQUEST.publisherId of the Calendars/event
 * @param {string} $_REQUEST.streamName of the Calendars/event
 */
function Media_jukeboxCard_response_card()
{
	Q_Valid::requireFields(array('publisherId', 'streamName'), $_REQUEST, true);
	$event = Streams_Stream::fetch((string)Media_Jukebox::userId(), $_REQUEST['publisherId'], $_REQUEST['streamName'], true);
	if (!$event->testReadLevel('content')) {
		throw new Users_Exception_NotAuthorized();
	}
	$jukebox = Media_Jukebox::forEvent($event);
	return array(
		'url' => $jukebox ? Media_Jukebox::url($jukebox) : null,
		'waiting' => $jukebox ? count(Media_Jukebox::items($jukebox)) : 0
	) + Media_Jukebox::attendance($event);
}
