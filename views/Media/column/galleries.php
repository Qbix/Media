<?php
// $title ("{{channel name}}'s photos") is already run through Q::text() ->
// Q_Html::text() in Media_galleries_response_column(), so it's pre-escaped
// here -- safe to echo directly, same as e.g. Fans' own clips.php column
// view does for its "Most Viewed"/"Most Recent" section titles (whose
// .Fans_clips_mostViewed_title / .Fans_clips_mostRecent_title look this
// .Media_galleries_title is meant to match via app CSS -- see Fans.css).
if (!empty($title)) {
?>
<h3 class="Media_galleries_title"><?php echo $title ?></h3>
<?php
}
// Reuses the same .Media_episodes/.Media_episodes_cards grid CSS as the
// clips list (episodePreview.css) -- Media/gallery/preview.js's own cards
// are already styled to live inside that grid (see galleryPreview.css's
// own header comment), so no separate grid CSS is needed here.
echo Q::tool('Streams/related', array(
	"stream" => $channelStream,
	"relationType" => "Media/gallery",
	"realtime" => true,
	"sortable" => false,
	"closeable" => false,
	"editable" => false,
	"infinitescroll" => true,
	"relatedOptions" => array(
		"limit" => 10,
		"offset" => 0,
		"withParticipant" => false
	)
), array(
	'classes' => 'Media_episodes Media_episodes_cards'
)) ?>
