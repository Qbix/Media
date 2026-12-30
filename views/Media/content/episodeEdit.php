<div id="content">
<?= Q::tool('Media/episodeEdit', array(
	'jetUrl' => $jetUrl,
	'kind' => $kind,
	'action' => $action,
	'publisherId' => $publisherId,
	'streamName' => $streamName,
	'title' => $title,
	'content' => $content,
	'categories' => $categories,
	'visibility' => $visibility,
	'posterUrl' => $posterUrl,
	'onSiteUrl' => $onSiteUrl,
	'videoDuration' => $videoDuration,
	'priceStream' => $priceStream,
	'pricePerMinute' => $pricePerMinute,
	'allowPerMinute' => $allowPerMinute,
	'allowTeaser' => $allowTeaser,
	'allowClips' => $allowClips,
	'manifest' => $manifest,
	'rootKey' => $rootKey
)) ?>
</div>
