/**
 * Base of the livestreaming editor dialogs that add (or edit) a camera / microphone source
 * (see CameraSourceDialog, MicrophoneSourceDialog).
 *
 * One instance per opening: the dialog is built by open() and destroyed when it is closed (OK, close button, Escape),
 * so nothing is left over from a previous opening.
 *
 * Stream ownership:
 *  - the dialog stops only the streams it opened itself (getUserMedia): on Cancel/close, or when another device is selected;
 *  - on OK with "separate" source type the stream is handed to onOk and from then on belongs to the caller;
 *  - on OK with "webrtc" source type the dialog stops its own stream: the caller only switches the WebRTC device;
 *  - the stream of an edited source (options.source) is shown, but never stopped by the dialog.
 *
 * @class MediaInputSourceDialog
 * @constructor
 * @param {Object} tool livestreamingEditor tool
 * @param {Object} kind what kind of input the dialog is for (set by CameraSourceDialog / MicrophoneSourceDialog):
 *  { deviceKind: 'videoinput'|'audioinput', title, editTitle, className, contentClassName, radioName,
 *    separateText, webrtcText, noDevicesText, preview: true to show a video preview,
 *    constraints(deviceId): getUserMedia constraints (deviceId is null for the default device),
 *    result(stream): extra fields passed to onOk (e.g. size of a camera) }
 * @param {Object} options
 * @param {Function} options.Dialog the editor's SimpleDialog constructor
 * @param {Object} [options.source] source being edited (has mediaStream and name); omit to add a new source
 * @param {String} [options.defaultName] name of a new source
 * @param {Function} [options.onOk] called with { stream, name, deviceId, sourceType: 'separate'|'webrtc', ... };
 *  stream is null for 'webrtc'
 * @param {Function} [options.onClose] called when the dialog is closed (also after OK)
 */
Q.Media.WebRTC.livestreaming.MediaInputSourceDialog = function (tool, kind, options = {}) {
    var dialogInstance = this;
    var editedSource = options.source || null;
    var _dialog = null;
    var _closed = false;
    var _requestId = 0; // newer getUserMedia request supersedes the pending one

    var _stream = null;        // stream shown/selected in the dialog
    var _ownsStream = false;   // true if _stream was opened by this dialog (and so is stopped by it)

    var _contentEl, _previewParentEl, _previewVideoEl, _noticesEl, _devicesListEl, _nameInputEl, _separateInputEl, _okButtonEl, _reloadEl;

    this.isOpen = function () {
        return _dialog != null && !_closed;
    };

    this.open = function () {
        if (_dialog || _closed) return dialogInstance;
        buildContent();
        _dialog = new options.Dialog({
            content: _contentEl,
            rectangleToShowIn: null,
            className: kind.className,
            title: editedSource ? kind.editTitle : kind.title,
            onHide: function () {
                close();
            }
        });

        if (editedSource) {
            _nameInputEl.value = editedSource.name || '';
            setStream(editedSource.mediaStream || null, false);
        } else {
            _nameInputEl.value = options.defaultName || '';
        }
        loadDevices(!editedSource);
        return dialogInstance;
    };

    this.close = function () {
        close();
    };

    function close() {
        if (_closed) return;
        _closed = true;
        _requestId++; // results of pending getUserMedia requests are stopped when they arrive
        releaseStream();
        if (_previewVideoEl) _previewVideoEl.srcObject = null;
        if (_dialog) _dialog.destroy();
        if (options.onClose) options.onClose();
    }

    function releaseStream() {
        if (_stream && _ownsStream) {
            _stream.getTracks().forEach(function (track) { track.stop(); });
        }
        _stream = null;
        _ownsStream = false;
    }

    function setStream(stream, owned) {
        if (stream === _stream) return;
        releaseStream();
        _stream = stream;
        _ownsStream = !!(stream && owned);
        _okButtonEl.classList.toggle('live-editor-button-inactive', !stream);
        updatePreview();
    }

    function streamDeviceId(stream) {
        let track = stream && stream.getTracks().filter(function (t) { return t.readyState == 'live'; })[0];
        return track && track.getSettings ? track.getSettings().deviceId : null;
    }

    // opens the device (deviceId null: default device); the stream becomes the dialog's own one
    function acquireStream(deviceId) {
        let requestId = ++_requestId;
        // the dialog's previous stream is stopped first: some devices can not be opened twice
        if (_ownsStream) setStream(null);
        return navigator.mediaDevices.getUserMedia(kind.constraints(deviceId))
            .then(function (stream) {
                if (_closed || requestId != _requestId) {
                    stream.getTracks().forEach(function (track) { track.stop(); });
                    return null;
                }
                showNotice('');
                setStream(stream, true);
                return stream;
            })
            .catch(function (error) {
                if (!_closed && requestId == _requestId) showNotice(error.message || String(error));
                return null;
            });
    }

    function enumerateDevices() {
        return navigator.mediaDevices.enumerateDevices().then(function (devices) {
            return devices.filter(function (device) { return device.kind == kind.deviceKind; });
        });
    }

    function fillDevicesList(devices) {
        _devicesListEl.innerHTML = '';
        devices.forEach(function (device, i) {
            let option = document.createElement('OPTION');
            option.value = device.deviceId;
            option.textContent = device.label || (kind.deviceKind == 'videoinput' ? 'Camera ' : 'Microphone ') + (i + 1);
            _devicesListEl.appendChild(option);
        });
        let current = streamDeviceId(_stream);
        if (current && devices.some(function (d) { return d.deviceId == current; })) _devicesListEl.value = current;
    }

    /**
     * Fills the devices list. When acquire is true (new source, reload, or the current device is gone),
     * the default device is opened first: device labels are only available once access is granted.
     */
    function loadDevices(acquire) {
        return enumerateDevices().then(function (devices) {
            if (_closed) return;
            if (devices.length == 0) {
                fillDevicesList([]);
                showNotice(kind.noDevicesText);
                return;
            }
            let current = streamDeviceId(_stream);
            let currentExists = current && devices.some(function (d) { return d.deviceId == current; });
            if (!acquire && currentExists) {
                fillDevicesList(devices);
                return;
            }
            let deviceId = currentExists ? current : null;
            return acquireStream(deviceId).then(function () {
                if (_closed) return;
                return enumerateDevices().then(function (devicesWithLabels) {
                    if (!_closed) fillDevicesList(devicesWithLabels);
                });
            });
        }).catch(function (error) {
            if (!_closed) showNotice(error.message || String(error));
        });
    }

    function updatePreview() {
        if (!kind.preview || !_previewParentEl) return;
        if (!_previewVideoEl) {
            _previewVideoEl = document.createElement('VIDEO');
            _previewVideoEl.muted = true;
            _previewVideoEl.playsInline = true;
            _previewParentEl.appendChild(_previewVideoEl);
        }
        _previewVideoEl.srcObject = _stream;
        if (_stream) {
            let playPromise = _previewVideoEl.play();
            if (playPromise && playPromise.catch) playPromise.catch(function () {});
        }
    }

    function showNotice(notice) {
        if (_noticesEl) _noticesEl.textContent = notice || '';
    }

    function onOk() {
        if (_okButtonEl.classList.contains('live-editor-button-inactive')) return;
        let sourceType = _separateInputEl.checked ? 'separate' : 'webrtc';
        let result = {
            name: _nameInputEl.value,
            deviceId: streamDeviceId(_stream) || _devicesListEl.value || null,
            sourceType: sourceType,
            stream: null
        };
        if (sourceType == 'separate') {
            result.stream = _stream;
            if (kind.result) Object.assign(result, kind.result(_stream));
            _ownsStream = false; // handed to the caller
        }
        let onOkCallback = options.onOk;
        close(); // stops the dialog's own stream if it was not handed over ('webrtc')
        if (onOkCallback) onOkCallback(result);
    }

    function el(tag, className, parent, html) {
        let element = document.createElement(tag);
        if (className) element.className = className;
        if (html != null) element.innerHTML = html;
        if (parent) parent.appendChild(element);
        return element;
    }

    function buildContent() {
        _contentEl = el('DIV', 'live-editor-dialog-window-content' + (kind.contentClassName ? ' ' + kind.contentClassName : ''));

        if (kind.preview) {
            let previewBox = el('DIV', 'live-editor-dialog-camera-preview', _contentEl);
            _previewParentEl = el('DIV', 'live-editor-dialog-camera-preview-inner', previewBox);
            _noticesEl = el('DIV', 'live-editor-dialog-notices', previewBox);
        }

        let controls = el('DIV', 'live-editor-dialog-add-source-controls', _contentEl);
        let controlsInner = el('DIV', 'live-editor-dialog-add-source-controls-inner', controls);

        let devicesCon = el('DIV', 'live-editor-dialog-add-source-controls-item live-editor-dialog-add-source-controls-devices', controlsInner);
        let devicesCaption = el('DIV', 'live-editor-dialog-add-source-controls-caption', devicesCon, 'Devices ');
        _reloadEl = el('DIV', 'live-editor-dialog-add-source-controls-reload', devicesCaption, tool.icons.reload);
        let devicesListCon = el('DIV', 'live-editor-dialog-add-source-controls-config live-editor-dialog-add-source-list-con', devicesCon);
        _devicesListEl = el('SELECT', 'live-editor-dialog-add-source-devices-list', devicesListCon);

        let nameCon = el('DIV', 'live-editor-dialog-add-source-controls-item live-editor-dialog-add-source-controls-name', controlsInner);
        el('DIV', 'live-editor-dialog-add-source-controls-caption', nameCon, 'Name');
        let nameInputCon = el('DIV', 'live-editor-dialog-add-source-controls-config live-editor-dialog-add-source-name-con', nameCon);
        _nameInputEl = el('INPUT', 'live-editor-dialog-add-source-name-input', nameInputCon);
        _nameInputEl.type = 'text';

        let typeCon = el('DIV', 'live-editor-dialog-add-source-controls-item live-editor-dialog-add-source-controls-type', controlsInner);
        el('DIV', 'live-editor-dialog-add-source-controls-caption', typeCon, '');
        let typeInputCon = el('DIV', 'live-editor-dialog-add-source-controls-config live-editor-dialog-add-source-type-con', typeCon);
        // unique radio group name: several dialogs may exist at once
        let radioName = kind.radioName + '-' + Math.random().toString(36).slice(2);
        _separateInputEl = createRadio(typeInputCon, radioName, 'separate', kind.separateText, true);
        createRadio(typeInputCon, radioName, 'webrtc', kind.webrtcText, false);

        if (!kind.preview) {
            _noticesEl = el('DIV', 'live-editor-dialog-add-source-notice', controlsInner);
        }

        // camera: buttons below the controls; microphone: below the whole content (as before)
        let buttonsCon = el('DIV', 'live-editor-dialog-add-source-buttons-con', kind.preview ? controls : _contentEl);
        _okButtonEl = el('BUTTON', 'live-editor-dialog-add-source-ok-btn live-editor-button live-editor-button-inactive', buttonsCon, 'OK');

        _devicesListEl.addEventListener('change', function () {
            if (_devicesListEl.value) acquireStream(_devicesListEl.value);
        });
        _reloadEl.addEventListener('click', function () {
            // re-reads the devices; the selected one is opened again only if it is gone
            loadDevices(false);
        });
        _okButtonEl.addEventListener('click', onOk);
    }

    function createRadio(parent, name, value, text, checked) {
        let label = el('LABEL', 'live-editor-dialog-add-source-type-label', parent);
        let input = el('INPUT', 'live-editor-dialog-add-source-type-input', label);
        input.name = name;
        input.type = 'radio';
        input.value = value;
        input.checked = !!checked;
        el('SPAN', 'live-editor-dialog-add-source-type-label-text', label, text);
        return input;
    }
}
