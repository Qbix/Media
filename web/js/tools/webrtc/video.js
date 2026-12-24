(function ($, window, undefined) {
    var _controlsToolIcons = []; 

    var ButtonInstance = function (data) {
        this.button = null;
        this.buttonInner = null;
        this.textEl = null;
        this.type = data.type;
        this.isActive = false;
        this.deviceId = data.deviceId;
        this.handler = data.handler.bind(this);
        this.makeActive = function () {
            this.button.classList.add('webrtc-video-settings_popup_active');
            this.button.classList.add('webrtc-video-disabled-radio');
            this.isActive = true;
        };
        this.switchToRegularState = function () {
            this.button.classList.remove('webrtc-video-settings_popup_active');
            this.button.classList.remove('webrtc-video-disabled-radio');
            this.isActive = false;
        };
        this.show = function () {
            this.button.classList.remove('webrtc-video-hidden');
            this.switchToRegularState();
        };
        this.hide = function () {
            this.button.classList.add('webrtc-video-hidden');
        };
        this.remove = function () {
            this.button.remove();
        };

        var radioBtnItemCon = this.button = document.createElement('DIV');
        radioBtnItemCon.className = 'webrtc-video-settings_popup_item_con';
        if(data.deviceId) {
            radioBtnItemCon.dataset.deviceId = data.deviceId;
        }
        if(data.className) {
            let classes = (data.className).split(' ');
            for(let i in classes) {
                radioBtnItemCon.classList.add(classes[i]);
            }
        }

        var radioBtnItem = this.buttonInner = document.createElement('DIV');
        radioBtnItem.className = 'webrtc-video-settings_popup_item';
        radioBtnItemCon.appendChild(radioBtnItem);

        var textLabelCon = this.textEl = document.createElement('SPAN');
        textLabelCon.className = 'webrtc-video-settings_popup_item_text';
        radioBtnItem.appendChild(textLabelCon);
        var textLabel = document.createTextNode(data.label);
        textLabelCon.appendChild(textLabel);

        var checkmark = document.createElement('SPAN');
        checkmark.className = 'webrtc-video-radio-checkmark';
        checkmark.innerHTML = data.icon;
        radioBtnItem.appendChild(checkmark);

        radioBtnItem.addEventListener('mouseup', this.handler);
    }

    var ua = navigator.userAgent;
    var _isiOS = false;
    var _isAndroid = false;
    var _isiOSCordova = false;
    var _isAndroidCordova = false;
    if (ua.indexOf('iPad') != -1 || ua.indexOf('iPhone') != -1 || ua.indexOf('iPod') != -1) _isiOS = true;
    if (ua.indexOf('Android') != -1) _isAndroid = true;
    if (typeof cordova != 'undefined' && _isiOS) _isiOSCordova = true;
    if (typeof cordova != 'undefined' && _isAndroid) _isAndroidCordova = true;

    function log(){}
    if(Q.Media.WebRTCdebugger) {
        log = Q.Media.WebRTCdebugger.createLogMethod('video.js')
    }

    /**
     * Media/webrtc/control tool.
     * Users can chat with each other via WebRTC using Twilio or raw streams
     * @module Media
     * @class Media webrtc
     * @constructor
     * @param {Object} options
     *  Hash of possible options
     */
    Q.Tool.define("Media/webrtc/video", function (options) {
        var tool = this;
        _controlsToolIcons = tool.state.controlsTool.getIcons();
        tool.text = Q.Text.collection[Q.Text.language]['Media/content'];

        tool.videoinputListEl = null;
        tool.cameraListButtons = [];
        tool.turnOnCameraBtn = null;
        tool.startScreenSharingBtn = null;
        tool.startAnotherScreenSharingBtn = null;
        tool.startMobileScreenSharingBtn = null;
        tool.stopScreenSharingBtn = null;
        tool.turnOffCameraBtn = null;

        tool.webrtcUserInterface = options.webrtcUserInterface();
        tool.webrtcSignalingLib = tool.webrtcUserInterface.getWebrtcSignalingLib();

        Q.addStylesheet('{{Media}}/css/tools/video.css?ts=' + performance.now(), function () {
          
        });

        tool.createList();
        tool.declareEventsHandlers();
        
    },

        {
            onRefresh: new Q.Event(),
            controlsTool: null,
            webrtcUserInterface: null
        },

        {
            declareEventsHandlers: function () {
                var tool = this;
                var webrtcSignalingLib = tool.webrtcSignalingLib;
                var roomStream = tool.webrtcUserInterface.roomStream();

                webrtcSignalingLib.event.on('beforeSwitchRoom', function (e) {
                    tool.webrtcSignalingLib = e.newWebrtcSignalingLibInstance;
                    tool.declareEventsHandlers();
                });
                
                webrtcSignalingLib.event.on('cameraDisabled', function () {
                    tool.updateCamerasList();
                    localStorage.setItem("Q.Media.webrtc.videoInputDeviceId", 'false');
                    localStorage.setItem("Q.Media.webrtc.videoInputGroupId", 'false');
                });

                webrtcSignalingLib.event.on('trackAdded', function (e) {
                    if(e.participant.isLocal) {
                        return;
                    }
                    var localParticipant = tool.webrtcSignalingLib.localParticipant();
                    var localUserId = localParticipant.identity != null ? localParticipant.identity.split('\t')[0] : Q.Users.loggedInUserId();
                    var remoteUserId = e.participant.identity != null ? e.participant.identity.split('\t')[0] : null;
                    if(!localUserId || !remoteUserId) {
                        return;
                    }

                    if (localUserId == remoteUserId && e.track.kind == 'video') {
                        if (tool.turnOffCameraBtn) {
                            tool.turnOffCameraBtn.handler();
                        }
                    }
                });

                webrtcSignalingLib.event.on('currentVideoinputDeviceChanged', function (device) {
                    tool.updateCamerasList();
                    //localStorage.setItem("Q.Media.webrtc.videoInputDeviceId", device.deviceId);
                    //localStorage.setItem("Q.Media.webrtc.videoInputGroupId", device.groupId);
                });
                webrtcSignalingLib.event.on('deviceListUpdated', function () {
                    tool.loadCamerasList();
                });
                webrtcSignalingLib.event.on('remoteScreensharingStarting', function (e) {

                });
                webrtcSignalingLib.event.on('screensharingStarted', function (e) {
                    if(e.participant && e.participant.isLocal) {
                        tool.updateCamerasList({eventName: 'screensharingStarted'});
                    }
                });
                webrtcSignalingLib.event.on('screensharingStopped', function (e) {
                    if(e.participant && e.participant.isLocal) {
                        tool.updateCamerasList({eventName: 'screensharingStopped'});
                    }
                });
                webrtcSignalingLib.event.on('remoteScreensharingFailed', function (e) {

                });
                
                webrtcSignalingLib.event.on('accessUpdated', function (device) {
                    tool.updateUIAccordingAccess();
                });

                roomStream.onMessage("Media/webrtc/globalPermissionsAdded").set(function (message) {
                    tool.updateUIAccordingAccess();
                }, tool);

                roomStream.onMessage("Media/webrtc/globalPermissionsRemoved").set(function (message) {
                    tool.updateUIAccordingAccess();
                }, tool);

                roomStream.onMessage("Media/webrtc/personalPermissionsAdded").set(function (message) {
                    tool.updateUIAccordingAccess();
                }, tool);

                roomStream.onMessage("Media/webrtc/personalPermissionsRemoved").set(function (message) {
                    tool.updateUIAccordingAccess();
                }, tool);

                roomStream.onMessage("Media/webrtc/resetPersonalPermissions").set(function (message) {
                    tool.updateUIAccordingAccess();
                }, tool);
            },
            updateUIAccordingAccess: function () {
                var tool = this;
                var localParticipant = tool.webrtcSignalingLib.localParticipant();

                if(localParticipant.hasPermission('camera')) {
                    tool.videoinputListEl.classList.remove('webrtc-camera-disabled');
                    tool.videoinputListEl.removeAttribute('data-touchlabel');
                    disableAlertOnHover(tool.cameraListButtons);

                } else {
                    tool.videoinputListEl.classList.add('webrtc-camera-disabled');
                    showAlertOnHover(tool.cameraListButtons);
                }

                if(localParticipant.hasPermission('screen')) {
                    tool.videoinputListEl.classList.remove('webrtc-screen-disabled');
                    disableAlertOnHover([tool.startScreenSharingBtn]);
                } else {
                    tool.videoinputListEl.classList.add('webrtc-screen-disabled');
                    showAlertOnHover([tool.startScreenSharingBtn]);
                }

                function showAlertOnHover(buttons) {
                    for(let i = buttons.length - 1; i >= 0; i--) {
                        let buttonData = buttons[i];
                        if(!buttonData.button) continue;

                        let popupTool = Q.Tool.from(buttonData.button, 'Media/webrtc/popupDialog')
                        
                        if(!popupTool) {
                             Q.activate(
                                Q.Tool.setUpElement(
                                    buttonData.button,
                                    "Media/webrtc/popupDialog",
                                    {
                                        content: createAlertMessage(buttonData == 'camera' ? Q.getObject("webrtc.notices.cameraNotAllowed", tool.text) : Q.getObject("webrtc.notices.screenShareNotAllowed", tool.text)),
                                        className: 'webrtc-camera-permission-alert'
                                    }
                                ),
                                {},
                                function () {
                                   
                                }
                            );
                        } else {
                            popupTool.disabled(false);
                        }
                    }
                }

                function disableAlertOnHover(buttons) {
                    for(let i = buttons.length - 1; i >= 0; i--) {
                        let buttonData = buttons[i];

                        if(buttonData.button) {
                            let popupTool = Q.Tool.from(buttonData.button, 'Media/webrtc/popupDialog');
                            if(popupTool) {
                                popupTool.disabled(true);
                            }
                        }
                    }
                }

                function createAlertMessage(text) {
                    //let existingMessage = parentElement.querySelector('.webrtc-audio-disabled-msg');
                    //if (existingMessage) return;
                    let msg = document.createElement('DIV');
                    msg.className = 'webrtc-video-disabled-msg';
                    //parentElement.appendChild(msg);
                    let msgTextCon = document.createElement('DIV');
                    msgTextCon.className = 'webrtc-video-disabled-msg-text-con';
                    msg.appendChild(msgTextCon);
                    let msgBg = document.createElement('DIV');
                    msgBg.className = 'webrtc-video-disabled-msg-bg';
                    msgTextCon.appendChild(msgBg);
                    let msgText = document.createElement('DIV');
                    msgText.className = 'webrtc-video-disabled-msg-text';
                    msgText.innerHTML = text;
                    msgTextCon.appendChild(msgText);
                    return msg;
                }
            },
            createList: function () {
                var tool = this;

                var videoinputList = document.createElement('DIV');
                videoinputList.className = 'webrtc-video-choose-device';

                tool.turnOnCameraBtn = new ButtonInstance({
                    className: 'webrtc-video-settings_popup_camera_item',
                    label: Q.getObject("webrtc.settingsPopup.webCamera", tool.text),
                    type: 'camera',
                    icon: _controlsToolIcons.screen,
                    deviceId: 'auto',
                    handler: function (e) {
                        var turnCameraOn = function () {
                            tool.toggleRadioButton(tool.turnOnCameraBtn);

                            tool.webrtcSignalingLib.localMediaControls.requestCamera(function () {
                                var currentCamera = tool.webrtcSignalingLib.localMediaControls.frontCameraDevice();
                                if (currentCamera != null) {
                                    var btnToSwitchOn = tool.cameraListButtons.filter(function (cameraBtn) {
                                        return cameraBtn.deviceId == currentCamera.deviceId;
                                    })[0];

                                    if (btnToSwitchOn != null) {
                                        toggleCameraButtons(btnToSwitchOn);
                                    } else {
                                        toggleCameraButtons(tool.turnOffCameraBtn);
                                    }

                                    tool.loadCamerasList();
                                }
                                tool.state.controlsTool.updateControlBar();
                            }, function () {
                                var participant = tool.webrtcSignalingLib.localParticipant();
                                var enabledVideoTracks = participant.tracks.filter(function (t) {
                                    return t.screensharing;
                                })[0];
                                if (enabledVideoTracks != null)
                                    tool.toggleRadioButton(tool.startScreenSharingBtn);
                                else tool.toggleRadioButton(tool.turnOffCameraBtn);

                                tool.state.controlsTool.updateControlBar();
                            });
                        }

                        if (tool.webrtcSignalingLib.limits && (tool.webrtcSignalingLib.limits.video || tool.webrtcSignalingLib.limits.audio)) {
                            tool.webrtcSignalingLib.localMediaControls.canITurnCameraOn().then(function (result) {
                                turnCameraOn();
                            });
                        } else {
                            turnCameraOn();
                        }
                    }
                });

                tool.startScreenSharingBtn = new ButtonInstance({
                    className: 'webrtc-video-settings_popup_screen_item',
                    label: Q.getObject("webrtc.settingsPopup.screenSharing", tool.text),
                    type: 'screen',
                    icon: _controlsToolIcons.screen,
                    deviceId: 'screen',
                    handler: function (e) {
                        var btnInstance = this;
                        if (!btnInstance.button.classList.contains('Q_working')) btnInstance.button.classList.add('Q_working');

                        var turnScreensharingOn = function () {
                            tool.webrtcSignalingLib.screenSharing.startShareScreen(null, function () {
                                if (btnInstance.button.classList.contains('Q_working')) btnInstance.button.classList.remove('Q_working');
                                Q.Dialogs.pop();
                                tool.toggleRadioButton(btnInstance);
                                tool.state.controlsTool.closeAllDialogs();
                                tool.state.controlsTool.updateControlBar();
                            }, function () {
                                if (btnInstance.button.classList.contains('Q_working')) btnInstance.button.classList.remove('Q_working');

                                var currentCameraDevice = tool.webrtcSignalingLib.localMediaControls.currentCameraDevice();
                                if (currentCameraDevice != null) {
                                    var btnToSwitchOn = tool.cameraListButtons.filter(function (cameraBtn) {
                                        return cameraBtn.deviceId == currentCameraDevice.deviceId;
                                    })[0];
                                    if (btnToSwitchOn != null) tool.toggleRadioButton(btnToSwitchOn);
                                } else tool.toggleRadioButton(tool.turnOffCameraBtn);

                                tool.state.controlsTool.updateControlBar();
                            });
                        }

                        if (!tool.webrtcSignalingLib.screenSharing.usesIndependentSlots?.() && tool.webrtcSignalingLib.limits && (tool.webrtcSignalingLib.limits.video || tool.webrtcSignalingLib.limits.audio)) {
                            tool.webrtcSignalingLib.localMediaControls.canITurnCameraOn().then(function (result) {
                                turnScreensharingOn();
                            });
                        } else {
                            turnScreensharingOn();
                        }
                    }
                });

                let urlToOpen = tool.webrtcUserInterface.getOptions().presentationUrl;
                if(urlToOpen && urlToOpen.indexOf('http') !== 0) urlToOpen = 'http://' + urlToOpen;
                
                let hostnameToOpen = '';
                try {
                    if (urlToOpen) {
                        hostnameToOpen = new URL(urlToOpen).hostname.replace(/^www\./, '');
                    }
                } catch (e) {
                    urlToOpen = null;
                }

                tool.startScreenNewWindowBtn = new ButtonInstance({
                    className: 'webrtc-video-settings_popup_screen_item',
                    label: (Q.getObject("webrtc.settingsPopup.shareNewWindow", tool.text) || 'Share {{hostName}} in a new window').interpolate({ hostName: hostnameToOpen }),
                    type: 'screen',
                    icon: _controlsToolIcons.screen,
                    deviceId: 'screen',
                    handler: function (e) {
                        var btnInstance = this;
                        btnInstance.button.classList.add('Q_working');

                        
                        var turnScreensharingOn = function () {
                            window.open(urlToOpen, '_blank', "popup,toolbar=yes,menubar=yes,resizable=yes,width=800,height=600");

                            const dialogContent = document.createElement('DIV');
                            dialogContent.className = 'Media_webrtc_start_screen_content';
                            dialogContent.style.display = 'flex';
                            dialogContent.style.justifyContent = 'center';
                            dialogContent.style.padding = '10px';
                            const startButton = document.createElement('BUTTON');
                            startButton.className = 'Q_button';
                            startButton.innerHTML = Q.getObject("webrtc.settingsPopup.startShareNewWindow", tool.text);
                            dialogContent.appendChild(startButton);
                            startButton.addEventListener('click', function () {
                                tool.webrtcSignalingLib.screenSharing.startShareScreen({
                                    video: { 
                                        displaySurface: 'browser',
                                        preferCurrentTab: false,
                                        surfaceSwitching: "include",
                                        selfBrowserSurface: "exclude",
                                    },
                                    audio: true
                                }, function () {
                                    btnInstance.button.classList.remove('Q_working');
                                    Q.Dialogs.pop();
                                    tool.toggleRadioButton(btnInstance);
                                    tool.state.controlsTool.closeAllDialogs();
                                    tool.state.controlsTool.updateControlBar();
                                }, function () {
                                    btnInstance.button.classList.remove('Q_working');

                                    var currentCameraDevice = tool.webrtcSignalingLib.localMediaControls.currentCameraDevice();
                                    if (currentCameraDevice != null) {
                                        var btnToSwitchOn = tool.cameraListButtons.filter(function (cameraBtn) {
                                            return cameraBtn.deviceId == currentCameraDevice.deviceId;
                                        })[0];
                                        if (btnToSwitchOn != null) tool.toggleRadioButton(btnToSwitchOn);
                                    } else tool.toggleRadioButton(tool.turnOffCameraBtn);

                                    tool.state.controlsTool.updateControlBar();
                                });
                            });

                            let dialog = Q.Dialogs.push({
                                title: Q.getObject("webrtc.settingsPopup.startShareNewWindow", tool.text),
                                content: dialogContent,
                                className: 'Media_webrtc_dialog_start_screen_content',
                                onClose: function () {
                                    btnInstance.button.classList.remove('Q_working');
                                }
                            });


                        }

                        if (!tool.webrtcSignalingLib.screenSharing.usesIndependentSlots?.() && tool.webrtcSignalingLib.limits && (tool.webrtcSignalingLib.limits.video || tool.webrtcSignalingLib.limits.audio)) {
                            tool.webrtcSignalingLib.localMediaControls.canITurnCameraOn().then(function (result) {
                                turnScreensharingOn();
                            })
                                .catch(function () {
                                    btnInstance.button.classList.remove('Q_working');
                                });
                        } else {
                            turnScreensharingOn();
                        }
                    }
                });

                tool.startAnotherScreenSharingBtn = new ButtonInstance({
                    type: 'shareAnotherScreen',
                    className: 'webrtc-video-video_anotherScreen',
                    label: Q.getObject("webrtc.settingsPopup.shareAnotherScreen", tool.text),
                    icon: _controlsToolIcons.screen,
                    deviceId: 'screen',
                    handler: function () {
                        var turnScreensharingOn = function () {
                            tool.webrtcSignalingLib.screenSharing.startShareScreen(null, function () {
                                Q.Dialogs.pop();
                                tool.toggleRadioButton(tool.startScreenSharingBtn);
                                tool.state.controlsTool.closeAllDialogs();
                                tool.state.controlsTool.updateControlBar();
                            }, function () {
                                var currentCameraDevice = tool.webrtcSignalingLib.localMediaControls.currentCameraDevice();
                                if (currentCameraDevice != null) {
                                    var btnToSwitchOn = tool.cameraListButtons.filter(function (cameraBtn) {
                                        return cameraBtn.deviceId == currentCameraDevice.deviceId;
                                    })[0];
                                    if (btnToSwitchOn != null) tool.toggleRadioButton(btnToSwitchOn);
                                } else tool.toggleRadioButton(tool.turnOffCameraBtn);

                                tool.state.controlsTool.updateControlBar();
                            })

                        }

                        if (!tool.webrtcSignalingLib.screenSharing.usesIndependentSlots?.() && tool.webrtcSignalingLib.limits && (tool.webrtcSignalingLib.limits.video || tool.webrtcSignalingLib.limits.audio)) {
                            tool.webrtcSignalingLib.localMediaControls.canITurnCameraOn().then(function (result) {
                                turnScreensharingOn();
                            });
                        } else {
                            turnScreensharingOn();
                        }
                    }
                });
                tool.startAnotherScreenSharingBtn.hide()

                tool.stopScreenSharingBtn = new ButtonInstance({
                    type: 'turnScreenSharingOff',
                    className: 'webrtc-video-turn_off_screensharing',
                    label: Q.getObject("webrtc.settingsPopup.turnOffScreenSharing", tool.text),
                    icon: _controlsToolIcons.switchOffCameras,
                    deviceId: 'turnScreenSharingOff',
                    handler: function () {
                        tool.toggleRadioButton(tool.stopScreenSharingBtn);
                        tool.webrtcSignalingLib.screenSharing.stopShareScreen();
                    }
                });
                tool.stopScreenSharingBtn.hide();

                tool.startMobileScreenSharingBtn = new ButtonInstance({
                    type: 'mobileScreen',
                    className: 'webrtc-video-settings_popup_screen_item',
                    label: Q.getObject("webrtc.settingsPopup.screenSharing", tool.text),
                    icon: _controlsToolIcons.screen,
                    deviceId: 'screen',
                    handler: function (e) {
                        var btnInstance = this;
                        tool.webrtcSignalingLib.screenSharing.startShareScreen(null, function () {
                            Q.Dialogs.pop();
                            tool.toggleRadioButton(btnInstance);
                            tool.state.controlsTool.closeAllDialogs();
                            tool.state.controlsTool.updateControlBar();
                        }, function () {
                            var currentCameraDevice = tool.webrtcSignalingLib.localMediaControls.currentCameraDevice();
                            if (currentCameraDevice != null) {
                                var btnToSwitchOn = tool.cameraListButtons.filter(function (cameraBtn) {
                                    return cameraBtn.deviceId == currentCameraDevice.deviceId;
                                })[0];
                                if (btnToSwitchOn != null) tool.toggleRadioButton(btnToSwitchOn);
                            } else tool.toggleRadioButton(tool.turnOffCameraBtn);

                            tool.state.controlsTool.updateControlBar();
                        });
                    }
                });

                if (tool.webrtcSignalingLib.screenSharing.isActive()) {
                    tool.toggleRadioButton(tool.startScreenSharingBtn);
                }

                tool.turnOffCameraBtn = new ButtonInstance({
                    type: 'off',
                    className: 'webrtc-video-settings_popup_camera_item webrtc-video-turn_video_off',
                    label: Q.getObject("webrtc.settingsPopup.cameraIsTurnedOff", tool.text),
                    icon: _controlsToolIcons.switchOffCameras,
                    deviceId: 'off',
                    handler: function (e) {
                        tool.toggleRadioButton(tool.turnOffCameraBtn);
                        tool.webrtcSignalingLib.localMediaControls.disableVideo('camera');
                        Q.Dialogs.pop();
                        tool.state.controlsTool.closeAllDialogs();
                        tool.state.controlsTool.updateControlBar();
                    }
                });            

                if (!tool.webrtcSignalingLib.localMediaControls.currentCameraDevice()) {
                    tool.toggleRadioButton(tool.turnOffCameraBtn);
                }

                videoinputList.appendChild(tool.turnOnCameraBtn.button);
                if (!Q.info.useTouchEvents) videoinputList.appendChild(tool.startScreenSharingBtn.button);
                if (!Q.info.useTouchEvents && urlToOpen) videoinputList.appendChild(tool.startScreenNewWindowBtn.button);
                if (!Q.info.useTouchEvents) videoinputList.appendChild(tool.startAnotherScreenSharingBtn.button);
                if (tool.webrtcUserInterface.getOptions().showScreenSharingInSeparateScreen && !Q.info.useTouchEvents) videoinputList.appendChild(tool.stopScreenSharingBtn.button);
                if ((Q.info.useTouchEvents) && typeof cordova != 'undefined') videoinputList.appendChild(tool.startMobileScreenSharingBtn.button);
                videoinputList.appendChild(tool.turnOffCameraBtn.button);

                tool.videoinputListEl = videoinputList;

                tool.updateUIAccordingAccess();
                return videoinputList;
            },
            loadCamerasList: function () {
                var tool = this;
                if (tool.webrtcUserInterface.getOptions().audioOnlyMode) return;
                //location.reload();

                tool.clearCameraList();

                tool.webrtcSignalingLib.localMediaControls.videoInputDevices().forEach(function (mediaDevice, index) {
                    let label = mediaDevice.label;
                    if (Q.Users.loggedInUserId() == 'tccezzcp' || Q.Users.loggedInUserId() == 'xbmyvjne') {
                        if (mediaDevice.label == 'NDI Webcam Video 1' || mediaDevice.label == 'NDI Webcam Video 2') {
                            label = 'Front camera';
                        }
                    }
                    let cameraItem = new ButtonInstance({
                        className: 'webrtc-video-settings_popup_camera_item',
                        label: label || `Camera ${index}`,
                        type: 'camera',
                        deviceId: mediaDevice.deviceId,
                        icon:_controlsToolIcons.cameraTransparent,
                        handler: function (e) {
                            const btnInstance = this;
                            const radioBtnItem = btnInstance.button;
                            if (!radioBtnItem.classList.contains('Q_working')) radioBtnItem.classList.add('Q_working');
                            Q.Dialogs.pop();
                            tool.state.controlsTool.closeAllDialogs();

                            var toggle = function () {
                                tool.webrtcSignalingLib.localMediaControls.toggleCameras({ deviceId: mediaDevice.deviceId, groupId: mediaDevice.groupId }, function () {
                                    if (radioBtnItem.classList.contains('Q_working')) radioBtnItem.classList.remove('Q_working');

                                    var localScreens = tool.webrtcSignalingLib.localParticipant().screens;
                                    var i, screen;
                                    for (i = 0; screen = localScreens[i]; i++) {
                                        tool.webrtcUserInterface.screenRendering.updateLocalScreenClasses(screen);
                                    }
                                    tool.toggleRadioButton(cameraItem);

                                    tool.state.controlsTool.updateControlBar();
                                }, function (e) {
                                    if (radioBtnItem.classList.contains('Q_working')) radioBtnItem.classList.remove('Q_working');
                                    if (_isiOSCordova) Q.Media.WebRTC.showIosPermissionsInstructions('Camera');
                                    if (e.name == 'NotAllowedDueLimit') {
                                        tool.webrtcUserInterface.notice.show(tool.text.webrtc.notices.allowedVideoLimit.interpolate({ limit: e.limit }));
                                    } else if (e.name == 'NotAllowedError' || e.name == 'MediaStreamError') {
                                        Q.Media.WebRTC.showBrowserPermissionsInstructions('camera');
                                    } else {
                                        Q.alert(Q.getObject("webrtc.notices.cameraStartError", tool.text));
                                    }
                                })
                            }

                            if (tool.webrtcSignalingLib.limits && (tool.webrtcSignalingLib.limits.video || tool.webrtcSignalingLib.limits.audio)) {
                                tool.webrtcSignalingLib.localMediaControls.canITurnCameraOn().then(function () {
                                    tool.turnOnCamera();
                                });
                            } else {
                                toggle();
                            }


                        }
                    });

                    tool.videoinputListEl.insertBefore(cameraItem.button, tool.videoinputListEl.firstChild);

                    tool.cameraListButtons.push(cameraItem);

                    if (tool.webrtcSignalingLib.localMediaControls.currentCameraDevice() != null && tool.webrtcSignalingLib.localMediaControls.currentCameraDevice().deviceId == mediaDevice.deviceId) {
                        tool.toggleRadioButton(cameraItem);
                    }
                });

                //if(turnOnCameraItem.parentNode != null) turnOnCameraItem.parentNode.removeChild(turnOnCameraItem);
                tool.turnOnCameraBtn.remove();

                tool.updateUIAccordingAccess();

            },
            updateCamerasList: function (e) {
                var tool = this;
                let cameraIsActive = false;
                tool.cameraListButtons.forEach(function (cameraItem) {
                    let currentCameraDevice = tool.webrtcSignalingLib.localMediaControls.currentCameraDevice();
                    if (currentCameraDevice != null && currentCameraDevice.deviceId == cameraItem.deviceId) {
                        tool.toggleRadioButton(cameraItem);
                        cameraIsActive = true
                    }

                });
                if (!cameraIsActive) {
                    tool.toggleRadioButton(tool.turnOffCameraBtn);
                }

                if(e && (e.eventName == 'screensharingStarted' || e.eventName == 'screensharingStopped')) {
                    if (tool.webrtcSignalingLib.screenSharing.isActive()) {
                        tool.toggleRadioButton(tool.startScreenSharingBtn);
                    } else {
                        tool.toggleRadioButton(tool.stopScreenSharingBtn);
                    }
                }
            },
            clearCameraList: function () {
                var tool = this;
                for (var c in tool.cameraListButtons) {
                    tool.cameraListButtons[c].remove();
                }
            },
            toggleRadioButton: function (buttonObj) {
                var tool = this;
                var deselectCameraButtons = function () {
                    for (var i in tool.cameraListButtons) {
                        if (tool.cameraListButtons[i] == buttonObj) continue;
                        tool.cameraListButtons[i].switchToRegularState();
                    }
                }

                if (buttonObj.type == 'camera') {
                    deselectCameraButtons();
                    if (!tool.webrtcUserInterface.getOptions().showScreenSharingInSeparateScreen) {
                        tool.startScreenSharingBtn.switchToRegularState();
                        tool.turnOffCameraBtn.textEl.innerHTML = Q.getObject("webrtc.settingsPopup.turnOffVideo", tool.text);
                    } else {
                        tool.turnOffCameraBtn.textEl.innerHTML = Q.getObject("webrtc.settingsPopup.turnOffCameras", tool.text);
                    }
                    tool.turnOffCameraBtn.switchToRegularState();
                } else if (buttonObj.type == 'screen') {
                    if (!tool.webrtcUserInterface.getOptions().showScreenSharingInSeparateScreen) {
                        deselectCameraButtons();
                        tool.turnOffCameraBtn.switchToRegularState();
                    } else {
                        tool.startAnotherScreenSharingBtn.show();
                        tool.stopScreenSharingBtn.show();
                    }

                } else if (buttonObj.type == 'mobileScreen') {
                    if (!tool.webrtcUserInterface.getOptions().showScreenSharingInSeparateScreen) {
                        deselectCameraButtons();
                        tool.turnOffCameraBtn.switchToRegularState();
                    } else {
                        tool.stopScreenSharingBtn.show();
                    }

                } else if (buttonObj.type == 'turnScreenSharingOff') {
                    tool.startScreenSharingBtn.switchToRegularState();
                    tool.startAnotherScreenSharingBtn.hide();
                    tool.stopScreenSharingBtn.hide();
                    tool.startScreenNewWindowBtn.switchToRegularState();
                } else if (buttonObj.type == 'off') {
                    deselectCameraButtons();
                    if (!tool.webrtcUserInterface.getOptions().showScreenSharingInSeparateScreen) {
                        tool.startScreenSharingBtn.switchToRegularState();
                        tool.startAnotherScreenSharingBtn.hide();
                        tool.stopScreenSharingBtn.hide();
                    }
                    tool.turnOffCameraBtn.textEl.innerHTML = Q.getObject("webrtc.settingsPopup.cameraIsTurnedOff", tool.text);
                }

                if (typeof buttonObj == "undefined") return;

                buttonObj.makeActive();
            },
            turnOnCamera: function (callback) {
                var tool = this;
                tool.webrtcSignalingLib.localMediaControls.requestCamera(function () {
                    var currentCamera = tool.webrtcSignalingLib.localMediaControls.frontCameraDevice();
                    if (currentCamera != null) {
                        var btnToSwitchOn = tool.cameraListButtons.filter(function (cameraBtn) {
                            return cameraBtn.deviceId == currentCamera.deviceId;
                        })[0];

                        if (btnToSwitchOn != null) {
                            toggleCameraButtons(btnToSwitchOn);
                        } else {
                            toggleCameraButtons(tool.turnOffCameraBtn);
                        }

                        tool.loadCamerasList();
                    }
                    tool.state.controlsTool.updateControlBar();
                    if(callback) {
                        callback();
                    }
                }, function (e) {
                    var participant = tool.webrtcSignalingLib.localParticipant();
                    var enabledVideoTracks = participant.tracks.filter(function (t) {
                        return t.screensharing;
                    })[0];
                    if (enabledVideoTracks != null)
                        tool.toggleRadioButton(tool.startScreenSharingBtn);
                    else tool.toggleRadioButton(tool.turnOffCameraBtn);

                    tool.state.controlsTool.updateControlBar();
                    if (_isiOSCordova) {
                        Q.Media.WebRTC.showIosPermissionsInstructions('Camera');
                    } else if (e.name == 'NotAllowedError' || e.name == 'MediaStreamError') {
                        Q.Media.WebRTC.showBrowserPermissionsInstructions('camera');
                    }

                    if(callback) {
                        callback(e);
                    }
                });
            },
            screenSharingButton: function () {
                var tool = this;
                return tool.startScreenSharingBtn;
            },
            stopScreenSharingButton: function () {
                var tool = this;
                return tool.stopScreenSharingBtn;
            },
            refresh: function () {
                var tool = this;
            }
        }

    );

})(window.jQuery, window);