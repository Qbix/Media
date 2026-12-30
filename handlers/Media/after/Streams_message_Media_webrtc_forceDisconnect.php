<?php

/**
 * Make a removal stick: lower the person's access to the call,
 * make them leave it, and have the node server drop their connection.
 */
function Media_after_Streams_message_Media_webrtc_forceDisconnect($params)
{
	$stream = $params['stream'];
	$message = $params['message'];
	$content = Q::json_decode($message->content ? $message->content : '{}', true);
	$userId = Q::ifset($content, 'userId', null);
	if (!$userId || $userId === $message->byUserId || $userId === $stream->publisherId
	|| $stream->getAttribute('isWaitingRoom')) {
		return;
	}
	Media_WebRTC::markRemoved($stream->publisherId, $stream->name, $userId, $message->byUserId);
	$stream->leave(array('userId' => $userId));
	Q_Utils::sendToNode(array(
		"Q/method" => "Media/webrtc/removeParticipant",
		"publisherId" => $stream->publisherId,
		"streamName" => $stream->name,
		"userId" => $userId
	));
}
