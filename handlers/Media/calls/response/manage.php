<?php
/**
 * Lets the hosts of a call add someone to it or remove them from it
 */
function Media_calls_response_manage ($params) {
    $params = array_merge($_REQUEST, $params);
    Q_Valid::nonce(true);
    Q_Valid::requireFields(array('userId', 'action', 'webrtcStreamPublisher', 'webrtcStreamName'), $params, true);
    $currentUser = Users::loggedInUser(true);
    $userId = $params["userId"];
    $action = $params["action"];
    $webrtcStreamPublisher = $params["webrtcStreamPublisher"];
    $webrtcStreamName = $params["webrtcStreamName"];
    $eventsStreamPublisher = Q::ifset($params, "eventsStreamPublisher", null);
    $eventsStreamName = Q::ifset($params, "eventsStreamName", null);

    // fetch as the person asking, so the access checks are about them
    $webrtc = Streams_Stream::fetch($currentUser->id, $webrtcStreamPublisher, $webrtcStreamName, true);
    $allowed = ($action === "leave")
        ? Media_WebRTC::canRemove($webrtcStreamPublisher, $webrtcStreamName, $currentUser->id, $userId)
        : $webrtc->testAdminLevel("manage");
    if (!$allowed) {
        throw new Users_Exception_NotAuthorized();
    }

    $instructions = null;
    if ($action === "join") {
        $participant = $webrtc->join(compact("userId"));
        if ($participant && $participant->state === "participating") {
            $instructions = array(
                "joined" => true,
                "userId" => $userId,
                "webrtcStream" => array(
                    "publisherId" => $webrtcStreamPublisher,
                    "name" => $webrtcStreamName
                )
            );
        }
    } else if ($action === "leave") {
        $participant = $webrtc->leave(compact("userId"));
        if ($participant && $participant->state === "left") {
            $instructions = array("joined" => false, "userId" => $userId);
        }
    }

    if ($instructions && $eventsStreamPublisher && $eventsStreamName) {
        $eventsStream = Streams_Stream::fetch($currentUser->id, $eventsStreamPublisher, $eventsStreamName, true);
        $eventsStream->post(Users::communityId(), array(
            "type" => "Media/webrtc/guest",
            "instructions" => $instructions
        ), true);
    }
}
