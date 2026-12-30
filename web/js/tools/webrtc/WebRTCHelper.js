/**
 * Media.WebRTCHelper — camera/microphone capture helper for Media.WebRTC.
 *
 * Extracted out of WebRTC.js: getUserMedia() wrapping (including the
 * Cordova iosrtc fallback used on iOS < 14), the HD-preferring capture
 * used before falling back to whatever resolution the browser picks, and
 * the "how to grant permission" instruction dialogs shown when a user has
 * denied camera/mic access.
 *
 * All methods are static -- this is a stateless namespace, not a class
 * to instantiate.
 */
(function (root, factory) {
	if (typeof module === 'object' && module.exports) {
		module.exports = factory();
	} else {
		var impl = factory();
		root.Q = root.Q || {};
		root.Q.Media = root.Q.Media || {};
		root.Q.Media.WebRTCHelper = impl;
		if (typeof Q !== 'undefined' && Q.exports) {
			Q.exports(impl);
		}
	}
}(typeof self !== 'undefined' ? self : this, function () {
	'use strict';

	var WebRTCHelper = {
		/**
		 * Use the iosrtc Cordova plugin's API to get camera/mic permissions
		 * -- needed on iOS < 14. Media.WebRTC sets this once its own
		 * options are known, before getMediaStream() is ever called.
		 * @property useCordovaPlugins
		 * @type Boolean
		 */
		useCordovaPlugins: false
	};

	function _text() {
		return Q.Text.collection[Q.Text.language]['Media/content'];
	}

	var _logMethod = null;
	function log() {
		if (!_logMethod) {
			var appDebug = Q.Media && Q.Media.WebRTCdebugger;
			if (!appDebug) return;
			_logMethod = appDebug.createLogMethod('WebRTCHelper.js');
		}
		_logMethod.apply(null, arguments);
	}

	/**
	 * Show dialog with instructions in case when it's impossible to access
	 * microphone or camera (regular web / non-Cordova-iosrtc path).
	 * @method showInstructionsDialog
	 * @param {String} [kind] Name of device that is not accessible.
	 */
	WebRTCHelper.showInstructionsDialog = function (kind) {
		var text = _text();
		var instructionsPermissionDialog = document.createElement('DIV');
		instructionsPermissionDialog.className = 'Media_webrtc_devices_dialog_inner';
		var dialogList = document.createElement('OL');
		dialogList.className = 'Media_webrtc_instructions_dialog';

		if (Q.info.platform === 'ios') {
			dialogList.innerHTML = `<div>` + text.webrtc.webIosInstructionsDialog.permissionDenied.interpolate({kind: kind}) + `</div>`;
		} else {
			dialogList.innerHTML = `<div>` + text.webrtc.webInstructionsDialog.permissionDenied.interpolate({kind: kind}) + `</div>
								<li>` + Q.getObject("webrtc.webInstructionsDialog.point1", text) + `</li>
								<li>` + text.webrtc.webInstructionsDialog.point2.interpolate({hostname: location.hostname}) + `</li>`;
		}

		instructionsPermissionDialog.appendChild(dialogList);
		Q.Dialogs.push({
			emoji: '🎤',
			title: Q.getObject("webrtc.webInstructionsDialog.dialogTitle", text),
			className: 'Media_webrtc_devices_dialog',
			content: instructionsPermissionDialog,
			apply: true
		});
	};

	/**
	 * Show dialog with instructions in case when it's impossible to access
	 * microphone or camera via the Cordova iosrtc plugin.
	 * @method showInstructionsDialogIos
	 * @param {String} [kind] Name of device that is not accessible.
	 */
	WebRTCHelper.showInstructionsDialogIos = function (kind) {
		var text = _text();
		var instructionsPermissionDialog = document.createElement('DIV');
		instructionsPermissionDialog.className = 'Media_webrtc_devices_dialog_inner';
		var dialogList = document.createElement('OL');
		dialogList.className = 'Media_webrtc_instructions_dialog';
		dialogList.innerHTML = `<div>` + text.webrtc.iosInstructionsDialog.permissionDenied.interpolate({kind: kind}) + `</div>
							<li>` + Q.getObject("webrtc.iosInstructionsDialog.point1", text) + `</li>
							<li>` + Q.getObject("webrtc.iosInstructionsDialog.point2", text) + `</li>
							<li>` + text.webrtc.iosInstructionsDialog.point3.interpolate({kind: kind}) + `</li>
							<li>` + text.webrtc.iosInstructionsDialog.point4.interpolate({communityId: Q.Users.communityId}) + `</li>`;
		instructionsPermissionDialog.appendChild(dialogList);
		Q.Dialogs.push({
			emoji: '🎤',
			title: Q.getObject("webrtc.iosInstructionsDialog.dialogTitle", text),
			className: 'Media_webrtc_devices_dialog',
			content: instructionsPermissionDialog,
			apply: true
		});
	};

	/**
	 * Prepare media tracks while user are joining the room and publish them
	 * after user is joined the room.
	 * @method getMediaStream
	 */
	WebRTCHelper.getMediaStream = function (constrains) {
		log('getMediaStream: video = ', constrains);

		if (Q.info.isCordova && Q.info.platform === 'ios' && WebRTCHelper.useCordovaPlugins) {
			return new Promise(function (resolve, reject) {

				cordova.plugins.iosrtc.enumerateDevices().then(function (mediaDevicesList) {
					var mediaDevices = mediaDevicesList;

					var videoDevices = 0;
					var audioDevices = 0;
					for (var i in mediaDevices) {
						if (mediaDevices[i].kind.indexOf('video') != -1) {
							videoDevices++;
						} else if (mediaDevices[i].kind.indexOf('audio') != -1) {
							audioDevices++;
						}
					}

					if (constrains.video && videoDevices != 0 && constrains.audio && audioDevices != 0) {

						cordova.plugins.iosrtc.getUserMedia({ video: true, audio: false })
							.then(function (videoStream) {
								log('requestVideoStream: got stream');
								cordova.plugins.iosrtc.getUserMedia({ video: false, audio: true })
									.then(function (audioStream) {
										log('requestAudioStream: got stream');
										resolve([videoStream, audioStream]);
									})
									.catch(function (err) {
										WebRTCHelper.showInstructionsDialogIos('Microphone');
									});
							})
							.catch(function (err) {
								WebRTCHelper.showInstructionsDialogIos('Camera');
							});

					} else if (constrains.video && videoDevices != 0) {

						cordova.plugins.iosrtc.getUserMedia({ video: true, audio: false })
							.then(function (videoStream) {
								log('requestVideoStream: got stream');
								resolve([videoStream]);
							})
							.catch(function (err) {
								WebRTCHelper.showInstructionsDialogIos('Camera');
							});
					} else if (constrains.audio && audioDevices != 0) {

						cordova.plugins.iosrtc.getUserMedia({ video: false, audio: true })
							.then(function (audioStream) {
								log('requestVideoStream: got stream');

								resolve([audioStream]);
							})
							.catch(function (err) {
								WebRTCHelper.showInstructionsDialogIos('Microphone');
							});
					}

				}).catch(function (err) {
					reject(err);
				});

			});
		}

		return new Promise(function (resolve, reject) {
			log('getMediaStream: before enumerate');

			navigator.mediaDevices.enumerateDevices().then(function (mediaDevices) {
				var videoDevices = 0;
				var audioDevices = 0;
				for (var i in mediaDevices) {
					if (mediaDevices[i].kind === 'videoinput' || mediaDevices[i].kind === 'video') {
						videoDevices++;
					} else if (mediaDevices[i].kind === 'audioinput' || mediaDevices[i].kind === 'audio') {
						audioDevices++;
					}
				}

				log('getMediaStream: before getUserMedia', constrains);

				navigator.mediaDevices.getUserMedia({ video: videoDevices != 0 ? constrains.video : false, audio: audioDevices != 0 ? constrains.audio : false })
					.then(function (stream) {
						log('getMediaStream: getUserMedia: got stream');

						resolve([stream]);
					}).catch(function (err) {
						reject(err);
					});
			}).catch(function (e) {
				reject(e);
			});
		});
	};

	/**
	 * Tries to get the stream in HD (1280x720) first, and falls back to
	 * whatever resolution the browser picks if the HD request fails (e.g.
	 * camera doesn't support that exact resolution).
	 * @method getMediaStreamPreferHD
	 */
	WebRTCHelper.getMediaStreamPreferHD = function (constrains) {
		if (!constrains.video) {
			return WebRTCHelper.getMediaStream(constrains);
		}

		//"ideal" picks the closest mode the camera has (e.g. 1280x960 or 960x540) instead of failing
		//and falling back to the browser default of 640x480
		var hdVideoConstraints = Object.assign(
			{},
			constrains.video === true ? {} : constrains.video,
			{ width: { ideal: 1280 }, height: { ideal: 720 } }
		);

		return WebRTCHelper.getMediaStream(Object.assign({}, constrains, { video: hdVideoConstraints }))
			.catch(function () {
				return WebRTCHelper.getMediaStream(constrains);
			});
	};

	/**
	 * Check whether the user has already granted permission for one or
	 * more kinds of media device.
	 * @method hasMediaPermissions
	 * @param {Array} [types] Which permissions to query -- any of
	 *   'camera', 'microphone'. Defaults to querying both.
	 * @return {Promise} Resolves to true if any of the requested types
	 *   is granted.
	 */
	WebRTCHelper.hasMediaPermissions = function (types) {
		types = (types && types.length) ? types : ['camera', 'microphone'];

		// 1. Try Permissions API
		if (navigator.permissions) {
			return Promise.all(types.map(function (name) {
				return navigator.permissions.query({ name: name });
			}))
				.then(function (results) {
					return results.some(function (result) {
						return result.state === "granted";
					});
				})
				.catch(function () {
					return navigator.mediaDevices.enumerateDevices().then(function (devices) {
						return devices.some(function (d) { return d.label; });
					});
				});
		}

		// 2. No Permissions API → fallback
		return navigator.mediaDevices.enumerateDevices().then(function (devices) {
			return devices.some(function (d) { return d.label; });
		});
	};

	/**
	 * Loads avatar placeholder that is rendered until real user's avatar is loaded.
     * Usually should be loaded before joining the room
	 * @method loadUserAvatarPlaceholder
	 * @return {Promise} Resolves to image instance when image is loaded
	 */
    WebRTCHelper.loadUserAvatarPlaceholder = function loadPlaceholders() {
        return new Promise(function (resolve, reject) {
            const img = new Image();
            img.onload = function () {
                resolve(img);
            };
            img.onerror = () => resolve(null)
            img.src = Q.url('{{Media}}/img/connecting.svg');
        });
    };

	return WebRTCHelper;
}));
