<?php

/**
 * @module Media
 */

/**
 * Vote on a song, run the player, or change the party's settings.
 * @class HTTP Media/jukebox
 * @method put
 * @param {string} $_REQUEST.action "vote", "claim", "advance", "progress",
 *  "pause", "resume", "skip" or "settings"
 */
function Media_jukebox_put()
{
	Q_Valid::nonce(true);
	Q_Session::start();
	Q_Valid::requireFields(array('publisherId', 'streamName', 'action'), $_REQUEST, true);
	$r = $_REQUEST;
	$jukebox = Media_Jukebox::fetch($r['publisherId'], $r['streamName']);
	$playerId = Q::ifset($r, 'playerId', '');
	$current = Q::ifset($r, 'current', '');
	$result = true;
	switch ($r['action']) {
		case 'vote':
			Media_Jukebox::vote($jukebox, Q::ifset($r, 'request', ''), (int)Q::ifset($r, 'direction', -1));
			break;
		case 'claim':
			$result = Media_Jukebox::claim($jukebox, $playerId, !empty($r['takeOver']));
			break;
		case 'advance':
			Media_Jukebox::advance($jukebox, $playerId, $current, !empty($r['failed']));
			break;
		case 'progress':
			Media_Jukebox::progress($jukebox, $playerId, $current,
				(float)Q::ifset($r, 'position', 0), (float)Q::ifset($r, 'duration', 0));
			// tell the player about a new lock directly, not only by message
			$result = array('next' => Media_Jukebox::fetch($r['publisherId'], $r['streamName'])
				->getAttribute('next', null));
			break;
		case 'pause':
		case 'resume':
			Media_Jukebox::pause($jukebox, $r['action'] === 'pause');
			break;
		case 'skip':
			Media_Jukebox::skip($jukebox, $current);
			break;
		case 'settings':
			Media_Jukebox::configure($jukebox, Q::ifset($r, 'settings', array()),
				isset($r['starter']) ? $r['starter'] : null);
			break;
		default:
			throw new Q_Exception_WrongValue(array('field' => 'action', 'range' => 'a jukebox action'));
	}
	Q_Response::setSlot('result', $result);
}
