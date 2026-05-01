/**
 * SpeechManager.js — Offline Speech Recognition using Whisper (via Web Worker)
 * Drop-in replacement for the original Web Speech API version.
 * Same constructor signature: SpeechManager(onTranscript, onRecognitionActive, onCommandRecognized)
 *
 * Uses @xenova/transformers Whisper-tiny.en running fully in-browser.
 * No internet required after first model download (~150MB, cached by browser).
 */
 
export var SpeechManager = function(onTranscript, onRecognitionActive, onCommandRecognized) {
    this.onTranscript = onTranscript;
    this.onRecognitionActive = onRecognitionActive;
    this.onCommandRecognized = onCommandRecognized;
 
    this.isRecognizing = false;
    this.isModelReady = false;
    this.worker = null;
 
    // Audio recording state
    this.mediaStream = null;
    this.audioContext = null;
    this.processor = null;
    this.sourceNode = null;
    this.audioBuffer = [];         // accumulates Float32 PCM chunks
    this.sampleRate = 16000;
    this.chunkDurationMs = 4000;   // transcribe every 4 seconds
    this.chunkTimer = null;
    this.isProcessing = false;
 
    // Command map — same as original
    this.commandMap = {
        'drag': 'drag',
        'rotate': 'rotate',
        'rotation': 'rotate',
        'scale': 'scale',
        'size': 'scale',
        'zoom': 'scale',
        'animate': 'animate',
        'anime': 'animate',
        'animation': 'animate'
    };
 
    this._initWorker();
};
 
SpeechManager.prototype._initWorker = function() {
    var _this = this;
    try {
        // Use a Blob URL so the worker can use import() with the CDN
        var workerCode = `
            import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js';
 
            env.allowLocalModels = false;
            env.backends.onnx.wasm.numThreads = 1;
 
            let transcriber = null;
 
            async function loadModel() {
                self.postMessage({ type: 'status', message: 'Downloading Whisper model (first time ~150MB, then cached)...' });
                transcriber = await pipeline(
                    'automatic-speech-recognition',
                    'Xenova/whisper-tiny.en',
                    { language: 'english', task: 'transcribe', return_timestamps: false }
                );
                self.postMessage({ type: 'ready' });
            }
 
            function resampleTo16k(audioData, originalSampleRate) {
                if (originalSampleRate === 16000) return audioData;
                const ratio = originalSampleRate / 16000;
                const newLength = Math.round(audioData.length / ratio);
                const result = new Float32Array(newLength);
                for (let i = 0; i < newLength; i++) {
                    const srcIdx = i * ratio;
                    const lo = Math.floor(srcIdx);
                    const hi = Math.min(lo + 1, audioData.length - 1);
                    const frac = srcIdx - lo;
                    result[i] = audioData[lo] * (1 - frac) + audioData[hi] * frac;
                }
                return result;
            }
 
            async function transcribe(audioData, sampleRate) {
                if (!transcriber) return;
                try {
                    const audio = resampleTo16k(new Float32Array(audioData), sampleRate);
                    const result = await transcriber(audio, { sampling_rate: 16000 });
                    const text = (result.text || '').trim();
                    if (text.length > 0 && text !== '[BLANK_AUDIO]' && text !== '[MUSIC]' && text !== '[NOISE]' && !text.startsWith('[')) {
                        self.postMessage({ type: 'transcript', text });
                    }
                } catch(e) {
                    self.postMessage({ type: 'error', message: e.message });
                }
            }
 
            self.onmessage = async (e) => {
                if (e.data.type === 'load') await loadModel();
                else if (e.data.type === 'transcribe') await transcribe(e.data.audio, e.data.sampleRate);
            };
 
            loadModel();
        `;
        var blob = new Blob([workerCode], { type: 'application/javascript' });
        var url = URL.createObjectURL(blob);
        this.worker = new Worker(url, { type: 'module' });
 
        this.worker.onmessage = function(e) {
            var data = e.data;
            if (data.type === 'ready') {
                _this.isModelReady = true;
                console.log('[SpeechManager] Whisper model ready.');
                if (_this.onTranscript) _this.onTranscript('', '');
                // Update transcript box if it exists
                var box = document.getElementById('live-transcript');
                if (box) box.innerHTML = '🎤 <span style="color:#aaa;font-style:italic;">Listening...</span>';
            } else if (data.type === 'status') {
                console.log('[SpeechManager]', data.message);
                var box = document.getElementById('live-transcript');
                if (box) box.innerHTML = '⏳ <span style="color:#ffdd44;font-style:italic;">' + data.message + '</span>';
            } else if (data.type === 'transcript') {
                var text = data.text;
                console.log('[SpeechManager] Transcript:', text);
                _this.isProcessing = false;
 
                // Fire onTranscript callback (same as original)
                if (_this.onTranscript) _this.onTranscript(text, '');
 
                // Update transcript box directly too
                var box = document.getElementById('live-transcript');
                if (box) box.innerHTML = '🎤 <span style="color:#ffffff;font-weight:bold;">' + text + '</span>';
 
                // Check for commands
                var lower = text.toLowerCase();
                var keys = Object.keys(_this.commandMap);
                for (var i = 0; i < keys.length; i++) {
                    if (lower.includes(keys[i])) {
                        var cmd = _this.commandMap[keys[i]];
                        console.log('[SpeechManager] Command recognized:', cmd);
                        if (_this.onCommandRecognized) _this.onCommandRecognized(cmd);
                        break;
                    }
                }
            } else if (data.type === 'error') {
                console.error('[SpeechManager] Worker error:', data.message);
                _this.isProcessing = false;
            }
        };
 
        this.worker.onerror = function(e) {
            console.error('[SpeechManager] Worker failed to load:', e);
        };
 
    } catch(e) {
        console.error('[SpeechManager] Could not create worker:', e);
    }
};
 
SpeechManager.prototype.requestPermissionAndStart = function() {
    var _this = this;
    navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        .then(function(stream) {
            console.log('[SpeechManager] Microphone access granted.');
            _this.mediaStream = stream;
            _this._startRecording(stream);
            if (_this.onRecognitionActive) _this.onRecognitionActive(true);
            _this.isRecognizing = true;
        })
        .catch(function(err) {
            console.error('[SpeechManager] Microphone denied:', err);
            var box = document.getElementById('live-transcript');
            if (box) box.innerHTML = '🚫 <span style="color:#ff4444;">Microphone access denied</span>';
        });
};
 
SpeechManager.prototype._startRecording = function(stream) {
    var _this = this;
    try {
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
        this.sampleRate = this.audioContext.sampleRate;
        this.sourceNode = this.audioContext.createMediaStreamSource(stream);
 
        // ScriptProcessor for raw PCM — works everywhere, no AudioWorklet needed
        var bufferSize = 4096;
        this.processor = this.audioContext.createScriptProcessor(bufferSize, 1, 1);
        this.processor.onaudioprocess = function(e) {
            if (!_this.isRecognizing) return;
            var chunk = e.inputBuffer.getChannelData(0);
            _this.audioBuffer.push(new Float32Array(chunk));
        };
 
        this.sourceNode.connect(this.processor);
        this.processor.connect(this.audioContext.destination);
 
        // Send accumulated audio to Whisper every chunkDurationMs
        this.chunkTimer = setInterval(function() {
            _this._flushAudio();
        }, this.chunkDurationMs);
 
        console.log('[SpeechManager] Recording started at', this.sampleRate, 'Hz');
    } catch(e) {
        console.error('[SpeechManager] Error starting recording:', e);
    }
};
 
SpeechManager.prototype._flushAudio = function() {
    if (this.audioBuffer.length === 0 || this.isProcessing || !this.isModelReady) return;
 
    // Merge all chunks into one Float32Array
    var totalLen = 0;
    for (var i = 0; i < this.audioBuffer.length; i++) totalLen += this.audioBuffer[i].length;
    var merged = new Float32Array(totalLen);
    var offset = 0;
    for (var i = 0; i < this.audioBuffer.length; i++) {
        merged.set(this.audioBuffer[i], offset);
        offset += this.audioBuffer[i].length;
    }
    this.audioBuffer = [];
 
    // Check if there's actual audio (not silence)
    var maxVal = 0;
    for (var i = 0; i < merged.length; i++) {
        if (Math.abs(merged[i]) > maxVal) maxVal = Math.abs(merged[i]);
    }
    if (maxVal < 0.03) return; // silence, skip
 
    // Update UI to show processing
    var box = document.getElementById('live-transcript');
    if (box) box.innerHTML = '⏳ <span style="color:#aaa;font-style:italic;">Processing...</span>';
 
    this.isProcessing = true;
    this.worker.postMessage({
        type: 'transcribe',
        audio: merged.buffer,
        sampleRate: this.sampleRate
    }, [merged.buffer]); // transfer buffer for speed
};
 
SpeechManager.prototype.startRecognition = function() {
    // no-op: recording starts via requestPermissionAndStart
};
 
SpeechManager.prototype.stopRecognition = function() {
    this.isRecognizing = false;
    if (this.chunkTimer) clearInterval(this.chunkTimer);
    if (this.processor) this.processor.disconnect();
    if (this.sourceNode) this.sourceNode.disconnect();
    if (this.audioContext) this.audioContext.close();
    if (this.mediaStream) this.mediaStream.getTracks().forEach(function(t) { t.stop(); });
    if (this.onRecognitionActive) this.onRecognitionActive(false);
};