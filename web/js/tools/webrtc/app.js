/**
 * Library for real time calls based on WebRTC
 * @module WebRTCRoomClient
 * @class WebRTCRoomClient
 * @param {Object} [options] config options
 * @param {String} [options.nodeServer] address of node websocket server that is used as signalling server while WebRTC negotiation
 * @param {String} [options.roomName] unique string that is used as room identifier
 * @param {Boolean} [options.audio] if true, library will request acces to microphone and adds to call
 * @param {Boolean} [options.video] if true, library will request acces to microphone and adds to call
 * @param {Boolean} [options.startWith.audio] if true, microphone icon by default is turned on
 * @param {Boolean} [options.startWith.video] if true, microphone icon by default is turned on
 * @param {Array} [streams] Precreated streams that will be added to call
 * @param {Number} [disconnectTime] time in ms after which inactive user will be disconnected
 * @param {Array} [turnCredentials] Array of objects that contains createndials for TURN server
 * @param {String} [turnCredentials[].credential] secret string/password
 * @param {String} [turnCredentials[].urls] address of TURN Server
 * @param {String} [turnCredentials[].username]
 * @param {String} [username] username of current user in chat
 * @param {Boolean} [debug] if true, logs will be showed in console
 * @param {Object} [liveStreaming] option for live sctreaming
 * @param {Boolean} [liveStreaming.startFbLiveViaGoLiveDialog=false] whether to start Facebook Live Video via "Go Live Dialog" (JS SDK); if false - live will be started via PHP SDK
 * @param {Number} [liveStreaming.timeSlice] time in ms - video will be send in chunks once per <timeSlice>
 * @param {Number} [liveStreaming.chunkSize] size in bytes (if timeSlice not specified) - size of chunk to send on server
 * @return {Object} instance of WebRTC chat
 */
Q.Media.WebRTCRoomClient = function app(options){
    var app = {};
    var defaultOptions = {
        topology: 'auto',
        nodeServer: '',
        roomName: null,
        roomStartTime: null,
        roomPublisher: null,
        audio: false,
        video: false,
        sinkId: null,
        startWith: {},
        limits: {},
        showScreenSharingInSeparateScreen: false,
        streams: null,
        notForUsingTracks: null, //Only for local user. Array contains audio track from mic for maintaining mic access to avoid autoplay issues.
        sounds: null,
        disconnectTime: 3000,
        turnCredentials: null,
        username: null,
        debug: null,
        onlyOneScreenSharingAllowed: null,
        liveStreaming: {},
        useCordovaPlugins: false,
        useCanvasForVideo: false,
        videoQuality: {}, //see Q.Media.WebRTC.VideoQuality.defaults
        socket: null
    };

    log = options.logger || log;

    if(typeof options === 'object') {
        var mergedOptions = {};
        for (let key in defaultOptions) {
            if (defaultOptions.hasOwnProperty(key)) {
                mergedOptions[key] = options.hasOwnProperty(key) && typeof options[key] !== 'undefined' ? options[key] : defaultOptions[key];
            }
        }
        options = mergedOptions;
    }

    app.id = Date.now().toString(36) + Math.random().toString(36).replace(/\./g, "");

    log('app.id', app.id);
    log('options 0', options);
    app.getOptions = function () {
        return options;
    }

    var roomParticipants = [];
    app.roomParticipants = function(all) {
        if(all) {
            return roomParticipants;
        } else {
            return roomParticipants.filter(function (participant) {
                return (participant.online !== false);
            });
        }
    }


    if(typeof cordova != 'undefined') AudioToggle.setAudioMode(AudioToggle.EARPIECE);
    app.addParticipant = function(participant) {roomParticipants.unshift(participant);}

    var localParticipant;
    app.localParticipant = function() { return localParticipant; }
    app.state = 'disconnected';
    app.initNegotiationState = 'disconnected';

    //node.js vars
    var socket;
    var limitedTransport = null;
    var limitedAudioGeneration = null, limitedVideoGeneration = null, limitedJoinPending = false, limitedReconnectIntent = null;
    app.limitedTransport = function () { return limitedTransport; };
    app.refreshLimitedAccess = function () { if(limitedTransport)for(const p of roomParticipants)limitedTransport.updateAccess(p.sid,p.access); };
    app.socketConnection = function() { return socket; }
    app.socketMessage = function() { return socket.emit.apply(socket, arguments); }
    app.onSocketMessage = function() { return socket.on.apply(socket, arguments); }
    app.offSocketMessage = function() { return socket.off.apply(socket, arguments); }

    var _isMobile;
    var _isiOS;
    var _isAndroid;
    var _usesUnifiedPlan =  RTCRtpTransceiver.prototype.hasOwnProperty('currentDirection');

    var turn = false;
    var pc_config = {
        //"iceTransportPolicy": "relay",
        "iceServers": [
            {
                "urls": "stun:stun.l.google.com:19302"
            }/*,
             {
				 'url': 'turn:194.44.93.224:3478',
				 'credential': 'qbixpass',
				 'username': 'qbix'
			 }*/
        ],
        "sdpSemantics":"unified-plan"
    };

    var ua = navigator.userAgent;
    if(!_usesUnifiedPlan) {
        pc_config.sdpSemantics = 'plan-b';
    }


    if(options.turnCredentials != null || turn) {
        var changeToUrls;
        try{
            testPeerConnection = new RTCPeerConnection(pc_config);
        } catch (e) {
            changeToUrls = true;
        }
        if(testPeerConnection != null) testPeerConnection.close();

        for(let t in options.turnCredentials) {
            var turn = options.turnCredentials[t];
            pc_config['iceServers'].push(turn)

            if(changeToUrls) {
                turn['urls'] = turn['url'];
                delete turn['url'];
            }
        }
        log('pc_config', pc_config)
    } else {
        var testPeerConnection = new RTCPeerConnection(pc_config);
    }

    log('pc_config', pc_config);
    if(ua.indexOf('Android')!=-1||ua.indexOf('Windows Phone')!=-1||ua.indexOf('iPhone')!=-1||ua.indexOf('iPad')!=-1||ua.indexOf('iPod')!=-1) {
        _isMobile = true;
        if(ua.indexOf('iPad')!=-1||ua.indexOf('iPhone')!=-1||ua.indexOf('iPod')!=-1) {
            _isiOS = true;
        } else if (/android/i.test(ua)) {
            _isAndroid = true;
        }
    }

    var browser = determineBrowser(navigator.userAgent)
    var _localInfo = {
        isMobile: _isMobile,
        platform: _isiOS ? 'ios' : (_isAndroid ? 'android' : null),
        usesUnifiedPlan: _usesUnifiedPlan,
        isCordova: typeof cordova != 'undefined',
        ua: navigator.userAgent,
        browserName: browser[0],
        browserVersion: parseInt(browser[1]),
        supportedVideoMimeTypes: [],
        mp4MuxerSupport: typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof MediaStreamTrackProcessor !== 'undefined'
    }

    //size reports, codec choice (videoQuality.js, see PROTOCOL.md)
    if(Q.Media.WebRTC.VideoQuality) Object.assign(_localInfo, Q.Media.WebRTC.VideoQuality.localInfo(options.videoQuality));

    app.getLocalInfo = function () {
        return _localInfo;
    }

    if(typeof MediaRecorder != 'undefined') {
        if (MediaRecorder.isTypeSupported('video/mp4;codecs=h264')) { //we need mp4 (h264) to stream to rtmp without encoding on server
            _localInfo.supportedVideoMimeTypes.push('video/mp4;codecs=h264');
        } else if (MediaRecorder.isTypeSupported('video/webm;codecs=h264')) {
            _localInfo.supportedVideoMimeTypes.push('video/webm;codecs=h264');
        } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
            _localInfo.supportedVideoMimeTypes.push('video/webm;codecs=vp9');
        } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) {
            _localInfo.supportedVideoMimeTypes.push('video/webm;codecs=vp9');
        }
    }



    app.event = new Q.Media.WebRTC.EventSystem();


    const transceiverTypes = {
        REGULAR_VIDEO: 'regularVideo',
        MIC_AUDIO: 'micAudio',
        SCREEN_VIDEO: 'screenVideo',
        SCREEN_AUDIO: 'screenAudio'
    };

    const transceiverPurposes = {
        audio: [transceiverTypes.MIC_AUDIO, transceiverTypes.SCREEN_AUDIO],
        video: [transceiverTypes.REGULAR_VIDEO, transceiverTypes.SCREEN_VIDEO]
    };

    //purposes of media sources in limited mode (DirectedTransport manifest) -> transceiverTypes
    const limitedPurposeToTransceiverType = {
        camera: transceiverTypes.REGULAR_VIDEO,
        mic: transceiverTypes.MIC_AUDIO,
        screen: transceiverTypes.SCREEN_VIDEO,
        screenAudio: transceiverTypes.SCREEN_AUDIO
    };

    const purposeToLocalState = {};
    purposeToLocalState[transceiverTypes.REGULAR_VIDEO] = 'camera';
    purposeToLocalState[transceiverTypes.MIC_AUDIO] = 'mic';
    purposeToLocalState[transceiverTypes.SCREEN_VIDEO] = purposeToLocalState[transceiverTypes.SCREEN_AUDIO] = 'screen';

    /**
     * Contains information about participant
     * @class Participant
     * @constructor
     */
    function Participant() {
        /**
         * Participant's sid = socket.id
         *
         * @property sid
         * @type {String}
         */
        this.sid = null;
        /**
         * If participant was reconnected to socket server, his socket id was changed. This property contains old participants socket ids
         *
         * @property oldSids
         * @type {Array}
         */
        this.oldSids = [];
        /**
         * Is composed of Q.Users.loggedInUser and timestamp and is used by clients for outputing participant's name
         *
         * @property identity
         * @type {String}
         */
        this.identity = null;

        this.avatar = {
            src: null,
            image: Q.Media.WebRTC.avatarPlaceholder,
            getImg: function () {
                return Q.Media.WebRTC.avatarPlaceholder.cloneNode();
            }
        }
        /**
         * Array of tracks that participant has
         *
         * @property tracks
         * @uses Track
         * @type {Array}
         */
        this.tracks = [];

        this.mediaTracksInfo = {
            video: new Map()
        };
        /**
         * Only for local user. Array contains audio track from mic for maintaining mic access to avoid autoplay issues.
         *
         * @property notForUsingTracks
         * @type {Array}
         */
        //this.notForUsingTracks = [];
        /**
         * Array of streams that participant has TODO:remove it as it is not used anymore
         *
         * @property streams
         * @type {Array}
         */
        this.streams = [];
        /**
         * Returns list of participant's video tracks
         *
         * @method videoTracks
         * @uses Track
         * @param {Object} [activeTracksOnly] return only active video tracks
         * @return {Array}
         */
        this.videoTracks = function (activeTracksOnly, screensharing) {
            if(activeTracksOnly) {
                return this.tracks.filter(function (trackObj) {
                    //return trackObj.kind == 'video' && !(trackObj.mediaStreamTrack.muted == true || trackObj.mediaStreamTrack.enabled == false || trackObj.mediaStreamTrack.readyState == 'ended' || trackObj.stream.active == false);
                    return trackObj.kind == 'video' && !(/*trackObj.mediaStreamTrack.muted == true || */trackObj.mediaStreamTrack.enabled == false || trackObj.mediaStreamTrack.readyState == 'ended' || trackObj.stream.active == false);
                });
            }

            return this.tracks.filter(function (trackObj) {
                if(screensharing === false || screensharing === true) return trackObj.kind == 'video' && trackObj.screensharing === screensharing;
                return trackObj.kind == 'video';
            });

        }
        /**
         * Returns list of participant's audio tracks
         *
         * @method audioTracks
         * @uses Track
         * @param {Object|boolean} [options]
         * @param {boolean} [options.muted]
         * @param {boolean} [options.enabled]
         * @param {string} [options.readyState]
         * @return {Array}
         */
        this.audioTracks = function (options = {}) {
            // Backward compatibility: if boolean true → active tracks only
            if (typeof options === 'boolean') {
                if (options === true) {
                    options = {
                        muted: false,
                        enabled: true,
                        readyState: 'live'
                    };
                } else {
                    options = {};
                }
            }

            return this.tracks.filter(function (trackObj) {
                if (trackObj.kind !== 'audio') return false;

                const track = trackObj.mediaStreamTrack;

                if (options.muted !== undefined && track.muted !== options.muted) {
                    return false;
                }

                if (options.enabled !== undefined && track.enabled !== options.enabled) {
                    return false;
                }

                if (options.readyState !== undefined && track.readyState !== options.readyState) {
                    return false;
                }

                if (options.screensharing !== undefined && trackObj.screensharing !== options.screensharing) {
                    return false;
                }

                return true;
            });
        };

        this.getTracksByPurpose = function (purpose) {
            if(typeof this.getTransceiverByPurpose != 'undefined') {
                let transceiver = this.getTransceiverByPurpose(purpose);
                if(transceiver) return [transceiver.track];
                return;
            }
            
            return this.tracks.filter(function (t) {
                return t.purpose == purpose;
            })
        }
        /**
         * Removes track from participants tracks list and stops sending it to all participants
         *
         * @method remove
         */
        this.remove = function () {
            app.event.dispatch('participantRemoved', this);

            for(let t = this.tracks.length - 1; t >= 0; t--){

                if(this.tracks[t].mediaStreamTrack != null) {
                    this.tracks[t].stop();
                }
                if(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins && this.tracks[t].stream != null) {
                    this.tracks[t].stream.getTracks()[0].stop();
                }
                if(typeof this.tracks[t].destroyTrackHandlers === 'function') {
                    this.tracks[t].destroyTrackHandlers();
                }
            }

            if(this.RTCPeerConnection != null) this.RTCPeerConnection.close();

            if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS) iosrtcLocalPeerConnection.removeLocalNativeStreams();
            for(let p = roomParticipants.length - 1; p >= 0; p--){
                if(roomParticipants[p].sid == this.sid) {
                    roomParticipants.splice(p, 1);
                    break;
                }
            }
        }
        /**
         * Array of participant's screens. Usually participant has only one screen with webcam video. Potentially there
         * could be several screens (e.g. webcam + screen sharing) in the future
         *
         * @property screens
         * @uses Screen
         * @type {Array}
         */
        this.screens = [];
        this.screensByPorpose = {};
        this.getActiveScreens = function() {
            return this.screens.filter(function(s){
                return s.isActive;
            })
        }
        
        /**
         * Time when participant joined the room
         *
         * @property connectedTime
         * @type {Boolean}
         */
        this.connectedTime = null;
        /**
         * Keeps latest received heartbeet from remote user. If it's more than 3+1s, participant's state will be set
         * to offline by hearbeat feature.
         *
         * @property latestOnlineTime
         * @type {Boolean}
         */
        this.latestOnlineTime = null;
        /**
         * Keeps latest received heartbeet from remote user. If it's more than 3+1s, participant's state will be set
         * to offline by hearbeat feature.
         *
         * @property latestOnlineTime
         * @type {Boolean}
         */
        this.reconnectionsCounter = null;
        /**
         * Represents current participant's online state
         *
         * @property online
         * @type {Boolean}
         */
        this.online = true;
        /**
         * Stores information about participant's device/computer. Is used, for example, to detect if device of remote
         * participant supports unified plan;
         *
         * @property localInfo
         * @type {Object}
         */
        this.localInfo = {};
        /**
         * Stores information about whether user has turned on/off mic or camera. Usually is used to by limits.
         *
         * @property localMediaControlsState
         * @type {Object}
         */
        this.localMediaControlsState = {
            camera: false,
            mic: false,
            screen: false
        };
        /**
         * Stores information about average user's audio level
         *
         * @property voiceMeterAverage
         * @type {Float}
         */
        this.voiceMeterAverage = -1;
        /**
         * User's permissions in the room (ability to publish media streams)
         *
         * @property permissions
         * @type {Object}
         */
        this.access = {
            readLevel: null,
            writeLevel: null,
            adminLevel: null,
            permissions: [],
            personalAccess: false,
            isAdmin: false,
            isCohost: false
        };
        this.hasPermission = function (permissionName) {
            if(this.access.isAdmin) {
                return true;
            }
            if(app.limits) {
                return true;
            }
            return this.access.permissions.indexOf(permissionName) != -1 ? true : false;
        }

        this.eventDispatcher = new Q.Media.WebRTC.EventSystem();
    }

    Participant.setUserNameAndAvatar = function (participant) {
        log('setUserNameAndAvatar', participant);
        return new Promise(function (resolve, reject) {
            var userId = participant.identity != null ? participant.identity.split('\t')[0] : null;
            if(!userId) {
                resolve();
                return;
            }
            
            Q.Streams.Avatar.get(userId, function (err, avatar) {
                if (!avatar) {
                    resolve();
                    return;
                }
                participant.username = avatar.displayName();
                var size = Q.largestSize(Q.image.sizes['Users/icon'], false, {
                    minimumDimensions: '400x400'
                });
                var src = Q.url(avatar.iconUrl(size));

                let loaded = false;
                let resolveTimeout = null;
                function resolvePromise() {
                    log('setUserNameAndAvatar resolve', participant);
                    if (loaded) return;
                    loaded = true;
                    if (resolveTimeout != null) clearTimeout(resolveTimeout);
                    participant.eventDispatcher.dispatch('participantInfoUpdated');
                    app.event.dispatch('participantInfoUpdated', { participant: participant });
                    resolve();
                }

                if (src == null) {
                    //username is known, but there is no avatar image: keep the placeholder
                    resolvePromise();
                    return;
                }

                var avatarImg = new Image();
                avatarImg.className = 'Q_no_lazyload';
                var realAvatar = {
                    src: src,
                    image: avatarImg,
                    getImg: function () {
                        var avatarImg = new Image();
                        avatarImg.src = src;
                        avatarImg.className = 'Q_no_lazyload';
                        avatarImg.setAttribute('draggable', false);

                        return avatarImg;
                    }
                };

                //replace the placeholder only when the image is ready (or it takes too long), so canvas never
                //draws an image that is still loading or broken
                avatarImg.addEventListener('load', function () {
                    if (loaded) return;
                    participant.avatar = realAvatar;
                    resolvePromise();
                });
                avatarImg.addEventListener('error', function () {
                    //keep the placeholder
                    resolvePromise();
                });
                resolveTimeout = setTimeout(function () {
                    participant.avatar = realAvatar;
                    resolvePromise();
                }, 5000);

                avatarImg.src = src;
            });

        });
    }

    Participant.setUserGreeting = function (participant) {
        return new Promise(function (resolve, reject) {
            var userId = participant.identity != null ? participant.identity.split('\t')[0] : null;
            if (userId != null) {
                Q.Streams.get(userId, 'Streams/greeting/' + Q.Users.communityId, function () {
                    if (!this || !this.fields) {
                        console.warn('Error while getting Streams/user/firstName');
                        return reject();
                    }
                    participant.greeting = this.fields.content;
                    participant.eventDispatcher.dispatch('participantInfoUpdated');
                    app.event.dispatch('participantInfoUpdated', { participant: participant });

                    resolve();
                });
            }
        });
    }

    Participant.create = function (data) {
        let participantInstance = new this();
        participantInstance.sid = data.sid;
        participantInstance.identity = data.identity;
        participantInstance.online = data.online;
        participantInstance.connectedTime = Date.now();

        //remote participant
        participantInstance.localInfo = data.localInfo;
        participantInstance.access = data.access;
        participantInstance.connection = data.connection;

        participantInstance.infoLoaded = Participant.setUserNameAndAvatar(participantInstance);
        Participant.setUserGreeting(participantInstance).catch(function() {});
        return participantInstance;
    }

    function LocalParticipant() {
        Participant.call(this);
        /**
        * Represents whether participant is local
        *
        * @property isLocal
        * @type {Boolean}
        */
        this.isLocal = true;
        /**
        * Method returns all participants to which I should send filtered video (uasually they are users that currently are live streaming using livestream editor)
        *
        * @method toWhomToSendProcessedVideo
        */
        this.toWhomToSendProcessedVideo = function () {
            let sendFilteredVideoTo = [];
            for(let p = roomParticipants.length - 1; p >= 0; p--) {
                if(roomParticipants[p].filtersToApply.length != 0) {
                    sendFilteredVideoTo.push(roomParticipants[p]);
                }
            }

            return sendFilteredVideoTo;
        };
        /**
        * This property is used in livestreaming editor by the livestream host. If it's true, then local video will be processed for livestreaming (not WebRTC)
        *
        * @method processedVideoForLivestream
        * @uses Track
        * @return {Boolean}
        */
        this.processVideoForLivestream = false;
        /**
         * list of filters to apply for the video tracks of local participant. These filtered video tracks will be rendered in livestreaming editor
         *
         * @method filtersToApply
         * @uses Track
         * @return {Array}
         */
        this.filtersToApply = [];
    }
    LocalParticipant.__proto__ = Participant;
    LocalParticipant.prototype = Object.create(Participant.prototype); 
    LocalParticipant.prototype.constructor = LocalParticipant;

    app.LocalParticipant = LocalParticipant;

    function RemoteParticipant() {
        Participant.call(this);/**
        * Represents whether participant is local
        *
        * @property isLocal
        * @type {Boolean}
        */
        this.isLocal = false;
        /**
         *  Instance of RTCPeerConnection interface that represents a WebRTC connection between the local participant
         *  and a remote peer
         *
         * @property RTCPeerConnection
         * @type {RTCPeerConnection}
         */
        this.RTCPeerConnection = null;
        /**
         *  Queue of ice remote candidates that is used when ice candidate is received but connection is still not
         *  established completely (signalling state is not stable). Gathered remote candidates are added to RTCPeerConnection on
         *  onsignallingstatechange event (currently iceCandidatesQueue is not used)
         *
         * @property iceCandidatesQueue
         * @type {Array}
         */
        this.iceCandidatesQueue = [];
        /**
         *  Array of local ice candidates. Is used for testing purpose TODO: remove
         *
         * @property candidates
         * @type {Array}
         */
        this.candidates = [];
        /**
         * Stores participant's offer(s) that will be send to remote participant when current negotiation process
         * will be completed. Is used to prevent glaring when two peers send offers at the same time. Feature
         * is not finished.
         *
         * @property offersQueue
         * @type {Array}
         */
        this.offersQueue = [];
        /**
         * Stores current negotiation state. Is "true" when offer received or new participant connected and is set
         * to "false" when connection is established (answer received or signallingState = stable)
         *
         * @property isNegotiating
         * @type {Boolean}
         */
        this.isNegotiating = false;
        /**
         * Non false value means that one more renegotiation is needed when current one will be finished
         *
         * @property hasNewOffersInQueue
         * @type {Integer|Boolean}
         */
        this.hasNewOffersInQueue = false;
        /**
         * Non false value means id of the offer that is in progress. When current offer is finished, currentOfferId will
         * be compared to hasNewOffersInQueue and if it differs, new negotiation well be needed.
         *
         * @property currentOfferId
         * @type {Integer|Boolean}
         */
        this.currentOfferId = false;
        /**
         * Writable property that corrsponds to .RTCPeerConnection.signallingState but can have additional values:
         * have-local-pranswer
         *
         * @property signallingState
         * @type {Object}
         */
        this.signalingState = (function(participant){
            let signalingState = {};
            signalingState.state = null;
            signalingState.stage = null;
            signalingState.setStage = function (stage) {
                signalingState.stage = stage;
                app.event.dispatch('signalingStageChange', {participant:participant, signalingState: signalingState});
                log('setStage', signalingState)

            }

            return signalingState;
        }(this));
        //this.audioStream = null;
        //this.videoStream = null;
        /**
         * There are two possible roles. Polite - participant asks another side for offer order or deos rollback/discards
         * own offer if he receives offer from another side at the same time; impolite - ignores an incoming offer when
         * this would collide with its own.
         *
         * @property signalingRole
         * @type {String}
         */
        this.signalingRole = null;

        this.transceivers = [];
        this.cameraTransceiver = null;
        this.micTransceiver = null;
        this.screenTransceiver = null;
        this.screenTransceivers = [];
        this.transceiversMap = new Map();
        /**
         * Property is used only for remote participants and shows whether local participant muted audio of another
         * participant
         *
         * @property audioIsMuted
         * @type {Boolean}
         */
        this.audioIsMuted = false;
        /**
         * Property shows whether remote participant's microphone is enabled. Is used in heartbeat feature: if local
         * participant doesn't hear remote peer and remoteMicIsEnabled=false, he sends service message to that peer,
         * who reenabled microphone if it really doesn't work.
         *
         * @property remoteMicIsEnabled
         * @type {Boolean}
         */
        this.remoteMicIsEnabled = false;
        /**
         * Property shows whether remote participant currently streams video chat to Facebook
         *
         * @property fbLiveStreamingActive
         * @type {Boolean}
         */
        this.fbLiveStreamingActive = false;
        /**
         * list of filters to apply for the video that local participant (me) should send to this participant
         *
         * @method filtersToApply
         * @uses Track
         * @return {Array}
         */
        this.filtersToApply = [];
        /**
         * When a livestream host "asks" to process video, this property is for tracking whether remote user should process video with filters and send it to him
         *
         * @method remoteFilters
         * @return {Object}
         */
        this.remoteFilters = {};
        /**
         * Filters that are applied on the host's side when he received video from remote participant
         *
         * @method localFilters
         * @return {Array}
         */
        this.localFilters = [];

        this.muteAudio = function () {
            for(let i in this.tracks) {
                var track = this.tracks[i];
                if(track.kind != 'audio') continue;
                //track.trackEl.muted = true;
                track.mediaStreamTrack.enabled = false;
            }
            this.audioIsMuted = true;
            app.event.dispatch('audioMuted', this);

        };
        this.unmuteAudio = function () {
            if(this.isAudioMuted == false) return;
            for(let i in this.tracks) {
                var track = this.tracks[i];
                if(track.kind != 'audio') continue;
                //track.trackEl.muted = false;
                track.mediaStreamTrack.enabled = true;
            }
            this.audioIsMuted = false;
            app.event.dispatch('audioUnmuted', this);

        };

        this.getTransceiverByPurpose = function (purpose) {
            for (let s = this.transceivers.length - 1; s >= 0; s--) {
                if (this.transceivers[s].type == purpose ) {
                    return this.transceivers[s];
                }
            }
            return null;
        }
    }

    RemoteParticipant.__proto__ = Participant;
    RemoteParticipant.prototype = Object.create(Participant.prototype);
    RemoteParticipant.prototype.constructor = RemoteParticipant;
    app.RemoteParticipant = RemoteParticipant;

    function Track(mediaStreamTrack, participant) {
        var thisInstance = this;
        this.sid = mediaStreamTrack.id;
        this.kind = mediaStreamTrack.kind;
        this.mediaStreamTrack = mediaStreamTrack;
        this.isLocal = participant.isLocal;
        this.participant = participant;
        this.type = null;
        this._active = true;
        this.paused = true;
        this.parentScreen = null;
        this.trackEl = null;
        this.screensharing = false;
        this.metadataLoaded = false;
        this.videoProcessors = {}; //if there is need to send filtered video for some participants, this property contains info about it
        this.remove = function () {
            if (typeof this.destroyTrackHandlers === 'function') {
                this.destroyTrackHandlers();
            }

            this.destroyCheckIfMediaArriving();

            this.stop()

            if(this.parentScreen != null) {
                for(let i = this.parentScreen.tracks.length - 1; i >=0; i--) {
                    if(this.parentScreen.tracks[i] == this) {
                        this.parentScreen.tracks.splice(i, 1);
                        break;
                    }
                }
            }

            for(let i = this.participant.tracks.length - 1; i >=0; i--) {
                if(this.participant.tracks[i] == this) {
                    this.participant.tracks.splice(i, 1);
                    break;
                }
            }

            //if(this.trackEl.parentNode != null) this.trackEl.parentNode.removeChild(this.trackEl);
        };
        this.stop = function () {
            if(this.mediaStreamTrack) {
                this.mediaStreamTrack.stop();
                this.mediaStreamTrack.dispatchEvent(new CustomEvent("ended"));
            }
        }
        this.play = function () {
            log('Track: play: track is in document', document.contains(this.trackEl));
            if(this.trackEl && this.trackEl.paused && this.paused && document.contains(this.trackEl)) {
                this.trackEl.play().then((e) => {
                    log('Track: play func success')
                }).catch((e) => {
                    console.error(e)
                    log('Track: play func error')
                });
            }
        }
        this.isReceivingMedia = async function (checkDuration = 1000) {
            if (!thisInstance.transceiverInfo) {
                //limited mode (DirectedTransport): track isn't bound to a participant's transceiver; the browser mutes
                //a remote track (and its clones) when its RTP stops arriving
                let mst = thisInstance.mediaStreamTrack;
                return !!(thisInstance.ringSource && mst && mst.readyState === 'live' && !mst.muted);
            }
            return await app.signalingDispatcher.isReceivingMedia(thisInstance.transceiverInfo, checkDuration);
        }
        this._checkMediaArrivingTimeout = null;
        this.checkIfMediaArriving = function () {
            var track = thisInstance;
            async function trackMediaData() {
                //log('isReceivingMedia START', track.transceiverInfo.type);
                let receivingMedia = await track.isReceivingMedia();
                //log('isReceivingMedia RESULT (' + track.transceiverInfo.type + ')', receivingMedia);
                //log('isReceivingMedia RESULT 2', track.metadataLoaded);
                //log('isReceivingMedia RESULT before', track.active);
                track.active = receivingMedia;
                //log('isReceivingMedia RESULT after', track.active);
                if (track.participant.online) {
                    track._checkMediaArrivingTimeout = setTimeout(trackMediaData, 5000);
                }
            }
            this._checkMediaArrivingTimeout = setTimeout(trackMediaData, 0);
        }
        this.destroyCheckIfMediaArriving = function () {
            if (this._checkMediaArrivingTimeout != null) {
                clearTimeout(this._checkMediaArrivingTimeout);
                this._checkMediaArrivingTimeout = null;
            }
        }
        Object.defineProperty(this, 'active', {
            get: function () {
                //log('Track: _active: START', this._active === false, this.metadataLoaded, this);
                console.trace()
                if (!this.mediaStreamTrack || this.mediaStreamTrack.readyState !== 'live') return false;
                //log('Track: _active: 2');

                //if track is loaded for the first time, return true as we don't have enogh data to check if track has real media data
                //so the video appears faster
                if (this._active === true) return true;
                //log('Track: _active: 3');
                //if (this.metadataLoaded === false) return false;
                //log('Track: _active: 4');
                return false;
            },
            set: function (value) {
                //log('Track: _active: set', value, this._active, this);

                if (this._active === value) return;
                this._active = value;
                this.events.dispatch('trackStateChanged', { track: this, value: value, participant: this.participant });
                app.event.dispatch('trackStateChanged', { track: this, value: value, participant: this.participant });
            }
        });
        this.events = new Q.Media.WebRTC.EventSystem();
        this.on = function (event, callback) {
            this.events.on(event, callback);
        }
    }

    app.Track = Track;

    /*This function was a part of standalone app; currently is not used */
    app.views = (function () {

        function isMobile(mobile) {
            if(mobile == false) {
                if(!document.documentElement.classList.contains('Media_webrtc_desktop-screen')) document.documentElement.classList.add('Media_webrtc_desktop-screen');
                return;
            }
            if(!document.documentElement.classList.contains('Media_webrtc_mobile-screen')) document.documentElement.classList.add('Media_webrtc_mobile-screen');
        }

        function updateOrientation() {
            if(window.innerWidth > window.innerHeight) {
                setLandscapeOrientation();
            } else setPortraitOrientation();

        }

        function setPortraitOrientation() {
            if(document.documentElement.classList.contains('Media_webrtc_landscape-screen')) document.documentElement.classList.remove('Media_webrtc_landscape-screen');
            if(!document.documentElement.classList.contains('Media_webrtc_portrait-screen')) document.documentElement.classList.add('Media_webrtc_portrait-screen');
        }

        function setLandscapeOrientation() {
            if(document.documentElement.classList.contains('Media_webrtc_portrait-screen')) document.documentElement.classList.remove('Media_webrtc_portrait-screen');
            if(!document.documentElement.classList.contains('Media_webrtc_landscape-screen')) document.documentElement.classList.add('Media_webrtc_landscape-screen');
        }

        return {
            updateOrientation: updateOrientation,
            isMobile: isMobile,
        }
    }())

    app.mediaManager = (function () {

        /**
         * Attaches new tracks to Participant and to his screen. If there is no screen, it creates it. If screen already
         * has video track while adding new, it replaces old video track with new one.
         * @method attachTrack
         * @param {Object} [track] instance of Track (not MediaStreamTrack) that has mediaStreamTrack as its property
         * @param {Object} [participant.url] instance of Participant
         */
        function attachTrack(track, participant) {
            log('attachTrack START:' + track.kind, track, participant, track.participant);
            console.trace()
            if(track.stream) {
                log('attachTrack: stream tracks', track.stream.getVideoTracks().length, track.stream.getAudioTracks().length);
            }
            if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS && track.kind == 'video' && track.stream != null && track.stream.hasOwnProperty('_blobId')) {
                log('attachTrack: iosrtc track video');
                iosrtcLocalPeerConnection.addStream(track.stream);
                return;
            } else if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS && track.kind == 'audio' && track.stream != null && track.stream.hasOwnProperty('_blobId')) {
                log('attachTrack: iosrtc track audio');

                iosrtcLocalPeerConnection.addStream(track.stream);


                return;
            }

            let refuseTrack = false;
            if(!participant.isLocal) {
                if(track.kind == 'video') {
                    if(track.screensharing && !participant.hasPermission('screen')) {
                        refuseTrack = true;
                    } else if(!track.screensharing && !participant.hasPermission('camera')) {
                        refuseTrack = true;
                    }
                } else if(!participant.hasPermission(track.ringSource && track.ringSource.purpose === 'screenAudio' ? 'screen' : 'mic')) {
                    refuseTrack = true;
                }
            }

            if(refuseTrack) {
                log('attachTrack: refuseTrack');

                track.stop();
                return;
            }
            
            log('attachTrack: track.screensharing', track.screensharing);
            app.event.dispatch('beforeTrackAdded', {participant:participant, track: track});

            if(track.kind == 'video') {
                log('attachTrack: video');
                /* if(participant.isLocal && !track.screensharing && Q.Media.WebRTC.mediaProcessor && _localInfo.browserName == 'Chrome' && parseInt(_localInfo.browserVersion) >= 94) {
                    track.originalMediaStreamTrack = track.mediaStreamTrack;
                    track.videoProcessorTrack = Q.Media.WebRTC.mediaProcessor.addVideoTrack(track.originalMediaStreamTrack);
                    track.mediaStreamTrack = track.videoProcessorTrack.generatedTrack;
                    if(track.stream) {
                        track.stream.removeTrack(track.originalMediaStreamTrack);
                        track.stream.addTrack(track.mediaStreamTrack);
                        track.mediaStreamTrack.addEventListener('ended', function () {
                            if(track.videoProcessorTrack) {
                                track.videoProcessorTrack.stop();
                            }
                        })
                    }
                    track.videoProcessorTrack.applyFilter('virtualBg', {
                        //bgImage: 'https://ftl.demoapp.com.ua/Q/uploads/Streams/yve/ael/ev/Streams/image/Qnddykryx/icon/1696430912/original.png'
                    });
                } */
                
                var trackEl = createTrackElement(track, participant);
                track.trackEl = trackEl;

                //trackEl.style.position = 'absolute';
                
                //trackEl.style.opacity = '0';
                if (options.useCanvasForVideo) {
                    trackEl.style.zIndex = '-1';
                    var videoCanvasEl = createCanvasElement(track);
                    track.videoCanvasEl = videoCanvasEl;
                }
                track.play();

                if (!participant.isLocal) {
                    track.checkIfMediaArriving();
                }

               
                /*track.trackEl.play().then((e) => {
                    log('attachTrack: video play func success')
                }).catch((e) => {
                    console.error(e)
                    log('attachTrack: video play func error')
                });*/

                app.event.dispatch('videoTrackIsBeingAdded', {track: track, participant: participant});
            } else if(track.kind == 'audio') {

                var trackEl = createTrackElement(track, participant);
                track.trackEl = trackEl;
                participant.audioEl = trackEl;

                if(!participant.isLocal) {
                    document.body.appendChild(trackEl);
                }
            }

            //track.participant = participant;

            var trackExist = participant.tracks.filter(function (t) {
                return t == track;
            })[0];
            if(trackExist == null) {
                participant.tracks.push(track);
                if(track.kind == 'video') {
                    //participant.mediaTracksInfo.video.push()
                }
            }

            if(participant.isLocal) {
                if(track.kind == 'video') app.localMediaControls.updateCurrentVideoInputDevice();
                if(track.kind == 'audio') app.localMediaControls.updateCurrentAudioInputDevice();
            }
            
            if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS && participant.isLocal) {
                log('attachTrack: iosrtc publish track ');

                if(track.kind =='video'){
                    if(localParticipant.videoTracks().length > 1) {
                        log('attachTrack: iosrtc publish track: replace track');

                        app.localMediaControls.replaceTrack(track.mediaStreamTrack);
                    } else {
                        log('attachTrack: iosrtc publish track: add track');
                        app.localMediaControls.enableVideoTracks();
                    }
                } else {

                    if(localParticipant.audioTracks().length > 1) {
                        log('attachTrack: iosrtc publish track: replace track');

                        app.localMediaControls.replaceTrack(track.mediaStreamTrack);
                    } else {
                        log('attachTrack: iosrtc publish track: add track');
                        app.localMediaControls.enableAudioTracks();
                    }
                }
            }
            log('attachTrack: track attached: ', track);
            log('attachTrack: track attached: ' + track.mediaStreamTrack.id + ' stream:' + track.stream.id);
            log('attachTrack: REPORT START');

            /*if (participant.RTCPeerConnection) {
                participant.RTCPeerConnection.getStats(null).then((stats) => {
                    stats.forEach((report) => {
                        //log(`%c=====Report: ${report.type}=====`, 'background:red; color:white');
                        log(`=====Report: ${report.type}=====`);

                        Object.keys(report).forEach((statName) => {
                            if (statName !== "id" && statName !== "timestamp" && statName !== "type") {
                                log(`${statName}: ${report[statName]}\n`);
                            }
                        });
                    });
                }).catch(function(e) {
                    log('attachTrack: REPORT ERROR');
                    console.error(e);
                });

            }*/
            app.event.dispatch('trackAdded', {participant:participant, track: track});
            participant.eventDispatcher.dispatch('trackAdded', track);

        }

        function RemoteFilter() {
            this.id = null;
            this.name = null;
        }

        function addFilterOnLocalSide(filter, participant) {
            return new Promise(function (resolve, reject) {
                participant.localFilters.push(filter);
                filterVideoOfParticipantLocally(participant);
                resolve();
            })
        }

        function removeFilterOnLocalSide(filter, participant) {
            return new Promise(function (resolve, reject) {
                participant.localFilters.push(filter);
                filterVideoOfParticipantLocally(participant);
                resolve();
            })
        }

        function filterVideoOfParticipantLocally(participant) {
            log('filterVideoOfParticipantLocally START', participant);
            for (let t in participant.tracks) {
                let trackToFilter = participant.tracks[t];
                log('filterVideoOfParticipantLocally trackToFilter.mediaStreamTrack', trackToFilter.mediaStreamTrack, trackToFilter.stream.active);

                //filters cannot be applied on screensharing video for now
                if (trackToFilter.kind != 'video' || trackToFilter.screensharing || trackToFilter.mediaStreamTrack.readyState == 'ended' || !trackToFilter.stream.active) continue;

                log('filterVideoOfParticipantLocally trackToFilter', trackToFilter, trackToFilter.mediaStreamTrack.readyState);
               
                if (!trackToFilter.videoProcessors[participant.sid] || !trackToFilter.videoProcessors[participant.sid].videoProcessorTrack) {
                    createTrackProcessorForParticipant(trackToFilter, participant)
                }

                for (let f in participant.localFilters) {
                    let filterInfoObject = participant.localFilters[f];
                    if (trackToFilter.videoProcessors[participant.sid].appliedFilters[filterInfoObject.id]) continue; //if this filter already applied for this track, then skip

                    if (filterInfoObject.name == 'virtualBg') {
                        trackToFilter.videoProcessors[participant.sid].appliedFilters[filterInfoObject.id] = trackToFilter.videoProcessors[participant.sid].videoProcessorTrack.applyFilter(filterInfoObject.name, {
                            filterId: filterInfoObject.id,
                            replaceWithColor: filterInfoObject.replaceWithColor,
                            bgImage: filterInfoObject.bgImage
                        });
                    } else if (filterInfoObject.name == 'chromaKey') {
                        trackToFilter.videoProcessors[participant.sid].appliedFilters[filterInfoObject.id] = trackToFilter.videoProcessors[participant.sid].videoProcessorTrack.applyFilter(filterInfoObject.name, {
                            filterId: filterInfoObject.id,
                            keyColor: filterInfoObject.keyColor,
                            similarity: filterInfoObject.similarity,
                            smoothless: filterInfoObject.smoothless,
                            spill: filterInfoObject.spill
                        });
                    }
                    log('filterVideoOfParticipantLocally trackToFilter.videoProcessors', trackToFilter.videoProcessors);

                    app.event.dispatch('filterApplied', {filter: trackToFilter.videoProcessors[participant.sid].appliedFilters[filterInfoObject.id]});

                }
            }
        }

        function supportsVideoType(video, type) {

            var formats = {
                ogg: 'video/ogg; codecs="theora"',
                h264: 'video/mp4; codecs="avc1.42E01E"',
                h264_2: 'video/mp4; codecs="avc1.42E01E, mp4a.40.2"',
                webm: 'video/webm; codecs="vp8, vorbis"',
                vp9: 'video/webm; codecs="vp9"',
                hls: 'application/x-mpegURL; codecs="avc1.42E01E"'
            };

            if(!video) {
                video = document.createElement('video');
            }

            if(type) return video.canPlayType(formats[type] || type);

            var supportabbleFormats = {};
            for (let key in formats) {
                if (formats.hasOwnProperty(key)) {
                    supportabbleFormats[key] = video.canPlayType(formats[key]);
                }
            }
            return supportabbleFormats;
        }

        /**
         * Creates HTMLMediaElement for audio/video track. Sets handlers on mute, unmute, ended events of video track -
         * this is needed for showing/hiding participant's screen when his video is can be played or muted.
         * loadedmetadata helps us to know video size to fit screen size to it when rendering layout
         * @method createTrackElement
         * @param {Object} [track] instance of Track (not MediaStreamTrack) that has mediaStreamTrack as its property
         * @param {Object} [participant.url] instance of Participant
         * @returns {HTMLMediaElement}
         */
        function createTrackElement(track, participant) {
            log('createTrackElement: START' + track.kind);
            log('createTrackElement: ', track, track.stream);
            log('createTrackElement: local ' + participant.isLocal);

            //tracks every listener added below so they can all be torn down at once (e.g. when the track/participant is removed)
            var trackedListeners = [];
            function on(target, event, handler) {
                target.addEventListener(event, handler);
                trackedListeners.push({ target: target, event: event, handler: handler });
            }
            function destroyTrackHandlers() {
                trackedListeners.forEach(function (listener) {
                    listener.target.removeEventListener(listener.event, listener.handler);
                });
                trackedListeners.length = 0;
            }

            //handlers shared between the audio and video elements
            function onElementPlay(e) {
                track.paused = false;
                let time = performance.timeOrigin + performance.now();
                app.event.dispatch('audioTrackPlay', {
                    time: time,
                    participant: participant,
                    trackEl: e.target,
                    track: track
                });
            }
            function onElementPause(e) {
                track.paused = true;
                let time = performance.timeOrigin + performance.now();
                app.event.dispatch('audioTrackPlay', {
                    time: time,
                    participant: participant,
                    trackEl: e.target,
                    track: track
                });
            }
            function onElementEnded(e) {
                log('createTrackElement: media ended');
                track.stop();
                app.event.dispatch('trackMuted', {
                    screen: track.parentScreen,
                    trackEl: e.target,
                    track: track,
                    participant: participant
                });
            }
            function onMediaStreamTrackMute(e) {
                if(track.kind == 'video' && !participant.isLocal && (track.pausedByReceiver || track.replacedByTier)) {
                    //this page asked the sender to pause this video because it is not displayed (videoQuality.js);
                    //the mute is expected, so keep the video element in place. If the track is still muted
                    //after the video is shown again, the mute is replayed then.
                    log('mediaStreamTrack muted while paused by receiver', track);
                    track.muteSwallowed = true;
                    return;
                }
                log('mediaStreamTrack muted', track);
                log('mediaStreamTrack muted 2', track.mediaStreamTrack.enabled, track.mediaStreamTrack.readyState, track.mediaStreamTrack.muted);
                app.event.dispatch('trackMuted', {
                    screen: track.parentScreen,
                    trackEl: e.target,
                    track: track,
                    participant: participant
                });
            }
            function onMediaStreamTrackUnmute(e) {
                track.muteSwallowed = false;
                log('mediaStreamTrack unmuted 0', track);
                track.play();
                app.event.dispatch('trackUnmuted', {
                    screen: track.parentScreen,
                    trackEl: e.target,
                    track: track,
                    participant: participant
                });
            }

            function createAudioElement(track, participant) {
                log('createTrackElement: audio stream exists');
                log('createTrackElement: audio stream exists: el exists');
                let remoteStreamEl, stream;

                log('createTrackElement: stream does not exist');

                remoteStreamEl = document.createElement(track.kind);

                try {
                    if (options.useCordovaPlugins && typeof cordova != "undefined" && _isiOS && participant.isLocal && (participant.audioStream != null || participant.videoStream != null)) {
                        stream = participant.audioStream
                    } else {
                        stream = new MediaStream();
                    }
                } catch (e) {
                    console.error(e.name + ': ' + e.message)
                }

                stream.addTrack(track.mediaStreamTrack);

                try {
                    remoteStreamEl.srcObject = stream;
                } catch (e) {
                    console.error(e.name + ': ' + e.message)
                }
                track.stream = stream;

                remoteStreamEl.controls = false;
                remoteStreamEl.disablepictureinpicture = false;

                if (!participant.isLocal) {
                    remoteStreamEl.autoplay = true;
                    remoteStreamEl.load();
                    remoteStreamEl.playsInline = true;
                    remoteStreamEl.setAttribute('webkit-playsinline', true);

                    var speaker = app.localMediaControls.currentAudioOutputDevice();
                    var sinkId = speaker ? speaker.deviceId || options.sinkId : null;
                    if (sinkId != null && typeof remoteStreamEl.sinkId !== 'undefined') {
                        remoteStreamEl.setSinkId(sinkId)
                            .then(() => {
                                log(`createTrackElement: Success, audio output device attached: ${sinkId}`);
                            })
                            .catch(error => {
                                let errorMessage = error;
                                if (error.name === 'SecurityError') {
                                    errorMessage = `createTrackElement: You need to use HTTPS for selecting audio output device: ${error}`;
                                }
                                console.error(errorMessage);
                            });
                    }
                }

                if (participant.isLocal) {
                    remoteStreamEl.setAttribute('webkit-playsinline', true);
                    remoteStreamEl.volume = 0;
                    remoteStreamEl.muted = true;
                    remoteStreamEl.autoplay = true;
                    remoteStreamEl.playsInline = true;
                    localParticipant.audioStream = stream;
                }

                on(remoteStreamEl, 'canplay', function (e) {
                    log('createTrackElement: oncanplay ' + track.kind, remoteStreamEl);
                    log('createTrackElement: dispatch audioTrackLoaded');
                    app.event.dispatch('audioTrackLoaded', {
                        screen: track.parentScreen,
                        participant: participant,
                        trackEl: e.target,
                        track: track
                    });
                });

                on(remoteStreamEl, 'play', onElementPlay);
                on(remoteStreamEl, 'pause', onElementPause);
                on(remoteStreamEl, 'ended', onElementEnded);

                on(track.mediaStreamTrack, 'mute', onMediaStreamTrackMute);
                on(track.mediaStreamTrack, 'unmute', onMediaStreamTrackUnmute);

                on(track.mediaStreamTrack, 'ended', function (e) {
                    log('mediaStreamTrack ended', e, track);
                    app.event.dispatch('trackMuted', {
                        screen: track.parentScreen,
                        trackEl: e.target,
                        track: track,
                        participant: participant
                    });
                    if (e.constructor.name == 'Event') {
                        track.remove();
                    }
                });

                track.destroyTrackHandlers = destroyTrackHandlers;
                return remoteStreamEl;
            }

            function createVideoElement(track, participant) {
                let remoteStreamEl, stream;
                if (track.stream != null) {
                    try {
                        log('createTrackElement: video: stream exists');
                        remoteStreamEl = document.createElement(track.kind);
                        remoteStreamEl.srcObject = stream = track.stream;
                    } catch (e) {
                        console.error(e.name + ': ' + e.message)
                    }

                } else {
                    log('createTrackElement: stream does not exist');

                    remoteStreamEl = document.createElement(track.kind);

                    try {
                        if (options.useCordovaPlugins && typeof cordova != "undefined" && _isiOS && participant.isLocal && (participant.audioStream != null || participant.videoStream != null)) {

                            stream = track.kind == 'audio' ? participant.audioStream : participant.videoStream
                        } else {
                            stream = new MediaStream();
                        }
                    } catch (e) {
                        console.error(e.name + ': ' + e.message)
                    }


                    stream.addTrack(track.mediaStreamTrack);

                    try {
                        remoteStreamEl.srcObject = stream;
                    } catch (e) {
                        console.error(e.name + ': ' + e.message)
                    }
                    track.stream = stream;
                }

                remoteStreamEl.controls = false;
                remoteStreamEl.disablepictureinpicture = false;
                if (!participant.isLocal && track.kind == 'video') {
                    remoteStreamEl.muted = true;
                    remoteStreamEl.autoplay = true;
                    remoteStreamEl.playsInline = true;
                    remoteStreamEl.setAttribute('webkit-playsinline', true);

                    remoteStreamEl.setAttributeNode(document.createAttribute('webkit-playsinline'));
                    remoteStreamEl.setAttributeNode(document.createAttribute('autoplay'));
                    remoteStreamEl.setAttributeNode(document.createAttribute('playsInline'));
                    remoteStreamEl.setAttributeNode(document.createAttribute('muted'));
                    //remoteStreamEl.load();

                    //for some reason, when remote video track is removed from peer connection, it has still readyState="live" on receiver's side (should be "ended").
                    //but if to check parent MediaStream of this track, it will become stream.active=false after few seconds
                    //so we need to check stream.active property to be sure that track really ended
                    function checkIfTrackEnded() {
                        if ((track.mediaStreamTrack.muted || track.mediaStreamTrack.readyState == 'ended') && !track.stream.active) {
                            track.stop();
                        } else {
                            setTimeout(checkIfTrackEnded, 1000)
                        }
                    }
                    checkIfTrackEnded();
                }

                if (participant.isLocal) {
                    remoteStreamEl.setAttribute('webkit-playsinline', true);
                    remoteStreamEl.volume = 0;
                    remoteStreamEl.muted = true;
                    remoteStreamEl.autoplay = true;
                    remoteStreamEl.playsInline = true;
                    if (track.kind == 'video') localParticipant.videoStream = stream;
                    if (track.kind == 'audio') localParticipant.audioStream = stream;
                }

                var supportableFormats = supportsVideoType(remoteStreamEl);
                log('createTrackElement: supportsVideoType', supportableFormats)
                remoteStreamEl.onload = function () {
                    log('createTrackElement: onload', remoteStreamEl)
                }
                on(remoteStreamEl, 'play', onElementPlay);
                on(remoteStreamEl, 'pause', onElementPause);
                on(remoteStreamEl, 'ended', onElementEnded);

                on(remoteStreamEl, 'loadedmetadata', function (e) {
                    log('createTrackElement: loadedmetadata: return check 1', track);
                    if (track.mediaStreamTrack.readyState == 'ended' || (e.target.videoWidth == 0 && e.target.videoHeight == 0)) return;
                    log('createTrackElement: loadedmetadata: return check 2', track);
                    track.metadataLoaded = true;
                    track.active = true;
                    app.event.dispatch('videoTrackLoaded', {
                        screen: track.parentScreen,
                        track: track,
                        trackEl: e.target
                    });
                });

                on(track.mediaStreamTrack, 'mute', onMediaStreamTrackMute);
                on(track.mediaStreamTrack, 'unmute', onMediaStreamTrackUnmute);

                on(track.mediaStreamTrack, 'ended', function (e) {
                    log('mediaStreamTrack ended', e, track);
                    app.event.dispatch('trackMuted', {
                        screen: track.parentScreen,
                        trackEl: e.target,
                        track: track,
                        participant: participant
                    });
                    if (e.constructor.name == 'Event') {
                        log('mediaStreamTrack ended: disable', e, track);
                        if (participant.isLocal) app.localMediaControls.disableVideo([track]);
                    }
                });

                track.destroyTrackHandlers = destroyTrackHandlers;
                return remoteStreamEl;
            }

            if(track.kind == 'audio') {
                return createAudioElement(track, participant);
            } else if(track.kind == 'video') {
                return createVideoElement(track, participant);    
            }
        }

        function createCanvasElement(track) {
            let canvas = document.createElement('CANVAS');
            let video = track.trackEl;
            function createVideoProcessor() {
                canvas.className = 'Media_webrtc_video_canvas';
                let ctx = canvas.getContext('2d');
                let stopped = true;

                // Function to set canvas size based on video dimensions
                function setCanvasSize() {
                    canvas.width = video.videoWidth;
                    canvas.height = video.videoHeight;
                }

                // Function to draw video on canvas using requestAnimationFrame
                function drawVideo() {
                    if(stopped) {
                        return;
                    }
                    setCanvasSize();

                    // Draw video frame on the canvas
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

                    // Request the next animation frame
                    requestAnimationFrame(drawVideo);
                }

                function startOrResume() {
                    stopped = false;
                    drawVideo();
                }

                function pause() {
                    stopped = true;
                }
                
                return {
                    startOrResume: startOrResume,
                    pause: pause
                }
            }
           
            video.addEventListener('loadeddata', function () {
                if (!track.videoProcessor) {
                    track.videoProcessor = createVideoProcessor();
                }
            
            })
            video.addEventListener('loadedmetadata', function () {
            });

            video.addEventListener('play', function () {
                if (!track.videoProcessor) {
                    track.videoProcessor = createVideoProcessor();
                }
                track.videoProcessor.startOrResume();
            })

            video.addEventListener('pause', function () {
                track.videoProcessor.pause();
            })

            video.addEventListener('ended', function () {
                track.videoProcessor.pause();
            })

            video.addEventListener('error', function () {
                console.error('Error loading the video');
            });

            return canvas;
        }

        function getLoudestScreen(mode, callback) {

            var participantsToAnalyze = roomParticipants;

            if(mode == 'allButMe') {
                participantsToAnalyze = participantsToAnalyze.filter(function (p) {
                    return !p.isLocal;
                });
            }
            participantsToAnalyze = participantsToAnalyze.filter(function (s) {
                return s.soundMeter != null;
            })

            if(participantsToAnalyze.length == 0) return;

            var loudestParticipant = participantsToAnalyze.reduce(function(prev, current) {
                return (prev.soundMeter.average > current.soundMeter.average) ? prev : current;
            })

            var loudestScreen = loudestParticipant.screens.filter(function (screen) {
                return (screen.isActive == true && screen.participant.online == true);
            })[0];

            if(loudestScreen != null && callback != null && loudestParticipant.soundMeter.average > 0.0004) callback(loudestScreen);

        }

        var localRecorder = (function () {

            var _recordingLib = 'MediaRecorder'; //MediaRecorder || RecordRTC
            var _extension = null;
            var _recorder = null;
            var _recorderStartTime = null;
            var _recorderStartTimecode = null;
            var _recorderPrevTime = null;
            var _recorderPrevTimecode = null;
            var _totalLength = 0;

            var _recordingInfoSent = [];
            var _parallelRecordings = [];
            var _saveToDbTimer = null;
            var _sendToServerTimer = null;
            var _sendingInProgress = false;
            var _lastChunkCreatedTime = null;
            var _lastChunkSendTime = null;
            var _chunkNum = 0;
            var _recordingInProgress = false;

            function saveAudioChunks(blobsToSend) {
                log('saveAudioChunks')
                if(blobsToSend.size == 0) return;
                _lastChunkCreatedTime = Date.now();

                // var mergedBlob = new Blob(blobsToSend);
                log('SAVE LOCAL AUDIO _parallelRecordings', _parallelRecordings[0])
                let parallelRecordingsTimecode = _parallelRecordings.splice(0, _parallelRecordings.length);
                mediaDB('localAudio').save({blob:blobsToSend, roomId: options.roomName, parallelRecordings:parallelRecordingsTimecode, timestamp: Date.now()}, function () {
                    log('SAVE LOCAL AUDIO: END')

                });
            }

            function sendAudioChunks() {
                _lastChunkSendTime = Date.now();
                log('sendAudioChunks', _recordingInProgress);
                mediaDB('localAudio').getStorage(function (results) {
                    log('sendAudioChunks: get audio: results', results)

                    results.sort(function(a, b){
                        var x = a.timestamp;
                        var y = b.timestamp;
                        if (x < y) {return -1;}
                        if (x > y) {return 1;}
                        return 0;
                    });

                    if(results.length == 0 && _recordingInProgress) {
                        log('sendAudioChunks: setTimeout', results)

                        _sendToServerTimer = setTimeout(sendAudioChunks, 1000);

                        return;
                    }


                    function sendToServer(index) {
                        var startUploadTime = Date.now();
                        log('sendAudioChunks: get audio: sendToServer', results)

                        if(results[index] != null && results[index].blob != null) {
                            let audioBlob = new Blob([results[index].blob]);
                            _chunkNum = _chunkNum + 1;
                            let parallelRecordings = results[index].parallelRecordings.length != 0 ? results[index].parallelRecordings : [];
                            log('sendAudioChunks: get audio: sendToServer: upload start', index, results.length, _recordingInProgress)

                            let lastChunk = _recordingInProgress === false && index == (results.length - 1);
                            socket.emit('Media/webrtc/localMedia', audioBlob, {parallelRecordings: parallelRecordings, extension: _extension}, _chunkNum, lastChunk, function () {
                                log('sendAudioChunks: get audio: sendToServer: upload end', Date.now() - startUploadTime)

                                mediaDB('localAudio').remove(results[index].objectId, null, null, function () {
                                    log('sendAudioChunks: get audio: sendToServer: removeFromDB')

                                    if(index == results.length - 1) {
                                        if(_lastChunkCreatedTime > _lastChunkSendTime){
                                            log('sendAudioChunks: get audio: sendToServer: removeFromDB: right after')

                                            sendAudioChunks();
                                        } else if (_recordingInProgress) {
                                            log('sendAudioChunks: get audio: sendToServer: removeFromDB: timer 1000')

                                            _sendToServerTimer = setTimeout(sendAudioChunks, 1000);
                                        }

                                        return;
                                    }

                                    log('sendAudioChunks: get audio: sendToServer: removeFromDB: continue')

                                    sendToServer(index + 1);
                                });

                            });

                        }

                    }

                    sendToServer(0);

                }, null, 'roomId', options.roomName);
            }

            function mediaDataChunk(event) {
                log('startRecording: dataavailable ', event.timecode);

                let blobData = event instanceof Blob ? event : event.data;
                if(_recorderPrevTimecode != null) log('startRecording: dataavailable diff timecode', event.timecode - _recorderPrevTimecode);
                if(_recorderPrevTime != null) log('startRecording: dataavailable diff time', (performance.timeOrigin + performance.now()) - _recorderPrevTime);


                if(_recorderStartTimecode == null) {

                    _recorderStartTimecode = event.timecode - ((performance.timeOrigin + performance.now()) - _recorderPrevTime);
                    _totalLength = _totalLength + (event.timecode - _recorderStartTimecode)
                    log('_recorderStartTimecode', _recorderStartTimecode, event.timecode, _recorderStartTimecode)
                } else {
                    _totalLength = _totalLength + (event.timecode - _recorderPrevTimecode)
                }

                _recorderPrevTime = performance.timeOrigin + performance.now();
                _recorderPrevTimecode = event.timecode;
                log('_totalLength', _totalLength)

                saveAudioChunks(blobData);
            }

            function startRecording(callback) {
                log('startRecording');
                var audioTracks = localParticipant.audioTracks();
                var videoTracks = localParticipant.videoTracks();
                log('startRecording: audio tracks: ', audioTracks);
                log('startRecording: videoTracks tracks: ', videoTracks);
                //var streamToRectord = new MediaStream(localParticipant.tracks.map(function(o){return o.mediaStreamTrack}));
                var streamToRectord = new MediaStream();


                for(let a in audioTracks) {
                    streamToRectord.addTrack(audioTracks[a].mediaStreamTrack);
                }
                for(let a in videoTracks) {
                    streamToRectord.addTrack(videoTracks[a].mediaStreamTrack);
                }


                if(_recordingLib == 'RecordRTC') {
                    _recordingInProgress = true;
                    _recorder = RecordRTC(streamToRectord, {
                        recorderType:StereoAudioRecorder,
                        type: 'audio',
                        mimeType: 'video/wav',
                        timeSlice: 5000,
                        ondataavailable:mediaDataChunk
                    });
                    _recorder.startRecording();
                    log('startRecording: start event');
                    _recorderStartTime = _recorderPrevTime = performance.timeOrigin + performance.now();
                    _recordingInfoSent = roomParticipants.map(function (p) {
                        return {sid: p.sid, recording: false};
                    });
                    app.signalingDispatcher.sendDataTrackMessage("localAudioRecordingStarted", {
                        type:'notification'
                    });

                } else {

                    let options = {
                        mimeType: 'audio/wav'
                        /*audioBitsPerSecond : 128000,
                        videoBitsPerSecond : 2500000*/
                    }

                    if (MediaRecorder.isTypeSupported('video/webm;codecs=opus,vp9')) {
                        log('startRecording: isTypeSupported video/webm;codecs="opus,vp9"');
                        options.mimeType = 'video/webm; codecs="opus,vp9"';
                        _extension = 'webm';
                    } else if (MediaRecorder.isTypeSupported('video/webm;codecs="opus,vp8"')) {
                        log('startRecording: isTypeSupported video/webm;codecs="opus,vp8"');
                        options.mimeType = 'video/webm; codecs=vp8';
                        _extension = 'webm';
                    } else if (MediaRecorder.isTypeSupported('video/webm;codecs="opus,h264"')) {
                        log('startRecording: isTypeSupported video/webm;codecs="opus,h264"');
                        options.mimeType = 'video/webm;codecs="h264"';
                        _extension = 'webm';
                    }

                    _recorder = new MediaRecorder(streamToRectord,  options);
                    _recordingInProgress = true;

                    _recorder.addEventListener("start", event => {
                        log('startRecording: start event');
                        _recorderStartTime = _recorderPrevTime = performance.timeOrigin + performance.now();
                        _recordingInfoSent = roomParticipants.map(function (p) {
                            return {sid: p.sid, recording: false};
                        });
                        app.signalingDispatcher.sendDataTrackMessage("localAudioRecordingStarted", {
                            type:'notification'
                        });
                    });

                    _recorder.addEventListener("dataavailable", mediaDataChunk);

                    log('startRecording: start');
                    _recorder.start(5000);
                }

                //_saveToDbTimer = setTimeout(saveAudioChunks, 6000);
                sendAudioChunks();
                //_sendToServerTimer = setTimeout(sendAudioChunks, 6000);

                if(callback != null) callback();
                //app.event.dispatch('videoRecordingStarted', localParticipant);
                //app.signalingDispatcher.sendDataTrackMessage("liveStreamingStarted");
            }

            function somebodyStartedRecording(e) {
                log('somebodyStartedRecording', _recordingInfoSent);
                if(e.participant.signalingRole == 'polite') {
                    let shouldIgnore = false;
                    for (let i in _recordingInfoSent) {
                        if (_recordingInfoSent[i].sid == e.participant.sid) {
                            if (_recordingInfoSent[i].recording === true || _recordingInfoSent[i].recording === null) {
                                shouldIgnore = true
                            } else if (_recordingInfoSent[i].recording === false) {
                                shouldIgnore = false
                            }
                        }
                    }

                    if(shouldIgnore) {
                        return;
                    }
                }


                let currentSliceOffset = (performance.timeOrigin + performance.now()) - _recorderPrevTime;
                log('somebodyStartedRecording currentSliceOffset', currentSliceOffset);
                _parallelRecordings.push({time:_totalLength + currentSliceOffset, participant: {sid: e.participant.sid, username: e.participant.identity}});
            }

            app.event.on('localAudioRecordingStarted', function (e) {
                log('remoteRecordingStarted', _recordingInfoSent, e.data);

                if(e.data.type == 'notification') {
                    log('remoteRecordingStarted notification');

                    if(!localRecorder.isActive()) {
                        app.signalingDispatcher.sendDataTrackMessage("localAudioRecordingStarted", {
                            type:'answer',
                            recording: false
                        });

                        return false;
                    } else {
                        app.signalingDispatcher.sendDataTrackMessage("localAudioRecordingStarted", {
                            type:'answer',
                            recording: true
                        });
                    }
                    somebodyStartedRecording(e);
                } else if(e.data.type == 'answer') {
                    log('remoteRecordingStarted answer');

                    for (let i in _recordingInfoSent) {
                        if (_recordingInfoSent[i].sid == e.participant.sid) {
                            _recordingInfoSent[i].recording = e.data.recording
                        }
                    }
                }

            });

            function stopRecording(callback) {
                log('stopRecording');
                if(_recordingLib == 'RecordRTC') {
                    _recorder.stopRecording();
                    _recordingInProgress = false;
                } else {
                    _recorder.addEventListener("stop", () => {
                        /*const audioBlob = new Blob(_mediaChunks.blobs);
                        const audioUrl = URL.createObjectURL(audioBlob);
                        const audio = new Audio(audioUrl);
                        audio.play();*/

                        /*mediaDB('localAudio').getStorage(function (results) {
                            log('stopRecording: get audio: results', results)
                            var buffer = results.map(function (o) {
                                return o.blob;
                            })
                            if(buffer.length == 0) return;
                            const audioBlob = new Blob(buffer);
                            log('stopRecording: get audio: buffer', buffer)

                            const audioUrl = URL.createObjectURL(audioBlob);
                            const audio = new Audio(audioUrl);
                            audio.play();
                            socket.emit('Media/webrtc/localMedia', audioBlob);


                        }, null, 'roomId', options.roomName);*/
                    });

                    /*if(_saveToDbTimer != null) {
                        clearTimeout(_saveToDbTimer);
                        _saveToDbTimer = null;
                    }

                    if(_sendToServerTimer != null) {
                        clearTimeout(_sendToServerTimer);
                        _sendToServerTimer = null;
                    }*/

                    _recordingInProgress = false;
                    log('stopRecording: requestData');
                    _recorder.requestData()
                    _recorder.stop();
                }

                if(callback != null) callback();
                //app.event.dispatch('videoRecordingStopped', localParticipant);
                //app.signalingDispatcher.sendDataTrackMessage("liveStreamingEnded");
            }

            var audioRecorder = (function () {
                var _sampleRate = 44100;
                var _recordingLength = 0;
                var _rightChannel = [];
                var _leftChannel = [];
                var _timer = null;
                var _timerIterval = 5000;
                var _source = null;
                var _processor = null;
                var _context = null;

                function saveBuffer() {
                    log('saveBuffer')
                    let leftChannel = _leftChannel.splice(0, _leftChannel.length)
                    let rightChannel = _rightChannel.splice(0, _rightChannel.length)
                    let recordingLength = _recordingLength;
                    log('saveBuffer leftChannel', leftChannel.length)
                    log('saveBuffer rightChannel', rightChannel.length)

                    if(leftChannel.length == 0 && rightChannel.length == 0) return;

                    var leftBuffer = flattenArray(leftChannel, recordingLength);
                    var rightBuffer = flattenArray(rightChannel, recordingLength);
                    // we interleave both channels together
                    // [left[0],right[0],left[1],right[1],...]
                    var interleaved = interleave(leftBuffer, rightBuffer);

                    // we create our wav file
                    var buffer = new ArrayBuffer(44 + interleaved.length * 2);
                    var view = new DataView(buffer);

                    // RIFF chunk descriptor
                    writeUTFBytes(view, 0, 'RIFF');
                    view.setUint32(4, 44 + interleaved.length * 2, true);
                    writeUTFBytes(view, 8, 'WAVE');
                    // FMT sub-chunk
                    writeUTFBytes(view, 12, 'fmt ');
                    view.setUint32(16, 16, true); // chunkSize
                    view.setUint16(20, 1, true); // wFormatTag
                    view.setUint16(22, 2, true); // wChannels: stereo (2 channels)
                    view.setUint32(24, _sampleRate, true); // dwSamplesPerSec
                    view.setUint32(28, _sampleRate * 4, true); // dwAvgBytesPerSec
                    view.setUint16(32, 4, true); // wBlockAlign
                    view.setUint16(34, 16, true); // wBitsPerSample
                    // data sub-chunk
                    writeUTFBytes(view, 36, 'data');
                    view.setUint32(40, interleaved.length * 2, true);

                    // write the PCM samples
                    var index = 44;
                    var volume = 1;
                    for (let i = 0; i < interleaved.length; i++) {
                        view.setInt16(index, interleaved[i] * (0x7FFF * volume), true);
                        index += 2;
                    }

                    // our final blob
                    let blob = new Blob([view], { type: 'audio/wav' });
                    saveAudioChunks(blob);

                    _timer = setTimeout(saveBuffer, _timerIterval)
                }

                function flattenArray(channelBuffer, recordingLength) {
                    var result = new Float32Array(recordingLength);
                    var offset = 0;
                    for (let i = 0; i < channelBuffer.length; i++) {
                        var buffer = channelBuffer[i];
                        result.set(buffer, offset);
                        offset += buffer.length;
                    }
                    return result;
                }

                function interleave(leftChannel, rightChannel) {
                    var length = leftChannel.length + rightChannel.length;
                    var result = new Float32Array(length);

                    var inputIndex = 0;

                    for (let index = 0; index < length;) {
                        result[index++] = leftChannel[inputIndex];
                        result[index++] = rightChannel[inputIndex];
                        inputIndex++;
                    }
                    return result;
                }

                function writeUTFBytes(view, offset, string) {
                    for (let i = 0; i < string.length; i++) {
                        view.setUint8(offset + i, string.charCodeAt(i));
                    }
                }

                function startRecording() {
                    log('startRecording');
                    var streamToRectord = new MediaStream();
                    var audioTracks = localParticipant.audioTracks();
                    log('startRecording: audio tracks: ', audioTracks);

                    for(let a in audioTracks) {
                        streamToRectord.addTrack(audioTracks[a].mediaStreamTrack);

                    }

                    var bufferSize = 2048;
                    var numberOfInputChannels = 2;
                    var numberOfOutputChannels = 2;
                    _context = new AudioContext();
                    _source = _context.createMediaStreamSource(streamToRectord);
                    _processor = _context.createScriptProcessor(bufferSize, numberOfInputChannels, numberOfOutputChannels);

                    _source.connect(_processor);
                    _processor.connect(_context.destination);

                    _processor.onaudioprocess = function(e) {
                        _leftChannel.push(new Float32Array(e.inputBuffer.getChannelData(0)));
                        _rightChannel.push(new Float32Array(e.inputBuffer.getChannelData(1)));
                        _recordingLength += bufferSize;
                    };

                    _recordingInProgress = true;
                    _timer = setTimeout(saveBuffer, _timerIterval)

                    sendAudioChunks();

                }

                function stopRecording() {
                    log('stopRecording');

                    _recordingInProgress = false;
                    log('stopRecording: requestData');
                    _processor.disconnect(_context.destination);
                    _source.disconnect(_processor)
                }

                return {
                    start:startRecording,
                    stop:stopRecording
                }
            }())

            var mediaDB = (function (objectsStoreName) {
                // IndexedDB
                var indexedDB = window.indexedDB || window.webkitIndexedDB || window.mozIndexedDB || window.OIndexedDB || window.msIndexedDB;
                var dbVersion = 1;
                var baseName = "mediaDB";
                var objectStores = ['localAudio'];
                var storeName = objectsStoreName;
                var shouldInit = true;

                function _logerr(err){
                    log('%c mediaDB: error', 'background:red;color:white', err);
                }

                function _openDb(f) {
                    log('%c mediaDB: _openDb', 'background:red;color:white');
                    var request = indexedDB.open(baseName, dbVersion);
                    request.onerror = _logerr;

                    request.onupgradeneeded = function (e) {
                        var db = e.currentTarget.result;
                        log('%c mediaDB: request.onupgradeneeded oldVersion=' + e.oldVersion, 'background:blue;color:white');

                        if(!db.objectStoreNames.contains('localAudio')) {
                            var localAudioStore = db.createObjectStore("localAudio", {
                                keyPath: "objectId",
                                autoIncrement: true
                            });
                            localAudioStore.createIndex("roomId", "roomId", { unique: false });

                        }
                        shouldInit = false;
                        //_openDb(f);

                    }
                    request.onsuccess = function () {
                        log('%c mediaDB: request.onsuccess', 'background:blue;color:white');

                        f(request.result);
                    }
                }

                function isOpened() {
                    return isDbCreated;
                }

                function get(file, f){
                    log('%c mediaDB: get', 'background:red;color:white');

                    _openDb(function(db){
                        var request = db.transaction([storeName], "readonly").objectStore(storeName).get(file);
                        request.onerror = _logerr;
                        request.onsuccess = function(){
                            f(request.result ? request.result : -1);
                        }
                    });
                }

                function getStorage(f, limit, index, indexValue){
                    _openDb(function(db){
                        var rows = [];
                        var i = 0;
                        var store = db.transaction([storeName], "readonly").objectStore(storeName);
                        var keyRange = indexValue != null ? IDBKeyRange.only(indexValue) : null;
                        log('index', index, indexValue)
                        if(index != null) store = store.index(index);

                        if(store.mozGetAll && !limit)
                            store.mozGetAll().onsuccess = function(e){
                                f(e.target.result);
                            };
                        else
                            store.openCursor(keyRange).onsuccess = function(e) {
                                var cursor = e.target.result;
                                if((cursor && !limit) || (cursor && limit && i < limit)){
                                    rows.push(cursor.value);
                                    cursor.continue();
                                }
                                else {
                                    f(rows);
                                }
                                i++;
                            };
                    });
                }

                function countImages(f){
                    _openDb(function(db){
                        var request = db.transaction([storeName], "readonly").objectStore(storeName).count();
                        request.onerror = _logerr;
                        request.onsuccess = function(){
                            f(request.result ? request.result : -1);
                        }
                    });
                }

                function save(object, f){
                    log('save', object);
                    if(object.blob instanceof Blob) {
                        object.blob.arrayBuffer().then(function (buffer) {
                            object.blob = buffer;
                            mediaDB(storeName).save(object, f);
                        });
                        return;
                    }

                    _openDb(function(db){

                        var request = db.transaction([storeName], "readwrite").objectStore(storeName).put(object);
                        request.onerror = _logerr;
                        request.onsuccess = function(){

                            f(request.result);
                        }
                    });
                }

                function deleteObj(objId, index, indexValue, f){
                    _openDb(function(db){
                        var request = db.transaction([storeName], "readwrite").objectStore(storeName);

                        var key = indexValue != null ? IDBKeyRange.only(indexValue) : objId;
                        request.delete(key);

                        request.onerror = _logerr;
                        request.transaction.oncomplete = function(e) {
                            if(f != null) f()
                        };

                    });
                }

                return {
                    save: save,
                    getStorage: getStorage,
                    get: get,
                    remove: deleteObj,
                    count: countImages
                }

            })

            function isActive() {
                if(_recorder != null && _recorder.state == 'recording') {
                    return true;
                }
                return false;
            }

            return {
                startRecording: startRecording,
                stopRecording: stopRecording,
                isActive: isActive
            }
        }())

        return {
            attachTrack: attachTrack,
            addFilterOnLocalSide:addFilterOnLocalSide,
            removeFilterOnLocalSide:removeFilterOnLocalSide,
            filterVideoOfParticipantLocally:filterVideoOfParticipantLocally,
            getLoudestScreen: getLoudestScreen,
            localRecorder:localRecorder
        }
    }())

    app.screenSharing = (function () {
        function isFirefox() {
            var mediaSourceSupport = !!navigator.mediaDevices.getSupportedConstraints()
                .mediaSource;
            var matchData = navigator.userAgent.match(/Firefox\/(\d+)/);
            var firefoxVersion = 0;
            if (matchData && matchData[1]) {
                firefoxVersion = parseInt(matchData[1], 10);
            }
            return mediaSourceSupport && firefoxVersion >= 52;
        }

        function isChrome() {
            return 'chrome' in window;
        }

        function canScreenShare() {
            return isChrome || isFirefox;
        }

        function startShareScreen(params, successCallback, failureCallback) {
            if(options.topology==='limited'||(Q.Media.WebRTC.LimitedTransport&&limitedTransport instanceof Q.Media.WebRTC.LimitedTransport)){
                if(!limitedTransport?.startScreen||!navigator.mediaDevices?.getDisplayMedia){failureCallback?.(Error('Screen sharing unavailable'));return;}
                limitedTransport.startScreen(()=>navigator.mediaDevices.getDisplayMedia({...(params||{video:true}),audio:false}),successCallback,failureCallback);
                return;
            }
            app.signalingDispatcher.sendDataTrackMessage("remoteScreensharingStarting");
            app.event.dispatch('localScreensharingStarting', { participant: localParticipant });

            if(_isMobile && typeof cordova != 'undefined') {
                cordova.plugins.sharescreen.startScreenShare(function(e){
                    log('startShareScreen MOBILE : GOT STREAM');
                    if(e.track.kind == 'audio') {
                        return;
                    }

                    var stream = e.streams[0]
                    var videoTrack = e.track;

                    if(!options.showScreenSharingInSeparateScreen) app.localMediaControls.disableVideo('camera');

                    localParticipant.localMediaControlsState.screen = true;
                    var trackToAttach = new Track(videoTrack, localParticipant);
                    trackToAttach.stream = stream;
                    trackToAttach.screensharing = true;
                    trackToAttach.purpose = transceiverTypes.SCREEN_VIDEO;

                    app.signalingDispatcher.sendDataTrackMessage("screensharingTrackIsBeingAdded", {kind: 'video', streamId:trackToAttach.stream.id, screensharing:true});

                    app.mediaManager.attachTrack(trackToAttach, localParticipant);

                    //app.localMediaControls.enableVideoTracks();
                    if(successCallback != null) successCallback();
                    app.event.dispatch('screensharingStarted', {participant: localParticipant, track: trackToAttach});
                    app.signalingDispatcher.sendDataTrackMessage("remoteScreensharingStarted", {streamId:trackToAttach.stream.id});

                }, function(error){
                    alert(error.message)
                    console.error(error.name + ': ' + error.message);
                    onScreensharingStopOrFail(true);

                    if(failureCallback != null) failureCallback(error);
                });
            } else if(!_isMobile) {

                getUserScreen(params).then(function (stream) {
                    localParticipant.localMediaControlsState.screen = true;
                    var videoTrack = stream.getVideoTracks()[0];

                    if(!options.showScreenSharingInSeparateScreen) app.localMediaControls.disableVideo('camera');

                    var trackToAttach = new Track(videoTrack, localParticipant);
                    trackToAttach.stream = stream;
                    trackToAttach.screensharing = true;
                    trackToAttach.purpose = transceiverTypes.SCREEN_VIDEO;

                    app.signalingDispatcher.sendDataTrackMessage("screensharingTrackIsBeingAdded", {kind: 'video', streamId:trackToAttach.stream.id, screensharing:true});

                    app.mediaManager.attachTrack(trackToAttach, localParticipant);

                    //app.localMediaControls.enableVideoTracks();
                    app.localMediaControls.enableScreenTracks([trackToAttach]);

                    if(stream.getAudioTracks().length != 0) {
                        var audioTrack = stream.getAudioTracks()[0];
                        var audioToAttach = new Track(audioTrack, localParticipant);
                        audioToAttach.stream = stream;
                        audioToAttach.screensharing = true;
                        audioToAttach.purpose = transceiverTypes.SCREEN_AUDIO;
        
                        app.mediaManager.attachTrack(audioToAttach, localParticipant);
    
                        //not enableAudioTracks: that one is for the mic (it sets mic state and sends "micEnabled")
                        app.localMediaControls.enableScreenAudioTracks([audioToAttach]);

                    }
                    if(successCallback != null) successCallback();
                    videoTrack.addEventListener('ended', function () {
                        onScreensharingStopOrFail();
                    })
                    
                    app.event.dispatch('screensharingStarted', {participant: localParticipant, track: trackToAttach});
                    app.signalingDispatcher.sendDataTrackMessage("remoteScreensharingStarted", {streamId:trackToAttach.stream.id});

                }).catch(function (error) {
                    console.warn(error)
                    onScreensharingStopOrFail(true);
                    if(failureCallback) failureCallback();
                });
            }

        }

        function stopShareScreen() {
            log('stopShareScreen');
            if(limitedTransport?.stopScreen){limitedTransport.stopScreen();return;}
            if(_isMobile && typeof cordova != 'undefined') {
                try {
                    cordova.plugins.sharescreen.stopScreenShare();
                } catch (e) {
                    alert(e.message)
                }

                var screenSharingTracks = localParticipant.tracks.filter(function (trackObj) {
                    return trackObj.kind == 'video' && trackObj.screensharing == true && trackObj.mediaStreamTrack.readyState != 'ended';
                });
                log('stopShareScreen screenSharingTracks', screenSharingTracks);

                app.localMediaControls.disableVideo(screenSharingTracks);

                var screenAudioSharingTracks = localParticipant.tracks.filter(function (trackObj) {
                    return trackObj.kind == 'audio' && trackObj.screensharing == true && trackObj.mediaStreamTrack.readyState != 'ended';
                });
                
                app.signalingDispatcher.removeTracksFromPeerConnections(screenAudioSharingTracks, 'audio');


                if(screenSharingTracks.length != 0) {
                    if(Q.Media.WebRTC.LimitedTransport&&limitedTransport instanceof Q.Media.WebRTC.LimitedTransport)socket.emit('Media/webrtc/cameraDisabled',{videoGeneration:limitedVideoGeneration});
                    else socket.emit('Media/webrtc/cameraDisabled');
                    onScreensharingStopOrFail();
                }
            } else if(!_isMobile) {
                var screenSharingTracks = localParticipant.tracks.filter(function (trackObj) {
                    return trackObj.kind == 'video' && trackObj.screensharing == true && trackObj.mediaStreamTrack.readyState != 'ended';
                });
                log('stopShareScreen screenSharingTracks', screenSharingTracks);

                app.localMediaControls.disableVideo(screenSharingTracks);
                var screenAudioSharingTracks = localParticipant.tracks.filter(function (trackObj) {
                    return trackObj.kind == 'audio' && trackObj.screensharing == true && trackObj.mediaStreamTrack.readyState != 'ended';
                });
                log('stopShareScreen screenAudioSharingTracks', screenAudioSharingTracks);
                for(let t in screenAudioSharingTracks) {
                    screenAudioSharingTracks[t].stop();
                }
                //app.localMediaControls.removeTracksFromPeerConnections(screenAudioSharingTracks);
                app.signalingDispatcher.removeTracksFromPeerConnections(screenAudioSharingTracks, 'audio');
                
                if(screenSharingTracks.length != 0) {
                    if(Q.Media.WebRTC.LimitedTransport&&limitedTransport instanceof Q.Media.WebRTC.LimitedTransport)socket.emit('Media/webrtc/cameraDisabled',{videoGeneration:limitedVideoGeneration});
                    else socket.emit('Media/webrtc/cameraDisabled');
                    onScreensharingStopOrFail();
                }
            }
        }

        function onScreensharingStopOrFail(failed) {
            localParticipant.localMediaControlsState.screen = false
            app.signalingDispatcher.sendOnlineStatus();
            if(!failed) {
                app.event.dispatch('screensharingStopped', { participant: localParticipant });
                app.signalingDispatcher.sendDataTrackMessage("remoteScreensharingStopped");
            } else {
                app.event.dispatch('localScreensharingFailed', { participant: localParticipant });
                app.signalingDispatcher.sendDataTrackMessage("remoteScreensharingFailed");
            }
            
        }

        function getUserScreen(params) {
            if (!canScreenShare()) {
                return Promise.reject(new Error('Screen sharing not supported'));
            }

            if(!params) {
                params = {video: true, audio: true};
            }

            if(navigator.getDisplayMedia || navigator.mediaDevices.getDisplayMedia) {

                if(navigator.mediaDevices.getDisplayMedia) {
                    return navigator.mediaDevices.getDisplayMedia(params);
                }
                else if(navigator.getDisplayMedia) {
                    return navigator.getDisplayMedia({video: true, audio: true})
                }
                return;
            }

            if (isChrome()) {

                var extensionId = 'bhmmjgipfdikhleemaeopoheadpjnklm';
                return new Promise(function(resolve, reject) {
                    const request = {
                        sources: ['screen']
                    };
                    chrome.runtime.sendMessage(function(extensionId, request, response){
                        if (response && response.type === 'success') {
                            resolve({ streamId: response.streamId });
                        } else {
                            reject(new Error('Could not get stream'));
                        }
                    });
                }).then(function(response) {
                    return navigator.mediaDevices.getUserMedia({
                        video: {
                            mandatory: {
                                chromeMediaSource: 'desktop',
                                chromeMediaSourceId: response.streamId
                            }
                        }
                    });
                });
            } else if (isFirefox()) {
                return navigator.mediaDevices.getUserMedia({
                    video: {
                        mediaSource: 'screen'
                    }
                });
            }
        }

        function isActive() {
            if(limitedTransport?.startScreen)return !!limitedTransport.screenCapture;
            for(let t in localParticipant.tracks){
                let track = localParticipant.tracks[t];
            if(track.screensharing && track.mediaStreamTrack && track.mediaStreamTrack.enabled == true && track.mediaStreamTrack.readyState != 'ended') return true;
            }
            return false;
        }

        return {
            getUserScreen: getUserScreen,
            startShareScreen: startShareScreen,
            stopShareScreen: stopShareScreen,
            isActive: isActive,
            usesIndependentSlots: ()=>options.topology==='limited'||!!limitedTransport?.startScreen
        }
    }())

    app.signalingDispatcher = (function () {
        function sendMessage(message){
            log('sendMessage', message)
            socket.emit('Media/webrtc/signalling', message);
        }

        function participantConnected(newParticipant) {
            var participantExist = roomParticipants.filter(function (p) {
                return p.sid == newParticipant.sid;
            })[0];
            log('participantConnected: ' + newParticipant.sid)
            if(participantExist == null){
                log('participantConnected doesn\'t participantExist')
                roomParticipants.unshift(newParticipant);
            }
            newParticipant.connectedTime = Date.now();
            newParticipant.latestOnlineTime = performance.now();
            newParticipant.online = true;
            app.event.dispatch('participantConnected', newParticipant);
        }

        /**
         * Processes messege received via data channel. Is used for notifying users about: current actions (e.g starting
         * screen sharing), online status (for heartbeat feature); users local info (whether mic/camera is enabled).
         * @method initWithStreams
         * @param {Object} [data] Message in JSON
         * @param {String} [data.type] Message type
         * @param {Object} [data.content] Message data
         * @param {Object} [participant] Participant who sent the message
         */
        async function processDataTrackMessage(data, participant) {
            data = JSON.parse(data);
            if(data.type == 'remoteScreensharingStarting' || data.type == 'remoteScreensharingStarted' || data.type == 'remoteScreensharingFailed' || data.type == 'afterCamerasToggle') {
                log('processDataTrackMessage', data.type)
                app.event.dispatch(data.type, {content:data.content != null ? data.content : null, participant: participant});
            } else if(data.type == 'screensharingTrackIsBeingAdded') {
                

            } else if(data.type == 'liveStreamingStarted') {
                participant.fbLiveStreamingActive = true;
                app.event.dispatch('liveStreamingStarted', {participant:participant, platform:data});
            } else if(data.type == 'liveStreamingEnded') {
                participant.fbLiveStreamingActive = false;
                app.event.dispatch('liveStreamingEnded', {participant:participant, platform:data});
            } else if(data.type == 'localAudioRecordingStarted') {
                app.event.dispatch('localAudioRecordingStarted', {participant:participant, data:data.content});
            } else if(data.type == 'webcastStarted') {
                app.event.dispatch('webcastStarted', {participant:participant, data:data.content});
            } else if(data.type == 'webcastEnded') {
                app.event.dispatch('webcastEnded', {participant:participant, data:data.content});
            } else if(data.type == 'parallelWebcastExists') {
                app.event.dispatch('parallelWebcastExists', {participant:participant, data:data.content});
            } else if(data.type == 'diagnostics') {
                //health of participant's device/network sent by Q.Media.Diagnostics webrtc probe
                app.event.dispatch('diagnosticsStatus', {participant:participant, content:data.content});
            } else if(data.type == 'online') {
                //log('processDataTrackMessage online')

                updateOnlineStatus(participant, data.content);
                if(participant.online == false)	{
                    participant.online = true;
                    if(performance.now() - participant.latestOnlineTime < 5000) {
                        participant.reconnectionsCounter = participant.reconnectionsCounter + 1;
                    }
                    participantConnected(participant);
                    if(!limitedTransport && participant.RTCPeerConnection == null) {
                        participant.RTCPeerConnection = await socketParticipantConnected().initPeerConnection(participant);
                    }
                    participant.latestOnlineTime = performance.now();
                } else {
                    participant.latestOnlineTime = performance.now();
                }
            } else if(data.type == 'videoQualityHints') {
                //the participant tells how large it displays each of my video streams (see videoQuality.js)
                if(app.videoQuality) app.videoQuality.onHints(participant, data.content);
            } else if(data.type == 'service') {

                if(data.content.audioNotWork == true && app.localMediaControls.micIsEnabled())	{
                    console.error("Message from participants: microphone doesn't work. Fixing..")
                    app.localMediaControls.disableAudio();
                    app.localMediaControls.enableAudioTracks();
                }
            }
        }

        function checkOnlineStatus() {
            return;
            app.checkOnlineStatusInterval = setInterval(function () {
                var i, participant;
                for (i = 0; participant = roomParticipants[i]; i++){
                    if(participant.isLocal) continue;

                    var audioTracks = participant.tracks.filter(function (t) {
                        if(participant.online == false) return;
                        return t.kind == 'audio';
                    });
                    var enabledAudioTracks = audioTracks.filter(function (t) {
                        if(participant.online == false) return;
                        return t.mediaStreamTrack != null && t.mediaStreamTrack.enabled && t.mediaStreamTrack.readyState == 'live';
                    });

                    if(participant.online && performance.now() - participant.latestOnlineTime < 3000) {

                        if(audioTracks.length != 0 && enabledAudioTracks.length == 0 && participant.remoteMicIsEnabled) {
                            log('checkOnlineStatus: MIC DOESN\'T WORK');
                            sendDataTrackMessage('service', {audioNotWork: true});
                            if(socket != null) socket.emit('Media/webrtc/errorlog', "checkOnlineStatus MIC DOESN'T WORK'");
                        }
                    }

                    var disconnectTime = (options.disconnectTime != null ? options.disconnectTime : 3000);
                    if(participant.reconnectionsCounter != 0) disconnectTime = disconnectTime + (2000 * participant.reconnectionsCounter);

                    if(participant.online && participant.online != 'checking' && participant.latestOnlineTime != null && performance.now() - participant.latestOnlineTime >= disconnectTime) {

                        //log('checkOnlineStatus : prepare to remove due inactivity' + performance.now() - participant.latestOnlineTime);

                        let latestOnlineTime = participant.latestOnlineTime;
                        let participantSid = participant.sid;
                        let _disconnectParticipant = function () {
                            log('checkOnlineStatus : remove due inactivity', participant);
                            var participantToCheck = roomParticipants.filter(function (roomParticipant) {
                                return roomParticipant.sid === participantSid;
                            })[0];
                            if (participantToCheck != null && participantToCheck.latestOnlineTime !== latestOnlineTime) {
                                return;
                            }
                            participantDisconnected(participantToCheck);
                        };
                        if(socket) {
                            log('checkOnlineStatus : confirm whether user is inactive');

                            socket.emit('Media/webrtc/confirmOnlineStatus', {
                                'type': 'request',
                                'targetSid': participant.sid
                            });

                            participant.online = 'checking';
                            setTimeout(function () {
                                _disconnectParticipant();
                            }, 1000);
                        } else {
                            log('checkOnlineStatus : remove due inactivity', participant);

                            _disconnectParticipant();
                        }
                    } else if (performance.now() - participant.connectedTime >= 1000*60 && participant.reconnectionsCounter != 0){
                        participant.reconnectionsCounter = 0;
                    }
                }
            }, 1000);
        }

        function getOnlineStatus() {
            return {
                mic: app.localMediaControls.micIsEnabled(),
                camera: app.localMediaControls.cameraIsEnabled(),
                screen: app.localMediaControls.screensharingIsEnabled()
            };
        }

        function sendOnlineStatus() {
            let state = getOnlineStatus();
            //console.log('sendOnlineStatus', state)
            sendDataTrackMessage('online', state);
        }

        function updateOnlineStatus(participant, info) {
            //console.log('updateOnlineStatus START', participant, info)
            if (info.mic != null) {
                participant.remoteMicIsEnabled = info.mic;
                participant.localMediaControlsState.mic = info.mic;
            }
            if (info.camera != null) {
                let changed = participant.localMediaControlsState.camera != info.camera;
                participant.remoteCameraIsEnabled = info.camera;
                participant.localMediaControlsState.camera = info.camera;
                if(changed) {
                    app.event.dispatch('remoteCameraDisabled', { participant: participant });
                }
            }
            if (info.screen != null) {
                let changed = participant.localMediaControlsState.screen != info.screen;
                participant.localMediaControlsState.screen = info.screen;
               
                if (changed) {
                    app.event.dispatch('screensharingStopped', { participant: participant });
                    if (info.screen) {
                        if (options.onlyOneScreenSharingAllowed == true) {
                            app.screenSharing.stopShareScreen();
                        }
                    }
                }
            }
        }

        function initPeriodicOnlineStatusSync() {
            app.sendOnlineStatusInterval = setInterval(function () {
                //in limited mode data messages go through the server to every member (N^2 messages per second in a
                //large room), so there the status is sent only when it changes and to each member that becomes
                //reachable (see onRoutable in createLimitedTransport)
                if (limitedTransport) return;
                sendOnlineStatus();
            }, 1000);
        }

        function sendDataTrackMessage(type, content) {
            //log("sendDataTrackMessage:", type, content);

            var message = {type:type};
            if(content != null) message.content = content;

            if (limitedTransport) return limitedTransport.send(message);
            var i, participant;
            for (i = 0; participant = roomParticipants[i]; i++){
                if(participant == localParticipant || (participant.dataTrack == null || participant.dataTrack.readyState != 'open')) continue;
                if (participant.dataTrack != null) participant.dataTrack.send(JSON.stringify(message));
            }

        }

        /**
         * Starts per-peer video quality control (videoQuality.js), if that script is loaded:
         * each copy of local video is scaled to what its receiver displays, within an upload budget.
         * @method startVideoQuality
         */
        function startVideoQuality() {
            var VideoQuality = Q.Media.WebRTC.VideoQuality;
            if(!VideoQuality) return;
            if(!app.videoQuality) {
                app.videoQuality = new VideoQuality.Controller({
                    localParticipant: function () { return localParticipant; },
                    roomParticipants: function () { return roomParticipants; },
                    sendTo: sendDataTrackMessageTo,
                    dispatchTrackMuted: function (track, participant) {
                        app.event.dispatch('trackMuted', {
                            screen: track.parentScreen,
                            trackEl: track.trackEl,
                            track: track,
                            participant: participant
                        });
                    },
                    requestedToSpeak: function () { return !!(localParticipant && localParticipant.requestedToSpeak); },
                    //experimental tier streams (tierStreams.js): play the participant's camera, decoded from the
                    //shared encoder's stream, in the element that showed the RTP track; null switches back
                    onTierTrack: function (participant, tierTrack) {
                        var track = participant.tracks.filter(function (t) {
                            return t.kind == 'video' && !t.screensharing && t.trackEl;
                        })[0];
                        if(!track) return;
                        if(tierTrack) {
                            track.replacedByTier = true;
                            if(!track.rtpSrcObject) track.rtpSrcObject = track.trackEl.srcObject;
                            track.trackEl.srcObject = new MediaStream([tierTrack]);
                        } else if(track.rtpSrcObject) {
                            track.trackEl.srcObject = track.rtpSrcObject;
                            track.rtpSrcObject = null;
                            track.replacedByTier = false;
                        }
                        track.trackEl.play().catch(function () {});
                    },
                    log: log,
                    isMobile: !!_isMobile
                }, options.videoQuality);
            }
            app.videoQuality.start();
        }

        /**
         * Sends a message via data channel to one participant only.
         * @method sendDataTrackMessageTo
         * @param {Object} participant
         * @param {String} type
         * @param {Object} [content]
         * @return {Boolean} true if the message was handed to an open data channel
         */
        function sendDataTrackMessageTo(participant, type, content) {
            if(!participant || participant.isLocal || participant.dataTrack == null || participant.dataTrack.readyState != 'open') return false;
            var message = {type:type};
            if(content != null) message.content = content;
            try {
                participant.dataTrack.send(JSON.stringify(message));
                return true;
            } catch (e) {
                log('sendDataTrackMessageTo: ' + e.name + ': ' + e.message);
                return false;
            }
        }

        function participantDisconnected(participant) {
            log("participantDisconnected: ", participant);
            log("participantDisconnected: is online - " + participant.online);
            if(participant.online == false) return;

            participant.online = false;
            
            for(let i = participant.tracks.length - 1; i >= 0; i--) {
                participant.tracks[i].events.destroy();
                participant.tracks[i].remove();
            }

            if(participant.fbLiveStreamingActive) {
                app.event.dispatch('liveStreamingEnded', participant);
            }

            app.event.dispatch('participantDisconnected', participant);
        }

        function gotIceCandidate(event, existingParticipant){

            log('gotIceCandidate:  event.candidate',  event.candidate)

            if (event.candidate) {
                /*if(event.candidate.candidate.indexOf("relay")<0){ /for testing only (TURN server)
                    return;
                }*/

                log('gotIceCandidate: existingParticipant', existingParticipant)
                log('gotIceCandidate: candidate: ' + event.candidate.candidate)

                sendMessage({
                    type: "candidate",
                    label: event.candidate.sdpMLineIndex,
                    sdpMid: event.candidate.sdpMid,
                    candidate: event.candidate.candidate,
                    id: event.candidate.sdpMid,
                    targetSid: existingParticipant.sid,
                    connection: existingParticipant.connection
                });
            }

            if (event.candidate && event.candidate.candidate.indexOf('srflx') !== -1) {
                var cand = parseCandidate(event.candidate.candidate);
                if (!existingParticipant.candidates[cand.relatedPort]) existingParticipant.candidates[cand.relatedPort] = [];
                existingParticipant.candidates[cand.relatedPort].push(cand.port);
            } else if (!event.candidate) {
                if (Object.keys(existingParticipant.candidates).length === 1) {
                    var ports = existingParticipant.candidates[Object.keys(existingParticipant.candidates)[0]];
                    log('gotIceCandidate: ' + (ports.length === 1 ? 'NAT TYPE: cool nat' : 'NAT TYPE: symmetric nat'));
                }
            }
        }

        function parseCandidate(line) {
            var parts;
            if (line.indexOf('a=candidate:') === 0) {
                parts = line.substring(12).split(' ');
            } else {
                parts = line.substring(10).split(' ');
            }

            var candidate = {
                foundation: parts[0],
                component: parts[1],
                protocol: parts[2].toLowerCase(),
                priority: parseInt(parts[3], 10),
                ip: parts[4],
                port: parseInt(parts[5], 10),
                // skip parts[6] == 'typ'
                type: parts[7]
            };

            for (let i = 8; i < parts.length; i += 2) {
                switch (parts[i]) {
                    case 'raddr':
                        candidate.relatedAddress = parts[i + 1];
                        break;
                    case 'rport':
                        candidate.relatedPort = parseInt(parts[i + 1], 10);
                        break;
                    case 'tcptype':
                        candidate.tcpType = parts[i + 1];
                        break;
                    default: // Unknown extensions are silently ignored.
                        break;
                }
            }
            return candidate;
        };

        function getPCStats() {

            var participants = app.roomParticipants();
            for(let i in participants) {
                let participant = participants[i];
                if(participant.RTCPeerConnection == null) continue;

                participant.RTCPeerConnection.getStats(null).then(stats => {
                    var statsOutput = [];
                    stats.forEach(report => {
                        let reportItem = {};
                        reportItem.reportType = report.type;
                        reportItem.id = report.id;
                        reportItem.timestump = report.timestamp;


                        // Now the statistics for this report; we intentially drop the ones we
                        // sorted to the top above

                        Object.keys(report).forEach(statName => {
                            if (statName !== "id" && statName !== "timestamp" && statName !== "type") {
                                reportItem[statName]= report[statName];
                            }
                        });
                        statsOutput.push(reportItem);

                    });
                    log(statsOutput);
                })

            }
        }

        function rawTrackSubscribed(event, existingParticipant, source){
            log('rawTrackSubscribed ' + event.track.kind, event);

            var mediaStreamTrack = event.track;
            var trackToAttach = new Track(mediaStreamTrack, existingParticipant);
            if(event.streams && event.streams.length != 0) trackToAttach.stream = event.streams[0];

            if (source) {
                //limited mode (DirectedTransport): there are no per-participant transceivers; what the track is comes
                //from the media manifest of the edge it arrived on
                trackToAttach.sid = source.source;
                trackToAttach.ringSource = source;
                trackToAttach.screensharing = source.purpose === 'screen' || source.purpose === 'screenAudio';
                trackToAttach.purpose = limitedPurposeToTransceiverType[source.purpose];
            } else {
                for(let i in existingParticipant.transceivers) {
                    log('rawTrackSubscribed tr', event.transceiver.mid, existingParticipant.transceivers[i].mid);

                    if(event.transceiver.mid == existingParticipant.transceivers[i].mid) {
                        trackToAttach.transceiverInfo = existingParticipant.transceivers[i];
                        trackToAttach.purpose = existingParticipant.transceivers[i].type;
                        existingParticipant.transceivers[i].track = trackToAttach;
                        break;
                    }
                }

                if(trackToAttach.transceiverInfo && trackToAttach.transceiverInfo.type == transceiverTypes.SCREEN_VIDEO) {
                    trackToAttach.screensharing = true;
                    /* if (options.onlyOneScreenSharingAllowed == true) {
                        app.screenSharing.stopShareScreen();
                    } */
                }
            }

            app.event.dispatch('trackSubscribed', {track:trackToAttach, participant:existingParticipant});

            app.mediaManager.attachTrack(trackToAttach, existingParticipant);
        }

        function rawStreamSubscribed(event, existingParticipant){
            log('rawStreamSubscribed', event, existingParticipant);

            var stream = event.stream;
            var tracks = stream.getTracks();
            log('rawStreamSubscribed: tracks num: ' + tracks);

            for (let t in tracks){
                var track = tracks[t];
                var trackToAttach = new Track(track, existingParticipant);
                trackToAttach.stream = stream;

                app.mediaManager.attachTrack(trackToAttach, existingParticipant);
            }

        }

        function createLimitedTransport(Transport) {
            const participants = new Map();
            function lookup(p) { return p && participants.get(p.memberId); }
            return new (Transport)({
                socket: socket, pcConfig: pc_config, selfSid: () => socket.id,
                rosterChanged: function (roster) {
                    const live = new Set(roster.map(p=>p.memberId));
                    for (const [id,p] of participants) if (!live.has(id)) {
                        participantDisconnected(p);
                        participants.delete(id);
                    }
                    for (const p of roster) {
                        //never replace access with undefined: UI (hasPermission, participants list) reads access.isAdmin etc.
                        if (p.sid === socket.id) { if(p.access)localParticipant.access=p.access; continue; }
                        let remote=participants.get(p.memberId);
                        if (!remote) {
                            //create() (not just new) also loads user's name and avatar, otherwise tile keeps "Connecting..." placeholder
                            remote=RemoteParticipant.create({sid:p.sid,identity:p.username,localInfo:p.info,online:true});
                            if(p.access)remote.access=p.access;
                            const memberId=p.memberId;
                            remote.dataTrack={
                                get readyState(){return limitedTransport && limitedTransport.canRoute(memberId)?'open':'connecting';},
                                send(json){if(limitedTransport)limitedTransport.send(JSON.parse(json),memberId);}
                            };
                            participants.set(memberId,remote);
                            participantConnected(remote);
                        } else {if(p.access)remote.access=p.access;remote.sid=p.sid;}
                    }
                    app.event.dispatch('roomParticipants',roster.filter(p=>p.sid!==socket.id));
                },
                onData: function (p,body) {
                    const remote=lookup(p);
                    if(remote) {
                        if(body.content && body.content.streamId) {
                            const stream=limitedTransport.displayStreams.get(p.memberId+':'+body.content.streamId);
                            if(stream)body={...body,content:{...body.content,streamId:stream.id}};
                        }
                        processDataTrackMessage(JSON.stringify(body),remote);
                    }
                },
                onTrack: function(p,source,track,stream) {
                    const remote=lookup(p);
                    if(remote&&!source.previewOnly)rawTrackSubscribed({track,streams:[stream]},remote,source);
                },
                onTrackReplaced: function(p,source,oldTrack,newTrack,stream) {
                    const remote=lookup(p);if(!remote||source.previewOnly)return false;
                    const logical=remote.tracks.find(t=>t.mediaStreamTrack===oldTrack)||remote.tracks.find(t=>t.ringSource?.origin===source.origin&&t.ringSource?.source===source.source);
                    if(!logical){rawTrackSubscribed({track:newTrack,streams:[stream||new MediaStream([newTrack])]},remote,source);return true;}
                    const replacementStream=stream||new MediaStream([newTrack]),oldEl=logical.trackEl;
                    const adopt=el=>{logical.mediaStreamTrack=newTrack;logical.stream=newTrack.kind==='audio'&&el?.srcObject?el.srcObject:replacementStream;logical.sid=source.source;logical.ringSource=source;if(el){logical.trackEl=el;if(newTrack.kind==='audio')remote.audioEl=el;}};
                    if(!oldEl){adopt(null);return true;}
                    if(newTrack.kind==='video'){
                        // Decode the replacement offscreen while the existing
                        // element keeps rendering the old route. The shared
                        // stream contains both tracks until DirectedTransport
                        // retires the old one after the overlap window.
                        const probe=document.createElement('video');probe.muted=true;probe.autoplay=true;probe.playsInline=true;probe.srcObject=new MediaStream([newTrack]);
                        Object.assign(probe.style,{position:'fixed',width:'1px',height:'1px',left:'-10000px',top:'-10000px',opacity:'0',pointerEvents:'none'});document.body.appendChild(probe);
                        return new Promise((resolve,reject)=>{let done=false;const clean=()=>{clearTimeout(timer);try{probe.pause();probe.srcObject=null;probe.remove();}catch(_){}};
                            const finish=()=>{if(done)return;done=true;clean();if(newTrack.readyState!=='live')return reject(Error('Replacement video ended before handoff'));if(oldEl.srcObject!==replacementStream)oldEl.srcObject=replacementStream;adopt(oldEl);Promise.resolve(oldEl.play()).catch(()=>{});resolve(true);};
                            const fail=err=>{if(done)return;done=true;clean();reject(err instanceof Error?err:Error('Replacement video could not play'));};
                            const timer=setTimeout(()=>fail(Error('Replacement video produced no decoded frame')),1500);
                            if(typeof probe.requestVideoFrameCallback==='function')probe.requestVideoFrameCallback(finish);else probe.addEventListener('loadeddata',finish,{once:true});Promise.resolve(probe.play()).catch(fail);});
                    }
                    // Prepare a second audio element and fade only after it is
                    // playing. The old element remains audible until then.
                    const next=document.createElement('audio'),audioStream=new MediaStream([newTrack]);next.autoplay=true;next.playsInline=true;next.srcObject=audioStream;next.volume=0;next.muted=oldEl.muted;document.body.appendChild(next);
                    const sink=oldEl.sinkId&&typeof next.setSinkId==='function'?next.setSinkId(oldEl.sinkId).catch(()=>{}):Promise.resolve();
                    return sink.then(()=>next.play()).catch(err=>{next.srcObject=null;next.remove();throw err;}).then(()=>new Promise((resolve,reject)=>{
                        const steps=8,start=Number.isFinite(oldEl.volume)?oldEl.volume:1,interval=10;let i=0;const timer=setInterval(()=>{if(newTrack.readyState!=='live'){clearInterval(timer);oldEl.volume=start;try{next.pause();next.srcObject=null;next.remove();}catch(_){}return reject(Error('Replacement audio ended before handoff'));}i++;const p=i/steps;oldEl.volume=start*(1-p);next.volume=start*p;if(i<steps)return;clearInterval(timer);adopt(next);try{oldEl.pause();oldEl.srcObject=null;oldEl.remove();}catch(_){}resolve(true);},interval);
                    }));
                },
                onTrackRemoved: function(p,source,track) {
                    // Roster may already omit origin; find its logical Track by clone.
                    for(const remote of roomParticipants) {
                        const t=remote.tracks.find(t=>t.mediaStreamTrack===track);
                        if(t){t.remove();break;}
                    }
                },
                onReady: function() {
                    app.initNegotiationState='ended';
                    app.event.dispatch('initNegotiationEnded',roomParticipants);
                },
                onRoutable: function(p) {
                    const remote=lookup(p);
                    //current mic/camera/screen state for the new member (no periodic online status in limited mode)
                    if(limitedTransport)limitedTransport.send({type:'online',content:getOnlineStatus()},p.memberId);
                    if(remote)app.event.dispatch('dataChannelOpened',{dataChannel:remote.dataTrack,participant:remote});
                },
                onScreenStarted: function(track,stream){
                    const t=new Track(track,localParticipant);t.stream=stream;t.screensharing=true;t.purpose=transceiverTypes.SCREEN_VIDEO;
                    app.mediaManager.attachTrack(t,localParticipant);
                    //screen tiles of participants are shown by localMediaControlsState.screen (sent to others in online status)
                    app.localMediaControls.updateLocalMediaDeviceState();app.signalingDispatcher.sendOnlineStatus();
                    app.event.dispatch('screensharingStarted',{participant:localParticipant,track:t});
                },
                onScreenStopped: function(track){const t=localParticipant.tracks.find(x=>x.mediaStreamTrack===track);if(t)t.remove();
                    app.localMediaControls.updateLocalMediaDeviceState();app.signalingDispatcher.sendOnlineStatus();
                    app.event.dispatch('screensharingStopped',{participant:localParticipant});},
                onScreenStatus: function(state,details){app.event.dispatch('limitedScreenStatus',{state,details});},
                onTransitions: function(snapshot){app.event.dispatch('limitedStageState',snapshot);},
                onError: function(err){console.error('Media limited:',err);app.event.dispatch('limitedError',err);}
            });
        }

        function socketEventManager() {
            socket.on('Media/webrtc/participantConnected', function (participant){
                log('socket: participantConnected', participant);
                if (!limitedTransport) socketParticipantConnected().initPeerConnection(participant);
            });
            //server checks whether this connection is still alive when the same user joins the room again
            //(from another device or after reloading the page); no answer means this connection is dead
            socket.on('Media/webrtc/presencePing', function (msg, callback){
                if(typeof callback === 'function') callback({sid: socket.id});
            });
            socket.on('Media/webrtc/limitedTopology', function(snapshot){if(Q.Media.WebRTC.LimitedTransport && limitedTransport instanceof Q.Media.WebRTC.LimitedTransport){limitedTransport.applyTopology(snapshot);if(limitedJoinPending&&limitedTransport.selfMember()){limitedJoinPending=false;app.event.dispatch('joinedToSignalingServer');if(limitedReconnectIntent){const intent=limitedReconnectIntent;limitedReconnectIntent=null;limitedTransport.restoreLocalIntent(intent,app.localMediaControls).catch(err=>app.event.dispatch('limitedError',err));}}}});
            socket.on('Media/webrtc/limitedScreenStatus', function(message){limitedTransport?.onScreenStatus?.(message);});
            socket.on('Media/webrtc/limitedData', function(message){if(Q.Media.WebRTC.LimitedTransport && limitedTransport instanceof Q.Media.WebRTC.LimitedTransport)limitedTransport.onData(message);});
            socket.on('Media/webrtc/limitedError', function(error){app.event.dispatch('limitedError',error);app.event.dispatch('connectError',error);});
            socket.on('Media/webrtc/joined', function (msg, callback){
                log('socket: Media/webrtc/joined', msg);
                localParticipant.access = msg.access;
                app.limits = msg.limits;
                if (msg.topology === 'limited') {
                    if(msg.topology==='limited'){options.showScreenSharingInSeparateScreen=true;options.onlyOneScreenSharingAllowed=false;}
                    const Transport=Q.Media.WebRTC.LimitedTransport;
                    if(!Transport) {app.event.dispatch('connectError');socket.disconnect();return;}
                    if(!limitedTransport) {
                        limitedTransport=createLimitedTransport(Transport);
                        limitedTransport.publishTracks(localParticipant.tracks.filter(t=>t.screensharing || (t.kind==='audio'?app.localMediaControls.micIsEnabled():app.localMediaControls.cameraIsEnabled())));
                    }
                } else if (options.topology === 'limited') {app.event.dispatch('connectError');socket.disconnect();return;}
                app.event.dispatch('accessUpdated');
                if(msg.topology==='limited')limitedJoinPending=true;
                else app.event.dispatch('joinedToSignalingServer');
                if(callback) callback();
            });

            socket.on('Media/webrtc/roomParticipants', function (socketParticipants) {
                if (limitedTransport) return;
                log('roomParticipants', socketParticipants);

                app.event.dispatch('roomParticipants', socketParticipants);
                var negotiationEnded = 0;
                function onNegotiatingEnd() {
                    log('socketEventManager initNegotiationEnded');
                    app.initNegotiationState = 'ended';
                    app.event.dispatch('initNegotiationEnded', roomParticipants);
                    app.event.off('signalingStageChange', onSignalingStageChange);
                }

                function onSignalingStageChange(e) {
                    log('onNegotiatingEnd: signalingStageChange', e);
                    var existingParticipant = roomParticipants.filter(function (roomParticipant) {
                        return roomParticipant.sid == e.participant.sid;
                    })[0];

                    if(existingParticipant != null && existingParticipant.signalingState.stage == 'answerSent') {
                        negotiationEnded++;
                    }
                    log('onNegotiatingEnd: signalingStageChange negotiationEnded', negotiationEnded, socketParticipants.length);

                    if(negotiationEnded == socketParticipants.length) {
                        onNegotiatingEnd();
                    }

                }

                if(socketParticipants.length != 0) {
                    app.event.on('signalingStageChange', onSignalingStageChange);
                } else {
                    onNegotiatingEnd();
                }
            });

            socket.on('Media/webrtc/participantDisconnected', function (sid){
                if (limitedTransport) return;
                log('participantDisconnected sid', sid);

                var existingParticipant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == sid;
                })[0];

                log('participantDisconnected', existingParticipant);

                if(existingParticipant != null && existingParticipant != localParticipant) {
                    if(existingParticipant.RTCPeerConnection != null) existingParticipant.RTCPeerConnection.close();
                    participantDisconnected(existingParticipant);
                }
            });

            var disconnectedAsStaleConnection = false;
            socket.on('Media/webrtc/staleConnection', function (){
                //server considered this connection dead (didn't answer presencePing in time) and is disconnecting it
                disconnectedAsStaleConnection = true;
            });

            socket.on('disconnect', function (reason){
                log('local participant disconnected', reason);
                if(limitedTransport?.requestSlot){limitedTransport.close();app.event.dispatch('limitedTransportDisconnected');}
                //socket.io client doesn't reconnect after server-side disconnect, so reconnect manually
                //(onConnect sends Media/webrtc/joined with oldSids as on regular reconnection)
                if(reason === 'io server disconnect' && disconnectedAsStaleConnection) {
                    disconnectedAsStaleConnection = false;
                    app.state = 'reconnecting';
                    socket.connect();
                }
            });

            socket.on('Media/webrtc/removed', function (){
                app.event.dispatch('removed');
            });

            socket.on('Media/webrtc/leave', function (){
                app.event.dispatch('forceLeave');
            });

            socket.on('Media/webrtc/signalling', function (message){
                if (limitedTransport) return limitedTransport.onSignal(message);
                log('signalling message: ' + message.type)
                if (message.type === 'offer') {

                    offerReceived().processOffer(message);
                }
                else if (message.type === 'answer') {
                    answerReceived(message);
                }
                else if (message.type === 'candidate') {
                    iceConfigurationReceived(message);
                }
            });

            socket.on('Media/webrtc/confirmOnlineStatus', function (message){

                if(message.type == 'request') {
                    log('confirmOnlineStatus REQUEST')

                    socket.emit('Media/webrtc/confirmOnlineStatus', {
                        'type': 'answer',
                        'targetSid': message.fromSid
                    });
                } else if (message.type == 'answer') {
                    log('GOT confirmOnlineStatus ANSWER')

                    var existingParticipant = roomParticipants.filter(function (roomParticipant) {
                        return roomParticipant.sid == message.fromSid;
                    })[0];

                    existingParticipant.latestOnlineTime = performance.now();
                }
            });

            socket.on('Media/webrtc/canISendOffer', function (message){
                if (limitedTransport) return;

                if(message.type == 'request') {
                    log('got canISendOffer REQUEST');

                    var participant = roomParticipants.filter(function (roomParticipant) {
                        return roomParticipant.sid == message.fromSid;
                    })[0];

                    /*if (participant.isNegotiating === false) {
                        log('got canISendOffer REQUEST: send reverse offer');

                        participant.shouldSendReverseOffer = true;
                        participant.negotiate();
                        participant.shouldSendReverseOffer = false;
                    } else if (participant.isNegotiating === true) {
                        log('got canISendOffer REQUEST: add offer to queue');

                        participant.shouldSendReverseOffer = true;
                    }*/

                    if (participant.isNegotiating === false) {
                        log('got canISendOffer REQUEST: yes, waiting for offer');

                        socket.emit('Media/webrtc/canISendOffer', {
                            'type': 'answer',
                            'targetSid': message.fromSid,
                            'answerValue': true
                        });
                        participant.waitingForOffer = true;
                    } else if (participant.isNegotiating === true) {
                        log('got canISendOffer REQUEST: add offer to queue');
                        socket.emit('Media/webrtc/canISendOffer', {
                            'type': 'answer',
                            'targetSid': message.fromSid,
                            'answerValue': false
                        });
                        participant.shouldSendReverseOffer = true;
                    }

                } else if (message.type == 'answer') {
                    log('got canISendOffer ANSWER',message);

                    app.event.dispatch('canISendOffer', message);
                }
            });


            
            socket.on('Media/webrtc/limitsTurnedOn', function (limitsInfo){

                log('got limitsTurnedOn', limitsInfo);
                app.limits = limitsInfo;
                app.localMediaControls.disableAudio();
                app.localMediaControls.disableVideo('all');
                app.event.dispatch('limitsTurnedOn', app.limits);
            });

            socket.on('Media/webrtc/limitsUpdated', function (limitsInfo){
                log('got limitsUpdated', limitsInfo);
                app.limits = limitsInfo;
                app.event.dispatch('limitsUpdated', app.limits);
            });
            
            socket.on('Media/webrtc/limitsTurnedOff', function (){

                log('got limitsTurnedOff');
                app.limits = null;
                app.event.dispatch('limitsTurnedOff');
            });
            
            socket.on('Media/webrtc/canITurnCameraOn', function (message){

                log('got canITurnCameraOn ANSWER', message);
                if(message?.answerValue===true&&typeof message.audioGeneration==='string')limitedAudioGeneration=message.audioGeneration;
                if(message?.answerValue===true&&typeof message.videoGeneration==='string')limitedVideoGeneration=message.videoGeneration;

                app.event.dispatch('canITurnCameraOn', message);
            });

            socket.on('Media/webrtc/canITurnMicOn', function (message){

                log('got canITurnMicOn ANSWER', message);
                if(message?.answerValue===true&&typeof message.audioGeneration==='string')limitedAudioGeneration=message.audioGeneration;
                if(message?.answerValue===true&&typeof message.videoGeneration==='string')limitedVideoGeneration=message.videoGeneration;

                app.event.dispatch('canITurnMicOn', message);
            });

            socket.on('Media/webrtc/canITurnCameraAndMicOn', function (message){

                log('got canITurnCameraAndMicOn ANSWER', message);
                if(message?.answerValue===true&&typeof message.audioGeneration==='string')limitedAudioGeneration=message.audioGeneration;
                if(message?.answerValue===true&&typeof message.videoGeneration==='string')limitedVideoGeneration=message.videoGeneration;

                app.event.dispatch('canITurnCameraAndMicOn', message);
            });

            socket.on('Media/webrtc/getLimitsInfo', function (message){

                log('got getLimitsInfo ANSWER', message);

                app.event.dispatch('getLimitsInfo', message);

            });

            socket.on('Media/webrtc/requestCamera', function (message){
                log('got requestCamera request', message, localParticipant.sid);
                var participant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == message.fromSid || roomParticipant.sid == '/webrtc#' + message.fromSid;;
                })[0];

                message.participant = participant;
                if(participant) participant.requestedToSpeak = true; //senders favor people waiting to speak (videoQuality.js)

                app.event.dispatch('cameraRequested', message);

            });

            socket.on('Media/webrtc/requestMic', function (message){
                log('got requestMic request', message, localParticipant.sid);
                var participant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == message.fromSid || roomParticipant.sid == '/webrtc#' + message.fromSid;;
                })[0];

                message.participant = participant;
                if(participant) participant.requestedToSpeak = true; //senders favor people waiting to speak (videoQuality.js)

                app.event.dispatch('micRequested', message);

            });
            socket.on('Media/webrtc/forceTurnCameraOff', function (message){
                log('got forceTurnCameraOff request');
                if(limitedTransport?.startScreen){if(message?.videoGeneration===limitedVideoGeneration)app.localMediaControls.disableVideo('camera');return;}
                app.event.dispatch('forceTurnCameraOff', message);

            });
            socket.on('Media/webrtc/forceTurnMicOff', function (message){
                log('got forceTurnMicOff request');
                if(Q.Media.WebRTC.LimitedTransport&&limitedTransport instanceof Q.Media.WebRTC.LimitedTransport&&message?.audioGeneration!==limitedAudioGeneration)return;
                app.event.dispatch('forceTurnMicOff', message);

            });
            socket.on('Media/webrtc/cancelForceTurnCameraOffTimer', function (message){
                log('got cancelForceTurnCameraOffTimer request');
                app.event.dispatch('cancelForceTurnCameraOffTimer', message);

            });
            socket.on('Media/webrtc/cancelForceTurnMicOffTimer', function (message){
                log('got cancelForceTurnMicOffTimer request');
                app.event.dispatch('cancelForceTurnMicOffTimer', message);

            });
            socket.on('Media/webrtc/cameraEnabled', function (message){
                log('got cameraEnabled', message, localParticipant.sid);
                var participant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == message.fromSid || roomParticipant.sid == '/webrtc#' + message.fromSid;
                })[0];

                if(!participant) return; 
                message.participant = participant;

                participant.localMediaControlsState.camera = true;
                participant.requestedToSpeak = false;

                app.event.dispatch('someonesCameraEnabled', message);

            });
            socket.on('Media/webrtc/cameraDisabled', function (message){
                log('got cameraDisabled', message, localParticipant.sid);
                var participant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == message.fromSid || roomParticipant.sid == '/webrtc#' + message.fromSid;
                })[0];

                if(!participant) return; 
                message.participant = participant;

                participant.localMediaControlsState.camera = false;

                app.event.dispatch('someonesCameraDisabled', message);

            });
            socket.on('Media/webrtc/micEnabled', function (message){
                log('got micEnabled', message, localParticipant.sid);
                var participant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == message.fromSid || roomParticipant.sid == '/webrtc#' + message.fromSid;
                })[0];

                if(!participant) return; 
                message.participant = participant;

                participant.localMediaControlsState.mic = true;
                participant.requestedToSpeak = false;

                app.event.dispatch('someonesMicEnabled', message);

            });
            socket.on('Media/webrtc/cameraRequestCanceled', function (message){
                log('got cameraRequestCanceled', message);
                var participant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == message.fromSid || roomParticipant.sid == '/webrtc#' + message.fromSid;
                })[0];
                if(!participant) return;
                participant.requestedToSpeak = false;
                message.participant = participant;
                app.event.dispatch('cameraRequestCanceled', message);
            });
            socket.on('Media/webrtc/micDisabled', function (message){
                log('got micDisabled', message, localParticipant.sid);
                var participant = roomParticipants.filter(function (roomParticipant) {
                    return roomParticipant.sid == message.fromSid || roomParticipant.sid == '/webrtc#' + message.fromSid;
                })[0];

                if(!participant || participant.isLocal) return; 
                message.participant = participant;

                participant.localMediaControlsState.mic = false;

                app.event.dispatch('someonesMicDisabled', message);

            });
            socket.on('Media/webrtc/recording', function (message){
                log('Media/webrtc/recording', message);
                var offer = {
                    type:'offer',
                    sdp: message.connection.localDescription.sdp,
                    info: {usesUnifiedPlan: true},
                    name: 'recording',
                    fromSid: 'recording',
                    connection: {initiatorId: message.initiatorId, connectionId: message.connection.id},
                }
                offerReceived().processOffer(offer);
            });

            var _img;
            var _canvas;
            var _outputCtx;
            socket.on('Media/webrtc/serverVideo', function (message){
                return;
                log('Media/webrtc/recording', message);

                function createCanvas() {
                    var videoCanvas = document.createElement("CANVAS");
                    videoCanvas.className = "Media_webrtc_video-stream-canvas";
                    videoCanvas.style.position = 'absolute';
                    videoCanvas.style.top = '-999999999px';
                    //videoCanvas.style.top = '0';
                    videoCanvas.style.left = '0';
                    videoCanvas.style.zIndex = '9999999999999999999';
                    videoCanvas.style.backgroundColor = 'transparent';
                    videoCanvas.width = 2000;
                    videoCanvas.height = 600;

                    _outputCtx = videoCanvas.getContext('2d');

                    _canvas = videoCanvas;
                    document.body.appendChild(_canvas);

                }
                function createFrameCanvas(data, width, height) {
                    var frameCanvas = document.createElement("CANVAS");
                    frameCanvas.className = "Media_webrtc_video-stream-canvas";
                    frameCanvas.style.position = 'absolute';
                    frameCanvas.style.top = '-999999999px';
                    //frameCanvas.style.top = '0';
                    frameCanvas.style.left = '0';
                    frameCanvas.style.zIndex = '9999999999999999999';
                    frameCanvas.width = width;
                    frameCanvas.height = height;
                    var offCtx = frameCanvas.getContext('2d');
                    var frameImageData = new ImageData(new Uint8ClampedArray(data), width, height);
                    offCtx.putImageData(frameImageData, 0, 0);
                    return frameCanvas;
                }

                function createImg() {
                    _img = document.createElement("IMG");
                    document.body.appendChild(_img);
                }

                if(_canvas == null) createCanvas();
                //_canvas.width = message.size.width;
                //_canvas.height = message.size.height;

                let frameCanvas = createFrameCanvas(message.data, message.size.width, message.size.height);
                _outputCtx.drawImage(frameCanvas, 0, 0);
                //var iData = new ImageData(new Uint8ClampedArray(message.data), message.size.width, message.size.height);
                //_outputCtx.putImageData(iData, 0, 0);
                /*if(_img == null) {
                    createImg();

                    var arrayBuffer = message.data;
                    var bytes = new Uint8Array(arrayBuffer);
                    var blob = new Blob([bytes.buffer]);

                    var image = _img;

                    var reader = new FileReader();
                    reader.onload = function (e) {
                        image.src = e.target.result;
                    };
                    reader.readAsDataURL(blob);
                }*/
                //var imageUrl = urlCreator.createObjectURL( blob );

                //_img.src = imageUrl;
            });
            Q.Media.WebRTCSocket = socket;
        }

        function setH264AsPreffered(description) {
            description = description.replace(/VP8/g, "H264");
            return description;
        }

        function removeVP8(desc) {
            var rep = (s, match, s2) => s.replace(new RegExp(match, "g"), s2);

            var sdp = desc.sdp;
            var id;
            var sdp = sdp.replace(/a=rtpmap:([0-9]{0,3}) VP8\/90000\r\n/g,
                (match, n) => (id = n, ""));
            if (parseInt(id) < 1) throw new Error("No VP8 id found");

            sdp = rep(sdp, "m=video ([0-9]+) RTP\\/SAVPF ([0-9 ]*) "+ id,
                "m=video $1 RTP\/SAVPF $2");
            sdp = rep(sdp, "m=video ([0-9]+) RTP\\/SAVPF "+ id +"([0-9 ]*)",
                "m=video $1 RTP\/SAVPF$2");
            sdp = rep(sdp, "m=video ([0-9]+) UDP\\/TLS\\/RTP\\/SAVPF ([0-9 ]*) "+ id,
                "m=video $1 UDP\/TLS\/RTP\/SAVPF $2");
            sdp = rep(sdp, "m=video ([0-9]+) UDP\\/TLS\\/RTP\\/SAVPF "+ id +"([0-9 ]*)",
                "m=video $1 UDP\/TLS\/RTP\/SAVPF$2");
            sdp = rep(sdp, "a=rtcp-fb:"+ id +" nack\r\n", "");
            sdp = rep(sdp, "a=rtcp-fb:"+ id +" nack pli\r\n", "");
            sdp = rep(sdp, "a=rtcp-fb:"+ id +" ccm fir\r\n","");
            sdp = rep(sdp,
                "a=fmtp:"+ id +" PROFILE=0;LEVEL=0;packetization-mode=0;level-asymmetry-allowed=0;max-fs=12288;max-fr=60;parameter-add=1;usedtx=0;stereo=0;useinbandfec=0;cbr=0\r\n",
                "");
            desc.sdp = sdp;

            return desc;
        }

        function socketParticipantConnected() {

            function createPeerConnection(participant, resetConnection) {
                log('createPeerConnection', participant, resetConnection)
                var config = pc_config;
                if(!participant.localInfo.usesUnifiedPlan) config.sdpSemantics = "plan-b";
                log('createPeerConnection: usesUnifiedPlan = '+ participant.localInfo.usesUnifiedPlan);

                var newPeerConnection = participant.RTCPeerConnection = new RTCPeerConnection(config);
                participant.cameraTransceiver = createNewTransceiver(participant, 'video', transceiverTypes.REGULAR_VIDEO);
                participant.micTransceiver = createNewTransceiver(participant, 'audio', transceiverTypes.MIC_AUDIO);
                participant.screenTransceiver = createNewTransceiver(participant, 'video', transceiverTypes.SCREEN_VIDEO);
                participant.screenAudioTransceiver = createNewTransceiver(participant, 'audio', transceiverTypes.SCREEN_AUDIO);
                
                function createOffer(hasPriority, resetConnection){
                    log('createOffer', resetConnection, participant.username, participant.identity, participant.sid)

                    participant.isNegotiating = true;
                    participant.currentOfferId = hasPriority;

                    if(!resetConnection) {
                        participant.signalingState.setStage('offerCreating');
                    } else {
                        participant.signalingState.setStage('initialOfferCreating');
                        publishMedia();
                    }

                    let micEnabled = app.localMediaControls.micIsEnabled();
                    let cameraEnabled = app.localMediaControls.cameraIsEnabled();
                    log('createOffer: micEnabled: ' + micEnabled + ', cameraEnabled: ' + cameraEnabled);

                    preferCodecFor(newPeerConnection, participant);
                    newPeerConnection.createOffer({ 'OfferToReceiveAudio': true, 'OfferToReceiveVideo': true })
                        .then(function(offer) {
                            offer = withAudioTweaks(offer, participant);
                            log('createOffer: offer created', hasPriority, participant.hasNewOffersInQueue, participant.currentOfferId, participant.RTCPeerConnection.signalingState, offer)

                            if(participant.signalingState.stage == 'offerReceived' && participant.signalingRole == 'impolite')  {
                                log('createOffer: offer created: cancel local offer due incoming offer');
                                return;
                            }
                            participant.signalingState.setStage('offerCreated');

                            //In the case when renegotiationneeded was triggered right after initial offer was created
                            //this cancels initial offer before signalingState will be changed to have-local-offer
                            /*if(participant.hasNewOffersInQueue !== false && hasPriority == null) {
								log('createOffer: offer created: offer was canceled by new one');
								return;
							}*/

                            //In case, when multiple renegotiationneeded events was triggered one after another,
                            //this will cancel all offers but last. It's highly unlikely that this scenario will ever happen.
                            if(participant.hasNewOffersInQueue !== false && hasPriority != null && participant.hasNewOffersInQueue > hasPriority && !resetConnection) {
                                log('createOffer: offer created: RENEGOTIATING WAS CANCELED as priority: ' + hasPriority + '/' + participant.hasNewOffersInQueue);
                                return;
                            }

                            var localDescription;
                            if(typeof cordova != 'undefined' && _isiOS) {
                                localDescription = new RTCSessionDescription(offer);
                            } else {
                                localDescription = offer;
                            }

                            //for testing only
                            //localDescription.sdp = removeNotRelayCandidates(offer.sdp);

                            /*if(_isiOS){
								localDescription.sdp = removeInactiveTracksFromSDP(localDescription.sdp);
								log('createOffer: removeInactiveTracksFromSDP', localDescription.sdp)
							}*/
                            log('createOffer: sdp', localDescription.sdp)


                            return newPeerConnection.setLocalDescription(localDescription).then(function () {
                                log('createOffer: offer created: sending', participant.hasNewOffersInQueue, participant.currentOfferId, participant.RTCPeerConnection.signalingState);
                                log('createOffer: offer created: sending localParticipant.oldSids', localParticipant.oldSids);
                                
                                participant.signalingState.setStage('offerSent');

                                sendMessage({
                                    name: localParticipant.identity,
                                    targetSid: participant.sid,
                                    oldSids: localParticipant.oldSids,
                                    type: "offer",
                                    resetConnection: resetConnection == true ? true : false,
                                    sdp: newPeerConnection.localDescription.sdp,
                                    connection: participant.connection != null ? participant.connection : null,
                                    onlineStatus: getOnlineStatus(),
                                    transceivers: participant.transceivers.map(function (t) {
                                        if(t.mid == null) { //transceiver.mid is assigned only after setLocalDescription is called
                                            t.mid = t.instance.mid;
                                        }
                                        if(!participant.transceiversMap.has(t.instance.mid)) {
                                            participant.transceiversMap.set(t.instance.mid, t);
                                        }
                                        return {
                                            type: t.type,
                                            mid: t.instance.mid
                                        }
                                    })
                                });

                                if (resetConnection) {
                                    for (let i in participant.transceivers) {
                                        rawTrackSubscribed({
                                            track: participant.transceivers[i].instance.receiver.track,
                                            transceiver: participant.transceivers[i].instance
                                        }, participant);
                                    }
                                }
                            });
                        })
                        .catch(function(error) {
                            console.error(error.name + ': ' + error.message);
                        });
                }

                function incrementOffersQueue() {
                    if(participant.currentOfferId !== false && participant.hasNewOffersInQueue == false){
                        participant.hasNewOffersInQueue = participant.currentOfferId + 1;
                    } else {
                        participant.hasNewOffersInQueue = participant.hasNewOffersInQueue !== false ? participant.hasNewOffersInQueue + 1 : 0;
                    }
                }
                participant.incrementOffersQueue = incrementOffersQueue;

                function negotiate() {
                    log('negotiate START', participant.signalingState.stage, newPeerConnection.signalingState, participant.isNegotiating, participant.hasNewOffersInQueue,  participant.currentOfferId, participant.shouldSendReverseOffer);

                    if((participant.signalingRole == 'impolite' && participant.waitingForOffer) || (participant.signalingRole == 'polite' && participant.waitingForReverseOffer)) {
                        log('negotiate CANCELING NEGOTIATION: waitingForOffer');
                        return;
                    }

                    var startNegotiating = function () {
                        log('negotiate CHEK', participant.isNegotiating && participant.signalingState.stage != 'offerCreating' && participant.signalingState.stage != 'initialOfferCreating');
                        log('negotiate CHEK2', participant.isNegotiating, participant.signalingState.stage != 'offerCreating', participant.signalingState.stage != 'initialOfferCreating');

                        if(participant.isNegotiating && (participant.signalingState.stage != 'offerCreating' || participant.signalingState.stage == 'initialOfferCreating')) {
                            log('negotiate CANCELING NEGOTIATION');

                            incrementOffersQueue();
                            return;
                        }

                        incrementOffersQueue();


                        log('negotiate CONTINUE', participant.hasNewOffersInQueue)
                        //if(newPeerConnection.connectionState == 'new' && newPeerConnection.iceConnectionState == 'new' && newPeerConnection.iceGatheringState == 'new') return;

                        createOffer(participant.hasNewOffersInQueue);
                        if(participant.shouldSendReverseOffer) participant.shouldSendReverseOffer = false;
                    }

                    //startNegotiating();

                    if(participant.signalingRole == 'impolite' && !participant.isNegotiating && participant.sid != 'recording') {

                        if((_localInfo.browserName == 'Chrome' && _localInfo.browserVersion >= 80) || _localInfo.browserName == 'Firefox') {
                            log('negotiate: browser supports rollback');
                            startNegotiating();
                        } else {
                            log('negotiate: ask permission for offer');
                            canISendOffer(participant).then(function (order) {
                                if (order === true) {
                                    startNegotiating();
                                } else {
                                    participant.hasNewOffersInQueue = false;
                                    participant.waitingForReverseOffer = true;
                                }

                            });
                        }
                        return;
                    } else {
                        startNegotiating();
                    }

                }
                participant.negotiate = negotiate;

                function publishMedia() {
                    log('createPeerConnection: publishMedia')
                    publishLocalAudio(participant);
                    publishLocalVideo(participant);
                }

                newPeerConnection.addEventListener("icecandidateerror", (event) => {
                    log('socketParticipantConnected: icecandidateerror');
                    console.error(event);
                });


                newPeerConnection.onsignalingstatechange = function (e) {
                    log('socketParticipantConnected: onsignalingstatechange = ' + newPeerConnection.signalingState, participant.signalingState.state, participant.hasNewOffersInQueue, participant.currentOfferId)


                    if(newPeerConnection.signalingState == 'stable') {

                        if(participant.signalingState.state == 'have-remote-offer' || participant.signalingState.state == 'have-local-offer') {
                            /*
							(participant.hasNewOffersInQueue !== false && participant.currentOfferId === false)
								if I have incoming offer when onnegotiationneeded event triggered
							(participant.hasNewOffersInQueue !== false && participant.currentOfferId !== false && participant.hasNewOffersInQueue > participant.currentOfferId)
								if I created offer but negotiating still was in progress when onnegotiationneeded event triggered
							*/
                            if((participant.hasNewOffersInQueue !== false && participant.currentOfferId !== false && participant.hasNewOffersInQueue > participant.currentOfferId)
                                || (participant.hasNewOffersInQueue !== false && participant.currentOfferId === false)
                            /*|| participant.shouldSendReverseOffer*/) {
                                log('socketParticipantConnected: STARTING NEW NEGOTIATION AGAIN ', participant.hasNewOffersInQueue, participant.currentOfferId)

                                participant.isNegotiating = false;
                                participant.currentOfferId = false;
                                participant.signalingState.setStage(null);

                                participant.negotiate();
                            } else {
                                participant.hasNewOffersInQueue = false;
                                participant.isNegotiating = false;
                                participant.currentOfferId = false;
                                participant.signalingState.setStage(null);
                            }
                        }

                        log('addCandidatesFromQueue: canTrickleIceCandidates = ' + newPeerConnection.canTrickleIceCandidates)

                        for(let i = participant.iceCandidatesQueue.length - 1; i >= 0 ; i--){
                            let cand = participant.iceCandidatesQueue[i].candidate
                            log('socketParticipantConnected: onsignalingstatechange: add candidates from queue ' + i)
                            if(participant.iceCandidatesQueue[i] != null) {
                                log('socketParticipantConnected: onsignalingstatechange: add candidate' + participant.iceCandidatesQueue[i].candidate.candidate)

                                newPeerConnection.addIceCandidate(participant.iceCandidatesQueue[i].candidate).catch(function(error) {
                                    console.error(error.name + ': ' + error.message, cand.candidate);
                                });
                                participant.iceCandidatesQueue[i] = null;

                                participant.iceCandidatesQueue.splice(i, 1);
                            }
                        }
                    }

                    participant.signalingState.state = newPeerConnection.signalingState;
                };

                newPeerConnection.oniceconnectionstatechange = function (e) {
                    log('socketParticipantConnected: oniceconnectionstatechange = ' + newPeerConnection.iceConnectionState)

                    if(newPeerConnection.iceConnectionState == 'connected' || newPeerConnection.iceConnectionState == 'completed') {
                        //participant.isNegotiating = false;
                    }


                };
                newPeerConnection.onconnectionstatechange = function (e) {
                    log('socketParticipantConnected: onconnectionstatechange = ' + newPeerConnection.connectionState)
                    if(newPeerConnection.iceConnectionState == 'closed') {
                        participantDisconnected(participant);
                    }
                };

                newPeerConnection.onicecandidate = function (e) {
                    gotIceCandidate(e, participant);
                };

                newPeerConnection.ondatachannel = function (evt) {
                    log('socketParticipantConnected: ondatachannel', participant);
                    participant.dataTrack = evt.channel;
                    setChannelEvents(evt.channel, participant);
                };

                if('ontrack' in newPeerConnection) {
                    newPeerConnection.ontrack = function (e) {
                        rawTrackSubscribed(e, participant);
                    };
                } else {
                    newPeerConnection.onaddstream = function (e) {
                        rawStreamSubscribed(e, participant);
                    };
                }

                newPeerConnection.onnegotiationneeded = function (e) {
                    log('socketParticipantConnected: onnegotiationneeded, negotiating = ' + participant.isNegotiating);
                    log('socketParticipantConnected: onnegotiationneeded, sdp ' + (newPeerConnection.localDescription ? newPeerConnection.localDescription.sdp : 'n/a'));

                    negotiate();
                };
 
                function createDataChannel() {
                    if(participant.dataTrack != null) participant.dataTrack.close();
                    var dataChannel = newPeerConnection.createDataChannel('mainDataChannel' + Date.now(), {reliable: false})
                    setChannelEvents(dataChannel, participant);
                    participant.dataTrack = dataChannel;
                    var sendInitialData = function(){
                        var screensharingTracks = localParticipant.tracks.filter(function(t){
                            return t.screensharing == true && t.mediaStreamTrack.enabled == true && t.mediaStreamTrack.readyState == 'live' ? true : false
                        })

                        
                        if(screensharingTracks.length != 0) {
                            let streamid = screensharingTracks[0].stream != null ? screensharingTracks[0].stream.id : null;
                            app.signalingDispatcher.sendDataTrackMessage("remoteScreensharingStarted", {streamId: streamid});
                        }
                        log('sendInitialData', screensharingTracks.length)

                        dataChannel.removeEventListener('open', sendInitialData);
                        app.event.dispatch('dataChannelOpened', {dataChannel:dataChannel, participant:participant});
                    }
                    dataChannel.addEventListener('open', sendInitialData);

                    if(participant.dataTracks == null) {
                        participant.dataTracks = [];
                    }
                    participant.dataTracks.push(dataChannel);
                }
                createDataChannel();

                participant.createDataChannel = createDataChannel;

                createOffer(9999, true);

                return newPeerConnection;
            }

            async function initPeerConnection(participantData) {
                var senderParticipant = roomParticipants.filter(function (existingParticipant) {
                    return (existingParticipant.sid == participantData.fromSid || (participantData.oldSids && participantData.oldSids.indexOf(existingParticipant.sid) != -1)) && existingParticipant.RTCPeerConnection;
                })[0];
                log('socketParticipantConnected', participantData, senderParticipant);
                log('socketParticipantConnected app.id', app.id);

                if((senderParticipant == null && senderParticipant != localParticipant) || (senderParticipant != null && senderParticipant.online == false)) {
                    log('socketParticipantConnected: newParticipant', senderParticipant == null);
                    if(!senderParticipant) {
                        var newParticipant = senderParticipant = RemoteParticipant.create({
                            sid: participantData.sid || participantData.fromSid,
                            identity: participantData.username,
                            localInfo: participantData.info,
                            access: participantData.access
                        });
                        newParticipant.iosrtc = true;
                        participantConnected(newParticipant);
                    }

                    var localRollbackSupport = (_localInfo.browserName == 'Chrome' && _localInfo.browserVersion >= 80) || _localInfo.browserName == 'Firefox';
                    var remoteRollbackSupport = (participantData.info.browserName == 'Chrome' && participantData.info.browserVersion >= 80) || participantData.info.browserName == 'Firefox';

                    if ((localRollbackSupport && remoteRollbackSupport) || (!localRollbackSupport && remoteRollbackSupport) || (!localRollbackSupport && !remoteRollbackSupport)) {
                        senderParticipant.signalingRole = 'polite';
                        //newParticipant.signalingRole = 'impolite';
                        log('socketParticipantConnected: signalingRole: polite');

                    } else {
                        senderParticipant.signalingRole = 'impolite';
                        //newParticipant.signalingRole = 'polite';
                        log('socketParticipantConnected: signalingRole: impolite');
                    }

                    createPeerConnection(senderParticipant, true);
                }

                if(participantData.oldSids && participantData.oldSids.length != 0) {
                    log('socketParticipantConnected: renew socket id', participantData.sid, participantData.fromSid, participantData.oldSids);
                    senderParticipant.sid = participantData.sid || participantData.fromSid;
                    senderParticipant.negotiate();
                }

                return senderParticipant.RTCPeerConnection;
            }

            function initFromThatSide(participant) {
                log('initFromThatSide');

                socket.emit('Media/webrtc/sendInitialOffer', {
                    targetSid: participant.sid,
                    type: "request",
                });
            }

            return {
                initPeerConnection: initPeerConnection
            }
        }

        function setChannelEvents(dataChannel, participant) {
            log('setChannelEvents', dataChannel.id);
            dataChannel.onerror = function (err) {
                console.error(err);
            };
            dataChannel.onclose = function () {
                log('dataChannel closed', dataChannel.id, participant.online, participant);
            };
            dataChannel.onmessage = function (e) {
                processDataTrackMessage(e.data, participant);
            };
            dataChannel.onopen = function (e) {
                log('dataChannel opened', participant.online, participant);

            };
        }

        function removeInactiveTracksFromSDP(sdp) {
            var activeTrack = localParticipant.tracks.filter(function(t) {
                return t.kind == 'video' && t.mediaStreamTrack.enabled == true && t.mediaStreamTrack.readyState == 'live';
            })[0];

            //if(activeTrack == null) return;

            if(activeTrack != null) var activeTrackId = activeTrack.mediaStreamTrack.id;

            function getTrackFromSDP(startLine) {
                var trackDesc = [];
                trackDesc.push(sdpLines[startLine]);
                var line;
                var endLine;
                for(line = startLine+1; line < sdpLines.length - 1; line++) {
                    if(sdpLines[line].indexOf(' label:') == -1 ) {
                        trackDesc.push(sdpLines[line]);
                    } else {
                        trackDesc.push(sdpLines[line]);
                        endLine = line;
                        break;
                    }
                }
                return {
                    startLine: startLine,
                    endLine: endLine,
                    trackDesc: trackDesc
                }
            }

            var sdpLines = (sdp).split("\n");

            var tracksKind;
            var startLineOfVideoSection;
            var tracks = [];
            for(let i = 0; i < sdpLines.length - 1; i++) {
                let line = sdpLines[i];
                if(line.indexOf('m=audio') != -1) tracksKind = 'audio';
                if(line.indexOf('m=video') != -1) {
                    tracksKind = 'video';
                    startLineOfVideoSection = i;
                }

                if(line.indexOf('ssrc-group:FID') != -1 || line.indexOf('cname:') != -1) {
                    var trackDesc = getTrackFromSDP(i);

                    trackDesc.kind = tracksKind;
                    tracks.push(trackDesc);
                    i = trackDesc.endLine;
                }
            }

            var tracksToRemove
            if(activeTrackId) {
                tracksToRemove = tracks.filter(function (t) {
                    if(t.kind == 'audio') return false;
                    for (i in t.trackDesc) {
                        if (t.trackDesc[i].indexOf(activeTrackId) != -1) return false;
                    }
                    return true;
                })
            } else {
                tracksToRemove = tracks.filter(function (t) {
                    if(t.kind == 'video')
                        return true;
                    else return false;
                });
            }

            if(tracksToRemove.length == 0) return sdp;

            if(tracks.length == tracksToRemove.length) {
                sdpLines.splice(startLineOfVideoSection, tracksToRemove[tracksToRemove.length - 1].endLine)
            } else {
                for(let r in tracksToRemove) {
                    var ttr = tracksToRemove[r];
                    for(let i = ttr.startLine; i <= ttr.endLine; i++){
                        sdpLines[i] = null;
                    }
                }

                sdpLines = sdpLines.filter(function(l) {
                    return l != null;
                }).join('\n')
            }

            return sdp;
        }

        //for testing only
        function removeNotRelayCandidates(sdp) {
            //log('removeNotRelayCandidates sdp', sdp);
            var sdpLines = (sdp).split("\n");
            //log('removeNotRelayCandidates sdpLines', sdpLines);
            for (let i = sdpLines.length - 1; i >= 0; i--) {
                let line = sdpLines[i];
                if(line.startsWith('a=candidate') && line.indexOf('relay') == -1) {
                    sdpLines.splice(i, 1);
                }
            }
            //log('removeNotRelayCandidates sdpLines2', sdpLines);

            sdp = sdpLines.filter(function(l) {
                return l != null;
            }).join('\n')

            return sdp;
        }

        function isSenderActive(transceiver) {
            const track = transceiver.sender.track;
            log('isSenderActive: transceiver', transceiver.mid, transceiver.type)
            log('isSenderActive: track', track)
            if(track) log('isSenderActive track info', track.muted, track.enabled, track.readyState)
            log('isSenderActive track info', !transceiver.stopped, transceiver.currentDirection)

            return !transceiver.stopped && (transceiver.currentDirection === "sendrecv" || transceiver.currentDirection === "sendonly") && track != null && track.readyState === "live";
        }

        function publishLocalAudio(participant, options = {}) {
            var localTracks = options.tracks;
            if(!localTracks) {
                localTracks = localParticipant.tracks;
            }
            var RTCPeerConnection = participant.RTCPeerConnection;
            log('publishLocalAudio:  micIsEnabled = ' + (localParticipant.localMediaControlsState.mic));

            //if we publish audio track in result of user action, skip checking if localMediaControlsState.mic is true as the action itself is supposed to set localMediaControlsState.mic ti ture
            //when this function was called not on user action, (e. g. when remote user joined the room), then we should prevent adding audio to peer connection if local user has mic turned off 
            if ('ontrack' in RTCPeerConnection) {
                //one track per transceiver (mic audio, screen audio). A late joiner must get both, so don't stop after the first one
                let publishedPurposes = {};
                for (let t in localTracks) {
                    if (localTracks[t].kind !== 'audio') continue;
                    let purpose = localTracks[t].purpose;
                    if (!purpose) {
                        purpose = localTracks[t].screensharing ? transceiverTypes.SCREEN_AUDIO : transceiverTypes.MIC_AUDIO;
                    }
                    if (publishedPurposes[purpose]) continue;
                    if (!options.triggeredByUserAction && !localParticipant.localMediaControlsState[purposeToLocalState[purpose]]) continue;

                    log('publishLocalAudio: add audioTrack');
                    let cancel = false;
                    for (let s = participant.transceivers.length - 1; s >= 0; s--) {
                        let transceiverInfo = participant.transceivers[s];
                        if (transceiverInfo.instance.sender.track && localTracks[t].mediaStreamTrack.id == transceiverInfo.instance.sender.track.id) {
                            cancel = true;
                            console.warn('Trying to add existing audio track to PC');
                            break;
                        }
                    }
                    if (cancel) {
                        publishedPurposes[purpose] = true;
                        continue;
                    }
                    if (localTracks[t].mediaStreamTrack.readyState == 'ended') continue;
                    let transceiverToAttach = getTransceiverByPurpose(participant, purpose);
                    /*let transceiverToAttach = getAvailableTransceiver(participant, localTracks[t].purpose);
                     if (!transceiverToAttach) {
                        transceiverToAttach = createNewTransceiver(participant, 'audio', localTracks[t].purpose);
                    } */
                    if (!transceiverToAttach) {
                        console.warn('publishLocalAudio: no transceiver for ' + purpose);
                        continue;
                    }
                    transceiverToAttach.direction = 'sendrecv';
                    if (_isiOS && typeof cordova == 'undefined') localTracks[t].mediaStreamTrack.enabled = true;
                    transceiverToAttach.sender.replaceTrack(localTracks[t].mediaStreamTrack).catch(function (e) {
                        console.error('publishLocalAudio: replaceTrack failed', e);
                    });
                    publishedPurposes[purpose] = true;
                }
            } else {
                if (localParticipant.audioStream != null) {
                    log('publishLocalAudio: add audioStream');
                    RTCPeerConnection.addStream(localParticipant.audioStream);
                } else {
                    log('publishLocalAudio: enable tracks of stream')

                    var RTCLocalStreams = participant.RTCPeerConnection.getLocalStreams();
                    for (let s in RTCLocalStreams) {
                        var audioTracks = RTCLocalStreams[s].getAudioTracks();
                        for (let v in audioTracks) {
                            audioTracks[v].enabled = true;
                        }

                    }
                }
            }


        }

        function getAvailableTransceiver(participant, purpose) {
            log('getAvailableTransceiver: START', participant.sid, purpose);
            for (let s = participant.transceivers.length - 1; s >= 0; s--) {
                let transceiverInfo = participant.transceivers[s];
                console.log('getAvailableTransceiver 0', transceiverInfo, transceiverInfo.type == purpose, transceiverInfo.type, purpose)
                if(transceiverInfo.instance.sender.track) console.log('getAvailableTransceiver 1', transceiverInfo.instance, transceiverInfo.instance.sender.track.muted, transceiverInfo.instance.sender.track.enabled, transceiverInfo.instance.sender.track.readyState)
                let transceiverIsAvailabel = isSenderActive(transceiverInfo.instance);
                if (transceiverInfo.type == purpose && transceiverIsAvailabel == false) {
                    return transceiverInfo.instance;
                }
            }
            return null;
        }

        function getTransceiverByPurpose(participant, purpose) {
            for (let s = participant.transceivers.length - 1; s >= 0; s--) {
                if (participant.transceivers[s].type == purpose ) {
                    return participant.transceivers[s].instance;
                }
            }
            return null;
        }

        function createNewTransceiver(participant, kind, purpose) {
            let transceiver = participant.RTCPeerConnection.addTransceiver(kind, { direction: 'sendrecv' });
            participant.transceivers.push({
                type: purpose,
                instance: transceiver,
                mid: null //will be assigned after setLocalDescription
            })

            return transceiver;
        }

        function publishLocalVideo(participant, options = {}) {
            let purpose = options.purpose;
            var localTracks = options.tracks;
            if(!localTracks) {
                localTracks = localParticipant.tracks;
            }
            var RTCPeerConnection = participant.RTCPeerConnection;
            log('offerReceived: publishLocalVideo: cameraIsEnabled = ' + (app.localMediaControls.cameraIsEnabled()));

            if ('ontrack' in RTCPeerConnection) {
                for (let t in localTracks) {
                    if (localTracks[t].kind !== 'video') continue;
                    console.log('localParticipant.localMediaControlsState[purposeToLocalState[options.purpose]])', localParticipant.localMediaControlsState[purposeToLocalState[localTracks[t].purpose]]);
                    if (!options.triggeredByUserAction && !localParticipant.localMediaControlsState[purposeToLocalState[localTracks[t].purpose]]) continue;

                    let trackToAdd = participant.filtersToApply.length != 0 ? localTracks[t].videoProcessors[participant.sid].processedTrack : localTracks[t]
                    var cancel = false;
                    for (let s = participant.transceivers.length - 1; s >= 0; s--) {
                        let transceiverInfo = participant.transceivers[s];
                        if (transceiverPurposes.video.includes(transceiverInfo.type) && transceiverInfo.instance.sender.track && trackToAdd.mediaStreamTrack.id == transceiverInfo.instance.sender.track.id) {
                            cancel = true;
                            console.warn('Trying to add existing video track to PC');
                            break;
                        }
                    }
                    if (cancel) continue;

                    log('offerReceived: publishLocalAudio: add videoTrack');
                    if (!purpose) {
                        purpose = localTracks[t].screensharing ? transceiverTypes.SCREEN_VIDEO : transceiverTypes.REGULAR_VIDEO;
                    }
                    if (trackToAdd.mediaStreamTrack.readyState == 'ended' || !trackToAdd.stream.active) continue;

                    let transceiverToAttach = getTransceiverByPurpose(participant, localTracks[t].purpose);
                    /* let transceiverToAttach = getAvailableTransceiver(participant, purpose);
                    if (!transceiverToAttach) {
                        log('publishLocalVideo: create new transceiver: ' + purpose);
                        transceiverToAttach = createNewTransceiver(participant, 'video', purpose);
                    } */
                    transceiverToAttach.direction = 'sendrecv';
                    transceiverToAttach.sender.replaceTrack(trackToAdd.mediaStreamTrack);

                }

            } else {
                if (localParticipant.videoStream != null) {
                    log('offerReceived: publishLocalAudio: add videoStream');
                    RTCPeerConnection.addStream(localParticipant.videoStream);
                }
            }
            //}
        }

        function addTracksToPeerConnections(tracksToAdd, options = {}) {
            //limited mode has no peer connection per participant: DirectedTransport sends local tracks along the
            //edges the server assigned (it skips tracks already published, the server's grants decide who is heard/seen)
            if(limitedTransport && tracksToAdd) limitedTransport.publishTracks(tracksToAdd);
            let funcToCall = options.type == 'audio' ? publishLocalAudio : publishLocalVideo;

            for (let p in roomParticipants) {
                if (roomParticipants[p].RTCPeerConnection && 'ontrack' in roomParticipants[p].RTCPeerConnection) {
                    if (!roomParticipants[p].isLocal && roomParticipants[p].RTCPeerConnection != null && roomParticipants[p].RTCPeerConnection.connectionState != 'closed') {
                        funcToCall(roomParticipants[p], { tracks: tracksToAdd, purpose: options.purpose, triggeredByUserAction: options.triggeredByUserAction });
                    }
                }
            }
        }

        function unpublishLocalVideo(participant, options = {}) {
            log('unpublishLocalVideo START', participant, options)
            let localTracks = options.tracks ? options.tracks : localParticipant.videoTracks();
            let nativeTracks = localTracks.map(function (t) {
                if(t.videoProcessors[participant.sid] && t.videoProcessors[participant.sid].processedTrack) return t.videoProcessors[participant.sid].processedTrack.mediaStreamTrack;
                return t.mediaStreamTrack;
            });

            if (nativeTracks.length == 0) return;
            if ('ontrack' in participant.RTCPeerConnection) {
                for (let s = participant.transceivers.length - 1; s >= 0; s--) {
                    let transceiverInfo = participant.transceivers[s];
                    if (transceiverInfo.instance.sender.track && nativeTracks.indexOf(transceiverInfo.instance.sender.track) !== -1) {
                        log('unpublishLocalVideo replaceTrack null')
                        transceiverInfo.instance.sender.replaceTrack(null);
                    }
                }
            } else {
                //for older browsers or cordova
                var activeLocalStreams = participant.RTCPeerConnection.getLocalStreams();
                if (options.tracks != null) {
                    activeLocalStreams = activeLocalStreams.filter(function (streamObj) {
                        let videoTracks = streamObj.getVideoTracks();
                        for (let t in videoTracks) {
                            if (options.tracks.map(function (e) { return e.mediaStreamTrack; }).indexOf(videoTracks[t]) != -1) return true;
                        }
                        return false;
                    });
                }
                for (let s in activeLocalStreams) {
                    log('disableVideoTracks: remove stream from PC')

                    let videoTracks = activeLocalStreams[s].getVideoTracks();
                    for (let v in videoTracks) {
                        videoTracks[v].stop();
                    }

                    participant.RTCPeerConnection.removeStream(activeLocalStreams[s]);
                }
            }
        }
        function unpublishLocalAudio(participant, options = {}) {
            if ('ontrack' in participant.RTCPeerConnection) {
                let localTracks = options.tracks ? options.tracks : localParticipant.audioTracks();
                let nativeTracks = localTracks.map(function (t) {
                    return t.mediaStreamTrack;
                });
                if(nativeTracks.length == 0) return;

                for (let s = participant.transceivers.length - 1; s >= 0; s--) {
                    let transceiverInfo = participant.transceivers[s];
                    if (transceiverInfo.instance.sender.track && nativeTracks != null && nativeTracks.indexOf(transceiverInfo.instance.sender.track) !== -1) {
                        transceiverInfo.instance.sender.replaceTrack(null);
                    }
                }
            }
        }

        function removeAudioFromPeerConnections(tracksToRemove) {
            removeTracksFromPeerConnections(tracksToRemove, 'audio');
        }

        function removeVideoFromPeerConnections(tracksToRemove) {
            removeTracksFromPeerConnections(tracksToRemove, 'video');
        }

        function removeTracksFromPeerConnections(tracksToRemove, type) {
            if(limitedTransport && tracksToRemove) limitedTransport.withdrawLocal(tracksToRemove);
            let funcToCall = type == 'audio' ? unpublishLocalAudio : unpublishLocalVideo;

            for (let p in roomParticipants) {
                log('removeAudioFromPeerConnections roomParticipants for');

                if (roomParticipants[p].RTCPeerConnection && 'ontrack' in roomParticipants[p].RTCPeerConnection) {
                    if (!roomParticipants[p].isLocal && roomParticipants[p].RTCPeerConnection != null && roomParticipants[p].RTCPeerConnection.connectionState != 'closed') {
                        funcToCall(roomParticipants[p], { tracks: tracksToRemove });
                    }
                }
            }
        }

        function offerReceived() {

            function createPeerConnection(senderParticipant) {
                var config = pc_config;
                if(!senderParticipant.localInfo.usesUnifiedPlan) config.sdpSemantics = "plan-b";
                log('config.sdpSemantics', config.sdpSemantics)

                var newPeerConnection = senderParticipant.RTCPeerConnection = new RTCPeerConnection(config);

                function createOffer(hasPriority){
                    //if (newPeerConnection._negotiating == true) return;
                    log('createOffer', senderParticipant.username, senderParticipant.identity, senderParticipant.sid)
                    senderParticipant.isNegotiating = true;
                    senderParticipant.currentOfferId = hasPriority;
                    senderParticipant.signalingState.setStage('offerCreating');

                    preferCodecFor(newPeerConnection, senderParticipant);
                    newPeerConnection.createOffer({ 'OfferToReceiveAudio': true, 'OfferToReceiveVideo': true })
                        .then(function(offer) {
                            offer = withAudioTweaks(offer, senderParticipant);
                            log('createOffer: offer created', senderParticipant.hasNewOffersInQueue, senderParticipant.currentOfferId, senderParticipant.RTCPeerConnection.signalingState, offer)
                            senderParticipant.signalingState.setStage('offerCreated');

                            //In case, when multiple renegotiationneeded events was triggered one after another,
                            //this will cancel all offers but last. It's highly unlikely that this scenario will ever happen.
                            if(senderParticipant.hasNewOffersInQueue !== false && hasPriority != null && senderParticipant.hasNewOffersInQueue > hasPriority) {
                                log('createOffer: offer created: RENEGOTIATING WAS CANCELED as priority: ' + hasPriority + '/' + senderParticipant.hasNewOffersInQueue);
                                return;
                            }

                            var localDescription;
                            if(typeof cordova != 'undefined' && _isiOS) {
                                localDescription = new RTCSessionDescription(offer);
                            } else {
                                localDescription = offer;
                            }

                            /*if(_isiOS){
								localDescription.sdp = removeInactiveTracksFromSDP(localDescription.sdp);
								log('createOffer: removeInactiveTracksFromSDP', localDescription.sdp)
							}*/
                            log('createOffer: sdp', localDescription.sdp)


                            return newPeerConnection.setLocalDescription(localDescription).then(function () {
                                log('createOffer: offer created: sending', senderParticipant.hasNewOffersInQueue, senderParticipant.currentOfferId, senderParticipant.RTCPeerConnection.signalingState);
                                senderParticipant.signalingState.setStage('offerSent');

                                sendMessage({
                                    name: localParticipant.identity,
                                    targetSid: senderParticipant.sid,
                                    oldSids:localParticipant.oldSids, 
                                    type: "offer",
                                    onlineStatus: getOnlineStatus(),
                                    sdp: senderParticipant.RTCPeerConnection.localDescription.sdp,
                                    connection: senderParticipant.connection != null ? senderParticipant.connection : null
                                });
                            });
                        })
                        .catch(function(error) {
                            console.error(error.name + ': ' + error.message);
                        });
                }

                function incrementOffersQueue() {
                    if(senderParticipant.currentOfferId !== false && senderParticipant.hasNewOffersInQueue == false){
                        senderParticipant.hasNewOffersInQueue = senderParticipant.currentOfferId + 1;
                    } else {
                        senderParticipant.hasNewOffersInQueue = senderParticipant.hasNewOffersInQueue !== false ? senderParticipant.hasNewOffersInQueue + 1 : 0;
                    }
                }
                senderParticipant.incrementOffersQueue = incrementOffersQueue;

                function negotiate() {
                    log('negotiate START', senderParticipant.signalingRole , newPeerConnection.signalingState, senderParticipant.isNegotiating, senderParticipant.hasNewOffersInQueue,  senderParticipant.currentOfferId, senderParticipant.shouldSendReverseOffer);

                    //anti glare experiment
                    if((senderParticipant.signalingRole == 'impolite' && senderParticipant.waitingForOffer) || (senderParticipant.signalingRole == 'polite' && senderParticipant.waitingForReverseOffer)) {
                        log('negotiate CANCELING NEGOTIATION: waitingForOffer');
                        return;
                    }

                    var startNegotiating = function () {
                        if(senderParticipant.isNegotiating && senderParticipant.signalingState.stage != 'offerCreating') {
                            log('negotiate CANCELING NEGOTIATION');

                            incrementOffersQueue();
                            return;
                        }

                        incrementOffersQueue();


                        log('negotiate CONTINUE', senderParticipant.hasNewOffersInQueue)
                        //if(newPeerConnection.connectionState == 'new' && newPeerConnection.iceConnectionState == 'new' && newPeerConnection.iceGatheringState == 'new') return;

                        createOffer(senderParticipant.hasNewOffersInQueue);
                        if(senderParticipant.shouldSendReverseOffer) senderParticipant.shouldSendReverseOffer = false;
                    }

                    //startNegotiating();

                    if(senderParticipant.signalingRole == 'impolite' && !senderParticipant.isNegotiating && senderParticipant.sid != 'recording') {

                        if((_localInfo.browserName == 'Chrome' && _localInfo.browserVersion >= 80) || _localInfo.browserName == 'Firefox') {
                            log('negotiate: browser supports rollback');
                            startNegotiating();
                        } else {
                            log('negotiate: ask permission for offer');
                            canISendOffer(senderParticipant).then(function (order) {
                                if (order === true) {
                                    startNegotiating();
                                } else {
                                    senderParticipant.hasNewOffersInQueue = false;
                                    senderParticipant.waitingForReverseOffer = true;
                                }

                            });
                        }
                        return;
                    } else {
                        startNegotiating();
                    }
                }

                if('ontrack' in newPeerConnection) {
                    newPeerConnection.ontrack = function (e) {
                        rawTrackSubscribed(e, senderParticipant);
                    };
                } else {
                    newPeerConnection.onaddstream = function (e) {
                        rawStreamSubscribed(e, senderParticipant);
                    };
                }

                newPeerConnection.ondatachannel = function (evt) {
                    log('offerReceived: ondatachannel', senderParticipant);
                    senderParticipant.dataTrack = evt.channel;
                    setChannelEvents(evt.channel, senderParticipant);
                };

                newPeerConnection.onsignalingstatechange = function (e) {
                    log('offerReceived: onsignalingstatechange: ' + newPeerConnection.signalingState, e);

                    if(newPeerConnection.signalingState == 'stable') {
                        if(senderParticipant.signalingState.state == 'have-remote-offer' || senderParticipant.signalingState.state == 'have-local-offer') {
                            if((senderParticipant.hasNewOffersInQueue !== false && senderParticipant.currentOfferId !== false && senderParticipant.hasNewOffersInQueue > senderParticipant.currentOfferId)
                                || (senderParticipant.hasNewOffersInQueue !== false && senderParticipant.currentOfferId === false)
                            /*|| senderParticipant.shouldSendReverseOffer*/) {
                                log('offerReceived: answer sent: STARTING NEW NEGOTIATION AGAIN ', senderParticipant.hasNewOffersInQueue, senderParticipant.currentOfferId)

                                senderParticipant.isNegotiating = false;
                                senderParticipant.currentOfferId = false;
                                senderParticipant.signalingState.setStage(null);
                                senderParticipant.negotiate();
                            } else {
                                senderParticipant.hasNewOffersInQueue = false;
                                senderParticipant.isNegotiating = false;
                                senderParticipant.currentOfferId = false;
                                senderParticipant.signalingState.setStage(null);
                            }
                        }

                        for(let i = senderParticipant.iceCandidatesQueue.length - 1; i >= 0 ; i--){
                            if(senderParticipant.iceCandidatesQueue[i] != null) {
                                newPeerConnection.addIceCandidate(senderParticipant.iceCandidatesQueue[i].candidate);
                                senderParticipant.iceCandidatesQueue[i] = null;


                                senderParticipant.iceCandidatesQueue.splice(i, 1);
                            }
                        }
                    }

                    senderParticipant.signalingState.state = newPeerConnection.signalingState;

                };

                newPeerConnection.onconnectionstatechange = function (e) {
                    log('offerReceived: onconnectionstatechange: ' + newPeerConnection.connectionState);

                    if(newPeerConnection.connectionState == 'connected') {
                        //senderParticipant.isNegotiating = false;
                    }
                    if(newPeerConnection.iceConnectionState == 'closed') {
                        participantDisconnected(senderParticipant);
                    }

                };

                newPeerConnection.onicecandidate = function (e) {
                    gotIceCandidate(e, senderParticipant);
                };

                senderParticipant.negotiate = negotiate;

                newPeerConnection.onnegotiationneeded = function (e) {
                    log('offerReceived: onnegotiationneeded, isNegotiating = ' + senderParticipant.isNegotiating);
                    log('offerReceived: onnegotiationneeded, current sdp ' + (newPeerConnection.localDescription ? newPeerConnection.localDescription.sdp : 'n/a'))
                    negotiate();
                };

                return newPeerConnection;

            }

            function creteEmptyVideoTrack(width, height) {
                if(typeof width == 'undefined') width = 640;
                if(typeof height == 'undefined') height = 480;

                let canvas = Object.assign(document.createElement("canvas"), {width, height});
                canvas.getContext('2d').fillRect(0, 0, width, height);
                let stream = canvas.captureStream();
                return Object.assign(stream.getVideoTracks()[0], {enabled: false});


            }
            function creteEmptyAudioTrack(width, height) {
                if(typeof width == 'undefined') width = 640;
                if(typeof height == 'undefined') height = 480;

                let canvas = Object.assign(document.createElement("canvas"), {width, height});
                canvas.getContext('2d').fillRect(0, 0, width, height);
                let stream = canvas.captureStream();
                return Object.assign(stream.getVideoTracks()[0], {enabled: false});

            }

            async function processOffer(message) {
                log('offerReceived app.id', app.id);
                log('offerReceived fromSid', message.fromSid);
                log('offerReceived resetConnection', message.resetConnection);
                log('offerReceived ' + message.sdp);
                log('offerReceived message', message);

                var senderParticipant = roomParticipants.filter(function (existingParticipant) {
                    log('offerReceived senderParticipant', existingParticipant.sid);

                    return (existingParticipant.sid == message.fromSid || (message.oldSids && message.oldSids.indexOf(existingParticipant.sid) != -1)) && existingParticipant.RTCPeerConnection;
                })[0];
                log('offerReceived senderParticipant', senderParticipant);
                if(senderParticipant) log('offerReceived senderParticipant status', senderParticipant.isNegotiating,  message.resetConnection);

                /*if(senderParticipant == null && (_localInfo.browserName == 'Chrome' || _localInfo.browserName == 'Safari') && message.info.browserName == 'Firefox') {
                    log('offerReceived reset as socketParticipantConnected');

                    socketParticipantConnected().initPeerConnection(message);
                    return;
                }*/

                log('offerReceived: signalingRole: senderParticipant.signalingRole = ' + (senderParticipant != null ? senderParticipant.signalingRole : 'null'));

                //TODO: add chrome > 80 and firefox exceptions
                if(senderParticipant && senderParticipant.isNegotiating && senderParticipant.signalingRole == 'polite' && !message.resetConnection) {
                    log('offerReceived: ignore offer from polite participant');

                    if(senderParticipant.signalingState.stage == 'offerSent' || senderParticipant.signalingState.stage == 'answerReceived') {
                        log('offerReceived: ignore, but create new offer on stable signaling state');

                        senderParticipant.incrementOffersQueue();
                    }
                    return;
                } else if (senderParticipant && senderParticipant.signalingRole == 'impolite' && senderParticipant.isNegotiating && !message.resetConnection){
                    log('offerReceived: rollback to stable state');

                    if((_localInfo.browserName == 'Chrome' && _localInfo.browserVersion >= 80) || _localInfo.browserName == 'Firefox') {
                        senderParticipant.RTCPeerConnection.setLocalDescription({type: "rollback"});
                    }
                }

                if(senderParticipant == null && senderParticipant != localParticipant) {
                    log('offerReceived participantConnected', senderParticipant);
                    senderParticipant = RemoteParticipant.create({
                        sid: message.fromSid,
                        identity: message.name,
                        localInfo: message.info,
                        access: message.access,
                        connection: message.connection != null ? message.connection : null
                    });
                    participantConnected(senderParticipant);
                } else if(senderParticipant != null && /*senderParticipant.online == false &&*/ message.resetConnection == true) {
                    log('offerReceived participantConnected: reset connection', senderParticipant);
                    if(senderParticipant.RTCPeerConnection != null) {
                        senderParticipant.RTCPeerConnection.close();
                    }
                    /*senderParticipant.remove();
                    senderParticipant = new RemoteParticipant();
                    senderParticipant.sid = message.fromSid;
                    senderParticipant.identity = message.name;
                    senderParticipant.localInfo = message.info;
                    senderParticipant.access = message.access;
                    senderParticipant.connection = message.connection != null ? message.connection : null;
                    participantConnected(senderParticipant);*/
                }

                if(message.oldSids && message.oldSids.length != 0) {
                    log('offerReceived renew socket id', message.fromSid, message.oldSids);
                    senderParticipant.sid = message.fromSid
                }

                senderParticipant.isNegotiating = true;
                senderParticipant.waitingForReverseOffer = false;
                senderParticipant.waitingForOffer = false;
                senderParticipant.signalingState.setStage('offerReceived');
                if(message.onlineStatus) {
                    updateOnlineStatus(senderParticipant, message.onlineStatus);
                }
                //senderParticipant.currentOfferId = senderParticipant.hasNewOffersInQueue !== false ? senderParticipant.hasNewOffersInQueue + 1 : 0;

                var description;
                if(typeof cordova != 'undefined' && _isiOS) {
                    description = new RTCSessionDescription({type: message.type, sdp:message.sdp});
                } else {
                    description =  {type: message.type, sdp:message.sdp};
                }


                var pcNotEstablished = senderParticipant.RTCPeerConnection == null;
                if(pcNotEstablished || senderParticipant.RTCPeerConnection.connectionState =='closed' ||  message.resetConnection == true) {
                    log('offerReceived: createPeerConnection');
                    var localRollbackSupport = (_localInfo.browserName == 'Chrome' && _localInfo.browserVersion >= 80) || _localInfo.browserName == 'Firefox';
                    var remoteRollbackSupport = (message.info.browserName == 'Chrome' && message.info.browserVersion >= 80) || message.info.browserName == 'Firefox';

                    if((localRollbackSupport && remoteRollbackSupport) || (localRollbackSupport && !remoteRollbackSupport) || (!localRollbackSupport && !remoteRollbackSupport)) {

                        senderParticipant.signalingRole = 'impolite';
                        log('offerReceived: createPeerConnection: set role1 = ' + senderParticipant.signalingRole);

                        //senderParticipant.signalingRole = 'polite';

                    } else {
                        senderParticipant.signalingRole = 'polite';
                        log('offerReceived: createPeerConnection: set role2 = ' + senderParticipant.signalingRole);
                        //senderParticipant.signalingRole = 'impolite';
                    }

                    senderParticipant.connection = message.connection != null ? message.connection : null;
                    createPeerConnection(senderParticipant);

                    if(message.transceivers) {
                        for(let i in message.transceivers) {
                            let exist = false;
                            for(let t in senderParticipant.transceivers) {
                                if(senderParticipant.transceivers[t].mid == message.transceivers[i]) {
                                    exist = true;
                                    break;
                                }
                            }
                            if(exist) {
                                continue;
                            }

                            senderParticipant.transceivers.push(message.transceivers[i]);
                            senderParticipant.transceiversMap.set(message.transceivers[i].mid, message.transceivers[i]);
                        }
                    }

                }

                senderParticipant.RTCPeerConnection.setRemoteDescription(description).then(function () {
                    let transceivers = senderParticipant.RTCPeerConnection.getTransceivers();

                    for(let t in senderParticipant.transceivers) {
                        if(senderParticipant.transceivers[t].instance) continue;
                        const transceiverInstance = transceivers.find(r => r.mid === senderParticipant.transceivers[t].mid);
                        if(transceiverInstance) {
                            senderParticipant.transceivers[t].instance = transceiverInstance;

                            if(senderParticipant.transceivers[t].type == transceiverTypes.REGULAR_VIDEO) {
                                senderParticipant.cameraTransceiver = transceiverInstance;
                            } else if(senderParticipant.transceivers[t].type == transceiverTypes.MIC_AUDIO) {
                                senderParticipant.micTransceiver = transceiverInstance;
                            } else if(senderParticipant.transceivers[t].type == transceiverTypes.SCREEN_VIDEO) {
                                senderParticipant.screenTransceiver = transceiverInstance;
                                senderParticipant.screenTransceivers.push(transceiverInstance);
                            } else if(senderParticipant.transceivers[t].type == transceiverTypes.SCREEN_AUDIO) {
                                senderParticipant.screenAudioTransceiver = transceiverInstance;
                                senderParticipant.screenTransceivers.push(transceiverInstance);
                            }
                        }
                    }

                    senderParticipant.signalingState.setStage('offerApplied');
                    if(pcNotEstablished || senderParticipant.RTCPeerConnection.connectionState =='closed' ||  message.resetConnection == true) {
                        publishLocalVideo(senderParticipant);
                        publishLocalAudio(senderParticipant);
                    }
                    preferCodecFor(senderParticipant.RTCPeerConnection, senderParticipant);
                    senderParticipant.RTCPeerConnection.createAnswer()
                        .then(function(answer) {
                            answer = withAudioTweaks(answer, senderParticipant);
                            log('offerReceived: answer created ' + answer.sdp);
                            senderParticipant.signalingState.setStage('answerCreated');

                            //for testing only
                            //answer.sdp = removeNotRelayCandidates(answer.sdp);

                            if(_isiOS){
                                //answer.sdp = removeInactiveTracksFromSDP(answer.sdp);
                            }

                            return senderParticipant.RTCPeerConnection.setLocalDescription(answer).then(function () {
                                log('offerReceived: answer created: sending', answer);
                                senderParticipant.signalingState.setStage('answerSent');

                                sendMessage({
                                    name: localParticipant.identity,
                                    targetSid: message.fromSid,
                                    type: "answer",
                                    onlineStatus: getOnlineStatus(),
                                    sdp: senderParticipant.RTCPeerConnection.localDescription,
                                    connection: message.connection != null ? message.connection : null
                                });
                            });
                        })
                        .catch(function(error) {
                            console.error(error.name + ': ' + error.message);
                        });
                });
            }

            return {
                processOffer: processOffer
            }
        }

        function answerReceived(message) {
            log('answerReceived', message);
            log('answerReceived: sdp: \n' + message.sdp.sdp);
            var senderParticipant = roomParticipants.filter(function (localParticipant) {
                return localParticipant.sid == message.fromSid;
            })[0];
            log('answerReceived senderParticipant', senderParticipant);

            senderParticipant.identity = message.name;
            senderParticipant.signalingState.setStage('answerReceived');

            if (message.onlineStatus) {
                updateOnlineStatus(senderParticipant, message.onlineStatus);
            }

            log('answerReceived from participant', senderParticipant.username, senderParticipant.identity, senderParticipant.sid);

            var description;
            if(typeof cordova != 'undefined' && _isiOS) {
                description = new RTCSessionDescription(message.sdp);
            } else {
                description = message.sdp;
            }

            var offersInQueueBeforeAnswerApplied = senderParticipant.hasNewOffersInQueue;
            var peerConnection = senderParticipant.RTCPeerConnection;

            peerConnection.setRemoteDescription(description).then(function () {
                log('answerReceived setRemoteDescription ', peerConnection.signalingState, senderParticipant.hasNewOffersInQueue, senderParticipant.currentOfferId)
                if(offersInQueueBeforeAnswerApplied != senderParticipant.hasNewOffersInQueue) return;
                /*if((senderParticipant.hasNewOffersInQueue !== false && senderParticipant.currentOfferId !== false && senderParticipant.hasNewOffersInQueue > senderParticipant.currentOfferId)
                    || (senderParticipant.hasNewOffersInQueue !== false && senderParticipant.currentOfferId === false)
                    /!*|| senderParticipant.shouldSendReverseOffer*!/) {
                    log('answerReceived STARTING NEW NEGOTIATION AGAIN ', senderParticipant.hasNewOffersInQueue, senderParticipant.currentOfferId)

                    senderParticipant.isNegotiating = false;
                    senderParticipant.currentOfferId = false;
                    senderParticipant.signalingState.setStage(null);
                    senderParticipant.negotiate();
                } else {
                    senderParticipant.hasNewOffersInQueue = false;
                    senderParticipant.isNegotiating = false;
                    senderParticipant.currentOfferId = false;
                    senderParticipant.signalingState.setStage(null);
                }*/
            });
        }

        function canISendOffer(participant) {
            log('canISendOffer');
            /*socket.emit('Media/webrtc/reverseOfferRequest', {
                targetSid: participant.sid,
                type: "request",
            }, function(response) {
                if (response.error) {
                    console.error(response.error);
                } else {
                    log('reverse offer request sent');
                    participant.waitingForReverseOffer = true;
                }
            });*/
            return new Promise((resolve, reject) => {

                if (!socket) {
                    reject('No socket connection.');
                } else {
                    socket.emit('Media/webrtc/canISendOffer', {
                        targetSid: participant.sid,
                        type: "request",
                    });
                    log('canISendOffer sent')

                    var reseivedAnswer = function (e) {
                        log('canISendOffer reseivedAnswer', e)
                        var fromParticipant = roomParticipants.filter(function (roomParticipant) {
                            return roomParticipant.sid == e.fromSid;
                        })[0];

                        if(fromParticipant == null || participant != fromParticipant) return;

                        if(e.answerValue === true) {
                            resolve(true);
                        } else {
                            resolve(false);
                        }

                        app.event.off('canISendOffer', reseivedAnswer);
                    }
                    app.event.on('canISendOffer', reseivedAnswer);
                }

            });

        }

        function iceConfigurationReceived(message) {
            log('iceConfigurationReceived: ' + JSON.stringify(message));
            log('iceConfigurationReceived: roomParticipants', roomParticipants);
            var senderParticipant = roomParticipants.filter(function (localParticipant) {
                return localParticipant.sid == message.fromSid;
            })[0];

            if(senderParticipant == null) return;

            //peer connection may not exist yet (e.g. right after participant was created): then candidate is queued
            let peerConnection = senderParticipant.RTCPeerConnection;
            //candidate is needed in both branches (added now or queued)
            let candidate = new RTCIceCandidate({
                candidate: message.candidate,
                sdpMLineIndex: message.label,
                sdpMid: message.sdpMid
            });
            //if(message.purpose == 'forReceivingMedia' && typeof cordova != 'undefined') return;
            log('iceConfigurationReceived: signalingState = ' + peerConnection?.signalingState)
            log('iceConfigurationReceived: isNegotiating = ' + senderParticipant.isNegotiating)
            log('iceConfigurationReceived: canTrickleIceCandidates = ' + peerConnection?.canTrickleIceCandidates)

            if (peerConnection && peerConnection.remoteDescription != null && peerConnection.signalingState == 'stable') {
                peerConnection.addIceCandidate(candidate)
                    .catch(function (e) {
                        console.error(e.name + ': ' + e.message);
                    });
            } else {
                log('iceConfigurationReceived: add to queue')

                senderParticipant.iceCandidatesQueue.push({
                    candidate: candidate
                });
            }


        }

        function socketRoomJoined(streams) {
            log('socketRoomJoined', streams);
            app.state = 'connected';

            log('socketRoomJoined: app', app);
            app.signalingDispatcher.socketEventManager();
            initPeriodicOnlineStatusSync();
            checkOnlineStatus();
            startVideoQuality();
            log('joined', {username:localParticipant.identity, sid:socket.id, room:options.roomName})

            app.event.on('joinedToSignalingServer', onConnectToSignaling)

            socket.emit('Media/webrtc/joined', {
                username:localParticipant.identity,
                topology: options.topology, limitedProtocol: options.useCordovaPlugins || !Q.Media.WebRTC.LimitedTransport ? 0 : 5,
                sid:socket.id,
                room:options.roomName,
                roomStartTime: options.roomStartTime,
                roomPublisher: options.roomPublisher,
                isiOS: _isiOS,
                info: _localInfo,
                presencePing: true //this client answers Media/webrtc/presencePing
            }, function (data) {
                log('Media/webrtc/joined CB', data)
            });


            function onConnectToSignaling() {
                if(app.limits && (app.limits.video || app.limits.audio)) {

                    var videoTracks = [];
                    var audioTracks = [];
    
                    for (let s in streams) {
                        if(streams[s] == null) continue;
                        var localTracks = streams[s].getTracks();
    
                        for (let i in localTracks) {
                            if(!options.startWith[localTracks[i].kind]) {
                                log('socketRoomJoined skip track of kind ' + localTracks[i].kind);
                                //localParticipant.notForUsingTracks.push(localTracks[i]);

                                options.notForUsingTracks.push(localTracks[i]);
                                continue;
                            }
                            var trackToAttach = new Track(localTracks[i], localParticipant);
                            trackToAttach.isLocal = true;
                            trackToAttach.stream = streams[s];
                            trackToAttach.screensharing = (localTracks[i].contentHint == 'detail' || localTracks[i][Symbol.for('webrtcTrackType')] == 'screen') ? true : false;
    
                            if(localTracks[i].kind == 'audio') {
                                audioTracks.push(trackToAttach);
                            } else {
                                videoTracks.push(trackToAttach);
                            }
    
                            //app.mediaManager.attachTrack(trackToAttach, localParticipant);
    
                        }
                    }
                    log('socketRoomJoined  audioTracks ' + audioTracks.length);
                    log('socketRoomJoined  videoTracks ' + videoTracks.length);
    
                    if(audioTracks.length != 0) {
                        app.localMediaControls.canITurnMicOn().then(function(result) {
                            if(result.answer != true) return;
                            log('socketRoomJoined  canITurnMicOn');
    
                            for(let a in audioTracks) {
                                app.mediaManager.attachTrack(audioTracks[a], localParticipant);
                            }
                            app.localMediaControls.enableAudioTracks();
    
                            app.localMediaControls.loadDevicesList();
                        });
                    }
    
                    if(videoTracks.length != 0) {
                        app.localMediaControls.canITurnCameraOn().then(function(result) {
                            if(result.answer != true) return;
    
                            for(let v in videoTracks) {
                                app.mediaManager.attachTrack(videoTracks[v], localParticipant);
                            }
                            app.localMediaControls.enableVideoTracks();
    
                            app.localMediaControls.loadDevicesList();
                        });
                    }
    
                } else {
                    for (let s in streams) {
                        if(streams[s] == null) continue;
                        log('streams[s]', s, streams, streams[s])
                        var localTracks = streams[s].getTracks();
    
                        for (let i in localTracks) {
                            if(!options.startWith[localTracks[i].kind]) {
                                log('socketRoomJoined skip track of kind ' + localTracks[i].kind);
                                //localParticipant.notForUsingTracks.push(localTracks[i]);
                                continue;
                            }
                            var trackToAttach = new Track(localTracks[i], localParticipant);
                            trackToAttach.stream = streams[s];
                            trackToAttach.screensharing = (localTracks[i].contentHint == 'detail' || localTracks[i][Symbol.for('webrtcTrackType')] == 'screen') ? true : false;
                            trackToAttach.purpose = localTracks[i].kind == 'audio' ? transceiverTypes.MIC_AUDIO : transceiverTypes.REGULAR_VIDEO;

                            app.mediaManager.attachTrack(trackToAttach, localParticipant);
    
                        }
    
                        var videoTracks = streams[s].getVideoTracks();
                        var audioTracks = streams[s].getAudioTracks();
                        log('socketRoomJoined videoTracks ' + videoTracks.length);
                        log('socketRoomJoined audioTracks ' + audioTracks.length);
                        //if (videoTracks.length != 0 && audioTracks.length == 0) localParticipant.videoStream = streams[s];
                        //if (audioTracks.length != 0 && videoTracks.length == 0) localParticipant.audioStream = streams[s];
                    }
    
                    if(options.startWith.video === true) {
                        app.localMediaControls.enableVideoTracks({ triggeredByUserAction: true });
                    }
                    if(options.startWith.audio === true) {
                        app.localMediaControls.enableAudioTracks({ triggeredByUserAction: true });
                    }
                    app.localMediaControls.loadDevicesList();
                }
                app.event.off('joinedToSignalingServer', onConnectToSignaling)
            }
            
        }

        async function isReceivingMedia(transceiver, windowMs = 1000) {
            const before = [...(await transceiver.instance.receiver.getStats()).values()]
                .find(r => r.type === 'inbound-rtp');
            if (!before) return false;

            await new Promise(resolve => setTimeout(resolve, windowMs));

            const after = [...(await transceiver.instance.receiver.getStats()).values()]
                .find(r => r.type === 'inbound-rtp');
            if (!after) return false;

            //log('isReceivingMedia (' + transceiver.type + ') packets', after.packetsReceived, before.packetsReceived)
            //log('isReceivingMedia (' + transceiver.type + ') bytes', after.bytesReceived, before.bytesReceived)
            //log('isReceivingMedia (' + transceiver.type + ') header bytes', after.headerBytesReceived, before.headerBytesReceived)
            return after.bytesReceived > before.bytesReceived;
        }

        return {
            processDataTrackMessage: processDataTrackMessage,
            sendDataTrackMessage: sendDataTrackMessage,
            sendDataTrackMessageTo: sendDataTrackMessageTo,
            socketRoomJoined: socketRoomJoined,
            socketEventManager: socketEventManager,
            sendOnlineStatus: sendOnlineStatus,
            initPeriodicOnlineStatusSync: initPeriodicOnlineStatusSync,
            offerReceived: offerReceived,
            answerReceived: answerReceived,
            iceConfigurationReceived: iceConfigurationReceived,
            socketParticipantConnected: socketParticipantConnected,
            participantConnected: participantConnected,
            participantDisconnected: participantDisconnected,
            rawTrackSubscribed: rawTrackSubscribed, 
            publishLocalVideo: publishLocalVideo,
            publishLocalAudio: publishLocalAudio,
            unpublishLocalVideo: unpublishLocalVideo,
            unpublishLocalAudio: unpublishLocalAudio,
            removeAudioFromPeerConnections: removeAudioFromPeerConnections,
            removeVideoFromPeerConnections: removeVideoFromPeerConnections,
            removeTracksFromPeerConnections: removeTracksFromPeerConnections,
            addTracksToPeerConnections: addTracksToPeerConnections,
            isReceivingMedia: isReceivingMedia
        }
    }())

    /**
     * Puts the codec both sides should prefer first on the video transceivers (VideoQuality.pairCodec).
     * Call before createOffer and createAnswer. The server's recorder keeps the browser's default order.
     * @method preferCodecFor
     * @param {RTCPeerConnection} pc
     * @param {Object} participant the other side
     */
    function preferCodecFor(pc, participant) {
        var VideoQuality = Q.Media.WebRTC.VideoQuality;
        if(!VideoQuality || (options.videoQuality && options.videoQuality.disable)) return;
        if(!participant || participant.sid == 'recording') return;
        VideoQuality.preferCodec(pc, VideoQuality.pairCodec(_localInfo, participant.localInfo, options.videoQuality));
    }

    /**
     * Returns a local description with Opus DTX turned on, so the other side sends almost nothing
     * while its microphone is silent. Call between createOffer/createAnswer and setLocalDescription.
     * @method withAudioTweaks
     * @param {Object} description
     * @param {Object} participant the other side
     * @return {Object}
     */
    function withAudioTweaks(description, participant) {
        var VideoQuality = Q.Media.WebRTC.VideoQuality;
        var vq = options.videoQuality || {};
        if(!VideoQuality || vq.disable || vq.disableAudioDtx || !description || !description.sdp) return description;
        if(participant && participant.sid == 'recording') return description;
        return {type: description.type, sdp: VideoQuality.withOpusDtx(description.sdp)};
    }

    /**
     * Adds the ideal capture size (1280x720 by default) to camera constraints. Without an ideal,
     * browsers open cameras at 640x480. Senders then scale each copy down per receiver
     * (videoQuality.js), so a larger capture only costs bandwidth where a receiver shows it large.
     * When per-receiver scaling is unavailable or disabled, constraints are returned unchanged.
     * @method cameraConstraints
     * @param {Object|Boolean} constraints
     * @return {Object|Boolean}
     */
    function cameraConstraints(constraints) {
        var VideoQuality = Q.Media.WebRTC.VideoQuality;
        if(!VideoQuality || (options.videoQuality && options.videoQuality.disable)) return constraints;
        return VideoQuality.cameraConstraints(constraints, options.videoQuality);
    }
    app.cameraConstraints = cameraConstraints;

    app.localMediaControls = (function () {
        var cameraIsDisabled = options.startWith.video === true ? false : true;
        var micIsDisabled = options.startWith.audio === true ? false : true;
        log('micIsDisabled', micIsDisabled, options.startWith.audio);
        log('cameraIsDisabled', cameraIsDisabled, options.startWith.video);

        var screensharingIsDisabled = true;
        var speakerIsDisabled = false;
        var currentAudioOutputMode = 'speaker';

        var audioInputDevices = [];
        var audioOutputDevices = [];
        var videoInputDevices = [];
        var currentCameraDevice;
        var currentAudioInputDevice;
        var currentAudioOutputDevice;
        var defaultAudioOutputDevice;
        var frontCameraDevice;
        var frontCameraDeviceName;

        function loadDevicesList(mediaDevicesList, reload) {
            log('loadDevicesList');
            videoInputDevices = [];
            audioInputDevices = [];
            audioOutputDevices = [];
            
            let audioInputGroupIds = [];
            let audioOutputGroupIds = {};
            if(mediaDevicesList != null && typeof reload == 'undefined') {

                var i, device;
                for (i = 0; device = mediaDevicesList[i]; i++) {
                    log('loadDevicesList: ' + device.kind);
                    log('loadDevicesList: label', device);
                    if (device.kind.indexOf('video') != -1) {
                        videoInputDevices.push(device);
                    }
                    if (device.kind == 'audioinput') {
                        if(audioInputGroupIds.indexOf(device.groupId) != -1) {
                            continue;
                        }
                        audioInputDevices.push(device);
                        audioInputGroupIds.push(device.groupId);
                    } else if (device.kind == 'audiooutput') {
                        log('loadDevicesList: au 1');

                        if(audioOutputGroupIds[device.groupId] != null) {
                            audioOutputGroupIds[device.groupId].push(device);
                            //continue; disable for now as user can choose output in preparing window that can be ignored by this "continue;"
                        }
                        log('loadDevicesList: au 2', device.deviceId.toLowerCase(), options.sinkId);
                        if(device.deviceId.toLowerCase() == 'default' || device.label.toLowerCase() == 'default') {
                            defaultAudioOutputDevice = device;
                        }
                        if(currentAudioOutputDevice == null && (options.sinkId && device.deviceId.toLowerCase() == options.sinkId)) {
                            log('loadDevicesList: au 3', device.deviceId.toLowerCase(), options.sinkId);

                            setCurrentAudioOutputDevice(device);

                            app.event.dispatch('currentAudiooutputDeviceChanged', currentAudioOutputDevice);
                        }
                        
                        audioOutputDevices.push(device);
                        if(!audioOutputGroupIds[device.groupId]) {
                            audioOutputGroupIds[device.groupId] = [];
                        }
                        audioOutputGroupIds[device.groupId].push(device);
                    } else if (device.kind.indexOf('audio') != -1) {
                        audioInputDevices.push(device);
                    }
                }

                updateCurrentVideoInputDevice();
                updateCurrentAudioInputDevice();
                detectFrontCameraDevice();

                if(!currentAudioOutputDevice && defaultAudioOutputDevice) {
                    setCurrentAudioOutputDevice(defaultAudioOutputDevice);
                }

                app.event.dispatch('deviceListUpdated');

            } else if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
                navigator.mediaDevices.enumerateDevices().then(function (mediaDevicesList) {
                    loadDevicesList(mediaDevicesList);
                }).catch(function () {
                    console.error('ERROR: cannot get device info');
                });
            }
            log('currentCameraDevice', currentCameraDevice);
            log('currentAudioInputDevice', currentAudioInputDevice);
            log('frontCameraDevice', frontCameraDevice);
        }

        function updateCurrentVideoInputDevice(cameraDevice) {
            log('updateCurrentVideoInputDevice START', cameraDevice);
            let cameraDeviceIsActive = false;
            if(!cameraDevice) {
                for (let i in videoInputDevices) {
                    let device = videoInputDevices[i];
                    for (let x in localParticipant.tracks) {
                        if(localParticipant.tracks[x].kind != 'video') {
                            continue;
                        }
                        var mediaStreamTrack = localParticipant.tracks[x].mediaStreamTrack;
    
                        log('updateCurrentVideoInputDevice: video: mediaStreamTrack', mediaStreamTrack);
                        log('updateCurrentVideoInputDevice: video: check if current', mediaStreamTrack.enabled == true, typeof mediaStreamTrack.getSettings != 'undefined', mediaStreamTrack.getSettings().deviceId == device.deviceId, mediaStreamTrack.getSettings().label == device.label);
                        log('updateCurrentVideoInputDevice: video: check if current', mediaStreamTrack.getSettings().deviceId, device.deviceId);
                        if (!(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins)) {
                            if (mediaStreamTrack.enabled == true && mediaStreamTrack.readyState != 'ended'
                                && ((typeof mediaStreamTrack.getSettings != 'undefined' && (mediaStreamTrack.getSettings().deviceId == device.deviceId || mediaStreamTrack.getSettings().label == device.label)) || mediaStreamTrack.label == device.label)) {
                                    log('updateCurrentVideoInputDevice: video:currentCameraDevice', currentCameraDevice, device, currentCameraDevice == device);
    
                                cameraDeviceIsActive = true;
                                if(currentCameraDevice != device) {
                                    currentCameraDevice = device;
                                    log('updateCurrentVideoInputDevice: video:currentCameraDevice 2');
                                    localStorage.setItem("Q.Media.webrtc.videoInputDeviceId", currentCameraDevice.deviceId);
                                    localStorage.setItem("Q.Media.webrtc.videoInputGroupId", currentCameraDevice.groupId);
                                    app.event.dispatch('currentVideoinputDeviceChanged', currentCameraDevice);
                                }
                            }
                        }
                    }
                }
            } else {
                currentCameraDevice = cameraDevice;
                cameraDeviceIsActive = true;
            }

            log('updateCurrentVideoInputDevice: cameraDeviceIsActive', cameraDeviceIsActive);

            if(!cameraDeviceIsActive) {
                currentCameraDevice = null;
            }
        }

        function updateCurrentAudioInputDevice() {
            log('updateCurrentAudioInputDevice');
            for (let i in audioInputDevices) {
                let device = audioInputDevices[i];
                for (let x in localParticipant.tracks) {
                    var mediaStreamTrack = localParticipant.tracks[x].mediaStreamTrack;

                    log('updateCurrentAudioInputDevice: audio: mediaStreamTrack', mediaStreamTrack);
                    log('updateCurrentAudioInputDevice: audio: check if current', mediaStreamTrack.enabled == true, typeof mediaStreamTrack.getSettings != 'undefined', mediaStreamTrack.getSettings().deviceId == device.deviceId, mediaStreamTrack.getSettings().label == device.label);
                    log('updateCurrentAudioInputDevice: audio: check if current', mediaStreamTrack.getSettings().deviceId, device.deviceId);
                    if (!(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins)) {
                        if (mediaStreamTrack.enabled == true
                            && ((typeof mediaStreamTrack.getSettings != 'undefined' && (mediaStreamTrack.getSettings().deviceId == device.deviceId || mediaStreamTrack.getSettings().label == device.label)) || mediaStreamTrack.label == device.label)) {
                            log('updateCurrentAudioInputDevice: audio: currentAudioInputDevice', currentAudioInputDevice);

                            if(currentAudioInputDevice != device) {
                                log('updateCurrentAudioInputDevice: audio: currentAudioInputDevice trigger', currentAudioInputDevice);

                                currentAudioInputDevice = device;

                                localStorage.setItem("Q.Media.webrtc.audioInputDeviceId", currentAudioInputDevice.deviceId);
                                localStorage.setItem("Q.Media.webrtc.audioInputGroupId", currentAudioInputDevice.groupId);
                                app.event.dispatch('currentAudioinputDeviceChanged', currentAudioInputDevice);
                            }
                        }
                    }
                }
            }
        }

        function detectFrontCameraDevice() {
            if(!frontCameraDeviceName) return;

            for(let i in videoInputDevices) {
                if(videoInputDevices[i].label == frontCameraDeviceName) {
                    frontCameraDevice = videoInputDevices[i];
                    break;
                }
            }


        }

        function getVideoDevices() {
            return videoInputDevices;
        }

        function getAudioInputDevices() {
            return audioInputDevices;
        }

        function getAudioOutputDevices() {
            return audioOutputDevices;
        }

        function getCurrentCameraDevice() {
            return currentCameraDevice;
        }

        function getFrontCameraDevice() {
            return frontCameraDevice;
        }

        function getCurrentAudioInputDevice() {
            return currentAudioInputDevice;
        }

        function getCurrentAudioOutputDevice() {
            return currentAudioOutputDevice;
        }

        function canITurnCameraOn() {
            if(limitedTransport?.requestSlot)return limitedTransport.requestSlot('canITurnCameraOn',app.event);
            log('canITurnCameraOn');
            return new Promise((resolve, reject) => {

                if (!socket) {
                    reject('No socket connection.');
                } else {
                    socket.emit('Media/webrtc/canITurnCameraOn', {
                        type: "request",
                    });
                    log('canITurnCameraOn sent')

                    var reseivedAnswer = function (e) {
                        log('canITurnCameraOn reseivedAnswer', e)

                        if(e.answerValue === true) {
                            resolve({answer: true, fromSid: e.fromSid, limit: e.limit});
                        } else {
                            resolve({answer: false, limit: e.limit});
                        }

                        app.event.off('canITurnCameraOn', reseivedAnswer);
                    }
                    app.event.on('canITurnCameraOn', reseivedAnswer);
                }

            });
        }

        function canITurnCameraAndMicOn() {
            if(limitedTransport?.requestSlot)return limitedTransport.requestSlot('canITurnCameraAndMicOn',app.event);
            log('canITurnCameraAndMicOn');
            return new Promise((resolve, reject) => {

                if (!socket) {
                    reject('No socket connection.');
                } else {
                    socket.emit('Media/webrtc/canITurnCameraAndMicOn', {
                        type: "request",
                    });
                    log('canITurnCameraAndMicOn sent')

                    var reseivedAnswer = function (e) {
                        log('canITurnCameraAndMicOn reseivedAnswer', e)

                        if(e.answerValue === true) {
                            resolve({answer: true, fromSid: e.fromSid, limit: e.limit});
                        } else {
                            resolve({answer: false, limit: e.limit});
                        }

                        app.event.off('canITurnCameraAndMicOn', reseivedAnswer);
                    }
                    app.event.on('canITurnCameraAndMicOn', reseivedAnswer);
                }

            });
        }

        function canITurnMicOn() {
            if(limitedTransport?.requestSlot)return limitedTransport.requestSlot('canITurnMicOn',app.event);
            return new Promise((resolve, reject) => {

                if (!socket) {
                    reject('No socket connection.');
                } else {
                    socket.emit('Media/webrtc/canITurnMicOn', {
                        type: "request",
                    });
                    log('canITurnMicOn sent')

                    var reseivedAnswer = function (e) {
                        log('canITurnMicOn reseivedAnswer', e)

                        if(e.answerValue === true) {
                            resolve({answer: true, fromSid: e.fromSid, limit: e.limit});
                        } else {
                            resolve({answer: false, limit: e.limit});
                        }

                        app.event.off('canITurnMicOn', reseivedAnswer);
                    }
                    app.event.on('canITurnMicOn', reseivedAnswer);
                }

            });
        }

        function getRoomLimitsInfo() {
            return new Promise((resolve, reject) => {

                if (!socket) {
                    reject('No socket connection.');
                } else {
                    socket.emit('Media/webrtc/getLimitsInfo', {
                        type: "request",
                    });
                    log('getRoomLimitsInfo sent')

                    /**
                     * Receives information from server about current room's active videos and audios
                     * @method reseivedAnswer
                     * @param {Object} [e.participantsNum] Participants number
                     * @param {String} [e.activeVideos] Number of active video slots
                     * @param {String} [e.activeAudios] Number of active audio slots
                     * @param {String} [e.minimalTimeOfUsingSlot] Minimal time of using video/audio (camera/mic) slot
                     * @param {String} [e.timeBeforeForceUserToDisconnect] Time user has before he will be forced to free up media slot
                     */
                    var reseivedAnswer = function (e) {
                        log('getRoomLimitsInfo reseivedAnswer', e)
                        resolve(e);
                        app.event.off('getLimitsInfo', reseivedAnswer);
                    }
                    app.event.on('getLimitsInfo', reseivedAnswer);
                }

            });
        }

        async function toggleCameras(camera, callback, failureCallback) {
            log('toggleCameras: camera = ' + camera)
            app.signalingDispatcher.sendDataTrackMessage("beforeCamerasToggle");

            let cameraPermission = await Q.Media.WebRTCHelper.hasMediaPermissions(['camera']);

            var i, device, deviceToSwitch;

            for(i = 0; device = videoInputDevices[i]; i++){

                if(device == currentCameraDevice) {
                    if(i != videoInputDevices.length-1){
                        deviceToSwitch = videoInputDevices[i+1];
                    } else deviceToSwitch = videoInputDevices[0];
                    break;
                }                
            };

            if(deviceToSwitch == null) videoInputDevices[0];

            var constraints
            if(camera != null && camera.deviceId != null && camera.deviceId != '') {
                log('toggleCameras: 1');
                constraints = {deviceId: {exact: camera.deviceId}};
                if(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins) {
                    constraints = {deviceId: camera.deviceId}
                }
            } else if(camera != null && camera.groupId != null && camera.groupId != '') {
                log('toggleCameras: 2');
                constraints = {groupId: {exact: camera.groupId}};
                if(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins) {
                    constraints = {groupId: camera.groupId}
                }
            } else if(deviceToSwitch != null && deviceToSwitch.deviceId != null && deviceToSwitch.deviceId != '') {
                log('toggleCameras: 3');
                constraints = {groupId: {exact: deviceToSwitch.groupId}};
                if(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins) {
                    constraints = {groupId: deviceToSwitch.groupId}
                }
            } else {
                log('toggleCameras: 4');
                constraints = true;
            }

            var toggleCamera = function(videoStream) {
                localParticipant.localMediaControlsState.camera = true;
                var videoTrack = videoStream.getVideoTracks()[0];
                var trackToAttach = new Track(videoTrack, localParticipant);
                trackToAttach.stream = videoStream;
                trackToAttach.purpose = transceiverTypes.REGULAR_VIDEO;

                var currentVideoTracks;
                if(options.showScreenSharingInSeparateScreen) {
                    currentVideoTracks = localParticipant.tracks.filter(function (t) {
                        return t.kind == 'video' && t.mediaStreamTrack != null && t.mediaStreamTrack.enabled && !t.screensharing;
                    });
                } else {
                    currentVideoTracks = localParticipant.tracks.filter(function (t) {
                        return t.kind == 'video' && t.mediaStreamTrack != null && t.mediaStreamTrack.enabled;
                    });
                }
                log('toggleCameras: currentVideoTracks ' + currentVideoTracks.length);
                log('toggleCameras: cameraIsEnabled ' + app.localMediaControls.cameraIsEnabled());
                log('toggleCameras: replace track');
                //if(!(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins)) app.localMediaControls.replaceTrack(videoTrack);
                app.mediaManager.attachTrack(trackToAttach, localParticipant);
                app.localMediaControls.enableVideoTracks({ tracks: [trackToAttach], triggeredByUserAction: true });

                //remove old camera track (it should be only one old track with regular video)
                let regularVideoTracks = localParticipant.videoTracks(null, false);
                for (let i = regularVideoTracks.length - 1; i >= 0; i--) {
                    if (trackToAttach != regularVideoTracks[i]) regularVideoTracks[i].remove()
                }

                app.event.dispatch('cameraToggled');
                if(!cameraPermission) app.localMediaControls.loadDevicesList(null, true);
                if (callback) callback();

                if(camera != null && camera.deviceId != null && camera.deviceId != '') {
                    let currentCamera = videoInputDevices.filter(function (d) {
                        return d.deviceId == camera.deviceId;
                    })[0];
                    updateCurrentVideoInputDevice(currentCamera);
                } else if(camera != null && camera.groupId != null && camera.groupId != '') {
                    let currentCamera = videoInputDevices.filter(function (d) {
                        return d.groupId == camera.groupId;
                    })[0];
                    updateCurrentVideoInputDevice(currentCamera);
                } else {
                    updateCurrentVideoInputDevice(deviceToSwitch);
                }

               
            }

            function requestCameraStream(localCallback) {
                var i;
                var tracksNum = localParticipant.tracks.length - 1;
                for (i = tracksNum; i >= 0; i--) {
                    if (localParticipant.tracks[i].kind == 'audio' || (options.showScreenSharingInSeparateScreen && localParticipant.tracks[i].screensharing)) continue;
                    if(localParticipant.tracks[i].mediaStreamTrack.readyState == 'ended' || localParticipant.tracks[i].mediaStreamTrack.enabled == false) continue;
                    localParticipant.tracks[i].stop();
                }

                Q.Media.WebRTCHelper.getMediaStreamPreferHD({
                    'audio': false,
                    'video': cameraConstraints(constraints)
                }).then(function (streams) {
                    log('toggleCameras: got stream')

                    toggleCamera(streams[0]);
                    if(localCallback) localCallback();

                }).catch(function (error) {
                    console.error(error.name + ': ' + error.message);
                    if (failureCallback != null) failureCallback(error);
                });
            }

            /*if(options.limits && options.limits.video != null) {
                canITurnCameraOn().then(function(result) {
                    log('canITurnCameraOn', result);
                    if(result.answer == true) {
                        requestCameraStream(function() {

                        });
                    } else {
                        if(failureCallback != null) failureCallback({
                            name: 'NotAllowedDueLimit',
                            limit: result.limit
                        });
                    }
                });
            } else {*/
                requestCameraStream();
            //}

        }

        function canITurnMicOn() {
            if(limitedTransport?.requestSlot)return limitedTransport.requestSlot('canITurnMicOn',app.event);
            return new Promise((resolve, reject) => {

                if (!socket) {
                    reject('No socket connection.');
                } else {
                    socket.emit('Media/webrtc/canITurnMicOn', {
                        type: "request",
                    });
                    log('canITurnMicOn sent')

                    var receivedAnswer = function (e) {
                        log('canITurnMicOn reseivedAnswer', e)

                        if(e.answerValue === true) {
                            resolve({answer: true, fromSid: e.fromSid, limit: e.limit});
                        } else {
                            resolve({answer: false, limit: e.limit});
                        }

                        app.event.off('canITurnMicOn', receivedAnswer);
                    }
                    app.event.on('canITurnMicOn', receivedAnswer);
                }

            });
        }

        function toggleAudioInputs(audioDevice, callback, failureCallback) {
            log('toggleAudioInputs: audioDevice = ' + audioDevice)
            app.signalingDispatcher.sendDataTrackMessage("beforeAudioInputToggle");

            var i, device, deviceToSwitch;

            for(i = 0; device = audioInputDevices[i]; i++){

                if(device == currentAudioInputDevice) {
                    if(i != audioInputDevices.length-1){
                        deviceToSwitch = audioInputDevices[i+1];
                    } else deviceToSwitch = audioInputDevices[0];
                    break;
                }

                if(deviceToSwitch == null) audioInputDevices[0];
            };

            var constraints
            if(audioDevice != null && audioDevice.deviceId != null && audioDevice.deviceId != '') {
                constraints = {deviceId: {exact: audioDevice.deviceId}};
                if(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins) {
                    constraints = {deviceId: audioDevice.deviceId}
                }
            } else if(audioDevice != null && audioDevice.groupId != null && audioDevice.groupId != '') {
                constraints = {groupId: {exact: audioDevice.groupId}};
                if(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins) {
                    constraints = {groupId: audioDevice.groupId}
                }
            } else if(deviceToSwitch != null && deviceToSwitch.deviceId != null && deviceToSwitch.deviceId != '') {
                constraints = {groupId: {exact: deviceToSwitch.groupId}};
                if(typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins) {
                    constraints = {groupId: deviceToSwitch.groupId}
                }
            }

            var toggleInputs = function(audioStream) {
                var audioTrack = audioStream.getAudioTracks()[0];
                
                localParticipant.localMediaControlsState.mic = true;

                var trackToAttach = new Track(audioTrack, localParticipant);
                trackToAttach.stream = audioStream;
                trackToAttach.purpose = transceiverTypes.MIC_AUDIO;

                log('toggleInputs: micIsEnabled ' + app.localMediaControls.micIsEnabled());

                app.mediaManager.attachTrack(trackToAttach, localParticipant);
                app.localMediaControls.enableAudioTracks({ tracks: [trackToAttach], triggeredByUserAction: true } );

                var micAudioTracks = localParticipant.audioTracks({ screensharing: false });
                for (let i = micAudioTracks.length - 1; i >= 0; i--) {
                    if (trackToAttach != micAudioTracks[i]) micAudioTracks[i].remove()
                }

                app.event.dispatch('audioInputToggled');
                if (callback) callback();
            }

            log('toggleInputs: before request', localParticipant.tracks.length)

            var requestMicStream = function () {
                if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS) {
                    cordova.plugins.iosrtc.getUserMedia({
                        'audio': constraints,
                        'video': false
                    }).then(function (audioStream) {
                        log('toggleInputs: iosrtc: got stream', audioStream)

                        toggleInputs(audioStream);
                    }).catch(function (error) {
                        console.error(error.name + ': ' + error.message);
                        if(failureCallback != null) failureCallback(error);
                    });
                } else {
                    navigator.mediaDevices.getUserMedia({
                        'audio': constraints,
                        'video': false
                    }).then(function (audioStream) {
                        log('toggleInputs: got stream', audioStream)

                        toggleInputs(audioStream);

                    }).catch(function (error) {
                        console.error(error.name + ': ' + error.message);
                        if(failureCallback != null) failureCallback(error);
                    });
                }
            }

            /*if(options.limits && options.limits.audio != null) {
                canITurnMicOn().then(function(result) {
                    log('canITurnMicOn', result);
                    if(result.answer == true) {
                        requestMicStream();
                    } else {
                        if(failureCallback != null) failureCallback({
                            name: 'NotAllowedDueLimit',
                            limit: result.limit
                        });
                    }
                });
            } else {*/

            //remvoe previous mic audio tracks
            for (let i = localParticipant.tracks.length - 1; i >= 0; i--) {
                if (localParticipant.tracks[i].kind != 'audio' || localParticipant.tracks[i].purpose != transceiverTypes.MIC_AUDIO) continue;
                log('replaceTrack: track replaced: stop and remove replaced track');
                localParticipant.tracks[i].remove();
            }
            requestMicStream();
            //}
        }

        function setCurrentAudioOutputDevice(outputDevice) {
            currentAudioOutputDevice = outputDevice;
            if(outputDevice) {
                localStorage.setItem("Q.Media.webrtc.audioOutputDeviceId", outputDevice.deviceId);
                localStorage.setItem("Q.Media.webrtc.audioOutputGroupId", outputDevice.groupId);
            }
        }

        function toggleAudioOutputs(outputDevice) {

            for(let p in roomParticipants) {
                let audioTracks = roomParticipants[p].audioTracks();
                for(let t in audioTracks) {
                    if(audioTracks[t].trackEl == null) continue;
                    if (typeof audioTracks[t].trackEl.sinkId == 'undefined') {
                        console.warn('Browser does not support output device selection.');
                        break;
                    }
                    audioTracks[t].trackEl.setSinkId(outputDevice.deviceId)
                        .then(() => {
                            log(`Success, audio output device attached: ${outputDevice.deviceId}`);
                        })
                        .catch(error => {
                            let errorMessage = error;
                            if (error.name === 'SecurityError') {
                                errorMessage = `You need to use HTTPS for selecting audio output device: ${error}`;
                            }
                            console.error(errorMessage);
                        });
                }
            }
            setCurrentAudioOutputDevice(outputDevice);
            app.event.dispatch('currentAudiooutputDeviceChanged', currentAudioOutputDevice);
        }

        function requestCamera(callback, failureCallback) {
            log('requestCamera');

            var gotCameraStream = function(videoStream) {
                var localVideoTrack = videoStream.getVideoTracks()[0];
                
                localParticipant.localMediaControlsState.camera = true;

                var trackToAttach = new Track(localVideoTrack, localParticipant);
                trackToAttach.stream = videoStream;
                trackToAttach.purpose = transceiverTypes.REGULAR_VIDEO;
                if(_isMobile) {
                    trackToAttach.frontCamera = true;
                }
                
                app.mediaManager.attachTrack(trackToAttach, localParticipant);
                app.localMediaControls.enableVideoTracks({ tracks: [trackToAttach], triggeredByUserAction: true });
                videoInputDevices = [];
                audioInputDevices = [];
                loadDevicesList();

                app.event.dispatch('cameraEnabled');

                if (callback != null) callback();

            };

            var requestCameraStream = function () {
                if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS) {
                    cordova.plugins.iosrtc.getUserMedia({
                        'audio': false,
                        'video': {
                            width: { min: 320, max: 1920 },
                            height: { min: 240, max: 1080 }
                        }
                    }).then(function (videoStream) {
                        gotCameraStream(videoStream);
                    }).catch(function (e) {
                        if (failureCallback != null) failureCallback(e);
                        console.error(e.name + ": " + e.message);
                    });
                } else {
                    navigator.mediaDevices.getUserMedia({
                        'audio': false,
                        'video': cameraConstraints({
                            width: { min: 320, max: 1920 },
                            height: { min: 240, max: 1080 },
                            frameRate: 30
                        })
                    }).then(function (videoStream) {
                        gotCameraStream(videoStream);
                    })
                        .catch(function (e) {
                            if (failureCallback != null) failureCallback(e);
                            console.error(e.name + ": " + e.message);
                        });
                }
            }

            /*if(options.limits && options.limits.video != null) {
                canITurnCameraOn().then(function(result) {
                    if(result.answer == true) {
                        requestCameraStream();
                    } else {
                        if(failureCallback != null) failureCallback({
                            name: 'NotAllowedDueLimit',
                            limit: result.limit
                        });
                    }
                });
            } else {*/
                requestCameraStream();
            //}
        }

        function enableMicrophone(callback, failureCallback) {
            log('enableMicrophone');

            function successCallback(audioStream) {
                log('enableMicrophone: got stream');

                var localAudioTrack = audioStream.getAudioTracks()[0];

                localParticipant.audioStream = audioStream;
                var trackToAttach = new Track(localAudioTrack, localParticipant);
                trackToAttach.purpose = transceiverTypes.MIC_AUDIO;
                if(typeof cordova != "undefined" && _isiOS && options.useCordovaPlugins) {
                    trackToAttach.stream = audioStream;
                }

                app.mediaManager.attachTrack(trackToAttach, localParticipant);

                if (callback != null) callback(audioStream);

            }

            function error(err) {
                console.error(err.name + ": " + err.message);
                if (failureCallback != null) failureCallback(err);
            }

            if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS){

                cordova.plugins.iosrtc.getUserMedia({
                    'audio': true
                }).then(function (audioStream) {
                    successCallback(audioStream);
                }).catch(function (err) {
                    error(err);
                });
            } else {
                navigator.mediaDevices.getUserMedia({
                    'audio': true
                }).then(function (audioStream) {
                    successCallback(audioStream);
                }).catch(function (err) {
                    error(err);
                });
            }
        }

        function requestAndroidMediaPermissions(constraints, callback, failureCallback) {
            if(typeof cordova != 'undefined' && ua.indexOf('Android') != -1) {
                var requestMicPermission = function (callback) {
                    cordova.plugins.permissions.checkPermission("android.permission.RECORD_AUDIO", function(result){
                        if(!result.hasPermission) {
                            cordova.plugins.permissions.requestPermission("android.permission.RECORD_AUDIO", function(result){
                                if(!result.hasPermission) {
                                    if(failureCallback != null) failureCallback();
                                } else {
                                    if(callback != null) callback();
                                }
                            }, function(){console.error("Permission not granted");})
                        } else {
                            if(callback != null) callback();
                        }
                    }, function(){console.error("Permission not granted");})
                }

                var requestCameraPermission = function (callback) {
                    cordova.plugins.permissions.checkPermission("android.permission.CAMERA", function(result){
                        if(!result.hasPermission) {
                            cordova.plugins.permissions.requestPermission("android.permission.CAMERA", function(result){
                                if(!result.hasPermission) {
                                    if(failureCallback != null) failureCallback();
                                } else {
                                    if(callback != null) callback();
                                }
                            }, function(){console.error("Permission not granted");})
                        } else {
                            if(callback != null) callback();
                        }
                    }, function(){console.error("Permission not granted");})
                }

                if(constraints.audio && constraints.video) {
                    requestMicPermission(function () {
                        requestCameraPermission(function () {
                            if(callback != null) callback();
                        });
                    });
                } else if (constraints.audio) {
                    requestMicPermission(function () {
                        if(callback != null) callback();
                    });
                } else if (constraints.video) {
                    requestCameraPermission(function () {
                        if(callback != null) callback();
                    });
                }

            }
        }

        function switchSpeaker(state) {
            var i, participant;
            for(i = 0; participant = roomParticipants[i]; i++) {
                if(participant.isLocal) continue;
                for (let x in participant.tracks) {
                    var track = participant.tracks[x];
                    if (track.kind == 'audio') {
                        track.mediaStreamTrack.enabled = state;
                    }
                }
            }

        }

        function disableAudioOfAll() {
            switchSpeaker(false);
            speakerIsDisabled = true;
        }

        function enableAudioOfAll() {
            switchSpeaker(true);
            speakerIsDisabled = false;
        }

        function speakerIsEnabled() {
            return speakerIsDisabled ? false : true;
        }

        function toggleAudioOfAll() {
            var muted = speakerIsDisabled == true ? true : false;
            switchSpeaker(muted)
            speakerIsDisabled = !muted;
        }

        function micIsEnabled() {
            return micIsDisabled ? false : true;
        }

        function cameraIsEnabled() {
            return cameraIsDisabled ? false : true;
        }
        
        function screensharingIsEnabled() {
            return screensharingIsDisabled ? false : true;
        }

        function audioOutputMode() {
            function getCurrentMode() {
                return currentAudioOutputMode;
            }

            function setCurrentMode(mode) {
                log('audioOutputMode: setCurrentMode = ' + mode, currentAudioOutputMode)
                if(typeof cordova != 'undefined')log('audioOutputMode: setCurrentMode plugins', cordova.plugins)
                if(typeof cordova != 'undefined')log('audioOutputMode: setCurrentMode plugins AudioToggle', AudioToggle)

                if(mode == 'speaker') {
                    AudioToggle.setAudioMode(AudioToggle.SPEAKER);
                } else if (mode == 'earpiece') {
                    AudioToggle.setAudioMode(AudioToggle.EARPIECE);
                }

                currentAudioOutputMode = mode;
            }

            return {
                getCurrent: getCurrentMode,
                set: setCurrentMode
            }
        }

        //we don't use this func for now as we don't support cordova apps for now (or tested it very long time ago)
        function replaceTrack(track, options) {
            log('replaceTrack');
            options = options || {};
            if(limitedTransport) {
                const oldId=limitedTransport.replaceLocal(track,options);
                if(oldId&&!options.doNotStopOriginalsTracks) {
                    const old=localParticipant.tracks.find(t=>t.mediaStreamTrack.id===oldId);
                    if(old) old.remove();
                }
            }
            for (let p in roomParticipants) {

                if (!roomParticipants[p].isLocal && roomParticipants[p].RTCPeerConnection != null && roomParticipants[p].RTCPeerConnection.connectionState != 'closed') {
                    if('ontrack' in roomParticipants[p].RTCPeerConnection){
                        let sender = roomParticipants[p].RTCPeerConnection.getSenders().filter(function (s) {
                            if(!s.track) return false;
                            let isScreensharing = false;
                            for (let i = localParticipant.tracks.length - 1; i >= 0; i--) {
                                if(s.track.kind != track.kind) continue;
                                if (localParticipant.tracks[i].mediaStreamTrack.id == s.track.id && localParticipant.tracks[i].screensharing) {
                                    isScreensharing = true;
                                    break;
                                }
                            }
                            return s.track.kind == track.kind && !isScreensharing;
                        })[0];

                        log('replaceTrack: sender exist - ' + sender != null);
                        if(sender != null) {
                            var oldTrackid = sender.track.id;

                            sender.replaceTrack(track)
                                .then(function () {
                                    log('replaceTrack: track replaced');
                                    if(!options.doNotStopOriginalsTracks) {
                                        for (let i = localParticipant.tracks.length - 1; i >= 0; i--) {
                                            if (localParticipant.tracks[i].mediaStreamTrack.id == oldTrackid) {
                                                log('replaceTrack: track replaced: stop and remove replaced track');
                                                localParticipant.tracks[i].stop();
                                                localParticipant.tracks.splice(i, 1);
                                            }
                                        }
                                    }
                                })
                                .catch(function (e) {
                                    console.error(e.name + ': ' + e.message);
                                });

                        }

                    }
                }
            }

            cameraIsDisabled = false;
            app.event.dispatch('cameraEnabled');
            app.signalingDispatcher.sendOnlineStatus();

        }

        function enableScreenTracks(videoTracks) {
            log('enableScreenTracks');

            if(!videoTracks) {
                videoTracks = localParticipant.videoTracks(null, true);
            }

            app.signalingDispatcher.addTracksToPeerConnections(videoTracks, { type: 'video', purpose: transceiverTypes.SCREEN_VIDEO  });

            updateLocalMediaDeviceState();

            app.localMediaControls.updateCurrentVideoInputDevice();
            socket.emit('Media/webrtc/screensharingEnabled');
            app.event.dispatch('screensharingEnabled');
            app.signalingDispatcher.sendOnlineStatus();
        }

        /*Adds audio of shared screen/tab to each peer connection (SCREEN_AUDIO transceiver). Unlike enableAudioTracks, doesn't touch mic state */
        function enableScreenAudioTracks(audioTracks) {
            log('enableScreenAudioTracks');
            if(!audioTracks) {
                audioTracks = localParticipant.audioTracks({ screensharing: true });
            }
            if(audioTracks.length == 0) return;

            app.signalingDispatcher.addTracksToPeerConnections(audioTracks, { type: 'audio', purpose: transceiverTypes.SCREEN_AUDIO, triggeredByUserAction: true });
        }

        function enableVideoTracks(options = {}) {
            log('enableVideoTracks');

            if(options.triggeredByUserAction) {
                localParticipant.localMediaControlsState.camera = true;
            }

            let videoTracks = options.tracks;
            if(!videoTracks) {
                videoTracks = localParticipant.videoTracks(null, false);
            }

            app.signalingDispatcher.addTracksToPeerConnections(videoTracks, { type: 'video', purpose: transceiverTypes.REGULAR_VIDEO, triggeredByUserAction: options.triggeredByUserAction });

            updateLocalMediaDeviceState()

            app.localMediaControls.updateCurrentVideoInputDevice();
            socket.emit('Media/webrtc/cameraEnabled');
            app.event.dispatch('cameraEnabled');
            app.signalingDispatcher.sendOnlineStatus();
        }

        /**
         * .camera .mic and .screen are sent to remote peers. these properties are used for showing/hiding corresponding user's screen on the page locally and for remote peers.
         * E.g. if .camera AND .screen are true, then we show both screens - screen that contains camera video and screen that contains screensharing video
         *
         * @method updateLocalMediaDeviceState
         */
        function updateLocalMediaDeviceState() {
            cameraIsDisabled = localParticipant.tracks.filter(function (track) {
                return track.kind == 'video' && track.purpose == transceiverTypes.REGULAR_VIDEO
            }).length == 0;

            screensharingIsDisabled = localParticipant.tracks.filter(function (track) {
                return track.kind == 'video' && track.purpose == transceiverTypes.SCREEN_VIDEO;
            }).length == 0;
            
            micIsDisabled = localParticipant.tracks.filter(function (track) {
                return track.kind == 'audio' && track.purpose == transceiverTypes.MIC_AUDIO;
            }).length == 0;

            localParticipant.localMediaControlsState.camera = !cameraIsDisabled;
            localParticipant.localMediaControlsState.screen = !screensharingIsDisabled;
            localParticipant.localMediaControlsState.mic = !micIsDisabled;
        }

        /**
         * Stops streaming video tracks/streams.
         *
         * @method tracksToDisable
         * @uses Track
         * @return {Array}
         */
        function disableVideoTracks(tracksToDisable) {
            log('disableVideoTracks START', tracksToDisable);
            log('disableVideoTracks localParticipant.tracks', localParticipant.tracks);

            if (!Array.isArray(tracksToDisable)) {
                 tracksToDisable = localParticipant.tracks.filter(function (track) {
                    if(tracksToDisable === 'camera') {
                        return track.kind == 'video' && !track.screensharing;  
                    }
                    return track.kind == 'video'; //tracksToDisable === 'all'
                })
            }

            //in limited mode screen tracks are stopped by limitedTransport.stopScreen
            if(limitedTransport?.startScreen){tracksToDisable=tracksToDisable.filter(t=>!t.screensharing);if(!tracksToDisable.length)return;}
            for (let i = tracksToDisable.length - 1; i >= 0; i--) {
                tracksToDisable[i].remove()
            }

            app.signalingDispatcher.removeTracksFromPeerConnections(tracksToDisable, 'video');
            
            localParticipant.videoStream = null;

            updateLocalMediaDeviceState();

            updateCurrentVideoInputDevice();
            app.signalingDispatcher.sendOnlineStatus();
            if(Q.Media.WebRTC.LimitedTransport&&limitedTransport instanceof Q.Media.WebRTC.LimitedTransport)socket.emit('Media/webrtc/cameraDisabled',{videoGeneration:limitedVideoGeneration});
            else socket.emit('Media/webrtc/cameraDisabled');
            app.event.dispatch('cameraDisabled');

        }

        /*Adds existing audio tracks to each peer connection. If track doesn't exist, new track will be requested. */
        function enableAudioTracks(options = {}) {
            log('enableAudioTracks START');
            let audioTracks = options.tracks;
            if(!audioTracks) {
                audioTracks = localParticipant.audioTracks({ screensharing: false });
            }
            log('enableAudioTracks: tracks num = ' + audioTracks.length);

            localParticipant.localMediaControlsState.mic = true;

            if(options.triggeredByUserAction) {
                localParticipant.localMediaControlsState.mic = true;
            }

            if('ontrack' in testPeerConnection && audioTracks.length == 0) {
                var requestMicrophoneCallback = function (audioStream) {
                    var audioTrack = audioStream.getAudioTracks()[0];
                    if (typeof cordova != 'undefined' && _isiOS && options.useCordovaPlugins) {
                        var enableAudioTrack = function (e) {
                            if (e.track.mediaStreamTrack.id == audioTrack.id) {
                                enableAudioTracks(null, options);

                                updateLocalMediaDeviceState();
                                app.signalingDispatcher.sendOnlineStatus();
                                app.event.dispatch('micEnabled');
                            }
                            app.event.off('trackAdded', enableAudioTrack);
                        }
                        app.event.dispatch('micIsBeingEnabled');
                        app.event.on('trackAdded', enableAudioTrack);

                    } else {
                        enableAudioTracks(null, options);
                    }
                }

                app.localMediaControls.requestMicrophone(requestMicrophoneCallback, function (e) {
                    console.error(e.message);
                    updateLocalMediaDeviceState();
                });

                return;
            }

            app.signalingDispatcher.addTracksToPeerConnections(audioTracks, { type: 'audio', purpose: transceiverTypes.MIC_AUDIO, triggeredByUserAction: options.triggeredByUserAction });
            
            updateLocalMediaDeviceState();
            app.localMediaControls.updateCurrentAudioInputDevice();
            socket.emit('Media/webrtc/micEnabled');
            app.signalingDispatcher.sendOnlineStatus();
            app.event.dispatch('micEnabled');

        }

        function disableAudioTracks() {
            log('disableAudioTracks START')
            if(micIsDisabled) return;

            //only mic tracks: audio of shared screen is stopped by stopShareScreen
            let audioTracks = localParticipant.audioTracks({ screensharing: false });

            app.signalingDispatcher.removeAudioFromPeerConnections(audioTracks);

            for (let i = audioTracks.length - 1; i >= 0; i--) {
                audioTracks[i].remove()
            }
            
            updateLocalMediaDeviceState();
            currentAudioInputDevice = null;
            if(Q.Media.WebRTC.LimitedTransport&&limitedTransport instanceof Q.Media.WebRTC.LimitedTransport)socket.emit('Media/webrtc/micDisabled',{audioGeneration:limitedAudioGeneration});
            else socket.emit('Media/webrtc/micDisabled');
            app.event.dispatch('micDisabled');
            app.signalingDispatcher.sendOnlineStatus();
        }

        function removeTracksFromPeerConnections(tracksToRemove) {
            if(limitedTransport)return limitedTransport.withdrawLocal(tracksToRemove);
            for (let p in roomParticipants) {
                log('removeTracksFromPeerConnections roomParticipants for');

                if (roomParticipants[p].RTCPeerConnection && 'ontrack' in roomParticipants[p].RTCPeerConnection) {
                    if (!roomParticipants[p].isLocal && roomParticipants[p].RTCPeerConnection != null && roomParticipants[p].RTCPeerConnection.connectionState != 'closed') {
                        var trackSenders = roomParticipants[p].RTCPeerConnection.getSenders().filter(function (sender) {
                            return sender.track;
                        });
                        if(tracksToRemove) {
                            log('removeTracksFromPeerConnections tracksToRemove')

                            trackSenders = trackSenders.filter(function(s) {
                                for(let i in tracksToRemove) {
                                    if(tracksToRemove[i].mediaStreamTrack.id == s.track.id) {
                                        return true;
                                    }
                                }
                                return false;
                            });
                            log('removeTracksFromPeerConnections tracksToRemove: trackSenders', trackSenders)
                        }

                        for(let s = trackSenders.length - 1; s >= 0 ; s--){
                            log('removeTracksFromPeerConnections roomParticipants for remove');
                            //trackSenders[s].track.stop();
                            roomParticipants[p].RTCPeerConnection.removeTrack(trackSenders[s]);
                        }
                    }
                }
            }
        }

        function muteAllAudio() {
            for(let i in roomParticipants) {
                let audioTracks = roomParticipants[i].audioTracks();
                for(let t in audioTracks) {
                    if(audioTracks[t].mediaStreamTrack) {
                        audioTracks[t].mediaStreamTrack.enabled = false;
                    }
                }
            }
        }

        function unmuteAllAudio() {
            for(let i in roomParticipants) {
                let audioTracks = roomParticipants[i].audioTracks();
                for(let t in audioTracks) {
                    if(audioTracks[t].mediaStreamTrack) {
                        audioTracks[t].mediaStreamTrack.enabled = true;
                    }
                }
            }
        }

        return {
            enableVideoTracks: enableVideoTracks,
            enableScreenTracks: enableScreenTracks,
            disableVideo: disableVideoTracks,
            replaceTrack: replaceTrack,
            enableAudioTracks: enableAudioTracks,
            enableScreenAudioTracks: enableScreenAudioTracks,
            disableAudio: disableAudioTracks,
            removeTracksFromPeerConnections: removeTracksFromPeerConnections,
            muteAllAudio: muteAllAudio,
            unmuteAllAudio: unmuteAllAudio,
            toggleAudioInputs: toggleAudioInputs,
            toggleAudioOutputs: toggleAudioOutputs,
            toggleCameras: toggleCameras,
            requestCamera: requestCamera,
            requestMicrophone: enableMicrophone,
            requestAndroidMediaPermissions: requestAndroidMediaPermissions,
            disableAudioOfAll: disableAudioOfAll,
            enableAudioOfAll: enableAudioOfAll,
            audioOutputMode: audioOutputMode,
            micIsEnabled: micIsEnabled,
            cameraIsEnabled: cameraIsEnabled,
            screensharingIsEnabled: screensharingIsEnabled,
            updateLocalMediaDeviceState: updateLocalMediaDeviceState,
            speakerIsEnabled: speakerIsEnabled,
            loadDevicesList: loadDevicesList,
            updateCurrentVideoInputDevice: updateCurrentVideoInputDevice,
            updateCurrentAudioInputDevice: updateCurrentAudioInputDevice,
            videoInputDevices: getVideoDevices,
            audioInputDevices: getAudioInputDevices,
            audioOutputDevices: getAudioOutputDevices,
            currentCameraDevice: getCurrentCameraDevice,
            frontCameraDevice: getFrontCameraDevice,
            currentAudioInputDevice: getCurrentAudioInputDevice,
            currentAudioOutputDevice: getCurrentAudioOutputDevice,
            getRoomLimitsInfo: getRoomLimitsInfo,
            canITurnCameraOn: canITurnCameraOn,
            canITurnMicOn: canITurnMicOn,
            canITurnCameraAndMicOn: canITurnCameraAndMicOn
        }
    }())

    var initOrConnectWithNodeJs = function (callback) {
        log('initOrConnectWithNodeJs', localParticipant);
        if(options.useCordovaPlugins && Q.info.isCordova && _isiOS) {
            initOrConnectWithNodeJsiOSCordova(callback);
            return;
        }

        function joinRoom(streams, mediaDevicesList) {
            log('initOrConnectWithNodeJs: joinRoom');
            app.signalingDispatcher.socketRoomJoined((streams != null ? streams : []));
            if(mediaDevicesList != null) app.localMediaControls.loadDevicesList(mediaDevicesList);
            app.event.dispatch('joined', localParticipant);
            if(callback != null) callback(app);
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
            log('enumerateDevices() not supported.');

            navigator.mediaDevices.getUserMedia ({
                'audio': options.audio,
                'video': options.video
            }).then(function (stream) {
                joinRoom([stream]); //socketRoomJoined expects an array of streams
            }).catch(function(err) {
                console.error(err.name + ": " + err.message);
            });

            return;
        }

        navigator.mediaDevices.enumerateDevices().then(function (mediaDevicesList) {
            log('initOrConnectWithNodeJs: enumerateDevices');
            var mediaDevices = mediaDevicesList;

            var videoDevices = 0;
            var audioDevices = 0;
            for(let i in mediaDevices) {
                log('initOrConnectWithNodeJs: enumerateDevices: device: ', mediaDevices[i]);
                if (mediaDevices[i].kind === 'videoinput' || mediaDevices[i].kind === 'video') {
                    videoDevices++;
                } else if (mediaDevices[i].kind === 'audioinput' || mediaDevices[i].kind === 'audio') {
                    audioDevices++;
                }
            }

            log('initOrConnectWithNodeJs: enumerateDevices: videoDevices: ' + videoDevices);
            log('initOrConnectWithNodeJs: enumerateDevices: audioDevices: ' + audioDevices);

            var videoconstraints;
            if(options.video == false){
                videoconstraints = false;
            } else {
                videoconstraints = cameraConstraints({
                    width: { min: 320, max: 1920 },
                    height: { min: 240, max: 1080 }
                });
            }

            if(options.streams != null && options.streams.length != 0) {
                log('initOrConnectWithNodeJs: streams passed as param', options.streams);
                joinRoom(options.streams, mediaDevices);
                return;
            }

            if((audioDevices == 0 && videoDevices == 0) || (!options.audio && !options.video)){
                log('initOrConnectWithNodeJs: connect with no devices, no stream needed');

                joinRoom(null, mediaDevices);
                return;
            }

            navigator.mediaDevices.getUserMedia ({
                'audio': audioDevices != 0 && options.audio,
                'video': videoconstraints
            }).then(function (stream) {
                navigator.mediaDevices.enumerateDevices().then(function (mediaDevicesList) {
                    joinRoom([stream], mediaDevicesList); //socketRoomJoined expects an array of streams
                }).catch(function (err) {
                    console.error(err.name + ": " + err.message);
                });

            })

        })
    }

    var initOrConnectWithNodeJsiOSCordova = function (callback) {
        log('initOrConnectWithNodeJsiOSCordova');

        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
            log("enumerateDevices() not supported.");
        }

        function joinRoom(streams, mediaDevicesList) {
            app.signalingDispatcher.socketRoomJoined((streams != null ? streams : []));
            if(mediaDevicesList != null) app.localMediaControls.loadDevicesList(mediaDevicesList);
            app.event.dispatch('joined', localParticipant);
            if(callback != null) callback(app);
        }

        cordova.plugins.iosrtc.enumerateDevices().then(function(mediaDevicesList){
            var mediaDevices = mediaDevicesList;

            var videoDevices = 0;
            var audioDevices = 0;
            for(let i in mediaDevices) {
                if (mediaDevices[i].kind.indexOf('video') != -1) {
                    videoDevices++;
                } else if (mediaDevices[i].kind.indexOf('audio') != -1) {
                    audioDevices++;
                }
            }

            var videoconstraints;
            if(videoDevices == 0 || options.video == false){
                videoconstraints = false;
            } else if(videoDevices != 0 && options.video) {
                videoconstraints = {
                    width: { min: 320, max: 1920 },
                    height: { min: 240, max: 1080 }
                };
            }

            if(audioDevices != 0 && options.audio) {
                cordova.plugins.iosrtc.getUserMedia({
                    audio: true,
                    video: false
                }).then(function (audioStream) {
                    if(videoconstraints !== false) {
                        cordova.plugins.iosrtc.getUserMedia({
                            audio: false,
                            video: true
                        }).then(function (videoStream) {
                            cordova.plugins.iosrtc.enumerateDevices().then(function (mediaDevicesList) {
                                joinRoom([audioStream, videoStream], mediaDevicesList);
                            }).catch(function (error) {
                                console.error(`Unable to connect to Room: ${error.message}`);
                            });
                        }).catch(function (error) {
                            console.error('getUserMedia failed: ', error);
                        });
                    } else {
                        joinRoom([audioStream], mediaDevicesList);
                    }
                }).catch(function (error) {
                        console.error('getUserMedia failed: ', error);
                    }
                );
            } else if (videoconstraints !== false) {
                cordova.plugins.iosrtc.getUserMedia({
                    audio: false,
                    video: true
                }).then(function (videoStream) {
                    cordova.plugins.iosrtc.enumerateDevices().then(function (mediaDevicesList) {
                        try {
                            joinRoom([videoStream], mediaDevicesList);
                        } catch (e) {
                            console.error(e.name + ': ' + e.message);
                        }
                    }).catch(function (error) {
                        console.error(`Unable to connect to Room: ${error.message}`);
                    });
                }).catch(
                    function (error) {
                        console.error('getUserMedia failed: ', error);
                    });
            } else {
                cordova.plugins.iosrtc.enumerateDevices().then(function (mediaDevicesList) {
                    //try {
                    joinRoom((options.streams != null ? options.streams : []), mediaDevicesList);
                    //} catch (e) {
                    ////	console.error('error', e.message);
                    //}
                }).catch(function (error) {
                    console.error(`Unable to connect to Room: ${error.message}`);
                });
            }

        }).catch(function(err) {
            console.error(err.name + ": " + err.message);
        });
    }

    if(options.useCordovaPlugins && typeof cordova != 'undefined' && (ua.indexOf('iPad')!=-1||ua.indexOf('iPhone')!=-1||ua.indexOf('iPod')!=-1)) {
        var nativeLocalWebRTCPeerConnection = (function () {
            var iceQueue = [];

            function setOffer(message) {

                var description = new RTCSessionDescription({type: message.type, sdp: message.sdp});

                return localParticipant.RTCPeerConnection.setRemoteDescription(description).then(function () {
                    return localParticipant.RTCPeerConnection.createAnswer()
                        .then(function (answer) {

                            var localDescription = new RTCSessionDescription(answer);

                            return localParticipant.RTCPeerConnection.setLocalDescription(localDescription).then(function () {


                                var message = {
                                    type: "answer",
                                    sdp: localDescription
                                };
                                return iosrtcLocalPeerConnection.setAnswer(message).then(function () {

                                    for (let i in iceQueue) {
                                        if(iceQueue[i] != null) iosrtcLocalPeerConnection.addIceCandidate(iceQueue[i]);
                                        iceQueue[i] = null;
                                    }
                                });

                            });
                        })

                        .catch(function (error) {
                            console.error(error.name + ': ' + error.message);
                        });
                });
            }

            function setAnswer(message) {

                var description = new RTCSessionDescription(message.sdp);

                localParticipant.iosrtcRTCPeerConnection.setRemoteDescription(description);
                localParticipant.state = 'connected';
            }

            function createOffer() {
                var RTCPeerConnection = localParticipant.RTCPeerConnection;
                RTCPeerConnection.createOffer({'OfferToReceiveAudio': true, 'OfferToReceiveVideo': true})
                    .then(function (offer) {
                        var localDescription = new RTCSessionDescription(offer);
                        return RTCPeerConnection.setLocalDescription(localDescription).then(function () {
                            //callback(iosRTCPeerConnection.localDescription.sdp);
                            var message = {
                                type: "offer",
                                sdp: RTCPeerConnection.localDescription.sdp
                            }

                            iosrtcLocalPeerConnection.setOffer(message);

                        });
                    })
                    .catch(function (error) {
                        console.error(error.name + ': ' + error.message);
                    });
            }

            function addIceCandidate(message) {
                var candidate = new RTCIceCandidate({
                    candidate: message.candidate,
                    sdpMLineIndex: message.label,
                    sdpMid: message.sdpMid
                });
                localParticipant.RTCPeerConnection.addIceCandidate(candidate)
                    .catch(function (e) {
                        console.error(e.name +  ': ' + e.message);
                    });
            }

            function gotIceCandidate(event) {

                if (event.candidate) {

                    /*if (event.candidate.candidate.indexOf("relay") < 0) {
                        return;
                    }*/
                    var message = {
                        type: "candidate",
                        label: event.candidate.sdpMLineIndex,
                        sdpMid: event.candidate.sdpMid,
                        candidate: event.candidate.candidate,
                        id: event.candidate.sdpMid
                    };

                    //iceQueue.push(message);
                    iosrtcLocalPeerConnection.addIceCandidate(message);

                }
            }

            function trackReceived(e) {
                log('iosrtcRTCPeerConnection : trackReceived')
                var stream = e.streams[0];
                var track = e.track;
                log('iosrtcRTCPeerConnection : trackReceived : track ' + track.kind)

                function addTrack() {
                    var trackToAttach = new Track(track, localParticipant);
                    trackToAttach.stream = stream;
                    //localParticipant.videoStream = stream;

                    app.mediaManager.attachTrack(trackToAttach, localParticipant);


                }


                if(app.state == 'connected') {
                    addTrack();
                } else {
                    app.event.on('joined', function () {
                        addTrack();
                    });
                }
            }

            function createNativeLocalPeerConnection(callback) {
                var newPeerConnection = new window.RTCPeerConnection(pc_config);

                if (localParticipant.videoStream != null) newPeerConnection.addStream(localParticipant.videoStream);

                localParticipant.RTCPeerConnection = newPeerConnection;

                newPeerConnection.onaddstream = function (e) {
                    //streamReceived(e);
                };
                newPeerConnection.ontrack = function (e) {
                    trackReceived(e);
                };

                newPeerConnection.onicecandidate = function (e) {
                    gotIceCandidate(e);
                };

                newPeerConnection.onnegotiationneeded = function (e) {
                    if (newPeerConnection.connectionState == 'new' && newPeerConnection.iceConnectionState == 'new' && newPeerConnection.iceGatheringState == 'new') return;

                    createOffer();

                };

                if (callback != null) callback();

            }

            function removeRemoteStreams() {
                var localTracks = localParticipant.tracks;
                for (let t in localTracks) {
                    if(localTracks[t].stream != null) {
                        localTracks[t].stop();
                        localParticipant.RTCPeerConnection.removeStream(localTracks[t].stream);
                    }
                }
            }

            return {
                create: createNativeLocalPeerConnection,
                setOffer: setOffer,
                setAnswer: setAnswer,
                addIceCandidate: addIceCandidate,
                removeRemoteStreams: removeRemoteStreams
            }
        }())

        var iosrtcLocalPeerConnection = (function () {
            var iosrtcRTCPeerConnection = cordova.plugins.iosrtc.RTCPeerConnection;
            var iosrtcRTCIceCandidate = cordova.plugins.iosrtc.RTCIceCandidate;
            var iosrtcRTCSessionDescription = cordova.plugins.iosrtc.RTCSessionDescription;

            var iceQueue = [];
            var _negotiating = false;
            var _offerQueue = null;
            var _nativeStreams = [];

            function setAnswer(message) {

                var description = new iosrtcRTCSessionDescription(message.sdp);

                return localParticipant.iosrtcRTCPeerConnection.setRemoteDescription(description).then(function () {
                    for (let i in iceQueue) {
                        if(iceQueue[i] != null) nativeLocalWebRTCPeerConnection.addIceCandidate(iceQueue[i]);
                        iceQueue[i] = null;
                    }
                });

            }

            function addIceCandidate(message) {
                var candidate = new iosrtcRTCIceCandidate({
                    candidate: message.candidate,
                    sdpMLineIndex: message.label,
                    sdpMid: message.sdpMid
                });
                localParticipant.iosrtcRTCPeerConnection.addIceCandidate(candidate)
                    .catch(function (e) {
                        console.error(e.name + ': ' + e.message);
                    });
            }

            function gotIceCandidate(event) {

                if (event.candidate) {

                    var message = {
                        type: "candidate",
                        label: event.candidate.sdpMLineIndex,
                        sdpMid: event.candidate.sdpMid,
                        candidate: event.candidate.candidate,
                        id: event.candidate.sdpMid
                    };

                    //iceQueue.push(message);

                    nativeLocalWebRTCPeerConnection.addIceCandidate(message);

                }
            }

            function createOffer() {
                if(_negotiating == true) return;
                _negotiating = true
                var iosRTCPeerConnection = localParticipant.iosrtcRTCPeerConnection;
                iosRTCPeerConnection.createOffer({'OfferToReceiveAudio': true, 'OfferToReceiveVideo': true})
                    .then(function (offer) {

                        var localDescription = new iosrtcRTCSessionDescription(offer);
                        return iosRTCPeerConnection.setLocalDescription(localDescription).then(function () {
                            var message = {
                                type: "offer",
                                sdp: iosRTCPeerConnection.localDescription.sdp
                            }

                            return nativeLocalWebRTCPeerConnection.setOffer(message).then(function () {
                                _negotiating = false;

                                if(_offerQueue != null) {

                                    var newOffer = _offerQueue;
                                    _offerQueue = null;
                                    newOffer();
                                }
                            });

                        });
                    })
                    .catch(function (error) {
                        console.error(error.name + ': ' + error.message);
                    });
            }

            function setOffer(message) {
                var description = new iosrtcRTCSessionDescription({type: message.type, sdp: message.sdp});

                localParticipant.RTCPeerConnection.setRemoteDescription(description).then(function () {
                    localParticipant.RTCPeerConnection.createAnswer()
                        .then(function (answer) {
                            var localDescription = new RTCSessionDescription(answer);

                            return localParticipant.iosrtcRTCPeerConnection.setLocalDescription(localDescription).then(function () {
                                var message = {
                                    type: "answer",
                                    sdp: localDescription
                                };
                                nativeLocalWebRTCPeerConnection.setAnswer(message);
                            });
                        })

                        .catch(function (error) {
                            console.error(error.name + ': ' + error.message);
                        });
                });
            }

            function addStream(stream) {
                if (localParticipant.iosrtcRTCPeerConnection == null) return;

                var newStreamKind;
                var videoTracks = stream.getVideoTracks()
                var audioTracks = stream.getAudioTracks()
                if (videoTracks.length != 0 && audioTracks.length == 0)
                    newStreamKind = 'video';
                else if (audioTracks.length != 0 && videoTracks.length == 0) newStreamKind = 'audio';

                removeLocalNativeStreams(newStreamKind);

                let track = newStreamKind == 'video' ? videoTracks[0] : audioTracks[0];

                /*if(track.kind =='video' && 'ontrack' in localParticipant.iosrtcRTCPeerConnection) {
                    log('iosrtcRTCPeerConnection : add track')
                    if(_negotiating){
                        _offerQueue = function () {
                            localParticipant.iosrtcRTCPeerConnection.addTrack(track);
                        }
                    } else localParticipant.iosrtcRTCPeerConnection.addTrack(track);
                } else {*/
                log('iosrtcRTCPeerConnection : add stream')
                if(_negotiating){
                    _offerQueue = function () {
                        localParticipant.iosrtcRTCPeerConnection.addStream(stream);
                    }
                } else localParticipant.iosrtcRTCPeerConnection.addStream(stream);
                //}


                _nativeStreams.push(stream);
            }

            function removeLocalNativeStreams(kind) {
                var RTCLocalStreams = localParticipant.iosrtcRTCPeerConnection.getLocalStreams();
                for (let t in RTCLocalStreams) {
                    if(kind != null) {
                        let videoTracks = RTCLocalStreams[t].getVideoTracks();
                        let audioTracks = RTCLocalStreams[t].getAudioTracks();
                        var currentStreamkind;
                        if (videoTracks.length != 0 && audioTracks.length == 0)
                            currentStreamkind = 'video';
                        else if (audioTracks.length != 0 && videoTracks.length == 0)
                            currentStreamkind = 'audio';

                        if (currentStreamkind != kind) continue;
                    }

                    RTCLocalStreams[t].stop();
                    localParticipant.iosrtcRTCPeerConnection.removeStream(RTCLocalStreams[t]);
                }
            }

            function createIosrtcLocalPeerConnection(callback) {

                var iosRTCPeerConnection = new iosrtcRTCPeerConnection(pc_config);
                localParticipant.iosrtcRTCPeerConnection = iosRTCPeerConnection;

                iosRTCPeerConnection.onicecandidate = function (e) {
                    gotIceCandidate(e);
                };

                iosRTCPeerConnection.onnegotiationneeded = function (e) {
                    if (iosRTCPeerConnection.connectionState == 'new' && iosRTCPeerConnection.iceConnectionState == 'new' && iosRTCPeerConnection.iceGatheringState == 'new') return;
                    createOffer();
                };

                if (callback != null) callback();
            }

            return {
                create: createIosrtcLocalPeerConnection,
                createOffer: createOffer,
                setAnswer: setAnswer,
                setOffer: setOffer,
                addIceCandidate: addIceCandidate,
                addStream: addStream,
                removeLocalNativeStreams: removeLocalNativeStreams
            }
        }())
    }

    function enableiOSDebug() {
        var ua=navigator.userAgent;
        if(ua.indexOf('iPad')!=-1||ua.indexOf('iPhone')!=-1||ua.indexOf('iPod')!=-1) {
            console.stdlog = console.log.bind(console);

            console.log = function (txt) {

                if(!socket || socket && !socket.connected) return;

                try {
                    //originallog.apply(console, arguments);
                    var i, argument;
                    var argumentsString = '';
                    for (i = 1; argument = arguments[i]; i++){
                        if (typeof argument == 'object') {
                            argumentsString = argumentsString + ', OBJECT';
                        } else {
                            argumentsString = argumentsString + ', ' + argument;
                        }
                    }

                    socket.emit('Media/webrtc/log', txt + argumentsString + '\n');
                    console.stdlog.apply(console, arguments);
                    latestConsoleLog = txt + argumentsString + '\n';
                } catch (e) {

                }
            }
        }
        console.stderror = console.error.bind(console);

        console.error = function (txt) {

            if(!socket || socket && !socket.connected) return;

            try {
                var err = (new Error);
            } catch (e) {

            }

            try {
                var i, argument;
                var argumentsString = '';
                for (i = 1; argument = arguments[i]; i++){
                    if (typeof argument == 'object') {
                        argumentsString = argumentsString + ', OBJECT';
                    } else {
                        argumentsString = argumentsString + ', ' + argument;
                    }
                }

                var today = new Date();
                var dd = today.getDate();
                var mm = today.getMonth() + 1;

                var yyyy = today.getFullYear();
                if (dd < 10) {
                    dd = '0' + dd;
                }
                if (mm < 10) {
                    mm = '0' + mm;
                }
                var today = dd + '/' + mm + '/' + yyyy + ' ' + today.getHours() + ':' + today.getMinutes() + ':' + today.getSeconds();

                var errorMessage = "\n\n" + today + " Error: " + txt + ', ' +  argumentsString + "\nurl: " + location.origin + "\nline: ";

                if(typeof err != 'undefined' && typeof err.lineNumber != 'undefined') {
                    errorMessage = errorMessage + err.lineNumber + "\n " + ua+ "\n";
                } else if(typeof err != 'undefined' && typeof err.stack != 'undefined')
                    errorMessage = errorMessage + err.stack + "\n " + ua+ "\n";
                else errorMessage = errorMessage + "\n " + ua + "\n";
                socket.emit('Media/webrtc/errorlog', errorMessage);
                console.stderror.apply(console, arguments);
            } catch (e) {
                console.error(e.name + ' ' + e.message)
            }
        }

        window.onerror = function(msg, url, line, col, error) {
            if(socket == null) return;
            var extra = !col ? '' : '\ncolumn: ' + col;
            extra += !error ? '' : '\nerror: ' + error;

            var today = new Date();
            var dd = today.getDate();
            var mm = today.getMonth() + 1;

            var yyyy = today.getFullYear();
            if (dd < 10) {
                dd = '0' + dd;
            }
            if (mm < 10) {
                mm = '0' + mm;
            }
            var today = dd + '/' + mm + '/' + yyyy + ' ' + today.getHours() + ':' + today.getMinutes() + ':' + today.getSeconds();

            var errMessage = "\n\n" + today + " Error: " + msg + "\nurl: " + url + "\nline: " + line + extra + "\nline: " + ua;

            socket.emit('Media/webrtc/errorlog', errMessage);
        }

    }

    app.init = function(callback, oldLocalParticipant){
        app.state = 'connecting';
        log('app.init')
        log('initWithNodeJs');

        var findScript = function (src) {
            var scripts = document.getElementsByTagName('script');
            for (let i=0; i<scripts.length; ++i) {
                var srcTag = scripts[i].getAttribute('src');
                if (srcTag && srcTag.indexOf(src) != -1) {
                    return true;
                }
            }
            return null;
        };

        var ua=navigator.userAgent;
        if(ua.indexOf('Android')!=-1||ua.indexOf('Windows Phone')!=-1||ua.indexOf('iPhone')!=-1||ua.indexOf('iPod')!=-1) {
            _isMobile=true;
            app.views.isMobile(true);
            app.views.updateOrientation();
        } else app.views.isMobile(false);

        async function onConnect() {
            log('initWithNodeJs: connected', socket);

            app.event.dispatch('connected');

            if(app.state == 'reconnecting') {
                app.state = 'connected';
                log('initWithNodeJs: socket: RECONNECTED')
                localParticipant.oldSids.push(localParticipant.sid);
                if(limitedTransport){if(Q.Media.WebRTC.LimitedTransport&&limitedTransport instanceof Q.Media.WebRTC.LimitedTransport){limitedReconnectIntent={audio:app.localMediaControls.micIsEnabled()&&localParticipant.audioTracks().length>0,video:app.localMediaControls.cameraIsEnabled()&&localParticipant.tracks.some(t=>t.kind==='video'&&!t.screensharing)};limitedAudioGeneration=null;limitedVideoGeneration=null;limitedJoinPending=false;}limitedTransport.close();limitedTransport=null; for(const p of roomParticipants.slice()) if(!p.isLocal)p.remove();}
                localParticipant.sid=socket.id;
                socket.emit('Media/webrtc/joined', {
                    username:localParticipant.identity, 
                    topology: options.topology, limitedProtocol: options.useCordovaPlugins || !Q.Media.WebRTC.LimitedTransport ? 0 : 5,
                    sid:socket.id, 
                    oldSids:localParticipant.oldSids, 
                    room:options.roomName, 
                    roomStartTime: options.roomStartTime, 
                    roomPublisher: options.roomPublisher, 
                    isiOS: _isiOS, 
                    info: _localInfo,
                    presencePing: true //this client answers Media/webrtc/presencePing
                });
                localParticipant.sid = socket.id;
                return;
            }

            //enableiOSDebug();
            log('initWithNodeJs: socket: connected: ' + socket.connected + ',  app.state: ' +  app.state);
            log('initWithNodeJs: socket: localParticipant', localParticipant, oldLocalParticipant);
            if(localParticipant == null && oldLocalParticipant == null) {
                log('initWithNodeJs: socket: if1');
                localParticipant = LocalParticipant.create({
                    sid: socket.id,
                    identity: options.username,
                    online: true
                });
                roomParticipants.push(localParticipant);
            } else if(oldLocalParticipant != null) {
                log('initWithNodeJs: switchRoom');

                oldLocalParticipant.sid = socket.id;
                localParticipant = oldLocalParticipant;
                roomParticipants.push(localParticipant);
            }

            if(options.useCordovaPlugins && typeof cordova != 'undefined' && _isiOS) {
                iosrtcLocalPeerConnection.create(function () {
                    nativeLocalWebRTCPeerConnection.create(function () {
                        iosrtcLocalPeerConnection.createOffer();
                    })
                });
            }

            if(socket.connected && app.state == 'connecting') initOrConnectWithNodeJs(callback);
        }

        var connect = function (io, old) {
            log('initWithNodeJs: connect', options.nodeServer);

            //let io = io('/webrtc');
            Q.Socket.connect('/webrtc', options.nodeServer, null, {
                //transports: ['websocket'],
                // path: options.roomName,
                //'force new connection': true,
                forceNew: true,
                /* channel:'webrtc',
                 publish_key:'webrtc_test',
                 subscribe:'webrtc_test',*/
                reconnection: true,
                reconnectionDelay: 1000,
                reconnectionDelayMax: 5000,
                reconnectionAttempts: 100,
                earlyCallback: function (qs) {
                    socket = qs.socket;
                    socket.on('connect', onConnect);

                    socket.io.on('connect_error', function(e) {
                        log('initWithNodeJs: connect_error');
                        app.event.dispatch('connectError');
                        log('Connection failed');
                        console.error(e);
                    });
    
                    socket.io.on('reconnect_failed', function(e) {
                        log('initWithNodeJs: reconnect_failed');
                        log(e)
                        app.event.dispatch('reconnectError');
                    });
                    socket.io.on('reconnect_attempt', function(e) {
                        log('initWithNodeJs: reconnect_attempt');
                        log('reconnect_attempt', e)
                        app.state = 'reconnecting';
                        app.event.dispatch('reconnectAttempt', e);
                    });
                }
            });

        }

        log('initWithNodeJs: find socket.io');

        if(typeof options.socket != null) {
            log('initWithNodeJs: use options.socket');
            connect(options.socket, true);
        } else if(findScript('socket.io.js') && typeof io != 'undefined') {
            log('initWithNodeJs: use existing');
            connect(io);
        } else {
            log('initWithNodeJs: add socket.io');

            var url = 'https://cdnjs.cloudflare.com/ajax/libs/socket.io/4.5.1/socket.io.js'
            /*var xhr = new XMLHttpRequest();

            xhr.open('GET', url, true);

            xhr.onload = function(e) {
                var script = e.target.response || e.target.responseText;
                if (e.target.readyState === 4) {
                    switch( e.target.status) {
                        case 200:
                            eval.apply( window, [script] );
                            connect(io);
                            break;
                        default:
                            console.error("ERROR: script not loaded: ", url);
                    }
                }
            }
            xhr.send();*/

            var script = document.createElement('script');
			script.onload = function () {
				requirejs([url], function (io) {
					window.io = io;
					connect(io);
				});
			};
			script.src = 'https://requirejs.org/docs/release/2.2.0/minified/require.js';

			document.head.appendChild(script);

        }


        if(typeof screen != 'undefined' && screen.orientation != null) {
            screen.orientation.addEventListener("change", function() {
                if(_isMobile) app.views.updateOrientation();
            });
        }

        window.addEventListener("resize", function() {
            setTimeout(function () {
                if(_isMobile) app.views.updateOrientation();
            }, 1000);
        });
    }

    app.switchFrom = function(localParticipant, callback){
        app.state = 'connecting';
        log('app.switchFrom')
        log('app.switchFrom localParticipant', localParticipant.audioTracks())
        app.init(callback, localParticipant);
    }

    app.switchTo = function(publisherId, streamName){
        log('app.switchTo')
        return new Promise(function (resolve, reject) {
            var currentStreams = localParticipant.tracks.map(function (track) {
                return track.stream.clone();
            })
            var prevLocalParticipant = localParticipant.sid;
            var prevRoomId = options.roomName;

            var initOptions = Object.assign({}, options, {topology:'auto'});
            initOptions.roomName = streamName;
            initOptions.roomPublisher = publisherId;
            initOptions.streams = [];
            initOptions.startWith = {
                audio: app.localMediaControls.micIsEnabled(),
                video: app.localMediaControls.cameraIsEnabled()
            };
            log('app.switchTo 2 initOptions', initOptions)

            var newConferenceInstance = new Q.Media.WebRTCRoomClient(initOptions);
            app.event.dispatch('beforeSwitchRoom', {
                newWebrtcSignalingLibInstance: newConferenceInstance, 
                roomName: streamName
            });

            //newConferenceInstance.mediaManager.canvasComposer = app.mediaManager.canvasComposer;
            //newConferenceInstance.mediaManager.canvasComposer.videoComposer.refreshEventListeners(newConferenceInstance);
            //newConferenceInstance.mediaManager.canvasComposer.audioComposer.mix();
            //newConferenceInstance.mediaManager.fbLive = app.mediaManager.fbLive;
            //newConferenceInstance.mediaManager.fbLive.updateRoomInstance(newConferenceInstance);
            newConferenceInstance.mediaManager.localRecorder = app.mediaManager.localRecorder;
            //newConferenceInstance.mediaManager = app.mediaManager;
            //newConferenceInstance.mediaManager.canvasComposer.videoComposer.refreshEventListeners(newConferenceInstance);

            //newConferenceInstance.init();
            log('app.switchTo 3')

            newConferenceInstance.switchFrom(localParticipant);
            log('app.switchTo 4')

            newConferenceInstance.event.on('initNegotiationEnded', function (roomParticipants) {
                log('app.switchTo: initNegotiationEnded')
                newConferenceInstance.roomSwitched({prevParticipantId:prevLocalParticipant, prevRoom:prevRoomId});
                app.disconnect(true);
            });

            app.event.dispatch('switchRoom', {roomName: streamName});

            resolve(newConferenceInstance);
        });
    }

    app.roomSwitched = function(info) {
        socket.emit('Media/webrtc/roomSwitched', info);
    }

    app.disconnect = function (switchRoom, byLocalUser) {
        log('app.disconnect', switchRoom)
        if(app.sendOnlineStatusInterval != null) {
            clearInterval(app.sendOnlineStatusInterval);
            app.sendOnlineStatusInterval = null;
        }
        if(app.videoQuality) {
            app.videoQuality.stop();
        }
        app.event.dispatch('beforeDisconnect', {
            roomIsSwitching: switchRoom,
            byLocalUser: byLocalUser
        });

        if(limitedTransport){limitedTransport.close();limitedTransport=null;}
        limitedAudioGeneration=null;limitedVideoGeneration=null;limitedJoinPending=false;limitedReconnectIntent=null;
        if(!switchRoom && options.notForUsingTracks && options.notForUsingTracks.length != 0) {
            for (let i in options.notForUsingTracks) {
                options.notForUsingTracks[i].stop();
            }
        }

        for(let p = roomParticipants.length - 1; p >= 0; p--){
            log('app.disconnect for', roomParticipants[p], roomParticipants[p].isLocal)

            if(!roomParticipants[p].isLocal) {
                if (roomParticipants[p].RTCPeerConnection != null) roomParticipants[p].RTCPeerConnection.close();
                if (roomParticipants[p].iosrtcRTCPeerConnection != null) roomParticipants[p].iosrtcRTCPeerConnection.close();
            }

            if((!roomParticipants[p].isLocal && switchRoom) || !switchRoom) {
                roomParticipants[p].online = false;
                roomParticipants[p].remove();
            }
        }

        if(socket != null) {
            socket.disconnect();
            delete Q.Socket.getAll()['/webrtc']
        }
        app.event.dispatch('disconnected');
        app.event.destroy();
        app.state = 'disconnected';
    }

    function determineBrowser(ua) {
        var ua= navigator.userAgent, tem,
            M= ua.match(/(opera|chrome|safari|firefox|msie|trident(?=\/))\/?\s*(\d+)/i) || [];
        if(/trident/i.test(M[1])){
            tem=  /\brv[ :]+(\d+)/g.exec(ua) || [];
            return 'IE '+(tem[1] || '');
        }
        if(M[1]=== 'Chrome'){
            tem= ua.match(/\b(OPR|Edge?)\/(\d+)/);
            if(tem!= null) return tem.slice(1);
        }
        M= M[2]? [M[1], M[2]]: [navigator.appName, navigator.appVersion, '-?'];
        if((tem= ua.match(/version\/(\d+)/i))!= null) M.splice(1, 1, tem[1]);
        return M;
    }    

    function log(text) {
        if(options.debug === false) return;
        var args = Array.prototype.slice.call(arguments);
        var params = [];

        if (window.performance) {
            var now = (window.performance.now() / 1000).toFixed(3);
            params.push(now + ": " + args.splice(0, 1));
            params = params.concat(args);
            console.log.apply(console, params);
        } else {
            params.push(text);
            params = params.concat(args);
            console.log.apply(console, params);
        }
    }

    return app;
}
