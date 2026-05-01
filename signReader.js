/**
 * signReader.js — ASL Fingerspelling
 * Simplified extension detection — tip above pip = extended
 */

export class SignReader {
    constructor() {
        this.isRunning       = false;
        this.currentLetter   = null;
        this.holdCount       = 0;
        this.lastAccepted    = '';
        this.lastAcceptTime  = 0;
        this.builtWord       = '';
        this.fullText        = '';
        this.HOLD_FRAMES     = 50;
        this.LETTER_COOLDOWN = 2500;
        this.WORD_GAP_MS     = 3000;
        this._lastLandmarkTime = 0;
        this._noHandWatcher  = null;

        this._injectUI();
        this.toggleBtn.disabled = false;
        this._setStatus('Ready — click to start signing');
    }

    feedLandmarks(landmarks) {
        if (!this.isRunning || !landmarks || landmarks.length < 21) return;
        this._lastLandmarkTime = Date.now();
        var letter = this._classify(landmarks);
        var now = Date.now();
        if (letter) {
            if (letter === this.currentLetter) {
                this.holdCount++;
            } else {
                this.currentLetter = letter;
                this.holdCount = 1;
            }
            this._updateCandidate(letter, this.holdCount);
            if (this.holdCount >= this.HOLD_FRAMES &&
                !(letter === this.lastAccepted && now - this.lastAcceptTime < this.LETTER_COOLDOWN)) {
                this.builtWord += letter;
                this.lastAccepted = letter;
                this.lastAcceptTime = now;
                this.holdCount = 0;
                this._renderText();
            }
        } else {
            this.currentLetter = null;
            this.holdCount = 0;
            this._updateCandidate('', 0);
        }
    }

    toggle() {
        this.isRunning = !this.isRunning;
        this.overlay.style.display = this.isRunning ? 'flex' : 'none';
        this.toggleBtn.textContent = this.isRunning ? '✋ Stop Sign Reader' : '✋ Sign → Text';
        this.toggleBtn.style.background = this.isRunning ? '#dc2626' : '#1d4ed8';
        if (!this.isRunning) {
            this.builtWord = '';
            this.fullText = '';
            this.currentLetter = null;
            this.holdCount = 0;
            this._stopNoHandWatcher();
        } else {
            this._setStatus('Hold each sign steady for ~1 second');
            this._lastLandmarkTime = Date.now();
            this._startNoHandWatcher();
        }
    }

    _startNoHandWatcher() {
        var self = this;
        this._noHandWatcher = setInterval(function() {
            if (!self.isRunning) return;
            if (self._lastLandmarkTime === 0) return;
            var gap = Date.now() - self._lastLandmarkTime;
            if (gap > self.WORD_GAP_MS) {
                self.currentLetter = null;
                self.holdCount = 0;
                self._updateCandidate('', 0);
                self._lastLandmarkTime = Date.now();
                if (self.builtWord.length > 0) {
                    self.fullText += self.builtWord + ' ';
                    self.builtWord = '';
                } else if (self.fullText.length > 0 && !self.fullText.endsWith(' ')) {
                    self.fullText += ' ';
                }
                self._renderText();
                self._setStatus('Space added — show next letter');
            }
        }, 300);
    }

    _stopNoHandWatcher() {
        if (this._noHandWatcher) clearInterval(this._noHandWatcher);
        this._noHandWatcher = null;
    }

    _isExtended(tipIdx, pipIdx, L) {
        return L[tipIdx].y < L[pipIdx].y;
    }

    _thumbExtended(L) {
        return this._dist(L[4], L[9]) > this._dist(L[2], L[9]);
    }

    _classify(L) {
        var ix = this._isExtended(8,  6,  L);
        var mi = this._isExtended(12, 10, L);
        var ri = this._isExtended(16, 14, L);
        var pi = this._isExtended(20, 18, L);
        var th = this._thumbExtended(L);

        var d_ti = this._dist(L[4], L[8]);
        var d_tm = this._dist(L[4], L[12]);
        var d_im = this._dist(L[8], L[12]);

        var thumbTouchesIndex  = d_ti < 0.07;
        var thumbTouchesMiddle = d_tm < 0.08;
        var indexMiddleClose   = d_im < 0.05;
        var indexMiddleSpread  = d_im > 0.06;

        if (ix && mi && ri && pi && !th) return 'B';
        if (ix && mi && ri && !pi && !th) return 'W';
        if (ix && mi && !ri && !pi && !th && indexMiddleSpread) return 'V';
        if (ix && mi && !ri && !pi && !th && indexMiddleClose) return 'U';
        if (ix && mi && !ri && !pi && !th && d_im < 0.03) return 'R';
        if (ix && !mi && !ri && !pi && th && !thumbTouchesIndex) {
            if (L[8].y < L[5].y) return 'L';
        }
        if (ix && !mi && !ri && !pi && thumbTouchesMiddle) return 'D';
        if (ix && mi && !ri && !pi && thumbTouchesMiddle) return 'K';
        if (!ix && !mi && !ri && pi && !th) return 'I';
        if (!ix && !mi && !ri && pi && th) return 'Y';
        if (!ix && !mi && !ri && !pi && th && !thumbTouchesIndex) return 'A';
        if (!ix && !mi && !ri && !pi && thumbTouchesIndex) return 'O';
        if (!ix && mi && ri && pi && d_ti < 0.09) return 'F';

        return null;
    }

    _dist(a, b) {
        var dx = a.x-b.x, dy = a.y-b.y, dz = a.z-b.z;
        return Math.sqrt(dx*dx + dy*dy + dz*dz);
    }

    _injectUI() {
        var self = this;

        this.toggleBtn = document.createElement('button');
        this.toggleBtn.textContent = '✋ Sign → Text';
        this.toggleBtn.disabled = true;
        this.toggleBtn.style.cssText = 'position:fixed;bottom:220px;right:10px;z-index:9999;padding:10px 18px;background:#1d4ed8;color:white;border:none;border-radius:6px;font-size:14px;font-weight:bold;cursor:pointer;font-family:Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,0.4);';
        this.toggleBtn.onclick = function() { self.toggle(); };
        document.body.appendChild(this.toggleBtn);

        this.overlay = document.createElement('div');
        this.overlay.style.cssText = 'display:none;position:fixed;bottom:0;left:0;right:0;height:210px;background:rgba(0,0,0,0.88);border-top:2px solid #1d4ed8;z-index:9998;flex-direction:column;align-items:center;justify-content:space-between;padding:12px 24px;font-family:Arial,sans-serif;box-sizing:border-box;';

        this.statusEl = document.createElement('div');
        this.statusEl.style.cssText = 'color:#aaa;font-size:12px;width:100%;text-align:center;';

        this.candidateEl = document.createElement('div');
        this.candidateEl.style.cssText = 'font-size:64px;font-weight:bold;color:#60a5fa;line-height:1;min-height:72px;text-align:center;';

        this.textEl = document.createElement('div');
        this.textEl.style.cssText = 'width:100%;background:rgba(255,255,255,0.07);border-radius:6px;padding:8px 16px;font-size:20px;color:#fff;min-height:40px;letter-spacing:2px;text-align:center;box-sizing:border-box;';
        this.textEl.textContent = '...';

        var clearBtn = document.createElement('button');
        clearBtn.textContent = '✕ Clear';
        clearBtn.style.cssText = 'position:absolute;top:10px;right:10px;background:transparent;border:1px solid #555;color:#aaa;padding:4px 10px;border-radius:4px;cursor:pointer;font-size:12px;';
        clearBtn.onclick = function() {
            self.builtWord = '';
            self.fullText = '';
            self.currentLetter = null;
            self.holdCount = 0;
            self._renderText();
        };

        this.overlay.appendChild(this.statusEl);
        this.overlay.appendChild(this.candidateEl);
        this.overlay.appendChild(this.textEl);
        this.overlay.appendChild(clearBtn);
        document.body.appendChild(this.overlay);
    }

    _setStatus(msg) { if (this.statusEl) this.statusEl.textContent = msg; }

    _updateCandidate(letter, holdCount) {
        if (!this.candidateEl) return;
        if (!letter) {
            this.candidateEl.textContent = '';
            this._setStatus('Waiting for sign...');
            return;
        }
        var g = Math.round(165 + 90 * Math.min(holdCount / this.HOLD_FRAMES, 1));
        this.candidateEl.style.color = 'rgb(96,' + g + ',250)';
        this.candidateEl.textContent = letter;
        this._setStatus('Holding "' + letter + '" — keep steady...');
    }

    _renderText() {
        if (!this.textEl) return;
        this.textEl.textContent = (this.fullText + this.builtWord) || '...';
    }
}