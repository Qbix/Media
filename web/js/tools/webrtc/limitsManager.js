(function ($, window, undefined) {

    var ua = navigator.userAgent;
    var _isiOS = false;
    var _isAndroid = false;
    var _isiOSCordova = false;
    var _isAndroidCordova = false;
    if (ua.indexOf('iPad') != -1 || ua.indexOf('iPhone') != -1 || ua.indexOf('iPod') != -1) _isiOS = true;
    if (ua.indexOf('Android') != -1) _isAndroid = true;
    if (typeof cordova != 'undefined' && _isiOS) _isiOSCordova = true;
    if (typeof cordova != 'undefined' && _isAndroid) _isAndroidCordova = true;

    var _icons = {
        reset: '<svg id="Capa_1" enable-background="new 0 0 512.001 512.001" height="512" viewBox="0 0 512.001 512.001" width="512" xmlns="http://www.w3.org/2000/svg"><g><path d="m497 189.5h-56.88c-8.29 0-15 6.72-15 15s6.71 15 15 15h13.32v88c0 8.28 6.72 15 15 15 8.29 0 15-6.72 15-15v-88h13.56c8.28 0 15-6.72 15-15s-6.72-15-15-15z"/><path d="m169.4 219.5c8.284 0 15-6.716 15-15s-6.716-15-15-15h-43.4c-8.284 0-15 6.716-15 15v103c0 8.284 6.716 15 15 15h43.4c8.284 0 15-6.716 15-15s-6.716-15-15-15h-28.4v-21.5h25.2c8.284 0 15-6.716 15-15s-6.716-15-15-15h-25.2v-21.5z"/><path d="m386.19 219.5c8.28 0 15-6.72 15-15s-6.72-15-15-15h-43.4c-8.29 0-15 6.72-15 15v103c0 8.28 6.71 15 15 15h43.4c8.28 0 15-6.72 15-15s-6.72-15-15-15h-28.4v-21.5h25.19c8.29 0 15-6.72 15-15s-6.71-15-15-15h-25.19v-21.5z"/><path d="m70.69 322.5c3.52 0 7.06-1.23 9.91-3.74 6.22-5.47 6.82-14.95 1.35-21.17l-24.06-27.33c16.24-6.03 27.8-21.23 27.8-38.99 0-23.03-19.42-41.77-43.29-41.77h-27.38c-.01 0-.01 0-.02 0-8.28 0-15 6.72-15 15v103c0 8.28 6.72 15 15 15s15-6.72 15-15v-23.53l29.43 33.44c2.96 3.37 7.1 5.09 11.26 5.09zm-28.29-79.46c-2.94 0-7.61.01-12.26.04-.02-4.53-.05-18.84-.06-23.58h12.32c7.2 0 13.29 5.39 13.29 11.77s-6.09 11.77-13.29 11.77z"/><path d="m60.48 114.27c6.4 5.27 15.85 4.37 21.12-2.02 43.14-52.27 106.71-82.25 174.4-82.25 56.25 0 109.64 20.71 150.83 57.7h-22.31c-8.28 0-15 6.72-15 15 0 8.29 6.72 15 15 15h57.45c3.45 0 6.88-1.23 9.55-3.43 3.41-2.81 5.46-7.16 5.45-11.59v-57.42c0-8.29-6.72-15-15-15-8.29 0-15 6.71-15 15v20.2c-46.68-41.96-107.2-65.46-170.97-65.46-76.68 0-148.68 33.95-197.54 93.15-5.27 6.39-4.36 15.85 2.02 21.12z"/><path d="m256.79 292.5c-9.568.018-18.931-3.869-24.78-10.34-5.56-6.14-15.05-6.61-21.18-1.04-6.14 5.56-6.61 15.05-1.05 21.18 11.611 12.844 28.845 20.207 47.01 20.2 22.74 0 41.85-14.59 45.44-34.69 2.71-15.2-4.09-35.03-31.3-45.07-5.32-1.95-10.47-3.99-14.93-5.8-5.86-2.39-10.51-4.39-12.72-5.36-1.69-1.5-1.71-3.47-1.55-4.58.2-1.41 1.26-4.88 6.7-6.52 2.58-.78 5.13-1.04 7.57-.94 10.36.38 18.72 7.03 18.83 7.12 8.08 4.11 17.53 1.22 21.33-5.51 2.98-5.27 2.17-12.34-2.13-17.54-11.23-9.83-24.73-14.4-38.03-14.3-5.49.03-10.96.87-16.22 2.45-15.02 4.52-25.65 16.39-27.75 30.98-1.97 13.73 3.99 26.95 15.55 34.49.66.43 1.36.81 2.08 1.13.54.24 12.24 5.45 26.34 10.83 1.49.56 3.01 1.13 4.54 1.7 3.14 1.15 13.27 5.4 12.15 11.65-.85 4.79-7.18 9.96-15.9 9.96z"/><path d="m449.24 397.73c-6.38-5.27-15.84-4.37-21.11 2.02-42.66 51.69-105.29 81.58-172.13 82.24-56.961.583-111.386-20.199-153.1-57.69h22.31c8.28 0 15-6.72 15-15 0-8.29-6.72-15-15-15h-57.45c-8.06-.15-15.15 6.96-15 15.02v57.42c0 8.29 6.72 15 15 15 8.29 0 15-6.71 15-15v-20.2c47.205 42.46 108.759 66.036 173.24 65.45 75.83-.66 146.89-34.52 195.27-93.14 5.27-6.39 4.36-15.85-2.03-21.12z"/></g></svg>'
    }

    function log() { }
    if (Q.Media.WebRTCdebugger) {
        log = Q.Media.WebRTCdebugger.createLogMethod('limits.js')
    }

    /**
     * Media/webrtc/limitsManager tool.
     * Manages limits in the room
     * @module Media
     * @class Media webrtc
     * @constructor
     * @param {Object} options
     *  Hash of possible options
     */
    Q.Tool.define("Media/webrtc/limitsManager", function (options) {
        var tool = this;
        tool.roomStream = null;
        tool.limitsManagerUI = null;
        tool.limitsToggleCheckbox = null;
        tool.formInputs = {
            videoSlots: null,
            audioSlots: null,
            screenSlots: null,
            limitedMode: null,
            timeLimits: null,
            timeToSpeak: null,
            timeToEnd: null,
        };

        tool.loadStyles().then(function () {
            tool.loadRoomStream().then(function () {
                tool.createUI();
                tool.declareEventsHandlers();
                tool.updateInputValues();
                Q.handle(tool.state.onLoad, tool, []);
            });
        });
    },

        {
            publisherId: null,
            streamName: null,
            onRefresh: new Q.Event(),
            onTurnOnOff: new Q.Event(),
            onLimitsUpdate: new Q.Event(),
            onLoad: new Q.Event(),
        },

        {
            refresh: function () {
                tool.loadRoomStream().then(function () {
                    tool.createUI();
                });
            },
            loadStyles: function () {
                return new Promise(function (resolve, reject) {
                    Q.addStylesheet('{{Media}}/css/tools/webrtcLimitsManager.css?ts=' + Date.now(), function () {
                        resolve();
                    });
                });
            },
            loadRoomStream: function () {
                var tool = this;
                if(tool.roomStream) {
                    return new Promise(function (resolve, reject) {
                        tool.roomStream.refresh(function (err, stream) {
                            
                            tool.roomStream = stream;
                            resolve(stream);
                        }, {
                            fields: ['attributes']
                        });
                    });
                } else {
                    return new Promise(function (resolve, reject) {
                        Q.Streams.get(tool.state.publisherId, tool.state.streamName, function (err, stream) {
                            
                            tool.roomStream = stream;
                            resolve(stream);
                        }, {
                            fields: ['attributes']
                        });
                    });
                }
                
            },
            declareEventsHandlers: function () {
                var tool = this;
                var roomStream = tool.roomStream;

                roomStream.onMessage("Media/webrtc/turnLimitsOnOrOff").set(function (message) {
                    onMessageHandler(message, 'turnLimitsOnOrOff');
                }, tool);
                roomStream.onMessage("Media/webrtc/updateLimits").set(function (message) {
                    onMessageHandler(message, 'updateLimits');
                }, tool);

                function onMessageHandler(message, messageName) {
                    var message = JSON.parse(message.instructions);
                    if(message.byUserId != Q.Users.loggedInUserId()) {
                        tool.loadRoomStream().then(function () {
                            tool.updateInputValues();
                            let limits = tool.roomStream.getAttribute('limits');
                            if(messageName == 'updateLimits') {
                                Q.handle(tool.state.onLimitsUpdate, tool, [limits]);

                            } else if(messageName == 'turnLimitsOnOrOff'){
                                Q.handle(tool.state.onTurnOnOff, tool, [limits]);
                            }
                        });
                    }
                }
            },
            turnLimitsOnOrOff: function (actionToDo) {
                var tool = this;
                return new Promise(function (resolve, reject) {
                    Q.req("Media/webrtc", ['turnLimitsOnOrOff'], function (err, response) {
                        var msg = Q.firstErrorMessage(err, response && response.errors);
                        
                        if (msg) {
                            reject(msg);
                            console.error(msg)
                            return;
                        }
    
                        resolve()
                    }, {
                        method: 'post',
                        fields: {
                            publisherId: tool.roomStream.fields.publisherId,
                            streamName: tool.roomStream.fields.name,
                            actionToDo: actionToDo,
                        }
                    });
                });
            },
            createUI: function () {
                var tool = this;

                let container;
                if(!tool.limitsManagerUI) {
                    container = tool.limitsManagerUI = document.createElement('DIV');
                    container.className = 'webrtc-limits-manager';
                } else {
                    container = tool.limitsManagerUI;
                }
                
                container.innerHTML = '';

                container.appendChild(createToggleCheckbox());
                container.appendChild(createForm());

                function createToggleCheckbox() {
                    let limitsToggleCon = document.createElement('DIV');
                    limitsToggleCon.className = 'webrtc-permissions-limits-toggle';

                    let limitsToggleLabel = document.createElement('DIV');
                    limitsToggleLabel.className = 'webrtc-permissions-limitss-toggle-label';
                    limitsToggleLabel.innerHTML = 'Slot limits:';
                    limitsToggleCon.appendChild(limitsToggleLabel);

                    let limitsToggleCover = document.createElement('DIV');
                    limitsToggleCover.className = 'webrtc-permissions-limits-toggle-cover';
                    limitsToggleCon.appendChild(limitsToggleCover);

                    let limitsToggleButton = document.createElement('LABEL');
                    limitsToggleButton.className = 'webrtc-permissions-limits-toggle-button toggle-button-r';
                    limitsToggleCover.appendChild(limitsToggleButton);

                    let limitsToggleCheckbox = document.createElement('INPUT');
                    limitsToggleCheckbox.className = 'webrtc-permissions-limits-toggle-checkbox';
                    limitsToggleCheckbox.type = 'checkbox';
                    tool.limitsToggleCheckbox = limitsToggleCheckbox;

                    limitsToggleCheckbox.addEventListener('change', function () {
                        limitsToggleCheckbox.classList.add('Q_working');
                        tool.turnLimitsOnOrOff(limitsToggleCheckbox.checked ? 'on' : 'off').then(function () {
                            limitsToggleCheckbox.classList.remove('Q_working');
                            return tool.loadRoomStream().then(function () {
                                tool.updateInputValues();
                            });
                        }).catch(function (e) {
                            console.error(e);
                            limitsToggleCheckbox.classList.remove('Q_working');
                            limitsToggleCheckbox.checked = limitsToggleCheckbox.checked ? false : true;
                        });
                    })

                    limitsToggleButton.appendChild(limitsToggleCheckbox);

                    let limitsToggleKnobs = document.createElement('DIV');
                    limitsToggleKnobs.className = 'webrtc-permissions-limits-toggle-knobs';
                    limitsToggleButton.appendChild(limitsToggleKnobs);

                    let limitsToggleLayer = document.createElement('DIV');
                    limitsToggleLayer.className = 'webrtc-permissions-limits-toggle-layer';
                    limitsToggleButton.appendChild(limitsToggleLayer);

                    return limitsToggleCon;
                }

            
                function createForm() {
                    let formContainer = document.createElement('DIV');
                    formContainer.className = 'limits-form-container';

                    function addRow(className, labelText, input, hintText) {
                        let row = document.createElement('DIV');
                        row.className = 'limits-form-param ' + className;
                        formContainer.appendChild(row);

                        let label = document.createElement('DIV');
                        label.className = 'limits-form-label';
                        label.innerHTML = labelText;
                        if (hintText) {
                            let hint = document.createElement('DIV');
                            hint.className = 'limits-form-hint';
                            hint.innerHTML = hintText;
                            label.appendChild(hint);
                        }
                        row.appendChild(label);

                        let inputCon = document.createElement('DIV');
                        inputCon.className = 'limits-form-input';
                        inputCon.appendChild(input);
                        row.appendChild(inputCon);
                        return input;
                    }
                    function numberInput(className, placeholder) {
                        let input = document.createElement('INPUT');
                        input.className = 'limits-form-num-input ' + className;
                        input.type = 'number';
                        input.min = '0';
                        input.step = '1';
                        if (placeholder) input.placeholder = placeholder;
                        return input;
                    }
                    function checkbox(className) {
                        let input = document.createElement('INPUT');
                        input.className = 'limits-form-checkbox ' + className;
                        input.type = 'checkbox';
                        return input;
                    }

                    tool.formInputs.videoSlots = addRow('limits-manager-video-con', 'Video slots',
                        numberInput('limits-manager-video-input'),
                        'Cameras on at the same time. A speaker without camera also takes one, for the avatar.');
                    tool.formInputs.audioSlots = addRow('limits-manager-audio-con', 'Audio slots',
                        numberInput('limits-manager-audio-input'),
                        'Microphones on at the same time.');

                    tool.formInputs.limitedMode = addRow('limits-manager-limited-mode', 'Limited mode',
                        checkbox('limits-manager-limited-mode-i'),
                        'Speakers connect to each other directly; everyone else receives them through a tree of participants instead of a full mesh. Up to 20 people. Takes effect the next time the room starts (after everyone has left).');
                    tool.formInputs.screenSlots = addRow('limits-manager-screen-con', 'Screen slots',
                        numberInput('limits-manager-screen-input', 'same as video'),
                        'Limited mode only: screen shares at the same time, separate from cameras. Empty: same as video slots; 0: no screen sharing.');

                    tool.formInputs.timeLimits = addRow('limits-manager-time-limits', 'Time limits',
                        checkbox('limits-manager-time-limits-i'),
                        'When someone is waiting for a slot, take it away from the person who has held one the longest, after the times below. Off: people wait until someone turns their mic or camera off.');
                    tool.formInputs.timeToSpeak = addRow('limits-manager-time-speak', 'Time for speaker (seconds)',
                        numberInput('limits-manager-time-speak-i'));
                    tool.formInputs.timeToEnd = addRow('limits-manager-time-speak-end', 'Time for speaker to finish (seconds)',
                        numberInput('limits-manager-time-end-i'));

                    tool.formInputs.limitedMode.addEventListener('change', function () {
                        tool.updateDependentInputs();
                    });
                    tool.formInputs.timeLimits.addEventListener('change', function () {
                        tool.updateDependentInputs();
                    });

                    let buttons = document.createElement('DIV');
                    buttons.className = 'limits-manager-buttons';
                    formContainer.appendChild(buttons);

                    let saveBtn = document.createElement('BUTTON');
                    saveBtn.className = 'Q_button';
                    saveBtn.innerHTML = 'Save';
                    buttons.appendChild(saveBtn);

                    function seconds(input) {
                        return input.value === '' ? '' : Math.round(parseFloat(input.value) * 1000);
                    }

                    saveBtn.addEventListener('click', function () {
                        saveBtn.classList.add('Q_working');
                        Q.req("Media/webrtc", ['updateLimits'], function (err, response) {
                            saveBtn.classList.remove('Q_working');
                            var msg = Q.firstErrorMessage(err, response && response.errors);
                            if (msg) {
                                console.error(msg);
                                Q.alert(msg);
                                return;
                            }
                            tool.loadRoomStream().then(function () {
                                tool.updateInputValues();
                            });
                        }, {
                            method: 'post',
                            fields: {
                                publisherId: tool.roomStream.fields.publisherId,
                                streamName: tool.roomStream.fields.name,
                                videoSlots: tool.formInputs.videoSlots.value,
                                audioSlots: tool.formInputs.audioSlots.value,
                                screenSlots: tool.formInputs.screenSlots.value,
                                limitedMode: tool.formInputs.limitedMode.checked,
                                timeLimits: tool.formInputs.timeLimits.checked,
                                timeToTalk: seconds(tool.formInputs.timeToSpeak),
                                timeToEnd: seconds(tool.formInputs.timeToEnd),
                            }
                        });
                    });

                    return formContainer;
                }

            },
            updateDependentInputs: function () {
                var tool = this;
                let limits = tool.roomStream.getAttribute('limits');
                let active = !!(limits && limits.active);
                tool.formInputs.screenSlots.disabled = !active || !tool.formInputs.limitedMode.checked;
                tool.formInputs.timeToSpeak.disabled = !active || !tool.formInputs.timeLimits.checked;
                tool.formInputs.timeToEnd.disabled = !active || !tool.formInputs.timeLimits.checked;
            },
            updateInputValues: function () {
                var tool = this;
                let limits = tool.roomStream.getAttribute('limits');
                let active = !!(limits && limits.active);
                tool.limitsToggleCheckbox.checked = active;
                for (let name in tool.formInputs) {
                    tool.formInputs[name].disabled = !active;
                }
                if (limits) {
                    tool.formInputs.videoSlots.value = limits.video != null ? limits.video : '';
                    tool.formInputs.audioSlots.value = limits.audio != null ? limits.audio : '';
                    tool.formInputs.screenSlots.value = limits.screen != null ? limits.screen : '';
                    tool.formInputs.limitedMode.checked = limits.limitedMode === true;
                    //rooms saved before this setting existed had time limits
                    tool.formInputs.timeLimits.checked = limits.timeLimits !== false;
                    tool.formInputs.timeToSpeak.value = limits.minimalTimeOfUsingSlot ? limits.minimalTimeOfUsingSlot / 1000 : 0;
                    tool.formInputs.timeToEnd.value = limits.timeBeforeForceUserToDisconnect ? limits.timeBeforeForceUserToDisconnect / 1000 : 0;
                }
                tool.updateDependentInputs();
            }
        }
    );

})(window.jQuery, window);
