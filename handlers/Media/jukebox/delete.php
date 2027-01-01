<?php

/**
 * @module Media
 */

/**
 * Remove a waiting song. Guests may remove their own, the host any.
 * @class HTTP Media/jukebox
 * @method delete
 */
function Media_jukebox_delete()
{
	Q_Valid::nonce(true);
	Q_Session::start();
	Q_Valid::requireFields(array('publisherId', 'streamName', 'request'), $_REQUEST, true);
	$jukebox = Media_Jukebox::fetch($_REQUEST['publisherId'], $_REQUEST['streamName']);
	Media_Jukebox::remove($jukebox, $_REQUEST['request']);
	Q_Response::setSlot('result', true);
}
