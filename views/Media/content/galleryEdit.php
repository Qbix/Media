<div id="content">
<?= Q::tool('Media/galleryUpload', array(
	'jetUrl' => $jetUrl,
	'action' => 'Media/dropGallery',
	'publisherId' => $publisherId,
	'streamName' => $streamName,
	'title' => $title,
	'content' => $content,
	'categories' => $categories,
	'visibility' => $visibility,
	'coverUrl' => $coverUrl,
	'onSiteUrl' => $onSiteUrl,
	'priceGallery' => $priceGallery
)) ?>
</div>
