function WebcastServer(socket) {
    const Q = require('Q');
    const Streams = Q.require('Streams');
    let _debug = true;

    const io = socket.io;

    var log = console.log.register('Q.Media.Webcast');

    /**
     * Static methods for Broadcast
     * @class WebRTC
     * @static
     */
    function Broadcast() {}
    Broadcast.rooms = [];

    function eventSystem() {

        var events = {};

        var CustomEvent = function (eventName) {

            this.eventName = eventName;
            this.callbacks = [];

            this.registerCallback = function (callback) {
                this.callbacks.push(callback);
            }

            this.unregisterCallback = function (callback) {
                const index = this.callbacks.indexOf(callback);
                if (index > -1) {
                    this.callbacks.splice(index, 1);
                }
            }

            this.fire = function (data) {
                const callbacks = this.callbacks.slice(0);
                callbacks.forEach((callback) => {
                    callback(data);
                });
            }
        }

        var dispatch = function (eventName, data) {
            if (!doesHandlerExist(eventName)) {
                return;
            }

            const event = events[eventName];
            if (event) {
                event.fire(data);
            }
        }

        var on = function (eventName, callback) {
            let event = events[eventName];
            if (!event) {
                event = new CustomEvent(eventName);
                events[eventName] = event;
            }
            event.registerCallback(callback);
        }

        var off = function (eventName, callback) {
            const event = events[eventName];
            if (event && event.callbacks.indexOf(callback) > -1) {
                event.unregisterCallback(callback);
                if (event.callbacks.length === 0) {
                    delete events[eventName];
                }
            }
        }

        var doesHandlerExist = function (eventName) {
            if (events[eventName] != null && events[eventName].callbacks.length != 0) return true;
            return false;
        }

        return {
            dispatch: dispatch,
            on: on,
            off: off,
        }
    }

    // Fan-out of the relay tree. Every hop decodes and re-encodes (or re-sends) the stream, so a
    // shallow tree means less delay and less quality loss. Configure in Media/webrtc/broadcast.
    var _treeConfig = Q.Config.get(['Media', 'webrtc', 'broadcast'], {}) || {};
    function _cfg(name, fallback) {
        return _treeConfig[name] != null ? _treeConfig[name] : fallback;
    }

    /**
     * The relay tree of one room. Viewers closest to the publisher should be, in this order:
     * those who asked to speak (they hear what is said with the least delay and can reply in real time),
     * those with more upload (they can feed 2 or 3 viewers, which keeps the tree shallow),
     * and those who show the stream larger (sizes then only shrink going down, so no viewer
     * downloads or re-encodes a larger stream than it shows just to pass it on).
     * New viewers take the free slot closest to the publisher; every few seconds the tree makes at most
     * one move toward that order. A move attaches the new connection first and closes the old one
     * a few seconds later, so the picture does not stop.
     * @class Tree
     * @private
     */
    var Tree = {};

    Tree.capacityOf = function (room, p) {
        if (p.role == 'publisher') return room.maxRootChildren;
        if (p.uplinkKbps != null) {
            return Math.max(0, Math.min(room.maxRelayChildren, Math.floor(p.uplinkKbps * 0.8 / room.streamKbps)));
        }
        var type = p.info && p.info.connectionType;
        if (type == 'cellular') return room.maxMobileChildren;
        if (type == 'wifi' || type == 'ethernet') return room.maxChildren;
        if (p.info && p.info.isMobile) return room.maxMobileChildren;
        return room.maxChildren;
    };

    Tree.alive = function (room, p) {
        return !!p && p.online !== false && room.participants.indexOf(p) != -1;
    };

    // whether ancestor relays (directly or not) to p; follows every donor, since a viewer being moved has two for a moment
    Tree.isAncestor = function (ancestor, p) {
        var seen = [];
        var stack = (p.donors || []).slice();
        while (stack.length) {
            var d = stack.pop();
            if (d == ancestor) return true;
            if (seen.indexOf(d) != -1) continue;
            seen.push(d);
            stack.push.apply(stack, d.donors || []);
        }
        return false;
    };

    // hops from p up to the top of its branch, and whether that top is a live publisher
    Tree.pathToRoot = function (room, p) {
        var depth = 0;
        var current = p;
        var seen = [];
        while (current.donors && current.donors.length && seen.indexOf(current) == -1) {
            seen.push(current);
            current = current.donors[0];
            depth++;
        }
        return { depth: depth, reachesPublisher: current.role == 'publisher' && Tree.alive(room, current) };
    };

    Tree.attach = function (donor, receiver) {
        log('tree: attach ' + receiver.id + ' <- ' + donor.id);
        donor.receivers.push(receiver);
        receiver.donors.push(donor);
        broadcastNamespace.to(donor.id).emit('Media/broadcast/participantConnected', {
            broadcastRole: 'receiver',
            username: receiver.username,
            sid: receiver.id,
            info: receiver.info,
            fromSid: receiver.id
        });
    };

    Tree.detach = function (donor, receiver) {
        log('tree: detach ' + receiver.id + ' <- ' + donor.id);
        var i = donor.receivers.indexOf(receiver);
        if (i != -1) donor.receivers.splice(i, 1);
        i = receiver.donors.indexOf(donor);
        if (i != -1) receiver.donors.splice(i, 1);
        broadcastNamespace.to(donor.id).emit('Media/broadcast/detach', { sid: receiver.id });
        broadcastNamespace.to(receiver.id).emit('Media/broadcast/detach', { sid: donor.id });
    };

    // the best place for a viewer: the free slot closest to the publisher on a branch that reaches it,
    // preferring participants with more slots, then fewer viewers already. Unless strict, when every slot
    // is taken a participant with at least one slot may take one viewer more than its slots, so nobody
    // waits; moves made only to improve the order are strict.
    Tree.bestSlot = function (room, receiver, exclude, strict) {
        var pick = function (overflow) {
            var best = null;
            for (var i = 0; i < room.participants.length; i++) {
                var p = room.participants[i];
                if (p == receiver || p == exclude || !Tree.alive(room, p) || Tree.isAncestor(receiver, p)) continue;
                var cap = Tree.capacityOf(room, p);
                var limit = overflow ? (cap > 0 ? cap + 1 : 0) : cap;
                if (p.receivers.length >= limit) continue;
                var path = Tree.pathToRoot(room, p);
                if (!path.reachesPublisher) continue;
                var c = { participant: p, depth: path.depth, cap: cap, load: p.receivers.length };
                if (!best || c.depth < best.depth
                    || (c.depth == best.depth && c.cap > best.cap)
                    || (c.depth == best.depth && c.cap == best.cap && c.load < best.load)) {
                    best = c;
                }
            }
            return best;
        };
        return pick(false) || (strict ? null : pick(true));
    };

    Tree.findDonor = function (room, receiver) {
        var best = Tree.bestSlot(room, receiver, null);
        if (!best) {
            log('tree: no slot yet; waiting', receiver.id);
            return false;
        }
        Tree.attach(best.participant, receiver);
        return true;
    };

    // places waiting viewers (no donor) breadth-first under start, so the free slots closest to the
    // publisher are filled first and the tree stays shallow
    Tree.findReceiver = function (room, start) {
        var queue = [start];
        var visited = [];
        while (queue.length) {
            var donor = queue.shift();
            if (visited.indexOf(donor) != -1) continue;
            visited.push(donor);
            var waiting = room.participants.filter(function (p) {
                return p != donor && p.role == 'receiver' && p.donors.length == 0 && Tree.alive(room, p) && !Tree.isAncestor(p, donor);
            }).sort(function (a, b) {
                return Tree.compare(room, b, a); //highest priority first
            });
            for (var w = 0; w < waiting.length && donor.receivers.length < Tree.capacityOf(room, donor); w++) {
                Tree.attach(donor, waiting[w]);
            }
            for (var r = 0; r < donor.receivers.length; r++) {
                queue.push(donor.receivers[r]);
            }
        }
    };

    Tree.priority = function (room, p) {
        return { speak: p.speak ? 1 : 0, capacity: Tree.capacityOf(room, p), area: p.wantsArea || 0 };
    };

    // positive if a should be closer to the publisher than b
    Tree.compare = function (room, a, b) {
        var x = Tree.priority(room, a);
        var y = Tree.priority(room, b);
        return (x.speak - y.speak) || (x.capacity - y.capacity) || (x.area - y.area);
    };

    // whether child should trade places with the participant feeding it: a clear difference only,
    // since every move costs a reconnect
    Tree.outranks = function (room, child, parent) {
        var a = Tree.priority(room, child);
        var b = Tree.priority(room, parent);
        if (a.speak != b.speak) return a.speak > b.speak;
        if (a.capacity != b.capacity) return a.capacity > b.capacity;
        return a.area > 0 && b.area > 0 && a.area >= 2 * b.area;
    };

    // runs steps one after another, swapStepMs apart, while every participant involved is still there
    Tree.steps = function (room, people, steps) {
        room.moving++;
        var i = 0;
        var next = function () {
            for (var k = 0; k < people.length; k++) {
                if (!Tree.alive(room, people[k])) {
                    room.moving--;
                    Tree.repair(room);
                    return;
                }
            }
            steps[i++]();
            if (i < steps.length) {
                setTimeout(next, room.swapStepMs);
            } else {
                room.moving--;
            }
        };
        next();
    };

    // move a viewer (with everyone below it) under another participant
    Tree.move = function (room, p, newDonor) {
        var oldDonor = p.donors[0];
        p.movedAt = Date.now();
        log('tree: move ' + p.id + ' from ' + (oldDonor && oldDonor.id) + ' to ' + newDonor.id);
        Tree.steps(room, [p, newDonor], [
            function () { Tree.attach(newDonor, p); },
            function () { if (oldDonor && p.donors.indexOf(oldDonor) != -1) Tree.detach(oldDonor, p); }
        ]);
    };

    // child takes parent's place; parent then receives from child. The order never forms a loop:
    // child gets the grandparent's stream before it stops receiving from parent, and only then
    // starts feeding parent. If child has no slot left for parent, its lowest-priority viewer moves
    // under parent, which just freed the slot child used.
    Tree.swap = function (room, parent, child) {
        var grand = parent.donors[0];
        if (!grand) return;
        var handOff = null;
        if (child.receivers.length + 1 > Tree.capacityOf(room, child)) {
            handOff = child.receivers.slice().sort(function (a, b) { return Tree.compare(room, a, b); })[0] || null;
            if (!handOff || Tree.capacityOf(room, parent) < 1) return;
        }
        parent.movedAt = child.movedAt = Date.now();
        if (handOff) handOff.movedAt = parent.movedAt;
        log('tree: swap ' + child.id + ' above ' + parent.id + (handOff ? ', ' + handOff.id + ' moves under ' + parent.id : ''));
        var people = handOff ? [parent, child, grand, handOff] : [parent, child, grand];
        Tree.steps(room, people, [
            function () { Tree.attach(grand, child); },
            function () {
                Tree.detach(parent, child);
                Tree.attach(child, parent);
                if (handOff) Tree.attach(parent, handOff);
            },
            function () {
                Tree.detach(grand, parent);
                if (handOff) Tree.detach(child, handOff);
            }
        ]);
    };

    // a viewer waiting to speak takes the place of a viewer closer to the publisher that feeds nobody;
    // that viewer then takes the best free slot (often the one the speaker left)
    Tree.exchangeWithLeaf = function (room, speaker, settled) {
        var depth = Tree.pathToRoot(room, speaker).depth;
        var best = null;
        room.participants.forEach(function (leaf) {
            if (leaf == speaker || leaf.speak || leaf.receivers.length || !settled(leaf)) return;
            var donor = leaf.donors[0];
            if (Tree.isAncestor(speaker, donor) || donor == speaker) return;
            var d = Tree.pathToRoot(room, leaf).depth;
            if (d + 1 >= depth) return;
            if (!best || d < best.depth || (d == best.depth && Tree.compare(room, leaf, best.leaf) < 0)) {
                best = { leaf: leaf, donor: donor, depth: d };
            }
        });
        if (!best) return false;
        var leaf = best.leaf;
        var newDonor = best.donor;
        var oldDonor = speaker.donors[0];
        speaker.movedAt = leaf.movedAt = Date.now();
        log('tree: ' + speaker.id + ' (waiting to speak) takes the place of ' + leaf.id);
        Tree.steps(room, [speaker, leaf, newDonor], [
            function () { Tree.attach(newDonor, speaker); },
            function () {
                if (oldDonor && speaker.donors.indexOf(oldDonor) != -1) Tree.detach(oldDonor, speaker);
                var slot = Tree.bestSlot(room, leaf, newDonor);
                if (slot) Tree.attach(slot.participant, leaf);
            },
            function () {
                if (leaf.donors.length > 1 || leaf.donors[0] != newDonor) Tree.detach(newDonor, leaf);
            }
        ]);
        return true;
    };

    // after an interrupted move: everyone without a donor looks for one
    Tree.repair = function (room) {
        room.participants.forEach(function (p) {
            if (p.role == 'receiver' && p.donors.length == 0 && Tree.alive(room, p)) Tree.findDonor(room, p);
        });
    };

    // a participant that measured less upload than the viewers it already feeds hands the extra ones on
    Tree.shed = function (room, p) {
        var extra = p.receivers.length - Tree.capacityOf(room, p);
        if (extra <= 0) return;
        var byPriority = p.receivers.slice().sort(function (a, b) { return Tree.compare(room, a, b); });
        for (var i = 0; i < extra && i < byPriority.length; i++) {
            var r = byPriority[i];
            var slot = Tree.bestSlot(room, r, p);
            if (slot) Tree.move(room, r, slot.participant);
        }
    };

    // one step toward the preferred order, at most once per interval
    Tree.reorder = function (room) {
        if (room.moving > 0 || !room.isActive || !Tree.alive(room, room.publisherParticipant)) return;
        var now = Date.now();
        var settled = function (p) {
            return p.role == 'receiver' && Tree.alive(room, p) && p.donors.length == 1
                && now - (p.connectedTime || 0) > room.settleMs && now - (p.movedAt || 0) > room.minStayMs;
        };
        // 1. a viewer waiting to speak moves to a free slot closer to the publisher
        var speakers = room.participants.filter(function (p) { return p.speak && settled(p); });
        for (var i = 0; i < speakers.length; i++) {
            var s = speakers[i];
            var depth = Tree.pathToRoot(room, s).depth;
            var slot = Tree.bestSlot(room, s, s.donors[0], true);
            if (slot && slot.depth + 1 < depth) {
                Tree.move(room, s, slot.participant);
                return;
            }
        }
        // ... or takes the place of a viewer closer to the publisher that feeds nobody
        for (i = 0; i < speakers.length; i++) {
            if (Tree.exchangeWithLeaf(room, speakers[i], settled)) return;
        }
        // 2. a viewer that clearly outranks the one feeding it trades places with it, closest to the publisher first
        var best = null;
        room.participants.forEach(function (c) {
            if (!settled(c)) return;
            var parent = c.donors[0];
            if (!settled(parent)) return; //never the publisher
            if (Tree.capacityOf(room, c) < 1) return; //child must be able to feed its parent
            if (!Tree.outranks(room, c, parent)) return;
            var d = Tree.pathToRoot(room, parent).depth;
            if (!best || d < best.depth) best = { parent: parent, child: c, depth: d };
        });
        if (best) Tree.swap(room, best.parent, best.child);
    };

    Broadcast.Room = function (id) {
        this.id = id;
        this.isActive = true;
        this.roomPublisherId = id;
        this.publisherParticipant = null;
        this.participants = [];
        this.parallelWebcast = null;
        this.maxRootChildren = _cfg('maxRootChildren', 2);      // viewers fed by the publisher
        this.maxChildren = _cfg('maxChildren', 2);              // viewers fed by a viewer on wifi or ethernet, until its upload is measured
        this.maxMobileChildren = _cfg('maxMobileChildren', 1);  // same, on a cellular connection or a phone
        this.maxRelayChildren = _cfg('maxRelayChildren', 3);    // most viewers one viewer may feed, however fast its upload
        this.streamKbps = _cfg('streamKbps', 1700);             // upload one relayed copy needs; measured upload / this = slots
        this.reorderIntervalMs = _cfg('reorderIntervalMs', 5000);
        this.swapStepMs = _cfg('swapStepMs', 3000);             // make-before-break: new connection runs this long before the old one closes
        this.minStayMs = _cfg('minStayMs', 30000);              // a viewer is not moved again sooner than this
        this.settleMs = _cfg('settleMs', 10000);                // nor in its first seconds, before it reported its size and upload
        this.moving = 0;                                        // moves in progress
        var room = this;
        this.reorderTimer = setInterval(function () { Tree.reorder(room); }, this.reorderIntervalMs);
        this.addParticipant = function (participant) {
            let participantExists;
            for (let p in this.participants) {
                if (this.participants[p] == participant) {
                    participantExists = true;
                    break;
                }
            }
            if (participantExists) return;

            this.participants.push(participant);
            if (participant.role == 'publisher') {
                this.publisherParticipant = participant;
                log('PUBLISHER CONNECTED');

            }

            participant.online = true;
            participant.room = this;
        }
        this.getParticipants = function (all) {
            if (all) {
                return this.participants;
            } else {
                return this.participants.filter(function (participant) {
                    return (participant.online !== false);
                });
            }
        }
        this.close = function () {
            log('close room');
            var room = this;
            this.isActive = false;
            this.removeTimer = setTimeout(function () {
                room.remove();
            }, 1000 * 30)
        }
        this.remove = function () {
            log('close room');
            if (this.reorderTimer) {
                clearInterval(this.reorderTimer);
                this.reorderTimer = null;
            }

            var room = this;
            for (var i = Broadcast.rooms.length - 1; i >= 0; i--) {
                if (Broadcast.rooms[i] == room) {
                    Broadcast.rooms.splice(i, 1);
                    break;
                }
            }
            room = null;
        }
        this.active = function (value) {
            if (value === true) {
                if (this.removeTimer != null) {
                    clearTimeout(this.removeTimer);
                    this.removeTimer = null;
                }
            }
            this.isActive = value;
        }
        this.removeTimer = null;
        this.event = eventSystem();
    }
    Broadcast.getRoom = function (id) {
        for (let i in Broadcast.rooms) {
            if (Broadcast.rooms[i].id == id) {
                return Broadcast.rooms[i];
            }
            ;
        }
        return false;
    }
    Broadcast.Participant = function (id) {
        this.id = id;
        this.online = false;
        this.name = 'Connecting...';
        this.room = null;
        this.donors = [];
        this.receivers = [];
        this.removeFromRoom = function () {
            if (this.room == null) return;
            for (let i = this.room.participants.length - 1; i >= 0; i--) {
                if (this.room.participants[i] == this) {
                    this.room.participants.splice(i, 1);
                    break;
                }
            }

            for (let i = this.room.participants.length - 1; i >= 0; i--) {
                let participant = this.room.participants[i];
                log('removeFromRoom: role', participant.role);

                for (let r = participant.receivers.length - 1; r >= 0; r--) {
                    log('removeFromRoom: remove from recvrs', participant.receivers[r].id, this.id, participant.receivers[r] == this);

                    if (participant.receivers[r] == this) {
                        participant.receivers.splice(r, 1);
                        break;
                    }
                }

                for (let d = participant.donors.length - 1; d >= 0; d--) {
                    log('removeFromRoom: removeDonor .. ', participant.donors[d].id, this.id);

                    if (participant.donors[d] == this) {
                        log('removeFromRoom: removeDonor');
                        participant.donors.splice(d, 1);
                        break;
                    }
                }
            }
        }
    }

    function log() {
       // if(_debug === false) return;
        var args = arguments

        args = Array.prototype.slice.call(args);
        var params = [];
        let fileName = 'Webcast';
        if (process) {
            let time = process.hrtime()[0];
            var now = (time / 1000).toFixed(3);
            params.push(time + ": " + fileName + ': ' + args.splice(0, 1));
            params = params.concat(args);
            console.log.apply(console, params);
        } else {
            params = params.concat(args);
            console.log.apply(console, params);
        }        
    }


// socket setup

    var nspName = '/broadcast';
    var broadcastNamespace = io.of(nspName);

    broadcastNamespace.on('connection', function (socket) {
        var roomId;
        var broadcastRoom;
        var localParticipant;

        socket.on('Media/broadcast/joined', function (identity) {
            log('Got message: joined ', identity, socket.id);
            socket.role = identity.role;
            socket.info = identity.info;
            socket.livestreamStreamData = identity.livestreamStreamData;
            socket.roomId = roomId = identity.room;
            socket.roomStartTime = identity.roomStartTime;

            

            if (socket.broadcastParticipant == null) {
                var currentParticipant = localParticipant = new Broadcast.Participant(socket.id)
                currentParticipant.id = socket.id;
                currentParticipant.socketInstance = socket;
                currentParticipant.role = identity.role;
                currentParticipant.connectedTime = new Date().getTime();
                currentParticipant.info = identity.info;
                socket.broadcastParticipant = currentParticipant;
            }

            var existingRoom = Broadcast.getRoom(roomId);
            if (!existingRoom) {
                log('room does not exist; create new');
                var currentRoom = broadcastRoom = new Broadcast.Room(identity.room);
                currentRoom.roomPublisherId = identity.roomPublisher;
                Broadcast.rooms.push(currentRoom);
                socket.broadcastRoom = currentRoom;
            } else {
                log('room EXISTS');
                broadcastRoom = existingRoom;
            }

            var existinColors = broadcastRoom.participants.map(function (p) {
                return p.color;
            });

            var colors = ['blue', 'red', 'orange', 'purple', 'yellow', 'brown', 'green', 'skyblue', 'silver'];
            log('currentParticipant.color existinColors', existinColors.length)

            for(let c in existinColors) {
                let index = colors.indexOf(existinColors[c]);
                log('currentParticipant.color for index', index, existinColors[c])

                colors.splice(index, 1);
                //log('currentParticipant.color for colors splcie', colors)

            }
            //log('currentParticipant.color for colors result', colors, colors.length)

            if(colors.length == 0) {
                colors = ['blue', 'red', 'orange', 'purple', 'yellow', 'brown', 'green', 'skyblue', 'silver'];
            }

            currentParticipant.color = colors[Math.floor(Math.random() * (colors.length - 1))];

            log('currentParticipant.color res', currentParticipant.color)
            broadcastRoom.addParticipant(currentParticipant);

            for (var key in socket.adapter.rooms) {
                if (socket.adapter.rooms.hasOwnProperty(key)) {
                    if (key == identity.room) {
                        log('rooms: roomExists');
                        break;
                    }
                }
            }

            socket.join(roomId)

            //log(socket.rooms)

            log('Participant joined to room', roomId);
            //log('Participant joined', currentParticipant);

            broadcastNamespace.to(socket.id).emit('Media/broadcast/joinedCallback', {
                color: currentParticipant.color
            });

            if (localParticipant.role == 'publisher') {
                log('PUBLISHER CONNECTING ...', localParticipant.id);
                if(socket.livestreamStreamData != null) {
                    log('Media/livestream/start', socket.livestreamStreamData)
                    //post Streams/livestream/start message to livestream stream
                    Q.plugins.Streams.fetchOne(socket.livestreamStreamData.publisherId, socket.livestreamStreamData.publisherId, socket.livestreamStreamData.streamName, function (err, stream) {
                        if (err || !stream) {
                            console.log('No livestream stream found with next publisherId and streamName', socket.livestreamStreamData.publisherId, socket.livestreamStreamData.streamName);
                            return;
                        }
        
                        stream.setAttribute('p2pRoom', socket.roomId);
                        stream.setAttribute('endTime', '');
                        stream.save();
                        console.warn('Media/livestream/start')

                        let otherLives = stream.getAttribute('lives');
                        if(!otherLives || (Array.isArray(otherLives) && otherLives.length == 0)) {

                            Q.plugins.Media.WebRTC.postLivestreamStartOrStopMessage('Media/livestream/start', {
                                streamToPostTo: stream, 
                                asUserId: socket.livestreamStreamData.publisherId, 
                                cookie: socket.handshake.headers.cookie
                            }).then(function () {
                                findReceiver(localParticipant);
                            }).catch(function (err) {
                                console.error(err)
                                log('Something went wrong when posting to stream with next publisherId and streamName', socket.livestreamStreamData.publisherId, socket.livestreamStreamData.streamName)
                            });

                            /* stream.post(socket.livestreamStreamData.publisherId, {
                                type: 'Media/livestream/start',
                            }, function (err) {
                                if (err) {
                                    return;
                                }
                                findReceiver(localParticipant);
                            }); */
                        } else {
                            findReceiver(localParticipant);
                        }

                       
                    });
                } else {
                    findReceiver(localParticipant);
                }
               

            } else if (localParticipant.role == 'receiver') {
                log('RECEIVER CONNECTING ...', localParticipant.id);
                findDonor(localParticipant);
            }   
        });

        function findReceiver(startParticipant) {
            return Tree.findReceiver(broadcastRoom, startParticipant);
        }

        function findDonor(receiverParticipant) {
            return Tree.findDonor(broadcastRoom, receiverParticipant);
        }

        // what a viewer reports about itself: the size it (and everyone below it) shows the stream at,
        // whether it asked to speak, and its upload, measured once when it joined
        socket.on('Media/broadcast/viewerInfo', function (info) {
            if (!localParticipant || !info || !broadcastRoom) return;
            var capacityBefore = Tree.capacityOf(broadcastRoom, localParticipant);
            if (info.uplinkKbps != null && localParticipant.uplinkKbps == null) {
                localParticipant.uplinkKbps = +info.uplinkKbps; //assumed to hold for the rest of the call
            }
            if (info.area != null) localParticipant.wantsArea = +info.area;
            if (info.speak != null) localParticipant.speak = !!info.speak;
            var capacity = Tree.capacityOf(broadcastRoom, localParticipant);
            log('viewerInfo', localParticipant.id, info, 'slots', capacity);
            if (capacity < capacityBefore) Tree.shed(broadcastRoom, localParticipant);
            if (localParticipant.role == 'receiver' && localParticipant.donors.length == 0) findDonor(localParticipant);
            var publisher = broadcastRoom.publisherParticipant;
            if (capacity > capacityBefore && Tree.alive(broadcastRoom, publisher)) findReceiver(publisher);
        });

        // upload measurement: the viewer times how long the server takes to acknowledge a block of bytes
        socket.on('Media/broadcast/uplinkProbe', function (data, ack) {
            if (typeof ack == 'function') ack(data ? (data.byteLength || data.length || 0) : 0);
        });

        async function askPermissionToConnect(roomParticipant) {
            log('askPermissionToConnect', roomParticipant.id)

            return await new Promise(resolve => {
                function onPermissionReqResult(result) {
                    log('askPermissionToConnect result result.fromSid', result.fromSid, roomParticipant.id)

                    if (result.fromSid == (roomParticipant.id)) {
                        //let resp = JSON.parse(result)
                        log('askPermissionToConnect result', result.answer)
                        broadcastRoom.event.off('permissionReqResult', onPermissionReqResult)
                        resolve(result.answer);
                    }
                }

                broadcastRoom.event.on('permissionReqResult', onPermissionReqResult)
                log('askPermissionToConnect emit', roomParticipant.id)

                broadcastNamespace.to(roomParticipant.id).emit('Media/broadcast/canIConnect', {});
            });
        }

        // check if participant to whom we are searching donor is parent of  potentional donor
        function amIParentOf(potentionalChild, potentionalParent) {
            var parent = false;

            function isParent(participant) {
                for (let d in participant.donors) {
                    if (participant.donors[d].id == potentionalParent.id) {
                        parent = true;
                    } else {
                        isParent(participant.donors[d])
                    }
                }
            }

            isParent(potentionalChild)

            log('amIParentOf', potentionalChild.id, potentionalParent.id, parent)
            return parent
        }

        function getDistanceToRoot() {
            var level = 0;

            function doesParentExist(participant) {

                if (participant.donors[0] != null) {
                    level++;
                    doesParentExist(participant.donors[0]);
                }
            }

            doesParentExist(localParticipant)
            return level;
        }

        socket.on('permissionReqResult', function (message) {
            broadcastRoom.event.dispatch('permissionReqResult', message)
        });

        socket.on('Media/broadcast/confirmOnlineStatus', function (message) {
            log('confirmOnlineStatus', message);
            message.fromSid = socket.id;
            socket.to(message.targetSid).emit('Media/broadcast/confirmOnlineStatus', message);

        });

        socket.on('Media/broadcast/canISendOffer', function (message) {
            log('canISendOffer', message);
            message.fromSid = socket.id;
            socket.to(message.targetSid).emit('Media/broadcast/canISendOffer', message);

        });

        socket.on('Media/broadcast/signalling', function (message) {
            console.log('SIGNALLING MESSAGE', message.type, message.targetSid, socket.id);
            console.log('SIGNALLING message.targetSid', message.targetSid);
            message.fromSid = socket.id;
            if (message.type == 'offer') {
                if (message.resetConnection == true) {
                    message.color = localParticipant.color;
                    message.distanceToRoot = getDistanceToRoot();
                }
                message.info = socket.info;
            }

            socket.to(message.targetSid).emit('Media/broadcast/signalling', message);
        });

        socket.on('parallelWebcastExists', function (parralelRoomId) {
            log('parallelWebcastExists', parralelRoomId);
            log('parallelWebcastExists broadcastRoom', broadcastRoom);

            broadcastRoom.parallelWebcast = parralelRoomId;
            log('parallelWebcastExists parallelWebcast', parralelRoomId);

        });

        socket.on('switchRoom', function (newRoomName) {
            log('switchRoom', newRoomName);

            if(broadcastRoom.parallelWebcast != null) broadcastRoom.parallelWebcast = null;
        });


        socket.on('Media/broadcast/disconnect', function () {
            
        });

        socket.on('disconnect', function () {
            log('WEBCAST DISCONNECT', socket.id);

            if (!roomId) return;
            log('DISCONNECT', socket.id, socket.userPlatformId, 'Media/webrtc/' + roomId);
            /*io.of(nspName).in(roomId).allSockets().then(function (clients) {
                log('PARTICIPANTS IN THE ROOM', clients.length);
                if(clients.length > 0) {
                    return;
                }
            });*/

            localParticipant.online = false;
            localParticipant.removeFromRoom();
            log('WEBCAST DISCONNECT localParticipant', localParticipant.role);

            if (localParticipant.role != 'publisher') {
                //viewers this one relayed to find new donors, closest to the publisher first
                for (let r in localParticipant.receivers) {
                    findDonor(localParticipant.receivers[r])
                }
                //the slot this viewer held is free now; give it to anyone still waiting
                var publisher = broadcastRoom.publisherParticipant;
                if (publisher && publisher.online !== false && broadcastRoom.participants.indexOf(publisher) != -1) {
                    findReceiver(publisher);
                }
            } else if (localParticipant.role == 'publisher') {
                //log('ROOMS BEFORE', socket.adapter.rooms);
                log('broadcastRoom.parallelWebcast', broadcastRoom.parallelWebcast);
                log('broadcastRoom.id', broadcastRoom.id);

                if(broadcastRoom.parallelWebcast != null) {
                    log('broadcastRoom.parallelWebcast', broadcastRoom.parallelWebcast);

                    let parallelRoom;

                    for(let r in Broadcast.rooms) {
                        log('broadcastRoom.parallelWebcast FOR', Broadcast.rooms[r].id, broadcastRoom.parallelWebcast);

                        if(Broadcast.rooms[r].id == broadcastRoom.parallelWebcast) {
                            parallelRoom = Broadcast.rooms[r];
                        }
                    }

                    if(parallelRoom) {
                        let parallelPublisher;
                        for(let p in parallelRoom.participants) {
                            if(parallelRoom.participants[p].role == 'publisher') {
                                parallelPublisher = parallelRoom.participants[p];
                            }
                        }

                        let watchers = broadcastRoom.participants;
                        for(let b in broadcastRoom.participants) {
                            parallelRoom.addParticipant(broadcastRoom.participants[b])
                            if(broadcastRoom.participants[b].socketInstance) {
                                broadcastRoom.participants[b].socketInstance.join(parallelRoom.id)
                            }
                        }

                        broadcastRoom = parallelRoom;

                        for(let b in watchers) {
                            findDonor(watchers[b]);
                        }
                    }                    
                }

                if(socket.livestreamStreamData != null) {
                    log('Media/livestream/stop');

                    //post Media/livestream/stop message to livestream stream
                    Q.plugins.Streams.fetchOne(socket.livestreamStreamData.publisherId, socket.livestreamStreamData.publisherId, socket.livestreamStreamData.streamName, function (err, stream) {
                        log('Media/livestream/stop fetchOne');

                        if (err || !stream) {
                            console.log('No livestream stream found with next publisherId and streamName', socket.livestreamStreamData.publisherId, socket.livestreamStreamData.streamName);
                            return;
                        }
        
                        stream.setAttribute('p2pRoom', '');
                        let otherLives = stream.getAttribute('lives');
                        log('Media/livestream/stop fetchOne, otherLives', otherLives);
                        //do not send Media/livestream/stop message when rtmp lives are active
                        if(!otherLives || (Array.isArray(otherLives) && otherLives.length == 0)) {
                            Q.plugins.Media.WebRTC.postLivestreamStartOrStopMessage('Media/livestream/stop', {
                                streamToPostTo: stream,
                                asUserId: socket.livestreamStreamData.publisherId,
                                cookie: socket.handshake.headers.cookie
                            }).then(function () {
                                //the publisher has left, so nobody can be attached to it any more
                                log('Media/livestream/stop posted');
                            }).catch(function (err) {
                                console.error(err)
                                log('Something went wrong when posting to stream with next publisherId and streamName', socket.livestreamStreamData.publisherId, socket.livestreamStreamData.streamName)
                            });

                            /* stream.setAttribute('endTime', +Date.now());
                            stream.post(socket.livestreamStreamData.publisherId, {
                                type: 'Media/livestream/stop',
                            }, function (err) {
                                if (err) {
                                    log('Something went wrong when posting to stream with next publisherId and streamName', socket.livestreamStreamData.publisherId, socket.livestreamStreamData.streamName)
                                    return;
                                }
                            }); */
                        }
                        stream.save();
                        
                    });
                
                }
                //log('ROOMS AFTER', socket.adapter.rooms);
            }


            socket.broadcast.to(roomId).emit('Media/broadcast/participantDisconnected', socket.id);
        });

    })
}

module.exports = WebcastServer;