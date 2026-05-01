/**
 * signReader.js — ASL Fingerspelling via landmark geometry
 * Improved classifier with angle-based detection
 */

export class SignReader {
    constructor() {
        this.isRunning       = false;
        this.currentLetter   = null;
        this.holdCount       = 0;
        this.lastAccepted    = '';
        this.lastAcceptTime  = 0;
        this.lastSignTime    = 0;
        this.builtWord       = '';
        this.fullText        = '';
        this.HOLD_FRAMES     = 20;   // must hold sign for ~0.33s at 60fps before accepting
        this.LETTER_COOLDOWN = 2000; // 2s before same letter can repeat
        this.WORD_GAP_MS     = 3500; // 3.5s no hand = space between words

        this._injectUI();
        this.toggleBtn.disabled = false;
        this._setStatus('Ready — click to start signing');
    }

    feedLandmarks(landmarks) {
        if (!this.isRunning || !landmarks || landmarks.length < 21) return;
        const letter = this._classify(landmarks);
        const now = Date.now();
        if (letter) {
            this.lastSignTime = now;
            if (letter === this.currentLetter) { this.holdCount++; }
            else { this.currentLetter = letter; this.holdCount = 1; }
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
            if (this.lastSignTime > 0 && now - this.lastSignTime > this.WORD_GAP_MS) {
                if (this.builtWord.length > 0) {
                    this.fullText += this.builtWord + ' ';
                    this.builtWord = '';
                } else if (this.fullText.length > 0 && !this.fullText.endsWith(' ')) {
                    this.fullText += ' '; // add space between words even if current word is empty
                }
                this.lastSignTime = 0;
                this._renderText();
            }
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
            this.builtWord=''; this.fullText='';
            this.currentLetter=null; this.holdCount=0;
        } else {
            this._setStatus('Show ASL letters to the camera slowly');
        }
    }

    // ── Classifier ───────────────────────────────────────────────
    _classify(L) {
        // Get per-finger extended status (true = finger is extended/open)
        const ext = this._getExtended(L);
        // th=thumb, ix=index, mi=middle, ri=ring, pi=pinky
        const [th, ix, mi, ri, pi] = ext;

        // Useful distances
        const thumbIndexTip = this._dist(L[4], L[8]);
        const thumbMiddleTip = this._dist(L[4], L[12]);
        const thumbPinkyTip = this._dist(L[4], L[20]);
        const indexMiddleTip = this._dist(L[8], L[12]);
        const wristToIndex = this._dist(L[0], L[8]);

        // Is thumb touching index tip?
        const thumbTouchesIndex  = thumbIndexTip  < 0.07;
        const thumbTouchesMiddle = thumbMiddleTip < 0.07;
        const thumbTouchesPinky  = thumbPinkyTip  < 0.09;

        // A: fist with thumb to side (thumb extended, all fingers curled)
        if (!ix && !mi && !ri && !pi && th) return 'A';

        // B: all four fingers up straight, thumb tucked across palm
        if (ix && mi && ri && pi && !th) return 'B';

        // C: curved hand, all fingers half curled (cup shape)
        if (!ix && !mi && !ri && !pi && !th) {
            // check tips form a curve — index tip above wrist height
            if (L[8].y < L[5].y && L[12].y < L[9].y) return 'C';
        }

        // D: index up, thumb touches middle/ring, others curled
        if (ix && !mi && !ri && !pi && thumbTouchesMiddle) return 'D';

        // E: all fingers curled, thumb tucked under
        if (!ix && !mi && !ri && !pi && !th) return 'E';

        // F: index curled touches thumb, other three up
        if (!ix && mi && ri && pi && thumbTouchesIndex) return 'F';

        // G: index points sideways, thumb parallel (pointing gesture sideways)
        if (ix && !mi && !ri && !pi && th) {
            // index pointing horizontally — x difference bigger than y difference
            if (Math.abs(L[8].x - L[5].x) > Math.abs(L[8].y - L[5].y)) return 'G';
        }

        // H: index and middle extended horizontally side by side
        if (ix && mi && !ri && !pi && !th) {
            if (Math.abs(L[8].x - L[5].x) > Math.abs(L[8].y - L[5].y)) return 'H';
        }

        // I: only pinky up
        if (!ix && !mi && !ri && pi && !th) return 'I';

        // K: index and middle up, thumb touches middle
        if (ix && mi && !ri && !pi && thumbTouchesMiddle) return 'K';

        // L: index up, thumb out (L shape)
        if (ix && !mi && !ri && !pi && th) {
            if (Math.abs(L[8].x - L[5].x) < Math.abs(L[8].y - L[5].y)) return 'L';
        }

        // M: three fingers over thumb (fist-like, thumb under index/middle/ring)
        if (!ix && !mi && !ri && !pi && !th) return 'M'; // refine below with E

        // N: two fingers over thumb
        if (!ix && !mi && !ri && !pi && !th) return 'N';

        // O: all fingers curve to meet thumb (round O shape)
        if (thumbTouchesIndex && !mi && !ri && !pi) return 'O';

        // P: index points down, thumb out
        if (ix && !mi && !ri && !pi && th) {
            if (L[8].y > L[5].y) return 'P'; // index pointing downward
        }

        // R: index and middle crossed/together
        if (ix && mi && !ri && !pi && !th && indexMiddleTip < 0.04) return 'R';

        // S: fist, thumb over fingers
        if (!ix && !mi && !ri && !pi && !th) return 'S';

        // U: index and middle up together (not crossed)
        if (ix && mi && !ri && !pi && !th && indexMiddleTip < 0.06) return 'U';

        // V: index and middle up spread apart (peace/victory)
        if (ix && mi && !ri && !pi && !th && indexMiddleTip >= 0.06) return 'V';

        // W: index, middle, ring up
        if (ix && mi && ri && !pi && !th) return 'W';

        // X: index hooked/bent
        if (!ix && !mi && !ri && !pi && !th) return 'X';

        // Y: thumb and pinky out
        if (!ix && !mi && !ri && pi && th) return 'Y';

        return null;
    }

    // Returns true if each finger is extended (open), false if curled
    _getExtended(L) {
        // Thumb: compare tip x to IP joint x (works for right hand)
        const thumbExtended = this._dist(L[4], L[0]) > this._dist(L[3], L[0]);

        // Other fingers: tip should be higher (smaller y) than pip joint
        // and tip further from wrist than mcp
        const indexExt  = L[8].y  < L[6].y  && this._dist(L[8],  L[0]) > this._dist(L[5],  L[0]);
        const middleExt = L[12].y < L[10].y && this._dist(L[12], L[0]) > this._dist(L[9],  L[0]);
        const ringExt   = L[16].y < L[14].y && this._dist(L[16], L[0]) > this._dist(L[13], L[0]);
        const pinkyExt  = L[20].y < L[18].y && this._dist(L[20], L[0]) > this._dist(L[17], L[0]);

        return [thumbExtended, indexExt, middleExt, ringExt, pinkyExt];
    }

    _dist(a, b) {
        return Math.sqrt((a.x-b.x)**2 + (a.y-b.y)**2 + (a.z-b.z)**2);
    }

    // ── UI ───────────────────────────────────────────────────────
    _injectUI() {
        this.toggleBtn = document.createElement('button');
        this.toggleBtn.textContent = '✋ Sign → Text';
        this.toggleBtn.disabled = true;
        this.toggleBtn.style.cssText = 'position:fixed;top:10px;right:10px;z-index:9999;padding:10px 18px;background:#1d4ed8;color:white;border:none;border-radius:6px;font-size:14px;font-weight:bold;cursor:pointer;font-family:Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,0.4);';
        this.toggleBtn.onclick = () => this.toggle();
        document.body.appendChild(this.toggleBtn);

        this.overlay = document.createElement('div');
        this.overlay.style.cssText = 'display:none;position:fixed;bottom:0;left:0;right:0;height:200px;background:rgba(0,0,0,0.88);border-top:2px solid #1d4ed8;z-index:9998;flex-direction:column;align-items:center;justify-content:space-between;padding:12px 24px;font-family:Arial,sans-serif;box-sizing:border-box;';

        this.statusEl = document.createElement('div');
        this.statusEl.style.cssText = 'color:#aaa;font-size:12px;width:100%;text-align:center;';

        this.candidateEl = document.createElement('div');
        this.candidateEl.style.cssText = 'font-size:64px;font-weight:bold;color:#60a5fa;line-height:1;min-height:72px;text-align:center;';

        this.textEl = document.createElement('div');
        this.textEl.style.cssText = 'width:100%;background:rgba(255,255,255,0.07);border-radius:6px;padding:8px 16px;font-size:20px;color:#fff;min-height:40px;letter-spacing:2px;text-align:center;box-sizing:border-box;';
        this.textEl.textContent = '...';

        const clearBtn = document.createElement('button');
        clearBtn.textContent = '✕ Clear';
        clearBtn.style.cssText = 'position:absolute;top:10px;right:10px;background:transparent;border:1px solid #555;color:#aaa;padding:4px 10px;border-radius:4px;cursor:pointer;font-size:12px;';
        clearBtn.onclick = () => {
            this.builtWord=''; this.fullText='';
            this.currentLetter=null; this.holdCount=0;
            this._renderText();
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
        if (!letter) { this.candidateEl.textContent = ''; return; }
        const g = Math.round(165 + 90 * Math.min(holdCount / this.HOLD_FRAMES, 1));
        this.candidateEl.style.color = `rgb(96,${g},250)`;
        this.candidateEl.textContent = letter;
        this._setStatus(`Holding "${letter}" — keep steady...`);
    }

    _renderText() {
        if (!this.textEl) return;
        this.textEl.textContent = (this.fullText + this.builtWord) || '...';
    }
}