<?php

function Media_0_4_6_Streams()
{
	$app = Q::app();
	$communityId = Users::communityId();
	$admins = Q_Config::get("Media", "access", "feeds", "admins", array("Users/owners", "Users/admins", "Media/admins"));

	$text = Q_Text::get('Media/content');
	$stream = Streams::fetchOne($app, $communityId, 'Media/galleries');
	if (!$stream) {
		Streams::create($app, $communityId, 'Streams/category', array(
			'name' => 'Media/galleries',
			'title' => $text['categories']['Galleries'],
			'readLevel' => 40,
			'writeLevel' => 20,
			'adminLevel' => 20
		));
	}

	foreach ($admins as $admin) {
		$access = new Streams_Access();
		$access->publisherId = $app;
		$access->streamName = 'Media/galleries';
		$access->ofContactLabel = $admin;
		if (!$access->retrieve()) {
			$access->readLevel = 40;
			$access->writeLevel = 40;
			$access->adminLevel = 40;
			$access->save();
		}
	}

	// Media/gallery and Media/galleryPhoto (config/plugin.json) deliberately
	// reuse Media/episode's and Media/clip's own default icon directories
	// instead of shipping new art -- but those directories (files/Media/icons,
	// gitignored -- see .gitignore -- since they're a deployment-provisioned
	// "files" asset, not source code) only ever had to exist as .png there,
	// because every real episode/clip always gets a real uploaded thumbnail
	// before anyone sees it, so the bare default is normally dead code. A
	// gallery can be published with NO cover photo (cover is optional -- see
	// Media/galleryForm), which actually reaches this default, and
	// Streams.iconUrl()'s client-side default of ext="jpg" (Streams.js) 404s
	// looking for a .jpg file in a directory that only ever had .png ones.
	// Confirmed live. Since this directory is gitignored, the fix has to be
	// code that runs on every environment (here), not committed binaries.
	foreach (array('Media/episode', 'Media/clip') as $iconDir) {
		$dir = Q_PLUGINS_DIR.DS.'Media'.DS.'files'.DS.'Media'.DS.'icons'.DS.$iconDir;
		if (!is_dir($dir)) {
			continue;
		}
		foreach (array('40', '50', '80', '200', '400') as $size) {
			$png = $dir.DS."$size.png";
			$jpg = $dir.DS."$size.jpg";
			if (is_file($png) && !is_file($jpg)) {
				Q_Image::resize($png, $jpg, array());
			}
		}
	}
}

Media_0_4_6_Streams();
