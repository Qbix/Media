<?php

/**
 * Storage of client diagnostics (device performance, WebRTC stats, errors) collected during
 * a session (e.g. a WebRTC call). Data is appended to NDJSON files, one file per connection:
 *   {files}/Media/diagnostics/{kind}/{publisherId}/{roomId}/{sessionId}/{userId}_{connectionId}.ndjson
 * and the connection's device info is kept next to it in {userId}_{connectionId}.json.
 * For WebRTC rooms sessionId is the room stream's "startTime" attribute, so every new session
 * of the same room (see Media_WebRTC::getOrCreateRoomStream with resumeClosed) gets its own folder.
 *
 * Config (Media/webrtc/diagnostics/...):
 *   enabled (true), sampleInterval (5000 ms), uploadInterval (15000 ms), retentionDays (30),
 *   maxRequestBytes (262144), maxRecordsPerRequest (1000), maxConnectionBytes (52428800),
 *   maxReadBytes (2097152)
 *
 * @class Media_Diagnostics
 */
class Media_Diagnostics
{
	/**
	 * Supported session kinds: "webrtc" (call participants), "livestream" (livestreaming editor while it streams or records).
	 * @property $kinds
	 * @type array
	 */
	static $kinds = array('webrtc', 'livestream');

	static function config($key, $default = null)
	{
		return Q_Config::get('Media', 'webrtc', 'diagnostics', $key, $default);
	}

	/**
	 * Options passed to the client
	 * @method clientOptions
	 * @static
	 * @return {array}
	 */
	static function clientOptions()
	{
		return array(
			'enabled' => (bool)self::config('enabled', true),
			'sampleInterval' => (int)self::config('sampleInterval', 5000),
			'uploadInterval' => (int)self::config('uploadInterval', 15000),
			'captureLogs' => (bool)Q_Config::get('Media', 'webrtc', 'debug', false)
		);
	}

	/**
	 * Fetch room stream and check that it is a WebRTC room
	 * @method roomStream
	 * @static
	 * @param {string} $publisherId
	 * @param {string} $streamName
	 * @return {Streams_Stream}
	 * @throws Q_Exception_MissingRow
	 */
	static function roomStream($publisherId, $streamName)
	{
		if (empty($publisherId) || empty($streamName) || strpos($streamName, 'Media/webrtc/') !== 0) {
			throw new Q_Exception_WrongValue(array('field' => 'streamName', 'range' => 'Media/webrtc/...'));
		}
		$userId = Users::loggedInUser(true)->id;
		$stream = Streams_Stream::fetch($userId, $publisherId, $streamName);
		if (!$stream) {
			throw new Q_Exception_MissingRow(array('table' => 'stream', 'criteria' => $streamName));
		}
		return $stream;
	}

	/**
	 * Whether logged in user can send diagnostics for this room (is participant or can join it)
	 * @method canWrite
	 * @static
	 * @param {Streams_Stream} $stream
	 * @return {boolean}
	 */
	static function canWrite($stream)
	{
		$userId = Users::loggedInUser(true)->id;
		if ($stream->publisherId === $userId || $stream->testWriteLevel('join')) {
			return true;
		}
		$participant = $stream->participant($userId);
		return $participant && $participant->state === 'participating';
	}

	/**
	 * Whether logged in user can see diagnostics of all participants (host or co-host)
	 * @method canRead
	 * @static
	 * @param {Streams_Stream} $stream
	 * @return {boolean}
	 */
	static function canRead($stream)
	{
		$userId = Users::loggedInUser(true)->id;
		return $stream->publisherId === $userId || $stream->testAdminLevel('manage');
	}

	/**
	 * @method roomDir
	 * @static
	 * @param {string} $kind
	 * @param {Streams_Stream} $stream
	 * @return {string}
	 */
	static function roomDir($kind, $stream)
	{
		if (!in_array($kind, self::$kinds)) {
			throw new Q_Exception_WrongValue(array('field' => 'kind', 'range' => implode(', ', self::$kinds)));
		}
		$roomId = substr($stream->name, strlen('Media/webrtc/'));
		$base = (defined('APP_FILES_DIR') ? APP_FILES_DIR : Q_FILES_DIR)
			. DS . 'Media' . DS . 'diagnostics' . DS . $kind;
		return $base . DS . self::safeName($stream->publisherId) . DS . self::safeName($roomId);
	}

	/**
	 * Current session id of the room (startTime attribute of room stream)
	 * @method currentSessionId
	 * @static
	 * @param {Streams_Stream} $stream
	 * @return {string}
	 */
	static function currentSessionId($stream)
	{
		$startTime = $stream->getAttribute('startTime', null);
		return $startTime ? (string)(int)$startTime : '0';
	}

	static function safeName($name)
	{
		$name = preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$name);
		if ($name === '') {
			throw new Q_Exception_WrongValue(array('field' => 'name', 'range' => '[A-Za-z0-9_-]+'));
		}
		return $name;
	}

	/**
	 * Append records sent by the client.
	 * @method append
	 * @static
	 * @param {Streams_Stream} $stream room stream
	 * @param {string} $kind "webrtc"
	 * @param {string} $connectionId client connection id (join timestamp)
	 * @param {string} $json JSON {info: {...}, records: [...]}
	 * @return {array} {sessionId, stored}
	 */
	static function append($stream, $kind, $connectionId, $json)
	{
		$maxRequestBytes = (int)self::config('maxRequestBytes', 262144);
		if (strlen($json) > $maxRequestBytes) {
			throw new Q_Exception_WrongValue(array('field' => 'data', 'range' => "at most $maxRequestBytes bytes"));
		}
		$data = json_decode($json, true);
		if (!is_array($data)) {
			throw new Q_Exception_WrongValue(array('field' => 'data', 'range' => 'JSON object'));
		}
		$userId = Users::loggedInUser(true)->id;
		$connectionId = self::safeName($connectionId);
		$sessionId = self::currentSessionId($stream);
		$dir = self::roomDir($kind, $stream) . DS . $sessionId;
		$base = $dir . DS . self::safeName($userId) . '_' . $connectionId;

		$mask = umask(0000);
		if (!is_dir($dir) && !@mkdir($dir, 0777, true) && !is_dir($dir)) {
			umask($mask);
			throw new Q_Exception_FilePermissions(array(
				'action' => 'create', 'filename' => $dir,
				'recommendation' => ' Please set the app files directory to be writable.'
			));
		}

		$now = round(microtime(true) * 1000);
		if (!empty($data['info']) && is_array($data['info'])) {
			$info = $data['info'];
			$info['userId'] = $userId;
			$info['connectionId'] = $connectionId;
			$info['receivedTime'] = $now;
			file_put_contents($base . '.json', Q::json_encode($info), LOCK_EX);
		}

		$stored = 0;
		$records = isset($data['records']) && is_array($data['records']) ? $data['records'] : array();
		$maxRecords = (int)self::config('maxRecordsPerRequest', 1000);
		$records = array_slice($records, 0, $maxRecords);
		$file = $base . '.ndjson';
		$maxConnectionBytes = (int)self::config('maxConnectionBytes', 52428800);
		clearstatcache(true, $file);
		if ($records && (!file_exists($file) || filesize($file) < $maxConnectionBytes)) {
			//batch line lets the reader correct client clock skew: srv - t
			$lines = array(Q::json_encode(array(
				'k' => 'batch',
				't' => isset($data['sentTime']) ? (int)$data['sentTime'] : null,
				'srv' => $now
			)));
			foreach ($records as $record) {
				if (!is_array($record) || empty($record['k'])) {
					continue;
				}
				$lines[] = Q::json_encode($record);
				++$stored;
			}
			file_put_contents($file, implode("\n", $lines) . "\n", FILE_APPEND | LOCK_EX);
		}
		umask($mask);

		if (mt_rand(1, 100) === 1) {
			try {
				self::removeOld($kind);
			} catch (Exception $e) {}
		}

		return array('sessionId' => $sessionId, 'stored' => $stored);
	}

	/**
	 * List sessions of the room, newest first
	 * @method sessions
	 * @static
	 * @param {Streams_Stream} $stream
	 * @param {string} $kind
	 * @return {array} of {id, startTime, modifiedTime, connections}
	 */
	static function sessions($stream, $kind = 'webrtc')
	{
		$dir = self::roomDir($kind, $stream);
		$result = array();
		foreach (glob($dir . DS . '*', GLOB_ONLYDIR) ?: array() as $sessionDir) {
			$files = glob($sessionDir . DS . '*.ndjson') ?: array();
			$modified = filemtime($sessionDir);
			foreach ($files as $f) {
				$modified = max($modified, filemtime($f));
			}
			$id = basename($sessionDir);
			$result[] = array(
				'id' => $id,
				'startTime' => (int)$id,
				'modifiedTime' => $modified * 1000,
				'connections' => count($files)
			);
		}
		usort($result, function ($a, $b) {
			return $b['startTime'] - $a['startTime'];
		});
		return $result;
	}

	/**
	 * Read records of all connections of a session starting from given byte offsets
	 * (so dashboard can poll only new records during the call).
	 * @method read
	 * @static
	 * @param {Streams_Stream} $stream
	 * @param {string} $kind
	 * @param {string} $sessionId
	 * @param {array} [$offsets] connection key => byte offset already read
	 * @return {array} connection key => {info, records, offset, size, more}
	 */
	static function read($stream, $kind, $sessionId, $offsets = array())
	{
		$dir = self::roomDir($kind, $stream) . DS . self::safeName($sessionId);
		$maxReadBytes = (int)self::config('maxReadBytes', 2097152);
		$result = array();
		foreach (glob($dir . DS . '*.ndjson') ?: array() as $file) {
			$key = basename($file, '.ndjson');
			$offset = isset($offsets[$key]) ? max(0, (int)$offsets[$key]) : 0;
			clearstatcache(true, $file);
			$size = filesize($file);
			$infoFile = $dir . DS . $key . '.json';
			$item = array(
				'info' => ($offset === 0 && file_exists($infoFile))
					? json_decode(file_get_contents($infoFile), true)
					: null,
				'records' => array(),
				'offset' => $offset,
				'size' => $size,
				'more' => false
			);
			if ($size > $offset) {
				$fp = fopen($file, 'rb');
				fseek($fp, $offset);
				$chunk = fread($fp, min($maxReadBytes, $size - $offset));
				fclose($fp);
				//only complete lines
				$lastNewLine = strrpos($chunk, "\n");
				if ($lastNewLine !== false) {
					$chunk = substr($chunk, 0, $lastNewLine + 1);
					foreach (explode("\n", $chunk) as $line) {
						if ($line === '') continue;
						$record = json_decode($line, true);
						if ($record !== null) $item['records'][] = $record;
					}
					$item['offset'] = $offset + strlen($chunk);
				}
				$item['more'] = $item['offset'] < $size;
			}
			$result[$key] = $item;
		}
		return $result;
	}

	/**
	 * Remove session folders older than retentionDays
	 * @method removeOld
	 * @static
	 * @param {string} $kind
	 */
	static function removeOld($kind)
	{
		$days = (float)self::config('retentionDays', 30);
		if ($days <= 0) return;
		$base = (defined('APP_FILES_DIR') ? APP_FILES_DIR : Q_FILES_DIR)
			. DS . 'Media' . DS . 'diagnostics' . DS . $kind;
		$threshold = time() - $days * 86400;
		foreach (glob($base . DS . '*' . DS . '*' . DS . '*', GLOB_ONLYDIR) ?: array() as $sessionDir) {
			$modified = filemtime($sessionDir);
			foreach (glob($sessionDir . DS . '*') ?: array() as $f) {
				$modified = max($modified, filemtime($f));
			}
			if ($modified >= $threshold) continue;
			foreach (glob($sessionDir . DS . '*') ?: array() as $f) {
				@unlink($f);
			}
			@rmdir($sessionDir);
		}
	}
}
