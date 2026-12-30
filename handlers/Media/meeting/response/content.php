<?php

function Media_meeting_response_content($params)
{
	Q_Response::addScript('{{Media}}/js/pages/meeting.js');
	Q_Response::addStylesheet('{{Media}}/css/pages/meeting.css');

	//short URL of a room: /meeting/abc-defg-hij (see Media_WebRTC::meetingCode)
	$code = Q_Dispatcher::uri()->code;
	if ($code) {
		$invite = Media_WebRTC::fetchByMeetingCode($code);
		if ($invite) {
			Q_Response::setScriptData('Q.plugins.Media.meeting', array(
				'code' => $invite->token,
				'publisherId' => $invite->publisherId,
				'roomId' => substr($invite->streamName, strlen('Media/webrtc/')),
				'invitingUserId' => $invite->invitingUserId
			));
		} else {
			Q_Response::setScriptData('Q.plugins.Media.meeting', array('notFound' => true));
		}
	}
    /*$streamName = "Websites/article/123456";
    $publisherId = 'FTL';
    $communityId = 'FTL';
    $asUserId = 'FTL';
    $stream = Streams_Stream::fetch($publisherId, $publisherId, $streamName);


    Streams::relate(
        $asUserId,
        $communityId,
        'Websites/article/123',
        'Websites/announcements',
        $stream->publisherId,
        $stream->name
    );*/

	return Q::view("Media/content/meeting.php");
}

