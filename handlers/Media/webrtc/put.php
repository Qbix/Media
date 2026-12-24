<?php

function Media_webrtc_put($params = array()) {
    $params = array_merge($_REQUEST, $params);

    $loggedUserId = Users::loggedInUser(true)->id;
    $publisherId = Q::ifset($params, 'publisherId', null);
    $streamName = Q::ifset($params, 'streamName', null);
    $participantSid = Q::ifset($params, 'participantSid', null);

    if(Q_Request::slotName('diagnostics')) {
        //diagnostics records (device performance, WebRTC stats, errors) sent by Q.Media.Diagnostics client
        $stream = Media_Diagnostics::roomStream($publisherId, $streamName);
        if (!Media_Diagnostics::canWrite($stream)) {
            throw new Users_Exception_NotAuthorized();
        }
        $result = Media_Diagnostics::append(
            $stream,
            Q::ifset($params, 'kind', 'webrtc'),
            Q::ifset($params, 'connectionId', null),
            Q::ifset($params, 'data', '{}')
        );
        Q_Response::setSlot("diagnostics", $result);
    }
}
