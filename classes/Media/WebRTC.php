<?php
require_once USERS_PLUGIN_DIR.DS.'vendor'.DS.'autoload.php';

use Twilio\Jwt\AccessToken;
use Twilio\Jwt\Grants\VideoGrant;
use Twilio\Rest\Client;


/**
 * Base class for Media_WebRTC_... adapters
 *
 * @class Media_WebRTC
 */
abstract class Media_WebRTC
{

    /**
     * Creates or joins a room
     * @method getOrCreateRoomStream
     * @param {string} $publisherId Id of room's publisher
     * @param {string} $roomId Room id in Qbix (last segment of stream name).
     *  If it is empty, then a new room is created.
     * @param {string} $resumeClosed Use existing stream if it exists
     * @param {integer|string} $writeLevel To be used
     * @return {array} The keys are "stream", "created", "roomId", "socketServer"
     */
    static function getOrCreateRoomStream($publisherId, $roomId, $resumeClosed, $accessLevels = ['readLevel' => 40, 'writeLevel' => 23, 'adminLevel' => 20], $permissions = ['mic', 'camera', 'screen']) {
        if (empty($publisherId)) {
            throw new Q_Exception_RequiredField(array('field' => 'publisherId'));
        }

        if(count($accessLevels) < 3) {
            $accessLevels = array_merge (['readLevel' => 40, 'writeLevel' => 23, 'adminLevel' => 20], $accessLevels);
        }

        $webrtcStream = Media_WebRTC::getOrCreateStream($publisherId, $roomId, $resumeClosed, $permissions, $accessLevels);

        if (!$webrtcStream) {
            throw new Exception('Something went wrong when creating WebRTC stream');
        }

        if ($resumeClosed) {
            $webrtcStream->closedTime = null;
            $webrtcStream->changed();

            $endTime = $webrtcStream->getAttribute('endTime');
            $startTime = $webrtcStream->getAttribute('startTime');
            if($startTime == null || ($endTime != null && round(microtime(true) * 1000) > $endTime)) {
                $startTime =  round(microtime(true) * 1000);
                $webrtcStream->setAttribute('startTime', $startTime);
                $webrtcStream->clearAttribute('endTime');
                $webrtcStream->save();
            }
        }

        return $webrtcStream;
    }

    static function createWaitingRoomStream() {
        $userId = Users::loggedInUser(true)->id;
        $fields = array(
            'title' => Streams::displayName($userId) . " waiting room"
        );

        $fields['readLevel'] = 0;
        $fields['writeLevel'] = 0;
        $fields['adminLevel'] = 0;

        $stream = Streams::create($userId, $userId, 'Media/webrtc', $fields);
        if($stream) {
            $stream->setAttribute('isWaitingRoom', true);
            $stream->save();
            return $stream;
        } else {
            throw new Exception("Something went wrong when creating waiting room");
        }
    }

    static function scheduleOrUpdateRoomStream($streamName, $publisherId, $meetingParams) {
        $response = [];
        //update existing room stream
        if (!is_null($streamName) && !is_null($publisherId)) {
            $webrtcStream = Streams_Stream::fetch(Users::loggedInUser(true)->id, $publisherId, $streamName);

            if (is_null($webrtcStream)) {
                throw new Exception("Stream not found");
            }
            if(!$webrtcStream->testAdminLevel('manage')) {
                throw new Users_Exception_NotAuthorized();
            }

        } else {
            //create (schedule) new room stream

            if(is_null($meetingParams)) {
                throw new Q_Exception_RequiredField(array('field' => 'meetingParams'));
            }

            if(is_array($meetingParams['accessType'])) {
                $accessLevels = array_merge(['readLevel' => 10, 'writeLevel' => 0, 'adminLevel' => 0], $meetingParams['accessType']);
            } else {
                $accessLevels = $meetingParams['accessType'] == 'trusted' ? ['readLevel' => 10, 'writeLevel' => 0, 'adminLevel' => 0] : ['readLevel' => 40, 'writeLevel' => 23, 'adminLevel' => 20];
            }

            $webrtcStream = Media_WebRTC::getOrCreateRoomStream(Users::loggedInUser(true)->id, null, false, $accessLevels, null);
            $publisherId = $webrtcStream->fields['publisherId'];
            $streamName = $webrtcStream->fields['name'];
        }
        if (array_key_exists('endTimeTs', $meetingParams)) {
            $webrtcStream->setAttribute('scheduledStartTime', $meetingParams['startTimeTs']);
        }
        if (array_key_exists('endTimeTs', $meetingParams)) {
            $webrtcStream->setAttribute('scheduledEndTime', $meetingParams['endTimeTs']);
        }
        if (array_key_exists('timeZoneString', $meetingParams)) {
            $webrtcStream->setAttribute('timeZoneString', $meetingParams['timeZoneString']);
        }
        if (array_key_exists('accessType', $meetingParams)) {
            $webrtcStream->setAttribute('accessType', $meetingParams['accessType']);
        }
        if (array_key_exists('scheduleLivestream', $meetingParams)) {
            $webrtcStream->setAttribute('scheduleLivestream', $meetingParams['scheduleLivestream']);
        }

        if(array_key_exists('topic', $meetingParams) && !empty($meetingParams['topic'])) {
            $webrtcStream->title = $meetingParams['topic'];
        }

        if($meetingParams['accessType'] == 'trusted') {
            $webrtcStream->adminLevel = 0;
            $webrtcStream->writeLevel = 0;
            $webrtcStream->readLevel = 0;

            //if webrtc call in currently in progress, then give its active participants regular access
            $participants = $webrtcStream->getParticipants(array(
                "state" => "participating"
            ));

            foreach ($participants as $participant) {
                if($publisherId == $participant->fields['userId']) {
                    continue;
                }
                self::admitUserToRoom($publisherId, $streamName, null, $participant->fields['userId']);
            }
        } else if($meetingParams['accessType'] == 'open') {
            $webrtcStream->readLevel = Streams::$READ_LEVEL['max'];
            $webrtcStream->writeLevel = Streams::$WRITE_LEVEL['relate'];
            $webrtcStream->adminLevel = Streams::$ADMIN_LEVEL['invite'];
        }

        $webrtcStream->changed();
        $webrtcStream->save();

        if (array_key_exists('invitedAttendeesIds', $meetingParams)) {
            $invites = Streams_Invite::select()->where(
                array(
                    'streamName' => $streamName,
                    'publisherId' => $publisherId,
                    'invitingUserId' => Users::loggedInUser(true)->id,
                    'userId !=' => ''
                )
            )->fetchDbRows();
           
            if($meetingParams['invitedAttendeesIds'] === 'none') { //all invited users were removed via webrtc scheduler tool
                $usersToInvite = [];
            } else {
                $usersToInvite = $meetingParams['invitedAttendeesIds'];
            }

            //remove invites for users who were removed from "attendees" AND remove redundant (duplicate) invites just in case
            $groupedByUserId = [];
            foreach ($invites as $item) {
                $groupedByUserId[$item->fields['userId']][] = $item;
            }
            $mostRecentTimes = [];
            foreach ($groupedByUserId as $id => $items) {
                usort($items, function ($a, $b) {
                    return strtotime($b->fields['insertedTime']) - strtotime($a->fields['insertedTime']);
                });
                $mostRecentTimes[$id] = $items[0]->fields['insertedTime'];
            }

            $invitesToRemove = array_filter($invites, function ($item) use ($mostRecentTimes, $usersToInvite) {
                return $item->fields['insertedTime'] !== $mostRecentTimes[$item->fields['userId']] || array_search($item->fields['userId'], $usersToInvite) === false;
            });

            foreach ($invitesToRemove as $item) {
                $item->remove();
                $access = new Streams_Access();
                $access->publisherId = $publisherId;
                $access->streamName = $streamName;
                $access->ofUserId = $item->fields['userId'];
                if ($access->retrieve()) {
                    $access->remove();
                }
                if (!empty($item->fields['userId'])) {
                    Media_WebRTC::cancelAccessToRoom($publisherId, $streamName, $item->fields['userId']);
                }
            }

            //skip existing invites and send invites only to users who was not previously invited
            $newInvites = array_filter($usersToInvite, function ($userId) use ($invites) {
                foreach ($invites as $invite) {
                    if ($invite->fields['userId'] == $userId) {
                        return false;
                    }
                }
                return true;
            });

            if (count($newInvites) !== 0) {
                $uri = Q_Uri::url("Media/meeting");
                $webrtcStream->invite(['userId' => $newInvites], ['appUrl' => $uri, 'readLevel' => 40, 'writeLevel' => 23, 'adminLevel' => 20]);
            }
        }

        if(filter_var($meetingParams['scheduleLivestream'], FILTER_VALIDATE_BOOLEAN) === true) {
            $response['livestreamStream'] = Media_Livestream::createOrUpdateLivestreamStream($publisherId, $streamName, !is_null($meetingParams['startTimeTs']) && !empty($meetingParams['startTimeTs']) ? $meetingParams['startTimeTs'] / 1000 : null);
        }

        $response['webrtcStream'] = $webrtcStream;

        return $response;
    }

    static function getRoomStreamByInviteToken($invite) {
        return Streams_Stream::fetch(Users::loggedInUser(true)->id, $invite->publisherId, $invite->streamName, true);
    }

    static function getRoomStreamRelatedTo($toPublisherId, $toStreamName, $fromPublisherId, $fromStreamName, $type, $resumeClosed) {
        if (empty($toPublisherId)) {
            throw new Q_Exception_RequiredField(array('field' => 'publisherId'));
        }

        $fields = array(
            "toPublisherId" => $toPublisherId,
            "toStreamName" => $toStreamName,
            "type" => $type
        );

        if(!is_null($fromPublisherId)) {
            $fields['fromPublisherId'] = $fromPublisherId;
        }
        if(!is_null($fromStreamName)) {
            $fields['fromStreamName'] = $fromStreamName;
        }
        
        $lastRelated = Streams_RelatedTo::select()->where($fields)->orderBy("weight", false)->limit(1)->fetchDbRow();

        if ($lastRelated) {
            $webrtcStream = Streams_Stream::fetch(null, $lastRelated->fields['fromPublisherId'], $lastRelated->fields['fromStreamName']);

            if ($webrtcStream && $resumeClosed) {
                $webrtcStream->closedTime = null;
                $webrtcStream->changed();

                $endTime = $webrtcStream->getAttribute('endTime');
                $startTime = $webrtcStream->getAttribute('startTime');
                if($startTime == null || ($endTime != null && round(microtime(true) * 1000) > $endTime)) {
                    $startTime =  round(microtime(true) * 1000);
                    $webrtcStream->setAttribute('startTime', $startTime);
                    $webrtcStream->clearAttribute('endTime');
                    $webrtcStream->save();
                }


            }

            if (!$webrtcStream->testWriteLevel('join')) {
                throw new Users_Exception_NotAuthorized();
            }
            return $webrtcStream;
        }


        return null;
    }

    /**
     * @method getTwilioTurnCredentials Retrievs credentials for using twilio turn server
     * @return {Array|null}
     * @throws Twilio_Exception
     */
    static function getTwilioTurnCredentials() {
        $twilioAccountSid = Q_Config::expect('Media', 'twilio', 'accountSid');
        $twilioApiKey = Q_Config::expect('Media', 'twilio', 'apiKey');
        $twilioApiSecret = Q_Config::expect('Media', 'twilio', 'apiSecret');
        $authToken = Q_Config::expect('Media', 'twilio', 'authToken');

        $twilio = new Client($twilioApiKey, $twilioApiSecret, $twilioAccountSid);

        $token = $twilio->tokens->create();

        return $token->iceServers;
    }

    /**
     * Fetch Media/webrtc stream and check permissions
     * @method fetchStream
     * @param {string} $publisherId publisher of stream
     * @param {string} $roomId Room Id of room (last part of stream name)
     * @param {string} $resumeClosed Return existing stream if it exist, or create new otherwise
     * @return {array} The keys are "stream", "created", "roomId", "socketServer"
     */
    static function fetchStream($publisherId, $roomId, $resumeClosed) {
        if (!empty($roomId)) {
            $streamName = "Media/webrtc/$roomId";
            $stream = Streams_Stream::fetch(Users::loggedInUser(true)->id, $publisherId, $streamName);
            if (!$stream) {
                return null;
            }
            if (self::isRemoved($publisherId, $streamName, Users::loggedInUser(true)->id)) {
                throw new Exception("You were removed from this call");
            }
            // someone sent to the waiting room gets the room, to wait there
            if (!$stream->testReadLevel("max")
            && !self::isWaiting($publisherId, $streamName, Users::loggedInUser(true)->id)) {
                throw new Exception("Access denied");
            }
            if (($stream && $resumeClosed) || ($stream && empty($stream->closedTime))) {

                if($resumeClosed) {
                    $stream->closedTime = null;
                    $stream->changed();

                }

                return $stream;
            }
        }

        return null;
    }

    /**
     * Create Media/webrtc stream
     * @method createStream
     * @param {string} $publisherId publisher of stream
     * @param {string} $roomId Room Id of room (last part of stream name)
     * @param {string} $resumeClosed Return existing stream if it exist, or create new otherwise
     * @return {array} The keys are "stream", "created", "roomId", "socketServer"
     */
    static function createStream($publisherId, $roomId, $accessLevels, $permissions) {
        $streamName = null;

        if (!empty($roomId)) {
            $streamName = "Media/webrtc/$roomId";
        }

        // check quota
        //UNCOMMENT BEFORE COMMIT$quota = Users_Quota::check($publisherId, '', 'Media/webrtc', true, 1, Users::roles());
        $text = Q_Text::get('Media/content');
        $fields = array(
            'title' => Q::interpolate($text['webrtc']['streamTitle'], array(Streams::displayName($publisherId)))
        );

        $fields['name'] = $streamName;
        $fields['readLevel'] = $accessLevels['readLevel'];
        $fields['writeLevel'] = $accessLevels['writeLevel'];
        $fields['adminLevel'] = $accessLevels['adminLevel'];

        $stream = Streams::create($publisherId, $publisherId, 'Media/webrtc', $fields);

        if (!$stream) {
            throw new Q_Exception("Failed during create webrtc stream");
        }

        foreach($permissions as $permissionName) {
            $stream->addPermission($permissionName);
        }
        $stream->changed();
        $stream->save();

        self::createAccessForContactLabelsIfNotExist($stream->fields['publisherId'],  $stream->fields['name']);

        return $stream;
        // set quota
        /*UNCOMMENT BEFORE COMMIT if ($stream && $quota instanceof Users_Quota) {
            $quota->used();

            return $stream;
        }*/
    }

    /**
     * Creates default access rows for the contanct labels that are supposed to be used as roles in WebRTC streams (hosts, screeners).
     * @method createAccessForContactLabelsIfNotExist
     * @param {string} $publisherId publisher of stream that access rows are created for
     * @param {string} $streamName name of stream that access rows are created for
     * @return {boolean} whether rows was created (false may mean that access already exist)
     */
    static function createAccessForContactLabelsIfNotExist($publisherId, $streamName)
    {
        $created = false;

        $access = new Streams_Access();
        $access->publisherId = $publisherId;
        $access->streamName = $streamName;
        $access->ofContactLabel = 'Users/hosts';
        if (!$access->retrieve()) {
            $access->adminLevel = Streams::$ADMIN_LEVEL['manage'];
            $access->writeLevel = Streams::$WRITE_LEVEL['max'];
            $access->readLevel = Streams::$READ_LEVEL['max'];
            $access->save();
            $created = true;
        }

        $access = new Streams_Access();
        $access->publisherId = $publisherId;
        $access->streamName = $streamName;
        $access->ofContactLabel = 'Users/screeners';
        if (!$access->retrieve()) {
            $access->readLevel = Streams::$WRITE_LEVEL['max'];
            $access->writeLevel = Streams::$WRITE_LEVEL['edit'];
            $access->save();
            $created = true;
        }

        return $created;
    }


    /**
     * Create or fetch Media/webrtc stream
     * @method getOrCreateStream
     * @param {string} $publisherId publisher of stream
     * @param {string} $roomId Room Id of room (last part of stream name)
     * @param {string} $resumeClosed Return existing stream if it exist, or create new otherwise
     * @return {array} The keys are "stream", "created", "roomId", "socketServer"
     */
    static function getOrCreateStream($publisherId, $roomId, $resumeClosed, $permissions, $accessLevels) {
        if(strpos($roomId ? $roomId : '', 'Media/webrtc/') !== false) {
            $roomId = explode('/', $roomId)[2];
        }

        $existingRoomStream = null;
        if(!empty($roomId)) {
            $existingRoomStream = self::fetchStream($publisherId, $roomId, $resumeClosed);
        }

        if(!is_null($existingRoomStream)) {
            return $existingRoomStream;
        } else {
            return self::createStream($publisherId, $roomId, $accessLevels, $permissions);
        }

        throw new Q_Exception("Failed during create webrtc stream");
    }

    /**
     * Rank of a user in a call, for deciding who may remove whom.
     * The publisher and anyone with "max" admin level rank highest,
     * then anyone with "manage" (by default the Users/hosts label), then everyone else.
     * @method rank
     * @static
     * @param {string} $publisherId
     * @param {string} $streamName
     * @param {string} $userId
     * @return {integer}
     */
    static function rank($publisherId, $streamName, $userId) {
        if ($userId === $publisherId) {
            return Streams::$ADMIN_LEVEL['max'];
        }
        $stream = Streams_Stream::fetch($userId, $publisherId, $streamName);
        if (!$stream) {
            return 0;
        }
        foreach (array('max', 'manage') as $level) {
            if ($stream->testAdminLevel($level)) {
                return Streams::$ADMIN_LEVEL[$level];
            }
        }
        return 0;
    }

    /**
     * Whether one user may remove another from a call:
     * needs "manage" admin level, and a higher rank than the person being removed.
     * @method canRemove
     * @static
     */
    static function canRemove($publisherId, $streamName, $byUserId, $userId) {
        $rank = self::rank($publisherId, $streamName, $byUserId);
        return $rank >= Streams::$ADMIN_LEVEL['manage']
            && $rank > self::rank($publisherId, $streamName, $userId);
    }

    /**
     * Removes someone from a call: they can see it exists, and nothing more.
     * What they had before is remembered, so allowBack() can restore it.
     * @method markRemoved
     * @static
     */
    static function markRemoved($publisherId, $streamName, $userId, $byUserId) {
        $access = self::userAccess($publisherId, $streamName, $userId);
        if ($access && (int)$access->readLevel > Streams::$READ_LEVEL['none']
        && !self::isRemovedHere($publisherId, $streamName, $userId)) {
            self::rememberAccess($publisherId, $streamName, $userId, array(
                (int)$access->readLevel, (int)$access->writeLevel,
                (int)$access->adminLevel, $access->grantedByUserId
            ));
        }
        self::setUserAccess($publisherId, $streamName, $userId, array(
            'readLevel' => Streams::$READ_LEVEL['see'],
            'writeLevel' => Streams::$WRITE_LEVEL['none'],
            'adminLevel' => Streams::$ADMIN_LEVEL['none'],
            'grantedByUserId' => $byUserId
        ));
    }

    /**
     * Stores, or with null forgets, the access someone had before being removed
     * @method rememberAccess
     * @static
     */
    private static function rememberAccess($publisherId, $streamName, $userId, $levels) {
        $stream = Streams_Stream::fetch($publisherId, $publisherId, $streamName);
        if (!$stream) {
            return;
        }
        $all = $stream->getAttribute('removedAccess', array());
        if ($levels) {
            $all[$userId] = $levels;
        } else {
            unset($all[$userId]);
        }
        $stream->setAttribute('removedAccess', $all);
        $stream->save();
    }

    /**
     * Whether someone was removed from this particular call
     * @method isRemovedHere
     * @static
     */
    static function isRemovedHere($publisherId, $streamName, $userId) {
        $access = new Streams_Access();
        $access->publisherId = $publisherId;
        $access->streamName = $streamName;
        $access->ofUserId = $userId;
        return $access->retrieve()
            && (int)$access->readLevel === Streams::$READ_LEVEL['see']
            && (int)$access->writeLevel === Streams::$WRITE_LEVEL['none']
            && (int)$access->adminLevel === Streams::$ADMIN_LEVEL['none'];
    }

    /**
     * Whether someone was removed from this call, or from a call that it
     * inherits access from (as breakout rooms do)
     * @method isRemoved
     * @static
     */
    static function isRemoved($publisherId, $streamName, $userId, &$seen = array()) {
        if (isset($seen["$publisherId\t$streamName"])) {
            return false;
        }
        $seen["$publisherId\t$streamName"] = true;
        if (self::isRemovedHere($publisherId, $streamName, $userId)) {
            return true;
        }
        $stream = Streams_Stream::fetch($publisherId, $publisherId, $streamName);
        foreach (self::parentCalls($stream) as $parent) {
            if (self::isRemoved($parent[0], $parent[1], $userId, $seen)) {
                return true;
            }
        }
        return false;
    }

    /**
     * The calls that a room belongs under: those it inherits access from,
     * and for a table of an event's program, the event's room
     * @method parentCalls
     * @static
     * @return {array} of array(publisherId, streamName)
     */
    static function parentCalls($stream) {
        $result = array();
        if (!$stream) {
            return $result;
        }
        $inherit = json_decode((string)$stream->inheritAccess, true);
        foreach ((array)$inherit as $parent) {
            if (is_array($parent) && count($parent) === 2
            && strpos($parent[1], 'Media/webrtc/') === 0) {
                $result[] = array($parent[0], $parent[1]);
            }
        }
        return array_merge($result, self::eventRoomsOfTable($stream));
    }

    /**
     * The rooms that belong under a call, such as its breakout rooms
     * @method childCalls
     * @static
     * @return {array} of array(publisherId, streamName)
     */
    static function childCalls($publisherId, $streamName) {
        $result = array();
        $related = Streams_RelatedTo::select()->where(array(
            'toPublisherId' => $publisherId,
            'toStreamName' => $streamName
        ))->ignoreCache()->fetchDbRows();
        foreach ($related as $r) {
            if ($r->type === 'Media/webrtc/waitingRoom'
            || strpos($r->fromStreamName, 'Media/webrtc/') !== 0) {
                continue;
            }
            $child = Streams_Stream::fetch($r->fromPublisherId, $r->fromPublisherId, $r->fromStreamName);
            if (in_array(array($publisherId, $streamName), self::parentCalls($child))) {
                $result[] = array($r->fromPublisherId, $r->fromStreamName);
            }
        }
        return array_merge($result, self::programTablesOfRoom($publisherId, $streamName));
    }

    /**
     * The room of the event that a program's table is a breakout room of.
     * Events and their programs come from the Calendars plugin.
     * @method eventRoomsOfTable
     * @static
     * @param {Streams_Stream} $table
     * @return {array} of array(publisherId, streamName)
     */
    protected static function eventRoomsOfTable($table) {
        $rooms = array();
        if (!class_exists('Calendars_Program') || !class_exists('Calendars_Online')) {
            return $rooms;
        }
        foreach (self::relationsFrom($table->publisherId, $table->name, Calendars_Program::TABLE_RELATION) as $r) {
            foreach (self::relationsFrom($r->toPublisherId, $r->toStreamName, Calendars_Program::RELATION) as $p) {
                $event = Streams_Stream::fetch(null, $p->toPublisherId, $p->toStreamName);
                $room = $event ? Calendars_Online::room($event) : null;
                if ($room) {
                    $rooms[] = array($room->publisherId, $room->name);
                }
            }
        }
        return $rooms;
    }

    /**
     * The tables of the programs of the event that a room belongs to
     * @method programTablesOfRoom
     * @static
     * @return {array} of array(publisherId, streamName)
     */
    protected static function programTablesOfRoom($publisherId, $streamName) {
        $rooms = array();
        if (!class_exists('Calendars_Program') || !class_exists('Calendars_Online')) {
            return $rooms;
        }
        foreach (self::relationsFrom($publisherId, $streamName, Calendars_Online::ROOM_RELATION) as $r) {
            $programs = Streams_RelatedTo::select()->where(array(
                'toPublisherId' => $r->toPublisherId,
                'toStreamName' => $r->toStreamName,
                'type' => Calendars_Program::RELATION
            ))->ignoreCache()->fetchDbRows();
            foreach ($programs as $p) {
                $program = Streams_Stream::fetch(null, $p->fromPublisherId, $p->fromStreamName);
                foreach ($program ? Calendars_Program::tables($program) : array() as $table) {
                    $rooms[] = array($table['publisherId'], $table['streamName']);
                }
            }
        }
        return $rooms;
    }

    protected static function relationsFrom($publisherId, $streamName, $type) {
        return Streams_RelatedTo::select()->where(array(
            'fromPublisherId' => $publisherId,
            'fromStreamName' => $streamName,
            'type' => $type
        ))->ignoreCache()->fetchDbRows();
    }

    /**
     * Removes someone from a call and from its breakout rooms,
     * and disconnects them. Check canRemove() first.
     * @method removeFromCall
     * @static
     */
    static function removeFromCall($publisherId, $streamName, $userId, $byUserId) {
        $rooms = array(array($publisherId, $streamName));
        foreach (self::childCalls($publisherId, $streamName) as $child) {
            // never from their own room, or one where they were already removed
            if ($userId !== $child[0] && !self::isRemovedHere($child[0], $child[1], $userId)) {
                $rooms[] = $child;
            }
        }
        foreach ($rooms as $room) {
            self::markRemoved($room[0], $room[1], $userId, $byUserId);
            $stream = Streams_Stream::fetch($room[0], $room[0], $room[1]);
            if ($stream) {
                $stream->leave(array('userId' => $userId));
            }
            Q_Utils::sendToNode(array(
                "Q/method" => "Media/webrtc/removeParticipant",
                "publisherId" => $room[0],
                "streamName" => $room[1],
                "userId" => $userId
            ));
        }
        // so that letting them back in undoes this removal, and no other
        $call = Streams_Stream::fetch($publisherId, $publisherId, $streamName);
        if ($call && count($rooms) > 1) {
            $all = $call->getAttribute('removedFromRooms', array());
            $all[$userId] = array_values(array_slice($rooms, 1));
            $call->setAttribute('removedFromRooms', $all);
            $call->save();
        }
    }

    /**
     * Sends someone to the waiting room: they need to be admitted again
     * @method markWaiting
     * @static
     */
    static function markWaiting($publisherId, $streamName, $userId, $byUserId) {
        self::setUserAccess($publisherId, $streamName, $userId, array(
            'readLevel' => Streams::$READ_LEVEL['none'],
            'writeLevel' => Streams::$WRITE_LEVEL['none'],
            'adminLevel' => Streams::$ADMIN_LEVEL['none'],
            'grantedByUserId' => $byUserId
        ));
    }

    /**
     * @method isWaiting
     * @static
     */
    static function isWaiting($publisherId, $streamName, $userId) {
        $access = new Streams_Access();
        $access->publisherId = $publisherId;
        $access->streamName = $streamName;
        $access->ofUserId = $userId;
        return $access->retrieve()
            && (int)$access->readLevel === Streams::$READ_LEVEL['none'];
    }

    /**
     * Opens (or reopens) the current user's waiting room for a call
     * @method enterWaitingRoom
     * @static
     * @param {Streams_Stream} $webrtcStream
     * @param {string} $socketId to close the waiting room if they go offline
     * @return {Streams_Stream} the waiting room
     */
    static function enterWaitingRoom($webrtcStream, $socketId) {
        $userId = Users::loggedInUser(true)->id;
        $publisherId = $webrtcStream->fields['publisherId'];
        $waiting = self::getRoomStreamRelatedTo($publisherId, $webrtcStream->fields['name'], $userId, null, 'Media/webrtc/waitingRoom', true);
        $isNew = !$waiting;
        if ($isNew) {
            $waiting = self::createWaitingRoomStream();
        }
        $waiting->setAttribute('socketId', $socketId);
        $waiting->setAttribute('status', 'waiting');
        $waiting->join(array('subscribed' => true));
        $waiting->subscribe(array('userId' => $publisherId));
        if ($isNew) {
            $waiting->relateTo((object)array(
                "publisherId" => $publisherId,
                "name" => $webrtcStream->fields['name']
            ), 'Media/webrtc/waitingRoom', $publisherId, array(
                "inheritAccess" => false,
                "weight" => time(),
                "skipAccess" => true
            ));
        }
        // the hosts of the call need to see it
        $inherit = json_decode((string)$waiting->inheritAccess, true);
        $inherit = is_array($inherit) ? $inherit : array();
        $parent = array($publisherId, $webrtcStream->fields['name']);
        if (!in_array($parent, $inherit)) {
            $inherit[] = $parent;
        }
        $waiting->inheritAccess = json_encode($inherit);
        $waiting->changed();
        $waiting->save();

        $webrtcStream->post($publisherId, array('type' => 'Media/webrtc/waitingRooom'));

        // if they close the tab, close the waiting room
        Q_Utils::sendToNode(array(
            "Q/method" => "Users/addEventListener",
            "socketId" => $socketId,
            "userId" => $userId,
            "eventName" => 'disconnect',
            "handlerToExecute" => 'Media/webrtc',
            "data" => array(
                "cmd" => 'closeStream',
                "publisherId" => $waiting->fields['publisherId'],
                "streamName" => $waiting->fields['name']
            )
        ));
        return $waiting;
    }

    /**
     * People removed from a call, with who removed them
     * @method removedUsers
     * @static
     * @return {array} of array("userId" => ..., "byUserId" => ...)
     */
    static function removedUsers($publisherId, $streamName) {
        $rows = Streams_Access::select()->where(array(
            'publisherId' => $publisherId,
            'streamName' => $streamName,
            'readLevel' => Streams::$READ_LEVEL['see'],
            'writeLevel' => Streams::$WRITE_LEVEL['none'],
            'adminLevel' => Streams::$ADMIN_LEVEL['none']
        ))->fetchDbRows();
        $result = array();
        foreach ($rows as $row) {
            if ($row->ofUserId) {
                $result[] = array('userId' => $row->ofUserId, 'byUserId' => $row->grantedByUserId);
            }
        }
        return $result;
    }

    /**
     * Let a removed person back in. Needs "manage", and a rank
     * at least as high as that of whoever removed them.
     * @method allowBack
     * @static
     */
    static function allowBack($publisherId, $streamName, $byUserId, $userId) {
        $rank = self::rank($publisherId, $streamName, $byUserId);
        if ($rank < Streams::$ADMIN_LEVEL['manage']
        || !self::isRemovedHere($publisherId, $streamName, $userId)) {
            throw new Users_Exception_NotAuthorized();
        }
        $access = new Streams_Access();
        $access->publisherId = $publisherId;
        $access->streamName = $streamName;
        $access->ofUserId = $userId;
        $access->retrieve();
        if ($access->grantedByUserId
        && $rank < self::rank($publisherId, $streamName, $access->grantedByUserId)) {
            throw new Users_Exception_NotAuthorized();
        }
        self::restoreAccess($publisherId, $streamName, $userId);
        $stream = Streams_Stream::fetch($publisherId, $publisherId, $streamName);
        $rooms = $stream->getAttribute('removedFromRooms', array());
        if (!empty($rooms[$userId])) {
            foreach ($rooms[$userId] as $room) {
                if (self::isRemovedHere($room[0], $room[1], $userId)) {
                    self::restoreAccess($room[0], $room[1], $userId);
                }
            }
            unset($rooms[$userId]);
            $stream->setAttribute('removedFromRooms', $rooms);
            $stream->save();
        }
    }

    /**
     * Puts back the access that someone had before being removed
     * @method restoreAccess
     * @static
     */
    private static function restoreAccess($publisherId, $streamName, $userId) {
        $stream = Streams_Stream::fetch($publisherId, $publisherId, $streamName);
        $previous = Q::ifset($stream->getAttribute('removedAccess', array()), $userId, null);
        if (!$previous) {
            self::removeUserAccess($publisherId, $streamName, $userId);
            return;
        }
        self::setUserAccess($publisherId, $streamName, $userId, array(
            'readLevel' => $previous[0],
            'writeLevel' => $previous[1],
            'adminLevel' => $previous[2],
            'grantedByUserId' => $previous[3]
        ));
        self::rememberAccess($publisherId, $streamName, $userId, null);
    }

    /**
     * The access row for one person on a stream, or null
     * @method userAccess
     * @static
     */
    static function userAccess($publisherId, $streamName, $userId) {
        $access = new Streams_Access();
        $access->publisherId = $publisherId;
        $access->streamName = $streamName;
        $access->ofUserId = $userId;
        return $access->retrieve() ? $access : null;
    }

    /**
     * Creates or changes the access row for one person on a stream.
     * Rows are updated by a query on these three columns, because saving a
     * retrieved row whose other key columns are NULL changes nothing.
     * @method setUserAccess
     * @static
     */
    static function setUserAccess($publisherId, $streamName, $userId, $fields) {
        $where = array(
            'publisherId' => $publisherId,
            'streamName' => $streamName,
            'ofUserId' => $userId
        );
        if (self::userAccess($publisherId, $streamName, $userId)) {
            Streams_Access::update()->set($fields)->where($where)->execute();
            return;
        }
        $access = new Streams_Access(array_merge($where, $fields));
        // part of the primary key, so they must not be NULL
        $access->ofContactLabel = '';
        $access->ofParticipantRole = '';
        $access->save();
    }

    /**
     * @method removeUserAccess
     * @static
     */
    static function removeUserAccess($publisherId, $streamName, $userId) {
        Streams_Access::delete()->where(array(
            'publisherId' => $publisherId,
            'streamName' => $streamName,
            'ofUserId' => $userId
        ))->execute();
    }

    /**
     * Gives the user access to WebRTC room (stream of type Media/webrtc) by creating access record in the DB
     * This method is called when user is currently in the waiting room before joining WebRTC room
     * @method admitUserToRoom
     * @param {string} $publisherId publisherId of stream (type: Media/webrtc)
     * @param {string} $streamName streamName of WebRTC stream
     * @param {string} $waitingRoomStreamName stream name of the user's waiting room where user is waiting before joining the WebRTC room
     * @param {string} $userIdToAdmit id of a user to whom access to WebRTC room will be given
     */
    static function admitUserToRoom($publisherId, $streamName, $waitingRoomStreamName, $userIdToAdmit) {
        $webrtcStream = Streams_Stream::fetch(Users::loggedInUser(true)->id, $publisherId, $streamName);
        if(!$webrtcStream->testAdminLevel('manage')) {
            throw new Users_Exception_NotAuthorized();
        }

        if($userIdToAdmit == $publisherId) {
            throw new Exception("Admin's permissions/access cannot be changed");
        }

        self::setUserAccess($publisherId, $streamName, $userIdToAdmit, array(
            'readLevel' => Streams::$READ_LEVEL['max'],
            'writeLevel' => Streams::$WRITE_LEVEL['relate'],
            'adminLevel' => Streams::$ADMIN_LEVEL['invite']
        ));

        if ($waitingRoomStreamName) {
            $waitingRoomStream = Streams_Stream::fetch($userIdToAdmit, $userIdToAdmit, $waitingRoomStreamName);

            //print_r($waitingRoomStream);die;
            if (!is_null($waitingRoomStream)) {
                $waitingRoomStream->setAttribute('status', 'accepted');
                //$waitingRoomStream->close($userIdToAdmit);
                $waitingRoomStream->changed();
                //$waitingRoomStream->save();

                $waitingRoomStream->post($userIdToAdmit, array(
                    'type' => 'Media/webrtc/admit',
                    'instructions' => ['msg' => 'You will be joined to the room now']
                ));
            }
        }
    }

    /**
     * Cancels access to webrtc room for specific participant by his user id by changing access record (readLevel) in DB
     * This method is called when the host clicks "Put in waiting room" near the WebRTC participant
     * @method cancelAccessToRoom
     * @param {string} $publisherId publisherId of stream (type: Media/webrtc)
     * @param {string} $streamName streamName of WebRTC stream
     * @param {string} $userId user id of participant to whom access will be canceled
     */
    static function cancelAccessToRoom($publisherId, $streamName, $userId) {
        if(!self::canRemove($publisherId, $streamName, Users::loggedInUser(true)->id, $userId)) {
            throw new Users_Exception_NotAuthorized();
        }

        if($userId == $publisherId) {
            throw new Exception("Admin's permissions/access cannot be changed");
        }

        self::markWaiting($publisherId, $streamName, $userId, Users::loggedInUser(true)->id);

        $signalingServer = self::getSignalingSocketServerAddress();

        if($signalingServer) {
            Q_Utils::sendToNode(array(
                "Q/method" => "Media/webrtc/putInWaitingRoom",
                "roomPublisherId" => $publisherId,
                "userId" => $userId,
                "roomId" => explode('/', $streamName)[2],
                "soocketRoomId" => $publisherId . '_' . explode('/', $streamName)[2],
            ), $signalingServer);
        }
    }

    /**
     * Removed user's waiting room. This method is called when the host dismisses user from joining WebRTC room 
     * by clicking "Remove" on the user's waiting room in the list of waiting rooms.
     * Closing waiting room doesn't mean that user will not be able to ask to join again (then waiting room will be reopened)
     * @method closeWaitingRoom
     * @param {string} $publisherId publisherId of stream (type: Media/webrtc)
     * @param {string} $streamName streamName of WebRTC stream
     * @param {string} $waitingRoomStreamName stream name of the stream for waiting room where user is waiting before joining the WebRTC room
     * @param {string} $waitingRoomUserId id of the user who created the waiting room
     */
    static function closeWaitingRoom($publisherId, $streamName, $waitingRoomStreamName, $waitingRoomUserId) {
        $webrtcStream = Streams_Stream::fetch(Users::loggedInUser(true)->id, $publisherId, $streamName);
        if(!$webrtcStream->testAdminLevel('manage')) {
            throw new Users_Exception_NotAuthorized();
        }

        $waitingRoomStream = Streams_Stream::fetch($waitingRoomUserId, $waitingRoomUserId, $waitingRoomStreamName);

        if (!is_null($waitingRoomStream)) {
            $waitingRoomStream->setAttribute('status', 'closed');            
            $waitingRoomStream->post($waitingRoomUserId, array(
                'type' => 'Media/webrtc/close',
                'instructions' => ['msg' => 'Your waiting room was closed.']
            ));
            $waitingRoomStream->changed();
            $waitingRoomStream->save();
            $waitingRoomStream->close($waitingRoomUserId);
        }
    }

    static function getSignalingSocketServerAddress() {
        $nodeh = Q_Config::expect('Q', 'nodeInternal', 'host');
        $nodep = Q_Config::expect('Q', 'nodeInternal', 'port');
        return $nodep && $nodeh ? "http://$nodeh:$nodep/Q/webrtc" : false;
    }

    /**
     * Create or fetch Media/webrtc stream
     * @method mergeRecordings
     * @param {string} $publisherId publisher of stream
     * @param {string} [$roomId=''] Room Id of room (last part of stream name)
     * @return {array} The keys are "stream", "created", "roomId", "socketServer"
     */
    static function mergeRecordings($publisherId, $roomId = '') {

        if(strpos($roomId ? $roomId : '', 'Media/webrtc/') !== false) {
            $roomId = explode('/', $roomId)[2];
        }

        $app = Q::app();
        $recsPath = (defined('APP_FILES_DIR') ? APP_FILES_DIR : Q_FILES_DIR).DS.$app.DS.'uploads'.DS.'Media'.DS.'webrtc_rec'.DS.$roomId;

        $startTimes = array_diff(scandir($recsPath), array('.', '..'));

        //check if call already merged
        $callsToMerge = [];
        foreach ($startTimes as $dir) {
            if (!file_exists($recsPath.DS.$dir.DS.'audio.mp3')) {
                array_push($callsToMerge, $dir);
            }
        }

        $recordings = [];
        //scan calls that were happened at specific times
        foreach ($callsToMerge as $callTime) {
            $callUsers = array_diff(scandir($recsPath.DS.$callTime), array('.', '..'));

            //scan users directories
            foreach ($callUsers as $usersRecordingsDir) {
                $fileInfo = pathinfo($usersRecordingsDir);
                if($fileInfo['extension'] == 'json') {
                    $recInfo = file_get_contents($recsPath.DS.$callTime.DS.$usersRecordingsDir);
                    $filename = explode('_', $fileInfo['filename']);
                    $recordings[$callTime][$filename[0] . "\t" . $filename[1]] = json_decode($recInfo, true);
                    continue;
                } else {
                    continue;
                }
            }

        }

        if(count($recordings) == 0) {
            return false;
        }

        function isStartRecording($username, $users) {
            foreach ($users as $key => $recording) {
                if(!array_key_exists('parallelRecordings', $recording)) {
                    continue;
                }

                foreach ($recording['parallelRecordings'] as $parallelRecording) {
                    if($parallelRecording['participant']['username'] == $username)
                    return false;
                }
            }

            return true;
        }

        function getPath($parallelRecording, $room) {
            foreach ($room as $username => $info) {

                if($username == $parallelRecording['participant']['username']) {
                    return $room[$username];
                }
            }
            return null;
        }

        function setParallelRecPath($room) {
            foreach ($room as $username => $info) {
                if(!array_key_exists('parallelRecordings', $info)) {
                    continue;
                }
                foreach ($info['parallelRecordings'] as $key => $parallelRecording) {
                    $user = getPath($parallelRecording, $room);
                    if(!is_null($user)) {
                        $info['parallelRecordings'][$key]['path'] = $user['path'];
                        $info['parallelRecordings'][$key]['recordingInstance'] = $user;
                    }
                }

                $room[$username]['parallelRecordings'] = $info['parallelRecordings'];


            }

            return $room;
        }


        foreach ($recordings as $key => $room) {
            $recordings[$key] = setParallelRecPath($room);

            $startRecording = null;
            foreach ( $recordings[$key] as $username => $info) {
                if(isStartRecording($username, $room)) {
                    $startRecording = $info;
                }
            }

            $localRecordDir = $recsPath . '/' . $key;
            $inputsNum = 1;
            $inputsLet = 'a';
            $offsetFromFirstRec = 0;
            $offsets = [];
            $processedRecsToSkip = [];
            $offsetsIndexes = [];
            $inputs = [];
            array_push($inputs, '-i', $startRecording['path']);
            array_push($startRecording['participant']['username'], $processedRecsToSkip);
            $currentRecording = $startRecording;
            while($currentRecording != null) {
                if(count($currentRecording['parallelRecordings']) == 0) {
                    $currentRecording = null;
                    continue;
                }

                foreach($currentRecording['parallelRecordings'] as $paralelRec) {
                    if(array_search($paralelRec['participant']['username'], $processedRecsToSkip) !== false) {
                        continue;
                    }

                    array_push($inputs, '-i', $paralelRec['path']);
                    $inputsLet =  chr(ord(substr($inputsLet, 0)) + 1);
                    array_push($offsets, '[' . $inputsNum . ']adelay=' . ($offsetFromFirstRec + floatval($paralelRec['time'])) . '|' . ($offsetFromFirstRec + floatval($paralelRec['time'])) . '[' . $inputsLet . ']');
                    array_push($offsetsIndexes, '[' . $inputsLet . ']');

                    $inputsNum++;
                    array_push($processedRecsToSkip, $paralelRec['participant']['username']);
                }

                $parallelRecThatEndsLast = array_reduce($currentRecording['parallelRecordings'], function($prev, $current) {
                        return $current['recordingInstance']['stopTime'] > $prev['recordingInstance']['stopTime'] ? $current : $prev;
                });

                $offsetFromFirstRec = floatval($offsetFromFirstRec) + floatval($parallelRecThatEndsLast['time']);
                $currentRecording = $parallelRecThatEndsLast['stopTime'] > $currentRecording['stopTime'] ? $parallelRecThatEndsLast['recordingInstance'] : null;
            }

            array_unshift($inputs,'-y');

            $amix = '[0]';
            foreach($offsetsIndexes as  $offset) {
                $amix .= $offset;
            }

            $delays = implode(';', $offsets);
            array_push($inputs, '-filter_complex', '"' . $delays . ($delays != ''? ';' : '') . $amix . 'amix=inputs=' . $inputsNum . '"');
            array_push($inputs,
                '-acodec', 'libmp3lame',
                $localRecordDir . '/audio.mp3');
            $output=null;
            $retval=null;
            $command = "/usr/bin/ffmpeg " . (implode(' ', $inputs)) . ' 2>&1';
            exec($command,$output);
            print_r($command);
            print_r($output);die;
        }
    }

    static function getOrCreatePresentation($streamName, $publisherId) {
        $roomId = explode('/', $streamName)[2];

        $fields = array(
            "toPublisherId" => $publisherId,
            "toStreamName" => $streamName,
            "type" => 'Media/presentation'
        );
        
        $lastRelated = Streams_RelatedTo::select()->where($fields)->orderBy("weight", false)->limit(1)->fetchDbRow();

        if ($lastRelated) {
            $presentationStream = Streams_Stream::fetch(null, $lastRelated->fields['fromPublisherId'], $lastRelated->fields['fromStreamName']);
        } else {
            $presentationStream = Streams::create($publisherId, $publisherId, "Media/presentation", array(
                "title"   => 'Livestream Presentation',
                "content" => "Auto-generated demo presentation with sample PDF and poll content.",
                "attributes" => Q::json_encode(array(
                    "generatedAt" => time(),
                    'mode' => 'broadcast',
                    'backgroundGallery' => array(
                        'images'             => array(),
                        'intervalDuration'   => 7000,
                        'transitionDuration' => 1500,
                        'kenburns' => array(
                            'from' => array('left' => 0.0,  'top' => 0.0,  'width' => 1.0,  'height' => 1.0),
                            'to' =>   array('left' => 0.05, 'top' => 0.05, 'width' => 0.90, 'height' => 0.90)
                        )
                    )
                ))
            ), array('relate' => array(
                "publisherId" => $publisherId,
                "streamName" => $streamName,
                "type" => "Media/presentation"
            )));
        }
        
        $presentationId = explode('/', $presentationStream->fields['name'])[2];

        $commandsChatName = 'Streams/chat/' . $presentationId . '/' . $publisherId;

        $results = array();
        $commandsChatStream = Streams::fetchOneOrCreate(
            $publisherId,
            $publisherId,
            $commandsChatName,
            array(
                'type'       => 'Streams/chat',
                'skipAccess' => false,
                'fields'     => array(
                    // Participant owns their stream — max on their own
                    'writeLevel' => Streams::$WRITE_LEVEL['max'],
                    'readLevel'  => Streams::$READ_LEVEL['content'],
                    'adminLevel' => Streams::$ADMIN_LEVEL['own'],
                    'title'      => 'Tool stream: ' . $roomId,
                ),
                // Relate to the presentation stream + inherit its access.
                // Everyone who can access the presentation stream can access this too.
                'relate' => array(
                    'publisherId'   => $publisherId,
                    'streamName'    => $streamName,
                    'type'          => 'Media/presentation/tool',
                    'inheritAccess' => true,
                ),
            ),
            $results
        );

        return array(
            'presentationStream'    => $presentationStream,
            'commandsChatStream'    => $commandsChatStream,
            'publisherId'           => $presentationStream->fields['publisherId'],
            'streamName'            => $presentationStream->fields['name'],
            'calendarId'            => $roomId,
            'isHost'                => true,
            'lang'                  => 'en_US',
            'streamTitle'           => $presentationStream->fields['title'],
            'toolPublisherId'       => $commandsChatStream->fields['publisherId'],
            'toolStreamName'        => $commandsChatStream->fields['name'],
            'writeLevel'            => $presentationStream->getWriteLevel(),
        );
    }

    /**
     * Post a message to the parent stream when WebRTC/livestream state changes.
     * Finds the stream that this WebRTC room is related to (via Calendars/event/webrtc)
     * and posts a notification message to it.
     *
     * @method postEventMessage
     * @static
     * @param {Streams_Stream} $webrtcStream The WebRTC room stream
     * @param {string} $action "join", "leave", "livestreamStart", or "livestreamStop"
     * @param {array} [$relatedStream=null] For livestream actions: array with publisherId, streamName
     * @return {boolean} Whether a message was posted
     */
    static function postEventMessage($webrtcStream, $action, $relatedStream = null)
    {
        // Find the parent event stream this WebRTC room is related to
        list($relations, $streams) = $webrtcStream->related(null, false, array(
            'type' => 'Calendars/event/webrtc',
            'where' => array(
                'toStreamName' => new Db_Range('Calendars/event/', false, false, true)
            ),
            'skipAccess' => true
        ));
        $parentStream = reset($streams);
        if (empty($parentStream)) {
            return false;
        }
        $parentStream = Streams::fetchOne(
            null, $parentStream->publisherId, $parentStream->name
        );
        if (!$parentStream) {
            return false;
        }

        $instructions = array(
            'publisherId' => $webrtcStream->publisherId,
            'streamName' => $webrtcStream->name,
            'url' => $webrtcStream->url()
        );

        $type = null;
        $what = null;

        switch ($action) {
            case 'join':
                if ($webrtcStream->participatingCount == 1) {
                    $type = 'webrtc';
                    $what = 'started';
                }
                break;
            case 'leave':
                if ($webrtcStream->participatingCount == 0) {
                    $type = 'webrtc';
                    $what = 'ended';
                }
                break;
            case 'livestreamStart':
                $type = 'livestream';
                $what = 'started';
                $instructions['publisherId'] = $relatedStream['publisherId'];
                $instructions['streamName'] = $relatedStream['streamName'];
                Streams::relate(
                    null,
                    $parentStream->publisherId,
                    $parentStream->name,
                    'Media/livestream',
                    $relatedStream['publisherId'],
                    $relatedStream['streamName'],
                    array('skipAccess' => true)
                );
                break;
            case 'livestreamStop':
                $type = 'livestream';
                $what = 'stopped';
                if ($relatedStream) {
                    $instructions['publisherId'] = $relatedStream['publisherId'];
                    $instructions['streamName'] = $relatedStream['streamName'];
                }
                break;
            default:
                return false;
        }

        if (!$type || !$what) {
            return false;
        }

        $messageType = ($type === 'livestream')
            ? "Media/livestream/$what"
            : "Calendars/event/$type/$what";

        $parentStream->post($parentStream->publisherId, array(
            'type' => $messageType,
            'instructions' => $instructions
        ), true);

        return true;
    }
};