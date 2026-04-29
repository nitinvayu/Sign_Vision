import { Game } from './game.js';

var renderDiv = document.getElementById('renderDiv');
if (!renderDiv) {
    console.error('Fatal Error: renderDiv element not found.');
} else {
    var game = new Game(renderDiv);
    game.start();

    // Load SignReader dynamically — if it errors, main app keeps running
    import('./signReader.js').then(function(module) {
        var signReader = new module.SignReader();
        window._signReader = signReader;
        console.log('SignReader loaded successfully.');
    }).catch(function(e) {
        console.warn('SignReader failed to load:', e);
    });
}