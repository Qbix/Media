/**
 * Dialog that adds a camera source to the livestreaming editor, or changes the device/name of an existing one
 * (options.source: the VideoInputSource). One instance per opening, destroyed when closed.
 * See MediaInputSourceDialog for the options and for which streams the dialog stops.
 *
 * Usage: new Q.Media.WebRTC.livestreaming.CameraSourceDialog(tool, { Dialog: SimpleDialog, onOk: ... }).open();
 *
 * @class CameraSourceDialog
 * @constructor
 * @param {Object} tool livestreamingEditor tool
 * @param {Object} options see MediaInputSourceDialog; onOk also gets originalSize: { width, height } and frameRate
 *  of the selected camera
 */
Q.Media.WebRTC.livestreaming.CameraSourceDialog = function (tool, options) {
    Q.Media.WebRTC.livestreaming.MediaInputSourceDialog.call(this, tool, {
        deviceKind: 'videoinput',
        title: 'Add camera source',
        editTitle: 'Camera source',
        className: 'live-editor-add-media-input',
        contentClassName: null,
        radioName: 'live-editor-video_input_type',
        separateText: 'Visible only in livestream',
        webrtcText: 'Visible to chat and in a livestream',
        noDevicesText: 'No video input devices detected',
        preview: true,
        constraints: function (deviceId) {
            return {
                audio: false,
                // a specific device: its own default resolution; the default device: as big as it supports
                video: deviceId ? { deviceId: { exact: deviceId } } : { width: { ideal: 4096 }, height: { ideal: 2160 } }
            };
        },
        result: function (stream) {
            let track = stream && stream.getVideoTracks()[0];
            let settings = track && track.getSettings ? track.getSettings() : {};
            return {
                originalSize: { width: settings.width || 'default', height: settings.height || 'default' },
                frameRate: settings.frameRate || 'default'
            };
        }
    }, options);
};
