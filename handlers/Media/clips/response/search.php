<?php

function Media_clips_response_search($params = array()) {
    $queryString = Q::ifset($_GET, 'queryString', null);

    if(!isset($queryString)) {
         throw new Exception('queryString is required');
    }

    // 1. Establish a connection to the Streams database cluster
    $db = Streams::db();

    // 2. Split the query into words and build LIKE patterns. Every word has
    // to appear in the title, in any order. User input is escaped so that
    // "%", "_" and "\\" in the query are matched literally.
    $words = preg_split('/\s+/u', trim($queryString), -1, PREG_SPLIT_NO_EMPTY);
    if (!$words) {
        return Q_Response::setSlot("search", array('result' => array()));
    }
    $escape = function ($s) {
        return addcslashes($s, '%_\\');
    };
    $phrase = $escape(implode(' ', $words));
    $exact = $db->quote(implode(' ', $words));
    $prefix = $db->quote($phrase . '%');
    $contains = $db->quote('%' . $phrase . '%');
    $wordLikes = array();
    foreach ($words as $w) {
        $wordLikes[] = "title LIKE " . $db->quote('%' . $escape($w) . '%');
    }
    $titleMatch = implode(' AND ', $wordLikes);

    // Relevance: exact title > title starts with the phrase > title contains
    // the whole phrase > title contains every word somewhere. Ties are broken
    // by viewsCount below.
    $scoreExpr = "(CASE WHEN title = $exact THEN 4 "
        . "WHEN title LIKE $prefix THEN 3 "
        . "WHEN title LIKE $contains THEN 2 "
        . "ELSE 1 END)";

    // Closed (offline) episodes should still be findable by their own
    // publisher -- e.g. so they can locate and manage a video that went
    // offline -- but stay excluded for everyone else, matching the /clips
    // listings' own closedTime behavior (see Streams_Stream::testReadLevel,
    // which already grants the publisher full access to their own closed
    // streams via publishedByFetcher).
    $user = Users::loggedInUser();
    $loggedInUserId = $user ? $user->id : null;
    // Title only -- streams_stream's shared "content" column is VARBINARY
    // (binary-safe storage used by many stream types across the whole
    // platform, not just Media/clip), so only "title" is searched.
    //
    // viewsCount: there's no simple per-stream view counter on the model,
    // so approximate it the same way Media::mostViewedEpisodes sources its
    // own ranking -- from Streams_Metrics, which has one row per
    // (userId, publisherId, streamName) that ever watched any portion of
    // the stream -- i.e. a distinct-viewer count. Read by Media/clip/search.js
    // and threaded into Media/episode/preview's "viewsCount" option for the
    // searchResultCard layout (see that option's own doc comment).
    // Closed episodes are visible in results only to their own publisher
    // (see the comment above) -- everyone else only ever matches the
    // closedTime IS NULL side of this.
    $visibilityExpr = $loggedInUserId
        ? "(closedTime IS NULL OR publisherId = " . $db->quote($loggedInUserId) . ")"
        : "closedTime IS NULL";

    $streamTable = Streams_Stream::table();
    $metricsTable = Streams_Metrics::table();
    $streams = Streams_Stream::select(
        "*, $scoreExpr AS score, "
        . "(SELECT COUNT(DISTINCT mt.userId) FROM $metricsTable mt "
        . "WHERE mt.publisherId = $streamTable.publisherId AND mt.streamName = $streamTable.name) AS viewsCount"
    )
        ->where(new Db_Expression("($titleMatch)"))
        ->where(array(
            // Episodes are stored with type "Media/episode" (see e.g.
            // Media::mostViewedEpisodes, every Streams/related relationType
            // elsewhere in this plugin) -- "Media/clip" was never a real
            // stream type, so this filter matched nothing at all regardless
            // of the search query.
            'type' => 'Media/episode'
        ))
        ->where(new Db_Expression($visibilityExpr))
        ->orderBy(new Db_Expression('score'), false)
        ->orderBy(new Db_Expression('viewsCount'), false)
        ->limit(100) //TODO: refactor into pagination/load more
        ->fetchDbRows();

    return Q_Response::setSlot("search", array(
        'result' => $streams,
    ));
}