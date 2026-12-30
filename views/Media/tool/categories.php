<?php if (!empty($categoryList)) { ?>
<div class="Media_categories_bar">
	<a class="Media_categories_pill<?php echo empty($category) ? ' Q_selected' : '' ?>" href="<?php echo $baseUrl ?>">All</a>
	<?php foreach ($categoryList as $cat) { ?>
	<a class="Media_categories_pill<?php echo ($category === $cat) ? ' Q_selected' : '' ?>" href="<?php echo $baseUrl . '?category=' . urlencode($cat) ?>"><?php echo htmlspecialchars($cat) ?></a>
	<?php } ?>
</div>
<?php } ?>
