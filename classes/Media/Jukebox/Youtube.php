<?php

/**
 * @module Media
 */

/**
 * The parts of the YouTube Data API and oEmbed that the jukebox needs.
 * A search costs one of 100 daily search calls by default, so results are
 * cached and searches happen only when someone presses Search.
 * @class Media_Jukebox_Youtube
 */
class Media_Jukebox_Youtube
{
	const CACHE_SEARCH = 604800; // a week
	const CACHE_VIDEO = 2592000; // 30 days, the most non-authorized data may be kept

	static function videoId($input)
	{
		$input = trim((string)$input);
		if (preg_match('/^[A-Za-z0-9_-]{11}$/', $input)) {
			return $input;
		}
		if (preg_match('#(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?(?:[^\s\#]*&)?v=|embed/|shorts/|live/))([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])#i', $input, $m)) {
			return $m[1];
		}
		return null;
	}

	static function apiKey()
	{
		return Q_Config::get('Websites', 'youtube', 'keys', 'server', null);
	}

	private static function fetchJson($url)
	{
		$response = Q_Utils::get($url, null, array(), null, 10);
		$data = $response ? json_decode($response, true) : null;
		if (!is_array($data) or !empty($data['error'])) {
			Q::log("Media/jukebox YouTube request failed: " . substr((string)$response, 0, 300), 'Media');
			return null;
		}
		return $data;
	}

	private static function api($path, $params)
	{
		$base = Q_Config::expect('Media', 'jukebox', 'youtube', 'apiUrl');
		return self::fetchJson("$base/$path?" . http_build_query($params + array('key' => self::apiKey())));
	}

	private static function seconds($iso)
	{
		try {
			$i = new DateInterval($iso);
		} catch (Exception $e) {
			return 0;
		}
		return $i->d * 86400 + $i->h * 3600 + $i->i * 60 + $i->s;
	}

	/**
	 * @return {array} videoId => array(videoId, title, duration, problem)
	 */
	private static function details($videoIds)
	{
		$data = self::api('videos', array(
			'part' => 'snippet,contentDetails,status',
			'id' => implode(',', $videoIds)
		));
		if ($data === null) {
			return null;
		}
		$region = Q_Config::get('Media', 'jukebox', 'youtube', 'region', null);
		$result = array();
		foreach ($data['items'] as $v) {
			$problem = null;
			$restriction = Q::ifset($v, 'contentDetails', 'regionRestriction', array());
			if (empty($v['status']['embeddable'])) {
				$problem = 'That video does not allow embedding';
			} else if (Q::ifset($v, 'contentDetails', 'contentRating', 'ytRating', '') === 'ytAgeRestricted') {
				$problem = 'That video is age restricted';
			} else if ($region and (
				in_array($region, Q::ifset($restriction, 'blocked', array()))
				or (isset($restriction['allowed']) and !in_array($region, $restriction['allowed']))
			)) {
				$problem = 'That video is not available here';
			}
			$result[$v['id']] = array(
				'videoId' => $v['id'],
				'title' => $v['snippet']['title'],
				'duration' => self::seconds($v['contentDetails']['duration']),
				'music' => (Q::ifset($v, 'snippet', 'categoryId', '') === '10'),
				'problem' => $problem
			);
		}
		return $result;
	}

	/**
	 * Look up one video before it goes into the queue.
	 * Without an API key only the title is known (from oEmbed); the player
	 * reports the duration when it loads the video.
	 */
	static function video($videoId, $settings, $isHost = false)
	{
		$cacheKey = "jukebox:video:$videoId";
		$video = Websites_Webpage::cacheGet($cacheKey);
		if (!$video) {
			if (self::apiKey()) {
				$details = self::details(array($videoId));
				if ($details === null) {
					throw new Media_Exception_Jukebox('YouTube did not answer, try again');
				}
				$video = Q::ifset($details, $videoId, null);
			} else {
				$oembed = self::fetchJson(Q_Config::expect('Media', 'jukebox', 'youtube', 'oembedUrl')
					. '?' . http_build_query(array(
						'url' => "https://www.youtube.com/watch?v=$videoId",
						'format' => 'json'
					)));
				$video = $oembed ? array(
					'videoId' => $videoId,
					'title' => $oembed['title'],
					'duration' => 0,
					'music' => null,
					'problem' => null
				) : null;
			}
			if (!$video) {
				throw new Media_Exception_Jukebox('That video is private, removed or cannot be embedded');
			}
			Websites_Webpage::cacheSet($cacheKey, $video, self::CACHE_VIDEO);
		}
		if (!empty($video['problem'])) {
			throw new Media_Exception_Jukebox($video['problem']);
		}
		if (!$isHost and $video['duration']) {
			if ($video['duration'] > $settings['maxSeconds']) {
				throw new Media_Exception_Jukebox('Songs can be at most ' . floor($settings['maxSeconds'] / 60) . ' minutes');
			}
			if ($video['duration'] < $settings['minSeconds']) {
				throw new Media_Exception_Jukebox('That video is too short');
			}
		}
		if (!$isHost and isset($video['music']) and !$video['music'] and empty($settings['includeNonMusic'])) {
			throw new Media_Exception_Jukebox('Only music videos at this party');
		}
		return array_intersect_key($video, array('videoId' => 1, 'title' => 1, 'duration' => 1));
	}

	/**
	 * @param {callable} $spend called only when the answer isn't cached,
	 *  so that cached searches don't count against anyone's quota
	 * @return {array} of array(videoId, title, duration)
	 */
	static function search($query, $settings, $spend)
	{
		$query = mb_strtolower(trim(preg_replace('/\s+/u', ' ', (string)$query)));
		if (mb_strlen($query) < 2) {
			return array();
		}
		if (!self::apiKey()) {
			throw new Media_Exception_Jukebox('Search needs a YouTube API key. Paste a YouTube link instead.');
		}
		$cacheKey = 'jukebox:search:' . md5(Q::json_encode(array(
			$query, $settings['safeSearch'], !empty($settings['includeNonMusic'])
		)));
		$cached = Websites_Webpage::cacheGet($cacheKey);
		if ($cached) {
			$videos = $cached['videos'];
		} else {
			call_user_func($spend);
			$params = array(
				'part' => 'snippet',
				'q' => $query,
				'type' => 'video',
				'videoEmbeddable' => 'true',
				'videoSyndicated' => 'true',
				'safeSearch' => $settings['safeSearch'],
				'order' => 'relevance',
				'maxResults' => 50
			);
			if (empty($settings['includeNonMusic'])) {
				$params['videoCategoryId'] = 10;
			}
			$data = self::api('search', $params);
			if ($data === null) {
				throw new Media_Exception_Jukebox('Search is unavailable right now. Paste a YouTube link instead.');
			}
			$ids = array();
			foreach ($data['items'] as $item) {
				if (!empty($item['id']['videoId'])) {
					$ids[] = $item['id']['videoId'];
				}
			}
			$details = $ids ? self::details($ids) : array();
			$videos = array();
			foreach ($ids as $id) {
				if (!empty($details[$id]) and empty($details[$id]['problem'])) {
					$videos[] = array_intersect_key($details[$id], array('videoId' => 1, 'title' => 1, 'duration' => 1));
				}
			}
			Websites_Webpage::cacheSet($cacheKey, array('videos' => $videos), self::CACHE_SEARCH);
		}
		return array_values(array_filter($videos, function ($v) use ($settings) {
			return $v['duration'] >= $settings['minSeconds'] and $v['duration'] <= $settings['maxSeconds'];
		}));
	}
}
