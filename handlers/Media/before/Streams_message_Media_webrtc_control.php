<?php

/**
 * Messages that the other people in a call act on (removing someone,
 * changing permissions, making cohosts) may only be posted by someone
 * entitled to make that change.
 */
function Media_before_Streams_message_Media_webrtc_control($params)
{
	$stream = $params['stream'];
	$message = $params['message'];
	$byUserId = $message->byUserId;
	if (!empty($params['skipAccess']) || $byUserId === Q::app()) {
		return;
	}
	if ($message->type !== 'Media/webrtc/forceDisconnect') {
		if (!$stream->testAdminLevel('manage')) {
			throw new Users_Exception_NotAuthorized();
		}
		return;
	}
	$content = Q::json_decode($message->content ? $message->content : '{}', true);
	$userId = Q::ifset($content, 'userId', null);
	if (!$userId) {
		throw new Q_Exception_RequiredField(array('field' => 'userId'));
	}
	// leaving a call, e.g. from your other devices
	if ($userId === $byUserId) {
		return;
	}
	if ($stream->getAttribute('isWaitingRoom')) {
		// its publisher is the guest, and hosts of the call inherit access to it
		if ($userId === $stream->publisherId && $stream->testAdminLevel('manage')) {
			return;
		}
		throw new Users_Exception_NotAuthorized();
	}
	if (!Media_WebRTC::canRemove($stream->publisherId, $stream->name, $byUserId, $userId)) {
		throw new Users_Exception_NotAuthorized();
	}
}
