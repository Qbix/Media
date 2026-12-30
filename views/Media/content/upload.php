<div id="content">
<?= Q::tool('Media/upload', array(
	'jetUrl' => $jetUrl,
	'actionVideo' => 'Media/dropVideo',
	'actionGallery' => 'Media/dropGallery'
)) ?>
</div>
