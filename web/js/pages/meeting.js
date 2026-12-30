Q.page("Media/meeting", function () {
    var url = new URL(location.href);
    var roomId = url.searchParams.get("room");
    var inviteToken = url.searchParams.get("Q.Streams.token");
    var invitingUserId = url.searchParams.get("Q.Streams.invitingUserId");
    var publisherId = url.searchParams.get("publisherId");

    //short URL of the room: /meeting/abc-defg-hij (set by Media_meeting_response_content)
    var meeting = Q.getObject('Q.plugins.Media.meeting') || null;
    if (meeting) {
        delete Q.plugins.Media.meeting; //belongs to this page load only
    }
    if (meeting && !meeting.notFound) {
        //the code is the token of the room's general invite: the invite flow of Media/webrtc
        //lets the user in, or puts him into the waiting room if he can't join the room
        roomId = meeting.roomId;
        publisherId = meeting.publisherId;
        inviteToken = meeting.code;
        invitingUserId = meeting.invitingUserId;
    }

    var WebConference = null;
    var landingEl = null;

    function stopConference () {
        if (WebConference) WebConference.stop();
    }

    function formatMeetingCode(code) {
        return code.length == 10 ? code.slice(0, 3) + '-' + code.slice(3, 7) + '-' + code.slice(7) : code;
    }

    //address bar shows the short URL of the room, so it can be copied and shared
    function showMeetingUrlInAddressBar() {
        if (!WebConference) return;
        var roomStream = WebConference.roomStream ? WebConference.roomStream() : null;
        var code = WebConference.meetingCode || (roomStream ? roomStream.getAttribute('meetingCode') : null);
        if (!code) return;
        var meetingUrl = Q.url('meeting/' + formatMeetingCode(code));
        if (location.href != meetingUrl) {
            history.replaceState(history.state, '', meetingUrl);
        }
    }

	function startConference() {
        WebConference = Q.Media.WebRTC({
            element: document.body,
            roomId:roomId,
            roomPublisherId:publisherId,
            inviteToken:inviteToken,
            invitingUserId:invitingUserId,
            resumeClosed: true,
            defaultDesktopViewMode: 'maximizedStatic',
            defaultMobileViewMode: 'audio',
            mode: 'node',
            startWith: {video: false, audio: true},
            audioOnlyMode: false,
            onWebRTCRoomCreated: function() {
                showMeetingUrlInAddressBar();
            },
            onWebrtcControlsCreated: function() {

            },
            beforeSwitch: function () {
                return new Promise((resolve, reject) => {
                    resolve();
                })
            },
            beforeScreenRender: [
                function (screen) {},
                function (screen) {}
            ]
        });

		WebConference.start();
    }

    function landingContainer() {
        return document.getElementById('content') || document.body;
    }

    function removeLanding() {
        if (landingEl && landingEl.parentNode) landingEl.parentNode.removeChild(landingEl);
        landingEl = null;
    }

    function showNotFound() {
        landingEl = document.createElement('DIV');
        landingEl.className = 'Media_meeting_landing';
        landingEl.innerHTML = '<div class="Media_meeting_landing_card">'
            + '<div class="Media_meeting_landing_title">Meeting not found</div>'
            + '<div class="Media_meeting_landing_text">Check the link or ask the organizer for a new one.</div>'
            + '<div class="Media_meeting_landing_buttons"><a class="Q_button" href="' + Q.url('meeting') + '">Start or create a meeting</a></div>'
            + '</div>';
        landingContainer().appendChild(landingEl);
    }

    //"Instant meeting" / "Create for later"
    function showLanding() {
        landingEl = document.createElement('DIV');
        landingEl.className = 'Media_meeting_landing';
        landingEl.innerHTML = '<div class="Media_meeting_landing_card">'
            + '<div class="Media_meeting_landing_title">Video meetings</div>'
            + '<div class="Media_meeting_landing_buttons">'
            + '<button class="Q_button Media_meeting_landing_instant">Instant meeting</button>'
            + '<button class="Q_button Media_meeting_landing_later">Create for later</button>'
            + '</div></div>';
        landingContainer().appendChild(landingEl);

        landingEl.querySelector('.Media_meeting_landing_instant').addEventListener('click', function () {
            //no room id: a new room with random name is created, its short URL is shown in the address bar
            removeLanding();
            startConference();
        });

        var laterBtn = landingEl.querySelector('.Media_meeting_landing_later');
        laterBtn.addEventListener('click', function () {
            if (laterBtn.classList.contains('Q_working')) return;
            laterBtn.classList.add('Q_working');
            //the room is created right away, so its link can be copied in the scheduler at once
            Q.req("Media/webrtc", ["scheduleOrUpdateRoomStream"], function (err, response) {
                laterBtn.classList.remove('Q_working');
                var msg = Q.firstErrorMessage(err, response && response.errors);
                if (msg) {
                    return Q.alert(msg);
                }
                var room = response.slots.scheduleOrUpdateRoomStream;
                Q.Dialogs.push({
                    title: 'Meeting for later',
                    className: 'Media_meeting_scheduler_dialog',
                    content: Q.Tool.setUpElement('div', 'Media/webrtc/scheduler', {
                        publisherId: room.webrtcStream.fields.publisherId,
                        streamName: room.webrtcStream.fields.name,
                        meetingUrl: room.meetingUrl || null,
                        showSaveButton: true
                    })
                });
            }, {
                method: 'post',
                fields: {
                    meetingParams: {accessType: 'open'} //anyone with the link can join; can be changed in the scheduler
                }
            });
        });
    }

    function start() {
        if (meeting && meeting.notFound) {
            showNotFound();
        } else if (roomId == null && inviteToken == null) {
            showLanding();
        } else {
            startConference();
        }
    }

    if (!Q.Users.loggedInUser) {
        var currentUrl = window.location.href;
        //personal invites log the user in; general links (meeting code) need login
        if(inviteToken == null || meeting) {
            Q.Users.login({
                successUrl: currentUrl
            });
        }

		Q.Users.onComplete.setOnce(function () {
			Q.handle(currentUrl);
        });
    } else {
        start();
    }

    if(url.searchParams.get("dev")) {
        /* let settingsContainer = document.createElement('DIV');
        settingsContainer.style.position = 'fixed';
        settingsContainer.style.top = '100px';
        settingsContainer.style.left = '50px';
        settingsContainer.style.width = '500px';
        settingsContainer.style.height = '300px';
        settingsContainer.style.zIndex = '999999999';
        settingsContainer.style.background = 'white';
        document.body.appendChild(settingsContainer); */

        /* Q.activate(
            Q.Tool.setUpElement(
                settingsContainer,
                "Media/webrtc/recordings",
                {
                    publisherId: Q.Users.loggedInUserId(),
                    streamName: 'Media/webrtc/' + roomId,
                }
            ),
            {},
            function () {
                //tool.recordingsTool = this;
            }
        ); */
        let clipeditorContainer = document.createElement('DIV');
        clipeditorContainer.style.position = 'fixed';
        clipeditorContainer.style.top = '100px';
        clipeditorContainer.style.left = '50px';
        clipeditorContainer.style.width = '1000px';
        clipeditorContainer.style.height = '600px';
        clipeditorContainer.style.zIndex = '999999999';
        clipeditorContainer.style.background = 'white';
        document.body.appendChild(clipeditorContainer);

        Q.activate(
            Q.Tool.setUpElement(
                clipeditorContainer,
                "Media/webrtc/clipEditor",
                {

                }
            ),
            {},
            function () {
                //tool.recordingsTool = this;
            }
        );



        /* setTimeout(function () {
            Q.Dialogs.push({
                emoji: '📅',
                title: 'Teleconference scheduler',
                className: '',
                content: Q.Tool.setUpElement('div', 'Media/webrtc/scheduler', Q.extend({}, {}, {
                    publisherId: Q.Users.loggedInUserId(),
                    streamName: 'Media/webrtc/' + roomId
                    //streamName: 'Media/webrtc/Qizbzcxoe'
                })),
                onActivate: function () {

                }
            });
        }, 2000); */

        /* Q.activate(
            Q.Tool.setUpElement('DIV', 'Media/webrtc/settings', {
                publisherId: Q.Users.loggedInUserId(),
                streamName: 'Media/webrtc/' + roomId,
            }),
            {},
            function () {
                let tool = this;
                if(!tool.settingsUI) {
                    tool.state.onLoad.addOnce(function () {
                        settingsContainer.appendChild(tool.settingsUI);
                    });
                } else {
                    settingsContainer.appendChild(tool.settingsUI);
                }
            }
        ); */
    }

    return function () {
        // code to execute before page starts unloading
    };
}, 'Media');
