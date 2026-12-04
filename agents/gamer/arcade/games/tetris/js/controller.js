var keys = {
    37: 'left',
    39: 'right',
    40: 'down',
    38: 'rotate',
    32: 'drop'
};

function handleGameKey( keyCode ) {
    if ( typeof keys[ keyCode ] != 'undefined' ) {
        keyPress( keys[ keyCode ] );
        render();
    }
}

document.body.onkeydown = function( e ) {
    handleGameKey( e.keyCode );
};

function initTetrisTouchControls() {
    var pad = document.getElementById( 'tetris-touch-pad' );
    if ( !pad ) {
        return;
    }

    function bindButton( button, keyCode ) {
        var active = function( event ) {
            event.preventDefault();
            handleGameKey( keyCode );
        };
        button.addEventListener( 'touchstart', active, { passive: false } );
        button.addEventListener( 'mousedown', active );
    }

    pad.querySelectorAll( 'button[data-key]' ).forEach( function( button ) {
        bindButton( button, parseInt( button.getAttribute( 'data-key' ), 10 ) );
    } );
}

if ( document.readyState === 'loading' ) {
    document.addEventListener( 'DOMContentLoaded', initTetrisTouchControls );
} else {
    initTetrisTouchControls();
}