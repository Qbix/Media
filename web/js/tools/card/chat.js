(function (Q, $, window, undefined) {

/**
 * @module Media
 */

/**
 * Chat extension that adds card-type content to a presentation via the + menu.
 * Follows the Streams/pdf/chat and Streams/question/chat pattern exactly.
 *
 * Usage: add as a dependency to Streams/chat on the presentation stream:
 *   $element.tool('Streams/chat', {...})
 *            .tool('Media/card/chat', {
 *                publisherId: presentationPublisherId,
 *                streamName:  presentationStreamName
 *            }).activate();
 *
 * The host taps + → picks a card type → fills a simple form → stream is
 * created with the card data as attributes → preview appears as a chat
 * message → tapping the preview emits Media/presentation/show ephemeral
 * (handled by pushPresentationColumn's forEachTool('Streams/preview') hook).
 *
 * When the AI pipeline is active, it creates the same streams and the same
 * previews appear in chat automatically. The host sees the card in chat
 * before it hits the shared screen (veto window).
 *
 * @class Media/card/chat
 * @constructor
 * @param {Object} [options]
 * @param {String} options.publisherId  Presentation stream publisherId
 * @param {String} options.streamName   Presentation stream streamName
 */
Q.Tool.define("Media/card/chat", ["Streams/chat"], function (options) {
    var tool = this;
    var state = tool.state;
    tool.chatTool = Q.Tool.from(this.element, "Streams/chat");

    if (!Q.Users.loggedInUserId()) return;

    var cards = [
        {
            key:   'stat',
            type:  'Media/card/stat',
            title: 'Stat card',
            emoji: '📊',
            fields: [
                { name: 'value',  label: 'Number',  placeholder: '4.2' },
                { name: 'unit',   label: 'Unit',    placeholder: 'T' },
                { name: 'label',  label: 'Label',   placeholder: 'Global AI investment 2024' },
                { name: 'delta',  label: 'Change',  placeholder: '+18%' },
                { name: 'source', label: 'Source',  placeholder: 'Bloomberg' },
                { name: 'url',    label: 'Link',    placeholder: 'https://...' }
            ]
        },
        {
            key:   'glossary',
            type:  'Media/card/glossary',
            title: 'Definition',
            emoji: '📖',
            fields: [
                { name: 'term',       label: 'Term',       placeholder: 'LIDAR' },
                { name: 'definition', label: 'Definition', placeholder: 'Light detection and ranging...', textarea: true },
                { name: 'context',    label: 'Example',    placeholder: 'Used in autonomous vehicles...' },
                { name: 'source',     label: 'Source',     placeholder: 'Wikipedia' },
                { name: 'url',        label: 'Link',       placeholder: 'https://...' }
            ]
        },
        {
            key:   'quote',
            type:  'Media/card/quote',
            title: 'Quote',
            emoji: '💬',
            fields: [
                { name: 'quote',   label: 'Quote',   placeholder: '"The best way to..."', textarea: true },
                { name: 'speaker', label: 'Speaker', placeholder: 'Sam Altman' },
                { name: 'source',  label: 'Source',  placeholder: 'TechCrunch' },
                { name: 'url',     label: 'Link',    placeholder: 'https://...' }
            ]
        },
        {
            key:   'profile',
            type:  'Media/card/profile',
            title: 'Profile',
            emoji: '👤',
            fields: [
                { name: 'name',    label: 'Name',    placeholder: 'Andrej Karpathy' },
                { name: 'handle',  label: 'Handle',  placeholder: '@karpathy' },
                { name: 'bio',     label: 'Bio',     placeholder: 'AI researcher...', textarea: true },
                { name: 'iconUrl', label: 'Icon URL',placeholder: 'https://...' },
                { name: 'source',  label: 'Source',  placeholder: 'Twitter' },
                { name: 'url',     label: 'Link',    placeholder: 'https://...' }
            ]
        },
        {
            key:   'article',
            type:  'Media/card/article',
            title: 'Article',
            emoji: '📰',
            fields: [
                { name: 'title',       label: 'Headline',  placeholder: 'AI investment surges...' },
                { name: 'publication', label: 'Source',    placeholder: 'Bloomberg' },
                { name: 'keyClaim',    label: 'Key claim', placeholder: 'Investment doubled...', textarea: true },
                { name: 'url',         label: 'Link',      placeholder: 'https://...' },
                { name: 'imageUrl',    label: 'Image URL', placeholder: 'https://...' },
                { name: 'date',        label: 'Date',      placeholder: 'May 2026' }
            ]
        },
        {
            key:   'comparison',
            type:  'Media/card/comparison',
            title: 'Comparison',
            emoji: '⚖️',
            fields: [
                { name: 'left.label',  label: 'Left label',  placeholder: 'OpenAI' },
                { name: 'left.value',  label: 'Left value',  placeholder: '$157B' },
                { name: 'right.label', label: 'Right label', placeholder: 'Anthropic' },
                { name: 'right.value', label: 'Right value', placeholder: '$61B' }
            ]
        }
    ];

    // Register each card type with the shared Visualizations picker, which
    // appears as a single item in the + menu.
    Q.each(cards, function (i, card) {
        Q.Media.Visualizations.register({
            key:     'card_' + card.key,
            title:   card.title,
            emoji:   card.emoji,
            weight:  i,
            handler: function () { _showComposer(card); }
        });
    });
    Q.Media.Visualizations.addMenuItem(tool.chatTool);

    function _showComposer(card) {
        var $form = $('<div class="Media_card_composer"></div>');
        Q.each(card.fields, function (i, f) {
            var $row = $('<div class="Media_card_composer_row"></div>');
            $('<label></label>').text(f.label).appendTo($row);
            var $input = f.textarea
                ? $('<textarea></textarea>').attr('placeholder', f.placeholder).attr('name', f.name)
                : $('<input type="text">').attr('placeholder', f.placeholder).attr('name', f.name);
            $input.appendTo($row);
            $row.appendTo($form);
        });

        Q.Dialogs.push({
            emoji: '🃏',
            title: card.title,
            className: 'Media_card_composer_dialog',
            content: $form,
            apply: true,
            onActivate: function (dialog) {
                $form.find('input, textarea').first().focus();
            },
            beforeClose: function (dialog, cancelled) {
                if (cancelled) return;
                var attrs = {};
                $form.find('[name]').each(function () {
                    var name  = $(this).attr('name');
                    var value = $(this).val().trim();
                    if (!value) return;
                    // Handle dotted names like 'left.label'
                    var parts = name.split('.');
                    if (parts.length === 2) {
                        attrs[parts[0]] = attrs[parts[0]] || {};
                        attrs[parts[0]][parts[1]] = value;
                    } else {
                        attrs[name] = value;
                    }
                });
                _createCardStream(card.type, attrs);
            }
        });
    }

    function _createCardStream(type, attrs) {
        // JSON-encode any object values (left, right, rows, tags)
        var flatAttrs = {};
        Q.each(attrs, function (k, v) {
            flatAttrs[k] = (typeof v === 'object') ? JSON.stringify(v) : v;
        });

        // Pass attributes as JSON in the create fields so they're set at creation time.
        // This avoids a separate setAttributes() call and race conditions.
        Q.Streams.create({
            publisherId: state.publisherId,
            type:        type,
            title:       flatAttrs.term || flatAttrs.value || flatAttrs.title || flatAttrs.name || type,
            attributes:  JSON.stringify(flatAttrs)
        }, function (err) {
            if (err) return Q.alert(Q.firstErrorMessage(err));
            // Stream created and related — nothing more to do
        }, {
            publisherId: state.publisherId,
            streamName:  state.streamName,
            type:        'Media/presentation/cards',
            inheritAccess: true
        });
    }
},
{
    publisherId: null,
    streamName:  null
},
{});

})(Q, Q.jQuery, window);

// ── Chat message renderer for Media/presentation/card/show ──────────────────
//
// Renders AI-committed cards inline in the Streams/chat message feed.
// Clicking a card preview replays it on the canvas.
// This handler is registered via Media.patch.js Q.Tool.define.options('Streams/chat').
//
// Called by Streams/chat with: (message, onRefresh)
//   message.instructions — JSON with { visualizationType, visualizationData, streamType }
//     (NOT message.fields.instructions -- unlike the Node.js-side
//     Streams.Message, which stores raw fields under .fields, the
//     browser-side Streams.Message constructor (Streams.js) flattens
//     fields directly onto the instance itself. message.fields.instructions
//     threw here uncaught -- silently leaving the chat preview area empty,
//     since Streams/chat's caller (chat.js) catches whatever this throws
//     and falls back to the message's own (empty, for this type) content.)
//   onRefresh(html)              — pass rendered HTML back to Streams/chat

Media_card_chat_messageHandler = function (message, onRefresh) {
    var instr = {};
    try { instr = JSON.parse(message.instructions || '{}'); } catch (e) {}

    var type   = instr.visualizationType || 'card';
    var data   = instr.visualizationData || {};
    var stream = instr.streamType || '';

    // Build a human-readable one-line summary
    var summary = data.label || data.term || data.title || data.name
        || data.quote || data.speaker || data.credit
        || (data.left && data.right
            ? ((data.left.label || '') + ' vs ' + (data.right.label || ''))
            : '');
    if (!summary && data.value) summary = data.value + (data.unit ? ' ' + data.unit : '');
    if (!summary && data.html)  summary = 'HTML slide (' + data.html.length + ' chars)';
    summary = String(summary).slice(0, 80);

    // Icon per type
    var icons = {
        stat: '📊', glossary: '📖', quote: '💬', profile: '👤',
        article: '📰', comparison: '⚖️', barChart: '📊', lineChart: '📈',
        map: '🗺️', graph: '🕸️', table: '🗂️', slide: '🖼️'
    };
    var icon = icons[type] || '🃏';

    // Image thumbnail if present
    var imgHtml = '';
    var imgUrl  = data.imageUrl || data.leftImageUrl;
    if (imgUrl) {
        imgHtml = '<img class="Media_card_chat_thumb" src="' + String(imgUrl).encodeHTML() + '"'
            + ' onerror="this.style.display=\'none\'" loading="lazy">';
    }

    var instrJson   = String(message.instructions || '{}').encodeHTML();
    var streamTypeE = String(stream).encodeHTML();
    var typeE       = String(type).encodeHTML();
    var summaryE    = String(summary || type).encodeHTML();
    // Carried through so a later "Show on screen" replay (which can happen
    // long after this message was posted, e.g. browsing old chat history)
    // can tell the server which stream to post the replayed card to,
    // instead of relying on the sender's AI transcription session still
    // being alive and bound to their current socket id -- that session is
    // only rebound on reconnect while the mic is actively on (see
    // commands.js's _handleSocketReconnect), so it silently goes stale for
    // exactly this kind of delayed, not-mic-related action.
    var publisherIdE = String(message.publisherId || '').encodeHTML();
    var streamNameE  = String(message.streamName || '').encodeHTML();

    var html =
        '<div class="Media_card_chat_preview" data-instructions="' + instrJson + '"'
        + ' data-stream-type="' + streamTypeE + '"'
        + ' data-viz-type="' + typeE + '"'
        + ' data-publisher-id="' + publisherIdE + '"'
        + ' data-stream-name="' + streamNameE + '"'
        + ' title="Click to preview">'
        + imgHtml
        + '<span class="Media_card_chat_icon">' + icon + '</span>'
        + '<span class="Media_card_chat_type">' + typeE + '</span>'
        + '<span class="Media_card_chat_summary">' + summaryE + '</span>'
        + '<button class="Media_card_chat_replay" type="button">👁 Preview</button>'
        + '</div>';

    onRefresh(html);
};

// visualizationType -> presentation-wrapper-tool-name, for rendering an
// actual card inside this dialog. Duplicated from
// Media/presentation/commands.js's own _PROPOSAL_PREVIEW_DISPLAY_TOOLS
// (see its doc comment for why this isn't shared across the three files
// that each need some form of this map) -- keep in sync if either changes.
var _CARD_CHAT_PREVIEW_DISPLAY_TOOLS = {
    stat:       'Media/presentation/card/stat',
    glossary:   'Media/presentation/card/glossary',
    profile:    'Media/presentation/card/profile',
    quote:      'Media/presentation/card/quote',
    article:    'Media/presentation/card/article',
    comparison: 'Media/presentation/card/comparison',
    barChart:   'Media/presentation/chart/bar',
    lineChart:  'Media/presentation/chart/line',
    map:        'Places/directions',
    slide:      'Media/presentation/card/slide',
    graph:      'Q/visualization/graph',
    table:      'Q/visualization/table'
};

// Opens a dialog showing the actual rendered card for a historical chat
// preview -- reuses the same CSS (Media_presentation_commands_preview_dialog_overlay
// and friends) as Media/presentation/commands.js's own proposal-preview
// dialog, since both show the same kind of thing (a card, plus action
// buttons) inside a Q.Dialogs overlay, and commands.css is already loaded
// on any page that has this chat tool (they're used together).
function _openCardChatPreviewDialog(instr, publisherId, streamName) {
    var toolName = _CARD_CHAT_PREVIEW_DISPLAY_TOOLS[instr.visualizationType];
    var content = document.createElement('div');
    content.className = 'Media_presentation_commands_preview_dialog';
    var cardSlot = document.createElement('div');
    cardSlot.className = 'Media_presentation_commands_preview_card';
    content.appendChild(cardSlot);

    if (toolName) {
        // Same transform:none fix as the proposal preview dialog -- the
        // dormant translateY(-50%) on Media_presentation_card_screen is
        // normally masked by the Media_rise entrance animation on the
        // live canvas, which nothing here runs.
        var cardEl = Q.Tool.prepare(
            'div', toolName,
            Q.extend({}, instr.visualizationData, { inline: true }),
            null
        );
        cardEl.className += ' Media_presentation_card_screen';
        cardEl.style.transform = 'none';
        cardSlot.appendChild(cardEl);
    } else {
        cardSlot.textContent = 'No preview available for this type.';
    }

    // Reuses the existing .proposal_commit/.proposal_cancel classes (and
    // their dialog-scoped styling, see commands.css) purely for their
    // look -- this dialog doesn't commit/cancel a queued proposal, it
    // replays an already-committed one, but the button shapes/colors are
    // exactly what's wanted here too.
    var actions = document.createElement('div');
    actions.className = 'Media_presentation_commands_proposal_actions Media_presentation_commands_preview_actions';
    actions.innerHTML =
        '<button class="Media_presentation_commands_proposal_commit">Show on screen</button>' +
        '<button class="Media_presentation_commands_proposal_cancel">Close</button>';
    content.appendChild(actions);

    var dialogEl = Q.Dialogs.push({
        title: (instr.visualizationType || 'Preview').replace(/_/g, ' '),
        className: 'Media_presentation_commands_preview_dialog_overlay',
        content: content,
        apply: true
    });

    actions.querySelector('.Media_presentation_commands_proposal_commit').addEventListener('click', function () {
        _replayCardOnScreen(instr, publisherId, streamName);
        Q.Dialogs.close(dialogEl);
    });
    actions.querySelector('.Media_presentation_commands_proposal_cancel').addEventListener('click', function () {
        Q.Dialogs.close(dialogEl);
    });
}

// Emits AI/card/replay -- the server posts a fresh Media/presentation/card/show
// message to publisherId/streamName (passed explicitly here, read off the
// preview element's own data-publisher-id/data-stream-name, rather than
// left for the server to infer from the sender's AI transcription session --
// that session only gets rebound to a new socket id on reconnect while the
// mic is actively on, per commands.js's _handleSocketReconnect, so by the
// time a host is browsing old chat history and clicking this, it can easily
// be stale, silently making the server's session lookup fail and the
// replay do nothing). presentation.js's stream.onMessage('Media/presentation/card/show')
// listener is what actually renders this on the live canvas.
function _replayCardOnScreen(instr, publisherId, streamName) {
    var qs = Q.Socket.get('/Q', '');
    if (qs && qs.socket) {
        qs.socket.emit('AI/card/replay', {
            visualizationType: instr.visualizationType,
            visualizationData: instr.visualizationData,
            streamType:        instr.streamType,
            publisherId:       publisherId,
            streamName:        streamName
        });
    }
}

// Event delegation for preview clicks — wired once per page load
(function () {
    if (typeof document === 'undefined') return;
    document.addEventListener('click', function (e) {
        var el = e.target.closest('.Media_card_chat_replay, .Media_card_chat_preview');
        if (!el) return;
        var preview = el.closest('.Media_card_chat_preview') || el;
        var instrStr = preview.getAttribute('data-instructions') || '{}';
        var instr = {};
        try { instr = JSON.parse(instrStr); } catch (ex) {}
        if (!instr.visualizationData) return;
        _openCardChatPreviewDialog(
            instr,
            preview.getAttribute('data-publisher-id') || '',
            preview.getAttribute('data-stream-name') || ''
        );
    }, false);
})();
