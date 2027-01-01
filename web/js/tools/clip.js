(function (Q, $) {
    /**
     * Media Tools
     * @module Media-tools
     * @main
     */
    var Streams = Q.Streams;

    var _icons = {
        settings: '<svg version="1.1" id="svg69" xml:space="preserve" width="682.66669" height="682.66669" viewBox="0 0 682.66669 682.66669" xmlns="http://www.w3.org/2000/svg" xmlns:svg="http://www.w3.org/2000/svg"><defs id="defs73"><clipPath clipPathUnits="userSpaceOnUse" id="clipPath83"><path d="M 0,512 H 512 V 0 H 0 Z" id="path81" /></clipPath></defs><g id="g75" transform="matrix(1.3333333,0,0,-1.3333333,0,682.66667)"><g id="g77"><g id="g79" clip-path="url(#clipPath83)"><g id="g85" transform="translate(256,334.6665)"><path d="m 0,0 c -43.446,0 -78.667,-35.22 -78.667,-78.667 0,-43.446 35.221,-78.666 78.667,-78.666 43.446,0 78.667,35.22 78.667,78.666 C 78.667,-35.22 43.446,0 0,0 Z m 220.802,-22.53 -21.299,-17.534 c -24.296,-20.001 -24.296,-57.204 0,-77.205 l 21.299,-17.534 c 7.548,-6.214 9.497,-16.974 4.609,-25.441 l -42.057,-72.845 c -4.889,-8.467 -15.182,-12.159 -24.337,-8.729 l -25.835,9.678 c -29.469,11.04 -61.688,-7.561 -66.862,-38.602 l -4.535,-27.213 c -1.607,-9.643 -9.951,-16.712 -19.727,-16.712 h -84.116 c -9.776,0 -18.12,7.069 -19.727,16.712 l -4.536,27.213 c -5.173,31.041 -37.392,49.642 -66.861,38.602 l -25.834,-9.678 c -9.156,-3.43 -19.449,0.262 -24.338,8.729 l -42.057,72.845 c -4.888,8.467 -2.939,19.227 4.609,25.441 l 21.3,17.534 c 24.295,20.001 24.295,57.204 0,77.205 l -21.3,17.534 c -7.548,6.214 -9.497,16.974 -4.609,25.441 l 42.057,72.845 c 4.889,8.467 15.182,12.159 24.338,8.729 l 25.834,-9.678 c 29.469,-11.04 61.688,7.561 66.861,38.602 l 4.536,27.213 c 1.607,9.643 9.951,16.711 19.727,16.711 h 84.116 c 9.776,0 18.12,-7.068 19.727,-16.711 l 4.535,-27.213 c 5.174,-31.041 37.393,-49.642 66.862,-38.602 l 25.835,9.678 c 9.155,3.43 19.448,-0.262 24.337,-8.729 L 225.411,2.911 c 4.888,-8.467 2.939,-19.227 -4.609,-25.441 z" style="fill:none;stroke:#000000;stroke-width:40;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:10;stroke-dasharray:none;stroke-opacity:1" id="path87" /></g></g></g></g></svg>',
        call: '<svg version="1.1" id="Capa_1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px"  viewBox="0 0 480.56 480.56" style="enable-background:new 0 0 480.56 480.56;" xml:space="preserve"> <g>  <g>  <path d="M365.354,317.9c-15.7-15.5-35.3-15.5-50.9,0c-11.9,11.8-23.8,23.6-35.5,35.6c-3.2,3.3-5.9,4-9.8,1.8  c-7.7-4.2-15.9-7.6-23.3-12.2c-34.5-21.7-63.4-49.6-89-81c-12.7-15.6-24-32.3-31.9-51.1c-1.6-3.8-1.3-6.3,1.8-9.4  c11.9-11.5,23.5-23.3,35.2-35.1c16.3-16.4,16.3-35.6-0.1-52.1c-9.3-9.4-18.6-18.6-27.9-28c-9.6-9.6-19.1-19.3-28.8-28.8  c-15.7-15.3-35.3-15.3-50.9,0.1c-12,11.8-23.5,23.9-35.7,35.5c-11.3,10.7-17,23.8-18.2,39.1c-1.9,24.9,4.2,48.4,12.8,71.3  c17.6,47.4,44.4,89.5,76.9,128.1c43.9,52.2,96.3,93.5,157.6,123.3c27.6,13.4,56.2,23.7,87.3,25.4c21.4,1.2,40-4.2,54.9-20.9  c10.2-11.4,21.7-21.8,32.5-32.7c16-16.2,16.1-35.8,0.2-51.8C403.554,355.9,384.454,336.9,365.354,317.9z"/>  <path d="M346.254,238.2l36.9-6.3c-5.8-33.9-21.8-64.6-46.1-89c-25.7-25.7-58.2-41.9-94-46.9l-5.2,37.1  c27.7,3.9,52.9,16.4,72.8,36.3C329.454,188.2,341.754,212,346.254,238.2z"/>  <path d="M403.954,77.8c-42.6-42.6-96.5-69.5-156-77.8l-5.2,37.1c51.4,7.2,98,30.5,134.8,67.2c34.9,34.9,57.8,79,66.1,127.5  l36.9-6.3C470.854,169.3,444.354,118.3,403.954,77.8z"/>  </g> </g> </svg>',
        hungUp: '<svg version="1.1" x="0px" y="0px" width="90.182373" height="62.977245" viewBox="-0.067 -0.378 90.182373 62.977245" enable-background="new -0.067 -0.378 101 101" xml:space="preserve" id="svg66" xmlns="http://www.w3.org/2000/svg" xmlns:svg="http://www.w3.org/2000/svg"> <defs id="defs58"> </defs> <path fill="#FFFFFF" d="M 40.67337,-0.345341 C -5.9408979,0.549606 -0.37124761,23.629725 0.69580429,27.016099 1.8415328,32.774245 6.252342,35.655777 10.727075,34.024876 l 8.516746,-2.66681 c 4.589471,-1.673518 7.500506,-7.916837 6.499018,-13.947073 l -0.190135,-1.140812 c 15.486185,-4.382944 28.839905,-3.256885 39.261281,-0.357323 l -0.08523,0.486812 c -0.996571,6.030236 1.911187,12.275194 6.503935,13.950351 l 8.513468,3.547005 c 3.850238,1.404706 7.648025,-1.299803 9.365798,-5.622101 0.02295,0.01967 0.03442,0.03442 0.03442,0.03442 0,0 0.23603,-0.581879 0.473699,-1.57845 0.01967,-0.07704 0.03442,-0.16391 0.05409,-0.239308 0.03606,-0.183579 0.07704,-0.372075 0.116376,-0.576962 0.02459,-0.114737 0.05081,-0.224556 0.07376,-0.342571 l -0.0098,-0.0066 C 91.100177,18.219067 89.816765,-1.282904 40.67337,-0.345341 Z" style="fill:#d40000;stroke-width:1.6391" id="path62" /> <path fill="#FFFFFF" d="m 58.354305,43.518523 -9.001918,3.555201 V 26.230971 c 0,-0.396661 -0.321263,-0.719563 -0.717924,-0.719563 H 41.41752 c -0.399939,0 -0.721202,0.321263 -0.721202,0.719563 V 47.070446 L 31.69276,43.516884 c -0.299955,-0.121293 -0.647443,-0.02131 -0.842496,0.234391 -0.09671,0.131128 -0.142601,0.283564 -0.142601,0.440917 0,0.152436 0.04917,0.30815 0.149158,0.440917 l 13.596306,17.680935 c 0.136045,0.180301 0.349128,0.285203 0.573684,0.285203 0.224556,0 0.437639,-0.104902 0.572045,-0.285203 L 59.196801,44.633109 c 0.198331,-0.265534 0.198331,-0.617939 0.0016,-0.876917 -0.195052,-0.260616 -0.542541,-0.357323 -0.844135,-0.237669 z" style="fill:#d40000;stroke-width:1.6391" id="path64" /></svg>'
    };
    /**
     * Wraps a description element's content in a 2-line-clamp/expand
     * toggle, for the 'playerOnly' layout's about card (ported from
     * /var/www/Unaligned/web/js/tools/Media/clip.js's own
     * setupExpandableText() -- same class names/technique: a collapsed/
     * expanded class pair toggling -webkit-line-clamp on the text, not
     * an animated height transition).
     * @method _setupExpandableDescription
     * @private
     * @param {jQuery} $el
     */
    function _setupExpandableDescription($el) {
        var fullHtml = $el.html();
        var $wrapper = $('<div class="Media_episode_desc_wrapper Media_episode_desc_collapsed">');
        var $text = $('<div class="Media_episode_desc_text">').html(fullHtml);
        var $toggle = $('<span class="Media_episode_desc_toggle">').text('...more');
        $wrapper.append($text, $toggle);
        $el.empty().append($wrapper);

        $toggle.on(Q.Pointer.fastclick, function () {
            var collapsed = $wrapper.hasClass('Media_episode_desc_collapsed');
            $wrapper.toggleClass('Media_episode_desc_collapsed', !collapsed)
                .toggleClass('Media_episode_desc_expanded', collapsed);
            $toggle.text(collapsed ? 'show less' : '...more');
        });

        updateToggleVisibility();
        $(window).on('resize', updateToggleVisibility);

        function updateToggleVisibility() {
            var isOverflowing = $text[0].scrollHeight > $text[0].clientHeight + 1;
            $toggle.css('display', isOverflowing ? 'inline' : 'none');
        }
    }

    /**
     * Format a count as an abbreviated string ("696K", "2.3M"), for the
     * 'playerOnly' layout's "<N> views" line. Matches Media/episode/
     * preview.js's own private _formatCount() exactly -- that function
     * isn't exported for reuse elsewhere, so this is a copy, not a
     * shared call.
     * @method _formatViewsCount
     * @private
     * @param {Number} count
     * @return {String}
     */
    function _formatViewsCount(count) {
        count = Math.max(0, Math.round(count || 0));
        if (count < 1000) {
            return String(count);
        }
        if (count < 1000000) {
            return (Math.round(count / 100) / 10) + 'K';
        }
        return (Math.round(count / 100000) / 10) + 'M';
    }

    /**
     * Interface for rendering clip
     * @class Media clip
     * @constructor
     */
    Q.Tool.define("Media/clip", function(options) {
        var tool = this;
        var state = this.state;
        var userId = Q.Users.loggedInUserId();
        var $toolElement = $(this.element);
        tool.hostsUsers = Q.getObject("hosts", Q.Media) || [];
        tool.screenersUsers = Q.getObject("screeners", Q.Media) || [];

        if (!state.publisherId) {
            throw new Q.Error("Media/clip tool: missing options.publisherId");
        }
        if (!state.streamName) {
            throw new Q.Error("Media/clip tool: missing options.streamName");
        }

        // Offline (no Drops currently serving this episode) -- see
        // Media_clip_response_column's own "isOffline" handling, which sets
        // this instead of letting the normal Streams.get.force(...) fetch
        // below run (it would just fail silently for any non-owner here,
        // the exact same way it already does for the unrelated "Private"
        // video case: Streams_Stream::exportArray() returns {} once
        // testReadLevel('see') fails, see that function's own closedTime
        // short-circuit, so Media/clip.js would never even learn the
        // episode's title to show a message around). PHP hands over the
        // bare minimum (title/description) it already has unrestricted
        // access to, since the client has no other way to get it.
        var unavailable = Q.getObject("Media.clip.unavailable", Q.plugins);
        if (unavailable
        && unavailable.publisherId === state.publisherId
        && unavailable.streamName === state.streamName) {
            return tool.renderUnavailable(unavailable);
        }

        $toolElement.attr("data-visualization", "clip");

        var pipe = new Q.pipe(['stream', 'webrtc'], function () {
            if (tool.isLive()) {
                tool.element.classList.add("Media_clip_live");
            }

            if (state.facesUse) {
                Q.ensure('Q.Users.Faces', function () {
                    tool.faces = new Q.Users.Faces({
                        debounce: state.facesDebounce
                    });

                    tool.faces.start(function () {
                        tool.faces.onEnter.add(function () {
                            state.face = true;
                        }, tool);
                        tool.faces.onLeave.add(function () {
                            state.face = false;
                        }, tool);
                    });
                });
            }

            tool.refresh();
        });

        Streams.get.force(state.publisherId, state.streamName, function (err) {
            if (err) {
                return;
            }

           
            tool.stream = this;

            $(tool.element).attr("data-type", this.fields.type);
            pipe.fill("stream")();

            if (Q.Users.loggedInUserId()) {
                //this.join();
                this.observe();
            }

            // listen for message Media/webrtc/guest to manage video conference guest
            this.onMessage("Media/webrtc/guest").set(function (message) {
                var uId = message.getInstruction('userId');
                var joined = message.getInstruction('joined');

                // search this user avatr in all participants and add/remove Media_clip_guest class
                $(".Users_avatar_tool", tool.element).each(function () {
                    var avatarTool = Q.Tool.from(this, "Users/avatar");

                    if (Q.typeOf(avatarTool) !== "Q.Tool") {
                        return;
                    }

                    if (avatarTool.state.userId === uId) {
                        if (joined) {
                            this.classList.add("Media_clip_guest");
                            if (userId === uId) {
                                $toolElement.attr("data-visualization", "hosts");
                            }
                        } else {
                            this.classList.remove("Media_clip_guest");
                            if (userId === uId) {
                                $toolElement.attr("data-visualization", "clip");
                            }
                        }
                    }
                });
            }, tool);
        });

        tool.webrtcParticipants = [];
        // get live webrtc stream
        if (tool.isLive()) {
            // the show's call is a Media/webrtc stream related to the show
            var relationType = Q.getObject("Media.clip.webrtc.relations.main", Q.plugins) || "Media/webrtc/main";
            Streams.related.force(state.publisherId, state.streamName, relationType, true, {limit: 1}, function (err) {
                var call = !err && this.relatedStreams && Object.values(this.relatedStreams)[0];
                if (!call) {
                    return pipe.fill("webrtc")();
                }
                tool.webrtcCall = {
                    publisherId: call.fields.publisherId,
                    streamName: call.fields.name
                };
                Streams.get.force(call.fields.publisherId, call.fields.name, function (err, stream, extra) {
                    if (!err) {
                        tool.webrtcParticipants = Object.keys(Q.getObject("participants", extra) || {});

                        // if current user is a guest, switch visualization to "hosts"
                        if (tool.webrtcParticipants.includes(userId)) {
                            $toolElement.attr("data-visualization", "hosts");
                        }
                    }
                    pipe.fill("webrtc")();
                }, {participants: 100});
            });
        } else {
            pipe.fill("webrtc")();
        }
    }, {
        publisherId: null,
        streamName: null,
        facesDebounce: 30,
        facesUse: false,
        showDescription: true,
        qVideoOptions: { path: 'auto' },
        qAudioOptions: null,
        earnPeriod: parseInt(Q.getObject("Media.clip.watching.earnPeriod", Q)) || 60,
        credits: parseInt(Q.getObject("Assets.credits.amounts.watching", Q)) || 1,
        withQuestions: false,
        minChatHeight: 200,
        // 'tabs' | 'columns' | 'playerOnly' | 'playerAndClips' — which
        // Media/clip/<layout> template renders. 'tabs'/'columns'/'playerOnly'
        // share the same Media/clip/player partial ('playerOnly' is the only
        // one of those that doesn't also use Media/clip/clipsListContent,
        // since it has no clips list at all — see its own template comment),
        // so most of the activation code below just looks up containers by
        // class name regardless of which layout rendered them (and simply
        // finds nothing, harmlessly, for whatever a given layout omits).
        // 'playerAndClips' (ported from Unaligned's own former standalone
        // Media/clip.js override) is the one exception that doesn't just
        // drop in a template: on desktop it replaces the clips list with a
        // YouTube-style always-visible sidebar that seeks the same player in
        // place instead of opening a new/same column (see showClipsInSidebar
        // and renderClipsOverlay() in refresh() below); on mobile it falls
        // back to the same Video/Audio/Clips tabs 'tabs' uses.
        // Defaults to the app-wide config (Media.clip.clipToolLayout, set
        // by Media_before_Q_responseExtras from Q_Config — "columns" on
        // the platform, overridden to "tabs" in Fans's own local/app.json,
        // "playerAndClips" in Unaligned's own local/app.json)
        // rather than a fixed value, so most callers never need to pass
        // this explicitly at all. When Media.clip.clipToolLayoutBySource is
        // on (see refresh() below), this value is only the fallback used
        // for episodes whose video source isn't recognized.
        layout: Q.getObject("Media.clip.clipToolLayout", Q.plugins) || 'columns'
    }, {
        /**
         * Renders the episode page's title/description/author with a
         * warning in place of the player, for a viewer who currently can't
         * read this stream because it's offline (closedTime set, not the
         * publisher) -- see Media_clip_response_column's own "isOffline"
         * branch, which is the only thing that calls this (by setting
         * Q.plugins.Media.clip.unavailable before this tool activates).
         * Polls for the episode coming back online instead of a genuine
         * realtime subscription: Q.Streams.Stream.observe() (what actually
         * joins a stream's realtime room) only ever runs after a successful
         * fetch, which by definition never happens here, so there's no
         * live connection to receive a push event on even if one fired.
         * @method renderUnavailable
         * @param {Object} info {publisherId, streamName, title, content}
         */
        renderUnavailable: function (info) {
            var tool = this;
            var $toolElement = $(tool.element);
            $toolElement.addClass('Media_clip_unavailable_tool');
            Q.Template.render('Media/clip/unavailable', {
                title: info.title,
                content: info.content,
                message: tool.text.ContentUnavailable
            }, function (err, html) {
                if (err) {
                    return;
                }
                tool.element.innerHTML = html;
                $('.Media_clip_unavailable_avatar', tool.element).tool('Users/avatar', {
                    userId: info.publisherId,
                    icon: 40,
                    contents: false
                }).activate();
                $('.Media_clip_unavailable_author', tool.element).tool('Users/avatar', {
                    userId: info.publisherId,
                    icon: false,
                    "short": true
                }).activate();
            });

            var pollMs = Q.getObject("Media.clip.unavailablePollMs", Q.plugins) || 20000;
            var pollTimeout = setTimeout(function _pollAvailability() {
                Streams.get.force(info.publisherId, info.streamName, function (err) {
                    if (err) {
                        pollTimeout = setTimeout(_pollAvailability, pollMs);
                        return;
                    }
                    // Fetch succeeded -- testReadLevel('see') now passes,
                    // meaning closedTime cleared (a Drop reconnected).
                    // Simplest correct way to pick that back up is to let
                    // the whole page load normally, same as if the viewer
                    // had just navigated here fresh (same reload pattern
                    // used elsewhere, e.g. Streams/tools/basic.js).
                    Q.handle(window.location);
                });
            }, pollMs);

            tool.Q.beforeRemove.set(function () {
                clearTimeout(pollTimeout);
            }, tool);
        },
        refresh: function () {
            var tool = this;
            var state = this.state;
            var userId = Q.Users.loggedInUserId();
            var $toolElement = $(this.element);

            var video = tool.stream.getAttribute('video') || {};
            var audio = tool.stream.getAttribute('audio') || {};
            // Safecloud-sourced videos have no video.url (see the
            // Safecloud branch below, which reads manifest/rootKey from
            // script data instead) — the template needs to show the
            // .Media_video player/tab for those too, not just plain URLs.
            var hasVideo = !!(video.url || video.source === "safecloud");
            // For a safecloud-sourced episode, sharing a clip additionally
            // requires the creator to have checked "Allow people to share a
            // clip" (see Media/episodeForm.js's allowClips checkbox and
            // Media_clip_saveSafecloudClip's own server-side re-check) —
            // unlike the pre-existing plain-URL clip feature below, which
            // predates that setting and stays available unconditionally.
            // Media.clip.allowCreateForRole (Q_Config, exposed app-wide by
            // Media_before_Q_responseExtras) can additionally restrict clip
            // creation to the episode's own publisher only — this is just
            // the UI-hiding half; Media_clip_saveSafecloudClip re-checks
            // the same config server-side, since hiding a button doesn't
            // stop a direct POST.
            var allowCreateForRole = Q.getObject("Media.clip.allowCreateForRole", Q.plugins) || "allUsers";
            var showAddClip = userId && tool.stream.fields.type !== "Media/clip" && !tool.isLive()
                && (video.source !== "safecloud" || !!tool.stream.getAttribute("allowClips"))
                && (allowCreateForRole !== "publisher" || userId === tool.stream.fields.publisherId);
            var showSegmentClips = !tool.isLive();
            var layout = state.layout || 'tabs';
            // Media.clip.clipToolLayoutBySource (default off -- platform
            // and existing apps keep using a single fixed layout for every
            // episode regardless of where its video came from): when on,
            // picks the layout per-episode from the "video" attribute
            // instead of the fixed config/state value above, which becomes
            // just the fallback for a video source this doesn't recognize.
            // Safecloud-sourced episodes (video.source === "safecloud")
            // get 'playerOnly' -- Safecloud's own encrypted, non-public
            // manifest has no related-clips concept to show a sidebar/tab
            // for. Everything else with a plain video.url whose host is
            // youtube.com (the only other source Media currently imports --
            // see Media_YoutubeClipGenerator) gets 'playerAndClips'.
            if (Q.getObject("Media.clip.clipToolLayoutBySource", Q.plugins)) {
                if (video.source === "safecloud") {
                    layout = 'playerOnly';
                } else if (video.url) {
                    var videoHost = null;
                    try {
                        videoHost = new URL(video.url).host;
                    } catch (e) {}
                    if (videoHost === 'www.youtube.com') {
                        layout = 'playerAndClips';
                    }
                }
            }
            // 'playerAndClips' only — desktop gets an always-visible clips
            // sidebar instead of a Clips tab (see showClipsInSidebar's use
            // in the template and in refresh()'s render callback below), so
            // there's nothing to switch between there; mobile still has no
            // room for both, so it falls back to the same tabs every other
            // layout uses.
            var showClipsInSidebar = layout === 'playerAndClips' && !Q.info.isMobile;
            var fields = {
                video: video,
                audio: audio,
                hasVideo: hasVideo,
                videoCurrent: hasVideo ? "Q_current" : null,
                audioCurrent: !hasVideo && audio.url ? "Q_current" : null,
                segmentsAreVisible: tool.stream.fields.type == 'Media/clip' && showSegmentClips ? "Q_current" : null,
                publisherId: state.publisherId,
                streamName: state.streamName,
                withQuestions: state.withQuestions,
                showSwitch: !tool.isLive() && !showClipsInSidebar, //tool.stream.fields.type == 'Media/episode'
                showClipsInSidebar: showClipsInSidebar,
                showHosts: tool.isLive(),
                showAddClip: showAddClip,
                text: tool.text,
                description: state.showDescription ? tool.stream.fields.content : null
            };

            $toolElement.attr("data-layout", layout);
            Q.Template.render('Media/clip/' + layout, fields, function (err, html) {
                tool.element.innerHTML = html;
                var $hostsParticipants = $(".Media_clip_hosts_participants", $toolElement);
                var $participants = $(".Media_clip_participants", $toolElement);
                var $switchVisualizationBtn = $(".Media_clip_switch_visualization", $toolElement);
                var $joinMainRoomBtn = $(".Media_clip_join_main_room", $toolElement);
                var $clipsCount = $(".Media_clips_list_count", $toolElement);

                // 'playerAndClips' layout only (ported from Unaligned's own
                // former Media/clip.js override) -- on mobile, where the
                // clips sidebar is replaced by the Video/Audio/Clips tabs
                // (see showClipsInSidebar above), keeps the hidden
                // .Media_clips_list panel's min-height matched to the video
                // player's own height so switching to it via the tab
                // doesn't visibly jump the page.
                if (layout === 'playerAndClips' && Q.info.isMobile) {
                    var $playerInner = $(".Media_clip_player_inner", $toolElement);
                    var $playerWrapper = $(".Media_clip_player_wrapper", $toolElement);
                    if ($playerWrapper.length) {
                        var latestVideoHeight = 0;
                        var videoHeightObserver = new ResizeObserver(function (entries) {
                            entries.forEach(function (entry) {
                                if (entry.contentRect.height < latestVideoHeight) {
                                    return;
                                }
                                latestVideoHeight = entry.contentRect.height;
                                $playerInner.css('min-height', entry.contentRect.height + 'px');
                            });
                        });
                        videoHeightObserver.observe($playerWrapper[0]);
                    }
                }

                function switchToVoiceChatLayout() {
                    $toolElement.attr("data-visualization", "hosts");
                    $switchVisualizationBtn.html(tool.text.showTwitchLiveStream);
                }
                function switchToTwitchLivestream() {
                    $toolElement.attr("data-visualization", "clip");
                    $switchVisualizationBtn.html(tool.text.showVoiceChat);
                }

                // for live stream activate Media/calls tool instead of call icon
                if (tool.isLive()) {
                    if (userId) {
                        tool.waiting(function () {
                                return !!$(".Streams_chat_tool .Streams_chat_call", $toolElement).length;
                            },
                            function () {
                                tool.initCallCenter();
                            }, 200);
                    }
                }

                var _setHostAvatar = function () {
                    if (Q.typeOf(this) !== "Q.Tool") {
                        return;
                    }

                    var uId = this.state.userId;
                    var $this = $(this.element);
                    var isHostsParticipants = !!$this.closest(".Media_clip_hosts_participants").length;
                    if (tool.isHost(uId)) {
                        $this.addClass("Media_clip_host");
                        //if (!isHostsParticipants) {
                        $this.tool("Q/badge", {
                            tr: {
                                size: isHostsParticipants && !Q.info.isMobile ? "30px" : "20px",
                                icon: "{{Media}}/img/icons/Media/labels/hosts/40.png",
                                className: "Media_badge_host"
                            }
                        }).activate();
                        //}
                    } else if (tool.webrtcParticipants.includes(uId)) {
                        $this.addClass("Media_clip_guest");
                    }

                    // for hosts users add cross icon to allow kick guest from webrtc
                    if (tool.isHost(userId) && !tool.isHost(uId) && isHostsParticipants && tool.webrtcCall) {
                        $this.tool("Q/badge", {
                            tr: {
                                size: isHostsParticipants && !Q.info.isMobile ? "30px" : "20px",
                                icon: "{{Q}}/img/close.png",
                                className: "Media_badge_kick",
                                onClick: function (e) {
                                    // don't also open their profile
                                    if (e) {
                                        e.stopPropagation();
                                        e.preventDefault();
                                    }
                                    Q.confirm(tool.text.AreYouSureKick, function (res) {
                                        if (!res) {
                                            return;
                                        }

                                        var call = tool.webrtcCall;
                                        if (!call) {
                                            return;
                                        }
                                        Q.req('Media/calls', 'manage', function (err, response) {
                                            var msg = Q.firstErrorMessage(err, response && response.errors);
                                            if (msg) {
                                                return Q.alert(msg);
                                            }
                                            // disconnects them and keeps them out
                                            Q.Streams.Message.post(Q.extend({
                                                type: 'Media/webrtc/forceDisconnect',
                                                content: JSON.stringify({userId: uId, immediate: true})
                                            }, call), function (err) {
                                                var msg = Q.firstErrorMessage(err);
                                                if (msg) {
                                                    Q.alert(msg);
                                                }
                                            });
                                        }, {
                                            fields: {
                                                action: "leave",
                                                userId: uId,
                                                webrtcStreamPublisher: call.publisherId,
                                                webrtcStreamName: call.streamName,
                                                eventsStreamPublisher: tool.stream.fields.publisherId,
                                                eventsStreamName: tool.stream.fields.name
                                            }
                                        });
                                    });
                                }
                            }
                        }).activate();
                    }

                    // onclick avatar open profile
                    $this.on(Q.Pointer.fastclick, function () {
                        var columns = Q.Tool.from($this.closest(".Q_columns_tool"));
                        if (!columns || !uId) {
                            return;
                        }
                        var index = $this.closest('.Q_columns_column').data('index') || 0;
                        if (columns.state.$currentColumn.hasClass('Communities_column_profile')) {
                            columns.pop(null, {animation: {duration: 0}});
                        }
                        var o = {
                            name: 'profile',
                            url: Q.url('profile/' + uId),
                            columnClass: 'Communities_column_profile'
                        };
                        if (index !== null) {
                            columns.open(o, index + 1);
                        } else {
                            columns.push(o);
                        }
                        Q.addStylesheet('{{Communities}}/css/columns/profile.css', { slotName: 'Communities' });
                    });
                };

                if (tool.isLive()) {
                    $hostsParticipants[0] && $hostsParticipants[0].forEachTool("Users/avatar", _setHostAvatar);
                    tool.watchShowCall();
                    if (tool.isHost(userId)) {
                        // hosts see who is in the call alongside the stream
                        tool.element.classList.add("Media_clip_ishost");
                        //$switchVisualizationBtn.css('display', 'block');
                    } else {
                        /*$hostsParticipants.tool("Streams/participants", {
                            publisherId: state.publisherId,
                            invite: null,
                            streamName: state.streamName,
                            showBlanks: false,
                            showSummary: false,
                            ordering: tool.hostsUsers,
                            avatar: {icon: Q.info.isMobile ? 50 : 80}
                        }).activate();*/
                    }
                }

                $participants[0] && $participants[0].forEachTool("Users/avatar", _setHostAvatar);
                // 'playerOnly' keeps the .Media_clip_participants div (it's
                // still the shared insertBefore() anchor the Edit-video
                // link/description/categories block below relies on finding
                // in every layout) but skips activating a Streams/participants
                // tool into it -- this is literally the one-line effect of
                // "remove Streams/participants from this layout, show a
                // Share button instead" (see the playerOnly template's own
                // comment for the Share button half of that).
                if (layout !== 'playerOnly') {
                    $participants.tool("Streams/participants", {
                        publisherId: state.publisherId,
                        streamName: state.streamName,
                        ordering: tool.hostsUsers,
                        showBlanks: true
                    }).activate();
                } else {
                    // Twitch-style byline under the player -- the uploader's
                    // own avatar+name (linking to their channel), their
                    // follower count, and (when the app has opted into the
                    // follow feature) a Follow button, all in place of the
                    // participants list. Built directly off Q.Streams.Avatar.get
                    // rather than activating a Users/avatar tool -- a plain
                    // avatar+name tool has no room to grow a follower count
                    // or a Follow button into, where this is just more markup
                    // appended alongside once the avatar data is in hand.
                    var $metaAuthor = $(".Media_clip_meta_author", $toolElement);
                    if ($metaAuthor.length && !$metaAuthor.data('Media_clip_author_added')) {
                        $metaAuthor.data('Media_clip_author_added', true);
                        var authorUserId = tool.stream.fields.publisherId;

                        Q.Streams.Avatar.get(authorUserId, function (err, avatar) {
                            if (err || !avatar) {
                                return;
                            }
                            var name = avatar.displayName();
                            var iconUrl = avatar.iconUrl(40);

                            // The channel stream, not the episode -- Follow/
                            // followers/the link all belong to the uploader's
                            // channel. "Media/channel/main" is the one
                            // canonical channel per user (see Media/dropVideo's
                            // own _Media_dropVideo_ensureRelation(), which
                            // relates every episode to exactly this stream).
                            // Retained (not .get.force()'d) so the Follow
                            // button's own subscribe()/unsubscribe()/leave()
                            // calls keep updating a stream object this tool
                            // instance keeps a live reference to, not one
                            // that gets evicted from cache mid-session.
                            Q.Streams.retainWith(tool).get(authorUserId, 'Media/channel/main', function (err) {
                                var channelStream = Q.Streams.isStream(this) ? this : null;

                                // A real <a> when we have somewhere to send
                                // people (clicking the avatar/name opens the
                                // channel); a plain <span> with the same
                                // classes otherwise, so the layout doesn't
                                // depend on the channel stream existing.
                                var $authorLink = channelStream
                                    ? $('<a class="Media_clip_author_link">').attr('href', channelStream.url())
                                    : $('<span class="Media_clip_author_link">');
                                $authorLink.appendTo($metaAuthor);
                                $('<img class="Media_clip_author_icon">').attr('src', iconUrl).appendTo($authorLink);
                                var $authorInfo = $('<div class="Media_clip_author_info">').appendTo($authorLink);
                                $('<span class="Media_clip_author_name">').text(name).appendTo($authorInfo);

                                if (!channelStream) {
                                    return;
                                }

                                var allowFollow = !!Q.getObject("Media.channel.allowFollow", Q.plugins);
                                if (!allowFollow) {
                                    return;
                                }

                                // "<N> followers" -- same endpoint and
                                // pluralization Media/channel.js's own
                                // followers count uses.
                                var $followersCount = $('<span class="Media_clip_author_followersCount"></span>').appendTo($authorInfo);
                                Q.req('Media/channel', ['followersCount'], function (err, response) {
                                    var count = !err && response && response.slots
                                        ? response.slots.followersCount : 0;
                                    var text = tool.text.channels;
                                    $followersCount.text(count + ' ' + (count === 1 ? text.Follower : text.Followers));
                                }, {
                                    method: 'get',
                                    fields: {
                                        publisherId: authorUserId,
                                        streamName: 'Media/channel/main'
                                    }
                                });

                                if (channelStream.testWriteLevel('close')) {
                                    return; // never shown to the channel's own owner
                                }

                                // Same partial + wiring Media/channel.js's own
                                // Follow button uses (see Media.js).
                                Q.Template.render('Media/followButton', {
                                    channelsText: tool.text.channels
                                }, function (err, html) {
                                    if (err) {
                                        return;
                                    }
                                    var $follow = $(html).appendTo($metaAuthor);
                                    Q.Media.wireFollowButton(tool, $follow, channelStream);
                                });
                            });
                        });
                    }

                    // "<N> views · <uploaded> ago" at the top of the about
                    // card, above the description/tags -- those land there
                    // via this same template's own .Media_clip_about wrapper,
                    // populated later from the chat tool's onRefresh below,
                    // so prepending to the card itself (rather than
                    // anchoring next to either of those) is what makes this
                    // not depend on whether a video even has a description
                    // or tags at all.
                    var $about = $(".Media_clip_about", $toolElement);
                    if ($about.length && !$about.data('Media_clip_viewsDate_added')) {
                        $about.data('Media_clip_viewsDate_added', true);
                        var $viewsDate = $(
                            '<div class="Media_clip_viewsDate">' +
                            '<span class="Media_clip_views"></span>' +
                            '<span class="Media_clip_uploaded"></span>' +
                            '</div>'
                        ).prependTo($about);

                        // There's no simple per-stream view counter column to
                        // just read off the stream itself -- same situation,
                        // same fix, as Media_clips_response_search's own
                        // "viewsCount" field and Media::mostViewedEpisodes()'s
                        // own ranking query: COUNT(DISTINCT userId) from
                        // Streams_Metrics (see this endpoint's own doc
                        // comment, plugins/Media/handlers/Media/clip/
                        // response/viewsCount.php).
                        Q.req('Media/clip', ['viewsCount'], function (err, response) {
                            var count = !err && response && response.slots
                                ? response.slots.viewsCount : 0;
                            $('.Media_clip_views', $viewsDate).text(
                                _formatViewsCount(count) + (count === 1 ? ' view' : ' views')
                            );
                        }, {
                            method: 'get',
                            fields: {
                                publisherId: tool.stream.fields.publisherId,
                                streamName: tool.stream.fields.name
                            }
                        });

                        // Date.fromDateTime (not `new Date(...)` directly):
                        // the stream's insertedTime is a MySQL DATETIME
                        // string ("2026-10-28 20:55:00"), not ISO 8601 --
                        // the same conversion Streams/chat.js itself uses
                        // for message timestamps elsewhere in this codebase.
                        var uploadedElement = Q.Tool.setUpElement('span', 'Q/timestamp', {
                            time: Date.fromDateTime(tool.stream.fields.insertedTime).getTime() / 1000,
                            format: '{date+week} {year+year}'
                        }, 'Media_clip_uploaded');
                        $('.Media_clip_uploaded', $viewsDate).replaceWith(uploadedElement);
                        Q.activate(uploadedElement);
                    }
                }

                // make default visualization for regular user "clip" but for hosts user "hosts"
                $switchVisualizationBtn.on(Q.Pointer.fastclick, function () {
                    var currentVizualisation = $toolElement.attr("data-visualization");
                    if(currentVizualisation === "clip") {
                        switchToVoiceChatLayout();
                    } else {
                        switchToTwitchLivestream();
                    }
                    for(let r in Q.Media.WebRTCRooms) {
                        Q.Media.WebRTCRooms[r].screenRendering.updateLayout();
                    }
                });

                $joinMainRoomBtn.on(Q.Pointer.fastclick, function () {
                   if(state.callsTool) {
                       state.callsTool.initMainRoom();
                   }
                });

                // Only present in the 'playerOnly' layout's template (see its
                // own comment) -- no-ops safely for every other layout, same
                // as the other optional-element handlers in this function.
                $(".Media_clip_share_btn", $toolElement).on(Q.Pointer.fastclick, function () {
                    Q.Streams.invite(state.publisherId, state.streamName, { dontAutoAccept: false });
                });

                // set valid height for chat tool and make it scrollable
                var pipeToolActivated = new Q.pipe(["tools", "media"], function () {
                    var scrollParent = tool.element.scrollingParent();

                    // decrease chat height to make tool not scrollable
                    tool.element.forEachTool("Streams/chat", function () {
                        var chatTool = this;
                        chatTool.state.openInSameColumn = ["Media/clip"];

                        chatTool.state.onRefresh.add(function () {
                            var $chatMessages = $(".Streams_chat_messages", chatTool.element);
                            if (!$chatMessages.length) {
                                return console.warn("Media/clip: element chatMessages not found");
                            }

                            // Creator-only "Edit video" link to Media/episodeEdit,
                            // shown right above the description (inserted first,
                            // so the description's own insertBefore below ends up
                            // right after it, not before).
                            //
                            // The existence checks below (for this link, the
                            // description, and the categories) all look under
                            // tool.element, not $chatMessages: all three are
                            // inserted via insertBefore(tool.$('.Media_clip_participants'))
                            // -- as its SIBLINGS, landing outside chatTool's own
                            // element entirely, never inside $chatMessages. Checking
                            // $chatMessages for them can never find them, so this
                            // handler re-running (e.g. Q/tabs' "retain" tab-caching
                            // reconstructing this chat tool on DOM that survived its
                            // own teardown -- these three are plain, non-tool
                            // elements, so Q.Tool.remove() leaves them untouched)
                            // always inserted a second copy alongside the first,
                            // confirmed live as the cause of a duplicated
                            // description/categories block after switching tabs
                            // and back. tool.$(...) matches where they really are.
                            var editClassName = "Media_episode_edit";
                            if (tool.stream.fields.type === "Media/episode"
                            && tool.stream.testWriteLevel("edit")
                            && !tool.$("." + editClassName).length) {
                                var $editLink = $("<a class='" + editClassName + "'>")
                                    .attr("href", tool.stream.url() + "/edit")
                                    .text(Q.getObject(["clip", "EditVideo"], tool.text) || "Edit video")
                                    .insertBefore(tool.$(".Media_clip_participants"));
                                // Twitch-style layout: Edit/Share read as a
                                // matched pair of owner-action pills next to
                                // each other, under the player, rather than
                                // sitting above the description down in the
                                // about card.
                                if (layout === 'playerOnly') {
                                    var $metaActions = tool.$('.Media_clip_meta_actions');
                                    if ($metaActions.length) {
                                        $editLink.addClass('Q_button').prependTo($metaActions);
                                    }
                                }
                            }

                            var description = tool.stream.fields.content;
                            if (description) {
                                var urls = description.matchTypes('url', {requireScheme: true});
                                urls = Array.from(new Set(urls)); // remove dublicates
                                Q.each(urls, function (i, url) {
                                    description = description.split(url).join('<a href="'+url+'" target="_blank">'+url+'</a>');
                                });

                                var className = "Media_episode_description";
                                if (!tool.$("." + className).length) {
                                    var $description = $("<div class='" + className + "'>").html(description);
                                    $description.insertBefore(tool.$('.Media_clip_participants'));
                                    if (layout === 'playerOnly' || layout === 'playerAndClips') {
                                        // Twitch-style: a 2-line clamp with an
                                        // expand/collapse toggle, not the
                                        // shrink-to-fit Q/textfill treatment
                                        // the other layouts use -- there's no
                                        // fixed-height box to shrink into here.
                                        // 'playerAndClips' uses this same
                                        // treatment because Unaligned's own
                                        // former standalone tool (the source
                                        // this layout was ported from) always
                                        // did, for every layout it had.
                                        _setupExpandableDescription($description);
                                    } else if ($description[0].isOverflowed()) {
                                        var fontSize = parseInt($description.css('font-size'));
                                        $description.plugin('Q/textfill', {
                                            minFontPixels: fontSize * 3 / 4,
                                            maxFontPixels: fontSize
                                        });
                                    }
                                }
                            }

                            // Categories picked in Media/videoUpload's Streams/interests
                            // step (see Media/dropVideo post handler) — shown right
                            // under the description, independent of whether one exists.
                            var categories = tool.stream.getAttribute("categories") || [];
                            var categoriesClassName = "Media_episode_categories";
                            if (categories.length && !tool.$("." + categoriesClassName).length) {
                                var $categories = $("<div class='" + categoriesClassName + "'>");
                                Q.each(categories, function (i, category) {
                                    // A real link, not a span — Q's own
                                    // link-interception SPA-navigates this,
                                    // landing on /clips filtered to whatever
                                    // Media/episode streams are related to
                                    // the shared search index under
                                    // "attribute/categories=<this category>"
                                    // (see Media/clips/response/column.php
                                    // and Media/episode's "syncRelations"
                                    // config, which keeps that relation in
                                    // sync automatically on every save).
                                    $("<a class='Media_episode_category'>")
                                        .attr("href", Q.url("clips") + "?category=" + encodeURIComponent(category))
                                        .text(category)
                                        .appendTo($categories);
                                });
                                $categories.insertBefore(tool.$('.Media_clip_participants'));
                            }

                            Q.onLayout($chatMessages[0]).set(function () {
                                if (!$.contains(document, $chatMessages[0])) {
                                    return $chatMessages.remove();
                                }
                                if (!scrollParent) {
                                    return;
                                }
                                var chatHeight = $chatMessages.height();
                                var stopScroll = false;
                                while (scrollParent.isOverflowed()) {
                                    stopScroll = true;
                                    if (chatHeight <= state.minChatHeight) {
                                        break;
                                    }
                                    chatHeight -= 10;
                                    $chatMessages.height(chatHeight);
                                }

                                while (scrollParent.offsetHeight - tool.element.offsetHeight > 20) {
                                    chatHeight += 10;
                                    $chatMessages.height(chatHeight);
                                }
                                if (stopScroll) {
                                    //scrollParent.style.overflow = 'hidden';
                                }
                            }, chatTool);
                        }, tool);
                    }, tool);
                });

                // Deciding which player (if any) renders this episode's
                // video, and gating that on payment/teaser status, is all
                // Media/clip/safecloudPlayer's responsibility now — see its own
                // class comment for why this one piece was pulled out
                // (Safecloud payment/DRM playback is used by exactly one
                // app today, unlike chat/participants/segment-clips below).
                // It's instantiated directly onto ".Media_video" — the same
                // element Q/video/Safecloud/video used to be attached to
                // directly — so nothing about where their own markup lives
                // has changed, just who decides which of them to create.
                var payment = Q.getObject("Media.clip.payment", Q.plugins) || {};
                $(".Media_video", tool.element).tool("Media/clip/safecloudPlayer", {
                    stream: tool.stream,
                    publisherId: state.publisherId,
                    streamName: state.streamName,
                    qVideoOptions: state.qVideoOptions,
                    onPlay: tool.joinClip.bind(tool),
                    onPlaying: tool.watchClip.bind(tool),
                    onPlayerReady: function (playerTool) {
                        tool.videoTool = playerTool;
                        pipeToolActivated.fill("media")();
                    },
                    onNeedsRefresh: function () {
                        tool.refresh();
                    }
                }).activate();

                // Persistent, non-blocking "buy full access" upsell — shown
                // alongside a per-minute-billed video that's actively
                // playing (payment.required is false here, so per-minute
                // access was never gated on this button at all; it's purely
                // an optional upgrade path).
                if (payment.upsell) {
                    tool.renderUpsell(payment.upsell);
                }

                var audio = tool.stream.getAttribute("audio") || {};
                if (audio.url) {
                    $(".Media_audio", tool.element).tool("Q/audio", Q.extend({
                        url: audio.url,
                        clipStart: audio.clipStart,
                        clipEnd: audio.clipEnd,
                        metrics: {
                            publisherId: state.publisherId,
                            streamName: state.streamName,
                            period: Q.getObject("Media.clip.watching.metricsPeriod", Q.plugins) || 60
                        },
                        onPlaying: tool.watchClip.bind(tool),
                        onPlay: tool.joinClip.bind(tool),
                        onLoad: function () {
                            pipeToolActivated.fill("media")();
                        }
                    }, state.qAudioOptions)).activate(function () {
                    	tool.audioTool = this;
                    });
                }

                var $questions = $(".Media_clip_questions", tool.element);
                if ($questions.length) {
                    $questions.tool("Streams/question", {
                        publisherId: state.publisherId,
                        streamName: state.streamName
                    });
                }

                Q.activate(tool.element, function () {
                    if (showAddClip) {
                        var videoPlayerTool = Q.Tool.from($(".Q_video_tool:visible", tool.element)[0], "Q/video");
                        var audioPlayerTool = Q.Tool.from($(".Q_audio_tool:visible", tool.element)[0], "Q/audio");
                        var safecloudPlayerTool = Q.Tool.from($(".Safecloud_video_tool:visible", tool.element)[0], "Safecloud/video");

                        // create clip composer
                        $("button[name=addClip]", tool.element).tool("Streams/preview", {
                            publisherId: userId,
                            closeable: false,
                            editable: false,
                            related: {
                                publisherId: state.publisherId,
                                streamName: state.streamName,
                                type: "Media/clip"
                            },
                            creatable: {
                                title: tool.text.NewClip,
                                clickable: false,
                                streamType: "Media/clip"
                            }
                        }).tool("Media/clip/preview", {
                            category: tool.stream,
                            playerTool: videoPlayerTool || audioPlayerTool || safecloudPlayerTool
                        }).activate();
                    }

                    pipeToolActivated.fill("tools")();
                });

                tool.$('.Media_tab').click(function () {
                    var $this = $(this);
                    $this.addClass('Q_current').siblings('.Media_tab').removeClass('Q_current');
                    var className = $this.attr('data-clip');
                    tool.$('.'+className).addClass('Q_current').siblings('.Media_player').removeClass('Q_current');
					tool.audioTool && tool.audioTool.pause();
					tool.videoTool && tool.videoTool.pause();
                });

                if(showSegmentClips) {
                    var $segmentsContainers = $(".Media_clips_list_segments, .Media_clips_list_segments_visible", $toolElement);

                    var pubId, strName;

                    if(tool.stream.fields.type === 'Media/episode') {
                        pubId = state.publisherId;
                        strName = state.streamName;
                    } else {
                        var parentStream = JSON.parse(tool.stream.fields.inheritAccess);
                        pubId = Q.getObject([1,0], parentStream) || Q.getObject([0,0], parentStream) || state.publisherId;
                        strName = Q.getObject([1,1], parentStream) || Q.getObject([0,1], parentStream) || state.streamName;
                    }

                    // 'playerAndClips' layout only (ported from Unaligned's
                    // own former Media/clip.js override) -- a YouTube-style
                    // sidebar of this episode's own clips, each one seeking
                    // the SAME player to its own clipStart in place, instead
                    // of opening a new/same column the way openClipInSameColumn
                    // below (used by every other layout's clips list) does.
                    // Fed by the very same Streams/related tool mounted on
                    // $segmentsContainers below (see its onUpdate option) --
                    // on mobile that tool's own default Streams/preview-based
                    // rendering is what's actually shown instead (inside the
                    // Clips tab), so this sidebar and its data source only
                    // matter together when showClipsInSidebar is true.
                    if (showClipsInSidebar) {
                        var secondaryColumn = tool.secondaryColumnElement = tool.element.querySelector('.Media_clip_secondary');
                        var clipsListContainer = tool.clipsListContainer = document.createElement('DIV');
                        clipsListContainer.className = 'Media_clips_side_list';
                        secondaryColumn.appendChild(clipsListContainer);
                    }

                    function renderClipsOverlay() {
                        if (!tool.episodeClipsList) {
                            tool.episodeClipsList = [];
                        }
                        var relatedStreams = tool.relatedClipsStreams;

                        for (var s in relatedStreams) {
                            var stream = relatedStreams[s];
                            var clipExists;
                            for (var c in tool.episodeClipsList) {
                                if (stream.fields.name == tool.episodeClipsList[c].clipStream.fields.name) {
                                    clipExists = tool.episodeClipsList[c];
                                    break;
                                }
                            }
                            if (clipExists != null) {
                                continue;
                            }
                            if (stream.fields.name.indexOf('/yt_') === -1) {
                                continue;
                            }

                            var videoInfo = stream.getAttribute('video');
                            var clipDataObject = {
                                title: stream.fields.title,
                                clipStream: stream,
                                clipStart: videoInfo.clipStart,
                                clipEnd: videoInfo.clipEnd
                            };

                            createRoomItemElement(clipDataObject);
                            tool.episodeClipsList.unshift(clipDataObject);
                            tool.episodeClipsList.sort(function (x, y) {
                                return x.clipStart - y.clipStart;
                            });
                        }

                        if (tool.episodeClipsList.length !== 0 && tool.secondaryColumnElement) {
                            tool.secondaryColumnElement.classList.add('Media_clip_secondary_active');
                        }

                        for (var c in tool.episodeClipsList) {
                            tool.clipsListContainer.appendChild(tool.episodeClipsList[c].listItemElement);
                        }

                        if (!tool.activeClipItem) {
                            for (var i in tool.episodeClipsList) {
                                if (state.streamName == tool.episodeClipsList[i].clipStream.fields.name) {
                                    makeActive(tool.episodeClipsList[i]);
                                    break;
                                }
                            }
                        }

                        function createRoomItemElement(clipDataObject) {
                            var clipItemCon = document.createElement('DIV');
                            clipItemCon.className = 'Media_clips_side_list_item';
                            clipDataObject.listItemElement = clipItemCon;

                            var clipItemTimeStart = document.createElement('DIV');
                            clipItemTimeStart.className = 'Media_clips_side_list_item_start';
                            clipItemCon.appendChild(clipItemTimeStart);
                            var clipItemTime = document.createElement('DIV');
                            clipItemTime.className = 'Media_clips_side_list_item_time';
                            clipItemTime.innerHTML = formatTime(clipDataObject.clipStart);
                            clipItemTimeStart.appendChild(clipItemTime);

                            var clipItemTitle = document.createElement('DIV');
                            clipItemTitle.className = 'Media_clips_side_list_item_title';
                            clipItemTitle.innerHTML = clipDataObject.title;
                            clipItemCon.appendChild(clipItemTitle);

                            clipItemCon.addEventListener('click', function () {
                                tool.videoTool.state.clipStart = null;
                                tool.videoTool.state.clipEnd = null;
                                tool.videoTool.setCurrentPosition(clipDataObject.clipStart);

                                var clipId = clipDataObject.clipStream.fields.name.split('/').pop();
                                var url = Q.url('clip/' + (clipDataObject.clipStream.fields.publisherId ? clipDataObject.clipStream.fields.publisherId + '/' : '') + clipId);

                                window.history.pushState({}, '', url);
                                tool.activeClipItem = clipDataObject;
                                makeActive(clipDataObject);
                            });
                        }

                        function makeActive(clipDataObject) {
                            for (var i in tool.episodeClipsList) {
                                if (tool.episodeClipsList[i] == clipDataObject) {
                                    continue;
                                }
                                tool.episodeClipsList[i].listItemElement.classList.remove('Media_clips_side_list_item_active');
                            }
                            clipDataObject.listItemElement.classList.add('Media_clips_side_list_item_active');
                        }

                        function formatTime(ms) {
                            var totalSeconds = Math.floor(ms / 1000);
                            var hrs = Math.floor(totalSeconds / 3600);
                            var mins = Math.floor((totalSeconds % 3600) / 60);
                            var secs = totalSeconds % 60;
                            var pad = function (n) {
                                return String(n).padStart(2, "0");
                            };
                            if (hrs > 0) {
                                return hrs + ':' + pad(mins) + ':' + pad(secs);
                            }
                            return mins + ':' + pad(secs);
                        }
                    }

                    $segmentsContainers.each(function (el) {
                        let toolEl = this;
                        $(toolEl).tool("Streams/related", {
                            publisherId: pubId,
                            streamName: strName,
                            relationType: 'Media/clip',
                            editable: false,
                            closeable: true,
                            realtime: true,
                            sortable: false,
                            relatedOptions: {
                                withParticipant: false,
                                ascending: true
                            },
                            onUpdate: function (result) {
                                if (!showClipsInSidebar) {
                                    return;
                                }
                                tool.relatedClipsStreams = result.relatedStreams;
                                renderClipsOverlay();
                            }
                        }).activate(function () {
                            this.state.onUpdate.add(function () {
                                $(this.element).attr("data-loading", false);
                            }, tool);


                            var openClipInSameColumn = function (publisherId, streamName) {
                                var clipId = streamName.split('/').pop();
                                var columns = Q.Tool.from($toolElement.closest(".Q_columns_tool"));
                                if (!columns) {
                                    return;
                                }
                                var index = $toolElement.closest('.Q_columns_column').data('index') || 0;

                                if (columns.state.$currentColumn.hasClass('Media_episode_segment_clip')) {
                                    columns.pop(null, {animation: {duration: 0}});
                                }

                                var url = Q.url('clip/' + (publisherId ? publisherId + '/' : '') + clipId);
                                var o = {
                                    // NOT 'profile' — this opens a clip, not
                                    // a user's profile. Left over from a
                                    // copy-paste of the avatar-click "view
                                    // profile" navigation a bit above (which
                                    // legitimately uses 'profile', together
                                    // with columnClass 'Communities_column_profile'
                                    // and Communities/css/columns/profile.css).
                                    // That stylesheet hides
                                    // .Q_column_slot.Q_content_container for
                                    // whichever column Q/columns marks with
                                    // this name (via a data-name attribute) —
                                    // confirmed live: with 'profile' still
                                    // here despite the columnClass already
                                    // having been corrected below, opening a
                                    // clip from the episode's own clips list
                                    // always rendered a visually empty
                                    // column, its real (populated) content
                                    // just hidden by that unrelated rule.
                                    name: 'clip',
                                    url: url,
                                    columnClass: 'Media_episode_segment_clip'
                                };
                                if (index !== null) {
                                    columns.open(o, index);
                                } else {
                                    columns.push(o);
                                }
                            }

                            // "view full episode" button
                            $("<div class='Media_clips_list_segments_viewFull'>").prependTo(toolEl).text(tool.text.ViewFullEpisode).on(Q.Pointer.fastclick, function () {
                                openClipInSameColumn(pubId, strName)
                            });

                            var count = 0;
                            $(toolEl)[0].forEachTool('Streams/preview', function () {
                                var clipTool = this;
                                var publisherId = this.state.publisherId;
                                var streamName = this.state.streamName;
                                var clipId = streamName.split('/').pop();

                                $(this.element).on(Q.Pointer.fastclick, function () {
                                    openClipInSameColumn(publisherId, streamName)
                                    /*Q.Media.loadClip(streamName.split('/').pop(), {
                                        publisherId: publisherId,
                                        trigger: clipTool.element
                                    });*/
                                });

                                count++;
                                if($clipsCount) $clipsCount.html(count);

                            });
                        });
                    });


                }
            });
        },
        initCallCenter: function () {
            var tool = this;
            if(!tool.stream) {
                return;
            }
            //if (tool.stream.testWriteLevel("edit")) {
            if (Q.Users.roles['Users/hosts'] != null || Q.Users.roles['Users/screeners'] != null) {

                tool.getMainWebRTCStreams().then(function (stream) {
                    if (stream && stream.fields.publisherId && stream.fields.name) {
                        activateTool(stream.fields.publisherId, stream.fields.name);
                        return;
                    } else {
                        Q.confirm('Do you want create WebRTC room for call center?', function (result) {
                            if (!result) {
                                return;
                            }
                            createWebRTCStream().then(function (stream) {
                                activateTool(stream.fields.publisherId, stream.fields.name);
                            })
    
                        });
                    }
                });
                

                function createWebRTCStream() {
                    return new Promise(function (resolve, reject) {
                        Q.req("Media/webrtc", ["room"], function (err, response1) {
                            var msg = Q.firstErrorMessage(err, response1 && response1.errors);

                            if (msg) {
                                Q.alert(msg);
                                reject(msg)
                                return;
                            }

                            let roomId = (response1.slots.room.roomId).replace('Media/webrtc/', '');
                            Q.Streams.get(response1.slots.room.stream.fields.publisherId, 'Media/webrtc/' + roomId, function (err, stream) {
                                resolve(stream);
                            });
                        }, {
                            method: 'post',
                            fields: {
                                publisherId: Q.Users.communityId,
                                writeLevel: 0,
                                useRelatedTo: false,
                                relate: {
                                    publisherId: tool.stream.fields.publisherId,
                                    streamName: tool.stream.fields.name,
                                    relationType: 'Media/webrtc/main',
                                    inheritAccess: false,
                                }
                            }
                        });
                    });
                }

                function activateTool(publisherId, streamName) {
                    let settingsIcon = document.createElement('DIV');
                    settingsIcon.className = "Media_clips_settings_btn";
                    settingsIcon.innerHTML = _icons.settings;
                    let callButtonToReplace = tool.element.querySelector('.Streams_chat_tool .Streams_chat_call');
                    if (callButtonToReplace) {
                        callButtonToReplace.replaceWith(settingsIcon);
                    }

                    var columnTools = Q.Tool.byName('Q/columns');
                    var columnTool = columnTools[Object.keys(columnTools)[0]];
                    var livestreamElement = document.createElement('DIV');
                    Q.activate(
                        Q.Tool.setUpElement(livestreamElement, 'Media/webrtc/callCenter/manager', {
                            publisherId: publisherId,
                            streamName: streamName,
                            chat: true,
                            chatContainer: columnTool
                        }),
                        {},
                        function () {
                            Q.invoke({
                                title: 'Calls list',
                                trigger: settingsIcon,
                                content: livestreamElement,
                                className: 'Media_clips_calls_list'
                            });
                            
                        }
                    );

                    settingsIcon.addEventListener('click', function () {
                        Q.invoke({
                            title: 'Calls list',
                            trigger: settingsIcon,
                            content: livestreamElement,
                            className: 'Media_clips_calls_list'
                        });
                    });
                }
            } else {
                tool.getMainWebRTCStreams().then(function (stream) {
                    if(!stream) {
                        return;
                    }
                    let callIcon = document.createElement('DIV');
                    callIcon.className = "Media_clips_call_btn Streams_chat_submit_replacement";
                    callIcon.innerHTML = _icons.call;
                    let callButtonToReplace = tool.element.querySelector('.Streams_chat_tool .Streams_chat_call');
                    if (callButtonToReplace) {
                        callButtonToReplace.replaceWith(callIcon);
                    }

                    Q.activate(
                        Q.Tool.setUpElement('div', 'Media/webrtc/callCenter/client', {
                            publisherId: stream.fields.publisherId,
                            streamName: stream.fields.name,
                            onStatusChange: function (isActive) {
                                if(isActive) {
                                    callIcon.innerHTML = _icons.hungUp;
                                    callIcon.classList.add('Media_clips_end_call_btn');
                                } else {
                                    callIcon.innerHTML = _icons.call;
                                    callIcon.classList.remove('Media_clips_end_call_btn');
                                }
                                
                                callIcon.classList.remove('Q_working');
                            }
                        }),
                        {},
                        function () {
                            var callCenterClient = this;

                            callIcon.addEventListener('click', function () {
                                callIcon.classList.add('Q_working');
                                if(!callCenterClient.state.isActive) {
                                    callCenterClient.requestCall(function () {
                                        callIcon.classList.remove('Q_working');
                                    });
                                } else {
                                    callCenterClient.cancelCallRequest();
                                }
                            });

                            /*callCenterClient.showWaitingLoader = function (title, text) {
                                var chatTool = Q.Tool.from($(".Q_tool.Streams_chat_tool[data-streams-chat*='" + tool.stream.fields.name + "']"), "Streams/chat");
                                if (chatTool) {
                                    let dialogContentCon = document.createElement('DIV');
                                    dialogContentCon.className = 'media-callcenter-c-waiting-dialog';
                                    let dialogTextContent = document.createElement('DIV');
                                    dialogContentCon.className = 'media-callcenter-c-waiting-content';
                                    dialogTextContent.innerHTML = text;
                                    dialogContentCon.appendChild(dialogTextContent);
                                    let loader = document.createElement('SPAN');
                                    loader.className = 'media-callcenter-c-loader';
                                    loader.innerHTML = '<svg class="media-callcenter-c-loader-ring" viewBox="25 25 50 50" stroke-width="5"> <circle cx="50" cy="50" r="20" /></svg>';
                                    //dialogContentCon.appendChild(loader);
                                    
                                    let msg = chatTool.prepareMessages({
                                        "time": Date.now(),
                                        "notificationTemplate": dialogContentCon.outerHTML,
                                        "action": "Call created",
                                        "classes": " Streams_chat_to_me",
                                        "publisherId": "FTL",
                                        "streamName": "Media/live/Qqjnqwlap",
                                        "ordinal": 2,
                                        "insertedTime": "2023-06-12 14:28:14",
                                        "sentTime": "2023-06-12 14:28:14",
                                        "byUserId": "FTL",
                                        "byClientId": "",
                                        "type": "Media/webrtc",
                                        "content": dialogContentCon.outerHTML,
                                        "instructions": "",
                                        "weight": 1,
                                        "clientId": "",
                                        "typename": "Q.Streams.Message",
                                        "undefined": true
                                    }, 'join');
                                    chatTool.renderNotification(Q.first(msg), function (){});
                                }
                            }*/
                            
                        }
                    ); 
                });
            }
        },
        getCookie: function(name) {
            var match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
            if (match) return match[2];
        },
        getMainWebRTCStreams: function () {
            var tool = this;
            return new Promise(function (resolve, reject) {
                tool.stream.relatedTo(Q.Media.clip.webrtc.relations.main, function(){
                    var keys = Object.keys(this.relatedStreams);
                    var stream = this.relatedStreams[keys[0]];
                    resolve(stream);
                })
            })
        },
        /**
         * Set user as guest of webrtc
         * @method setGuest
         */
        setGuest: function (userId) {

        },
        /**
         * Keeps the panel of people in the show's call up to date
         * @method watchShowCall
         */
        watchShowCall: function () {
            var tool = this;
            var call = tool.webrtcCall;
            if (!call) {
                return;
            }
            var refresh = Q.debounce(function () {
                Q.Streams.get.force(call.publisherId, call.streamName, function (err, stream, extra) {
                    if (err || tool.removed) {
                        return;
                    }
                    var participants = Q.getObject("participants", extra) || {};
                    tool.webrtcParticipants = Object.keys(participants).filter(function (userId) {
                        return participants[userId].state !== 'left';
                    });
                    tool.fillHostsPanel();
                }, {participants: 100});
            }, 500);
            Q.each(['Streams/join', 'Streams/joined', 'Streams/leave', 'Streams/left',
                'Media/webrtc/joined', 'Media/webrtc/left'], function (i, type) {
                Q.Streams.Stream.onMessage(call.publisherId, call.streamName, type)
                .set(refresh, tool);
            });
            if (Q.Users.loggedInUserId()) {
                Q.Streams.retainWith(tool).get(call.publisherId, call.streamName, function (err) {
                    if (!err) {
                        this.observe();
                    }
                });
            }
            tool.fillHostsPanel();
        },

        /**
         * Shows an avatar for everyone in the show's call
         * @method fillHostsPanel
         */
        fillHostsPanel: function () {
            var tool = this;
            var panel = tool.element.querySelector(".Media_clip_hosts_participants");
            if (!panel) {
                return;
            }
            var present = {};
            Q.each(Array.prototype.slice.call(panel.children), function (i, element) {
                var userId = element.getAttribute('data-userid');
                if (!userId) {
                    return;
                }
                if (tool.webrtcParticipants.includes(userId)) {
                    present[userId] = true;
                } else {
                    Q.Tool.remove(element, true, true);
                }
            });
            Q.each(tool.webrtcParticipants, function (i, userId) {
                if (present[userId]) {
                    return;
                }
                var element = Q.Tool.setUpElement('div', 'Users/avatar', {
                    userId: userId, icon: 80
                }, null, tool.prefix);
                element.setAttribute('data-userid', userId);
                panel.appendChild(element);
                Q.activate(element);
            });
        },

        /**
         * Detect whether logged user is host
         * @method isHost
         */
        isHost: function (userId) {
            return this.hostsUsers.includes(userId);
        },
        /**
         * Detect whether live show
         * @method isLive
         */
        isLive: function () {
            return this.state.streamName.includes("Media/live/");
        },
        /**
         * Persistent, non-blocking "buy full access" button shown alongside
         * a video that's already playing (per-minute billing, if any, is
         * active independently of this) — clicking it works exactly like
         * Media/clip/safecloudPlayer's renderPaywall button, just not
         * gating anything.
         *
         * The displayed/charged amount is kept up to date client-side as
         * per-minute charges come in (see watchClip's "charged" handling)
         * so a viewer who's already paid some of it off via per-minute
         * billing is only asked for the remainder, not the full price
         * again — without needing a fresh server round-trip to check.
         * @method renderUpsell
         * @param {Object} upsell {amount, currency} — remaining balance at
         *   page-load time
         */
        renderUpsell: function (upsell) {
            var tool = this;
            var state = tool.state;
            tool.remainingUpsell = upsell.amount;

            var $badge = $("<div class='Media_clip_upsell'>").insertAfter(tool.$(".Media_clip_credits"));
            var $btn = $("<button class='Q_button Media_clip_upsell_button'>").appendTo($badge);

            function updateLabel() {
                if (tool.remainingUpsell <= 0) {
                    $badge.remove();
                    return;
                }
                $btn.text((tool.text.UnlockRemaining || "Unlock full access for {{amount}} {{currency}}")
                    .interpolate({amount: tool.remainingUpsell, currency: upsell.currency}));
            }
            updateLabel();

            // Called from watchClip() after each successful per-minute
            // charge, so the button's price (and eventual removal, once
            // enough has accrued) stays in sync without polling the server.
            tool.updateUpsellLabel = updateLabel;

            $btn.on(Q.Pointer.fastclick, function () {
                $btn.prop("disabled", true);
                Q.Assets.pay({
                    amount: tool.remainingUpsell,
                    currency: upsell.currency,
                    reason: "EpisodeAccess",
                    toStream: {
                        publisherId: state.publisherId,
                        streamName: state.streamName
                    },
                    onSuccess: function () {
                        // No reload (and no other round-trip) needed here at
                        // all: the video behind this button is already
                        // playing (this button only ever shows alongside one
                        // — see the JSDoc above), and per-minute charging is
                        // entirely server-driven per watch tick (see
                        // watchClip/Media/clip/response/watch.php) — it just
                        // stops charging on its own once the server sees
                        // this episode as fully paid. Client-side there's
                        // nothing to do except what a real per-minute charge
                        // already does at the same spot (watchClip's
                        // "charged" handling above): zero out the tracked
                        // remaining balance and let updateUpsellLabel() hide
                        // the button.
                        tool.remainingUpsell = 0;
                        tool.updateUpsellLabel();
                    },
                    onFailure: function () {
                        $btn.prop("disabled", false);
                    }
                });
            });
        },
        /**
         * Send request to server with info about user watch clip — the
         * server decides whether this is a free earn, a per-minute charge,
         * or a no-op (already fully paid), based on the episode's own
         * payment attribute — see Media/clip/response/watch.php.
         * @method watchClip
         */
        watchClip: function (watchingTool) {
            var tool = this;
            var state = this.state;

            if (isNaN(parseInt(tool.watchingTime))) {
                tool.watchingTime = 0;
            }

            tool.watchingTime += watchingTool.state.positionUpdatePeriod;

            if (tool.watchingTime < state.earnPeriod || !(!state.facesUse || state.face) || Q.isDocumentHidden()) {
                return;
            }

            tool.watchingTime = 0;

            Q.req("Media/clip", "watch", function (err, response) {
                var msg = Q.firstErrorMessage(err, response && response.errors);
                if (msg) {
                    return console.warn(msg);
                }

                // this need to avoid situation when server lags and time shifted
                tool.watchingTime = 0;

                // The "watch" slot's own value carries what actually
                // happened this tick — see Media_clip_response_watch's
                // three outcomes (earn / charge / insufficientCredits).
                var watch = Q.getObject(["slots", "watch"], response) || {};

                if (watch.insufficientCredits) {
                    var payment = Q.getObject("Media.clip.payment", Q.plugins) || {};
                    if (tool.videoTool && tool.videoTool.pause) {
                        tool.videoTool.pause();
                    }
                    Q.Assets.pay({
                        amount: payment.perMinuteAmount,
                        currency: payment.currency || "credits",
                        reason: "WatchPaidEpisode",
                        toStream: {
                            publisherId: state.publisherId,
                            streamName: state.streamName
                        },
                        onSuccess: function () {
                            // Topped up — resume playback; the next tick
                            // will charge normally.
                            if (tool.videoTool && tool.videoTool.play) {
                                tool.videoTool.play();
                            }
                        }
                    });
                    return;
                }

                if (watch.charged) {
                    if (typeof tool.remainingUpsell === "number") {
                        tool.remainingUpsell = Math.max(0, tool.remainingUpsell - (watch.amount || 0));
                        if (tool.updateUpsellLabel) {
                            tool.updateUpsellLabel();
                        }
                    }
                    return;
                }

                // Only an explicit {earned:true} bumps the UI counter — every
                // other outcome (throttled/no-op, paid-in-full free viewing,
                // etc.) returns an empty {} and must NOT fall through to here.
                if (watch.earned) {
                    var $clipCredits = $(".Media_clip_credits span", tool.element);
                    $clipCredits.text(parseInt($clipCredits.text()) + state.credits);
                    //$clipCredits.parent().show();
                }
            }, {
                fields: {
                    publisherId: state.publisherId,
                    streamName: state.streamName
                }
            });
        },
        joinClip: function () {
            let tool = this;

            if (!Q.Users.loggedInUserId()) {
                return console.warn("You need to login first");
            }

            // join episode
            Streams.Stream.join(tool.state.publisherId, tool.state.streamName);

            if (Q.getObject("Media.channel.allowFollow", Q.plugins)) {
                // Media/channel.js's own Follow button is the explicit
                // path to joining/subscribing to the channel now.
                return;
            }

            // join to all Media/channel streams this episode related to
            Streams.related(tool.state.publisherId, tool.state.streamName, "Media/episode", false, {
                withParticipant: false,
                relationsOnly: true,
                prefix: "Media/channel/"
            }, function () {
                var relations = Q.getObject("relations", this);
                if (Q.isEmpty(relations)) {
                    return;
                }

                Q.each(relations, function () {
                    Streams.Stream.join(this.toPublisherId, this.toStreamName);
                });
            });
        },
        waiting: function (condition, callback, period=500, timeOut=50000) {
            if (Q.handle(condition)) {
                return Q.handle(callback);
            }

            var timeOutCounter = 0;
            var timerId = setInterval(function () {
                if (Q.handle(condition)) {
                    Q.handle(callback);
                    clearInterval(timerId);
                    return;
                }

                timeOutCounter += period;
                if (timeOutCounter >= timeOut) {
                    console.warn("waiting: could not wait after " + timeOut + " milliseconds");
                    clearInterval(timerId);
                }
            }, period);
        },
        Q: {
            beforeRemove: function () {
                this.faces && this.faces.stop();
            }
        }
    });

    // Shared by both layout templates below — the credits counter plus
    // whichever of .Media_video/.Media_audio is relevant. Kept as its own
    // partial (rather than duplicated per layout) specifically so a third
    // layout later reuses it instead of re-describing this markup again.
    Q.Template.set('Media/clip/player',
        '<div class="Media_clip_credits">{{text.CreditsEarned}}: <span>0</span></div>'
        + '{{#if hasVideo}}'
        + '		<div class="{{videoCurrent}} Media_video Media_player"></div>'
        + '{{/if}}'
        + '{{#if audio.url}}'
        + '		<div class="{{audioCurrent}} Media_audio Media_player"></div>'
        + '{{/if}}',
        {
            text: ['Media/content']
        }
    );

    // Shared by both layout templates below — just the clips-list's own
    // inner content. Each layout wraps this in whatever container suits
    // its own arrangement (a Q_current-toggled tab panel for 'tabs', an
    // always-visible column for 'columns') rather than this partial
    // owning any layout-specific wrapper itself.
    Q.Template.set('Media/clip/clipsListContent',
        '<div class="Media_clips_list_segments"></div>'
        + '{{#if showAddClip}}'
        + '<button class="Q_button" name="addClip">{{text.NewClip}}</button>'
        + '{{/if}}',
        {
            text: ['Media/content']
        }
    );

    // Default layout — functionally identical to the single template this
    // replaced: player and clips-list share one tabbed panel, switched via
    // the Media_tab click handler in refresh() above.
    Q.Template.set('Media/clip/tabs',
        '{{#if showHosts}}'
        + '<div class="Media_clip_hosts">'
        + '		<div class="Media_clip_hosts_participants"></div>'
        + '		<button class="Media_clip_switch_visualization Q_button">{{text.switchVisualization}}</button>'
        + '		<button class="Media_clip_join_main_room Q_button">{{text.joinLiveShow}}</button>'
        + '</div>'
        + '{{/if}}'
        + '<div class="Media_clip_player"><div class="Media_clip_player_inner">'
        + '{{> Media/clip/player}}'
        + '<div class="Media_clips_list Media_player">'
        + '{{> Media/clip/clipsListContent}}'
        + '</div></div>'
        + '{{#if showSwitch}}'
        + '		<div class="Media_tabs">'
        + '     {{#if hasVideo}}'
        + '		    <div class="Media_tab {{videoCurrent}}" data-clip="Media_video">{{Video}}</div>'
        + '     {{/if}}'
        + '     {{#if audio.url}}'
        + '		    <div class="Media_tab {{audioCurrent}}" data-clip="Media_audio">{{Audio}}</div>'
        + '     {{/if}}'
        + '     {{#if hasVideo}}'
        + '		    <div class="Media_tab" data-clip="Media_clips_list"><span class="Media_clips_list_count"></span> {{Clips}}</div>'
        + '     {{/if}}'
        + '		</div>'
        + '{{/if}}'
        + '</div>'
        + '<div class="Media_clip_participants"></div>'
        + '{{#if withQuestions}}'
        + '		<div class="Media_clip_questions"></div>'
        + '{{/if}}'
        + '{{{tool "Streams/chat" "" publisherId=publisherId streamName=streamName}}}',
        {
            partials: ['Media/clip/player', 'Media/clip/clipsListContent'],
            text: ['Media/content']
        }
    );

    // Player and clips-list as permanent side-by-side columns — no tabs,
    // nothing to switch, both always visible (see clip.css's
    // .Media_clip_columns rules, including the CSS-only mobile degrade
    // to a stacked layout). Deliberately does NOT reuse the ".Media_clips_list"
    // class the tabs layout's panel-switching depends on (that class is
    // display:none by default globally, toggled via Q_current) — this
    // layout's clips column needs to just always be visible, so it gets
    // its own class instead of needing to fight that rule.
    Q.Template.set('Media/clip/columns',
        '{{#if showHosts}}'
        + '<div class="Media_clip_hosts">'
        + '		<div class="Media_clip_hosts_participants"></div>'
        + '		<button class="Media_clip_switch_visualization Q_button">{{text.switchVisualization}}</button>'
        + '		<button class="Media_clip_join_main_room Q_button">{{text.joinLiveShow}}</button>'
        + '</div>'
        + '{{/if}}'
        + '<div class="Media_clip_columns">'
        + '		<div class="Media_clip_columns_video">'
        + '{{> Media/clip/player}}'
        + '		</div>'
        + '		<div class="Media_clip_columns_clips">'
        + '{{> Media/clip/clipsListContent}}'
        + '		</div>'
        + '</div>'
        + '<div class="Media_clip_participants"></div>'
        + '{{#if withQuestions}}'
        + '		<div class="Media_clip_questions"></div>'
        + '{{/if}}'
        + '{{{tool "Streams/chat" "" publisherId=publisherId streamName=streamName}}}',
        {
            partials: ['Media/clip/player', 'Media/clip/clipsListContent'],
            text: ['Media/content']
        }
    );

    // Just the player (plus the same hosts/chat/questions chrome every
    // layout has) — no clips list, no tabs, nothing to switch between.
    // Deliberately doesn't include the Media/clip/clipsListContent
    // partial at all: the "add clip" button lives inside that partial,
    // so this layout has no way to create a shareable clip either — a
    // direct, intended consequence of omitting the clips list entirely,
    // not a separate thing to work around.
    // Unlike 'tabs'/'columns', this layout never activates a
    // Streams/participants tool (see the `layout !== 'playerOnly'` guard
    // in refresh() above) -- a Share button takes its place instead,
    // since a single-player page with no sidebar has no other visible
    // way to invite someone to the video. The Media_clip_participants
    // div below is STILL needed even though nothing mounts into it here:
    // it's also the shared insertBefore() anchor that refresh()'s
    // creator-only "Edit video" link, the description, and the category
    // links all position themselves against in every layout -- removing
    // it silently breaks those three elsewhere in the function instead
    // of just disabling participants, which is the bug this comment is
    // here to warn against reintroducing.
    // The $segmentsContainers lookup in refresh() above and the
    // Media_tab click handler both already no-op safely when their
    // target elements don't exist (same reason 'columns' doesn't need
    // its own tab-handling branch) — no other JS changes needed for this
    // layout beyond this template plus the one new click handler for
    // .Media_clip_share_btn (see refresh()).
    // Twitch-style single-player page: avatar+name (left) / Edit+Share
    // (right) directly under the player, then description/tags/chat in
    // their own card below. .Media_clip_meta_author is populated and
    // .Media_clip_about is used as the insertBefore() anchor for the
    // creator-only Edit link / description / category tags the same way
    // refresh()'s chatTool.state.onRefresh handler below already does
    // for every layout (see the `layout === 'playerOnly'` branches
    // there) — .Media_clip_participants is kept as that same anchor,
    // same reason as the other two layouts, even though nothing mounts
    // into it here (a Share button takes its place — see the
    // `layout !== 'playerOnly'` guard in refresh() above).
    Q.Template.set('Media/clip/playerOnly',
        '{{#if showHosts}}'
        + '<div class="Media_clip_hosts">'
        + '		<div class="Media_clip_hosts_participants"></div>'
        + '		<button class="Media_clip_switch_visualization Q_button">{{text.switchVisualization}}</button>'
        + '		<button class="Media_clip_join_main_room Q_button">{{text.joinLiveShow}}</button>'
        + '</div>'
        + '{{/if}}'
        + '<div class="Media_clip_player"><div class="Media_clip_player_inner">'
        + '{{> Media/clip/player}}'
        + '</div></div>'
        + '<div class="Media_clip_meta">'
        + '		<div class="Media_clip_meta_author"></div>'
        + '		<div class="Media_clip_meta_actions">'
        + '			<button class="Media_clip_share_btn Q_button" type="button">'
        + '				<svg viewBox="0 0 24 24" width="18" height="18" fill="none"'
        + '					stroke="currentColor" stroke-width="2" stroke-linecap="round"'
        + '					stroke-linejoin="round">'
        + '					<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/>'
        + '					<polyline points="16 6 12 2 8 6"/>'
        + '					<line x1="12" y1="2" x2="12" y2="15"/>'
        + '				</svg>'
        + '				<span>{{text.Share}}</span>'
        + '			</button>'
        + '		</div>'
        + '</div>'
        + '<div class="Media_clip_about">'
        + '		<div class="Media_clip_participants"></div>'
        + '</div>'
        + '{{#if withQuestions}}'
        + '		<div class="Media_clip_questions"></div>'
        + '{{/if}}'
        + '{{{tool "Streams/chat" "" publisherId=publisherId streamName=streamName}}}',
        {
            partials: ['Media/clip/player'],
            text: ['Media/content']
        }
    );

    // Player and clips as two top-level columns, side by side on desktop —
    // ported from Unaligned's own former standalone Media/clip.js override.
    // Unlike 'columns' (clips list as a sibling INSIDE the player's own flex
    // column, via Media_clip_columns), this one puts .Media_clip_main (the
    // player, hosts, participants, chat — a column of its own) and
    // .Media_clip_secondary (the clips sidebar) as direct siblings of the
    // tool's root element, side by side via clip.css's own
    // [data-layout="playerAndClips"] { flex-direction: row } (see that
    // file's own comment for why the row direction has to go on the root
    // here rather than a nested wrapper the way 'columns' does it).
    // Doesn't reuse the Media/clip/player partial: the video needs an extra
    // .Media_clip_player_wrapper around it (ResizeObserver target on mobile
    // — see refresh()'s own comment on that) that no other layout needs.
    // The wrapper, not the inner .Media_video, is what's toggled by the
    // shared .Media_tab click handler on mobile — it carries .Media_player
    // itself (data-clip="Media_clip_player_wrapper") specifically so that
    // handler's sibling lookup clears it the same way it clears
    // .Media_audio/.Media_clips_list, matching every other layout's tabs
    // without needing a bespoke click handler the way Unaligned's original
    // standalone tool had. On desktop (showClipsInSidebar true) showSwitch
    // is false so these tabs never render at all — the sidebar, populated
    // by renderClipsOverlay() in refresh() below from the very same
    // Streams/related tool mounted on Media/clip/clipsListContent's own
    // .Media_clips_list_segments, takes their place instead.
    Q.Template.set('Media/clip/playerAndClips',
        '<div class="Media_clip_main">'
        + '{{#if showHosts}}'
        + '<div class="Media_clip_hosts">'
        + '		<div class="Media_clip_hosts_participants"></div>'
        + '		<button class="Media_clip_switch_visualization Q_button">{{text.switchVisualization}}</button>'
        + '		<button class="Media_clip_join_main_room Q_button">{{text.joinLiveShow}}</button>'
        + '</div>'
        + '{{/if}}'
        + '<div class="Media_clip_player"><div class="Media_clip_player_inner">'
        + '<div class="Media_clip_credits">{{text.CreditsEarned}}: <span>0</span></div>'
        + '{{#if hasVideo}}'
        + '		<div class="Media_clip_player_wrapper Media_player {{videoCurrent}}">'
        + '			<div class="{{videoCurrent}} Media_video"></div>'
        + '		</div>'
        + '{{/if}}'
        + '{{#if audio.url}}'
        + '		<div class="{{audioCurrent}} Media_audio Media_player"></div>'
        + '{{/if}}'
        + '<div class="Media_clips_list Media_player">'
        + '{{> Media/clip/clipsListContent}}'
        + '</div>'
        + '</div></div>'
        + '{{#if showSwitch}}'
        + '		<div class="Media_tabs">'
        + '     {{#if hasVideo}}'
        + '		    <div class="Media_tab {{videoCurrent}}" data-clip="Media_clip_player_wrapper">{{Video}}</div>'
        + '     {{/if}}'
        + '     {{#if audio.url}}'
        + '		    <div class="Media_tab {{audioCurrent}}" data-clip="Media_audio">{{Audio}}</div>'
        + '     {{/if}}'
        + '     {{#if hasVideo}}'
        + '		    <div class="Media_tab" data-clip="Media_clips_list"><span class="Media_clips_list_count"></span> {{Clips}}</div>'
        + '     {{/if}}'
        + '		</div>'
        + '{{/if}}'
        + '<div class="Media_clip_participants"></div>'
        + '{{#if withQuestions}}'
        + '		<div class="Media_clip_questions"></div>'
        + '{{/if}}'
        + '{{{tool "Streams/chat" "" publisherId=publisherId streamName=streamName}}}'
        + '</div>'
        + '{{#if showClipsInSidebar}}'
        + '		<div class="Media_clip_secondary"></div>'
        + '{{/if}}',
        {
            partials: ['Media/clip/clipsListContent'],
            text: ['Media/content']
        }
    );

    // Rendered instead of the normal layout entirely (see
    // tool.renderUnavailable above) -- deliberately NOT one of the
    // templates above: those all assume a fully-fetched, access-granted
    // stream (chat, hosts, participants, clips list), none of which a
    // viewer in this state can have.
    Q.Template.set('Media/clip/unavailable',
        '<div class="Media_clip_unavailable">'
        + '		<div class="Media_clip_unavailable_player">'
        + '				<p class="Media_clip_unavailable_message">{{message}}</p>'
        + '		</div>'
        + '		<h2 class="Media_clip_unavailable_title">{{title}}</h2>'
        + '		<div class="Media_clip_unavailable_byline">'
        + '				<span class="Media_clip_unavailable_avatar"></span>'
        + '				<span class="Media_clip_unavailable_author"></span>'
        + '		</div>'
        + '{{#if content}}'
        + '		<p class="Media_clip_unavailable_content">{{content}}</p>'
        + '{{/if}}',
        {
            text: ['Media/content']
        }
    );
})(Q, Q.jQuery);