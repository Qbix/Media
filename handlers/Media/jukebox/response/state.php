<?php

function Media_jukebox_response_state()
{
	Q_Session::start();
	Q_Valid::requireFields(array('publisherId', 'streamName'), $_REQUEST, true);
	$jukebox = Media_Jukebox::fetch($_REQUEST['publisherId'], $_REQUEST['streamName']);
	return Media_Jukebox::state(Media_Jukebox::tick($jukebox));
}
