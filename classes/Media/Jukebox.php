<?php

/**
 * @module Media
 */

/**
 * A collaborative YouTube jukebox. Guests add songs from their phones, the
 * queue is ordered fairly, guests vote songs earlier or later, and one player
 * device plays them with a crossfade.
 *
 * State lives in a "Media/jukebox" stream (what is playing, what is locked in
 * next, settings) and one "Media/jukebox/request" stream per queued song,
 * related to the jukebox with "Media/jukebox/queue" and later
 * "Media/jukebox/played". Every change is made on the server inside a
 * transaction that locks the jukebox row, then announced with a
 * "Media/jukebox/changed" message.
 *
 * The attributes column holds 1023 characters, so attribute names are short:
 * now = {r: request name, v: videoId, d: duration, s: started (seconds),
 * p: paused position, rd: round}, next = request name, seq, ps (play count),
 * set = settings that differ from the defaults, pl = {id, t} player lease.
 * @class Media_Jukebox
 */
class Media_Jukebox
{
	const ROUND = 100000;
	const LEASE_SECONDS = 15;

	// ---------------------------------------------------------- identity

	static function key($jukebox)
	{
		return $jukebox->publisherId . '/' . $jukebox->name;
	}

	static function url($jukebox)
	{
		$parts = explode('/', $jukebox->name);
		return rtrim(Q_Request::baseUrl(), '/') . '/jukebox/' . $jukebox->publisherId . '/' . end($parts);
	}

	static function eventUrl($event)
	{
		$parts = explode('/', $event->name);
		return rtrim(Q_Request::baseUrl(), '/') . '/event/' . $event->publisherId . '/' . end($parts);
	}

	static function userId()
	{
		$user = Users::loggedInUser(false, false);
		return $user ? $user->id : null;
	}

	/**
	 * The Calendars/event this jukebox plays at, as seen by the logged-in user
	 */
	static function event($jukebox)
	{
		$event = Streams_Stream::fetch((string)self::userId(), $jukebox->publisherId, $jukebox->getAttribute('ev', ''));
		if (!$event) {
			throw new Media_Exception_Jukebox('The event for this jukebox is gone');
		}
		return $event;
	}

	/**
	 * Whoever runs the event runs its jukebox: the publisher, and anyone the
	 * event's own access rows make a manager (staff, organizers).
	 */
	static function canHost($event)
	{
		$userId = self::userId();
		return $userId and ($userId === $event->publisherId
			or $event->testWriteLevel('close') or $event->testAdminLevel('manage'));
	}

	/**
	 * What the event says about the logged-in user
	 * @return {array} isHost, going, checkedIn
	 */
	static function attendance($event)
	{
		$r = array('isHost' => (bool)self::canHost($event), 'going' => false, 'checkedIn' => false);
		if (!($userId = self::userId())) {
			return $r;
		}
		$rows = Streams_Participant::select()->where(array(
			'publisherId' => $event->publisherId,
			'streamName' => $event->name,
			'userId' => $userId,
			'state' => 'participating'
		))->ignoreCache()->fetchDbRows();
		if ($p = reset($rows)) {
			// the roles Calendars writes when someone's QR code is scanned
			$r['checkedIn'] = ($p->testRoles('attendee') or $p->testRoles('arrived'));
			$r['going'] = ($r['checkedIn'] or $p->getExtra('going') === 'yes');
		}
		return $r;
	}

	static function requireHost($jukebox)
	{
		if (!self::canHost(self::event($jukebox))) {
			throw new Users_Exception_NotAuthorized();
		}
	}

	/**
	 * @return {array} the attendance, with "name" added
	 */
	static function requireAttendee($jukebox)
	{
		$user = Users::loggedInUser(true);
		$event = self::event($jukebox);
		$a = self::attendance($event);
		if (!$a['isHost'] and !$a['going']) {
			throw new Media_Exception_Jukebox('RSVP to the event to add songs');
		}
		$end = (float)$event->getAttribute('endTime', 0);
		if (!$a['isHost'] and $end and $end < time()) {
			throw new Media_Exception_Jukebox('This event is over');
		}
		$a['name'] = self::cleanName($user->displayName(array('show' => 'f')), 24) ?: 'Guest';
		return $a;
	}

	/**
	 * How many songs this person may have, which goes up once they check in
	 */
	static function limits($settings, $checkedIn)
	{
		return $checkedIn
			? array($settings['maxPendingCheckedIn'], $settings['addsPerHourCheckedIn'])
			: array($settings['maxPending'], $settings['addsPerHour']);
	}

	private static function cleanName($name, $max = 40)
	{
		$name = trim(preg_replace('/[\x00-\x1F\x7F<>]+/u', '', (string)$name));
		return mb_substr($name, 0, $max);
	}

	private static function quota($resourceId, $name, $problem, $userId = null)
	{
		$quota = Users_Quota::check((string)$userId, $resourceId, $name, false, 1, array(), false);
		if ($quota instanceof Users_Quota) {
			$quota->used(1);
			return;
		}
		throw new Media_Exception_Jukebox($problem);
	}

	// ---------------------------------------------------------- settings

	static function settings($jukebox)
	{
		$defaults = Q_Config::expect('Media', 'jukebox', 'defaults');
		return array_merge($defaults, (array)$jukebox->getAttribute('set', array()));
	}

	// ---------------------------------------------------------- lifecycle

	/**
	 * The jukebox of an event, if it has one
	 */
	static function forEvent($event)
	{
		$rows = Streams_RelatedTo::select()->where(array(
			'toPublisherId' => $event->publisherId,
			'toStreamName' => $event->name,
			'type' => 'Media/jukebox'
		))->limit(1)->fetchDbRows();
		return $rows ? Streams_Stream::fetch(
			$rows[0]->fromPublisherId, $rows[0]->fromPublisherId, $rows[0]->fromStreamName
		) : null;
	}

	/**
	 * Give an event a jukebox. Only whoever runs the event may.
	 */
	static function create($event)
	{
		if (!self::canHost($event)) {
			throw new Users_Exception_NotAuthorized();
		}
		if ($jukebox = self::forEvent($event)) {
			return $jukebox;
		}
		$publisherId = $event->publisherId;
		$jukebox = Streams::create($publisherId, $publisherId, 'Media/jukebox', array(
			'name' => 'Media/jukebox/' . Q_Utils::randomString(12),
			'title' => $event->title,
			'attributes' => array('seq' => 0, 'ps' => 0, 'ev' => $event->name)
		), array('skipAccess' => true));
		Streams::relate($publisherId, $publisherId, $event->name, 'Media/jukebox',
			$publisherId, $jukebox->name, array('skipAccess' => true));
		return $jukebox;
	}

	/**
	 * A new Calendars event with a jukebox on it
	 */
	static function party($title, $startTime, $timezoneName = null, $hours = 5)
	{
		$user = Users::loggedInUser(true);
		$title = self::cleanName($title, 80) ?: 'Party';
		self::quota('Media/jukebox/create', 'Media/jukebox/create',
			'Too many parties started today', $user->id);
		$startTime = max(time() + 60, (int)$startTime);
		$event = Calendars_Event::create(array(
			'eventTitle' => $title,
			'interestTitle' => 'Parties: Music',
			'publisherId' => $user->id,
			'startTime' => $startTime,
			'endTime' => $startTime + $hours * 3600,
			'timezoneName' => in_array($timezoneName, timezone_identifiers_list(), true)
				? $timezoneName : date_default_timezone_get()
		), true);
		if (is_array($event)) {
			$event = $event['stream'];
		}
		return self::create(Streams_Stream::fetch($user->id, $event->publisherId, $event->name));
	}

	// ---------------------------------------------------------- reading

	static function fetch($publisherId, $streamName)
	{
		if (strpos((string)$streamName, 'Media/jukebox/') !== 0) {
			$streamName = 'Media/jukebox/' . $streamName;
		}
		$jukebox = Streams_Stream::fetch($publisherId, $publisherId, $streamName);
		if (!$jukebox or $jukebox->type !== 'Media/jukebox') {
			throw new Media_Exception_Jukebox('No such party');
		}
		return $jukebox;
	}

	/**
	 * @return {array} requests related with $type, in weight order,
	 *  each array(r, videoId, title, duration, userId, by, net, t, weight)
	 */
	static function items($jukebox, $type = 'Media/jukebox/queue', $limit = 100, $ascending = true)
	{
		$relations = Streams_RelatedTo::select()->where(array(
			'toPublisherId' => $jukebox->publisherId,
			'toStreamName' => $jukebox->name,
			'type' => $type
		))->orderBy('weight', $ascending)->limit($limit)->ignoreCache()->fetchDbRows();
		$names = array();
		foreach ($relations as $r) {
			$names[] = $r->fromStreamName;
		}
		if (!$names) {
			return array();
		}
		$streams = Streams_Stream::select()->where(array(
			'publisherId' => $jukebox->publisherId,
			'name' => $names
		))->ignoreCache()->fetchDbRows(null, '', 'name');
		$items = array();
		foreach ($relations as $r) {
			if (empty($streams[$r->fromStreamName])) {
				continue;
			}
			$items[] = self::item($streams[$r->fromStreamName]) + array('weight' => (float)$r->weight);
		}
		return $items;
	}

	private static function item($stream)
	{
		return array(
			'r' => $stream->name,
			'videoId' => $stream->getAttribute('v'),
			'title' => $stream->title,
			'duration' => (float)$stream->getAttribute('d', 0),
			'userId' => $stream->getAttribute('u'),
			'by' => $stream->getAttribute('by'),
			'net' => (int)$stream->getAttribute('net', 0),
			't' => (int)$stream->getAttribute('t', 0),
			'rd' => (int)$stream->getAttribute('rd', 0)
		);
	}

	private static function request($jukebox, $name)
	{
		if (!$name) {
			return null;
		}
		$rows = Streams_Stream::select()->where(array(
			'publisherId' => $jukebox->publisherId,
			'name' => $name
		))->ignoreCache()->fetchDbRows();
		return $rows ? reset($rows) : null;
	}

	/**
	 * Everything a screen or a phone needs to draw itself.
	 */
	static function state($jukebox)
	{
		$settings = self::settings($jukebox);
		$userId = self::userId();
		$event = self::event($jukebox);
		if (!$event->testReadLevel('content')) {
			throw new Users_Exception_NotAuthorized();
		}
		$me = self::attendance($event);
		$isHost = $me['isHost'];
		list($maxPending) = self::limits($settings, $me['checkedIn']);
		$queue = self::items($jukebox);
		$recent = self::items($jukebox, 'Media/jukebox/played', 6, false);
		$now = $jukebox->getAttribute('now', null);
		$next = $jukebox->getAttribute('next', null);
		$nowOut = null;
		if ($now) {
			$stream = self::request($jukebox, $now['r']);
			$nowOut = ($stream ? self::item($stream) : array('r' => $now['r'], 'videoId' => $now['v']));
			$nowOut['duration'] = (float)$now['d'];
			$nowOut['started'] = (float)$now['s'];
			$nowOut['paused'] = isset($now['p']);
			$nowOut['skip'] = !empty($now['k']);
			$nowOut['position'] = max(0, isset($now['p']) ? $now['p'] : microtime(true) - $now['s']);
		}
		$nextOut = null;
		$upcoming = array();
		$pending = 0;
		foreach ($queue as $item) {
			if ($now and $item['r'] === $now['r']) {
				continue;
			}
			$item['mine'] = ($userId and $item['userId'] === $userId);
			if ($item['mine']) {
				++$pending;
			}
			if ($item['r'] === $next) {
				$nextOut = $item;
			} else {
				$upcoming[] = $item;
			}
		}
		foreach ($upcoming as &$item) {
			unset($item['userId'], $item['weight'], $item['t']);
		}
		unset($item);
		$pl = $jukebox->getAttribute('pl', null);
		$live = $pl && $pl['t'] > time() - self::LEASE_SECONDS;
		$state = array(
			'publisherId' => $jukebox->publisherId,
			'streamName' => $jukebox->name,
			'title' => $jukebox->title,
			'settings' => $settings,
			'now' => $nowOut,
			'next' => $nextOut,
			'queue' => $upcoming,
			'recent' => $recent,
			'serverTime' => microtime(true),
			'hasPlayer' => $live,
			'eventUrl' => self::eventUrl($event),
			'startTime' => (float)$event->getAttribute('startTime', 0),
			'me' => $me + array(
				'userId' => $userId,
				'canAdd' => ($userId and ($isHost or $me['going'])),
				'pending' => $pending,
				'maxPending' => $maxPending
			)
		);
		if ($isHost) {
			$state['starter'] = self::starter($jukebox);
		}
		return $state;
	}

	// ---------------------------------------------------------- writing

	/**
	 * Run $callback with the jukebox row locked, save the row, commit,
	 * and announce the change if the callback returns true.
	 */
	private static function locked($jukebox, $callback)
	{
		$fresh = Streams_Stream::select()->where(array(
			'publisherId' => $jukebox->publisherId,
			'name' => $jukebox->name
		))->begin()->fetchDbRow();
		try {
			$before = $fresh->attributes;
			$changed = call_user_func($callback, $fresh);
			if (self::lockIfDue($fresh)) {
				$changed = true;
			}
			$fresh->save(false, true);
		} catch (Exception $e) {
			Streams_Stream::rollback()->execute();
			throw $e;
		}
		$jukebox->copyFrom($fresh->fields, '', false, false);
		if ($changed) {
			$userId = self::userId();
			Streams_Message::post($userId ? $userId : $fresh->publisherId,
				$fresh->publisherId, $fresh->name,
				array('type' => 'Media/jukebox/changed', 'content' => ''), true);
		}
		return $fresh;
	}

	/**
	 * Seconds before the end at which the next song locks. Never so late that
	 * the player couldn't hear of it, buffer it and still crossfade in full.
	 */
	static function lockWindow($settings)
	{
		return max($settings['lockSeconds'], $settings['crossfadeSeconds'] + 10);
	}

	/**
	 * Once the current song is within lockSeconds of its end, the head of the
	 * queue becomes "next" and can no longer be moved or overtaken.
	 */
	private static function lockIfDue($jukebox)
	{
		$now = $jukebox->getAttribute('now', null);
		if (!$now or $jukebox->getAttribute('next', null) or empty($now['d'])) {
			return false;
		}
		$settings = self::settings($jukebox);
		$position = isset($now['p']) ? $now['p'] : microtime(true) - $now['s'];
		if ($now['d'] - $position > self::lockWindow($settings)) {
			return false;
		}
		foreach (self::items($jukebox) as $item) {
			if ($item['r'] !== $now['r']) {
				$jukebox->setAttribute('next', $item['r']);
				return true;
			}
		}
		return false;
	}

	/**
	 * Called by read requests too, so the lock doesn't depend on someone writing.
	 */
	static function tick($jukebox)
	{
		$now = $jukebox->getAttribute('now', null);
		if (!$now or $jukebox->getAttribute('next', null) or empty($now['d'])) {
			return $jukebox;
		}
		$settings = self::settings($jukebox);
		$position = isset($now['p']) ? $now['p'] : microtime(true) - $now['s'];
		if ($now['d'] - $position > self::lockWindow($settings)
		or count(self::items($jukebox, 'Media/jukebox/queue', 2)) < 2) {
			return $jukebox;
		}
		return self::locked($jukebox, function () {
			return false;
		});
	}

	/**
	 * Fair order: everyone's first song goes before anyone's second.
	 */
	private static function weightFor($jukebox, $userId)
	{
		$now = $jukebox->getAttribute('now', null);
		$queue = self::items($jukebox);
		$played = self::items($jukebox, 'Media/jukebox/played', 30, false);
		if ($now) {
			$current = $now['rd'];
		} else if ($queue) {
			$current = (int)floor($queue[0]['weight'] / self::ROUND);
		} else {
			$current = $played ? $played[0]['rd'] : 1;
		}
		$current = max(1, $current);
		$mine = 0;
		foreach ($queue as $item) {
			if ($item['userId'] === $userId) {
				$mine = max($mine, (int)floor($item['weight'] / self::ROUND));
			}
		}
		// a song of theirs that already played in this round used up their turn
		foreach ($played as $item) {
			if ($item['userId'] === $userId and $item['rd'] >= $current) {
				$mine = max($mine, $item['rd']);
			}
		}
		$round = max($current, $mine + 1);
		$seq = (int)$jukebox->getAttribute('seq', 0) + 1;
		$jukebox->setAttribute('seq', $seq);
		return $round * self::ROUND + $seq;
	}

	private static function newRequest($jukebox, $video, $userId, $by)
	{
		$name = 'Media/jukebox/request/' . Q_Utils::randomString(10);
		$stream = Streams::create($jukebox->publisherId, $jukebox->publisherId, 'Media/jukebox/request', array(
			'name' => $name,
			'title' => mb_substr($video['title'], 0, 200),
			'attributes' => array(
				'v' => $video['videoId'],
				'd' => $video['duration'],
				'u' => $userId,
				'by' => $by,
				'net' => 0,
				't' => time()
			)
		), array('skipAccess' => true));
		return $stream;
	}

	private static function relate($jukebox, $name, $type, $weight)
	{
		Streams::relate($jukebox->publisherId, $jukebox->publisherId, $jukebox->name, $type,
			$jukebox->publisherId, $name, array('skipAccess' => true, 'weight' => $weight));
	}

	private static function unrelate($jukebox, $name, $type)
	{
		Streams::unrelate($jukebox->publisherId, $jukebox->publisherId, $jukebox->name, $type,
			$jukebox->publisherId, $name, array('skipAccess' => true));
	}

	/**
	 * Add a song to the queue
	 * @param {Streams_Stream} $jukebox
	 * @param {string} $videoIdOrUrl
	 * @return {array} the new item
	 */
	static function add($jukebox, $videoIdOrUrl)
	{
		$a = self::requireAttendee($jukebox);
		$by = $a['name'];
		$userId = self::userId();
		$isHost = $a['isHost'];
		$settings = self::settings($jukebox);
		list($maxPending, $addsPerHour) = self::limits($settings, $a['checkedIn']);
		$more = (!$a['checkedIn'] and $settings['maxPendingCheckedIn'] > $maxPending)
			? ' Check in at the event to add more.' : '';
		$videoId = Media_Jukebox_Youtube::videoId($videoIdOrUrl);
		if (!$videoId) {
			throw new Media_Exception_Jukebox('That is not a YouTube video link');
		}
		$video = Media_Jukebox_Youtube::video($videoId, $settings, $isHost);
		$added = null;
		self::locked($jukebox, function ($j) use ($video, $userId, $by, $isHost, $settings, $maxPending, $addsPerHour, $more, &$added) {
			$queue = self::items($j);
			$played = self::items($j, 'Media/jukebox/played', 100, false);
			foreach ($queue as $item) {
				if ($item['videoId'] === $video['videoId']) {
					throw new Media_Exception_Jukebox('That song is already in the queue');
				}
			}
			if (!$isHost) {
				foreach ($played as $item) {
					if ($item['videoId'] === $video['videoId']
					and $item['t'] > time() - $settings['repeatHours'] * 3600) {
						throw new Media_Exception_Jukebox('That song played recently');
					}
				}
				$now = $j->getAttribute('now', null);
				$pending = 0;
				$hour = 0;
				foreach (array_merge($queue, $played) as $i => $item) {
					if ($item['userId'] !== $userId) {
						continue;
					}
					if ($i < count($queue) and (!$now or $item['r'] !== $now['r'])) {
						++$pending;
					}
					if ($item['t'] > time() - 3600) {
						++$hour;
					}
				}
				if ($pending >= $maxPending) {
					throw new Media_Exception_Jukebox("You already have $pending songs waiting. Add another after one plays.$more");
				}
				if ($hour >= $addsPerHour) {
					throw new Media_Exception_Jukebox('That is your limit for this hour');
				}
			}
			$weight = self::weightFor($j, $userId);
			$stream = self::enqueue($j, $video, $userId, $by, $weight);
			$added = array('r' => $stream->name, 'videoId' => $video['videoId'], 'title' => $stream->title);
			return true;
		});
		return $added;
	}

	private static function enqueue($jukebox, $video, $userId, $by, $weight)
	{
		$stream = self::newRequest($jukebox, $video, $userId, $by);
		self::relate($jukebox, $stream->name, 'Media/jukebox/queue', $weight);
		return $stream;
	}

	/**
	 * Move a waiting song one place earlier or later.
	 * @param {integer} $direction -1 for earlier, 1 for later
	 */
	static function vote($jukebox, $requestName, $direction)
	{
		self::requireAttendee($jukebox);
		$userId = self::userId();
		$direction = $direction < 0 ? -1 : 1;
		self::locked($jukebox, function ($j) use ($requestName, $direction, $userId) {
			$now = $j->getAttribute('now', null);
			$next = $j->getAttribute('next', null);
			$movable = array();
			foreach (self::items($j) as $item) {
				if ($item['r'] !== $next and (!$now or $item['r'] !== $now['r'])) {
					$movable[] = $item;
				}
			}
			$i = null;
			foreach ($movable as $k => $item) {
				if ($item['r'] === $requestName) {
					$i = $k;
				}
			}
			if ($i === null) {
				throw new Media_Exception_Jukebox('That song is locked in or already gone');
			}
			if (!isset($movable[$i + $direction])) {
				throw new Media_Exception_Jukebox($direction < 0 ? 'It is already first in line' : 'It is already last');
			}
			self::spendVote($j, $userId);
			self::swap($j, $movable[$i], $movable[$i + $direction], $direction);
			return true;
		});
	}

	private static function spendVote($jukebox, $userId)
	{
		self::quota(self::key($jukebox), 'Media/jukebox/vote', 'One vote a minute. Try again shortly.', $userId);
	}

	private static function swap($jukebox, $item, $other, $direction)
	{
		foreach (array(array($item, $other['weight']), array($other, $item['weight'])) as $pair) {
			Streams_RelatedTo::update()->set(array('weight' => $pair[1]))->where(array(
				'toPublisherId' => $jukebox->publisherId,
				'toStreamName' => $jukebox->name,
				'type' => 'Media/jukebox/queue',
				'fromPublisherId' => $jukebox->publisherId,
				'fromStreamName' => $pair[0]['r']
			))->execute();
		}
		$stream = self::request($jukebox, $item['r']);
		$stream->setAttribute('net', (int)$stream->getAttribute('net', 0) - $direction);
		$stream->save();
	}

	/**
	 * The host can remove any waiting song, a guest only their own.
	 */
	static function remove($jukebox, $requestName)
	{
		$userId = Users::loggedInUser(true)->id;
		$isHost = self::canHost(self::event($jukebox));
		self::locked($jukebox, function ($j) use ($requestName, $userId, $isHost) {
			$now = $j->getAttribute('now', null);
			foreach (self::items($j) as $item) {
				if ($item['r'] !== $requestName or ($now and $now['r'] === $requestName)) {
					continue;
				}
				$locked = ($j->getAttribute('next', null) === $requestName);
				if (!$isHost and ($item['userId'] !== $userId or $locked)) {
					throw new Users_Exception_NotAuthorized();
				}
				if ($locked) {
					$j->clearAttribute('next');
				}
				self::unrelate($j, $requestName, 'Media/jukebox/queue');
				return true;
			}
			return false;
		});
	}

	// ---------------------------------------------------------- playback

	/**
	 * Only one device plays. It holds a lease that it renews by reporting.
	 */
	static function claim($jukebox, $playerId, $takeOver = false)
	{
		self::requireHost($jukebox);
		$ok = false;
		self::locked($jukebox, function ($j) use ($playerId, $takeOver, &$ok) {
			$ok = self::lease($j, $playerId, $takeOver);
			return false;
		});
		return $ok;
	}

	private static function lease($jukebox, $playerId, $takeOver = false)
	{
		$pl = $jukebox->getAttribute('pl', null);
		if (!$takeOver and $pl and $pl['id'] !== $playerId
		and $pl['t'] > time() - self::LEASE_SECONDS) {
			return false;
		}
		$jukebox->setAttribute('pl', array('id' => substr((string)$playerId, 0, 24), 't' => time()));
		return true;
	}

	/**
	 * The player starts the next song.
	 * @param {string} $current the request name the player believes is playing,
	 *  or "" if nothing is. A stale value does nothing, so retries are safe.
	 * @param {boolean} [$failed=false] the current video could not be played
	 */
	static function advance($jukebox, $playerId, $current, $failed = false)
	{
		self::requireHost($jukebox);
		self::locked($jukebox, function ($j) use ($playerId, $current, $failed) {
			if (!self::lease($j, $playerId)) {
				return false;
			}
			return self::step($j, (string)$current, $failed);
		});
	}

	private static function step($j, $current, $failed)
	{
		$now = $j->getAttribute('now', null);
		if (($now ? $now['r'] : '') !== $current) {
			return false;
		}
		$next = $j->getAttribute('next', null);
		$queue = self::items($j);
		if ($now) {
			self::unrelate($j, $now['r'], 'Media/jukebox/queue');
			if ($stream = self::request($j, $now['r'])) {
				$stream->setAttribute('rd', $now['rd']);
				$stream->save();
			}
			if (!$failed) {
				$ps = (int)$j->getAttribute('ps', 0) + 1;
				$j->setAttribute('ps', $ps);
				self::relate($j, $now['r'], 'Media/jukebox/played', $ps);
			}
		}
		$chosen = null;
		foreach ($queue as $item) {
			if ($now and $item['r'] === $now['r']) {
				continue;
			}
			if ($item['r'] === $next) {
				$chosen = $item;
				break;
			}
			if (!$chosen) {
				$chosen = $item;
				if (!$next) {
					break;
				}
			}
		}
		if (!$chosen) {
			$chosen = self::starterItem($j, $now ? $now['rd'] : 1);
		}
		$j->clearAttribute('next');
		if (!$chosen) {
			$j->clearAttribute('now');
			return true;
		}
		$rd = (int)floor($chosen['weight'] / self::ROUND);
		$j->setAttribute('now', array(
			'r' => $chosen['r'],
			'v' => $chosen['videoId'],
			'd' => $chosen['duration'],
			's' => round(microtime(true), 2),
			'rd' => $rd
		));
		return true;
	}

	/**
	 * The player reports where it is, which keeps everyone's clock right
	 * through pauses and buffering, and supplies durations we didn't know.
	 */
	static function progress($jukebox, $playerId, $current, $position, $duration)
	{
		self::requireHost($jukebox);
		self::locked($jukebox, function ($j) use ($playerId, $current, $position, $duration) {
			if (!self::lease($j, $playerId)) {
				return false;
			}
			$now = $j->getAttribute('now', null);
			if (!$now or $now['r'] !== $current) {
				return false;
			}
			$changed = false;
			if ($duration > 0 and abs($duration - $now['d']) > 1) {
				$now['d'] = round($duration, 1);
				$changed = true;
			}
			$position = max(0, (float)$position);
			if (isset($now['p'])) {
				$now['p'] = round($position, 2);
			} else {
				$s = microtime(true) - $position;
				if (abs($s - $now['s']) > 2) {
					$changed = true;
				}
				$now['s'] = round($s, 2);
			}
			$j->setAttribute('now', $now);
			return $changed;
		});
	}

	static function pause($jukebox, $paused)
	{
		self::requireHost($jukebox);
		self::locked($jukebox, function ($j) use ($paused) {
			$now = $j->getAttribute('now', null);
			if (!$now or isset($now['p']) === (bool)$paused) {
				return false;
			}
			if ($paused) {
				$now['p'] = round(max(0, microtime(true) - $now['s']), 2);
			} else {
				$now['s'] = round(microtime(true) - $now['p'], 2);
				unset($now['p']);
			}
			$j->setAttribute('now', $now);
			return true;
		});
	}

	/**
	 * The host asks the player to move on. The player crossfades and then
	 * calls advance(), so the request is only recorded here.
	 */
	static function skip($jukebox, $current)
	{
		self::requireHost($jukebox);
		self::locked($jukebox, function ($j) use ($current) {
			$now = $j->getAttribute('now', null);
			if (!$now or $now['r'] !== $current) {
				return false;
			}
			$pl = $j->getAttribute('pl', null);
			if (!$pl or $pl['t'] <= time() - self::LEASE_SECONDS) {
				return self::step($j, $current, false);
			}
			// ending it "now" makes the lock due, and the player sees skip
			$now['k'] = 1;
			$j->setAttribute('now', $now);
			if (!$j->getAttribute('next', null)) {
				foreach (self::items($j) as $item) {
					if ($item['r'] !== $current) {
						$j->setAttribute('next', $item['r']);
						break;
					}
				}
			}
			return true;
		});
	}

	// ---------------------------------------------------------- settings

	static function configure($jukebox, $changes, $starter = null)
	{
		self::requireHost($jukebox);
		$limits = array(
			'crossfadeSeconds' => array(0, 20),
			'lockSeconds' => array(5, 60),
			'maxPending' => array(1, 20),
			'addsPerHour' => array(1, 100),
			'maxPendingCheckedIn' => array(1, 50),
			'addsPerHourCheckedIn' => array(1, 200),
			'repeatHours' => array(0, 48),
			'maxSeconds' => array(60, 7200)
		);
		$clean = array();
		foreach ((array)$changes as $k => $v) {
			if (isset($limits[$k])) {
				$clean[$k] = max($limits[$k][0], min($limits[$k][1], (int)$v));
			} else if (in_array($k, array('includeNonMusic', 'fadeThrough'))) {
				$clean[$k] = ($v and $v !== 'false');
			} else if ($k === 'safeSearch' and in_array($v, array('moderate', 'strict'))) {
				$clean[$k] = $v;
			}
		}
		$videos = null;
		if ($starter !== null) {
			$videos = array();
			$settings = self::settings($jukebox);
			foreach (array_slice(preg_split('/[\s,]+/', trim($starter), -1, PREG_SPLIT_NO_EMPTY), 0, 50) as $link) {
				if ($videoId = Media_Jukebox_Youtube::videoId($link)) {
					$videos[] = Media_Jukebox_Youtube::video($videoId, $settings, true);
				}
			}
		}
		self::locked($jukebox, function ($j) use ($clean, $videos) {
			$defaults = Q_Config::expect('Media', 'jukebox', 'defaults');
			$set = array_merge((array)$j->getAttribute('set', array()), $clean);
			foreach ($set as $k => $v) {
				if ($defaults[$k] === $v) {
					unset($set[$k]);
				}
			}
			if ($set) {
				$j->setAttribute('set', $set);
			} else {
				$j->clearAttribute('set');
			}
			if ($videos !== null) {
				$j->content = Q::json_encode($videos);
			}
			return true;
		});
	}

	/**
	 * Songs the host lines up for when nobody has asked for anything.
	 */
	static function starter($jukebox)
	{
		$videos = $jukebox->content ? json_decode($jukebox->content, true) : null;
		return is_array($videos) ? $videos : array();
	}

	private static function starterItem($j, $round)
	{
		$videos = self::starter($j);
		if (!$videos) {
			return null;
		}
		$i = (int)$j->getAttribute('si', 0);
		$video = $videos[$i % count($videos)];
		$j->setAttribute('si', ($i + 1) % count($videos));
		$weight = max(1, $round) * self::ROUND;
		$stream = self::enqueue($j, $video, '', 'House mix', $weight);
		return self::item($stream) + array('weight' => $weight);
	}
}
