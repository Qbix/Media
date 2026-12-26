/**
 * Dialog that adds an audio input (microphone) source to the livestreaming editor.
 * One instance per opening, destroyed when closed.
 * See MediaInputSourceDialog for the options and for which streams the dialog stops.
 *
 * Usage: new Q.Media.WebRTC.livestreaming.MicrophoneSourceDialog(tool, { Dialog: SimpleDialog, onOk: ... }).open();
 *
 * @class MicrophoneSourceDialog
 * @constructor
 * @param {Object} tool livestreamingEditor tool
 * @param {Object} options see MediaInputSourceDialog
 */
Q.Media.WebRTC.livestreaming.MicrophoneSourceDialog = function (tool, options) {
    Q.Media.WebRTC.livestreaming.MediaInputSourceDialog.call(this, tool, {
        deviceKind: 'audioinput',
        title: 'Add input audio source',
        editTitle: 'Input audio source',
        className: 'live-editor-add-media-input live-editor-add-audio-input',
        contentClassName: 'live-editor-dialog-window-add-mic',
        radioName: 'live-editor-audio_input_type',
        separateText: 'Only livestream viewers will hear this source',
        webrtcText: 'Everyone will hear this source',
        noDevicesText: 'No audio input devices detected',
        preview: false,
        constraints: function (deviceId) {
            return { audio: deviceId ? { deviceId: { exact: deviceId } } : true, video: false };
        }
    }, options);
};
