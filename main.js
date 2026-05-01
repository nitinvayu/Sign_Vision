import { Game } from './game.js';

var renderDiv = document.getElementById('renderDiv');
if (!renderDiv) {
    console.error('Fatal Error: renderDiv element not found.');
} else {
    var game = new Game(renderDiv);
    game.start();

    import('./signReader.js').then(function(module) {
        console.log('SignReader module loaded:', module);
        var signReader = new module.SignReader();
        window._signReader = signReader;
        console.log('SignReader initialized:', window._signReader);
    }).catch(function(e) {
        console.error('SignReader failed to load - FULL ERROR:', e);
    });
}