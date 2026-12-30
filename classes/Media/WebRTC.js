"use strict";
/*jshint node:true */
/**
 * WebRTC class
 * @module Media
 * @main Media
 */
const Q = require('Q');
const fs = require('fs');
const { PassThrough } = require('stream');
const path = require('path');
const gfs = require('graceful-fs');

var express = require('express');
var app = express();
app.set('view engine', 'ejs');


const Streams_Avatar = Q.require('Streams/Avatar');
const Users = Q.require('Users');

const child_process = require('child_process');
const appDir = path.dirname(require.main.filename) + '/../../';
const appName =  Q.Config.get(['Q','app']);

/**
 * Static methods for WebRTC
 * @class WebRTC
 * @static
 */
function WebRTC() {

}

/**
 * Start internal listener for WebRTC
 * @method listen
 * @static
 * @param {Object} options={} So far no options are implemented.
 * @return {Users.Socket|null} The socket if connected, otherwise null
 */
WebRTC.listen = function () {

	if (WebRTC.listen.result) {
		return WebRTC.listen.result;
	}

	// Start external socket server
	var node = Q.Config.get(['Q', 'node']);
	if (!node) {
		return false;
	}
	var pubHost = Q.Config.get(['Media', 'node', 'host'], Q.Config.get(['Q', 'node', 'host'], null));
	var pubPort = Q.Config.get(['Media', 'node', 'port'], Q.Config.get(['Q', 'node', 'port'], null));
	var internalHost = Q.Config.get(['Media', 'nodeInternal', 'host'], Q.Config.get(['Q', 'nodeInternal', 'host'], null));
	var internalPort = Q.Config.get(['Media', 'nodeInternal', 'port'], Q.Config.get(['Q', 'nodeInternal', 'port'], null));

	if (pubHost === null) {
		throw new Q.Exception("Media: Missing config field: Streams/node/host");
	}
	if (pubPort === null) {
		throw new Q.Exception("Media: Missing config field: Streams/node/port");
	}

    /**
	 * @property socketServer
	 * @type {SocketNamespace}
	 * @private
	 */
	var socket = Q.Socket.listen({
		host: pubHost,
		port: pubPort,
		https: Q.Config.get(['Q', 'node', 'https'], false) || {},
	});
    var internalSever = Q.servers[internalPort][internalHost];

    if (!socket || !socket.io) {
        return null;
    }
    
    var expressApp = internalSever.attached.express;

    require('./WebRTC/WebcastServer')(socket);

    var _debug = Q.Config.get(['Media', 'webrtc', 'debug'], {});
    var io = socket.io;
    var webrtcNamespace = io.of('/webrtc');

    Q.plugins.Media.WebRTC.rooms = {};

    /**
     *
     *
     * @param {string} messageType Media/livestream/start or Media/livestream/stop
     * @param {object} options
     * @param {Streams_Stream} options.streamToPostTo Media/webrtc/livestream stream to which the message is posted
     * @param {string} options.asUserId id of user by which the message is supposed to be posted
     * @param {string} options.cookie cookie of the user who posts the message (client.handshake.headers.cookie)
     * @return {*}
     */
    Q.plugins.Media.WebRTC.postLivestreamStartOrStopMessage = function (messageType, options) {
        let streamToPostTo = options.streamToPostTo, asUserId = options.asUserId, cookie = options.cookie;
        return new Promise(function (resolve, reject) {
            Q.plugins.Media.WebRTC.getCommunityAvatarInfo(asUserId).then(function (communityLogo) {
                Q.plugins.Media.WebRTC.getUserAvatarInfo(asUserId)
                .then(function (avatarInfo) {

                    if(messageType === 'Media/livestream/stop') {
                        streamToPostTo.setAttribute('endTime', +Date.now());
                        streamToPostTo.save();
                    } else {
                        //reset viewers number
                        streamToPostTo.setAttribute('audience', 0);
                        streamToPostTo.save();
                    }

                    streamToPostTo.post(asUserId, {
                        type: messageType,
                        instructions: JSON.stringify({
                            streamTitle: streamToPostTo.fields.title,
                            logoInfo: communityLogo,
                            avatarInfo: avatarInfo,
                            joinUrl: streamToPostTo.url()
                        }),
                    }, function (err) {
                        if (err) {
                            console.error('posting error: Error while posting Media/livestream/start message');
                            reject(err);
                            return;
                        }

                        let data = {
                            cmd: 'postMessageToWebRTCStream',
                            messageType: messageType,
                            livestreamPublisherId: streamToPostTo.fields.publisherId,
                            livestreamStreamName: streamToPostTo.fields.name,
                        };
                        var headers = {
                            'user-agent': 'Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US; rv:1.8.1.9) Gecko/20071025 Firefox/2.0.0.9',
                            'cookie': cookie
                        };

                        Q.Utils.queryExternal('Media/webrtc', data, null, headers, function (err, response) {

                        });
                        resolve();
                    });

                }).catch(function (err) {
                    reject(err);
                })
            }).catch(function (err) {
                reject(err);
            })
            
        })
    }

    Q.plugins.Media.WebRTC.getUserAvatarInfo =  function (userId) {
        return new Promise(function(resolve, reject) {
            Streams_Avatar.fetch(userId, userId, function (err, avatar) {
                if (err) {
                    console.error('posting error: Error while posting Media/livestream/start message');
                    console.error(err);
                    reject(err);
                }
                let info = {};
                if(avatar.fields.icon != null) {
                    info.src = Users.iconUrl(avatar.fields.icon, 80);
                }
    
                info.displayName = avatar.displayName();

                resolve(info);
            });
        })
    }

    Q.plugins.Media.WebRTC.getCommunityAvatarInfo =  function () {
        return new Promise(function(resolve, reject) {
            let communityId = Q.plugins.Users.communityId();
            Streams_Avatar.fetch(communityId, communityId, function (err, avatar) {
                if (err) {
                    console.error('posting error: Error while posting Media/livestream/start message');
                    console.error(err);
                    reject(err);
                }
                let info = {};
                if(avatar.fields.icon != null) {
                    info.src = Users.iconUrl(avatar.fields.icon, 80);
                }
    
                info.displayName = avatar.displayName();

                resolve(info);
            });
        })
    }
    /**
     * Puts socket client (WebRTC participant) into waiting room (forces client disconnect from socket server)
     * @param {Object} params - The parameters object.
     * @param {string} params.roomPublisherId - user id (within Qbix's users) of user/publisher of WebRTC room (stream's publisherId)
     * @param {string} params.roomId - room id (Qbix's stream's name) to which WebRTC participant is connected
     * @param {string} params.userId - user id (within Qbix's users) that must be put into waiting room
     * @param {string} params.soocketRoomId - id of room within socket.io (has next pattern: params.roomPublisherId + '_' + params.roomId)
     * @returns {Promise<Object>} A promise that resolves when user is put into waiting room
     */
    Q.plugins.Media.WebRTC.putInWaitingRoom = function (params) {
        return new Promise(function (resolve, reject) {
            if (!params.roomPublisherId || !params.roomId || !params.userId || !params.soocketRoomId) {
                return reject('Next params are required: roomPublisherId, roomId, userId, soocketRoomId');
            }

            Q.plugins.Streams.fetchOne(params.roomPublisherId, params.roomPublisherId, 'Media/webrtc/' + params.roomId, function (err, stream) {

                if (err || !stream) {
                    return reject('Error while fetching stream of WebRTC room');
                }

                if (!stream.testAdminLevel('manage')) {
                    return reject('No permissions to do action');;
                }

                stream.post(params.roomPublisherId, {
                    type: 'Media/webrtc/left'
                }, function (err) {
                    if (err) {
                        console.log('Something went wrong when posting Media/webrtc/left')
                    }
                });

                stream.leave({ userId: params.userId }, async function () {
                    var webrtcNamespace = io.of('/webrtc');
                    const clients = await webrtcNamespace.in(params.soocketRoomId).fetchSockets();

                    for (let i in clients) {
                        let socketClient = clients[i];
                        if (socketClient.userPlatformId == params.userId) {                            
                            //send message to client forcing him to dicsconnect from WebRTC room by himself
                            socketClient.emit('Media/webrtc/leave'); 

                            //seinding message to other clients with instruction to stop receiving media from the user who was put in waiting room
                            socketClient.broadcast.to(params.soocketRoomId).emit('Media/webrtc/participantDisconnected', socketClient.client.id);

                            //disconnect user from signaling server so he will not receive new media tracks from other participants
                            socketClient.disconnect();
                        }
                    }

                    resolve();
                });
            });
        });
    };

    expressApp.post('/Q/webrtc', Webrtc_request_handler);

    // Q_Utils::sendToNode() posts to /Q/node, which dispatches by Q/method.
    Q.listen().addMethod('Media/webrtc/removeParticipant', function (parsed) {
        var socketRoom = parsed.publisherId + '_' + String(parsed.streamName).split('/').pop();
        var sockets = Q.getObject([socketRoom, parsed.userId], Q.plugins.Media.WebRTC.rooms) || {};
        Object.keys(sockets).forEach(function (id) {
            sockets[id].emit('Media/webrtc/removed');
            // the disconnect handler tells everyone else to drop this peer
            sockets[id].disconnect(true);
        });
    });
    
    function Webrtc_request_handler(req, res, next) {
        var parsed = req.body;
        if (!Q.Utils.validate(req.body)) {
            return;
        }
        if (!req.internal || !req.validated
        || !parsed || !parsed['Q/method']) {
            return next();
        }
        handleInternal(parsed);
        return next();
    }

    // Q_Utils::sendToNode() posts to /Q/node, which dispatches by Q/method.
    [
        'Media/webrtc/updateAccess',
        'Media/webrtc/turnLimitsOnOrOff',
        'Media/webrtc/updateLimits',
        'Media/webrtc/putInWaitingRoom',
        'Media/livestream/reminders'
    ].forEach(function (method) {
        Q.listen().addMethod(method, handleInternal);
    });

    function handleInternal(parsed) {
        switch (parsed['Q/method']) {
            case 'Media/webrtc/updateAccess':
                var roomId = parsed.roomId;
                var userId = parsed.userId;
                var newAccess = parsed.newAccess;
                newAccess.personalAccess = newAccess.personalAccess == true ? true : false;
                newAccess.isCohost = newAccess.isCohost == true ? true : false;
                newAccess.isAdmin = newAccess.isAdmin == true ? true : false;
                if(!WebRTC.rooms[roomId] || !WebRTC.rooms[roomId][userId] || !newAccess) {
                    return;
                }

                for (let client in WebRTC.rooms[roomId][userId]) {
                    if (Object.prototype.hasOwnProperty.call(WebRTC.rooms[roomId][userId], client)) {
                        WebRTC.rooms[roomId][userId][client]['access'] = newAccess;
                    }
                }

                break;
            case 'Media/webrtc/turnLimitsOnOrOff':
                var roomId = parsed.roomId;
                var action = parsed.action;
                if(!WebRTC.rooms[roomId]) {
                    return;
                }

                // A room in limited mode cannot run without limits; turning them off applies when it restarts.
                for (let i in WebRTC.roomsWithLimits) {
                    if (WebRTC.roomsWithLimits[i].id == roomId && require('./WebRTC/limitedAtomic').get(WebRTC.roomsWithLimits[i])) {
                        return;
                    }
                }

                let limitsManager = require('./WebRTC/limitsManager')(socket, io);

                if(action == 'on') {
                    for (let userId in WebRTC.rooms[roomId]) {
                        for (let client in WebRTC.rooms[roomId][userId]) {
                            if (Object.prototype.hasOwnProperty.call(WebRTC.rooms[roomId][userId], client)) {
                                // the person may leave before this resolves, so keep the socket
                                let participantSocket = WebRTC.rooms[roomId][userId][client];
                                // large-room (limited) allocation is managed separately
                                if (participantSocket.limitedAtomic || !participantSocket.username) {
                                    continue;
                                }
                                limitsManager.init(participantSocket, io, roomId).then(function (limitsInfo) {
                                    participantSocket.emit('Media/webrtc/limitsTurnedOn', limitsInfo);
                                });
                            }
                        }
                    }
                } else {
                    for (let i in WebRTC.roomsWithLimits) {
                        if(WebRTC.roomsWithLimits[i].id == roomId) {
                            WebRTC.roomsWithLimits[i].remove();
                            break;
                        }
                    }

                    for (let userId in WebRTC.rooms[roomId]) {
                        for (let client in WebRTC.rooms[roomId][userId]) {
                            if (Object.prototype.hasOwnProperty.call(WebRTC.rooms[roomId][userId], client)) {
                                if (WebRTC.rooms[roomId][userId][client].unsubscribeLimitsHandlers) {
                                    WebRTC.rooms[roomId][userId][client].unsubscribeLimitsHandlers();
                                }
                                WebRTC.rooms[roomId][userId][client].webrtcRoom = null;
                                WebRTC.rooms[roomId][userId][client].webrtcParticipant = null;
                                WebRTC.rooms[roomId][userId][client].emit('Media/webrtc/limitsTurnedOff');
                            }
                        }
                    }
                }

                break;
            case 'Media/webrtc/updateLimits':
                var roomId = parsed.roomId;
                var limits = parsed.limits || {};
                // PHP posts these form-encoded, so they arrive as strings
                ['video', 'audio', 'minimalTimeOfUsingSlot', 'timeBeforeForceUserToDisconnect'].forEach(function (k) {
                    limits[k] = (limits[k] == null || limits[k] === '') ? null : Number(limits[k]);
                });
                limits.active = !!Number(limits.active);
                if(!WebRTC.rooms[roomId]) {
                    return;
                }
                var liveLimits = limits;
                for (let i in WebRTC.roomsWithLimits) {
                    let room = WebRTC.roomsWithLimits[i];
                    if(room.id == roomId) {
                        let atomic = require('./WebRTC/limitedAtomic').get(room);
                        let newLimits = {
                            active: limits.active,
                            audio: limits.audio,
                            video: limits.video,
                            screen: limits.screen,
                            minimalTimeOfUsingSlot: limits.minimalTimeOfUsingSlot,
                            timeBeforeForceUserToDisconnect: limits.timeBeforeForceUserToDisconnect,
                            timeLimits: true //always on, see timeLimitsOn() in WebRTC/limitsManager.js
                        };
                        if (atomic) {
                            // Limited mode: the allocator takes the new slot counts at once (people waiting
                            // get the new slots; with fewer slots the newest holders are turned off).
                            // Empty screen slots mean "same as video slots", as when the room starts.
                            let oldLimits = room.limits;
                            newLimits.audio = Number(newLimits.audio);
                            newLimits.video = Number(newLimits.video);
                            if (newLimits.screen != null) newLimits.screen = Number(newLimits.screen);
                            room.limits = newLimits;
                            let screen = newLimits.screen != null ? newLimits.screen : newLimits.video;
                            if (!atomic.setLimits({audio: newLimits.audio, video: newLimits.video, screen: screen})) {
                                // invalid counts: keep the old ones (time settings still apply)
                                room.limits = newLimits = Object.assign({}, newLimits, {
                                    audio: oldLimits.audio, video: oldLimits.video, screen: oldLimits.screen
                                });
                            }
                        } else {
                            room.limits = newLimits;
                        }
                        liveLimits = newLimits;
                        break;
                    }
                }

                for (let userId in WebRTC.rooms[roomId]) {
                    for (let client in WebRTC.rooms[roomId][userId]) {
                        if (Object.prototype.hasOwnProperty.call(WebRTC.rooms[roomId][userId], client)) {
                            WebRTC.rooms[roomId][userId][client].emit('Media/webrtc/limitsUpdated', liveLimits);
                        }
                    }
                }

                break;
            case 'Media/webrtc/putInWaitingRoom':
                Q.plugins.Media.WebRTC.putInWaitingRoom({
                    roomPublisherId: parsed.roomPublisherId,
                    userId: parsed.userId,
                    roomId: parsed.roomId,
                    soocketRoomId: parsed.soocketRoomId,
                }).catch(function (e) {
                    console.log('Media/webrtc/putInWaitingRoom:', e);
                });
                break;
            case 'Media/livestream/reminders':
                let stream = Q.plugins.Streams.Stream.construct(JSON.parse(parsed.stream), true);
                let participant = new Q.plugins.Streams.Participant(JSON.parse(parsed.participant));
                let msg = Q.plugins.Streams.Message.construct(JSON.parse(parsed.msg), true);
				msg.fillMagicFields();

                stream.notify(participant, 'Media/livestream/reminder', msg, function(err) {
                    if (err) {
                        console.error(err);
                    }
                });
                break;
            default:
                break;
        }
    }

    require('./WebRTC/streaming')(io);
    require('./WebRTC/recording')(io);


    webrtcNamespace.on('connection', function(socket) {
        require('./WebRTC/clientsManager')(socket, io, expressApp);

        require('./WebRTC/signaling')(socket, io, expressApp);

        require('./WebRTC/localRecording')(socket, io);

        //if( socket.handshake.query.limitsEnabled) require('./WebRTC/limitsManager')(socket, io);

        socket.on('Media/webrtc/log', function (message) {});

        socket.on('Media/webrtc/errorlog', function (message) {});

        socket.on('Media/webrtc/errorlog_timeout', function (message) {});

    });

    return WebRTC.listen.result = {
		socket: socket
	};

}

WebRTC.listen.options = {};

module.exports = WebRTC;