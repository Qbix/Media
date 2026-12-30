const Q = require('Q');

/**
 * The browser says who it is when joining a call. Believe it only if the
 * connection also carries a capability, signed by the PHP server, for that user.
 */
module.exports = function (socket, claimedUserId) {
    if (Q.Config.get(['Media', 'webrtc', 'allowUnverifiedSockets'], false)) {
        return true;
    }
    let capability;
    try {
        capability = JSON.parse(socket.handshake.auth.capability);
    } catch (e) {
        return false;
    }
    return !!capability && !!claimedUserId
        && capability.userId === claimedUserId
        && Q.Config.get(['Q', 'socket', 'permissions'], []).some(function (permission) {
            // validateCapability checks the signature and the time window
            return Q.Utils.validateCapability(Q.copy(capability), permission);
        });
};
