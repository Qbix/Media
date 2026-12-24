<?php

/**
 * Diagnostics of a WebRTC room session for the dashboard (Media/webrtc/diagnostics tool).
 * Only host (publisher) and co-hosts (adminLevel "manage") can read it.
 * @method Media_webrtc_response_diagnostics
 * @param {array} [$_REQUEST]
 *   @param {string} $_REQUEST.publisherId room publisher
 *   @param {string} $_REQUEST.streamName room stream name
 *   @param {string} [$_REQUEST.sessionId] session to read, defaults to the latest one
 *   @param {string} [$_REQUEST.offsets] JSON {connectionKey: byteOffset} of data that was already read
 *   @param {string} [$_REQUEST.kind="webrtc"]
 * @return {array} {sessions, sessionId, currentSessionId, connections}
 */
function Media_webrtc_response_diagnostics($params = array()) {
    $params = array_merge($_REQUEST, $params);
    $stream = Media_Diagnostics::roomStream(
        Q::ifset($params, 'publisherId', null),
        Q::ifset($params, 'streamName', null)
    );
    if (!Media_Diagnostics::canRead($stream)) {
        throw new Users_Exception_NotAuthorized();
    }
    $kind = Q::ifset($params, 'kind', 'webrtc');
    $sessions = Media_Diagnostics::sessions($stream, $kind);
    $sessionId = Q::ifset($params, 'sessionId', null);
    if (!$sessionId) {
        $sessionId = $sessions ? $sessions[0]['id'] : null;
    }
    $offsets = Q::ifset($params, 'offsets', array());
    if (is_string($offsets)) {
        $offsets = json_decode($offsets, true);
    }
    if (!is_array($offsets)) {
        $offsets = array();
    }
    $result = array(
        'sessions' => $sessions,
        'sessionId' => $sessionId,
        'currentSessionId' => Media_Diagnostics::currentSessionId($stream),
        'roomActive' => !$stream->closedTime && !$stream->getAttribute('endTime', null),
        'serverTime' => round(microtime(true) * 1000),
        'connections' => $sessionId
            ? Media_Diagnostics::read($stream, $kind, $sessionId, $offsets)
            : new stdClass()
    );
    return Q_Response::setSlot('diagnostics', $result);
}
