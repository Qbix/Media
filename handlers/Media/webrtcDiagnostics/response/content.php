<?php

/**
 * Page with diagnostics dashboard of a WebRTC room (Media/webrtc/diagnostics tool),
 * available to the room's host and co-hosts also after the call ended.
 * URL: meeting/diagnostics?publisherId=...&room=...[&sessionId=...][&kind=livestream]
 * @method Media_webrtcDiagnostics_response_content
 */
function Media_webrtcDiagnostics_response_content($params)
{
	$params = array_merge($_REQUEST, $params);
	if (!Users::loggedInUser()) {
		Q_Response::redirect(Q_Request::baseUrl(true));
		return '';
	}
	$publisherId = Q::ifset($params, 'publisherId', null);
	$room = Q::ifset($params, 'room', null);
	$stream = Media_Diagnostics::roomStream($publisherId, 'Media/webrtc/' . $room);
	if (!Media_Diagnostics::canRead($stream)) {
		throw new Users_Exception_NotAuthorized();
	}
	Q_Response::setMeta(array(
		array('name' => 'name', 'value' => 'robots', 'content' => 'noindex')
	));
	return Q::tool('Media/webrtc/diagnostics', array(
		'publisherId' => $stream->publisherId,
		'streamName' => $stream->name,
		'sessionId' => Q::ifset($params, 'sessionId', null),
		'kind' => Q::ifset($params, 'kind', null) === 'livestream' ? 'livestream' : 'webrtc'
	));
}
