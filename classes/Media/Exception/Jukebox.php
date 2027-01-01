<?php

/**
 * @module Media
 */
class Media_Exception_Jukebox extends Q_Exception
{
	/**
	 * A jukebox request that can't be carried out, with a message meant to be
	 * shown to the person who made it. The message is passed as a string
	 * rather than through a Q_Exception::add() template: a long-running PHP
	 * worker can reset the template registry while this class stays loaded,
	 * and the person would then see the class name.
	 * @class Media_Exception_Jukebox
	 * @constructor
	 * @extends Q_Exception
	 * @param {string} $message
	 */
}
