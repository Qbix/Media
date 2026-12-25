Q.Media.WebRTC.livestreaming.CanvasComposer = function (tool) {          
    function getOptions() {
        return tool.webrtcSignalingLib && tool.webrtcSignalingLib.getOptions()
    }        
    var _composerIsActive = false;
    var _canvas = null;
    var _canvasMediStream = null;
    var _mediaRecorder = null;
    var _mediaRecorders = [];
    var _fps = 30;
    var _videoTrackIsMuted = false;
    var _dataListeners = [];
    var _eventDispatcher = new EventSystem();

    var _scenes = [];
    var _activeScene = null;
    var _sources = new Map();
    var _participantOrder = []; // WebRTCUser ids in the order participants joined (global for all webrtc groups)
    
    var _defaultScene = null;
    var _globalAudioSources = [];
    var _webrtcAudioConnectedToDest = {};

    var _sceneTransition = null

    var _transitionData = {
        sceneFrom: null,
        sceneTo: null,
        transitionSceneItems: new Map()
    };

    var _size = {width:1920, height: 1080};
    var _reactionsSource = null; // see getReactionsSource

    var Scene = function () {
        var sceneInstance = this;
        this.id = generateId();
        this.title = null;
        this.sceneItems = [];
        this.sources = []; //usual user's visual and audio sources. This array corresponds to the list of sources in user's interface.
        this.removedWebrtcSources = []; //for tracking which sources were removed from canvas
        this.visualSources = []; //this array contains list onf visual sources from this.sources array. Any changes regarding visual sources in this.sources will cause changes in this.visualSources.
        this.additionalSources = []; //for titles
        this.overlayItems = []; //SceneItems drawn over everything else: watermarks, reactions (index 0 = on top)
        this.backgroundSources = []; //for backgrounds
        this.webrtcAudioSources = [];
        this.audioSources = [];
        this.videoAudioSources = [];
        this.eventDispatcher = new EventSystem();
        this.eventDispatcher.on('sourceAdded', updateVisualSourcesOrdering)
        this.eventDispatcher.on('sourceRemoved', updateVisualSourcesOrdering)
        this.eventDispatcher.on('sourceMoved', updateVisualSourcesOrdering)
        this.eventDispatcher.on('webrtcLayoutUpdated', updateVisualSourcesOrdering)
        this.updateVisualSourcesOrdering = updateVisualSourcesOrdering;

        function updateVisualSourcesOrdering() {
            //log('updateVisualSourcesOrdering START', sceneInstance.sources);
            let visualSources = [];

            //get all visual sourcesa
            //for(let i = sceneInstance.sources.length - 1; i >= 0; i--) {
            for(let i in sceneInstance.sceneItems) {
                let sceneItem = sceneInstance.sceneItems[i];
                //log('updateVisualSourcesOrdering for', source);

                if(sceneItem.source.sourceType == 'video' || sceneItem.source.sourceType == 'videoInput' || sceneItem.source.sourceType == 'image') {
                    visualSources.push(sceneItem)
                } else if (sceneItem.source.sourceType == 'group' && sceneItem.source.groupType == 'webrtc') {
                    //log('updateVisualSourcesOrdering: GROUP', source.sources[0], source.sources[1]);

                    const drawOrder = [...sceneItem.items.values()].sort((a, b) => b.currentZ() - a.currentZ());
                    for(let c in drawOrder) {
                    //for(let c = source.sources.length - 1; c >= 0; c--) {
                        if (drawOrder[c].isFinished()) {
                            drawOrder[c].parentGroup.items.delete(drawOrder[c].key);   // fade finished → remove
                            continue;
                        }
                        visualSources.push(drawOrder[c])
                        //log('updateVisualSourcesOrdering: GROUP FOR', visualSources[0], visualSources[1]);

                    }
                    //visualSources = [...visualSources, ...groupSources]
                    //log('updateVisualSourcesOrdering: GROUP2', visualSources[0], visualSources[1]);
                }

            }

            //log('updateVisualSourcesOrdering: visualSources', visualSources.map(o => o.name));

            //remove sources from rendering that are not in the list (but still are rendered) 
            for(let i = sceneInstance.visualSources.length - 1; i >= 0; i--) {
                let sceneItem = sceneInstance.visualSources[i];
                let sourceIsRemoved = true;
                for (let c in visualSources) {
                    if(sceneItem == visualSources[c]) {
                        sourceIsRemoved = false;
                        break;
                    }
                }
                if(sourceIsRemoved) {
                    sceneInstance.visualSources.splice(i, 1);
                }
            }

            //log('updateVisualSourcesOrdering rects BEFORE', JSON.stringify(visualSources.map(o=>o.kind)))
            //log('updateVisualSourcesOrdering rects BEFORE', visualSources[0], visualSources[1])
            //add sources to rendering (if it's new sources)
            //or change source's position in the rendering list (if source is already rendered)
            for (let s = visualSources.length - 1; s >= 0; s--) {
                let sceneItem = visualSources[s];
                let sourceIsRenderedAtIndex = false;
                for (let i in sceneInstance.visualSources) {
                    //log('updateVisualSourcesOrdering: for: for', source == sceneInstance.visualSources[i]);

                    if(sceneItem == sceneInstance.visualSources[i]) {
                        sourceIsRenderedAtIndex = i;
                        break;
                    }
                }

                //log('updateVisualSourcesOrdering: for sourceIsRenderedAtIndex', sourceIsRenderedAtIndex);
                if(sourceIsRenderedAtIndex === false && sceneItem.active == true) {
                    //log('updateVisualSourcesOrdering: add new source at the end');
                    //sceneInstance.visualSources.unshift(source);
                    sceneInstance.visualSources.splice(s, 0, sceneItem);

                } else {

                    //log('updateVisualSourcesOrdering: move source', sourceIsRenderedAtIndex, s);
                    sceneInstance.visualSources.splice(s, 0, sceneInstance.visualSources.splice(sourceIsRenderedAtIndex, 1)[0]);
                }
            }
            //sceneInstance.visualSources.reverse();
            //log('updateVisualSourcesOrdering:  sceneInstance.visualSources',  sceneInstance.visualSources);

        }

        this.eventDispatcher.on('sourceRemoved', function (removedSource) {
            log('sourceRemoved', removedSource)
            function removeChildSources(parentSources) {
                log('removeChildSources', parentSources)

                var nextToRemove = [];
                for(let c in parentSources) {
                    let parentSource = parentSources[c];

                    let scene = sceneInstance;
                    for (let i = scene.sources.length - 1; i >= 0; i--) {
                        let source = scene.sources[i];
                        if (source.parentGroup == parentSource) {
                            nextToRemove.push(source);
                            videoComposer.removeSource(source, true);
                        }
                    }

                    let i = scene.additionalSources.length;
                    while (i--) {
                        log('removeChildSources while', parentSources)
                        log('removeChildSources while baseSource', scene.additionalSources[i].baseSource)

                        if (scene.additionalSources[i].baseSource == parentSource) {
                            nextToRemove.push(scene.additionalSources[i]);
                            videoComposer.removeAdditionalSource(scene.additionalSources[i], true);
                        }
                    }
                    
                }
                if(nextToRemove.length != 0) {
                    removeChildSources(nextToRemove);
                }
            }
            removeChildSources([removedSource])
        });
    }

    function createScene(name) {
        log('canvasComposer: createScene');
        var newScene = new Scene();
        newScene.id = generateId();
        newScene.title = name;
        _scenes.push(newScene);

        _eventDispatcher.dispatch('sceneCreated', newScene);
        return newScene;
    }

    for(let i = 1; i <= 10; i++) {
        let scene = createScene('Scene ' + i);
        if(i == 1) _defaultScene = _activeScene = scene;
    }

    function removeScene(sceneInstance) {
        log('canvasComposer: removeScene', sceneInstance);
        for (let s in _scenes) {
            if (_scenes[s] == sceneInstance) {
                _scenes.splice(s, 1)
                break;
            }
        }
        // releases global sources that were only on this scene
        let sceneItems = sceneInstance.sceneItems.concat(sceneInstance.overlayItems);
        for (let i in sceneItems) {
            removeSceneItem(sceneItems[i]);
        }
    }

    function getScenes() {
        return _scenes;
    }

    function moveSceneUp(scene) {
        log('_scenes BEFORE',_scenes.map(function(o) { return o.title}))
        let index;
        for(let i in _scenes) {
            if(scene == _scenes[i]) {
                index = parseInt(i);
                break;
            }
        }
        if(index != null) {
            moveScene(index, index - 1);
        }
        log('_scenes AFTER',_scenes.map(function(o) { return o.title}))
    }

    function moveSceneDown(scene) {
        let index;
        for(let i in _scenes) {
            if(scene == _scenes[i]) {
                index = parseInt(i);
                break;
            }
        }
        if(index != null) {
            moveScene(index, index + 1);
        }
    }

    function moveScene(old_index, new_index) {
        log('moveScene', old_index, new_index);
        if (new_index < 0) {
            new_index = 0;
        }
        if (new_index >= _scenes.length) {
            new_index = _scenes.length - 1;
        }
        _scenes.splice(new_index, 0, _scenes.splice(old_index, 1)[0]);
        _eventDispatcher.dispatch('sceneMoved');

        return _scenes;
    }

    function selectScene(sceneInstance) {
        //TODO: pause remote video
        log('selectScene', sceneInstance);

        let sceneExists = false;
        for(let s in _scenes) {
            if(_scenes[s] == sceneInstance) sceneExists = true;
        }
        if(sceneExists) {
            //currently only one webrtc group is possible in the scene, so we need to break loop
            for(let i in _activeScene.sources) {
                if(_activeScene.sources[i].sourceType == 'group' && _activeScene.sources[i].groupType == 'webrtc') {
                    if(_activeScene.sources[i].checkLoudestInterval) {
                        _activeScene.sources[i].checkLoudestInterval.stop();
                        break;
                    }
                }
            }

            let prevSelectedScene = _activeScene;

            // Groups of inactive scenes are not updated on participant changes (updateActiveWebRTCLayouts
            // only touches the active scene), so bring the target scene's webrtc groups up to date first
            // (instantly, duration 0). Otherwise its items are stale and nothing matches the current scene.
            for (let i in sceneInstance.sceneItems) {
                let item = sceneInstance.sceneItems[i];
                if (item.source && item.source.sourceType == 'group' && item.source.groupType == 'webrtc') {
                    videoComposer.applyLayout(item, item.currentLayout, 0);
                }
            }
            sceneInstance.updateVisualSourcesOrdering(); //flatten all scene items into one-level array

            //Match items from both scenes into pairs

            _transitionData.startTime = performance.now();
            let matchedItems = new Map();
            for(let i in _activeScene.visualSources) {
                let fromItem = _activeScene.visualSources[i];
                let toItem;
                for (let t in sceneInstance.visualSources) {
                    if(sceneInstance.visualSources[t].state === 'exiting') continue;
                    if(sceneInstance.visualSources[t].source == fromItem.source) {
                        toItem = sceneInstance.visualSources[t];
                        break;
                    }
                }

                if(!toItem) continue;
                let transitionItem = new TweenItem(fromItem.source);
                transitionItem.fromItem = fromItem;
                transitionItem.toItem = toItem;
                transitionItem.fromRect = copyRect(presentationRect(fromItem)); // where it is on screen now
                transitionItem.startTime = _transitionData.startTime;
                transitionItem.duration = SCENE_TRANSITION_DURATION;
                matchedItems.set(fromItem, transitionItem);
                matchedItems.set(toItem, transitionItem);
            }

            _transitionData.transitionSceneItems = matchedItems;
            _transitionData.sceneFrom = _activeScene;
            _transitionData.duration = SCENE_TRANSITION_DURATION;
            _transitionData.sceneTo = sceneInstance;
            console.log('_transitionData.transitionSceneItems', _transitionData.transitionSceneItems)

            setTimeout(function () {
                _transitionData.transitionSceneItems = new Map();
                _transitionData.sceneFrom = null;
                _transitionData.duration = null;
                _transitionData.sceneTo = null;
            }, _transitionData.duration);
            
            _activeScene = sceneInstance;

            for(let i in _activeScene.sources) {
                if(_activeScene.sources[i].sourceType == 'group' && _activeScene.sources[i].groupType == 'webrtc') {
                    if(_activeScene.sources[i].checkLoudestInterval) {
                        _activeScene.sources[i].checkLoudestInterval.start();
                        break;
                    }
                }
            }
            // media/audio of global sources: pause what the new scene doesn't have, play what it has
            // (a source on both scenes keeps playing)
            syncScenePlayback();
            _eventDispatcher.dispatch('sceneSelected', {
                prevActiveScene: prevSelectedScene,
                activeSene: _activeScene
            });
            return true;
        }
        return false;
    }

    function getActiveScene() {
        return _activeScene;
    }

    var videoComposer = (function () {
        var _webrtcAudioGroup = null;
        var _availableWebRTCSources = [];
        var _inputCtx = null;
        var _isActive = null;
        var _isRendering = false;
        var _frameQueue = [];
        var _canvasRenderInterval = null;

        function createCanvas() {
            var videoCanvas = document.createElement("CANVAS");
            videoCanvas.className = "live-editor-video-stream-canvas";
            videoCanvas.style.position = 'absolute';
            videoCanvas.style.top = '-999999999px';
            //videoCanvas.style.top = '0';
            videoCanvas.style.left = '0';
            //videoCanvas.style.zIndex = '9999999999999999999';
            videoCanvas.style.backgroundColor = '#000000';
            videoCanvas.width = _size.width;
            videoCanvas.height = _size.height;

            _inputCtx = videoCanvas.getContext('2d', { alpha: false, desynchronized: false });

            _canvas = videoCanvas;

        }
        createCanvas();

        function setCanvasSize(width, height){
            _size.width = width;
            _size.height = height;
            _canvas.width = _size.width;
            _canvas.height = _size.height;
        }

        function getCanvasSize() {
            return _size;
        }

        function setWebrtcLayoutRect(width, height, x, y){
            log('setWebrtcLayoutRect', width, height, x, y);
            if(width === null || height === null || x === null || y === null) return;
            if(width != null) _webrtcLayoutRect.width = parseFloat(width);
            if(height != null) _webrtcLayoutRect.height = parseFloat(height);
            if(x != null) _webrtcLayoutRect.x = parseFloat(x);
            if(y != null) _webrtcLayoutRect.y = parseFloat(y);
            if(_webrtcLayoutRect.updateTimeout != null) {
                clearTimeout(_webrtcLayoutRect.updateTimeout);
                _webrtcLayoutRect.updateTimeout = null;
            }
            _webrtcLayoutRect.updateTimeout = setTimeout(function () {
                updateActiveWebRTCLayouts();

            }, 100)

        }

        function getWebrtcLayoutRect(){
            return _webrtcLayoutRect;
        }

        

        _eventDispatcher.on('sourceRemoved', function (removedSource) {
            log('sourceRemoved', removedSource)
            function removeChildSources(parentSources) {
                log('removeChildSources', parentSources)

                var nextToRemove = [];
                for(let c in parentSources) {
                    let parentSource = parentSources[c];
                    for (let s in _scenes) {
                        let scene = _scenes[s];
                        for (let i = scene.sources.length - 1; i >= 0; i--) {
                            let source = scene.sources[i];
                            if (source.baseSource == parentSource) {
                                nextToRemove.push(source);
                                removeSource(source, true);
                            }
                        }
                    }
                    //var nextToRemove = [];
                    for (let s in _scenes) {
                        let scene = _scenes[s];
                        let i = scene.additionalSources.length;
                        while (i--) {
                            log('removeChildSources while', parentSources)
                            log('removeChildSources while baseSource', scene.additionalSources[i].baseSource)

                            if (scene.additionalSources[i].baseSource == parentSource) {
                                nextToRemove.push(scene.additionalSources[i]);
                                removeAdditionalSource(scene.additionalSources[i], true);
                            }
                        }
                    }
                }
                if(nextToRemove.length != 0) {
                    removeChildSources(nextToRemove);
                }
            }
            removeChildSources([removedSource])
        });

        function getWebrtcGroupIndex(webrtcGroup) {
            for (let j in _activeScene.sources) {
                if (_activeScene.sources[j] == webrtcGroup) {

                    var childItems = 0;
                    for(let i in _activeScene.sources) {
                        if(_activeScene.sources[i].parentGroup == webrtcGroup) {
                            childItems++;
                        }
                    }

                    return {index:parseInt(j), childItemsNum: childItems };
                }
            }
            return {index:0, childItemsNum: 0 };
        }

        function getWebrtcGroups() {
            return _activeScene.sources.filter(function (source) {
                return source.sourceType == 'group' && source.groupType == 'webrtc';
            });
        }

        function addSource(newSource, successCallback, failureCallback) {
            var scene = scene || _activeScene;

            if( newSource instanceof RectObjectSource || newSource instanceof StrokeRectObjectSource || newSource instanceof TextObjectSource) {
                addAdditionalSource(newSource);
                return;
            }

            function calculateAspectRatioFit(srcWidth, srcHeight, maxWidth, maxHeight) {
                var ratio = Math.min(maxWidth / srcWidth, maxHeight / srcHeight);
                return { width: srcWidth*ratio, height: srcHeight*ratio };
            }

            if(newSource.sourceType == 'webrtcGroup') {
                log('addSource: add webrtcGroup')
                var webrtcGroup = new GroupSource(tool)
                webrtcGroup.name = newSource.title || 'Participants';
                webrtcGroup.groupType = 'webrtc';
                updateWebRTCSourcesList(webrtcGroup);
                /* webrtcGroup.checkLoudestInterval = addMonitoringVolume(webrtcGroup);
                if(_activeScene == scene) {
                    webrtcGroup.checkLoudestInterval.start();
                } */
               
                _sources.set(webrtcGroup.id, webrtcGroup);
                return webrtcGroup;
            } else if(newSource.sourceType == 'webrtc') {
                //seems this code is redundant now as visual webrtc sources are added in updateWebRTCLayout
                log('addSource webrtc')
                let webrtcGroup = getWebrtcGroupIndex(newSource.parentGroup);
                let insertAfterIndex = webrtcGroup.index + 1 + webrtcGroup.childItemsNum;
               
                log('addSource add at the end ' + insertAfterIndex, scene.sources.length)

                newSource.audioSource = audioComposer.addSource({
                    sourceType: 'webrtcaudio',
                    participant: newSource.participant
                }, scene);

                for (let i = scene.removedWebrtcSources.length - 1; i >= 0; i--) {
                    let source = scene.removedWebrtcSources[i];
                    if (source.track == newSource.track) {
                        newSource.isNewSourceOnCanvas = false;
                    }
                }
                _sources.set(webrtcGroup.id, webrtcGroup);
                scene.eventDispatcher.dispatch('sourceAdded', newSource);
                return;

            } else if(newSource.sourceType == 'image') {
                // global source: placed on scenes by addSceneItem (one SceneItem per scene)
                log('addSource image')

                var imageSource = new ImageSource();
                imageSource.imageInstance = newSource.imageInstance;
                imageSource.name = newSource.title;
                _sources.set(imageSource.id, imageSource);

                return imageSource;
            } else if(newSource.sourceType == 'videoInput') {
                log('addSource videoInput')
                let stream = newSource.mediaStreamInstance;

                var video = document.createElement('VIDEO');
                video.muted = false;
                video.loop = getOptions().liveStreaming && getOptions().liveStreaming.loopVideo ? getOptions().liveStreaming.loopVideo : true;
                video.setAttribute("playsinline","");
                video.addEventListener('loadedmetadata', event => {
                    log(video.videoWidth, video.videoHeight)
                })
                video.style.position = 'absolute';
                video.style.top = '-999999999px';
                document.body.appendChild(video);
                video.srcObject = stream;
                var videoInputSource = new VideoInputSource();
                videoInputSource.videoInstance = video;
                videoInputSource.mediaStream = stream;
                videoInputSource.name = newSource.title;
                videoInputSource.id = generateId();
                videoInputSource.originalSize = newSource.originalSize;
                videoInputSource.frameRate = newSource.frameRate;
                videoInputSource.isScreensharing = newSource.screensharing;
                _sources.set(videoInputSource.id, videoInputSource);
                var playPromise = video.play();
                if (playPromise !== undefined) {
                    playPromise.then(function() {
                        if(successCallback != null) successCallback();
                    }).catch(function(error) {
                        if(failureCallback != null) failureCallback(error);
                    });
                }
                if (videoInputSource.mediaStream.getAudioTracks().length != 0) {
                    log('addSource videoInput: add audio')
                    audioComposer.addSource(videoInputSource);
                }

                return videoInputSource;
            } else if(newSource.sourceType == 'imageBackground') {
                log('addSource image')

                var imageSource = new ImageSource();
                imageSource.imageInstance = newSource.imageInstance;
                imageSource.name = newSource.title;
                scene.backgroundSources.splice(0, 0, imageSource)

                scene.eventDispatcher.dispatch('sourceAdded', imageSource);

                return imageSource;
            } else if(newSource.sourceType == 'imageOverlay') {
                // watermark: a global image source; its SceneItem in the scene's overlay layer is made by addSceneItem
                var imageSource = new ImageSource();
                imageSource.imageInstance = newSource.imageInstance;
                imageSource.name = newSource.title || 'Watermark';
                if(newSource.opacity) imageSource.opacity = newSource.opacity;
                _sources.set(imageSource.id, imageSource);
                return imageSource;
            } else if(newSource.sourceType == 'video') {
                log('addSource video')
                var video = document.createElement('VIDEO');
                video.muted = false;
                video.setAttribute("playsinline","");
                video.loop = getOptions().liveStreaming && getOptions().liveStreaming.loopVideo ? getOptions().liveStreaming.loopVideo : true;
                video.addEventListener('loadedmetadata', event => {
                    log(video.videoWidth, video.videoHeight)
                })
                video.src = newSource.url;
                var videoSource = new VideoSource();
                videoSource.videoInstance = video;
                videoSource.name = newSource.title;
                _sources.set(videoSource.id, videoSource);
                var playPromise = video.play();
                if (playPromise !== undefined) {
                    playPromise.then(function() {
                        if(successCallback != null) successCallback();
                    }).catch(function(error) {
                        if(failureCallback != null) failureCallback(error);
                    });
                }
                audioComposer.addSource(videoSource);

                return videoSource;
            } else if(newSource.sourceType == 'videoBackground') {
                log('addSource video')

                var video = document.createElement('VIDEO');
                video.muted = true;
                video.setAttribute("playsinline","");
                video.style.display = 'none';
                video.loop = getOptions().liveStreaming && getOptions().liveStreaming.loopVideo ? getOptions().liveStreaming.loopVideo : true;
                video.addEventListener('loadedmetadata', event => {
                    log(video.videoWidth, video.videoHeight)
                })
                video.src = newSource.url;
                var videoSource = new VideoSource();
                videoSource.videoInstance = video;
                videoSource.name = newSource.title;
                scene.backgroundSources.splice(0, 0, videoSource);

                video.muted = true;
                video.autoplay = true;
                /*var playPromise = video.play();
                if (playPromise !== undefined) {
                    playPromise.then(function() {
                        if(successCallback != null) successCallback();
                    }).catch(function(error) {
                        if(failureCallback != null) failureCallback(error);
                    });
                }*/

                scene.eventDispatcher.dispatch('sourceAdded', videoSource);

                return videoSource;
            } else if(newSource.sourceType == 'reactions') {
                return getReactionsSource(); // one source for all scenes
            } else {
                scene.sources.unshift(newSource);
                //scene.eventDispatcher.dispatch('sourceAdded', newSource);

            }
        }

        function addAdditionalSource(newSource, backward) {
            if(backward){
                _activeScene.additionalSources.push(newSource);
            } else {
                _activeScene.additionalSources.unshift(newSource);
            }
            _activeScene.eventDispatcher.dispatch('sourceAdded', newSource);
        }

        function removeSource(source, doNotFireEvent) {
            log('removeSource: start', source)
            if( source instanceof RectObjectSource || source instanceof TextObjectSource) {
                removeAdditionalSource(source, doNotFireEvent);
                return;
            }

            if(source.sourceType == 'webrtc' || (source.sourceType == 'group' && source.groupType == 'webrtc')) {
                log('removeSource before',  _activeScene.sources.length)

                for (let j in _activeScene.sources) {
                    if (_activeScene.sources[j] == source) {
                        _activeScene.sources.splice(j, 1)
                        _activeScene.removedWebrtcSources.push(source);
                        break;
                    }
                }
                log('removeSource after',  _activeScene.sources.length)

                if(source.videoInstance != null) source.videoInstance.pause();
                audioComposer.muteSourceLocally(source);
                if(!doNotFireEvent) _activeScene.eventDispatcher.dispatch('sourceRemoved', source);
                return;
            }

            for (let j in _activeScene.sources) {
                if (_activeScene.sources[j] == source) {
                    _activeScene.sources.splice(j, 1)
                    break;
                }
            }
            if(source.videoInstance != null) source.videoInstance.pause();
            audioComposer.muteSourceLocally(source);
            if(!doNotFireEvent) _activeScene.eventDispatcher.dispatch('sourceRemoved', source);
        }

        function removeAdditionalSource(source, doNotFireEvent) {
            for (let j in _activeScene.additionalSources) {
                if (_activeScene.additionalSources[j] == source) {
                    _activeScene.additionalSources.splice(j, 1)
                    break;
                }
            }
            if(!doNotFireEvent) _activeScene.eventDispatcher.dispatch('sourceRemoved', source);
        }

        function showSource(source, excludeFromLayout) {
            log('showSource', source);
            if(source.sourceType == 'group') {
                for(let i in _activeScene.sources) {
                    if(_activeScene.sources[i].parentGroup == source) {
                        _activeScene.sources[i].active = true;
                        if(_activeScene.sources[i].sourceType == 'webrtc') {

                        }
                    }
                }
            }

            source.active = true;

            if(source.sourceType == 'webrtc' || source.groupType == 'webrtc') {
                updateActiveWebRTCLayouts();
            }

            function showChildAdditionalSources(parentSources) {
                var nextToShow = [];
                for(let c in parentSources) {
                    let parentSource = parentSources[c];
                    for (let s in _scenes) {
                        let scene = _scenes[s];
                        for (let i = scene.sources.length - 1; i >= 0; i--) {
                            let source = scene.sources[i];
                            if (source.baseSource == parentSource) {
                                nextToShow.push(source);
                                source.active = true;
                            }
                        }
                    }

                    for (let s in _scenes) {
                        let scene = _scenes[s];
                        let i = scene.additionalSources.length;
                        while (i--) {
                            log('removeChildSources while', parentSources)
                            log('removeChildSources while baseSource', scene.additionalSources[i].baseSource)

                            if (scene.additionalSources[i].baseSource == parentSource) {
                                nextToShow.push(scene.additionalSources[i]);
                                scene.additionalSources[i].active = true;
                            }
                        }
                    }
                }
                if(nextToShow.length != 0) {
                    showChildAdditionalSources(nextToShow);
                }
            }
            showChildAdditionalSources([source])


            _activeScene.eventDispatcher.dispatch('sourceShowed', source);
        }

        function hideSource(source) {
            log('hideSource', source);
            if(source.sourceType == 'group') {
                for(let i in _activeScene.sources) {
                    if(_activeScene.sources[i].parentGroup == source) {
                        _activeScene.sources[i].active = false;
                    }
                }
            }

            source.active = false;

            if(source.sourceType == 'webrtc' || source.groupType == 'webrtc') {
                updateActiveWebRTCLayouts();
            }

            function hideChildAdditionalSources(parentSources) {
                log('removeChildSources', parentSources)

                var nextToHide = [];
                for(let c in parentSources) {
                    let parentSource = parentSources[c];
                    for (let s in _scenes) {
                        let scene = _scenes[s];
                        for (let i = scene.sources.length - 1; i >= 0; i--) {
                            let source = scene.sources[i];
                            if (source.baseSource == parentSource) {
                                nextToHide.push(source);
                                source.active = false;
                            }
                        }
                    }

                    for (let s in _scenes) {
                        let scene = _scenes[s];
                        let i = scene.additionalSources.length;
                        while (i--) {
                            log('removeChildSources while', parentSources)
                            log('removeChildSources while baseSource', scene.additionalSources[i].baseSource)

                            if (scene.additionalSources[i].baseSource == parentSource) {
                                nextToHide.push(scene.additionalSources[i]);
                                scene.additionalSources[i].active = false;
                            }
                        }
                    }
                }
                if(nextToHide.length != 0) {
                    hideChildAdditionalSources(nextToHide);
                }
            }
            hideChildAdditionalSources([source])
        }

        function updateActiveWebRTCLayouts(layoutName) {
            log('updateActiveWebRTCLayouts start')

            for(let [key, source] of _sources) {
                if(source.sourceType == 'group' && source.groupType == 'webrtc') {
                    updateWebRTCSourcesList(source);
                    updateWebRTCLayout(source, layoutName);
                }
            }
        }

        // how long a participant who left keeps its WebRTCUser (settings, place in the order) for a possible return
        const DEPARTED_WEBRTC_USER_TTL = 10 * 60 * 1000;

        /*
         * Keeps groupSourceInstance.webrtcUsers in sync with the room.
         * A WebRTCUser has its own id; participant.sid is never used as an identity, because it changes when a
         * participant reconnects. An existing WebRTCUser is found by:
         *  1. the participant object: after a short reconnect app.js keeps the same object and only changes its sid;
         *  2. the full identity ("userId\tjoinTime", one per device session) of a participant that went offline or
         *     left: after a longer reconnect app.js creates a new participant object for the same device session.
         * Never by user id alone: one user may be connected from several devices.
         */
        function updateWebRTCSourcesList(groupSourceInstance) {
            var participants = tool.webrtcSignalingLib.roomParticipants(true); // includes offline participants
            let changed = false;

            for (let participant of participants) {
                audioComposer.checkAndUpdateUsersAudio(participant);
                if (participant.online === false) continue;

                let webrtcUser = findWebRTCUser(groupSourceInstance, participant, participants);
                if (!webrtcUser) webrtcUser = createWebRTCUser(groupSourceInstance, participant);
                if (!groupSourceInstance.webrtcUsers.has(webrtcUser.id)) {
                    attachWebRTCUser(groupSourceInstance, webrtcUser);
                    changed = true;
                }
                updateWebRTCUserTracks(webrtcUser);
            }

            // participants that went offline or left the room
            for (let [id, webrtcUser] of groupSourceInstance.webrtcUsers) {
                if (isParticipantGone(webrtcUser.participant, participants)) {
                    detachWebRTCUser(groupSourceInstance, webrtcUser);
                    changed = true;
                }
            }
            pruneDepartedWebRTCUsers(groupSourceInstance);

            if (changed) _eventDispatcher.dispatch('webrtcUsersChanged', { groupSource: groupSourceInstance });
        }

        function isParticipantGone(participant, participants) {
            return participant.online === false || participants.indexOf(participant) === -1;
        }

        function findWebRTCUser(groupSourceInstance, participant, participants) {
            // 1. same participant object (its sid may have changed)
            let webrtcUser = groupSourceInstance.webrtcUsersByParticipant.get(participant);
            if (webrtcUser && webrtcUser.participant === participant) return webrtcUser;

            // 2. same device session, new participant object; only take over a user whose participant is gone,
            //    so two live participants never share one WebRTCUser
            if (participant.identity == null) return null;   // identity not known yet: treated as a new participant
            let candidates = [...groupSourceInstance.webrtcUsers.values()];
            for (let departed of groupSourceInstance.departedWebrtcUsers.values()) candidates.push(departed.webrtcUser);
            for (let candidate of candidates) {
                if (candidate.participant === participant || candidate.participant.identity !== participant.identity) continue;
                if (!isParticipantGone(candidate.participant, participants)) continue;
                candidate.bindParticipant(participant);
                groupSourceInstance.webrtcUsersByParticipant.set(participant, candidate);
                return candidate;
            }
            return null;
        }

        function createWebRTCUser(groupSourceInstance, participant) {
            let newUser = new WebRTCUser(participant);
            groupSourceInstance.webrtcUsersByParticipant.set(participant, newUser);
            newUser.on('paramChanged', function (e) {
                if (e.key === 'visible') relayoutActiveGroupItems(groupSourceInstance);
            });

            let cameraTracks = participant.getTracksByPurpose('regularVideo');
            let screenTracks = participant.getTracksByPurpose('screenVideo');
            let avatarImage = participant.avatar ? participant.avatar.image : null;

            let videoStreamSource = newUser.sources.camera = new WebRTCStreamSource(newUser);
            videoStreamSource.kind = 'video';
            videoStreamSource.purpose = 'camera';
            videoStreamSource.name = participant.username;
            videoStreamSource.track = cameraTracks[0];
            videoStreamSource.mediaStream = cameraTracks[0] ? cameraTracks[0].stream : null;
            videoStreamSource.htmlVideoEl = cameraTracks[0] ? cameraTracks[0].trackEl : avatarImage;
            videoStreamSource.active = true;
            videoStreamSource.screenSharing = false;

            let screenStreamSource = newUser.sources.screen = new WebRTCStreamSource(newUser);
            screenStreamSource.kind = 'video';
            screenStreamSource.purpose = 'screen';
            screenStreamSource.params.flip = false;
            screenStreamSource.screenSharing = true;
            screenStreamSource.name = participant.username + ' (screen)';
            screenStreamSource.track = screenTracks[0];
            screenStreamSource.mediaStream = screenTracks[0] ? screenTracks[0].stream : null;
            screenStreamSource.htmlVideoEl = screenTracks[0] ? screenTracks[0].trackEl : avatarImage;
            screenStreamSource.active = true;

            let audioStreamSource = newUser.sources.audio = new WebRTCStreamSource(newUser);
            audioStreamSource.kind = 'audio';
            audioStreamSource.purpose = 'audio';
            audioStreamSource.params.flip = false;
            audioStreamSource.screenSharing = true;
            audioStreamSource.name = participant.username + ' (screen)';
            audioStreamSource.track = screenTracks[0];
            audioStreamSource.mediaStream = screenTracks[0] ? screenTracks[0].stream : null;
            audioStreamSource.htmlVideoEl = screenTracks[0] ? screenTracks[0].trackEl : null;
            audioStreamSource.active = true;

            newUser.tracksStale = false;
            return newUser;
        }

        // (re)add a user to the group: new participant, or one that came back
        function attachWebRTCUser(groupSourceInstance, webrtcUser) {
            groupSourceInstance.webrtcUsers.set(webrtcUser.id, webrtcUser);
            groupSourceInstance.departedWebrtcUsers.delete(webrtcUser.id);
            for (let purpose in webrtcUser.sources) {
                let source = webrtcUser.sources[purpose];
                if (source) _sources.set(source.id, source);
            }
            if (_participantOrder.indexOf(webrtcUser.id) === -1) _participantOrder.push(webrtcUser.id); // a returning user keeps its place
        }

        // participant went offline/left: off the canvas, but kept for a while so that it can be matched when it returns
        function detachWebRTCUser(groupSourceInstance, webrtcUser) {
            groupSourceInstance.webrtcUsers.delete(webrtcUser.id);
            groupSourceInstance.departedWebrtcUsers.set(webrtcUser.id, { webrtcUser: webrtcUser, leftAt: Date.now() });
            for (let purpose in webrtcUser.sources) {
                let source = webrtcUser.sources[purpose];
                if (source) _sources.delete(source.id);
            }
        }

        function pruneDepartedWebRTCUsers(groupSourceInstance) {
            const now = Date.now();
            for (let [id, departed] of groupSourceInstance.departedWebrtcUsers) {
                if (now - departed.leftAt < DEPARTED_WEBRTC_USER_TTL) continue;
                groupSourceInstance.departedWebrtcUsers.delete(id);
                let orderIndex = _participantOrder.indexOf(id);
                if (orderIndex !== -1) _participantOrder.splice(orderIndex, 1);
            }
        }

        // point the camera/screen sources at the participant's current tracks
        function updateWebRTCUserTracks(webrtcUser) {
            const participant = webrtcUser.participant;
            const avatarImage = participant.avatar ? participant.avatar.image : null;
            // after bindParticipant the old track elements are dead: fall back to the avatar until a track arrives
            const reset = webrtcUser.tracksStale;
            setVideoSourceTrack(webrtcUser.sources.camera, participant.getTracksByPurpose('regularVideo')[0], reset ? avatarImage : null);
            setVideoSourceTrack(webrtcUser.sources.screen, participant.getTracksByPurpose('screenVideo')[0], reset ? avatarImage : null);
            webrtcUser.tracksStale = false;
        }

        // element that shows the track on the canvas: the filtered video (background removal, chroma key) while the
        // livestreaming editor's filters (webrtcVideoFilters) process this track, else the original track element.
        // Called again on 'filterApplied'/'filterRemoved' (see refreshEventListeners), so the switch follows the filters.
        function getTrackRenderElement(track) {
            const processor = track.livestreamVideoProcessor;
            const processedEl = processor && processor.processedTrack ? processor.processedTrack.trackEl : null;
            return processedEl || track.trackEl;
        }

        function setVideoSourceTrack(source, track, fallbackEl) {
            if (!source) return;
            if (track) {
                source.track = track;
                source.mediaStream = track.stream;
                const renderEl = getTrackRenderElement(track);
                if (renderEl && source.htmlVideoEl !== renderEl) {
                    source.htmlVideoEl = renderEl;
                    if (renderEl !== track.trackEl && renderEl.paused) {
                        // generated (filtered) track element is created detached and never started by app.js
                        renderEl.play().catch(function (e) { console.warn('setVideoSourceTrack: play() failed', e); });
                    }
                }
            } else if (fallbackEl) {
                source.track = null;
                source.mediaStream = null;
                source.htmlVideoEl = fallbackEl;
            }
        }


        function isScreenLayout(groupSourceInstance, layoutName) {
            let screensharingLayout = layoutName == 'screenSharing' || layoutName == 'audioScreenSharing' || layoutName == 'sideScreenSharing' || layoutName == 'floatingScreenSharing'
                || ((groupSourceInstance.currentLayout == 'screenSharing' || groupSourceInstance.currentLayout == 'audioScreenSharing' || groupSourceInstance.currentLayout == 'sideScreenSharing' || groupSourceInstance.currentLayout == 'floatingScreenSharing') && !layoutName)

            return screensharingLayout;
        }

        function buildLayout(groupSceneItem, layoutName) {
            const groupSourceInstance = groupSceneItem.source;
            const order = _participantOrder;
            const isSceensharing = isScreenLayout(groupSourceInstance, layoutName)
            const presenter = isSceensharing ? findPresenter(groupSourceInstance) : null;
            // avatar-only modes: nobody's camera is shown. audioScreenSharing additionally shows the presenter's screen.
            const avatarsOnly = layoutName === 'audioOnly' || layoutName === 'audioScreenSharing';
            const entries = [];
            const added = new Set();
            const add = (key, role) => { if (!added.has(key)) { added.add(key); entries.push({ key, role }); } };

            // roles first: the generator's first rects are the reserved slots
            if (presenter) {
                add(`${presenter.id}:screen`, 'screen');
                if (layoutName === 'floatingScreenSharing') {
                    // floating layout always has the presenter's big rect: camera, or avatar if the camera is off
                    add(`${presenter.id}:${mainPurpose(presenter.participant)}`, 'presenterCamera');
                } else if (!avatarsOnly && presenter.participant.localMediaControlsState.camera) {
                    // audioScreenSharing has no presenter-camera slot: the presenter is an avatar among the others
                    add(`${presenter.id}:camera`, 'presenterCamera');
                }
            }

            // loudest speaker: loudestFullScreen → the big rect (rect 0); floatingScreenSharing → the small rect
            // after the presenter's two (the presenter is never "the loudest" there)
            let loudestId = null;
            if (layoutName === 'loudestFullScreen') {
                loudestId = getLoudestParticipantId(groupSourceInstance, 'all', null);
            } else if (layoutName === 'floatingScreenSharing' && presenter) {
                loudestId = getLoudestParticipantId(groupSourceInstance, 'exceptPresenter', presenter.id);
            }
            if (loudestId && groupSourceInstance.webrtcUsers.has(loudestId)) {
                add(`${loudestId}:${mainPurpose(groupSourceInstance.webrtcUsers.get(loudestId).participant)}`, 'loudest');
            }

            // then everyone else, always in the canonical order
            for (const pid of order) {
                if (presenter && pid === presenter.id && !avatarsOnly) continue;
                let webrtcUser = groupSourceInstance.webrtcUsers.get(pid);
                if (!webrtcUser) continue;   // left the room (_participantOrder is never pruned)
                if (!webrtcUser.params.visible) continue;   // hidden from the canvas via the participants list
                // avatar-only modes: everyone is shown as avatar, whatever they have enabled
                let purposes = avatarsOnly ? ['audio'] : participantSources(webrtcUser.participant);
                for (const purpose of purposes) {
                    add(`${pid}:${purpose}`, 'audio');   // already-added keys (e.g. the loudest) are skipped
                }
            }

            // audioOnly has no generator of its own: it is the tiled layout with avatars only.
            // audioScreenSharing without anyone sharing is the same (its generator would make rect 0 full-screen).
            const generatorLayout = (layoutName === 'audioOnly' || (layoutName === 'audioScreenSharing' && !presenter))
                ? 'tiledStreamingLayout' : layoutName;
            const rects = groupSceneItem.layoutManager.layoutGenerator(generatorLayout, entries.length);
            const targets = new Map();
            entries.forEach((e, i) => {
                if (!rects[i]) return;   // layout has fewer rects than sources (floatingScreenSharing: 3) → not shown
                targets.set(e.key, { rect: rects[i], role: e.role, z: zFor(layoutName, e.role, i) });
            });
            return targets;   // Map key → { rect, z }
        }

        // camera if it's on, otherwise avatar (never the screen)
        function mainPurpose(participant) {
            return participant.localMediaControlsState.camera ? 'camera' : 'audio';
        }

        // ---------- loudest speaker (loudestFullScreen, floatingScreenSharing) ----------
        var LOUDEST_LAYOUTS = ['loudestFullScreen', 'floatingScreenSharing'];
        var LOUDEST_CHECK_MS = 100;
        var LOUDEST_HOLD_MS = 700;   // a new speaker must stay the loudest this long before the layout changes
        var LOUDEST_MIN_LEVEL = 5;   // below this (0-255 average) nobody counts as speaking: keep the current one
        // per webrtc GroupSource (participants are per group): 'all' | 'exceptPresenter' → { id, candidate, since }
        // ids are WebRTCUser ids, so all scenes showing the group agree on who is the loudest
        var _loudestState = new WeakMap();
        var _loudestMonitor = null;

        // participant that can be the loudest: in the room and not hidden from the canvas
        function loudestCandidate(groupSourceInstance, id) {
            const webrtcUser = groupSourceInstance.webrtcUsers.get(id);
            return webrtcUser && webrtcUser.params.visible !== false ? webrtcUser : null;
        }

        function loudestStateFor(groupSourceInstance, key, excludeId) {
            let states = _loudestState.get(groupSourceInstance);
            if (!states) _loudestState.set(groupSourceInstance, states = {});
            const st = states[key] || (states[key] = { id: null, candidate: null, since: 0 });
            if (st.id && (!loudestCandidate(groupSourceInstance, st.id) || st.id === excludeId)) st.id = null;
            if (!st.id) {
                // nobody has spoken yet (or the loudest left/was hidden): first participant in the canonical order
                st.id = _participantOrder.find(id => loudestCandidate(groupSourceInstance, id) && id !== excludeId) || null;
            }
            return st;
        }

        function getLoudestParticipantId(groupSourceInstance, key, excludeId) {
            return loudestStateFor(groupSourceInstance, key, excludeId).id;
        }

        function participantAudioLevel(participant) {
            if (participant.localMediaControlsState && participant.localMediaControlsState.mic == false) return 0;
            const tools = participant.voiceMeterTools;
            if (!tools || !tools.simple || !tools.simple.analyser) return 0;
            const analyser = tools.simple.analyser;
            const data = new Uint8Array(analyser.frequencyBinCount);
            analyser.getByteFrequencyData(data);
            return getAverage(data);
        }

        // returns true when the loudest participant for this key changed
        function updateLoudest(groupSourceInstance, key, excludeId, levels, now) {
            const st = loudestStateFor(groupSourceInstance, key, excludeId);
            let best = null, bestLevel = LOUDEST_MIN_LEVEL;
            for (const [pid, level] of levels) {
                if (pid === excludeId) continue;
                if (level > bestLevel) { best = pid; bestLevel = level; }
            }
            if (!best || best === st.id) { st.candidate = null; return false; }
            if (st.candidate !== best) { st.candidate = best; st.since = now; return false; }
            if (now - st.since < LOUDEST_HOLD_MS) return false;
            st.id = best;
            st.candidate = null;
            return true;
        }

        function activeLoudestGroups() {
            const groups = [];
            if (!_activeScene) return groups;
            for (let i in _activeScene.sceneItems) {
                const item = _activeScene.sceneItems[i];
                if (item.source && item.source.sourceType == 'group' && item.source.groupType == 'webrtc'
                    && LOUDEST_LAYOUTS.indexOf(item.currentLayout) !== -1) {
                    groups.push(item);
                }
            }
            return groups;
        }

        function loudestMonitorTick() {
            const groupItems = activeLoudestGroups();
            if (!groupItems.length) { stopLoudestMonitor(); return; }   // restarted by applyLayout when needed

            // several GroupSceneItems (in this scene) can show the same GroupSource: measure each source once
            const itemsBySource = new Map();
            for (const item of groupItems) {
                if (!itemsBySource.has(item.source)) itemsBySource.set(item.source, []);
                itemsBySource.get(item.source).push(item);
            }

            const now = performance.now();
            for (const [groupSourceInstance, items] of itemsBySource) {
                const levels = new Map();
                for (const [id, webrtcUser] of groupSourceInstance.webrtcUsers) {
                    if (webrtcUser.params.visible === false) continue;   // hidden participants are not on the canvas
                    levels.set(id, participantAudioLevel(webrtcUser.participant));
                }
                const presenter = findPresenter(groupSourceInstance);
                const changedAll = updateLoudest(groupSourceInstance, 'all', null, levels, now);
                const changedExceptPresenter = updateLoudest(groupSourceInstance, 'exceptPresenter', presenter ? presenter.id : null, levels, now);

                for (const item of items) {
                    if ((item.currentLayout === 'loudestFullScreen' && changedAll)
                        || (item.currentLayout === 'floatingScreenSharing' && changedExceptPresenter)) {
                        applyLayout(item, item.currentLayout);   // keeps the item's layout; the speakers swap places animated
                    }
                }
            }
        }

        function ensureLoudestMonitor() {
            if (!_loudestMonitor) _loudestMonitor = Q.Media.setWorkerInterval(loudestMonitorTick, LOUDEST_CHECK_MS);
        }

        function stopLoudestMonitor() {
            if (_loudestMonitor) {
                Q.Media.clearWorkerInterval(_loudestMonitor);
                _loudestMonitor = null;
            }
        }

        // Which of this participant's sources are visible, in display order
        function participantSources(p) {
            const { camera, screen } = p.localMediaControlsState;
            if (camera && screen) return ['camera', 'screen'];
            if (camera) return ['camera'];
            if (screen) return ['screen'];
            return ['audio'];                                   // avatar
        }

        function findPresenter(groupSourceInstance) {
            for (let [participantId, webrtcUser] of groupSourceInstance.webrtcUsers) {
                let participant = webrtcUser.participant;
                if (!webrtcUser.params.visible) continue;   // hidden participants do not present
                if (participant.localMediaControlsState.screen) {
                    return webrtcUser;
                }
            }

            return null;
        }
        
        async function applyLayout(groupSceneItem, layoutName, duration = 300) {
            console.log('applyLayout START', groupSceneItem, layoutName, duration)
            console.trace()
            const groupSourceInstance = groupSceneItem.source;
            // no layout given (participant joined, camera toggled, group resized...) → keep the group's current layout
            if(!layoutName) layoutName = groupSourceInstance.currentLayout || 'tiledStreamingLayout';
            if (LOUDEST_LAYOUTS.indexOf(layoutName) !== -1) ensureLoudestMonitor();
            const targets = buildLayout(groupSceneItem, layoutName);

            const created = [];   // items that appear in this update: { key, item, t }
            for (const [key, t] of targets) {
                let item = groupSceneItem.items.get(key);
                if (!item) {
                    item = await createItem(groupSceneItem, key);          // new SceneItem(sourceFor(key)), parentGroup = group
                    groupSceneItem.items.set(key, item);
                    created.push({ key, item, t });         // entered below, after pairing with what disappears
                } else {
                    item.animateTo(t.rect, duration, { z: t.z });   // also cancels an exit if it was fading out
                }
            }

            const disappearing = [];
            for (const [key, item] of groupSceneItem.items) {
                if (targets.has(key)) continue;
                if (item.state !== 'exiting') {
                    disappearing.push(item);
                } else if (item.replacedBy && item.replacedBy.state !== 'active') {
                    item.exit(duration);                    // its replacement is gone too: fade out normally
                }
            }

            // Source swap of one participant (camera -> avatar, camera -> screen, ...): the new item fades in
            // on top while the old one stays opaque underneath, instead of both being half-transparent mid-way.
            // If one participant swaps several items, pair the new item with the closest disappearing one.
            for (const c of created) {
                const pid = participantIdFromKey(c.key);
                let best = null, bestD = Infinity;
                for (const old of disappearing) {
                    if (participantIdFromKey(old.key) !== pid || !old.visual.rect || old.visual.opacity <= 0) continue;
                    const d = rectCenterDist2(old.visual.rect, c.t.rect);
                    if (d < bestD) { best = old; bestD = d; }
                }
                if (best) {
                    disappearing.splice(disappearing.indexOf(best), 1);
                    c.item.enter(c.t.rect, duration, { z: c.t.z, fromRect: best.visual.rect });
                    best.replaceWith(c.item, c.t.rect, duration);
                } else {
                    c.item.enter(c.t.rect, duration, { z: c.t.z });
                }
            }
            for (const item of disappearing) item.exit(duration);

            // assign only on change: the setter moves the old value to prevLayout ('previous' layout)
            if (groupSceneItem.currentLayout !== layoutName) groupSceneItem.currentLayout = layoutName;
            groupSceneItem.renderList = [...groupSceneItem.items.keys()]
                .sort((a, b) => groupSceneItem.items.get(a).z - groupSceneItem.items.get(b).z);

                groupSceneItem.scene.updateVisualSourcesOrdering();
        }

        function updateWebRTCLayout(groupSourceInstance, layoutName, duration) {
            console.log('updateWebRTCLayout START', layoutName, groupSourceInstance.currentLayout)
            console.trace();
            if(layoutName) groupSourceInstance.currentLayout = layoutName;
            //if current scene contains scene items of this webrtc group, update their layouts
            for (let sceneItem of groupSourceInstance.linkedSceneItems) {
                if (sceneItem.scene == _activeScene) {
                    applyLayout(sceneItem, groupSourceInstance.currentLayout, duration);
                }
            }
        }

        // re-run each active-scene item of the group with its own layout (scenes keep different layouts).
        // Items of inactive scenes are refreshed by selectScene when their scene is shown.
        function relayoutActiveGroupItems(groupSourceInstance) {
            for (let sceneItem of groupSourceInstance.linkedSceneItems) {
                if (sceneItem.scene == _activeScene) applyLayout(sceneItem, sceneItem.currentLayout);
            }
        }

        // item keys are `${participantId}:${purpose}`
        function participantIdFromKey(key) {
            return key.slice(0, key.lastIndexOf(':'));
        }

        async function createItem(groupSceneItem, key){
            let parts = key.split(':');
            let webrtcUser = groupSceneItem.source.webrtcUsers.get(parts[0])
            
            let sceneItem = await addSceneItem(webrtcUser.sources[parts[1]]);
            //let sceneItem = new SceneItem(webrtcUser.sources[parts[1]]);
            sceneItem.key = key;
            sceneItem.parentGroup = groupSceneItem;
            
            return sceneItem;
        }

        // Layer bands. Each band leaves room for up to 999 items,
        // and `index` keeps the order inside a band stable.
        const Z = {
            BACKGROUND: 0,     // full-size screen share or full-screen speaker, behind everything
            TILES: 1000,  // regular participant tiles
            PRESENTER: 2000,  // presenter's camera placed over the screen share
            OVERLAY: 3000,  // floating screen share, above the cameras
        };

        /**
         * @param {string} layoutName  e.g. 'tiledStreamingLayout', 'screenSharing', 'floatingScreenSharing'
         * @param {'screen'|'presenterCamera'|'loudest'|'tile'} role  role assigned in buildLayout
         * @param {number} index  position in buildLayout's entries (used as a tie-breaker)
         * @returns {number}
         */
        function zFor(layoutName, role, index) {
            switch (role) {
                case 'screen':
                    // Usually the screen is the large background and cameras sit on top of it
                    // (screenSharing, sideScreenSharing, audioScreenSharing).
                    // The exception is floatingScreenSharing, where the screen floats above the cameras.
                    return (layoutName === 'floatingScreenSharing' ? Z.OVERLAY : Z.BACKGROUND) + index;

                case 'presenterCamera':
                    // Must be above a background screen (bottom-right corner over the screen video),
                    // but stays below a floating screen because OVERLAY > PRESENTER.
                    return Z.PRESENTER + index;

                case 'loudest':
                    // Full-screen speaker goes to the back so any thumbnails stay visible.
                    // In other layouts the loudest person is just a tile.
                    return (layoutName === 'loudestFullScreen' ? Z.BACKGROUND : Z.TILES) + index;

                case 'tile':
                default:
                    return Z.TILES + index;
            }
        }


        function updateWebRTCLayout2(groupSceneItem, layoutName, animationLength) {
            
            let args = Array.prototype.slice.call(arguments);
            return new Promise(function (resolve, reject) {
                log('updateWebRTCCanvasLayout start', layoutName, groupSceneItem)
                console.log('updateWebRTCCanvasLayout start', layoutName, groupSceneItem)
                console.trace();
                function getTransitionTime() {
                    if (animationLength != null) return animationLength;
                    return groupSceneItem.currentLayout == 'loudestFullScreen' && groupSceneItem.loudestMode ? 0 : 300
                }

                const sceneId = groupSceneItem.sceneId;
                const scene = _scenes.filter(function(s) { return s.id == sceneId; })[0];

                if (groupSceneItem.pendingLayoutUpdate) {
                    //log('updateWebRTCCanvasLayout: pendingLayoutUpdate: cancel')
                    groupSceneItem.layoutUpdateQueue.push({ args: args });
                    return resolve();
                }

                console.log('updateWebRTCCanvasLayout start 111', sceneId, layoutName, groupSceneItem)

                groupSceneItem.pendingLayoutUpdate = true;

                if (layoutName == 'loudestFullScreen' || (!layoutName && groupSceneItem.currentLayout == 'loudestFullScreen')) {
                    groupSceneItem.loudestMode = true;
                    layoutName = 'loudestFullScreen'
                } else if (layoutName == 'floatingScreenSharing' || (!layoutName && groupSceneItem.currentLayout == 'floatingScreenSharing')) {
                    groupSceneItem.loudestMode = true;
                    layoutName = 'floatingScreenSharing'
                } else {
                    groupSceneItem.loudestMode = false;
                }

                log('updateWebRTCCanvasLayout: layoutChanged = ', layoutName, groupSceneItem.currentLayout, !groupSceneItem.loudestMode, (layoutName != groupSceneItem.currentLayout && !groupSceneItem.loudestMode))

                var layoutChanged = false;
                if (layoutName && ((layoutName != groupSceneItem.currentLayout && !groupSceneItem.loudestMode) || (layoutName == 'tiledStreamingLayout' && groupSceneItem.currentLayout == 'tiledStreamingLayout' && groupSceneItem.currentLayoutMode == 'audioOnly'))) {
                    layoutChanged = true;
                    log('updateWebRTCCanvasLayout: layoutChanged true1');
                }

                if (layoutName == 'audioOnly') {
                    groupSceneItem.currentLayoutMode = 'audioOnly';
                } else if (layoutName) {
                    groupSceneItem.currentLayoutMode = 'regular';
                }

                log('updateWebRTCCanvasLayout: layoutChanged true2', groupSceneItem.layoutManager.currentRects.length, groupSceneItem.source.webrtcUsers.size);


                var allWebRTCSources = [...groupSceneItem.childItems];             

                function swapSceneItems(sourcesToShow, currentUsersItems, webrtcUser) {

                    function swapItems(itemToFind, itemToInsert) {
                        let replaced = false;
                        for (let n = allWebRTCSources.length - 1; n >= 0; n--) {
                            if (allWebRTCSources[n] == itemToFind) {
                                allWebRTCSources.splice(n, 1, itemToInsert);

                                return true;
                            }
                        }
                        return replaced;
                    }
                    function insertAfter(itemToFind, itemToInsert) {
                        for (let n = allWebRTCSources.length - 1; n >= 0; n--) {
                            if (allWebRTCSources[n] == itemToFind) {
                                allWebRTCSources.splice(n + 1, 0, itemToInsert);

                                return true
                                break;
                            }
                        }
                        return false;
                    }

                    function removeItem(itemToRemove) {
                        if(!itemToRemove) return false;
                        for (let n = allWebRTCSources.length - 1; n >= 0; n--) {
                            if (allWebRTCSources[n] == itemToRemove) {
                                allWebRTCSources.splice(n, 1);

                                return true
                                break;
                            }
                        }
                        return false;
                    }

                    function addOnTheBeginning(item) {
                        allWebRTCSources.splice(0, 0, item);
                    }

                    let cameraSceneItem = currentUsersItems.camera;
                    if(sourcesToShow.camera && !cameraSceneItem) {
                        cameraSceneItem = new SceneItem(webrtcUser.sources.camera);
                        cameraSceneItem.parentGroup = groupSceneItem;
                    }
                    let screenSceneItem = currentUsersItems.screen;
                    if(sourcesToShow.screen && !screenSceneItem) {
                        screenSceneItem = new SceneItem(webrtcUser.sources.screen);
                        screenSceneItem.parentGroup = groupSceneItem;
                        screenSceneItem.params.flip = false;
                    }

                    let audioSceneItem = currentUsersItems.audio;
                    if(!audioSceneItem) {
                        audioSceneItem = new SceneItem(webrtcUser.sources.audio);
                        audioSceneItem.parentGroup = groupSceneItem;
                    }

                    if(sourcesToShow.camera && sourcesToShow.screen) {
                        if(!currentUsersItems.camera) {
                            if(currentUsersItems.audio) {
                                swapItems(currentUsersItems.audio, cameraSceneItem);
                            } else {
                                addOnTheBeginning(cameraSceneItem);
                            }
                        }
                        if(!currentUsersItems.screen) {
                            insertAfter(currentUsersItems.camera || cameraSceneItem, screenSceneItem);
                        }

                        removeItem(currentUsersItems.audio);

                    } else if (sourcesToShow.camera) {
                        let replaced = false;
                        if (!currentUsersItems.camera) {
                            if (currentUsersItems.screen) {
                                replaced = swapItems(currentUsersItems.screen, cameraSceneItem);
                                removeItem(currentUsersItems.audio);
                            }
                            if (!replaced && currentUsersItems.audio) {
                                replaced = swapItems(currentUsersItems.audio, cameraSceneItem);
                            }

                            if (!replaced) {
                                addOnTheBeginning(cameraSceneItem);
                            }
                        } else {
                            removeItem(currentUsersItems.audio);
                            removeItem(currentUsersItems.screen);
                        }
                    } else if(sourcesToShow.screen) {
                        let replaced = false;
                        if (!currentUsersItems.screen) {
                            if (currentUsersItems.camera) {
                                replaced = swapItems(currentUsersItems.camera, screenSceneItem);
                                removeItem(currentUsersItems.audio);
                            }
                            if (!replaced && currentUsersItems.audio) {
                                replaced = swapItems(currentUsersItems.audio, screenSceneItem);
                            }

                            if (!replaced) {
                                addOnTheBeginning(screenSceneItem);
                            }
                        } else {
                            removeItem(currentUsersItems.audio);
                            removeItem(currentUsersItems.camera);
                        }
                        
                    } else {
                        if (!currentUsersItems.audio) {
                            let replaced = false;
                            if (currentUsersItems.camera) {
                                replaced = swapItems(currentUsersItems.camera, audioSceneItem);
                                removeItem(currentUsersItems.screen);
                            }

                            if (!replaced && currentUsersItems.screen) {
                                replaced = swapItems(currentUsersItems.screen, audioSceneItem);
                            }

                            if (!replaced) {
                                addOnTheBeginning(audioSceneItem);
                            }
                        } else {
                            removeItem(currentUsersItems.screen);
                            removeItem(currentUsersItems.camera);
                        }
                    }

                }
                
                for (let [participantId, webrtcUser] of groupSceneItem.source.webrtcUsers) {
                    let participant = webrtcUser.participant;
                    let sceneItems = {
                        audio: null,
                        camera: null,
                        screen: null
                    };
                    for(let c in allWebRTCSources) {
                        if(allWebRTCSources[c].source.participant != participant) continue;
                        sceneItems[allWebRTCSources[c].source.purpose] = allWebRTCSources[c];
                    }

                    if(participant.localMediaControlsState.camera && participant.localMediaControlsState.screen){
                        swapSceneItems({
                            camera: webrtcUser.sources.camera,
                            screen: webrtcUser.sources.screen
                        }, sceneItems, webrtcUser);
                    } else if(participant.localMediaControlsState.camera) {
                        swapSceneItems({
                            camera: webrtcUser.sources.camera,
                        }, sceneItems, webrtcUser);
                    } else if(participant.localMediaControlsState.screen) {
                        swapSceneItems({
                            screen: webrtcUser.sources.screen,
                        }, sceneItems, webrtcUser);
                    } else {
                        swapSceneItems({
                            audio: webrtcUser.sources.audio,
                        }, sceneItems, webrtcUser);
                    }
                }

                if (groupSceneItem.layoutManager.currentRects.length != allWebRTCSources.length) {
                    layoutChanged = true;

                    log('updateWebRTCCanvasLayout: layoutChanged true2');
                }

                var videoTracksOfUserWhoShares = [];
                //if user has screensharing tracks and current layout is any of *screensharing, we should take ALL videos of this user 
                //and put it at the beginning of webrtc group as layout rectangles are generated in corresponding order - (first rects - for screensharing and for the videos
                //of the user who shares screen, next - all the rest rectangles)
                let screensharingLayout = layoutName == 'screenSharing' || layoutName == 'audioScreenSharing' || layoutName == 'sideScreenSharing' || layoutName == 'floatingScreenSharing'
                    || ((groupSceneItem.currentLayout == 'screenSharing' || groupSceneItem.currentLayout == 'audioScreenSharing' || groupSceneItem.currentLayout == 'sideScreenSharing' || groupSceneItem.currentLayout == 'floatingScreenSharing') && !layoutName)
                if (screensharingLayout) {
                    log('updateWebRTCCanvasLayout: sdaraort streams')

                    // check if there are new screensharing streams added
                    for (let r = 0; r < allWebRTCSources.length; r++) {
                        if (!allWebRTCSources[r].source.screenSharing) continue;

                        let screenSharingSceneItem = allWebRTCSources[r];
                        allWebRTCSources.splice(r, 1);
                        videoTracksOfUserWhoShares.unshift(screenSharingSceneItem)

                        //add video from cameras after screensharings videos (so screensharing is on background of other videos)
                        for (let k = allWebRTCSources.length - 1; k >= 0; k--) {
                            if (allWebRTCSources[k].source.participant != screenSharingSceneItem.source.participant) continue;

                            if (!allWebRTCSources[k].source.screenSharing) {
                                videoTracksOfUserWhoShares.push(allWebRTCSources[k])
                                allWebRTCSources.splice(k, 1);
                            }
                        }

                        break;
                    }

                    allWebRTCSources = videoTracksOfUserWhoShares.concat(allWebRTCSources);
                    groupSceneItem.activePresenterSources = videoTracksOfUserWhoShares;
                } else {
                    groupSceneItem.activePresenterSources = [];
                    //if it's not any of screensharing layouts, remove screensharing videos from layout
                    for (let k = allWebRTCSources.length - 1; k >= 0; k--) {
                        if (allWebRTCSources[k].screenSharing) {
                            allWebRTCSources.splice(k, 1);
                        }
                    }
                }

                let loudestSource;
                if (groupSceneItem.loudestMode) {
                    //we have specific scenario for floatingScreenSharing layout. This layout shows 1) presenter 2) his screensharing
                    //3) the loudest person (except presenter) in the room. So we need to find the loudest person except presenter
                    //and move him to the index 3 
                    if (layoutName == 'floatingScreenSharing' || (!layoutName && groupSceneItem.currentLayout == 'floatingScreenSharing')) {
                        let allExceptPresenter = allWebRTCSources.filter(function (o) {
                            if (videoTracksOfUserWhoShares.indexOf(o) != -1) {
                                return false;
                            } else {
                                return true;
                            }
                        });

                        if (allExceptPresenter.length != 0) {
                            let loudest = allExceptPresenter.reduce(function (current, previous) {
                                return current.audioLevel >= previous.audioLevel ? current : previous;
                            }, allExceptPresenter[0])
                            for (let k in allWebRTCSources) {
                                if (allWebRTCSources[k] == loudest) {
                                    loudestSource = allWebRTCSources.splice(k, 1)[0];
                                    allWebRTCSources.splice(0, 0, loudestSource);
                                    break;
                                }
                            }
                        }
                    } else {
                        for (let k in allWebRTCSources) {
                            if (allWebRTCSources[k].screenSharing || !allWebRTCSources[k].loudest) continue;
                            loudestSource = allWebRTCSources.splice(k, 1)[0];
                            allWebRTCSources.unshift(loudestSource);
                            break;
                        }
                    }
                }

                //log('updateWebRTCCanvasLayout: groupSceneItem.currentLayoutMode', groupSceneItem.currentLayoutMode)
                //log('updateWebRTCCanvasLayout: screensharing added', allWebRTCSources.map(o=>o.name), allWebRTCSources)

                //if current layout mode is "audioOnly", remove all video tracks except .mainStream = true, and change kind of rest video tracks to "audio"
                if (groupSceneItem.currentLayoutMode == 'audioOnly') {
                    let onlyAudioStreams = [];
                    for (let s in allWebRTCSources) {
                        if (allWebRTCSources[s].mainStream) {
                            allWebRTCSources[s].statePerScene[sceneId].kind = 'audio';
                            onlyAudioStreams.push(allWebRTCSources[s]);
                        }
                    }
                    allWebRTCSources = onlyAudioStreams;
                } else if (layoutName == 'audioScreenSharing' || (!layoutName && groupSceneItem.currentLayout == 'audioScreenSharing')) {
                    //if current layout is "audioScreenSharing", leave only one video track on canvas (track whose .screenSharing prop is true)
                    //and change the kind of rest video tracks (.mainStream == true) to 'audio'
                    //log('updateWebRTCCanvasLayout: audioScreenSharing')

                    let screensharingPlusAudio = [];
                    for (let s in allWebRTCSources) {
                        if (parseInt(s) == 0) {
                            screensharingPlusAudio.push(allWebRTCSources[s]);
                        } else if (allWebRTCSources[s].mainStream) {
                            allWebRTCSources[s].statePerScene[sceneId].kind = 'audio';
                            screensharingPlusAudio.push(allWebRTCSources[s]);
                        }
                    }
                    allWebRTCSources = screensharingPlusAudio;
                } else if (layoutName == 'floatingScreenSharing' || (!layoutName && groupSceneItem.currentLayout == 'floatingScreenSharing')) {
                    allWebRTCSources = allWebRTCSources.splice(0, 3);
                }

                //log('updateWebRTCCanvasLayout: audio layout applied', allWebRTCSources.map(o=>o.name), allWebRTCSources)
                //log('updateWebRTCCanvasLayout: layoutName', groupSceneItem.currentLayout, layoutName)

                //generate layout rectangles depending on layout name (if it is passed to this func, or groupSceneItem.currentLayout otherwise)
                let streamsNum = allWebRTCSources.length;

                createTransitionItems();
                let layoutRects;
                let prevLayoutName = groupSceneItem.currentLayout;
                if (layoutName != null && layoutName != 'audioOnly') {
                    //log('updateWebRTCCanvasLayout layout', layoutName, streamsNum);

                    layoutRects = groupSceneItem.layoutManager.layoutGenerator(layoutName, streamsNum);
                    groupSceneItem.currentLayout = layoutName;
                    groupSceneItem.currentLayoutMode = 'regular';
                } else {
                    if (layoutName == 'audioOnly' || (!layoutName && groupSceneItem.currentLayoutMode == 'audioOnly')) {
                        //log('updateWebRTCCanvasLayout layout 2', layoutName, streamsNum);

                        layoutRects = groupSceneItem.layoutManager.layoutGenerator('tiledStreamingLayout', streamsNum);
                        groupSceneItem.currentLayout = 'tiledStreamingLayout';
                        groupSceneItem.currentLayoutMode = 'audioOnly';
                    } else if (groupSceneItem.currentLayout != null) {
                        //log('updateWebRTCCanvasLayout layout currentLayout', groupSceneItem.currentLayout);

                        layoutRects = groupSceneItem.layoutManager.layoutGenerator(groupSceneItem.currentLayout, streamsNum);
                        groupSceneItem.currentLayoutMode = 'regular';
                    } else {
                        //log('updateWebRTCCanvasLayout layout tiledStreamingLayout');

                        layoutRects = groupSceneItem.layoutManager.layoutGenerator(groupSceneItem.params.defaultLayout, streamsNum);
                        //log('updateWebRTCCanvasLayout layout tiledStreamingLayout after', layoutRects);

                        groupSceneItem.currentLayout = groupSceneItem.params.defaultLayout;
                        groupSceneItem.currentLayoutMode = 'regular';
                    }
                }
                //log('updateWebRTCCanvasLayout: rects new', JSON.stringify(layoutRects));

                layoutRects = [...layoutRects];

                let reservedForPresenter = [];
                let activeVideosOfUserWhoShares = videoTracksOfUserWhoShares;
                if (screensharingLayout && activeVideosOfUserWhoShares.length != 0) {
                    reservedForPresenter = layoutRects.splice(0, activeVideosOfUserWhoShares.length);
                }

                let reservedForLoudest;
                if (groupSceneItem.loudestMode) {
                    reservedForLoudest = [layoutRects.splice(0, 1)[0]]
                }

                layoutRects = layoutRects.reverse();
                log('updateWebRTCCanvasLayout: rects reservedForPresenter', JSON.stringify(reservedForPresenter));
                log('updateWebRTCCanvasLayout: rects reservedForLoudest', reservedForLoudest);
                log('updateWebRTCCanvasLayout: rects new', JSON.stringify(layoutRects));
                //log('updateWebRTCCanvasLayout layout result', JSON.stringify(layoutRects));
                log('updateWebRTCCanvasLayout: order new', JSON.stringify(allWebRTCSources.map(function (o) {
                    return { id: o.id, rect: o.rect }
                })));

                let activeWebRTCSources = [...allWebRTCSources];

                groupSceneItem.childItems = allWebRTCSources;
                activeWebRTCSources.reverse();
                log('distributeRectsForOtherStreams for BEFORE', activeWebRTCSources.length);

                //assign layout rects to all sources that are supposed to be rendered on canvas
                //for(let r = 0; r < allWebRTCSources.length; r++){
                let layoutIsUpdating = false;
                for (let r = activeWebRTCSources.length - 1; r >= 0; r--) {
                    let newRectOfStream;
                    //log('distributeRectsForOtherStreams for', layoutRects.length);
                    if (!activeWebRTCSources[r].rect) {
                        activeWebRTCSources[r].rect = new DOMRect(0, 0, 0, 0);
                    }

                    log('distributeRectsForOtherStreams for START', activeWebRTCSources[r], activeWebRTCSources[r].screenSharing);

                    if ((screensharingLayout && activeVideosOfUserWhoShares.indexOf(activeWebRTCSources[r]) != -1)) {
                        //first rects are reserved for the user who shares screen
                        //OR first rect are reserved for the loudest source
                        log('distributeRectsForOtherStreams 1');

                        /* newRectOfStream = layoutRects[r];
                        layoutRects.splice(r, 1); */
                        if (activeWebRTCSources[r].screenSharing) {
                            newRectOfStream = reservedForPresenter.splice(0, 1)[0];
                        } else {
                            newRectOfStream = reservedForPresenter.shift();
                        }
                    } else if (groupSceneItem.loudestMode && loudestSource == activeWebRTCSources[r]) {
                        newRectOfStream = reservedForLoudest.shift();
                        log('updateWebRTCCanvasLayout 2')
                    }/*  else if(layoutChanged) {
                    //log('distributeRectsForOtherStreams layoutChange=true');
                    //to avoid situation when a source randomly changes it's position on canvas
                    let closestRectInfo = findClosestRectIndex(activeWebRTCSources[r].rect, layoutRects, []);
                    if(closestRectInfo) newRectOfStream = layoutRects[closestRectInfo.index];
                    log('updateWebRTCCanvasLayout 2')

                    layoutRects.splice(closestRectInfo.index, 1);
                } */ else {
                        log('updateWebRTCCanvasLayout 3')

                        newRectOfStream = layoutRects.pop();

                        //layoutRects.splice(r, 1);
                    }
                    log('distributeRectsForOtherStreams for result', newRectOfStream);

                    layoutIsUpdating = true;
                    let starttime = performance.now();
                    let rectToUpdate = activeWebRTCSources[r].rect;
                    let startPositionRect = { y: rectToUpdate.y, x: rectToUpdate.x, width: rectToUpdate.width, height: rectToUpdate.height };
                    activeWebRTCSources[r].rect = newRectOfStream;
                    //moveit(rectToUpdate, newRectOfStream, startPositionRect, getTransitionTime(), starttime, activeWebRTCSources[r], parseInt(r) == 0 ? notPendingAnymore : null);
                }

                //if(screensharingLayout) {
                //groupSceneItem.sources.reverse();
                groupSceneItem.childItems.sort((firstValue, secondValue) => {

                    var indexA = activeWebRTCSources.indexOf(firstValue);
                    var indexB = activeWebRTCSources.indexOf(secondValue);

                    if (indexA === -1 && indexB === -1) {
                        return 0; // Maintain the current order if both are not in arrayB
                    } else if (indexA === -1) {
                        return 1; // Move the object not in arrayB to a higher index
                    } else if (indexB === -1) {
                        return -1; // Move the object not in arrayB to a lower index
                    }

                    // Sort based on the order in arrayB
                    return indexA - indexB;
                });
                //}

                log('updateWebRTCCanvasLayout reversed', groupSceneItem.childItems);

                //if layout is floatingScreenSharing, then screensharing video should be above camera videos 
                //(this is exceptions as usually screen sharing video is full-screen and below other video)
                if (groupSceneItem.currentLayout == 'floatingScreenSharing' && groupSceneItem.childItems.length >= 2) {
                    groupSceneItem.childItems.splice(0, 0, groupSceneItem.childItems.splice(1, 1)[0]);
                }

                groupSceneItem.pendingLayoutUpdate = false;
                scene.eventDispatcher.dispatch('webrtcLayoutUpdated', {
                        layoutChanged: prevLayoutName !== groupSceneItem.currentLayout,
                        currentLayout: groupSceneItem.currentLayout,
                        prevLayoutName: prevLayoutName
                    });

                    return 
                /* if (groupSceneItem.layoutUpdateQueue.length != 0) {
                    let queueItem = groupSceneItem.layoutUpdateQueue.splice(0, 1)[0];
                    updateWebRTCLayout.apply(null, queueItem.args)
                    return;
                } */
            });

        }

        function createTransitionItems() {

        }

        function getLoudestSource(webrtcGroup) {
            for(let i in webrtcGroup.sources) {
                if(webrtcGroup.sources[i].loudest == true) {
                    return webrtcGroup.sources[i]
                }
            }
            return webrtcGroup.sources[0]
        }

        function addMonitoringVolume(webrtcGroup) {
            var volumeCheckInterval;
            function startInterval() {
                volumeCheckInterval = Q.Media.setWorkerInterval(function () {
                    let currentLoudestSource = {
                        auidoLevel: 0,
                        source: null
                    };

                    for(let i in webrtcGroup.sources) {
                        //if it's floatingScreenSharing layout, then skip sources of the person who shares screen
                        if(webrtcGroup.currentLayout == 'floatingScreenSharing' && webrtcGroup.activePresenterSources.indexOf(webrtcGroup.sources[i]) != -1) {
                            continue;
                        }
                        if(!webrtcGroup.sources[i].active || webrtcGroup.sources[i].screenSharing) {
                            continue;
                        }
                        let participant = webrtcGroup.sources[i].participant;
                        if(!participant.voiceMeterTools || !participant.voiceMeterTools.simple || !participant.voiceMeterTools.simple.analyser) {
                            continue;
                        }
                        let auidoLevel;
                        if (participant.localMediaControlsState.mic == false) {
                            auidoLevel = 0;
                        } else {
                            let analyser = participant.voiceMeterTools.simple.analyser;
                            let bufferLength = analyser.frequencyBinCount;
                            let dataArray = new Uint8Array(bufferLength);
                            analyser.getByteFrequencyData(dataArray);
                            let average = getAverage(dataArray);
                            auidoLevel = average;
                        }

                        if(currentLoudestSource.source === null) {
                            currentLoudestSource.source = webrtcGroup.sources[i];
                            currentLoudestSource.auidoLevel = auidoLevel;
                            currentLoudestSource.source.auidoLevel = auidoLevel;

                            continue;
                        }

                        if (auidoLevel >= currentLoudestSource.auidoLevel) {
                            currentLoudestSource.source = webrtcGroup.sources[i];
                            currentLoudestSource.auidoLevel = auidoLevel;
                        }
                    }
                    if(currentLoudestSource.source) {
                        for(let a in webrtcGroup.sources) {
                            if(webrtcGroup.sources[a] == currentLoudestSource.source) {
                                webrtcGroup.sources[a].loudest = true;
                                continue;
                            }
                            webrtcGroup.sources[a].loudest = false;
                        }
                        if((webrtcGroup.currentLayout == 'loudestFullScreen' || webrtcGroup.currentLayout == 'floatingScreenSharing') && webrtcGroup.loudestSource != currentLoudestSource.source && webrtcGroup.loudestMode == true) {
                            updateWebRTCLayout(webrtcGroup);
                            webrtcGroup.loudestSource = currentLoudestSource.source;
                        }
                    }
                
                }, 41);
            }

            return {
                start: function () {
                    if(!volumeCheckInterval) {
                        startInterval();
                    }
                },
                stop: function () {
                    if(volumeCheckInterval) {
                        Q.Media.clearWorkerInterval(volumeCheckInterval);
                        volumeCheckInterval = null;
                    }
                }
            }
        }

        function findClosestRectIndex(rect, rects, skipRects) {
            if(!skipRects) skipRects = [];
            //log('findClosestRectIndex', rect);
            var distance = function (x1, y1, x2, y2) {
                return Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
            }

            rects = rects.map(function (o, i) {
                return {
                    rect: o,
                    index: i
                }
            })

            rects = rects.filter(function (o) {
                if(skipRects.indexOf(o.rect) != -1) {
                    return false;
                }
                return true;
            });

            rects = rects.reverse();

            if (rects.length != 0) {

                let closestRect = rects.reduce(function (prev, current, index) {
                    return (distance(current.rect.left + (current.rect.width / 2), current.rect.top + (current.rect.height / 2), rect.left + (rect.width / 2), rect.top + (rect.height / 2)) < distance(prev.rect.left + (prev.rect.width / 2), prev.rect.top + (prev.rect.height / 2), rect.left + (rect.width / 2), rect.top + (rect.height / 2))) ? current : prev;
                })

                let dist =  distance(closestRect.rect.left + (closestRect.rect.width / 2), closestRect.rect.top + (closestRect.rect.height / 2), rect.left + (rect.width / 2), rect.top + (rect.height / 2))

                return {
                    index: closestRect.index,
                    distance:dist
                };

            } else {
                return null;
            }
        }

        function moveit(rectToUpdate, distRect, startPositionRect, duration, starttime, streamData, callback){
            var cb = function () {
                var timestamp = performance.now();
                var runtime = timestamp - starttime
                var progress = runtime / duration;
                progress = Math.min(progress, 1);

                rectToUpdate.y = startPositionRect.y + (distRect.y - startPositionRect.y) * progress;
                rectToUpdate.x = startPositionRect.x + (distRect.x - startPositionRect.x) * progress;
                rectToUpdate.width = startPositionRect.width + (distRect.width - startPositionRect.width) * progress;
                rectToUpdate.height = startPositionRect.height + (distRect.height - startPositionRect.height) * progress;

                if (runtime >= duration) {
                    rectToUpdate.y = distRect.y;
                    rectToUpdate.x = distRect.x;
                    rectToUpdate.width = distRect.width;
                    rectToUpdate.height = distRect.height;
                    if(callback) callback ();
                    Q.Media.stopRunWithSpecificFrameRate(moveInterval);
                }

                if (streamData.eventDispatcher != null) streamData.eventDispatcher.dispatch('rectChanged')
            }
            var moveInterval = Q.Media.runWithSpecificFrameRate(cb, _fps);
            //var moveInterval = Q.Media.setWorkerInterval(callback, 1000 / _fps);
        }

        function getEase(currentProgress, start, distance, steps) {
            currentProgress /= steps/2;
            if (currentProgress < 1) return distance/2 * Math.pow( 2, 10 * (currentProgress - 1) ) + start;
            currentProgress--;
            return distance/2 * ( -Math.pow( 2, -10 * currentProgress) + 2 ) + start;
        };

        function getX(params) {
            let distance = params.xTo - params.xFrom;
            let steps = params.frames;
            let currentProgress = params.frame;
            return getEase(currentProgress, params.xFrom, distance, steps, 3);
        }

        function getY(params) {
            let distance = params.yTo - params.yFrom;

            let steps = params.frames;
            let currentProgress = params.frame;
            return getEase(currentProgress, params.yFrom, distance, steps, 3);
        }

        function getWidth(params) {
            let distance = params.widthTo - params.widthFrom;
            //log('width', params.widthTo)
            let steps = params.frames;
            let currentProgress = params.frame;
            return getEase(currentProgress, params.widthFrom, distance, steps, 3);
        }

        function getHeight(params) {
            let distance = params.heightTo - params.heightFrom;
            let steps = params.frames;
            let currentProgress = params.frame;
            return getEase(currentProgress, params.heightFrom, distance, steps, 3);
        }

        var _fpsData = 0;
        //cumulative render counters for diagnostics (see getRenderStats() and Q.Media.Diagnostics.probes.livestream)
        var _renderStats = { ticks: 0, frames: 0, skipped: 0, late: 0, drawMs: 0, maxDrawMs: 0, targetFps: _fps };

        function drawVideosOnCanvas() {
            if(!_isActive) return;
            if (_isRendering) {
                //console.log('skip frame')
                _renderStats.skipped++;
                return;
            }
            _isRendering = true;

            _inputCtx.clearRect(0, 0, _size.width, _size.height);

            if (tool.state.startStreamingTimestamp != null && (Date.now() - tool.state.startStreamingTimestamp) <= 5000) {
                // 1. Style the text
                _inputCtx.font = '56px serif';
                _inputCtx.fillStyle = 'royalblue';
                _inputCtx.textAlign = 'center';

                // 2. Draw solid text
                // Parameters: (text, x-coordinate, y-coordinate)
                _inputCtx.fillText('Connecting...', _size.width / 2, _size.height / 2);
                _isRendering = false;
                return;
            }
            

            for(let i = _activeScene.backgroundSources.length - 1; i >= 0; i--) {
                if(_activeScene.backgroundSources[i].active == false) continue;

                let streamData = _activeScene.backgroundSources[i];

                if(streamData.sourceType == 'image') {
                    drawImage(streamData);
                } else if(streamData.sourceType == 'video') {
                    drawVideo(streamData);
                }
            }

            // 1. advance animations and drop items whose exit has finished
            const frameNow = performance.now();
            for(let i = _activeScene.visualSources.length - 1; i >= 0; i--) {
                let item = _activeScene.visualSources[i];
                if(item.active == false || item.sourceType == 'group' || typeof item.tick !== 'function') continue;

                item.tick(frameNow);
                if (item.isFinished()) {
                    item.parentGroup.items.delete(item.key);   // fade finished → remove
                    _activeScene.visualSources.splice(i, 1);
                }
            }
            // 2. z changes during animations (depth switch at p = 0.5, moving boost, held items) → re-sort every frame
            sortGroupItemsByZ(_activeScene.visualSources);

            // 3. draw
            for(let i = _activeScene.visualSources.length - 1; i >= 0; i--) {
                if(_activeScene.visualSources[i].active == false || _activeScene.visualSources[i].sourceType == 'group') continue;

                let sceneItem = _activeScene.visualSources[i];

                // scene transition: matched items are drawn at the tween's rect (read by drawRect)
                let tween = _transitionData.transitionSceneItems.get(sceneItem);
                //console.log('tween', tween)
                sceneItem.transitionRect = tween ? tween.currrentRect() : null;
                if(tween) {
                    //console.log('tween', tween.currrentRect().x)
                }

                // fade in/out (enter/exit animations)
                let itemOpacity = sceneItem.visual ? sceneItem.visual.opacity : 1;
                if (itemOpacity <= 0) continue;
                _inputCtx.save();
                _inputCtx.globalAlpha = itemOpacity;

                if(sceneItem.source.sourceType == 'image') {
                    drawImage(sceneItem);
                } else if(sceneItem.source.sourceType == 'video' || sceneItem.source.sourceType == 'videoInput') {
                    drawVideo(sceneItem);
                } else if(sceneItem.source.sourceType == 'webrtc' && sceneItem.source.kind == 'video'/*  && sceneItem.source.htmlVideoEl != null */) {
                    //drawSingleVideoOnCanvas(sceneItem.source.htmlVideoEl, sceneItem, _size.width, _size.height, sceneItem.source.htmlVideoEl.videoWidth, sceneItem.source.htmlVideoEl.videoHeight);
                    drawSingleVideoOnCanvas(sceneItem);
                    drawParticipantOverlay(sceneItem, frameNow);
                    sceneItem.source.eventDispatcher.dispatch('userRendered')

                } else if(sceneItem.source.sourceType == 'webrtc' && sceneItem.source.kind == 'audio') {
                    drawSingleAudioOnCanvas(sceneItem);
                    drawParticipantOverlay(sceneItem, frameNow);
                    sceneItem.source.eventDispatcher.dispatch('userRendered')

                }

                _inputCtx.restore();
            }

            for(let i = _activeScene.additionalSources.length - 1; i >= 0; i--) {
                if(_activeScene.additionalSources[i] == null || _activeScene.additionalSources[i].active == false ||_activeScene.additionalSources[i].sourceType == 'group') continue;

                let streamData = _activeScene.additionalSources[i];

                if(streamData.sourceType == 'webrtcrect') {

                    _inputCtx.save();
                    _inputCtx.beginPath();
                    _inputCtx.rect(streamData.baseSource.rect.x, streamData.baseSource.rect.y, streamData.baseSource.rect.width, streamData.baseSource.rect.height);
                    _inputCtx.clip();

                    _inputCtx.fillStyle = streamData.fill;
                    _inputCtx.fillRect( getX(streamData),  getY(streamData),getWidth(streamData), getHeight(streamData));
                    if (streamData.frame < streamData.frames) {
                        streamData.frame = streamData.frame + 1;
                    } else if (streamData.frame == streamData.frames){
                        streamData.eventDispatcher.dispatch('animationEnded');
                        streamData.frame = streamData.frame + 1;
                    }

                    _inputCtx.restore();


                } else if(streamData.sourceType == 'strokerect') {

                    _inputCtx.save();
                    _inputCtx.beginPath();
                    _inputCtx.rect(streamData.baseSource.rect.x, streamData.baseSource.rect.y, streamData.baseSource.rect.width, streamData.baseSource.rect.height);
                    _inputCtx.clip();

                    _inputCtx.lineWidth = streamData.lineWidth;
                    _inputCtx.strokeStyle = streamData.strokeStyle;
                    _inputCtx.strokeRect( getX(streamData), getY(streamData), getWidth(streamData), getHeight(streamData));
                    if (streamData.frame < streamData.frames) {
                        streamData.frame = streamData.frame + 1;
                    } else if (streamData.frame == streamData.frames){
                        streamData.eventDispatcher.dispatch('animationEnded');
                        streamData.frame = streamData.frame + 1;
                    }

                    _inputCtx.restore();


                } else if(streamData.sourceType == 'webrtctext') {
                    _inputCtx.save();
                    _inputCtx.beginPath();
                    _inputCtx.rect(streamData.baseSource.baseSource.rect.x, streamData.baseSource.baseSource.rect.y, streamData.baseSource.baseSource.rect.width, streamData.baseSource.baseSource.rect.height);
                    _inputCtx.clip();

                    _inputCtx.font = streamData.font;
                    _inputCtx.shadowBlur = 5;
                    _inputCtx.shadowOffsetX = 2;
                    _inputCtx.shadowOffsetY = 3;
                    _inputCtx.shadowColor = "black";
                    _inputCtx.fillStyle = streamData.fillStyle;
                    _inputCtx.fillText(streamData.text, getX(streamData),  getY(streamData));

                    if (streamData.frame < streamData.frames) {
                        streamData.frame = streamData.frame + 1;
                    } else if (streamData.frame == streamData.frames){
                        streamData.eventDispatcher.dispatch('animationEnded');
                        streamData.frame = streamData.frame + 1;
                    }

                    _inputCtx.restore();
                }
            }

            // overlay layer (watermarks, reactions): over everything, index 0 on top
            const overlayNow = performance.now();
            for(let i = _activeScene.overlayItems.length - 1; i >= 0; i--) {
                let overlayItem = _activeScene.overlayItems[i];
                if(overlayItem.active === false) continue;
                let overlaySourceType = overlayItem.source.sourceType;
                if(overlaySourceType == 'reactions') {
                    drawReactions(overlayItem, overlayNow);
                } else if(overlaySourceType == 'image') {
                    drawImage(overlayItem);
                } else if(overlaySourceType == 'video') {
                    drawVideo(overlayItem);
                }
            }

            //_fpsData++;

            _isRendering = false;
            //requestAnimationFrame(function() {
            //    drawVideosOnCanvas();
            //});
        }

        /* setInterval(function() {
            console.log('_fpsData', _fpsData)
            _fpsData = 0;
        }, 1000) */

        /**
         * What to draw and where: a SceneItem draws its source's content at its own rect (drawRect: animated /
         * scene-transition rect when there is one). Backgrounds, watermarks and reactions are not SceneItems
         * yet and carry their rect themselves. Returns null when the rect is not known yet.
         */
        function drawTarget(itemOrSource, mediaWidth, mediaHeight) {
            if (itemOrSource instanceof SceneItem) {
                if (itemOrSource.rect == null || itemOrSource.rect._x == null) {
                    if (!mediaWidth || !mediaHeight) return null;
                    fitSceneItemToCanvas(itemOrSource);
                }
                let r = itemOrSource.drawRect;
                return { source: itemOrSource.source, x: r.x, y: r.y, width: r.width, height: r.height };
            }

            let source = itemOrSource, rect = source.rect;
            if (rect._x == null) {
                if (!mediaWidth || !mediaHeight) return null;
                let scale = Math.max(_size.width / mediaWidth, _size.height / mediaHeight);
                rect.x = (_size.width / 2) - (mediaWidth / 2) * scale;
                rect.y = (_size.height / 2) - (mediaHeight / 2) * scale;
                rect.width = mediaWidth * scale;
                rect.height = mediaHeight * scale;
            }
            return { source: source, x: rect._x, y: rect._y, width: rect._width, height: rect._height };
        }

        // reactions SceneItem: the shared ReactionsSource's flying emojis, inside the item's rect
        function drawReactions(sceneItem, now) {
            let rect = sceneItem.drawRect;
            if (!rect || !(rect.width > 0) || !(rect.height > 0)) return;
            let reactionsSource = sceneItem.source;
            let particles = reactionsSource.getParticles(now);
            if (particles.length == 0) return;
            _inputCtx.save();
            _inputCtx.beginPath();
            _inputCtx.rect(rect.x, rect.y, rect.width, rect.height);
            _inputCtx.clip();
            let baseAlpha = _inputCtx.globalAlpha;
            for (let particle of particles) {
                let state = reactionsSource.particleState(particle, now, rect.width, rect.height);
                if (!state || !particle.img) continue;
                _inputCtx.globalAlpha = baseAlpha * state.alpha;
                _inputCtx.drawImage(particle.img, rect.x + state.x, rect.y + state.y, state.size, state.size);
            }
            _inputCtx.globalAlpha = baseAlpha;
            _inputCtx.restore();
        }

        function drawImage(itemOrSource) {
            var source = itemOrSource instanceof SceneItem ? itemOrSource.source : itemOrSource;
            var imageInstanse = source.imageInstance || source.canvas;
            var target = drawTarget(itemOrSource, imageInstanse.width, imageInstanse.height);
            if (!target) return;

            _inputCtx.save();
            if(source.opacity) {
                _inputCtx.globalAlpha *= source.opacity;
            }

            _inputCtx.drawImage(imageInstanse,
                target.x, target.y,
                target.width, target.height);
            _inputCtx.restore();

        }

        function drawVideo(itemOrSource) {
            var source = itemOrSource instanceof SceneItem ? itemOrSource.source : itemOrSource;
            var videoOrImg = source.videoInstance;
            var target = drawTarget(itemOrSource, videoOrImg.videoWidth, videoOrImg.videoHeight);
            if (!target) return;

            _inputCtx.drawImage(videoOrImg,
                target.x, target.y,
                target.width, target.height);

        }

        function drawSingleVideoOnCanvas(sceneItem) {
            //if(data.participant.online == false) return;
            //_inputCtx.translate(data.rect.x, data.rect.y);

            let localVideo = sceneItem.source.htmlVideoEl;
            var currentWidth = localVideo.videoWidth;
            var currentHeight = localVideo.videoHeight;

            /*if(data.widthLog != null && data.heightLog != null) {
                if(data.widthLog !=currentWidth || data.heightLog != currentHeight) {
                    log('dimensions changed width: ' + data.widthLog + ' -> ' + currentWidth);
                    log('dimensions changed height: ' + data.heightLog + ' -> ' + currentHeight);
                }
            }

            data.widthLog = currentWidth;
            data.heightLog = currentHeight;
            data.widthLog = currentWidth;
            data.heightLog = currentHeight;*/

            //if(!data.screenSharing) {
            
            let rect = sceneItem.drawRect; // includes the scene-transition rect (set in the render loop)
            // displayVideo/flip are settings of the source (shared by all scenes), edited in webrtcParticipantOptions
            let videoParams = sceneItem.source.params || sceneItem.params;
            if(videoParams.displayVideo == 'cover') {
                var widthToGet = rect.width, heightToGet = rect.height, ratio = rect.width / rect.height;
                var x, y;

                var scale = Math.max( rect.width / currentWidth, (rect.height / currentHeight));

                widthToGet =  rect.width / scale;
                heightToGet = currentHeight;
                //log('draw', widthToGet / heightToGet, rect.width / rect.height)

                if((widthToGet / heightToGet).toFixed(2) != (rect.width / rect.height).toFixed(2)) {
                    //log('draw if1')
                    widthToGet = currentWidth;
                    heightToGet = rect.height / scale;

                    x = 0;
                    y = ((currentHeight / 2) - (heightToGet / 2));
                } else {
                    //log('draw if2')
                    x = ((currentWidth / 2) - (widthToGet / 2));
                    y = 0;
                }
                /* if size is smaller than rect widthToGet = rect.width / scale;
                heightToGet = rect.height / scale;*/
                let rectX = rect.x;
                if (videoParams.flip) {
                    _inputCtx.save();
                    _inputCtx.translate(rect.width, 0);
                    _inputCtx.scale(-1, 1);
                    rectX = Math.sign(rectX) == 1 ? -Math.abs(rectX) : Math.abs(rectX);
                    draw();
                    _inputCtx.restore();
                } else {
                    draw();
                }

                function draw() {
                    _inputCtx.drawImage( localVideo,
                        x, y,
                        widthToGet, heightToGet,
                        rectX, rect.y,
                        rect.width, rect.height);
                }
            } else {
                _inputCtx.fillStyle = "#000000";
                _inputCtx.fillRect(rect.x, rect.y, rect.width, rect.height);

                var hRatio = rect.width / currentWidth;
                var vRatio = rect.height / currentHeight;
                var ratio  = Math.min ( hRatio, vRatio );

                var outWidth = currentWidth*ratio;
                var outHeight = currentHeight*ratio;
                var freeWidthPx = ( rect.width - outWidth ) / 2;
                var freeHeightPx = ( rect.height - outHeight ) / 2
                var centerShift_x = rect.x + freeWidthPx;
                var centerShift_y = rect.y + freeHeightPx;

                let rectX = centerShift_x;
                let rectWidth = currentWidth * ratio;
                if (videoParams.flip) {
                    _inputCtx.save();
                    _inputCtx.translate(rectWidth, 0);
                    _inputCtx.scale(-1, 1);
                    rectX = Math.sign(rectX) == 1 ? -Math.abs(rectX) : Math.abs(rectX);
                    draw();
                    _inputCtx.restore();
                } else {
                    draw();
                }

                function draw() {
                    _inputCtx.drawImage( localVideo,
                        0, 0,
                        currentWidth, currentHeight,
                        rectX, centerShift_y,
                        rectWidth, currentHeight * ratio);
                }
            }



            //(currentWidth/2) - (widthToGet / 2), (currentHeight/2) - (heightToGet / 2),

            _inputCtx.strokeStyle = "black";



            _inputCtx.beginPath();
            _inputCtx.moveTo(rect.x + rect.width, rect.y);
            _inputCtx.lineTo(rect.x + rect.width, rect.y);
            _inputCtx.stroke();

            //_inputCtx.strokeRect(data.rect.x, data.rect.y, data.rect.width, data.rect.height);
        }

        function drawSingleAudioOnCanvas(data) {

            //if(data.participant.online == false) return;

            //_inputCtx.clearRect(data.drawRect.x, data.drawRect.y, data.drawRect.width, data.drawRect.height);

            // the audio tile background is a setting of the group item (per scene), see GroupSceneItem.params
            _inputCtx.fillStyle = data.parentGroup && data.parentGroup.params ? data.parentGroup.params.audioLayoutBgColor : 'rgba(255, 255, 255, 0)';
            _inputCtx.fillRect(data.drawRect.x, data.drawRect.y, data.drawRect.width, data.drawRect.height);

            //drawAudioVisualization(data);

            var width, height;
            if(data.source.participant.avatar != null) {

                var avatar = data.source.participant.avatar.image;
                width = avatar.naturalWidth;
                height = avatar.naturalHeight;

                var scale = Math.min( (data.drawRect.width / 2) / width,  (data.drawRect.height / 2) / height);
                var scaledWidth = width * scale;
                var scaledHeight = height * scale;
                // get the top left position of the image
                var x = data.drawRect.x + (( data.drawRect.width / 2) - (width / 2) * scale);
                var y;

                y = data.drawRect.y + ((data.drawRect.height / 2) - (height / 2) * scale);

                var size = Math.min(scaledHeight, scaledWidth);
                var radius =  size / 2;

                drawSimpleCircleAudioVisualization(data, x, y, radius, scale, size);


                _inputCtx.save();


                _inputCtx.beginPath();
                _inputCtx.arc(x + (size / 2), y + (size / 2), radius, 0, Math.PI * 2 , false); //draw the circle
                _inputCtx.clip(); //call the clip method so the next render is clipped in last path
                //_inputCtx.strokeStyle = "blue";
                //_inputCtx.stroke();
                _inputCtx.closePath();

                _inputCtx.drawImage(avatar,
                    x, y,
                    width * scale, height * scale);
                _inputCtx.restore();
            }
        }

        /*
         * Participant overlay (name label + border).
         * Settings live on the WebRTCUser (shared by every scene that renders the WebRTC group); they are
         * drawn per scene item, right after the item itself, inside its drawRect. So the overlay follows
         * layout/scene animations, crossfades and z order, and looks the same in every scene.
         */
        const OVERLAY_ANIM_MS = 400;
        const OVERLAY_TARGET_PRIORITY = ['camera', 'audio', 'screen'];
        const _overlayFontCache = new Map();

        // the purpose of the item that carries this participant's overlay in this group:
        // camera if it is rendered, else audio (avatar), else screen. Active items win over exiting ones.
        function overlayTargetPurpose(groupSceneItem, participantId) {
            let best = null, bestRank = Infinity;
            for (const purpose of OVERLAY_TARGET_PRIORITY) {
                const item = groupSceneItem.items.get(participantId + ':' + purpose);
                if (!item) continue;
                const rank = (item.state === 'active' ? 0 : 10) + OVERLAY_TARGET_PRIORITY.indexOf(purpose);
                if (rank < bestRank) { best = purpose; bestRank = rank; }
            }
            return best;
        }

        // 0..1 visibility of an overlay part; toggledAt is when the flag last changed
        function overlayVisibility(shown, toggledAt, now) {
            const p = toggledAt ? Math.min(1, Math.max(0, (now - toggledAt) / OVERLAY_ANIM_MS)) : 1;
            const e = easeInOutCubic(p);
            return shown ? e : 1 - e;
        }

        // largest font size <= maxSize whose text fits maxWidth; cached (text width/height scale linearly with size)
        function fitFont(text, maxSize, maxWidth, weight, ctx = _inputCtx) {
            const prefix = weight ? weight + ' ' : '';
            const key = prefix + text + '|' + Math.round(maxSize) + '|' + Math.round(maxWidth);
            let info = _overlayFontCache.get(key);
            if (info) return info;
            ctx.save();
            ctx.font = prefix + maxSize + 'px Arial, sans-serif';
            const m = ctx.measureText(text);
            ctx.restore();
            const scale = m.width > maxWidth && m.width > 0 ? Math.max(0, maxWidth) / m.width : 1;
            const fontSize = Math.max(1, Math.floor(maxSize * scale));
            const k = fontSize / maxSize;
            info = {
                font: prefix + fontSize + 'px Arial, sans-serif',
                height: (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) * k
            };
            if (_overlayFontCache.size > 500) _overlayFontCache.clear();
            _overlayFontCache.set(key, info);
            return info;
        }

        // called by the render loop for every drawn webrtc scene item, with globalAlpha already = item opacity
        function drawParticipantOverlay(sceneItem, now) {
            const webrtcUser = sceneItem.source.webrtcUser;
            const group = sceneItem.parentGroup;
            if (!webrtcUser || !webrtcUser.params || !group || !group.items || !sceneItem.key) return;
            const params = webrtcUser.params;
            const style = group.source && group.source.overlayStyle ? group.source.overlayStyle : DEFAULT_OVERLAY_STYLE;
            const nameVis = overlayVisibility(params.showName, webrtcUser.nameToggledAt, now);
            const borderVis = overlayVisibility(params.showBorder, webrtcUser.borderToggledAt, now);
            if (nameVis <= 0 && borderVis <= 0) return;

            const participantId = participantIdFromKey(sceneItem.key);
            if (sceneItem.source.purpose !== overlayTargetPurpose(group, participantId)) return;

            const rect = sceneItem.drawRect;
            if (!rect || rect.width <= 0 || rect.height <= 0) return;

            // during a swap (camera -> avatar, ...) the old item is held opaque under this one:
            // keep the overlay at the held item's opacity so it does not blink out and fade back in
            let alpha = sceneItem.visual ? sceneItem.visual.opacity : 1;
            for (const purpose of OVERLAY_TARGET_PRIORITY) {
                const other = group.items.get(participantId + ':' + purpose);
                if (other && other !== sceneItem && other.replacedBy === sceneItem) alpha = Math.max(alpha, other.visual.opacity);
            }

            _inputCtx.save();
            _inputCtx.globalAlpha = alpha;
            _inputCtx.beginPath();
            _inputCtx.rect(rect.x, rect.y, rect.width, rect.height);
            _inputCtx.clip();

            if (borderVis > 0) drawParticipantBorder(rect, style, borderVis, alpha);
            if (nameVis > 0) drawParticipantNameLabel(rect, params, style, nameVis);

            _inputCtx.restore();
        }

        function drawParticipantBorder(rect, style, visibility, alpha) {
            if (rect.width < 40 || rect.height < 40) return;
            const whiteWidth = 6, colorWidth = 10;
            _inputCtx.globalAlpha = alpha * visibility;
            _inputCtx.lineWidth = whiteWidth;
            _inputCtx.strokeStyle = '#FFFFFF';
            _inputCtx.strokeRect(rect.x + whiteWidth / 2, rect.y + whiteWidth / 2, rect.width - whiteWidth, rect.height - whiteWidth);
            const inset = whiteWidth + colorWidth / 2;
            _inputCtx.lineWidth = colorWidth;
            _inputCtx.strokeStyle = style.bgColor;
            _inputCtx.strokeRect(rect.x + inset, rect.y + inset, rect.width - inset * 2, rect.height - inset * 2);
            _inputCtx.globalAlpha = alpha;
        }

        // label at the bottom of the rect: 20% of its height (max 100px), slides up when shown, down when hidden.
        // Text insets of the style are in label heights (presets keep the text clear of their accent shapes).
        function drawParticipantNameLabel(rect, params, style, visibility, ctx = _inputCtx) {
            const name = params.name ? String(params.name).toUpperCase() : '';
            const caption = params.caption ? String(params.caption) : '';
            if (!name && !caption) return;

            const labelHeight = Math.min(rect.height * 0.2, 100);
            const labelY = rect.y + rect.height - labelHeight * visibility;
            const paddingLeft = style.textInsetLeft != null ? labelHeight * style.textInsetLeft : 20;
            const paddingRight = style.textInsetRight != null ? labelHeight * style.textInsetRight : 20;
            const maxTextWidth = rect.width - paddingLeft - paddingRight;
            if (maxTextWidth <= 0) return;

            drawOverlayLabelBackground(ctx, rect.x, labelY, rect.width, labelHeight, style);

            const nameFont = fitFont(name, labelHeight * 0.4, maxTextWidth, style.nameBold ? 'bold' : '', ctx);
            const captionFont = caption ? fitFont(caption, labelHeight * 0.2, maxTextWidth, '', ctx) : null;
            const nameHeight = name ? nameFont.height : 0;

            if (style.textShadow !== false) {
                ctx.shadowBlur = 5;
                ctx.shadowOffsetX = 2;
                ctx.shadowOffsetY = 3;
                ctx.shadowColor = 'black';
            }
            ctx.fillStyle = style.fontColor;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            if (name) {
                ctx.font = nameFont.font;
                ctx.fillText(name, rect.x + paddingLeft, labelY + nameHeight + labelHeight * 0.05);
            }
            if (captionFont) {
                ctx.font = captionFont.font;
                ctx.fillText(caption, rect.x + paddingLeft, labelY + nameHeight + captionFont.height + labelHeight * 0.1);
            }
        }

        // a name label filling the canvas (label height = canvas height, max 100px): previews in the overlay style picker
        function renderOverlayPreview(canvas, style, texts = {}) {
            const ctx = canvas.getContext('2d');
            const h = Math.min(canvas.height, 100);
            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            drawParticipantNameLabel({ x: 0, y: canvas.height - h * 5, width: canvas.width, height: h * 5 }, { name: texts.name, caption: texts.caption }, style, 1, ctx);
            ctx.restore();
        }

        const DEFAULT_OVERLAY_STYLE = createOverlayStyle();
        const OVERLAY_RASTER_CACHE_SIZE = 24;
        const OVERLAY_RASTER_MAX_SIDE = 4096;

        // label background: the group's image (stretch / cover / sliced), else its solid color
        function drawOverlayLabelBackground(ctx, x, y, w, h, style) {
            const img = style.bgType === 'image' ? style.bgImage : null;
            if (!img || w < 1 || h < 1) {
                ctx.fillStyle = style.bgColor;
                ctx.fillRect(x, y, w, h);
                return;
            }
            const natW = img.naturalWidth, natH = img.naturalHeight;
            const fit = style.bgImageFit;

            if (fit === 'cover') {
                const raster = getOverlayImageRaster(style, Math.max(w / natW, h / natH));
                const k = Math.max(w / raster.width, h / raster.height);
                const sw = w / k, sh = h / k;
                ctx.drawImage(raster.src, (raster.width - sw) / 2, (raster.height - sh) / 2, sw, sh, x, y, w, h);
            } else if (fit === 'sliced' || fit === 'nineSlice') {
                // left/right ends keep their proportions (scaled to the label height, which is 20% of the tile height),
                // the middle stretches horizontally: lower-third designs keep their shapes on any tile width
                const scale = h / natH;
                const raster = getOverlayImageRaster(style, scale);
                let left = Math.max(0, Number(style.bgImageSlice) || 0);
                let right = style.bgImageSliceRight != null && style.bgImageSliceRight !== '' ? Math.max(0, Number(style.bgImageSliceRight) || 0) : left;
                if (left + right > natW - 1) {
                    const k = (natW - 1) / (left + right);
                    left *= k;
                    right *= k;
                }
                let dl = left * scale, dr = right * scale;
                if (dl + dr > w) {          // label narrower than both ends: squeeze them
                    const k = w / (dl + dr);
                    dl *= k;
                    dr *= k;
                }
                const pieces = left + right > 0 ? getSlicedPieces(raster, Math.round(left * raster.scale), Math.round(right * raster.scale)) : null;
                if (!pieces) {
                    ctx.drawImage(raster.src, 0, 0, raster.width, raster.height, x, y, w, h);
                    return;
                }
                // whole destination pixels: fractional piece boundaries leave visible seams
                const dx = [Math.round(x), Math.round(x + dl), Math.round(x + w - dr), Math.round(x + w)];
                const y0 = Math.round(y), y1 = Math.round(y + h);
                for (let i = 0; i < 3; i++) {
                    const dw = dx[i + 1] - dx[i];
                    if (!pieces[i] || dw <= 0 || y1 <= y0) continue;
                    ctx.drawImage(pieces[i], dx[i], y0, dw, y1 - y0);
                }
            } else {
                const raster = style.bgImageIsSvg ? getOverlayImageRaster(style, null, w, h) : getOverlayImageRaster(style, 1);
                ctx.drawImage(raster.src, 0, 0, raster.width, raster.height, x, y, w, h);
            }
        }

        /*
         * Left end, middle and right end of a sliced image, each in its own canvas (cached on the raster): scaling a
         * sub-rect of one image makes the browser sample pixels of the neighbouring piece (a colored line at the joins).
         */
        function getSlicedPieces(raster, left, right) {
            const key = left + '|' + right;
            if (!raster.sliced || raster.sliced.key !== key) {
                const sx = [0, left, raster.width - right, raster.width];
                const pieces = [];
                for (let i = 0; i < 3; i++) {
                    const pw = sx[i + 1] - sx[i];
                    if (pw <= 0) { pieces.push(null); continue; }
                    const piece = document.createElement('canvas');
                    piece.width = pw;
                    piece.height = raster.height;
                    piece.getContext('2d').drawImage(raster.src, sx[i], 0, pw, raster.height, 0, 0, pw, raster.height);
                    pieces.push(piece);
                }
                raster.sliced = { key: key, pieces: pieces };
            }
            return raster.sliced.pieces;
        }

        /*
         * Bitmap to draw a label background from.
         * Raster image: the image itself (scale 1). SVG: rasterized at the needed resolution, so that it is sharp at any
         * label size instead of being upscaled from its intrinsic size. With `scale`, the SVG keeps its aspect ratio
         * (scale is rounded up to 1/4 steps so the label animations do not rasterize on every frame); with w/h (stretch)
         * it is rasterized at that size. Rasterizations are cached on the style (cleared when the image changes).
         * @return {Object} { src, width, height, scale: raster pixels per image pixel }
         */
        function getOverlayImageRaster(style, scale, w, h) {
            const img = style.bgImage;
            const natW = img.naturalWidth, natH = img.naturalHeight;
            if (!style.bgImageIsSvg) {
                let original = style.rasterCache.get('original');
                if (!original) {
                    original = { src: img, width: natW, height: natH, scale: 1 };
                    style.rasterCache.set('original', original);
                }
                return original;
            }

            let rw, rh;
            if (scale != null) {
                scale = Math.ceil(scale * 4) / 4;
                rw = natW * scale;
                rh = natH * scale;
            } else {
                rw = w;
                rh = h;
            }
            const limit = Math.min(1, OVERLAY_RASTER_MAX_SIDE / Math.max(rw, rh));
            rw = Math.max(1, Math.round(rw * limit));
            rh = Math.max(1, Math.round(rh * limit));

            const key = rw + 'x' + rh;
            let raster = style.rasterCache.get(key);
            if (raster) {
                style.rasterCache.delete(key);      // keep recently used ones last (LRU order)
                style.rasterCache.set(key, raster);
                return raster;
            }
            const canvas = document.createElement('canvas');
            canvas.width = rw;
            canvas.height = rh;
            canvas.getContext('2d').drawImage(img, 0, 0, rw, rh);
            raster = { src: canvas, width: rw, height: rh, scale: rw / natW };
            style.rasterCache.set(key, raster);
            if (style.rasterCache.size > OVERLAY_RASTER_CACHE_SIZE) style.rasterCache.delete(style.rasterCache.keys().next().value);
            return raster;
        }

        /**
         * Style object of a preset for its preview (the preset's SVG loaded, not applied to any group).
         * @return {Promise} resolves with the style object
         */
        function loadOverlayPresetStyle(preset) {
            return new Promise(function (resolve, reject) {
                const img = new Image();
                img.onload = function () {
                    resolve(createOverlayStyle(Object.assign({ bgType: 'image', bgImage: img, bgImageIsSvg: true, bgImageUrl: img.src, bgImageName: preset.title, presetId: preset.id }, preset.style)));
                };
                img.onerror = function () { reject(new Error('Overlay preset ' + preset.id + ' could not be loaded')); };
                img.src = getOverlayPresetUrl(preset);
            });
        }

        // kept for API compatibility: the overlay is controlled by the shared WebRTCUser params
        function displayName(webrtcUser) {
            if (webrtcUser && webrtcUser.setParam) webrtcUser.setParam('showName', true);
        }
        function hideName(webrtcUser) {
            if (webrtcUser && webrtcUser.setParam) webrtcUser.setParam('showName', false);
        }
        function displayBorder(webrtcUser) {
            if (webrtcUser && webrtcUser.setParam) webrtcUser.setParam('showBorder', true);
        }
        function hideBorder(webrtcUser) {
            if (webrtcUser && webrtcUser.setParam) webrtcUser.setParam('showBorder', false);
        }

        function getAverage(freqData) {
            var average = 0;
            for(let i = 0; i < freqData.length; i++) {
                average += freqData[i]
            }
            average = average / freqData.length;
            return average;
        }

        function drawSimpleCircleAudioVisualization(data, x, y, radius, scale, size) {
            let audioVisualizationTools = data.source.participant.voiceMeterTools;
            if(!audioVisualizationTools || !audioVisualizationTools.simple) return;
            var analyser = audioVisualizationTools.simple.analyser;
            //log('data.participant', analyser == null, data.participant.localMediaControlsState.mic == false)

            if(analyser == null || data.source.participant.localMediaControlsState.mic == false) return;
            var bufferLength = analyser.frequencyBinCount;
            var dataArray = new Uint8Array(bufferLength);
            analyser.getByteFrequencyData(dataArray);
            var average = getAverage(dataArray);

            _inputCtx.save();
            _inputCtx.beginPath();
            _inputCtx.rect(data.drawRect.x, data.drawRect.y, data.drawRect.width, data.drawRect.height);
            _inputCtx.clip();
            //_inputCtx.stroke();

            var radius = radius + (radius / 100 * ((average / 255) * 100));
            //_inputCtx.fillStyle = "#505050";
            _inputCtx.fillStyle = "rgba(255, 255, 255, 0.4)";
            _inputCtx.beginPath();

            _inputCtx.arc(data.drawRect.x + (data.drawRect.width / 2), data.drawRect.y + (data.drawRect.height / 2), radius, 0, 2 * Math.PI);

            _inputCtx.fill();
            //var radius =  size / 2  + (bass * 0.25);

            _inputCtx.restore();
        }

        function drawCircleAudioVisualization(data, x, y, radius, scale, size) {
            var analyser = data.participant.soundMeter.analyser;
            if(analyser == null) return;
            var bufferLength = analyser.frequencyBinCount;
            var dataArray = new Uint8Array(bufferLength);
            analyser.getByteFrequencyData(dataArray);
            //just show bins with a value over the treshold
            var threshold = 0;
            // clear the current state
            //_inputCtx.clearRect(data.drawRect.x, data.drawRect.y, data.drawRect.width, data.drawRect.height);
            //the max count of bins for the visualization
            var maxBinCount = dataArray.length;

            _inputCtx.save();
            _inputCtx.beginPath();
            _inputCtx.rect(data.drawRect.x, data.drawRect.y, data.drawRect.width, data.drawRect.height);
            _inputCtx.clip();
            //_inputCtx.stroke();

            _inputCtx.globalCompositeOperation='source-over';

            //_inputCtx.scale(0.5, 0.5);
            _inputCtx.translate(x + radius, y + radius);
            _inputCtx.fillStyle = "#fff";

            var bass = Math.floor(dataArray[1]); //1Hz Frequenz
            var radius = (bass * 0.1 + radius);
            //var radius =  size / 2  + (bass * 0.25);

            //go over each bin
            var x = x;
            for ( let i = 0; i < maxBinCount; i++ ){

                var value = dataArray[i];
                var barHeight = value / 2;
                if(Math.floor(barHeight) == 0) barHeight = 1;
                /*var r = barHeight + (25 * (i/bufferLength));
                var g = 250 * (i/bufferLength);
                var b = 50;

                _inputCtx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";*/
                if (value >= threshold) {
                    _inputCtx.fillRect(0, -radius, 2, -barHeight);
                    _inputCtx.rotate(((180 / 128) * Math.PI / 180));
                }
            }

            /*for ( let i = 0; i < maxBinCount; i++ ){

                var value = dataArray[i];
                if (value >= threshold) {
                    _inputCtx.rotate(-(180 / 128) * Math.PI / 180);
                    _inputCtx.fillRect(0, radius, 2, value / 2);
                }
            }

            for ( let i = 0; i < maxBinCount; i++ ){

                var value = dataArray[i];
                if (value >= threshold) {
                    _inputCtx.rotate((180 / 128) * Math.PI / 180);
                    _inputCtx.fillRect(0, radius, 2, value / 2);
                }
            }*/


            _inputCtx.restore();
        }

        function drawAudioVisualization(data) {
            let audioVisualizationTools = data.participant.voiceMeterTools;
            if(!audioVisualizationTools || !audioVisualizationTools.simple) return;
            var analyser = audioVisualizationTools.simple.analyser;
            if(analyser == null || data.participant.localMediaControlsState.mic == false) return;

            var analyser = audioVisualization.analyser;
            var bufferLength = analyser.frequencyBinCount;
            var dataArray = new Uint8Array(bufferLength);
            analyser.getByteFrequencyData(dataArray);

            var WIDTH = data.rect.width;
            var HEIGHT = data.rect.height / 2;
            var barWidth = 2;
            var barsNum = Math.floor(data.rect.width / barWidth);
            var barHeight;

            //var x = data.rect.x;
            var y = data.rect.y + 36;
            var x = ((data.rect.x + data.rect.width - data.rect.x) / 2) - barWidth + data.rect.x;

            var lastRightX = x, lastLeftX = x, side = 'l';
            for (let i = 0; i < bufferLength; i++) {
                barHeight = dataArray[i] * 0.2;

                //var r = barHeight + (25 * (i/bufferLength));
                var r = '0';
                //var g = 250 * (i/bufferLength);
                var g = 250;
                var b = 50;

                _inputCtx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
                _inputCtx.fillRect(x, y - (barHeight / 2), barWidth, barHeight);

                if(side == 'l') {
                    lastLeftX = x;
                    side = 'r';

                    x = lastRightX + barWidth + 1;

                    if(x + barWidth >= data.rect.x + data.rect.width) break;
                } else if(side == 'r') {
                    lastRightX = x;
                    side = 'l';

                    x = lastLeftX - barWidth - 1;
                    if(x - barWidth <= data.rect.x) break;
                }


            }
        }

        function compositeVideosAndDraw() {
            log('compositeVideosAndDraw 0');
            log('compositeVideosAndDraw');
            if(_isActive) return;
            
            if (!document.body.contains(_canvas)) document.body.appendChild(_canvas);

            _isActive = true;
            audioComposer.mix();
            updateActiveWebRTCLayouts();

            //drawVideosOnCanvas();
            //audioTimerLoop(drawVideosOnCanvas, 1000 / 60)

            const updatePeriod = 1000 / _fps;
            let lastTickTime = null;
            let droppedFramesTotal = 0;
            let totalFrames = 0;

            /* setInterval(() => {
                console.log('droppedFramesTotal', droppedFramesTotal, droppedFramesTotal / totalFrames * 100)
            }, 1000); */


            if(!_canvasRenderInterval) {
                 log('compositeVideosAndDraw', tool.webrtcSignalingLib.state)
                _canvasRenderInterval = Q.Media.runWithSpecificFrameRate(function () {

                    const now = performance.now();

                    

                    const framesBefore = _renderStats.skipped;
                    drawVideosOnCanvas();
                    const drawMs = performance.now() - now;
                    _renderStats.ticks++;
                    if (_renderStats.skipped === framesBefore) {
                        _renderStats.frames++;
                        _renderStats.drawMs += drawMs;
                        if (drawMs > _renderStats.maxDrawMs) _renderStats.maxDrawMs = drawMs;
                    }

                    if (lastTickTime === null) {
                        lastTickTime = now;
                    } else {
                        const elapsed = now - lastTickTime;
                        const framesToProcess = Math.floor(elapsed / updatePeriod);

                        if (framesToProcess > 0) {
                            // Count dropped frames (everything beyond the first expected frame)
                            const dropped = Math.max(0, framesToProcess - 1);
                            droppedFramesTotal += dropped;
                            _renderStats.late += dropped;

                            lastTickTime += framesToProcess * updatePeriod;
                        }
                    }

                    totalFrames++;

                    if(tool.webrtcSignalingLib.state == 'disconnected' && _canvasRenderInterval != null) {
                        Q.Media.stopRunWithSpecificFrameRate(_canvasRenderInterval);
                        _canvasRenderInterval = null;
                    }
                }, _fps);
            }
            refreshEventListeners();
        }

        function refreshEventListeners() {
            var webrtcSignalingLib = tool.webrtcSignalingLib;
            var updateCanvas = Q.debounce(function (data, eventName) {
                log('updateCanvas: event', eventName);
                if (_isActive == true) {
                    updateActiveWebRTCLayouts();
                }
            }, 300)

            tool.eventDispatcher.on('beforeSwitchRoom', function (e) {
                refreshEventListeners();
            });
            webrtcSignalingLib.event.on('initNegotiationEnded', updateCanvas);
            webrtcSignalingLib.event.on('videoTrackLoaded', updateCanvas);
            webrtcSignalingLib.event.on('audioTrackLoaded', updateCanvas);
            webrtcSignalingLib.event.on('participantDisconnected', updateCanvas);
            webrtcSignalingLib.event.on('trackMuted', updateCanvas);
            webrtcSignalingLib.event.on('trackUnmuted', updateCanvas);
            webrtcSignalingLib.event.on('cameraDisabled', updateCanvas);
            webrtcSignalingLib.event.on('screenHidden', updateCanvas);
            webrtcSignalingLib.event.on('screenShown', updateCanvas);
            webrtcSignalingLib.event.on('audioMuted', updateCanvas);
            webrtcSignalingLib.event.on('audioUnmuted', updateCanvas);
            webrtcSignalingLib.event.on('filterApplied', updateCanvas);
            webrtcSignalingLib.event.on('filterRemoved', updateCanvas);
            webrtcSignalingLib.event.on('participantInfoUpdated', updateCanvas);
            //webrtcSignalingLib.event.on('screensharingStarted', switchToSideScreensharing);
            //webrtcSignalingLib.event.on('remoteScreensharingStarted', switchToSideScreensharing);
            //webrtcSignalingLib.event.on('screensharingStopped', switchBackFromSideScreensharing);
            //webrtcSignalingLib.event.on('remoteScreensharingStopped', switchBackFromSideScreensharing);

            _eventDispatcher.on('drawingStop', function () {
                webrtcSignalingLib.event.off('initNegotiationEnded', updateCanvas);
                webrtcSignalingLib.event.off('videoTrackLoaded', updateCanvas);
                webrtcSignalingLib.event.off('audioTrackLoaded', updateCanvas);
                webrtcSignalingLib.event.off('participantDisconnected', updateCanvas);
                webrtcSignalingLib.event.off('trackMuted', updateCanvas);
                webrtcSignalingLib.event.off('trackUnmuted', updateCanvas);
                webrtcSignalingLib.event.off('cameraDisabled', updateCanvas);
                webrtcSignalingLib.event.off('screenHidden', updateCanvas);
                webrtcSignalingLib.event.off('screenShown', updateCanvas);
                webrtcSignalingLib.event.off('audioMuted', updateCanvas);
                webrtcSignalingLib.event.off('audioUnmuted', updateCanvas);
                webrtcSignalingLib.event.off('filterApplied', updateCanvas);
                webrtcSignalingLib.event.off('filterRemoved', updateCanvas);
                webrtcSignalingLib.event.off('participantInfoUpdated', updateCanvas);
                //webrtcSignalingLib.event.off('screensharingStarted', switchToSideScreensharing);
                //webrtcSignalingLib.event.off('remoteScreensharingStarted', switchToSideScreensharing);
                //webrtcSignalingLib.event.off('screensharingStopped', switchBackFromSideScreensharing);
                //webrtcSignalingLib.event.off('remoteScreensharingStopped', switchBackFromSideScreensharing);
            });
        }

        function stop() {
            log('videoComposer: stop')

            _isActive = false;
            
            if(_canvasRenderInterval){
                Q.Media.stopRunWithSpecificFrameRate(_canvasRenderInterval);
                _canvasRenderInterval = null;
            }

            for(let s in _scenes) {
                let scene = _scenes[s];
                for(let i in scene.sources) {
                    if(scene.sources[i].sourceType == 'group' && scene.sources[i].groupType == 'webrtc') {
                        let webrtcGroup = scene.sources[i];
                        if(webrtcGroup.checkLoudestInterval) {
                            webrtcGroup.checkLoudestInterval.stop();
                        }
                    }
                }
            }

            _eventDispatcher.dispatch('drawingStop');
        }

        function isActive() {
            return _isActive;
        }

        /**
         * Cumulative render counters: ticks of render timer, frames drawn, frames skipped (previous frame still drawing),
         * late frames (timer fired too late, frames were not drawn in time), total and max draw time in ms
         * @method getRenderStats
         * @return {Object} {ticks, frames, skipped, late, drawMs, maxDrawMs (since previous call), targetFps, active}
         */
        function getRenderStats() {
            var result = Object.assign({}, _renderStats, { active: !!_isActive, width: _size && _size.width, height: _size && _size.height });
            _renderStats.maxDrawMs = 0;
            return result;
        }

        return {
            getRenderStats: getRenderStats,
            getWebrtcGroupIndex: getWebrtcGroupIndex,
            getWebrtcGroups: getWebrtcGroups,
            updateActiveWebRTCLayouts: updateActiveWebRTCLayouts,
            updateWebRTCLayout: updateWebRTCLayout,
            applyLayout: applyLayout,
            compositeVideosAndDraw: compositeVideosAndDraw,
            refreshEventListeners: refreshEventListeners,
            stop: stop,
            isActive: isActive,
            addSource: addSource,
            removeSource: removeSource,
            removeAdditionalSource: removeAdditionalSource,
            showSource: showSource,
            hideSource: hideSource,
            setWebrtcLayoutRect: setWebrtcLayoutRect,
            getWebrtcLayoutRect: getWebrtcLayoutRect,
            getCanvasSize: getCanvasSize,
            displayName: displayName,
            hideName: hideName,
            displayBorder: displayBorder,
            hideBorder: hideBorder,
            renderOverlayPreview: renderOverlayPreview,
            loadOverlayPresetStyle: loadOverlayPresetStyle,
            moveit: moveit
        }
    }());

    var audioComposer = (function(){
        var audioContext = null;
        var _dest = null;
        var _stopSilenceLoop = null;
        var _globalMicSource = null;

        var AudioSource = function () {
            this.active = true;
            this._name = null;
            this.parentGroup = null;
            this.sourceType = 'audio';
            this.scope = 'scene'; //global || scene
            this.sourceNode = null;
            this.setVolume = function (value) {
                if (!this.gainNode) return;
                this.gainNode.gain.value = value;
                if (this.eventDispatcher != null) this.eventDispatcher.dispatch('volumeChanged', value);
            };
            this.on = function (event, callback) {
                if (this.eventDispatcher != null) this.eventDispatcher.on(event, callback)
            };
            this.off = function (event, callback) {
                if (this.eventDispatcher != null) this.eventDispatcher.off(event, callback)
            };
            this.eventDispatcher = new EventSystem();
        }

        Object.defineProperties(AudioSource.prototype, {
            'name': {
                'set': function(val) {
                    this._name = val;
                    if(this.eventDispatcher != null) this.eventDispatcher.dispatch('nameChanged', val)
                },
                'get': function(val) {
                    return this._name;
                }
            }
        });

        var WebRTCAudioSource = function (participant) {
            let thisInstance = this;
            this.id = generateId();
            this.kind = null;
            this.participant = participant;
            this.name = participant.username;
            this.avatar = participant.avatar ? participant.avatar.image : null;
            this.track = null;
            this.mediaStream = null;
            this.mediaStreamTrack = null;
            this.htmlVideoEl = null;
            this.screenSharing = false;
            this.sourceType = 'webrtcaudio';
            this.gainNode = null;
            this.average = 0;
            this.averageHistory = new Array(500);
            this.detectSound = function () {
                let soundDetected = false;
                let webrtcSourceInstance = this;
                if(!webrtcSourceInstance.analyserNode) {
                    console.error('webrtcSourceInstance.analyserNode is undefined');
                    return;
                }

                webrtcSourceInstance.averageHistory.fill(undefined);
                Object.seal(webrtcSourceInstance.averageHistory);
                var bufferLength = webrtcSourceInstance.analyserNode.frequencyBinCount;
                var domainData = new Uint8Array(bufferLength);
                var currentHistoryIndex = 0;

                function detect() {
                    webrtcSourceInstance.analyserNode.getByteFrequencyData(domainData);

                    let average = getAverage(domainData);
                    webrtcSourceInstance.average = average;
                    webrtcSourceInstance.averageHistory[currentHistoryIndex] = average;
                    currentHistoryIndex = currentHistoryIndex == 500 ? 0 : currentHistoryIndex + 1;
                    if(webrtcSourceInstance.mediaStreamTrack.readyState == 'live' && tool.webrtcSignalingLib.state != 'disconnected') {
                        window.requestAnimationFrame(detect);
                    } 
                }

                window.requestAnimationFrame(detect);

                function getAverage(freqData) {
                    var average = 0;
                    for(let i = 0; i < freqData.length; i++) {
                        average += freqData[i]
                    } 
                    average = average / freqData.length;
                    return average;
                }

                
            }
            this.eventDispatcher = new EventSystem();
            //the listener removes itself when it fires for a source that was replaced or whose track ended
            let onParticipantInfoUpdated = function () {
                if(!_sources.has(thisInstance.id)) {
                    participant.eventDispatcher.off('participantInfoUpdated', onParticipantInfoUpdated);
                    return;
                }
                thisInstance.avatar = participant.avatar.image;
                //same as in the constructor: audio source's name is not lowercased
                if(!thisInstance.nameEditedByUser) thisInstance.name = participant.username ? participant.username : '';
            };
            participant.eventDispatcher.on('participantInfoUpdated', onParticipantInfoUpdated);
        }
        WebRTCAudioSource.prototype = new AudioSource();

        var AudioInputSource = function () {
            this.sourceType = 'audioInput';
            this.gainNode = null;
            this.analyserNode = null;
            this.streams = [];
            this.addStream = function (mediaStream) {
                if (audioContext == null) audioComposer.mix();
                log('AudioInputSource 1');
                if(this.gainNode == null && this.analyserNode == null) {
                    log('AudioInputSource 2');
                    this.gainNode = audioContext.createGain();;
                    this.analyserNode = audioContext.createAnalyser();
                    this.analyserNode.fftSize = 512;
                    this.gainNode.connect(this.analyserNode);
                    this.analyserNode.connect(_dest);
                }
                
                log('AudioInputSource 3', this.gainNode);
                log('AudioInputSource 3.1', this.analyserNode);

                const source = audioContext.createMediaStreamSource(mediaStream);
                source.connect(this.gainNode);

                var streamInfo = {
                    mediaStream: mediaStream,
                    sourceNode: source
                }
                this.streams.push(streamInfo);
                if (this.eventDispatcher != null) this.eventDispatcher.dispatch('streamAdded', streamInfo);
            };
            this.connect = function () {
                log('AudioInputSource connect');

                this.analyserNode.connect(_dest);
            };
            this.disconnect = function () {
                log('AudioInputSource disconnect');

                this.analyserNode.disconnect(_dest);
            };
        }
        AudioInputSource.prototype = new AudioSource();

        /*Object.defineProperties(AudioInputSource.prototype, {
            'mediaStream': {
                'set': function (val) {
                    
                },
                'get': function (val) {
                    return this._mediaStream;
                }
            }
        });*/

        function addGlobalAudioSource(newSource) {

            //if access to mic was granted
            if (newSource.mediaStream && audioContext == null) {
                audioComposer.mix();
            }

            var audioSource = new AudioInputSource();
            if (newSource.mediaStream) audioSource.addStream(newSource.mediaStream);
            audioSource.name = newSource.title;
            audioSource.scope = 'global';
            _globalAudioSources.splice(0, 0, audioSource);

            /*if (newSource.mediaStream) {
                const source = audioContext.createMediaStreamSource(audioSource.mediaStream);
                var gainNode = audioContext.createGain();
                source.connect(gainNode);
                //gainNode.connect(_dest);
                var analyserNode = audioContext.createAnalyser();
                analyserNode.fftSize = 512;
                gainNode.connect(analyserNode);
                analyserNode.connect(_dest);

                audioSource.sourceNode = source;
                audioSource.gainNode = gainNode;
                audioSource.analyserNode = analyserNode;
            }*/

            //_eventDispatcher.dispatch('sourceAdded', audioSource);
            return audioSource;
        }

        function addSource(newSource, scene) {
            log('addSource audio', newSource, newSource.participant, getOptions().liveStreaming)
            console.log('addSource audio')
            console.trace();
            var scene = scene || _activeScene;

            if (audioContext == null) {
                audioComposer.mix();
            }

            if(newSource.sourceType == 'webrtcaudio') {
                console.log('addSource webrtcaudio')
                //webrtc audio sources is not scene specific sources, they are like global audio sources;
                
                let track = newSource.track;

                let existing = null;
                for (let [id, source] of _sources) {
                    if (source.sourceType == 'webrtcaudio' && source.mediaStreamTrack.id == track.mediaStreamTrack.id) {
                        existing = true;
                        break;
                    }
                }

                if(existing) {
                    log('addSource audio: audioTracks: already connected', audioTracks.length)

                    //audio stream already connected to main canvas stream
                    return;
                }

                log('addSource audio: if1.1')
                var newAudio = new WebRTCAudioSource(track.participant);
                newAudio.track = track;
                newAudio.mediaStream = track.stream;//.clone();
                newAudio.mediaStreamTrack = track.mediaStreamTrack;
                newAudio.participant = track.participant;

                _sources.set(newAudio.id, newAudio)

                if(!track.participant.isLocal) {
                    log('addSource audio: webrtc', audioContext.state, audioContext)

                    if(this.gainNode == null && this.analyserNode == null) {
                        log('addSource audio: webrtc: gainNode, analyserNode');
                        newAudio.gainNode = audioContext.createGain();
                        newAudio.analyserNode = audioContext.createAnalyser();
                        newAudio.analyserNode.minDecibels = -45;
                        newAudio.analyserNode.fftSize = 1024;
                        newAudio.gainNode.connect(newAudio.analyserNode);
                        newAudio.analyserNode.connect(_dest);
                    }
                    log('addSource audio: webrtc: tracks', newAudio.mediaStream.getTracks().length)

                    var connectAudio = function () {
                        const source = audioContext.createMediaStreamSource(newAudio.mediaStream);
                        source.connect(newAudio.gainNode);
                        _webrtcAudioConnectedToDest[track.mediaStreamTrack.id] = newAudio;
                    }

                    connectAudio();

                    //newAudio.detectSound();
                    let soundCheck = function () {
                        var getAverage = function (array) {
                            return array.reduce((a, b) => a + b) / array.length
                        }
                        let history = newAudio.averageHistory;
                        log('webrtc audio status: participant', track.participant.username);
                        log('webrtc audio status: average', getAverage(history));
                        log('webrtc audio status: trackInfo', newAudio.mediaStreamTrack.muted, newAudio.mediaStreamTrack.enabled);

                        if(newAudio.mediaStreamTrack.readyState == 'live' && tool.webrtcSignalingLib.state != 'disconnected') {
                            setTimeout(soundCheck, 5000);
                        } 
                    }
                }
                scene.webrtcAudioSources.splice(0, 0, newAudio)
                return newAudio;
            }  else if(newSource.sourceType == 'audioInput') {
                // global source: placed on scenes by addSceneItem; routed to the stream only while
                // the scene on canvas has an unmuted SceneItem of it (syncScenePlayback)
                log('addSource audio: if2')

                var audioSource = new AudioInputSource();
                audioSource.id = generateId();
                audioSource.eventDispatcher = new EventSystem();
                if (newSource.mediaStreamInstance) audioSource.addStream(newSource.mediaStreamInstance);
                audioSource.routedToDest = audioSource.analyserNode != null; // addStream connects it to _dest
                audioSource.name = newSource.title;
                audioSource.scope = 'scene';
                _sources.set(audioSource.id, audioSource);
                return audioSource;
            } else if(newSource.sourceType == 'audio') {
                log('addSource audio: if3')
                var audio = document.createElement('audio');
                audio.muted = false;
                audio.loop = getOptions().liveStreaming && getOptions().liveStreaming.loopAudio ? getOptions().liveStreaming.loopAudio : true;
                audio.src = newSource.url;
                audio.addEventListener('error', function (e) {
                    Q.alert('Error while loading the file');
                });

                document.body.appendChild(audio);

                var audioSource = new AudioSource();
                audioSource.id = generateId();
                audioSource.audioInstance = audio;
                audioSource.name = newSource.title;
                audioSource.scope = 'scene';
                _sources.set(audioSource.id, audioSource);
                let sourceNode = audioContext.createMediaElementSource(audioSource.audioInstance);
                var gainNode = audioContext.createGain();
                sourceNode.connect(gainNode);
                //source.connect(_dest)
                var analyserNode = audioContext.createAnalyser();
                analyserNode.fftSize = 512;
                gainNode.connect(analyserNode);
                analyserNode.connect(_dest);

                audioSource.localOutput = !!(getOptions().liveStreaming && getOptions().liveStreaming.localOutput);
                if (audioSource.localOutput) analyserNode.connect(audioContext.destination);
                audioSource.sourceNode = sourceNode;
                audioSource.gainNode = gainNode;
                audioSource.analyserNode = analyserNode;
                audioSource.routedToDest = true;
                audioSource.audioInstance.play();

                return audioSource;
            } else if(newSource.sourceType == 'video') {
                log('addSource audio: if4')
                log('addSource audio type', newSource.sourceType)

                const source = newSource.sourceType == 'video' ? audioContext.createMediaElementSource(newSource.videoInstance) : audioContext.createMediaStreamSource(newSource.mediaStream);
                var gainNode = audioContext.createGain();
                source.connect(gainNode);
                var analyserNode = audioContext.createAnalyser();
                analyserNode.fftSize = 512;
                gainNode.connect(analyserNode);
                analyserNode.connect(_dest);
                newSource.localOutput = !!(getOptions().liveStreaming && getOptions().liveStreaming.localOutput);
                if (newSource.localOutput) {
                    analyserNode.connect(audioContext.destination);
                }
                newSource.audioSourceNode = source;
                newSource.gainNode = gainNode;
                newSource.analyserNode = analyserNode;
                newSource.routedToDest = true;

                return newSource;
            }

        }

        /**
         * Connect/disconnect a global (non-WebRTC) audio source to the livestream mix (and to the local
         * speakers when it was created with localOutput). Idempotent: the routed state is kept on the source,
         * because AudioNode.disconnect(node) throws when the nodes are not connected.
         */
        function setSourceRouted(source, routed) {
            if (!source.analyserNode || _dest == null) return;
            if (routed && !source.routedToDest) {
                source.analyserNode.connect(_dest);
                if (source.localOutput) source.analyserNode.connect(audioContext.destination);
                source.routedToDest = true;
            } else if (!routed && source.routedToDest) {
                try { source.analyserNode.disconnect(_dest); } catch (e) {}
                if (source.localOutput) {
                    try { source.analyserNode.disconnect(audioContext.destination); } catch (e) {}
                }
                source.routedToDest = false;
            }
        }

        // "play locally" of a global audio source; takes effect while the source is routed (on the scene on canvas)
        function setSourceLocalOutput(source, localOutput) {
            localOutput = !!localOutput;
            if (!source.analyserNode || source.localOutput === localOutput) {
                source.localOutput = localOutput;
                return;
            }
            source.localOutput = localOutput;
            if (!source.routedToDest) return;
            if (localOutput) {
                source.analyserNode.connect(audioContext.destination);
            } else {
                try { source.analyserNode.disconnect(audioContext.destination); } catch (e) {}
            }
        }

        // releases the audio side of a global source that is no longer on any scene (see disposeSource)
        function removeSource(source) {
            setSourceRouted(source, false);

            if(source.mediaStream != null) {
                let tracks = source.mediaStream.getTracks();
                for(let t in tracks) {
                    tracks[t].stop();
                }
            }

            if(source.sourceType == 'audioInput' && source.streams.length != 0) {
                for (let i in source.streams) {
                    let tracks = source.streams[i].mediaStream.getTracks();
                    for (let t in tracks) {
                        tracks[t].stop();
                    }
                }
            }
            if(source.audioInstance != null) {
                source.audioInstance.pause();
                if (source.audioInstance.parentNode) source.audioInstance.parentNode.removeChild(source.audioInstance);
            }
        }

        function muteSource(source, localOutput) {
            log('muteSource', source, localOutput);
            //source.mediaStreamTrack.enabled = false;
            if(source.sourceType == 'webrtcaudio' && source.participant.isLocal) {
               
            } else if(source.sourceType == 'webrtcaudio' && !source.participant.isLocal) {
                if(source.mediaStreamTrack.enabled == true) {
                    log('muteSource webrtc', source);
                    source.mediaStreamTrack.enabled = false;
                }
            } else if(source.sourceType == 'audio' || source.sourceType == 'audioInput' || source.sourceType == 'video') {
                log('muteSource: audio || video', source, localOutput);

                source.analyserNode.disconnect(_dest);
                if(localOutput) muteSourceLocally(source);
            }
        }

        function muteSourceLocally(source) {
            if(source.sourceType == 'webrtcaudio') {

            } else if (source.sourceType == 'audio' || source.sourceType == 'video') {
                if (source.analyserNode) source.analyserNode.disconnect(audioContext.destination);
            }
        }

        function unmuteSource(source, localOutput) {
            //source.mediaStreamTrack.enabled = true;
            if(source.sourceType == 'webrtcaudio') {
                if(source.mediaStreamTrack.enabled == false) {
                    log('unmuteSource unmute webrtc', source);
                    source.mediaStreamTrack.enabled = true;
                }
            } else if(source.sourceType == 'audio' || source.sourceType == 'audioInput' || source.sourceType == 'video') {
                source.analyserNode.connect(_dest);
                if(localOutput) unmuteSourceLocally(source);
            }
        }

        function unmuteSourceLocally(source) {
            if(source.sourceType == 'webrtcaudio') {

            } if (source.sourceType == 'audio') {
                source.analyserNode.connect(audioContext.destination);
            } else if (source.sourceType == 'video') {
                source.analyserNode.connect(audioContext.destination);
            }
        }

        function audioSilenceLoop(frequency) {

            var freq = frequency / 1000;      // AudioContext time parameters are in seconds
            // Chrome needs our oscillator node to be attached to the destination
            // So we create a silent Gain Node
            var silence = audioContext.createGain();
            silence.gain.value = 0;
            silence.connect(_dest);

            onOSCend();

            var stopped = false;       // A flag to know when we'll stop the loop
            function onOSCend() {
                var osc = audioContext.createOscillator();
                osc.onended = onOSCend; // so we can loop
                osc.connect(silence);
                osc.start(0); // start it now
                osc.stop(audioContext.currentTime + freq); // stop it next frame
                //callback(audioContext.currentTime); // one frame is done
                if (stopped) {  // user broke the loop
                    osc.onended = function () {
                        //audioContext.close(); // clear the audioContext
                        return;
                    };
                }
            };
            // return a function to stop our loop
            return function () {
                stopped = true;
            };
        }

        function checkAndUpdateUsersAudio(participant) {
            let audioTracks = participant.audioTracks();

            if (audioTracks.length == 0) {
                return;
            }

            function addTrack(track) {
                let existing = false;
                for (let [id, source] of _sources) {
                    if (source.sourceType == 'webrtcaudio' && source.mediaStreamTrack.id == track.mediaStreamTrack.id) {
                        existing = true;
                        break;
                    }
                }
                if (existing) {
                    return
                }

                console.log('checkAndUpdateUsersAudio addTrack', track)
                addSource({
                    sourceType: 'webrtcaudio',
                    track: track
                });
            }

            for (let r in audioTracks) {
                addTrack(audioTracks[r]);
            }
        }

        function mix(recreate) {
            log('audioComposer: mix', audioContext?.state);
            if (audioContext == null || recreate) {
                log('audioComposer: create AudioContext');
                audioContext = Q.Media.WebRTC.audioContext = new AudioContext({
                    //sampleRate: 44100, //commented because of Firefox error: "DOMException: AudioContext.createMediaStreamSource: Connecting AudioNodes from AudioContexts with different sample-rate is currently not supported"
                    latencyHint: 'interactive'
                });
            }
            if (_dest == null || recreate) {
                log('audioComposer: createMediaStreamDestination');
                _dest = audioContext.createMediaStreamDestination();
            }

            //if(_stopSilenceLoop) _stopSilenceLoop();
            if(_stopSilenceLoop == null) {
                _stopSilenceLoop = audioSilenceLoop(1000 / 60);
            }

            /*if(_canvasMediStream) {
                log('audioComposer: addTrack');

                _canvasMediStream.addTrack(_dest.stream.getTracks()[0]);
            }*/

            if(recreate) return;
            function declareOrRefreshEventHandlers() {
                var webrtcSignalingLib = tool.webrtcSignalingLib;

                function updateAudioSources(e, eventName) {
                    let participant = eventName == 'audioTrackLoaded' || eventName == 'trackAdded' || 'trackUnmuted' ? e.participant : e;

                    if(!participant) {
                        return;
                    }

                    checkAndUpdateUsersAudio(participant);
                }

                tool.eventDispatcher.on('beforeSwitchRoom', declareOrRefreshEventHandlers);

                webrtcSignalingLib.event.on('audioTrackLoaded', updateAudioSources);
                webrtcSignalingLib.event.on('audioMuted', updateAudioSources);
                webrtcSignalingLib.event.on('trackUnmuted', updateAudioSources);
                webrtcSignalingLib.event.on('audioUnmuted', updateAudioSources);
                webrtcSignalingLib.event.on('trackAdded', updateAudioSources);

                _eventDispatcher.on('drawingStop', function () {
                    tool.eventDispatcher.off('beforeSwitchRoom', declareOrRefreshEventHandlers);
                    webrtcSignalingLib.event.off('audioTrackLoaded', updateAudioSources);
                    webrtcSignalingLib.event.off('audioMuted', updateAudioSources);
                    webrtcSignalingLib.event.off('trackUnmuted', updateAudioSources);
                    webrtcSignalingLib.event.off('audioUnmuted', updateAudioSources);
                    webrtcSignalingLib.event.off('trackAdded', updateAudioSources);
                });

                if(getOptions().liveStreaming && getOptions().liveStreaming.sounds) {
                    webrtcSignalingLib.event.on('participantConnected', function (e) {
                        if (_canvasMediStream == null || _dest == null) return;

                        var connectedAudio = new Audio(getOptions().sounds.participantConnected)
                        var audioSource = audioContext.createMediaElementSource(connectedAudio);
                        audioSource.connect(_dest);
                        connectedAudio.play();
                        //audioSource.disconnect(_dest);
                    })

                    webrtcSignalingLib.event.on('participantDisconnected', function (e) {
                        if (_canvasMediStream == null || _dest == null) return;
                        var disconnectedAudio = new Audio(getOptions().sounds.participantDisconnected)
                        var audioSource = audioContext
                            .createMediaElementSource(disconnectedAudio);
                        audioSource.connect(_dest);
                        disconnectedAudio.play();
                        //audioSource.disconnect(_dest);
                    })
                }
            }
            
            function addMeAsGlobalAudioSource() {
                if(_globalMicSource) return;

                var webrtcSignalingLib = tool.webrtcSignalingLib;

                _globalMicSource = addGlobalAudioSource({
                    title: 'Microphone'
                });


                let localAudioTracks = webrtcSignalingLib.localParticipant().audioTracks(true);

                if (localAudioTracks[0] != null && localAudioTracks[0].stream != null) {
                    log('localAudioTracks[0].stream', localAudioTracks[0].stream)
                    _globalMicSource.addStream(localAudioTracks[0].stream);
                }

                //if mic was disabled/enabled, it will mute/unmute me in livestream
                function declareOrRefreshEventHandlers() {
                    var webrtcSignalingLib = tool.webrtcSignalingLib;
                    tool.eventDispatcher.on('beforeSwitchRoom', onBeforeSwitchRoom);
                    webrtcSignalingLib.event.on('trackAdded', onTrackAdded);
                    webrtcSignalingLib.event.on('trackUnmuted', onTrackUnmuted);
                    webrtcSignalingLib.event.on('micEnabled', onMicEnabled);
                    webrtcSignalingLib.event.on('micDisabled', onMicDisabled);

                    _eventDispatcher.on('drawingStop', function () {
                        tool.eventDispatcher.off('beforeSwitchRoom', onBeforeSwitchRoom);
                        webrtcSignalingLib.event.off('trackAdded', onTrackAdded);
                        webrtcSignalingLib.event.off('trackUnmuted', onTrackUnmuted);
                        webrtcSignalingLib.event.off('micEnabled', onMicEnabled);
                        webrtcSignalingLib.event.off('micDisabled', onMicDisabled);
                    });

                    function onBeforeSwitchRoom() {
                        declareOrRefreshEventHandlers();
                    }

                    function onTrackAdded(e) {
                        if (!e.participant.isLocal || e.track.kind != 'audio') return;
                        _globalMicSource.addStream(e.track.stream);
                    }

                    function onTrackUnmuted(e) {
                        if (!e.participant.isLocal || e.track.kind != 'audio' || !e.track.stream) return;
                        _globalMicSource.addStream(e.track.stream);
                    }

                    function onMicEnabled() {
                        _globalMicSource.connect();
                    }
                    
                    function onMicDisabled() {
                        _globalMicSource.disconnect();
                    }
                }

                declareOrRefreshEventHandlers();
                
            }

            declareOrRefreshEventHandlers();
            addMeAsGlobalAudioSource();

        }

        function stop() {
            if(_stopSilenceLoop) {
                _stopSilenceLoop();
                _stopSilenceLoop = null;
            }
            
            if(_globalMicSource) {
                _globalMicSource = null;
            }
            
            for (let s in _activeScene.audioSources) {
                if(_activeScene.audioSources[s].mediaStreamTrack) {
                    _activeScene.audioSources[s].mediaStreamTrack.stop();
                }
            }
            if(_dest != null) _dest.disconnect();
            _dest = null;
        }

        function suspend() {
            if(_dest != null) {
                _dest.disconnect();
                _dest = null;
            }
            if(audioContext != null) {
                audioContext.close();
                audioContext = null;
            }
        }

        return {
            mix: mix,
            stop: stop,
            suspend: suspend,
            getDestination: function () {
                return _dest;
            },
            getComposedAudio: function () {
                mix();
                if (_dest && _dest.stream.getTracks().length != 0) {
                    return _dest.stream.getTracks()[0]
                }
            },
            getContext: function () {
                return audioContext;
            },
            checkAndUpdateUsersAudio: checkAndUpdateUsersAudio,
            addGlobalAudioSource: addGlobalAudioSource,
            addSource: addSource,
            removeSource: removeSource,
            setSourceRouted: setSourceRouted,
            setSourceLocalOutput: setSourceLocalOutput,
            muteSource: muteSource,
            unmuteSource: unmuteSource,
            muteSourceLocally: muteSourceLocally,
            unmuteSourceLocally: unmuteSourceLocally
        }
    }());

    const VISUAL_SOURCE_TYPES = ['image', 'video', 'videoInput'];
    const OVERLAY_SOURCE_TYPES = ['imageOverlay', 'reactions']; // descriptions of sources added to the overlay layer
    const AUDIO_SOURCE_TYPES = ['audio', 'audioInput'];

    /**
     * Put a source on a scene.
     * newSource is either an existing Source (GroupSource, WebRTCStreamSource, or any source already in
     * _sources: adds another SceneItem of it, e.g. the same image on a second scene), or a description
     * ({sourceType, title, url | imageInstance | mediaStreamInstance, ...}) of a new source: the source is
     * created once, registered in the global _sources, and a SceneItem of it is added to the scene.
     * @param {object} [options] { scene, rect: {x, y, width, height}, onPlay, onError (video play() result) }
     */
    async function addSceneItem(newSource, options = {}) {
        let scene = options.scene || _activeScene;

        let relatedSource;
        if (newSource instanceof GroupSource || newSource instanceof WebRTCStreamSource || isRegisteredSource(newSource)) {
            relatedSource = newSource;
        } else if (newSource.sourceType == 'webrtcGroup' || VISUAL_SOURCE_TYPES.indexOf(newSource.sourceType) != -1 || OVERLAY_SOURCE_TYPES.indexOf(newSource.sourceType) != -1) {
            relatedSource = await videoComposer.addSource(newSource, options.onPlay, options.onError);
        } else if (AUDIO_SOURCE_TYPES.indexOf(newSource.sourceType) != -1) {
            relatedSource = await audioComposer.addSource(newSource);
        }
        if (!relatedSource) return null;

        // overlay layer: watermarks (imageOverlay) and reactions, or any visual source added with layer: 'overlay'
        let isOverlay = options.layer === 'overlay' || OVERLAY_SOURCE_TYPES.indexOf(newSource.sourceType) != -1 || relatedSource.sourceType == 'reactions';

        let sceneItem;
        if (isOverlay) {
            sceneItem = addOverlayItem();
        } else if (relatedSource.sourceType == 'webrtc') {
            // participant tiles: created by the group's layout (createItem), which puts them in the group, not the scene
            sceneItem = new SceneItem(relatedSource);
        } else if (relatedSource instanceof GroupSource) {
            sceneItem = await addGroup();
        } else if (VISUAL_SOURCE_TYPES.indexOf(relatedSource.sourceType) != -1) {
            sceneItem = addVisualItem();
        } else if (AUDIO_SOURCE_TYPES.indexOf(relatedSource.sourceType) != -1) {
            sceneItem = addAudioItem();
            scene.eventDispatcher.dispatch('audioSourceAdded', { source: relatedSource, sceneItem: sceneItem });
        }

        if (sceneItem && sceneItem.scene) syncScenePlayback();
        _eventDispatcher.dispatch('sceneItemAdded', { sceneItem: sceneItem });

        return sceneItem;

        function addVisualItem() {
            let item = new SceneItem(relatedSource);
            item.scene = scene;
            item.rect = createSceneItemRect(item);
            if (options.rect) {
                item.updateRect(options.rect.width, options.rect.height, options.rect.x, options.rect.y);
            } else {
                fitSceneItemToCanvas(item);
                // video size is known only after its metadata is loaded
                let video = relatedSource.videoInstance;
                if (item.rect._x == null && video) {
                    video.addEventListener('loadedmetadata', function () { fitSceneItemToCanvas(item); }, { once: true });
                }
            }
            scene.sceneItems.splice(0, 0, item); // index 0 = drawn on top
            scene.eventDispatcher.dispatch('sourceAdded', item);
            return item;
        }

        function addOverlayItem() {
            let item = new SceneItem(relatedSource);
            item.layer = 'overlay';
            item.scene = scene;
            item.rect = createSceneItemRect(item);
            let rect = options.rect || defaultOverlayRect(relatedSource, newSource.position);
            if (rect) {
                item.updateRect(rect.width, rect.height, rect.x, rect.y);
            } else {
                fitSceneItemToCanvas(item);
            }
            scene.overlayItems.splice(0, 0, item); // index 0 = drawn on top
            scene.eventDispatcher.dispatch('sourceAdded', item);
            return item;
        }

        function addAudioItem() {
            let item = new SceneItem(relatedSource);
            item.scene = scene;
            item.active = true; // audio SceneItem: active = unmuted in this scene
            scene.sceneItems.splice(0, 0, item);
            scene.eventDispatcher.dispatch('sourceAdded', item);
            return item;
        }

        function addGroup() {
            return new Promise(async function (resolve, reject) {
                log('addSource: add webrtcGroup')
                var webrtcGroupItem = new GroupSceneItem(relatedSource, scene.id, tool)
                webrtcGroupItem.scene = scene;
                webrtcGroupItem.source = relatedSource;
                webrtcGroupItem.groupType = 'webrtc';
                webrtcGroupItem.layoutManager = new LayoutManager(webrtcGroupItem);
                
                scene.sceneItems.splice(0, 0, webrtcGroupItem);
                scene.eventDispatcher.dispatch('sourceAdded', webrtcGroupItem);
                videoComposer.updateWebRTCLayout(relatedSource);
                resolve(webrtcGroupItem);
            });
        }
    }

    /**
     * The one ReactionsSource of the composer: every scene shows it through its own overlay SceneItem.
     * It is (re)registered in _sources when needed (removing its last SceneItem releases it).
     */
    function getReactionsSource() {
        if (!_reactionsSource) _reactionsSource = new ReactionsSource(tool);
        if (!isRegisteredSource(_reactionsSource)) _sources.set(_reactionsSource.id, _reactionsSource);
        return _reactionsSource;
    }

    // default rect of a new overlay SceneItem: reactions fly up in the bottom-center half; a watermark is fitted
    // into 100x100 at `position` ('right-bottom', 'left-top', 'center-top', ...; default 'left-top')
    function defaultOverlayRect(source, position) {
        if (source.sourceType == 'reactions') {
            return { x: _size.width * 0.25, y: _size.height / 2, width: _size.width / 2, height: _size.height / 2 };
        }
        let size = sourceMediaSize(source);
        if (!size) return null;
        let ratio = Math.min(100 / size.width, 100 / size.height);
        let w = size.width * ratio, h = size.height * ratio, margin = 20;
        let pos = position || 'left-top';
        let x = pos.indexOf('right') == 0 ? _size.width - w - margin : (pos.indexOf('center') == 0 ? (_size.width - w) / 2 : margin);
        let y = pos.indexOf('bottom') != -1 ? _size.height - h - margin : margin;
        return { x: x, y: y, width: w, height: h };
    }

    function isRegisteredSource(source) {
        return source != null && source.id != null && _sources.get(source.id) === source;
    }

    // native size of what a visual source shows, or null while it is not known yet (video metadata not loaded)
    function sourceMediaSize(source) {
        if (source.imageInstance) {
            let w = source.imageInstance.naturalWidth || source.imageInstance.width, h = source.imageInstance.naturalHeight || source.imageInstance.height;
            return w && h ? { width: w, height: h } : null;
        }
        if (source.videoInstance) {
            let w = source.videoInstance.videoWidth, h = source.videoInstance.videoHeight;
            return w && h ? { width: w, height: h } : null;
        }
        return null;
    }

    // default placement of a new visual SceneItem: cover the canvas, centered (as sources were placed before)
    function fitSceneItemToCanvas(sceneItem) {
        if (sceneItem.rect._x != null) return true;
        let size = sourceMediaSize(sceneItem.source);
        if (!size) return false;
        let scale = Math.max(_size.width / size.width, _size.height / size.height);
        sceneItem.updateRect(size.width * scale, size.height * scale,
            (_size.width / 2) - (size.width / 2) * scale, (_size.height / 2) - (size.height / 2) * scale);
        return true;
    }

    function findSceneItems(source) {
        let items = [];
        for (let s in _scenes) {
            for (let item of _scenes[s].sceneItems.concat(_scenes[s].overlayItems)) {
                if (item.source === source) items.push(item);
            }
        }
        return items;
    }

    // the scene array a SceneItem lives in: the overlay layer (watermarks, reactions) or the regular items
    function sceneItemsArray(sceneItem) {
        return sceneItem.layer === 'overlay' ? sceneItem.scene.overlayItems : sceneItem.scene.sceneItems;
    }

    /**
     * Remove a SceneItem from its scene. A global source (image, video, camera, audio) that is left on no
     * scene is released (media stopped, removed from _sources). The WebRTC GroupSource is kept: it is shared
     * and reused when a group is added again (tool.webrtcGroupSource).
     */
    function removeSceneItem(sceneItem) {
        if (!sceneItem || !sceneItem.scene) return;
        let scene = sceneItem.scene;
        let items = sceneItemsArray(sceneItem);
        let index = items.indexOf(sceneItem);
        if (index == -1) return;
        items.splice(index, 1);

        let source = sceneItem.source;
        if (source instanceof GroupSource) {
            source.linkedSceneItems.delete(sceneItem);
        } else if (findSceneItems(source).length == 0) {
            disposeSource(source);
        }

        scene.eventDispatcher.dispatch('sourceRemoved', sceneItem);
        _eventDispatcher.dispatch('sceneItemRemoved', { sceneItem: sceneItem });
        syncScenePlayback();
    }

    function disposeSource(source) {
        if (VISUAL_SOURCE_TYPES.indexOf(source.sourceType) != -1) {
            let video = source.videoInstance;
            if (video) {
                video.pause();
                if (video.parentNode) video.parentNode.removeChild(video);
            }
            if (source.mediaStream) {
                source.mediaStream.getTracks().forEach(function (track) { track.stop(); });
            }
        }
        if (source.analyserNode || AUDIO_SOURCE_TYPES.indexOf(source.sourceType) != -1) {
            audioComposer.removeSource(source); // disconnects from the mix, stops mic tracks / pauses audio
        }
        _sources.delete(source.id);
    }

    /**
     * Move a SceneItem one place up (forward = toward index 0 = drawn on top) or down in its scene.
     * The order of scene.sceneItems is the drawing order and the order of the editor's sources list.
     */
    function moveSceneItem(sceneItem, step) {
        let scene = sceneItem && sceneItem.scene;
        if (!scene) return;
        let items = sceneItemsArray(sceneItem);
        let from = items.indexOf(sceneItem);
        let to = from + step;
        if (from == -1 || to < 0 || to >= items.length) return;
        items.splice(to, 0, items.splice(from, 1)[0]);
        scene.eventDispatcher.dispatch('sourceMoved', sceneItem);
    }

    function moveSceneItemForward(sceneItem) {
        moveSceneItem(sceneItem, -1);
    }

    function moveSceneItemBackward(sceneItem) {
        moveSceneItem(sceneItem, 1);
    }

    // visibility of a visual SceneItem in its own scene (other scenes' items of the same source are not affected)
    function showSceneItem(sceneItem) {
        sceneItem.active = true;
        if (sceneItem.scene) {
            sceneItem.scene.updateVisualSourcesOrdering();
            sceneItem.scene.eventDispatcher.dispatch('sourceShowed', sceneItem);
        }
    }

    function hideSceneItem(sceneItem) {
        sceneItem.active = false;
        if (sceneItem.scene) sceneItem.scene.eventDispatcher.dispatch('sourceHidden', sceneItem);
    }

    // audio of an audio SceneItem in its own scene: active = unmuted
    function muteSceneItem(sceneItem) {
        sceneItem.active = false;
        syncScenePlayback();
    }

    function unmuteSceneItem(sceneItem) {
        sceneItem.active = true;
        syncScenePlayback();
    }

    /**
     * Global sources play only while the scene on canvas has them: media files of other scenes are paused
     * and rewound, and audio is routed to the stream only from SceneItems of the active scene
     * (audio items: unless muted). A source that is on both the old and the new scene keeps playing.
     */
    function syncScenePlayback() {
        let itemsOnCanvas = new Map();
        for (let i in _activeScene.sceneItems) {
            let item = _activeScene.sceneItems[i];
            if (item.source) itemsOnCanvas.set(item.source, item);
        }

        for (let [id, source] of _sources) {
            let isVisual = VISUAL_SOURCE_TYPES.indexOf(source.sourceType) != -1;
            let isAudio = AUDIO_SOURCE_TYPES.indexOf(source.sourceType) != -1;
            if (!isVisual && !isAudio) continue;

            let item = itemsOnCanvas.get(source);
            let media = source.sourceType == 'video' ? source.videoInstance : (source.sourceType == 'audio' ? source.audioInstance : null);
            if (media) {
                if (item && media.paused) {
                    let playPromise = media.play();
                    if (playPromise) playPromise.catch(function (e) { log('syncScenePlayback: play failed', e); });
                } else if (!item && (!media.paused || media.currentTime != 0)) {
                    media.pause();
                    media.currentTime = 0;
                }
            }
            if (source.analyserNode) {
                audioComposer.setSourceRouted(source, !!item && (isVisual || item.active !== false));
            }
        }
    }

    function getSources() {
        return _sources;
    }

    function addDataListener(callbackFunction) {
        _dataListeners.push(callbackFunction);
    }

    function removeDataListener(callbackFunction) {
        var index = _dataListeners.indexOf(callbackFunction);

        if (index > -1) {
            _dataListeners.splice(index, 1);
        }
    }

    function trigerDataListeners(blob) {
        for(let i in _dataListeners) {
            _dataListeners[i](blob);
        }
    }

    function captureStream() {
        log('captureStream', _canvasMediStream, _fps);

        if(!videoComposer.isActive()) {
            log('captureStream : compositeVideosAndDraw');

            videoComposer.compositeVideosAndDraw();
        }
        
        _canvasMediStream = _canvas.captureStream(_fps); // 30 FPS
        
        var vTrack = _canvasMediStream.getVideoTracks()[0];

        vTrack.addEventListener('mute', function(e){
            _videoTrackIsMuted = true;
            log('captureStream: TRACK MUTED');
        });
        vTrack.addEventListener('unmute', function(e){
            _videoTrackIsMuted = false;
            log('captureStream: TRACK UNMUTED');
        });
        audioComposer.mix();
        function addAudioTrack() {                            
            let destinationNode = audioComposer.getDestination();
            log('destinationNode', destinationNode, destinationNode.stream.getTracks())
            if (destinationNode && destinationNode.stream.getTracks().length != 0) {
                log('captureStream addAudioTrack', destinationNode.stream);
                _canvasMediStream.addTrack(destinationNode.stream.getTracks()[0]);
            }
        }
        addAudioTrack();
        /*let destinationNode = audioComposer.getDestination();
        if(destinationNode && destinationNode.stream.getTracks().length != 0) {
            log('captureStream addAudioTrack');
            _canvasMediStream.addTrack(destinationNode.stream.getTracks()[0]);
        }*/


        _composerIsActive = true;

        return _canvasMediStream;
    }

    function getMediaStream() {
        if(!_canvasMediStream) {
            captureStream();
        }
        return _canvasMediStream;
    }

    function getSupportedStreamingCodec() {
        var localInfo = tool.webrtcSignalingLib.getLocalInfo();
        var codecs = false;

        if (localInfo.browserName && localInfo.browserName.toLowerCase() == 'safari') {
            if (MediaRecorder.isTypeSupported('video/mp4;codecs=h264') || MediaRecorder.isTypeSupported('video/mp4;codecs:h264')) {
                codecs = MediaRecorder.isTypeSupported('video/mp4;codecs=h264') ? 'video/mp4;codecs=h264' : 'video/mp4;codecs:h264';
            }
        } else {
            if (MediaRecorder.isTypeSupported('video/webm;codecs=h264')) {
                codecs = 'video/webm;codecs=h264';
            } else if (MediaRecorder.isTypeSupported('video/mp4;codecs=h264')) {
                codecs = 'video/mp4;codecs=h264';
            } /*  else if (Q.info.isMobile && Q.info.isAndroid()) {
                codecs = 'video/webm;codecs=vp8';
            } */
        }

        return codecs;
    }

    function createRecorder(ondataavailable, options) {
        log('createRecorder START');

        if(_canvasMediStream == null) {
            log('createRecorder captureStream');
            captureStream();
        }

        log('createRecorder if1 else', _canvasMediStream);
        
        //codecs = getSupportedStreamingCodec();

        if(!options.codecs) {
            throw new Error('No supported codecs found.');
        } 

        let mediaRecorder = new MediaRecorder(_canvasMediStream.clone(), {
            mimeType: options.codecs,
            audioBitsPerSecond : 128000,
            videoBitsPerSecond: options.bitrate != null ? options.bitrate : 2 * 1024 * 1024
        });

        mediaRecorder.onerror = function (e) {
            console.error(e);
        }

        mediaRecorder.addEventListener('dataavailable', function (e) {
            ondataavailable(e.data);
        });

        mediaRecorder.addEventListener('error', function (e) {
            log('mediaRecorder: error', e);
        });
        mediaRecorder.addEventListener('pause', function (e) {
            log('mediaRecorder: pause', e);
        });
        mediaRecorder.addEventListener('resume', function (e) {
            log('mediaRecorder: resume', e);
        });
        mediaRecorder.addEventListener('start', function (e) {
            log('mediaRecorder: start', e);
        });
        mediaRecorder.addEventListener('stop', function (e) {
            log('mediaRecorder: stop', e);
        });
        mediaRecorder.addEventListener('warning', function (e) {
            log('mediaRecorder: warning', e);
        });

        mediaRecorder.start(5000); // Start recording, and dump data every 5 seconds

        return mediaRecorder;
    }

    function stopCaptureCanvas(stopCanvasDrawingAndMixing) {
        log('stopCaptureCanvas', stopCanvasDrawingAndMixing)                        
        
        //if user ends call, stop all processes related to livestreaming
        if(stopCanvasDrawingAndMixing) {
            log('stopCaptureCanvas: stopCanvasDrawingAndMixing')
            videoComposer.stop();
            audioComposer.stop();
        }

        if(_canvasMediStream != null) {
            log('stopCaptureCanvas: stop tracks')
            let tracks = _canvasMediStream.getTracks();
            for(let t in tracks) {
                if(tracks[t].kind == 'audio') {
                    continue;
                }
                tracks[t].stop()
            }
            _canvasMediStream = null;
        }
        
        _composerIsActive = false;

    }

    function saveToFile(file, fileName) {
        log('saveToFile')
        if (!file) {
            throw 'Blob object is required.';
        }

        if (!file.type) {
            try {
                file.type = 'video/webm';
            } catch (e) {}
        }

        var fileExtension = (file.type || 'video/webm').split('/')[1];

        if (fileName && fileName.indexOf('.') !== -1) {
            var splitted = fileName.split('.');
            fileName = splitted[0];
            fileExtension = splitted[1];
        }

        var fileFullName = (fileName || (Math.round(Math.random() * 9999999999) + 888888888)) + '.' + fileExtension;

        if (typeof navigator.msSaveOrOpenBlob !== 'undefined') {
            return navigator.msSaveOrOpenBlob(file, fileFullName);
        } else if (typeof navigator.msSaveBlob !== 'undefined') {
            return navigator.msSaveBlob(file, fileFullName);
        }

        var hyperlink = document.createElement('a');
        hyperlink.href = URL.createObjectURL(file);
        hyperlink.download = fileFullName;

        hyperlink.style = 'display:none;opacity:0;color:transparent;';
        (document.body || document.documentElement).appendChild(hyperlink);

        if (typeof hyperlink.click === 'function') {
            hyperlink.click();
        } else {
            hyperlink.target = '_blank';
            hyperlink.dispatchEvent(new MouseEvent('click', {
                view: window,
                bubbles: true,
                cancelable: true
            }));
        }

        URL.revokeObjectURL(hyperlink.href);
    }

    return {
        videoComposer: videoComposer,
        audioComposer: audioComposer,
        getRenderStats: function () {
            return videoComposer.getRenderStats();
        },
        getCapturedVideoTrack: function () {
            return _canvasMediStream ? _canvasMediStream.getVideoTracks()[0] : null;
        },
        captureStream: captureStream,
        getMediaStream: getMediaStream,
        addDataListener: addDataListener,
        removeDataListener: removeDataListener,
        mediaRecorder: function () {
            return _mediaRecorder;
        },
        canvas: function () {
            return _canvas;
        },
        getSupportedStreamingCodec: getSupportedStreamingCodec,
        createRecorder: createRecorder,
        stopCaptureCanvas: stopCaptureCanvas,
        isActive: function () {
            return _composerIsActive;
            //if(_mediaRecorder != null) return true;
            //return false;
        },
        eventDispatcher: function () {
            return _eventDispatcher
        },
        on: function (event, handler) {
            _eventDispatcher.on(event, handler);
        },
        off: function () {

        },
        createScene: createScene,
        getScenes: getScenes,
        videoTrackIsMuted: function () {
            return _videoTrackIsMuted;
        },
        removeScene: removeScene,
        moveSceneUp: moveSceneUp,
        moveSceneDown: moveSceneDown,
        getScenes: getScenes,
        selectScene: selectScene,
        getActiveScene: getActiveScene,
        addSceneItem: addSceneItem,
        removeSceneItem: removeSceneItem,
        moveSceneItemForward: moveSceneItemForward,
        moveSceneItemBackward: moveSceneItemBackward,
        showSceneItem: showSceneItem,
        hideSceneItem: hideSceneItem,
        muteSceneItem: muteSceneItem,
        unmuteSceneItem: unmuteSceneItem,
        findSceneItems: findSceneItems,
        getReactionsSource: getReactionsSource,
        getSources: getSources,
        overlayPresets: OVERLAY_PRESETS,
        getOverlayPresetUrl: getOverlayPresetUrl,
        loadOverlayPresetStyle: videoComposer.loadOverlayPresetStyle,
        renderOverlayPreview: videoComposer.renderOverlayPreview
    }
}



function GroupSceneItem(sourceInstance, sceneId, tool) {
    const thisInstance = this;
    sourceInstance.linkSceneItem(this);
    this.id = generateId();
    this.source = sourceInstance;
    this.scene = null;
    this.active = true;
    this.items = new Map();
    this.sceneId = sceneId;
    this.currentLayout = null;
    this.layoutManager = null;
    this.currentLayoutMode = null;
    this.loudestMode = null;
    this.pendingLayoutUpdate = null;
    this.childItems = [];
    this.layoutUpdateQueue = [];
    this.activePresenterSources = [];
    this.size = { width: 1920, height: 1080 };
    this.rect = {
        _width: 1920,
        _height: 1080,
        _x: 0,
        _y: 0,
        updateTimeout: null,
        updateGroupLayout: function () {
            if (this.updateTimeout != null) {
                clearTimeout(this.updateTimeout);
                this.updateTimeout = null;
            }
            this.updateTimeout = setTimeout(function () {
                tool.canvasComposer.videoComposer.applyLayout(thisInstance);
            }, 100)
        },
        set x(value) {
            this._x = value;
            if (thisInstance.eventDispatcher != null) thisInstance.eventDispatcher.dispatch('rectChanged');
            this.updateGroupLayout();
        },
        set y(value) {
            this._y = value;
            if (thisInstance.eventDispatcher != null) thisInstance.eventDispatcher.dispatch('rectChanged');
            this.updateGroupLayout();
        },
        set width(value) {
            this._width = value;
            if (thisInstance.eventDispatcher != null) thisInstance.eventDispatcher.dispatch('rectChanged');
            this.updateGroupLayout();
        },
        set height(value) {
            this._height = value;
            if (thisInstance.eventDispatcher != null) thisInstance.eventDispatcher.dispatch('rectChanged');
            this.updateGroupLayout();
        },
        get x() { return this._x; },
        get y() { return this._y; },
        get width() { return this._width; },
        get height() { return this._height; }
    };
    this.params = {
        tiledLayoutMargins: getOptions().liveStreaming && getOptions().liveStreaming.tiledLayoutMargins ? getOptions().liveStreaming.tiledLayoutMargins : 0,
        tiledLayoutInnerMargins: getOptions().liveStreaming && getOptions().liveStreaming.tiledLayoutInnerMargins ? getOptions().liveStreaming.tiledLayoutInnerMargins : 0,
        tiledLayoutOuterHorizontalMargins: getOptions().liveStreaming && getOptions().liveStreaming.tiledLayoutOuterHorizontalMargins ? getOptions().liveStreaming.tiledLayoutOuterHorizontalMargins : 0,
        tiledLayoutOuterVerticalMargins: getOptions().liveStreaming && getOptions().liveStreaming.tiledLayoutOuterVerticalMargins ? getOptions().liveStreaming.tiledLayoutOuterVerticalMargins : 0,
        audioLayoutBgColor: getOptions().liveStreaming && getOptions().liveStreaming.audioLayoutBgColor ? getOptions().liveStreaming.audioLayoutBgColor : "rgba(255, 255, 255, 0)",
        defaultLayout: getOptions().liveStreaming && getOptions().liveStreaming.defaultLayout ? getOptions().liveStreaming.defaultLayout : 'tiledStreamingLayout',
    };

    this.getParticipantSceneItems = function (participant) {
        let items = [];
        for(let [key, item] of this.items) {
            if(item.source.participant == participant) {
                items.push(item);
            }
        }
        return items;
    }

    this.eventDispatcher = new Q.Media.WebRTC.EventSystem();

    function getOptions() {
        return tool.webrtcSignalingLib && tool.webrtcSignalingLib.getOptions()
    } 
}

/*
 * Ready-made name overlay designs (SVG lower thirds in {{Media}}/img/livestreamingEditor/overlays, 400x100).
 * Each SVG keeps its decorations in the left/right ends (bgImageSlice / bgImageSliceRight, in SVG px) and is
 * horizontally uniform in between, so with the 'sliced' fit the ends keep their shapes on any tile width.
 * Text insets are in label heights (the label is 100 SVG px high), so the text clears the accent shapes.
 * To add a design: put the SVG in that folder and add an entry here.
 */
const OVERLAY_PRESETS = [
    { id: 'glass', title: 'Glass', file: 'glass.svg',
        style: { bgColor: '#4F8CFF', fontColor: '#FFFFFF', bgImageFit: 'sliced', bgImageSlice: 44, bgImageSliceRight: 24, textShadow: false, nameBold: true, textInsetLeft: 0.4, textInsetRight: 0.24 } },
    { id: 'headline', title: 'Headline', file: 'headline.svg',
        style: { bgColor: '#E53935', fontColor: '#FFFFFF', bgImageFit: 'sliced', bgImageSlice: 24, bgImageSliceRight: 62, textShadow: false, nameBold: true, textInsetLeft: 0.26, textInsetRight: 0.62 } },
    { id: 'pill', title: 'Gradient pill', file: 'pill.svg',
        style: { bgColor: '#C21DD6', fontColor: '#FFFFFF', bgImageFit: 'sliced', bgImageSlice: 50, bgImageSliceRight: 50, textShadow: false, nameBold: true, textInsetLeft: 0.45, textInsetRight: 0.45 } },
    { id: 'neon', title: 'Neon', file: 'neon.svg',
        style: { bgColor: '#00E5FF', fontColor: '#E0FCFF', bgImageFit: 'sliced', bgImageSlice: 46, bgImageSliceRight: 24, textShadow: false, nameBold: true, textInsetLeft: 0.48, textInsetRight: 0.26 } },
    { id: 'sport', title: 'Sport', file: 'sport.svg',
        style: { bgColor: '#FFC400', fontColor: '#FFFFFF', bgImageFit: 'sliced', bgImageSlice: 80, bgImageSliceRight: 32, textShadow: false, nameBold: true, textInsetLeft: 0.8, textInsetRight: 0.36 } },
    { id: 'minimal', title: 'Minimal light', file: 'minimal.svg',
        style: { bgColor: '#00B3A4', fontColor: '#1B1F27', bgImageFit: 'sliced', bgImageSlice: 30, bgImageSliceRight: 14, textShadow: false, nameBold: true, textInsetLeft: 0.34, textInsetRight: 0.2 } },
    { id: 'gold', title: 'Gold', file: 'gold.svg',
        style: { bgColor: '#C9A54C', fontColor: '#F3E2A8', bgImageFit: 'sliced', bgImageSlice: 44, bgImageSliceRight: 20, textShadow: false, nameBold: true, textInsetLeft: 0.48, textInsetRight: 0.22 } },
    { id: 'tab', title: 'Live tab', file: 'tab.svg',
        style: { bgColor: '#FF6B35', fontColor: '#FFFFFF', bgImageFit: 'sliced', bgImageSlice: 112, bgImageSliceRight: 16, textShadow: false, nameBold: true, textInsetLeft: 1.22, textInsetRight: 0.2 } },
    { id: 'underline', title: 'Underline', file: 'underline.svg',
        style: { bgColor: '#FF3D7F', fontColor: '#FFFFFF', bgImageFit: 'sliced', bgImageSlice: 140, bgImageSliceRight: 0, textShadow: true, nameBold: true, textInsetLeft: 0.2, textInsetRight: 0.2 } }
];
// preset applied to new WebRTC groups (unless liveStreaming.overlayStyle.preset says otherwise)
const DEFAULT_OVERLAY_PRESET = 'minimal';
// style keys a preset sets
const OVERLAY_PRESET_KEYS = ['bgColor', 'fontColor', 'bgImageFit', 'bgImageSlice', 'bgImageSliceRight', 'textShadow', 'nameBold', 'textInsetLeft', 'textInsetRight'];

function pickPresetKeys(values) {
    let picked = {};
    for (let key of OVERLAY_PRESET_KEYS) {
        if (values[key] != null) picked[key] = values[key];
    }
    return picked;
}

function getOverlayPresetUrl(preset) {
    const path = '{{Media}}/img/livestreamingEditor/overlays/' + preset.file;
    return typeof Q !== 'undefined' && Q.url ? Q.url(path) : path;
}

function isSameOrigin(url) {
    try {
        return new URL(url, location.href).origin === location.origin;
    } catch (e) {
        return false;
    }
}

/*
 * Name overlay style (GroupSource.overlayStyle; also the presets' preview styles).
 *  - bgType: 'color' | 'image' - label background. With 'image', bgColor is still the border color and the label
 *    background while the image is not loaded.
 *  - bgImageFit: 'stretch' | 'cover' (crop to fill) | 'sliced' (the left/right ends, bgImageSlice/bgImageSliceRight
 *    image px wide, keep their proportions; the middle stretches horizontally). An SVG is re-rasterized at the
 *    label's size, so it stays sharp at any size.
 *  - textInsetLeft/Right: text padding in label heights (null: 20px); nameBold, textShadow: text look.
 */
function createOverlayStyle(values = {}) {
    let style = {
        bgType: 'color',
        bgColor: '#26A553',
        fontColor: '#FFFFFF',
        bgImageUrl: null,       // remote URL, data: URL of an image from disk, or a preset's URL
        bgImageName: null,      // shown in the editor
        bgImage: null,          // loaded HTMLImageElement
        bgImageIsSvg: false,
        bgImageFit: 'stretch',
        bgImageSlice: 20,
        bgImageSliceRight: null, // null: same as bgImageSlice
        textShadow: true,
        nameBold: false,
        textInsetLeft: null,
        textInsetRight: null,
        presetId: null          // id of the applied OVERLAY_PRESETS entry, null for a custom style
    };
    for (let key in style) {
        if (key !== 'bgImage' && key !== 'bgImageUrl' && values[key] != null) style[key] = values[key];
    }
    if (values.bgImage && values.bgImage.naturalWidth != null) style.bgImage = values.bgImage; // a loaded image
    if (values.bgImageUrl) style.bgImageUrl = values.bgImageUrl;
    style.rasterCache = new Map(); // SVG rasterizations and sliced pieces, see getOverlayImageRaster
    return style;
}

function GroupSource(tool) {
    let groupInstance = this;
    this.groupType = null;
    this.sourceType = 'group';
    this.scene = null;
    this.layoutManager = null;
    this._currentLayout = null;
    this.prevLayout = null;
    this.pendingLayoutUpdate = null;
    this.webrtcUsers = new Map();                   // WebRTCUser.id → WebRTCUser, participants currently in the room
    this.webrtcUsersByParticipant = new WeakMap();  // participant object → WebRTCUser (the object outlives sid changes)
    this.departedWebrtcUsers = new Map();           // WebRTCUser.id → { webrtcUser, leftAt }: left/offline, may return
    this.sources = [];
    this.removedWebrtcSources = [];
    this.layoutUpdateQueue = [];
    this.activePresenterSources = [];
    
    this.linkedSceneItems = new Set();
    this.linkSceneItem = function (sceneItem) {
        if(this.linkedSceneItems.has(sceneItem)) return;
        this.linkedSceneItems.add(sceneItem)
    }
    this.addChildSource = function (sourceInstance) {

        for (let i = groupInstance.removedWebrtcSources.length - 1; i >= 0; i--) {
            let source = groupInstance.removedWebrtcSources[i];
            if (source.track == sourceInstance.track) {
                sourceInstance.isNewSourceOnCanvas = false;
            }
        }
        if (groupInstance.groupType == 'webrtc') {
            groupInstance.sources.push(sourceInstance);
        } else {
            groupInstance.sources.splice(0, 0, sourceInstance)
        }
        _activeScene.eventDispatcher.dispatch('sourceAdded', sourceInstance);
    };
    this.getChildSources = function (type, active) {
        if (groupInstance.groupType == 'webrtc') {
            if (active == null) {
                return [...groupInstance.sources];

            }
            return groupInstance.sources.filter(function (source) {
                return source.sourceType == type && source.active === true;
            });
        }
    }

    this.eventDispatcher = new EventSystem();

    /*
     * Style of the participants' name overlays (label + border), shared by every participant and every scene that
     * renders this group (see createOverlayStyle). Per participant there are only the texts (WebRTCUser.params.name/caption).
     * Defaults can be set in the WebRTC options: liveStreaming.overlayStyle = { preset, bgColor, fontColor, bgImage, bgImageFit, ... }
     * (preset: id of one of OVERLAY_PRESETS, DEFAULT_OVERLAY_PRESET if not set; null/false: solid color).
     */
    let styleDefaults = (tool && tool.webrtcSignalingLib && tool.webrtcSignalingLib.getOptions && tool.webrtcSignalingLib.getOptions().liveStreaming || {}).overlayStyle || {};
    let defaultPresetId = styleDefaults.preset !== undefined ? styleDefaults.preset : (styleDefaults.bgImage ? null : DEFAULT_OVERLAY_PRESET);
    let defaultPreset = defaultPresetId ? OVERLAY_PRESETS.find(function (p) { return p.id === defaultPresetId; }) : null;
    // the preset's colors/text settings apply at once (also while its SVG loads); explicit option values win
    this.overlayStyle = createOverlayStyle(Object.assign({}, defaultPreset ? defaultPreset.style : {}, styleDefaults));
    let imageLoadId = 0;

    function dispatchStyleChange(key, value) {
        groupInstance.eventDispatcher.dispatch('overlayStyleChanged', { key: key, value: value });
    }

    this.setOverlayStyle = function (key, value) {
        if (groupInstance.overlayStyle[key] === value) return;
        groupInstance.overlayStyle[key] = value;   // presetId stays: colors/text options adjust the selected preset
        dispatchStyleChange(key, value);
    };

    /**
     * Loads a label background image; on success it becomes the background (bgType = 'image').
     * A remote image must be served with CORS headers: an image without them would taint the canvas and break the
     * livestream/recording (captureStream), so it is rejected instead.
     * @param {String} url remote URL, or data:/blob: URL of a file from disk
     * @param {Object} [options] { name: shown in the editor, isSvg: true if known to be SVG (e.g. File.type),
     *  preset: preset whose style is applied together with the image (see applyOverlayPreset) }
     * @return {Promise} resolves with the image, rejects if it can not be loaded
     */
    this.loadOverlayBackgroundImage = function (url, options = {}) {
        const loadId = ++imageLoadId;
        return new Promise(function (resolve, reject) {
            const img = new Image();
            if (!/^(data|blob):/i.test(url) && !isSameOrigin(url)) img.crossOrigin = 'anonymous';
            img.onload = function () {
                if (loadId !== imageLoadId) return reject(new Error('Superseded by another image'));
                if (!img.naturalWidth || !img.naturalHeight) return reject(new Error('Image has no size'));
                let style = groupInstance.overlayStyle;
                let changes = {
                    bgImage: img,
                    bgImageUrl: url,
                    bgImageName: options.name || url.split(/[?#]/)[0].split('/').pop(),
                    bgImageIsSvg: options.isSvg != null ? !!options.isSvg : /^data:image\/svg\+xml|\.svg([?#]|$)/i.test(url),
                    presetId: options.preset ? options.preset.id : null
                };
                // a preset brings its colors, fit and text placement; a custom image keeps colors/fit, but the text
                // insets were made for the previous preset's shapes
                Object.assign(changes, options.preset ? options.preset.style : { textInsetLeft: null, textInsetRight: null });
                Object.assign(style, changes);
                style.rasterCache.clear();
                for (let key in changes) dispatchStyleChange(key, changes[key]);
                if (style.bgType !== 'image') {
                    style.bgType = 'image';
                    dispatchStyleChange('bgType', 'image');
                }
                resolve(img);
            };
            img.onerror = function () {
                reject(new Error(img.crossOrigin ? 'Image could not be loaded. A remote image must allow cross-origin access (CORS).' : 'Image could not be loaded.'));
            };
            img.src = url;
        });
    };

    // applies one of OVERLAY_PRESETS (its SVG + colors, fit and text placement)
    this.applyOverlayPreset = function (presetOrId) {
        const preset = typeof presetOrId === 'string' ? OVERLAY_PRESETS.find(function (p) { return p.id === presetOrId; }) : presetOrId;
        if (!preset) return Promise.reject(new Error('Unknown overlay preset ' + presetOrId));
        return groupInstance.loadOverlayBackgroundImage(getOverlayPresetUrl(preset), { name: preset.title, isSvg: true, preset: preset });
    };

    this.removeOverlayBackgroundImage = function () {
        imageLoadId++;
        let style = groupInstance.overlayStyle;
        style.bgImage = style.bgImageUrl = style.bgImageName = style.presetId = null;
        style.textInsetLeft = style.textInsetRight = null;
        style.bgImageIsSvg = false;
        style.rasterCache.clear();
        dispatchStyleChange('bgImage', null);
        groupInstance.setOverlayStyle('bgType', 'color');
    };

    if (defaultPreset) {
        // the preset's style first, then the explicit option values over it (applyOverlayPreset resets them)
        this.loadOverlayBackgroundImage(getOverlayPresetUrl(defaultPreset), {
            name: defaultPreset.title, isSvg: true, preset: { id: defaultPreset.id, style: Object.assign({}, defaultPreset.style, pickPresetKeys(styleDefaults)) }
        }).catch(function (e) {
            console.warn('GroupSource: default overlay preset', e.message);
        });
    } else if (styleDefaults.bgImage) {
        this.loadOverlayBackgroundImage(styleDefaults.bgImage).catch(function (e) {
            console.warn('GroupSource: default overlay background image', e.message);
        });
    }
}
GroupSource.prototype = new Source();

Object.defineProperties(GroupSource.prototype, {
    'currentLayout': {
        'set': function (val) {
            if (this.prevLayout != this._currentLayout) {
                this.prevLayout = this._currentLayout;
            }
            this._currentLayout = val;
        },
        'get': function () {
            return this._currentLayout;
        }
    }
});

function Source() {
    this._id = null;
    this.active = true;
    this._name = null;
    this.rect = null;
    this.parentGroup = null;
    this._color = null;
    this.on = function (event, callback) {
        if (this.eventDispatcher != null) this.eventDispatcher.on(event, callback)
    };
    this.params = {};
}

Object.defineProperties(Source.prototype, {
    'name': {
        'set': function (val) {
            this._name = val;
            if (this.eventDispatcher != null) this.eventDispatcher.dispatch('nameChanged', val)
        },
        'get': function () {
            return this._name;
        }
    },
    'caption': {
        'set': function (val) {
            this._caption = val;
            if (this.eventDispatcher != null) this.eventDispatcher.dispatch('captionChanged', val)
        },
        'get': function () {
            return this._caption;
        }
    },
    'color': {
        'get': function () {
            if (this._color != null) return this._color;
            var letters = '0123456789ABCDEF';
            var color = '#';
            for (let i = 0; i < 6; i++) {
                color += letters[Math.floor(Math.random() * 16)];
            }
            this._color = color;
            return color;
        }
    },
    'rect': {
        'set': function (value) {
            this._rect = value;
            if (this.eventDispatcher != null) this.eventDispatcher.dispatch('rectChanged')
        },
        'get': function () {
            return this._rect;
        }
    },
    'id': {
        'set': function (value) {
            this._id = value;
        },
        'get': function () {
            if (this._id == null) {
                this._id = generateId();
            }
            return this._id;
        }
    }
});

function SceneItem(source) {
    this.id = generateId();
    this.key = null;
    this.source = source;
    this.scene = null;          // set for items placed directly on a scene; participant tiles belong to parentGroup
    this.active = true;
    this.rect = null;
    this.parentGroup = null;
    this._color = null;
    this.eventDispatcher = new Q.Media.WebRTC.EventSystem();
    this.on = function (event, callback) {
        if (this.eventDispatcher != null) this.eventDispatcher.on(event, callback)
    };

    this.state = 'active';      // 'active' | 'exiting'
    this.anim = null;
    this.z = 0;                 // target z (higher = drawn on top); see currentZ() for the z used this frame
    this.replacedBy = null;     // exiting item held (opaque) under the item that replaces it, until that one has faded in
    // presentation state: what is actually drawn this frame (this.rect is the model/target rect)
    this.visual = { rect: null, opacity: 1 };
    this.transitionRect = null; // set per frame by the render loop while a scene transition moves this item

    /**
     * Appear: fade in at rect (or move from opts.fromRect to rect while fading in).
     * @param {object} [opts] { z, fromRect }
     */
    this.enter = function(rect, duration, opts = {}) {
        const from = opts.fromRect || rect;
        this.rect = rect;
        this.state = 'active';
        this.replacedBy = null;
        if (opts.z != null) this.z = opts.z;
        this.visual = { rect: copyRect(from), opacity: 0 };
        if (!duration) { this.visual = { rect: copyRect(rect), opacity: 1 }; this.anim = null; return; }
        this.anim = {
            from: copyRect(from), to: copyRect(rect), fromOpacity: 0, toOpacity: 1,
            zFrom: null, moving: !rectsEqual(from, rect),
            t0: performance.now(), duration, ease: easeInOutCubic, p: 0
        };
    }

    /**
     * Move/resize from what is on screen now to rect; also cancels an exit/fade-out.
     * @param {object} [opts] { z, ease }
     */
    this.animateTo = function(rect, duration, opts = {}) {
        const ease = opts.ease || easeInOutCubic;
        const zFrom = this.baseZ();                // z shown right now (before the new target z is applied)
        this.rect = rect;
        this.state = 'active';
        this.replacedBy = null;
        if (opts.z != null) this.z = opts.z;
        const from = this.visual.rect ?? rect;     // never drawn yet: start in place
        if (!duration) { this.visual = { rect: copyRect(rect), opacity: 1 }; this.anim = null; return; }
        this.anim = {
            from: copyRect(from), to: copyRect(rect), fromOpacity: this.visual.opacity, toOpacity: 1,
            zFrom: zFrom !== this.z ? zFrom : null, // depth change (role change) switches at p = 0.5
            moving: !rectsEqual(from, rect),
            t0: performance.now(), duration, ease, p: 0
        };
    };

    // Disappear: fade out in place, at the z it already has.
    this.exit = function(duration) {
        this.state = 'exiting';
        this.replacedBy = null;
        const from = this.visual.rect ?? this.rect;
        this.anim = {
            from: copyRect(from), to: copyRect(from), fromOpacity: this.visual.opacity, toOpacity: 0,
            zFrom: null, moving: false,
            t0: performance.now(), duration: duration || 1, ease: easeInOutCubic, p: 0
        };
    }

    /**
     * Disappear by being covered: stay at the current opacity (no fade, so no see-through dip),
     * follow the replacement to its rect, and draw just under it. Removed once newItem has faded in.
     */
    this.replaceWith = function(newItem, rect, duration) {
        this.state = 'exiting';
        this.replacedBy = newItem;
        const from = this.visual.rect ?? this.rect;
        const opacity = this.visual.opacity;
        this.anim = {
            from: copyRect(from), to: copyRect(rect), fromOpacity: opacity, toOpacity: opacity,
            zFrom: null, moving: !rectsEqual(from, rect),
            t0: performance.now(), duration: duration || 1, ease: easeInOutCubic, p: 0
        };
    }

    // true when an exiting item can be removed from the group
    this.isFinished = function() {
        if (this.state !== 'exiting' || this.anim) return false;
        const r = this.replacedBy;
        return !r || r.state !== 'active' || !r.anim || r.visual.opacity >= 1;
    }

    // z without the "moving" boost: old z during the first half of a depth change, then the target z
    this.baseZ = function() {
        const a = this.anim;
        return (a && a.zFrom != null && a.p < 0.5) ? a.zFrom : this.z;
    }

    // z used for drawing order this frame
    this.currentZ = function() {
        if (this.state === 'exiting' && this.replacedBy) return this.replacedBy.currentZ() - 0.5;
        let z = this.baseZ();
        if (this.anim && this.anim.moving) z += Z_MOVING_BOOST;   // moving items pass over still ones
        return z;
    }

    this.tick = function(now) {                                  // called from the render loop, not from timers
        if (!this.anim) return;
        const a = this.anim;
        const p = Math.min(1, Math.max(0, (now - a.t0) / a.duration)), e = a.ease(p);
        a.p = p;
        this.visual.rect = lerpRect(a.from, a.to, e);
        this.visual.opacity = a.fromOpacity + (a.toOpacity - a.fromOpacity) * e;
        if (p >= 1) this.anim = null;
    }

    // per-scene settings of this item; how the source's own content is drawn is in source.params
    this.params = {};
}

/**
 * Set the item's rect in one go (one 'rectChanged'), e.g. from the editor's size/position inputs.
 * For items whose rect was made by createSceneItemRect.
 */
SceneItem.prototype.updateRect = function (width, height, x, y) {
    if (!this.rect) this.rect = createSceneItemRect(this);
    this.rect._width = width;
    this.rect._height = height;
    this.rect._x = x;
    this.rect._y = y;
    if (this.eventDispatcher != null) this.eventDispatcher.dispatch('rectChanged');
};

/**
 * Model rect of a standalone visual SceneItem (image/video/camera). The object stays the same for the
 * item's lifetime (the editor compares rects by identity); setting x/y/width/height dispatches the
 * item's 'rectChanged'. _x/_y/_width/_height are the raw values (null until the item is first placed).
 */
function createSceneItemRect(sceneItem) {
    function changed() {
        if (sceneItem.eventDispatcher != null) sceneItem.eventDispatcher.dispatch('rectChanged');
    }
    return {
        _x: null,
        _y: null,
        _width: null,
        _height: null,
        get x() { return this._x; },
        set x(value) { this._x = value; changed(); },
        get y() { return this._y; },
        set y(value) { this._y = value; changed(); },
        get width() { return this._width; },
        set width(value) { this._width = value; changed(); },
        get height() { return this._height; },
        set height(value) { this._height = value; changed(); }
    };
}

Object.defineProperties(SceneItem.prototype, {
    // rect to draw this frame: animated (visual) rect while it exists, otherwise the model rect
    'drawRect': {
        'get': function () {
            return this.transitionRect || (this.visual && this.visual.rect) || this.rect;
        }
    },
    'caption': {
        'set': function (val) {
            this._caption = val;
            if (this.eventDispatcher != null) this.eventDispatcher.dispatch('captionChanged', val)
        },
        'get': function () {
            return this._caption;
        }
    },
    'color': {
        'get': function () {
            if (this._color != null) return this._color;
            var letters = '0123456789ABCDEF';
            var color = '#';
            for (let i = 0; i < 6; i++) {
                color += letters[Math.floor(Math.random() * 16)];
            }
            this._color = color;
            return color;
        }
    },
    'rect': {
        'set': function (value) {
            this._rect = value;
            if (this.eventDispatcher != null) this.eventDispatcher.dispatch('rectChanged')
        },
        'get': function () {
            return this._rect;
        }
    }
});


function TweenItem(source) {
    this._id = generateId();
    this.source = source;
    this.fromItem = null;
    this.toItem = null;
    this.active = true;
    this.rect = null;
    this.parentGroup = null;
    this.startTime = null;
    this.on = function (event, callback) {
        if (this.eventDispatcher != null) this.eventDispatcher.on(event, callback)
    };
    this.duration = 500;
    this.ease = easeInOutCubic;
    this.currrentRect = function () {
        const progress = Math.min(1, Math.max(0, (performance.now() - this.startTime) / this.duration));
        // Both ends must ignore SceneItem.transitionRect (the render loop sets it to this tween's own output,
        // so reading drawRect here would feed the previous frame back in as the target and the item never moves).
        const from = this.fromRect || presentationRect(this.fromItem);
        const to = presentationRect(this.toItem);   // read every frame: follows the target item's own animation
        return lerpRect(from, to, this.ease(progress));
    }
}

function ImageSource() {
    var imageInstance = this;
    this.imageInstance = null;
    this.link = null;
    this.sourceType = 'image';
    this.rect = {
        _width: null,
        _height: null,
        _x: null,
        _y: null,
        set x(value) {
            this._x = value;
            if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
        },
        set y(value) {
            this._y = value;
            if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
        },
        set width(value) {
            this._width = value;
            if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
        },
        set height(value) {
            this._height = value;
            if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
        },
        get x() { return this._x; },
        get y() { return this._y; }
    };
    this.updateRect = function (width, height, x, y) {
        this.rect._width = width;
        this.rect._height = height;
        this.rect._x = x;
        this.rect._y = y;
    };

    this.eventDispatcher = new EventSystem();

    Object.defineProperties(this.rect, {
        'x': {
            'set': function (value) {
                this._x = value;
                if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
            }
        },
        'y': {
            'set': function (value) {
                this._y = value;
                if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
            }
        },
        'width': {
            'set': function (value) {
                this._width = value;
                if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
            }
        },
        'height': {
            'set': function (value) {
                this._height = value;
                if (imageInstance.eventDispatcher != null) imageInstance.eventDispatcher.dispatch('rectChanged')
            }
        }
    });
}

ImageSource.prototype = new Source();

function VideoSource() {
    var videoInstance = this;
    this.videoInstance = null;
    this.link = null;
    this.sourceType = 'video';
    this.audioSourceNode = null;
    this.rect = {
        _width: null,
        _height: null,
        _x: null,
        _y: null,
        set x(value) {
            this._x = value;
            if (videoInstance.eventDispatcher != null) videoInstance.eventDispatcher.dispatch('rectChanged')
        },
        set y(value) {
            this._y = value;
            if (videoInstance.eventDispatcher != null) videoInstance.eventDispatcher.dispatch('rectChanged')
        },
        get x() { return this._x; },
        get y() { return this._y; }
    };
    this.updateRect = function (width, height, x, y) {
        this.rect._width = width;
        this.rect._height = height;
        this.rect._x = x;
        this.rect._y = y;
    };

    this.setVolume = function (value) {
        if (!this.gainNode) return;
        this.gainNode.gain.value = value;
        if (this.eventDispatcher != null) this.eventDispatcher.dispatch('volumeChanged', value);
    };

    this.eventDispatcher = new EventSystem();

    Object.defineProperties(this.rect, {
        'x': {
            'set': function (value) {
                this._x = value;
                if (videoInstance.eventDispatcher != null) videoInstance.eventDispatcher.dispatch('rectChanged')
            }
        },
        'y': {
            'set': function (value) {
                this._y = value;
                if (videoInstance.eventDispatcher != null) videoInstance.eventDispatcher.dispatch('rectChanged')
            }
        },
        'width': {
            'set': function (value) {
                this._width = value;
                if (videoInstance.eventDispatcher != null) videoInstance.eventDispatcher.dispatch('rectChanged')
            }
        },
        'height': {
            'set': function (value) {
                this._height = value;
                if (videoInstance.eventDispatcher != null) videoInstance.eventDispatcher.dispatch('rectChanged')
            }
        }
    });
}
VideoSource.prototype = new Source();

function VideoInputSource() {
    var instance = this;
    this.mediaStream = null;
    this.videoInstance = null;
    this.sourceType = 'videoInput';
    this.audioSourceNode = null;
    this.rect = {
        _width: null,
        _height: null,
        _x: null,
        _y: null,
        set x(value) {
            this._x = value;
            if (instance.eventDispatcher != null) instance.eventDispatcher.dispatch('rectChanged');
        },
        set y(value) {
            this._y = value;
            if (instance.eventDispatcher != null) instance.eventDispatcher.dispatch('rectChanged');
        },
        set width(value) {
            this._width = value;
            if (instance.eventDispatcher != null) instance.eventDispatcher.dispatch('rectChanged');
        },
        set height(value) {
            this._height = value;
            if (instance.eventDispatcher != null) instance.eventDispatcher.dispatch('rectChanged');
        },
        get x() { return this._x; },
        get y() { return this._y; }
    };
    // original size of video
    this.originalSize = {};
    this.frameRate = null;
    this.isScreensharing = false;

    this.update = function (e) {
        log('VideoInputSource update', e);

        if (instance.mediaStream != null && e.stream && e.stream != instance.mediaStream) {
            let tracks = instance.mediaStream.getTracks();
            for (let t in tracks) {
                tracks[t].stop();
            }

            instance.mediaStream = e.stream;
        }
        if (e.originalSize != null) {
            instance.originalSize = e.originalSize;
        }
        if (e.frameRate != null) {
            instance.frameRate = e.frameRate;
        }
        instance.name = e.name;
    }

    this.eventDispatcher = new EventSystem();

}
VideoInputSource.prototype = new Source();

/*
 * Reactions sent by viewers (emojis flying up). One source for the whole composer (getReactionsSource); every scene
 * shows it through its own overlay SceneItem, so the same reactions appear in whatever rect each scene gives them.
 * A particle's position is a function of time (no animation loop of its own): drawReactions computes it at draw time
 * in the item's rect, so it works for any number of items of any size.
 */
function ReactionsSource(tool) {
    const instance = this;
    this.sourceType = 'reactions';
    this.name = 'Reactions';
    this.maxParticles = 10;     // flying at the same time; more wait in the queue
    this.particleSize = 70;     // px on the canvas
    this.particles = [];
    this.queue = [];
    this.images = {};           // reaction type -> loaded HTMLImageElement
    this.eventDispatcher = new EventSystem();

    function getImage(type) {
        if (instance.images[type]) return instance.images[type];
        let icons = tool && tool.icons && tool.icons.reactions;
        if (!icons || !icons[type]) return null;
        let img = new Image();
        img.className = 'Q_no_lazyload';
        img.src = Q.url(icons[type]);
        instance.images[type] = img;
        return img;
    }

    // preload all reaction icons, so the first reaction of each type is not drawn late
    if (tool && tool.icons && tool.icons.reactions) {
        for (let type in tool.icons.reactions) getImage(type);
    }

    /**
     * @param {String} type reaction (key of tool.icons.reactions); unknown types are ignored
     * @param {Number} [now] performance.now()
     */
    this.addReaction = function (type, now) {
        let img = getImage(type);
        if (!img) return false;
        let particle = {
            type: type,
            img: img,
            start: null,
            x: Math.random(),                                // start x, fraction of the rect width
            driftX: (Math.random() * 0.8 - 0.4) * 30,       // px/s sideways
            speed: (2 + Math.random() * 1.5) * 30 / 540     // rect heights per second (5-9 s to fly through)
        };
        now = now != null ? now : performance.now();
        if (instance.particles.length < instance.maxParticles) {
            particle.start = now;
            instance.particles.push(particle);
        } else {
            instance.queue.push(particle);
        }
        instance.eventDispatcher.dispatch('reactionAdded', { type: type });
        return true;
    };

    // particles flying at `now`: finished ones are dropped and queued ones take their place
    this.getParticles = function (now) {
        for (let i = instance.particles.length - 1; i >= 0; i--) {
            if ((now - instance.particles[i].start) / 1000 * instance.particles[i].speed >= 1) instance.particles.splice(i, 1);
        }
        while (instance.particles.length < instance.maxParticles && instance.queue.length != 0) {
            let particle = instance.queue.shift();
            particle.start = now;
            instance.particles.push(particle);
        }
        return instance.particles;
    };

    // where a particle is in a width x height rect: it rises from below the bottom edge and fades out at the top
    this.particleState = function (particle, now, width, height) {
        let t = Math.max(0, (now - particle.start) / 1000);
        let progress = t * particle.speed;
        if (progress >= 1) return null;
        let size = Math.min(instance.particleSize, width, height);
        let x = particle.x * width + particle.driftX * t;
        x = Math.max(0, Math.min(width - size, x));
        return { x: x, y: height * (1 - progress), size: size, alpha: 1 - progress };
    };
}
ReactionsSource.prototype = new Source();

function RectObjectSource(rect) {
    this.sourceType = 'webrtcrect';
    this.widthFrom = rect.widthFrom;
    this.widthTo = rect.widthTo;
    this.heightFrom = rect.heightFrom;
    this.heightTo = rect.heightTo;
    this.frame = rect.frame;
    this.frames = rect.frames;
    this.xFrom = rect.xFrom;
    this.xTo = rect.xTo;
    this.yFrom = rect.yFrom;
    this.yTo = rect.yTo;
    this.fill = rect.fill;
    this.baseSource = rect.baseSource;
    this.eventDispatcher = new EventSystem();

}
RectObjectSource.prototype = new Source();

function StrokeRectObjectSource(rect) {
    this.sourceType = 'strokerect';
    this.widthFrom = rect.widthFrom;
    this.widthTo = rect.widthTo;
    this.heightFrom = rect.heightFrom;
    this.heightTo = rect.heightTo;
    this.frame = rect.frame;
    this.frames = rect.frames;
    this.xFrom = rect.xFrom;
    this.xTo = rect.xTo;
    this.yFrom = rect.yFrom;
    this.yTo = rect.yTo;
    this.strokeStyle = rect.strokeStyle;
    this.lineWidth = rect.lineWidth;
    this.baseSource = rect.baseSource;
    this.eventDispatcher = new EventSystem();

}
StrokeRectObjectSource.prototype = new Source();

function TextObjectSource(text) {
    this.sourceType = 'webrtctext';
    this.text = text.text;
    this.font = text.font;
    this.fillStyle = text.fillStyle;
    this.textHeight = text.textHeight;
    this.latestSize = text.latestSize;
    this.frame = text.frame;
    this.frames = text.frames;
    this.xFrom = text.xFrom;
    this.xTo = text.xTo;
    this.yFrom = text.yFrom;
    this.yTo = text.yTo;
    this.fill = text.fill;
    this.baseSource = text.baseSource;
    this.eventDispatcher = new EventSystem();

}
TextObjectSource.prototype = new Source();

function WebRTCStreamSource(webrtcUser) {
    let thisInstance = this;
    let participant = webrtcUser.participant;
    this.kind = null;
    this.webrtcUser = webrtcUser;
    this.participant = participant;
    this.name = participant.username ? participant.username.toLowerCase() : '';
    this.avatar = participant.avatar ? participant.avatar.image : null;
    this.track = null;
    this.mediaStream = null;
    this.audioSourceNode = null;
    this.htmlVideoEl = null;
    this.screenSharing = false;
    this.sourceType = 'webrtc';
    this.caption = participant.greeting ? participant.greeting : '';
    this.isNewSourceOnCanvas = true;
    this.eventDispatcher = new EventSystem();
    // how this source's video is drawn in every scene (overlay settings are on the WebRTCUser).
    // flip is meaningful for the camera only; updateWebRTCSourcesList turns it off for the screen source.
    this.params = {
        displayVideo: 'cover',
        flip: participant.isLocal ? true : false
    };

    //sources are dropped from the layout in many places, so the listener removes itself
    //when it fires for a source that is no longer in its group
    let onParticipantInfoUpdated = function () {
        if (!_sources.has(thisInstance.id)) {
            participant.eventDispatcher.off('participantInfoUpdated', onParticipantInfoUpdated);
            return;
        }
        thisInstance.avatar = participant.avatar.image;
        if (!thisInstance.nameEditedByUser) thisInstance.name = participant.username ? participant.username.toLowerCase() : '';
        if (!thisInstance.captionEditedByUser) thisInstance.caption = participant.greeting ? participant.greeting : '';
    };
    participant.eventDispatcher.on('participantInfoUpdated', onParticipantInfoUpdated);
}
WebRTCStreamSource.prototype = new Source();

function WebRTCUser(participant) {
    let thisInstance = this;
    this.id = generateId();     // own id: participant.sid changes when the participant reconnects
    this.participant = participant;
    this.tracksStale = false;   // set by bindParticipant: the sources still point at the old participant's tracks
    this.sources = {
        camera: null,
        audio: null,
        screen: null
    };
    this.eventDispatcher = new EventSystem();
    this.on = function (event, callback) {
        this.eventDispatcher.on(event, callback);
    };

    // settings shared by all scenes that render this participant (edited in the editor's participants list/options)
    this.params = {
        visible: true,          // false: none of the participant's sources (camera/avatar/screen) are on the canvas
        showName: false,
        showBorder: false,
        name: participant.username || '',
        caption: participant.greeting || ''
        // colors / background image of the overlay: GroupSource.overlayStyle (shared by all participants)
    };
    this.nameEditedByUser = false;
    this.captionEditedByUser = false;
    // when showName/showBorder last changed: drives the show/hide animation (null = no animation)
    this.nameToggledAt = null;
    this.borderToggledAt = null;

    this.setParam = function (key, value) {
        if (this.params[key] === value) return;
        this.params[key] = value;
        if (key === 'showName') this.nameToggledAt = performance.now();
        if (key === 'showBorder') this.borderToggledAt = performance.now();
        this.eventDispatcher.dispatch('paramChanged', { key: key, value: value });
    };

    // follow the participant's own name/greeting/avatar until the user edits them
    function onParticipantInfoUpdated() {
        let p = thisInstance.participant;
        if (!thisInstance.nameEditedByUser) thisInstance.setParam('name', p.username || '');
        if (!thisInstance.captionEditedByUser) thisInstance.setParam('caption', p.greeting || '');
        for (let purpose in thisInstance.sources) {
            let source = thisInstance.sources[purpose];
            if (source && p.avatar) source.avatar = p.avatar.image;
        }
    }
    if (participant.eventDispatcher) participant.eventDispatcher.on('participantInfoUpdated', onParticipantInfoUpdated);

    /**
     * Same device session came back as a new participant object (longer reconnect): keep this WebRTCUser
     * (id, settings, place in the order, scene items) and move it to the new participant.
     */
    this.bindParticipant = function (newParticipant) {
        let oldParticipant = this.participant;
        if (oldParticipant === newParticipant) return;
        if (oldParticipant && oldParticipant.eventDispatcher) oldParticipant.eventDispatcher.off('participantInfoUpdated', onParticipantInfoUpdated);
        this.participant = newParticipant;
        for (let purpose in this.sources) {
            if (this.sources[purpose]) this.sources[purpose].participant = newParticipant;
        }
        if (newParticipant.eventDispatcher) newParticipant.eventDispatcher.on('participantInfoUpdated', onParticipantInfoUpdated);
        this.tracksStale = true;
        onParticipantInfoUpdated();
        this.eventDispatcher.dispatch('participantChanged', { from: oldParticipant, to: newParticipant });
    };
}


function LayoutManager(groupSceneItem) {  // the GroupSceneItem whose rect/params the layouts are generated for
    var _layoutManagerContext = this;
    var _groupSceneItem = groupSceneItem;
    this.currentRects = [];
    this.basicGridRects = [];
    this.currentGenerator = null;

    var _size = {width:1920, height: 1080};

    this.layoutGenerator = function (layoutName, numberOfRects) {
        //log('layoutGenerator', layoutName, _groupSceneItem.rect)

        var layouts = {
            tiledStreamingLayout: function (container, count) {
                //var size = {parentWidth: _size.width, parentHeight: _size.height};
                var size = { parentWidth: _groupSceneItem.rect.width, parentHeight: _groupSceneItem.rect.height, x: _groupSceneItem.rect.x, y: _groupSceneItem.rect.y };
                return tiledStreamingLayout(size, count);
            },
            screenSharing: function (container, count) {
                var size = { parentWidth: _groupSceneItem.rect.width, parentHeight: _groupSceneItem.rect.height, x: _groupSceneItem.rect.x, y: _groupSceneItem.rect.y };

                return screenSharingLayout(count, size, true);
            },
            sideScreenSharing: function (container, count) {
                var size = { parentWidth: _groupSceneItem.rect.width, parentHeight: _groupSceneItem.rect.height, x: _groupSceneItem.rect.x, y: _groupSceneItem.rect.y };

                return sideScreenSharingLayout(count, size);
            },
            floatingScreenSharing: function (container, count) {
                var size = { parentWidth: _groupSceneItem.rect.width, parentHeight: _groupSceneItem.rect.height, x: _groupSceneItem.rect.x, y: _groupSceneItem.rect.y };

                return floatingScreenSharingLayout(count, size);
            },
            audioScreenSharing: function (container, count) {
                var size = { parentWidth: _groupSceneItem.rect.width, parentHeight: _groupSceneItem.rect.height, x: _groupSceneItem.rect.x, y: _groupSceneItem.rect.y };

                return audioScreenSharingLayout(count, size, true);
            },
            loudestFullScreen: function (container, count) {
                var size = { parentWidth: _groupSceneItem.rect.width, parentHeight: _groupSceneItem.rect.height, x: _groupSceneItem.rect.x, y: _groupSceneItem.rect.y };

                return audioScreenSharingLayout(count, size, true);
            }
        }

        /*function getCurrentLayoutRects() {
            var actualLayoutRects = [];
            for (let i in _groupSceneItem.sources) {
                if (_groupSceneItem.sources[i].sourceType != 'webrtc') continue;
                actualLayoutRects.push({
                    key: actualLayoutRects.length,
                    rect: _groupSceneItem.sources[i].rect
                });
            }
            return actualLayoutRects;
        }*/

        function getCurrentLayoutRects() {
            var actualLayoutRects = [];

            if (_layoutManagerContext.basicGridRects.length >= _layoutManagerContext.currentRects.length) {
                //if (screens.length >= _layoutManagerContext.currentRects.length) {
                for (let i in _layoutManagerContext.currentRects) {
                    //if (_screens[i].sourceType != 'webrtc') continue;
                    //let rect = _layoutManagerContext.currentRects[i].getBoundingClientRect();
                    let rect = _layoutManagerContext.currentRects[i];
                    actualLayoutRects.push({
                        key: i,
                        rect: rect
                        //rect: new DOMRect(rect.x - parentRect.x, rect.y - parentRect.y, rect.width, rect.height)
                    });
                }
            } else {
                for (let i in _groupSceneItem.sources) {
                    if (_groupSceneItem.sources[i].sourceType != 'webrtc' || !_groupSceneItem.sources[i].active) continue;
                    actualLayoutRects.push({
                        key: i,
                        rect: _groupSceneItem.sources[i].rect
                    });
                }
            }
            return actualLayoutRects;
        }

        function findClosestRectIndex(rect, rects) {
            var distance = function (x1, y1, x2, y2) {
                return Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
            }

            rects = rects.map(function (o, i) {
                return {
                    key: i,
                    rect: o
                }
            });

            if (rects.length != 0) {

                let closestRect = rects.reduce(function (prev, current, index) {
                    return (distance(current.rect.left + (current.rect.width / 2), current.rect.top + (current.rect.height / 2), rect.left + (rect.width / 2), rect.top + (rect.height / 2)) < distance(prev.rect.left + (prev.rect.width / 2), prev.rect.top + (prev.rect.height / 2), rect.left + (rect.width / 2), rect.top + (rect.height / 2))) ? current : prev;
                })

                return closestRect.key;

            } else {
                return null;
            }
        }

        function updateRealToBasicGrid(action) {
            log('updateRealToBasicGrid START', action)

            var actualLayoutRects = getCurrentLayoutRects(action);
            var basicGridRectsClone = [..._layoutManagerContext.basicGridRects];


            log('updateRealToBasicGrid updateRects', _layoutManagerContext.basicGridRects.length, _layoutManagerContext.basicGridRects);
            log('updateRealToBasicGrid updateRects', actualLayoutRects.length);

            //for(let r = _layoutManagerContext.basicGridRects.length - 1; r >= 0 ; r--){
            for (let r in actualLayoutRects) {
                let rect = actualLayoutRects[r].rect;

                log('updateRealToBasicGrid actualLayoutRectsClone', basicGridRectsClone);
                log('updateRealToBasicGrid rect', rect);

                let closestIndex = findClosestRectIndex(rect, basicGridRectsClone);

                log('updateRealToBasicGrid closestIndex1', r, closestIndex);
                log('updateRealToBasicGrid closestIndex2', rect.x, rect.y, rect.width, rect.height);
                if (basicGridRectsClone[closestIndex]) {
                    log('updateRealToBasicGrid closestIndex3 rect', basicGridRectsClone[closestIndex]);
                }

                if (closestIndex === null) continue;

                actualLayoutRects[r].rect = new DOMRect(basicGridRectsClone[closestIndex].x, basicGridRectsClone[closestIndex].y, basicGridRectsClone[closestIndex].width, basicGridRectsClone[closestIndex].height);

                /*var diffTop = Math.abs((newPositionRect.top + (newPositionRect.height / 2)) - (actualLayoutRects[closestIndex].rect.top + (actualLayoutRects[closestIndex].rect.height / 2)));
                var diffLeft = Math.abs((newPositionRect.left + (newPositionRect.width / 2)) - (actualLayoutRects[closestIndex].rect.left + (actualLayoutRects[closestIndex].rect.width / 2)));
                if ((diffTop + diffLeft) / 2 > 2) {
                    actualLayoutRects[closestIndex].rect = newPositionRect;
                }*/

                for (let c in basicGridRectsClone) {
                    if (parseInt(c) == closestIndex) {
                        basicGridRectsClone.splice(c, 1);
                    }
                }

            }

            let results = actualLayoutRects.map(function (o) {
                return o.rect;
            });

            return results;
        }

        function tiledStreamingLayout(container, count) {
            log('tiledStreamingLayout START', count, _layoutManagerContext.currentRects.length)
            let layoutIsSwitching = false;
            if (_layoutManagerContext.currentGenerator != 'tiledStreamingLayout') {
                layoutIsSwitching = true
            }

            _layoutManagerContext.currentGenerator = 'tiledStreamingLayout';


            let currentRectsNum = getCurrentLayoutRects().length;

            log('tiledStreamingLayout currentRectsNum', count, currentRectsNum, _layoutManagerContext.currentRects.length)

            if (currentRectsNum == 0 || layoutIsSwitching) {
                log('tiledStreamingLayout 0')

                _layoutManagerContext.currentRects = _layoutManagerContext.basicGridRects = build(container, count);
            } else {

                if (count > currentRectsNum) {
                    log('tiledStreamingLayout 1')

                    /* _layoutManagerContext.basicGridRects = build(container, count);
                    let numOfEls = _layoutManagerContext.basicGridRects.length - currentRectsNum;
                    let last = _layoutManagerContext.basicGridRects.slice(Math.max(_layoutManagerContext.basicGridRects.length - numOfEls, 0))
 
                    log('tiledStreamingLayout 1 last', last)
                    
                    _layoutManagerContext.currentRects = _layoutManagerContext.currentRects.concat(last);
                    
                    log('tiledStreamingLayout 1 currentRects', _layoutManagerContext.currentRects)

                    _layoutManagerContext.currentRects = updateRealToBasicGrid('add'); */

                    _layoutManagerContext.currentRects = build(container, count);


                } else if (count < currentRectsNum) {
                    log('tiledStreamingLayout 2')

                    /* _layoutManagerContext.basicGridRects = build(container, count);
                    _layoutManagerContext.currentRects = updateRealToBasicGrid('remove'); */

                    _layoutManagerContext.currentRects = build(container, count);
                } else {
                    log('tiledStreamingLayout 3')

                    /* _layoutManagerContext.basicGridRects = build(container, count);
                    _layoutManagerContext.currentRects = updateRealToBasicGrid('remove'); */

                    _layoutManagerContext.currentRects = build(container, count);
                }
            }

            return _layoutManagerContext.currentRects;

            function build() {
                log('build')
                var size = container;


                if (count == 1) {
                    return simpleGrid(count, size, 1);
                } else if (count == 2) {
                    return simpleGrid(count, size, 2);
                } else if (count == 3) {
                    return simpleGrid(count, size, 3);
                } else if (count == 4) {
                    return simpleGrid(count, size, 2);
                } else if (count == 5) {
                    return simpleGrid(count, size, 3);
                } else if (count >= 6 && count < 13) {
                    return simpleGrid(count, size, 3);
                } else {
                    return simpleGrid(count, size, 4);
                }
            }

            function getElementSizeKeepingRatio(initSize, baseSize) {
                log('getElementSizeKeepingRatio', baseSize.width, initSize.width, baseSize.height, initSize.height)
                var ratio = Math.min(baseSize.width / initSize.width, baseSize.height / initSize.height);

                return { width: Math.floor(initSize.width * ratio), height: Math.floor(initSize.height * ratio) };
            }

            function simpleGrid(count, size, perRow, rowsNum) {
                //log('simpleGrid', size, count);
                var rects = [];
                var innerMargin = _groupSceneItem.params.tiledLayoutInnerMargins != null ? parseInt(_groupSceneItem.params.tiledLayoutInnerMargins) : 0;
                var outerHorizontalMargin = _groupSceneItem.params.tiledLayoutOuterHorizontalMargins != null ? parseInt(_groupSceneItem.params.tiledLayoutOuterHorizontalMargins) : 0;
                var outerVerticalMargin = _groupSceneItem.params.tiledLayoutOuterVerticalMargins != null ? parseInt(_groupSceneItem.params.tiledLayoutOuterVerticalMargins) : 0;

                var rectHeight;
                var rectWidth = ((size.parentWidth - (innerMargin * (perRow - 1)) - (outerHorizontalMargin * 2)) / perRow);

                if (rowsNum == null) {
                    rowsNum = Math.ceil(count / perRow);
                }

                rectHeight = (size.parentHeight - (innerMargin * (rowsNum - 1)) - (outerVerticalMargin * 2)) / rowsNum;

                var isNextNewLast = false;
                var rowItemCounter = 1;
                var i;
                for (i = 1; i <= count; i++) {
                    log('simpleGrid for', currentRow, rowsNum, i);

                    var prevRect = rects[rects.length - 1] ? rects[rects.length - 1] : new DOMRect(size.x, size.y, 0, 0);
                    var currentRow = isNextNewLast ? rowsNum : Math.ceil(i / perRow);
                    var isNextNewRow = rowItemCounter == perRow;
                    isNextNewLast = isNextNewLast == true ? true : isNextNewRow && currentRow + 1 == rowsNum;

                    let x, y;
                    if (rowItemCounter == 1) {
                        if (rects.length == 0) {
                            y = (prevRect.y + prevRect.height) + outerVerticalMargin;
                        } else {
                            y = (prevRect.y + prevRect.height) + innerMargin;
                        }
                        x = size.x + outerHorizontalMargin;
                    } else {
                        y = prevRect.y;
                        x = prevRect.x + prevRect.width + innerMargin;
                    }
                    log('simpleGrid for y', y, i);

                    var rect = new DOMRect(x, y, rectWidth, rectHeight);

                    rects.push(rect);

                    if (rowItemCounter == perRow) {
                        rowItemCounter = 1;
                    } else rowItemCounter++;
                }

                log('simpleGrid rects', rects, rects.length);

                return rects;
                let rcts = centralizeRects(rects);
                log('simpleGrid centralizeRects', rcts, rcts.length);

                return rcts;
            }

            function getRectsRows(rects) {
                var rows = {};
                var i, count = rects.length;
                for (i = 0; i < count; i++) {
                    var rect = rects[i];

                    if (rows[rect.top] == null) rows[rect.top] = [];

                    rows[rect.top].push({ indx: i, top: rect.top, rect: rect, side: 'none' });

                }

                var rowsArray = [];
                for (let property in rows) {
                    if (rows.hasOwnProperty(property)) {
                        rowsArray.push(rows[property]);
                    }
                }

                return rowsArray;
            }

            function centralizeRects(rects) {

                var centerX = container.x + container.parentWidth / 2;
                var centerY = container.y + container.parentHeight / 2;

                var minY = Math.min.apply(Math, rects.map(function (r) { return r.y; }));
                var maxY = Math.max.apply(Math, rects.map(function (r) { return r.y + r.height; }));

                var sortedRows = getRectsRows(rects);
                log('centralizeRects sortedRows', sortedRows)

                var alignedRects = []
                for (let r in sortedRows) {
                    let row = sortedRows[r].map(function (r) { return r.rect; });
                    var rowMinX = Math.min.apply(Math, row.map(function (r) { return r.x; }));
                    var rowMaxX = Math.max.apply(Math, row.map(function (r) { return r.x + r.width; }));
                    var rowTotalWidth = rowMaxX - rowMinX;
                    log('centralizeRects rowTotalWidth', rowMinX, rowMaxX, rowTotalWidth)
                    log('centralizeRects centerX', centerX)
                    var newXPosition = centerX - (rowTotalWidth / 2);
                    log('centralizeRects newXPosition', newXPosition)

                    var moveAllRectsOn = newXPosition - rowMinX;

                    for (let s = 0; s < row.length; s++) {
                        alignedRects.push(new DOMRect(row[s].left + moveAllRectsOn, row[s].top, row[s].width, row[s].height));
                    }
                }

                var totalHeight = maxY - minY;

                var newTopPosition = centerY - (totalHeight / 2);
                var moveAllRectsOn = newTopPosition - minY;
                for (let s = 0; s < alignedRects.length; s++) {
                    alignedRects[s] = new DOMRect(alignedRects[s].left, alignedRects[s].top + moveAllRectsOn, alignedRects[s].width, alignedRects[s].height);
                }

                return alignedRects;
            }
        }

        function screenSharingLayout(count, size, maximized) {
            log('screenSharingLayout START')
            _layoutManagerContext.currentGenerator = 'screenSharingLayout';
            var rects = [];

            if (maximized) {
                var mainScreenRect = new DOMRect(size.x, size.y, size.parentWidth, size.parentHeight);
                rects.push(mainScreenRect);
                count--;
            }

            var rectWidth, rectHeight;
            if (_size.width > _size.height) {
                rectHeight = _size.height / 100 * 15.5;
                rectWidth = rectHeight / 9 * 16;
            } else {
                rectWidth = _size.width / 100 * 16.5;
                rectHeight = rectWidth / 16 * 9;
            }
            var spaceBetween = 10;
            var totalRects = (size.parentWidth * (size.parentHeight - 66)) / ((rectWidth + spaceBetween) * (rectHeight + spaceBetween));
            var perCol = Math.floor((size.parentHeight - 66) / (rectHeight + spaceBetween));
            var perRow = Math.floor(size.parentWidth / (rectWidth + spaceBetween));

            var side = 'right'
            var isNextNewLast = false;
            var createNewColOnRight = null;
            var createNewColOnLeft = null;
            var latestRightRect = null;
            var latestLeftRect = null;
            var colItemCounter = 1;
            var leftSideCounter = 0;
            var rightSideCounter = 0;
            var i;
            for (i = 1; i <= count; i++) {
                var firstRect = new DOMRect(size.parentWidth, size.parentHeight - 66, rectWidth, rectHeight)
                var prevRect = rects.length > 1 ? rects[rects.length - 2] : firstRect;
                var currentCol = isNextNewLast ? perRow : Math.ceil(i / perCol);
                var isNextNewCol = colItemCounter == perCol;
                isNextNewLast = isNextNewLast == true ? true : isNextNewCol && currentCol + 1 == perRow;

                var x, y, rect, prevRect;
                if (side == "right") {
                    prevRect = latestRightRect;
                    if (rightSideCounter > 0 && !createNewColOnRight) {
                        y = prevRect.y - (rectHeight + spaceBetween);
                        x = prevRect.x;
                    } else if (createNewColOnRight) {
                        y = size.y + ((size.parentHeight - 66) - (rectHeight + spaceBetween));
                        x = prevRect.x - (rectWidth + spaceBetween);
                        createNewColOnRight = false;
                    } else {
                        y = size.y + ((size.parentHeight - 66) - (rectHeight + spaceBetween));
                        x = size.x + (size.parentWidth - (rectWidth + spaceBetween));
                    }
                    rightSideCounter++;

                    rect = new DOMRect(x, y, rectWidth, rectHeight);
                    latestRightRect = rect;

                    side = 'left';

                    if (rightSideCounter % perCol == 0) {
                        createNewColOnRight = true;
                    }
                } else {
                    prevRect = latestLeftRect;
                    if (leftSideCounter > 0 && !createNewColOnLeft) {
                        y = prevRect.y - (rectHeight + spaceBetween);
                        x = prevRect.x;
                    } else if (createNewColOnLeft) {
                        y = size.y + ((size.parentHeight - 66) - (rectHeight + spaceBetween));
                        x = prevRect.x + prevRect.width + spaceBetween;
                        createNewColOnLeft = false;
                    } else {
                        y = size.y + ((size.parentHeight - 66) - (rectHeight + spaceBetween));
                        x = size.x + spaceBetween;
                    }
                    leftSideCounter++;

                    rect = new DOMRect(x, y, rectWidth, rectHeight);
                    latestLeftRect = rect;

                    side = 'right';

                    if (leftSideCounter % perCol == 0) {
                        createNewColOnLeft = true;
                    }
                }

                rects.push(rect);

                if (isNextNewCol) {
                    colItemCounter = 1;
                } else colItemCounter++;
            }

            return rects;
        }

        function audioScreenSharingLayout(count, size, maximized) {
            var initCount = count;
            //log('audioScreenSharingLayout START', count)
            _layoutManagerContext.currentGenerator = 'audioScreenSharingLayout';
            var rects = [];

            if (maximized) {
                var mainScreenRect = new DOMRect(size.x, size.y, size.parentWidth, size.parentHeight);
                rects.push(mainScreenRect);
                count--;
            }

            var rectWidth, rectHeight;
            if (_size.width > _size.height) {
                rectHeight = _size.height / 100 * 15.5;
                rectWidth = rectHeight / 9 * 16;
            } else {
                rectWidth = _size.width / 100 * 16.5;
                rectHeight = rectWidth / 16 * 9;
            }


            var spaceBetween = 10;
            //var totalRects = (size.parentWidth * size.parentHeight) / ((rectWidth + spaceBetween) * (rectHeight + spaceBetween));
            var perCol = Math.floor(size.parentHeight / (rectHeight + spaceBetween));
            var perRow = Math.floor(size.parentWidth / (rectWidth + spaceBetween));
            var oneSidePerRow = Math.floor((size.parentWidth / 100 * 20) / (rectWidth + spaceBetween));
            var totalRects = (oneSidePerRow * perCol) * 2;

            if (totalRects < count) {
                var newPerCol, newPerRow, newOneSidePerRow, newTotalRects;
                var newRectWidth = rectWidth;
                var newRectHeight = rectHeight;
                var ratio = rectWidth / rectHeight;
                function decrementSize() {
                    if (newRectWidth <= 0 || newRectHeight <= 0) return;
                    newRectWidth = newRectWidth - 1;
                    newRectHeight = newRectWidth / ratio;
                    newPerCol = Math.floor(size.parentHeight / (newRectHeight + spaceBetween));
                    newPerRow = Math.floor(size.parentWidth / (newRectWidth + spaceBetween));
                    newOneSidePerRow = Math.floor((size.parentWidth / 100 * 20) / (newRectWidth + spaceBetween));

                    newTotalRects = (newOneSidePerRow * newPerCol) * 2;

                    if (newTotalRects < count) {
                        decrementSize();
                    }
                }

                decrementSize()
                perCol = newPerCol;
                perRow = newPerRow;
                totalRects = newTotalRects;
                rectWidth = newRectWidth;
                rectHeight = newRectHeight;
            }


            var createNewRow = null;
            var latestRect = null;
            var rowItemCounter = 0;
            var i;
            for (i = 1; i <= count; i++) {
                var firstRect = new DOMRect(size.parentWidth, size.parentHeight, rectWidth, rectHeight)
                var prevRect = rects.length > 1 ? rects[rects.length - 2] : firstRect;
                var currentRow = Math.ceil(i / perRow);

                var x, y, rect, prevRect;
                prevRect = latestRect;
                if (rowItemCounter > 0 && !createNewRow) {
                    y = prevRect.y;
                    x = prevRect.x - (rectWidth + spaceBetween);
                } else if (createNewRow) {
                    y = prevRect.y - (rectHeight + spaceBetween);
                    x = size.x + (size.parentWidth - (rectWidth + spaceBetween));
                    createNewRow = false;
                } else {
                    y = size.y + (size.parentHeight - (rectHeight + spaceBetween));
                    x = size.x + (size.parentWidth - (rectWidth + spaceBetween));
                }
                rowItemCounter++;

                rect = new DOMRect(x, y, rectWidth, rectHeight);
                latestRect = rect;

                if (rowItemCounter % perRow == 0) {
                    createNewRow = true;
                }

                rects.push(rect);
            }

            return rects;
        }

        function floatingScreenSharingLayout(count, size) {

            _layoutManagerContext.currentGenerator = 'floatingScreenSharing';

            let cameraRectWidth = size.parentWidth / 100 * 60;
            let cameraRect = new DOMRect(size.x, size.y, cameraRectWidth, size.parentHeight);

            let screensharingWidth = size.parentWidth / 100 * 47;
            let screensharingHeight = screensharingWidth / 16 * 9;
            let screensharingX = size.x + size.parentWidth - screensharingWidth - (size.parentWidth / 100 * 0.7);
            let screensharingY = (size.y + (size.parentHeight / 2)) - (screensharingHeight / 2);
            let screensharingRect = new DOMRect(screensharingX, screensharingY, screensharingWidth, screensharingHeight);
            let loudestHeight = size.parentHeight - screensharingRect.bottom;
            let loudestWidth = loudestHeight / 9 * 16;
            let loudestUserRect = new DOMRect(cameraRect.x + cameraRect.width, screensharingY + screensharingHeight, loudestWidth, loudestHeight);
            return [screensharingRect, cameraRect, loudestUserRect];
        }

        function sideScreenSharingLayout(count, size) {
            log('sideScreenSharingLayout START', count, _layoutManagerContext.currentRects.length, _layoutManagerContext.currentGenerator)
            var spaceBetween = 22;

            if (_layoutManagerContext.currentGenerator != 'sideScreenSharingLayout') {
                log('sideScreenSharingLayout reset currentRects')

                _layoutManagerContext.currentRects = [];
            }
            _layoutManagerContext.currentGenerator = 'sideScreenSharingLayout';

            let currentRectsNum = getCurrentLayoutRects().length;

            if (currentRectsNum == 0) {

                log('sideScreenSharingLayout if0')
                _layoutManagerContext.currentRects = build();
            } else {

                log('sideScreenSharingLayout if1.0', currentRectsNum)
                if (count > currentRectsNum) {
                    log('sideScreenSharingLayout if1.2')

                    _layoutManagerContext.basicGridRects = build();
                    let numOfEls = _layoutManagerContext.basicGridRects.length - currentRectsNum;

                    let last = _layoutManagerContext.basicGridRects.slice(Math.max(_layoutManagerContext.basicGridRects.length - numOfEls, 0))

                    log('tiledStreamingLayout 1 last', last)
                    log('tiledStreamingLayout 1 before', _layoutManagerContext.currentRects.length, _layoutManagerContext.basicGridRects.length)

                    _layoutManagerContext.currentRects = updateRealToBasicGrid();
                    log('tiledStreamingLayout 1 after', _layoutManagerContext.currentRects.length, _layoutManagerContext.basicGridRects.length)

                    _layoutManagerContext.currentRects = _layoutManagerContext.currentRects.concat(last);
                    log('tiledStreamingLayout 1 after 2', _layoutManagerContext.currentRects.length, _layoutManagerContext.basicGridRects.length)

                    log('tiledStreamingLayout 1 currentRects', _layoutManagerContext.currentRects)


                    /* _layoutManagerContext.basicGridRects = build();
                    let numOfEls = _layoutManagerContext.basicGridRects.length - currentRectsNum;
                    let last = _layoutManagerContext.basicGridRects.slice(Math.max(_layoutManagerContext.basicGridRects.length - numOfEls, 0))

                    let updatedRects = updateRealToBasicGrid();
                    _layoutManagerContext.currentRects = updatedRects.concat(last); */

                } else if (count < currentRectsNum) {
                    log('sideScreenSharingLayout if')
                    _layoutManagerContext.basicGridRects = build();
                    //_layoutManagerContext.currentRects = updateRealToBasicGrid();
                    _layoutManagerContext.currentRects = _layoutManagerContext.basicGridRects;
                } else {
                    log('sideScreenSharingLayout 3')

                    _layoutManagerContext.basicGridRects = build();
                    //_layoutManagerContext.currentRects = updateRealToBasicGrid();
                    _layoutManagerContext.currentRects = _layoutManagerContext.basicGridRects;
                }
            }

            return _layoutManagerContext.currentRects;

            function build() {

                log('build')
                let innerContainerWidth = size.parentWidth - spaceBetween * 2;
                let innerContainerHeight = innerContainerWidth / 16 * 8;

                let sideWidth = size.parentWidth / 100 * (count == 5 ? 45 : 40);
                let sideSize = { parentWidth: sideWidth, parentHeight: innerContainerHeight + (spaceBetween * 2), x: size.x, y: size.y };
                let rects = [];
                if (count - 1 == 1) {
                    rects = simpleGrid(count - 1, sideSize, 1, 1);
                } else if (count - 1 == 2) {
                    rects = simpleGrid(count - 1, sideSize, 1, 2, true);
                } else if (count - 1 == 3) {
                    rects = simpleGrid(count - 1, sideSize, 1, 3, true);
                } else if (count - 1 == 4) {
                    rects = simpleGrid(count - 1, sideSize, 2, 2);
                } else if (count - 1 == 5) {
                    rects = simpleGrid(count - 1, sideSize, 2, null, true);
                } else if (count - 1 >= 6 && count - 1 <= 9) {
                    rects = simpleGrid(count - 1, sideSize, 2, null, true);
                } else if (count - 1 > 9 && count - 1 < 11) {
                    rects = simpleGrid(count - 1, sideSize, 2, null, true);
                } else {
                    rects = simpleGrid(count - 1, sideSize, 3, null, true);
                }
                log('build: rects 1', rects.length)

                log('innerContainerHeight', innerContainerHeight, size.parentHeight - (spaceBetween * 2))

                if (innerContainerHeight > size.parentHeight - (spaceBetween * 2)) {
                    innerContainerHeight = size.parentHeight - (spaceBetween * 2);
                }

                if (count == 1) {
                    var mainScreen = new DOMRect(size.x + spaceBetween, size.y + spaceBetween, innerContainerWidth, innerContainerHeight);
                    rects.unshift(mainScreen);
                } else {
                    var minX = Math.min.apply(Math, rects.map(function (rect) { return rect.x; }));
                    var maxX = Math.max.apply(Math, rects.map(function (rect) { return rect.x + rect.width; }));
                    log('maxX', rects, maxX)
                    var mainScreen = new DOMRect(maxX + spaceBetween, size.y + spaceBetween, innerContainerWidth - (maxX - size.x), innerContainerHeight);
                    rects.unshift(mainScreen);
                }
                log('build: rects 2', rects[0], rects[1])

                //return rects;
                return centralizeRectsVertically(rects);
            }

            function simpleGrid(count, size, perRow, rowsNum, asSquares) {
                log('simpleGrid START', count);
                //log('simpleGrid container size', size.parentWidth, size.parentHeight);
                var rects = [];
                var spaceBetween = 22;
                var rectHeight;
                var rectWidth = (size.parentWidth / perRow) - (spaceBetween * (perRow));

                //log('simpleGrid (rectWidth * perRow', rectWidth, perRow, size.parentWidth, ((rectWidth * perRow) / size.parentWidth) * 100);
                // if(((rectWidth * perRow) / size.parentWidth) * 100 > 24 ) rectWidth = size.parentWidth / 100 * 24;

                if (rowsNum == null) {
                    //log('simpleGrid if1');

                    let primaryRectHeight = size.parentHeight / Math.ceil(count / perRow)
                    rowsNum = Math.floor(size.parentHeight / (primaryRectHeight));
                    if (rowsNum == 0) rowsNum = 1;
                    log('simpleGrid if1 primaryRectHeight', primaryRectHeight, rowsNum);
                    rectHeight = (size.parentHeight - (spaceBetween * rowsNum) - spaceBetween) / rowsNum;
                } else {
                    log('simpleGrid if2');
                    rectHeight = (size.parentHeight - (spaceBetween * rowsNum) - spaceBetween) / rowsNum;
                }
                //log('simpleGrid rect size0', rectWidth, rectHeight);

                //log('simpleGrid (rectWidth * perRow', rectWidth, perRow, size.parentWidth, ((rectWidth * perRow) / size.parentWidth) * 100);
                let rectSize = Math.min(rectWidth, rectHeight);
                //if(((rectSize * perRow) / size.parentWidth) * 100 > 40 ) rectSize = (size.parentWidth / 100 * 40) / perRow;

                if (asSquares) {
                    var newRectSize = getElementSizeKeepingRatio({
                        width: 500,
                        height: 500
                    }, { width: rectSize, height: rectSize })

                    rectWidth = newRectSize.width;
                    rectHeight = newRectSize.height;
                }

                //log('simpleGrid rect size1', rectWidth, rectHeight);

                if (rowsNum == null) rowsNum = Math.floor(size.parentHeight / (rectHeight + spaceBetween));
                //log('simpleGrid 1', size.parentHeight, rectHeight, rectHeight + spaceBetween);

                var isNextNewLast = false;
                var rowItemCounter = 1;
                var i;
                for (i = 1; i <= count; i++) {
                    //log('simpleGrid for', currentRow, rowsNum);

                    var prevRect = rects[rects.length - 1] ? rects[rects.length - 1] : new DOMRect(size.x, size.y, 0, 0);
                    var currentRow = isNextNewLast ? rowsNum : Math.ceil(i / perRow);
                    var isNextNewRow = rowItemCounter == perRow;
                    isNextNewLast = isNextNewLast == true ? true : isNextNewRow && currentRow + 1 == rowsNum;

                    if (rowItemCounter == 1) {
                        var y = (prevRect.y + prevRect.height) + spaceBetween;
                        var x = size.x + spaceBetween;
                    } else {
                        var y = prevRect.y;
                        var x = prevRect.x + prevRect.width + spaceBetween;
                    }

                    var rect = new DOMRect(x, y, rectWidth, rectHeight);

                    rects.push(rect);

                    if (rowItemCounter == perRow) {
                        rowItemCounter = 1;
                    } else rowItemCounter++;
                }


                //log('simpleGrid rects', rects);



                //return centralizeRects(rects);
                return rects;
            }

            function getRectsRows(rects) {
                var rows = {};
                var i, count = rects.length;
                for (i = 0; i < count; i++) {
                    var rect = rects[i];

                    if (rows[rect.top] == null) rows[rect.top] = [];

                    rows[rect.top].push({ indx: i, top: rect.top, rect: rect, side: 'none' });

                }

                var rowsArray = [];
                for (var property in rows) {
                    if (rows.hasOwnProperty(property)) {
                        rowsArray.push(rows[property]);
                    }
                }

                return rowsArray;
            }

            function centralizeRects(rects) {

                var centerX = size.parentWidth / 2;
                var centerY = size.parentHeight / 2;

                var minY = Math.min.apply(Math, rects.map(function (r) { return r.y; }));
                var maxY = Math.max.apply(Math, rects.map(function (r) { return r.y + r.height; }));

                var sortedRows = getRectsRows(rects);
                log('centralizeRects sortedRows', sortedRows)

                var alignedRects = []
                for (let r in sortedRows) {
                    let row = sortedRows[r].map(function (r) { return r.rect; });
                    var rowMinX = Math.min.apply(Math, row.map(function (r) { return r.x; }));
                    var rowMaxX = Math.max.apply(Math, row.map(function (r) { return r.x + r.width; }));
                    var rowTotalWidth = rowMaxX - rowMinX;
                    log('centralizeRects rowTotalWidth', rowMinX, rowMaxX, rowTotalWidth)
                    log('centralizeRects centerX', centerX)
                    var newXPosition = centerX - (rowTotalWidth / 2);
                    log('centralizeRects newXPosition', newXPosition)

                    var moveAllRectsOn = newXPosition - rowMinX;

                    for (let s = 0; s < row.length; s++) {
                        alignedRects.push(new DOMRect(row[s].left + moveAllRectsOn, row[s].top, row[s].width, row[s].height));
                    }
                }

                var totalHeight = maxY - minY;

                var newTopPosition = centerY - (totalHeight / 2);
                var moveAllRectsOn = newTopPosition - minY;
                for (let s = 0; s < alignedRects.length; s++) {
                    alignedRects[s] = new DOMRect(alignedRects[s].left, alignedRects[s].top + moveAllRectsOn, alignedRects[s].width, alignedRects[s].height);
                }

                return alignedRects;
            }

            function centralizeRectsVertically(rects) {

                var centerY = size.parentHeight / 2;

                var minY = Math.min.apply(Math, rects.map(function (r) { return r.y; }));
                var maxY = Math.max.apply(Math, rects.map(function (r) { return r.y + r.height; }));

                var sortedRows = getRectsRows(rects);
                log('centralizeRects sortedRows', sortedRows)

                var totalHeight = maxY - minY;

                var newTopPosition = size.y + (centerY - (totalHeight / 2));
                var moveAllRectsOn = newTopPosition - minY;
                for (let s = 0; s < rects.length; s++) {
                    rects[s] = new DOMRect(rects[s].left, rects[s].top + moveAllRectsOn, rects[s].width, rects[s].height);
                }

                return rects;
            }

            function getElementSizeKeepingRatio(initSize, baseSize) {
                log('getElementSizeKeepingRatio', baseSize.width, initSize.width, baseSize.height, initSize.height)
                var ratio = Math.min(baseSize.width / initSize.width, baseSize.height / initSize.height);

                return { width: Math.floor(initSize.width * ratio), height: Math.floor(initSize.height * ratio) };
            }
        }

        return layouts[layoutName](new DOMRect(0, 0, _size.width, _size.height), numberOfRects);
    }

}



function EventSystem() {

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

    var destroy = function () {
        events = {};
    }

    return {
        dispatch: dispatch,
        on: on,
        off: off,
        destroy: destroy
    }
}

function easeInOutCubic(t) {
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}


// z boost for items whose rect is animating. Smaller than the gap between z bands (1000),
// so a moving tile passes over still tiles but never over a higher band (presenter camera, overlay).
const Z_MOVING_BOOST = 500;

const SCENE_TRANSITION_DURATION = 500; // ms; TweenItems and the _transitionData cleanup timer use the same value

// rect a scene item shows by itself (its own layout animation), ignoring any scene-transition override
function presentationRect(item) {
  return (item.visual && item.visual.rect) || item.rect;
}

function rectsEqual(a, b) {
  if (a == null || b == null) return a == b;
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5
      && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
}

function rectCenterDist2(a, b) {
  const dx = (a.x + a.width / 2) - (b.x + b.width / 2);
  const dy = (a.y + a.height / 2) - (b.y + b.height / 2);
  return dx * dx + dy * dy;
}

/**
 * Re-sort, in place, each contiguous run of webrtc-group items in a scene's visualSources by currentZ().
 * visualSources is drawn from the end to index 0, so the highest z goes first (drawn last = on top).
 * Called every frame because z changes during animations (mid-way depth switch, moving boost).
 */
function sortGroupItemsByZ(list) {
  let i = 0;
  while (i < list.length) {
    const g = list[i].parentGroup;
    if (!g || !g.items || typeof list[i].currentZ !== 'function') { i++; continue; }
    let j = i + 1;
    while (j < list.length && list[j].parentGroup === g) j++;
    if (j - i > 1) {
      const run = list.slice(i, j).map(function (it) { return { it: it, z: it.currentZ() }; });
      run.sort(function (a, b) { return b.z - a.z; });
      for (let k = 0; k < run.length; k++) list[i + k] = run[k].it;
    }
    i = j;
  }
}

// plain {x, y, width, height} copy; works for objects with getter-based x/y/width/height too
// (object spread would only copy own enumerable props, e.g. _x/_y)
function copyRect(r) {
  return r == null ? null : { x: r.x, y: r.y, width: r.width, height: r.height };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRect(from, to, t) {
  return {
    x:      lerp(from.x,      to.x,      t),
    y:      lerp(from.y,      to.y,      t),
    width:  lerp(from.width,  to.width,  t),
    height: lerp(from.height, to.height, t),
  };
}

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).replace(/\./g, "");
}