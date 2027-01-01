<?php

function Media_jukeboxSearch_response_results()
{
	Q_Session::start();
	Q_Valid::requireFields(array('publisherId', 'streamName'), $_REQUEST, true);
	$jukebox = Media_Jukebox::fetch($_REQUEST['publisherId'], $_REQUEST['streamName']);
	$a = Media_Jukebox::requireAttendee($jukebox);
	$userId = Media_Jukebox::userId();
	$isHost = $a["isHost"];
	return Media_Jukebox_Youtube::search(
		Q::ifset($_REQUEST, 'query', ''),
		Media_Jukebox::settings($jukebox),
		function () use ($jukebox, $userId, $isHost) {
			if ($isHost) {
				return;
			}
			$quota = Users_Quota::check($userId, Media_Jukebox::key($jukebox), 'Media/jukebox/search', false, 1, array(), false);
			if (!($quota instanceof Users_Quota)) {
				throw new Media_Exception_Jukebox('Search limit reached. Paste a YouTube link instead.');
			}
			$quota->used(1);
		}
	);
}
