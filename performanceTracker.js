/**
 * PerformanceTracker — Sign Vision Gesture Playground
 * Measures and displays real-time performance metrics:
 *  - Render FPS
 *  - Gesture detection latency (ms)
 *  - Frame processing time (ms)
 *  - Gesture recognition accuracy (rolling window)
 */

export class PerformanceTracker {
    constructor() {
        // FPS tracking
        this.fps = 0;
        this.frameCount = 0;
        this.lastFpsTime = performance.now();

        // Latency tracking (gesture detection)
        this.detectionLatencies = [];
        this.maxLatencySamples = 60; // 1-second rolling window at 60fps
        this.avgDetectionLatency = 0;
        this.minDetectionLatency = Infinity;
        this.maxDetectionLatency = 0;

        // Frame processing time
        this.frameProcessingTimes = [];
        this.avgFrameTime = 0;

        // Gesture recognition counts (for accuracy metric)
        this.gestureAttempts = 0;
        this.gestureSuccesses = 0;
        this.rollingGestureWindow = []; // [{success: bool, timestamp: ms}]
        this.gestureWindowMs = 10000; // 10s rolling window

        // Session start
        this.sessionStart = performance.now();

        // HUD element
        this.hudEl = null;
        this._createHUD();
    }

    // ─── Public API ────────────────────────────────────────────────

    /** Call once per animation frame (before render) */
    onFrameStart() {
        this._frameStartTime = performance.now();
        this.frameCount++;
        const now = this._frameStartTime;

        // Update FPS every second
        if (now - this.lastFpsTime >= 1000) {
            const elapsed = (now - this.lastFpsTime) / 1000;
            this.fps = Math.round(this.frameCount / elapsed);
            this.frameCount = 0;
            this.lastFpsTime = now;
        }
    }

    /** Call after _updateHands() / detectForVideo() completes */
    onFrameEnd() {
        const now = performance.now();
        const frameTime = now - this._frameStartTime;
        this.frameProcessingTimes.push(frameTime);
        if (this.frameProcessingTimes.length > this.maxLatencySamples) {
            this.frameProcessingTimes.shift();
        }
        this.avgFrameTime = this._avg(this.frameProcessingTimes);
        this._updateHUD();
    }

    /**
     * Wrap each detectForVideo() call with this:
     *   const t0 = tracker.startDetection();
     *   const results = handLandmarker.detectForVideo(...);
     *   tracker.endDetection(t0, results.landmarks.length > 0);
     */
    startDetection() {
        return performance.now();
    }

    endDetection(t0, handFound) {
        const latency = performance.now() - t0;
        this.detectionLatencies.push(latency);
        if (this.detectionLatencies.length > this.maxLatencySamples) {
            this.detectionLatencies.shift();
        }
        this.avgDetectionLatency = this._avg(this.detectionLatencies);
        this.minDetectionLatency = Math.min(...this.detectionLatencies);
        this.maxDetectionLatency = Math.max(...this.detectionLatencies);
        this._recordGestureAttempt(handFound);
    }

    /** Record a confirmed gesture recognition (pinch, fist, etc.) */
    recordGestureSuccess() {
        this._recordGestureAttempt(true, true);
    }

    /** Get a snapshot of all current metrics */
    getMetrics() {
        return {
            fps: this.fps,
            avgDetectionLatencyMs: +this.avgDetectionLatency.toFixed(2),
            minDetectionLatencyMs: this.minDetectionLatency === Infinity ? 0 : +this.minDetectionLatency.toFixed(2),
            maxDetectionLatencyMs: +this.maxDetectionLatency.toFixed(2),
            avgFrameTimeMs: +this.avgFrameTime.toFixed(2),
            gestureAccuracyPct: +this._rollingGestureAccuracy().toFixed(1),
            sessionUptime: +((performance.now() - this.sessionStart) / 1000).toFixed(0),
        };
    }

    showHUD(visible = true) {
        if (this.hudEl) this.hudEl.style.display = visible ? 'block' : 'none';
    }

    destroy() {
        if (this.hudEl) this.hudEl.remove();
    }

    // ─── Private ───────────────────────────────────────────────────

    _avg(arr) {
        if (!arr.length) return 0;
        return arr.reduce((a, b) => a + b, 0) / arr.length;
    }

    _recordGestureAttempt(success, forced = false) {
        const now = performance.now();
        // Prune old entries outside the rolling window
        this.rollingGestureWindow = this.rollingGestureWindow.filter(
            e => now - e.ts < this.gestureWindowMs
        );
        this.rollingGestureWindow.push({ success, ts: now });
    }

    _rollingGestureAccuracy() {
        if (!this.rollingGestureWindow.length) return 0;
        const successes = this.rollingGestureWindow.filter(e => e.success).length;
        return (successes / this.rollingGestureWindow.length) * 100;
    }

    _createHUD() {
        this.hudEl = document.createElement('div');
        this.hudEl.id = 'perf-hud';
        this.hudEl.style.cssText = `
            position: absolute;
            top: 10px;
            left: 10px;
            background: rgba(0,0,0,0.72);
            color: #00ff88;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            line-height: 1.7;
            padding: 10px 14px;
            border-radius: 6px;
            border: 1px solid #00ff8855;
            z-index: 9999;
            pointer-events: none;
            min-width: 220px;
        `;
        this.hudEl.innerHTML = this._buildHUDHTML({
            fps: 0, avgDetectionLatencyMs: 0, minDetectionLatencyMs: 0,
            maxDetectionLatencyMs: 0, avgFrameTimeMs: 0,
            gestureAccuracyPct: 0, sessionUptime: 0
        });
        document.body.appendChild(this.hudEl);
    }

    _buildHUDHTML(m) {
        const latencyColor = m.avgDetectionLatencyMs < 20 ? '#00ff88' :
                             m.avgDetectionLatencyMs < 40 ? '#ffdd44' : '#ff4444';
        const fpsColor = m.fps >= 55 ? '#00ff88' : m.fps >= 30 ? '#ffdd44' : '#ff4444';

        return `
            <div style="color:#ffffff;font-weight:bold;margin-bottom:4px;letter-spacing:1px;">
                ⚡ Sign Vision — Performance
            </div>
            <div>FPS&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <span style="color:${fpsColor}">${m.fps}</span></div>
            <div>Detect Latency&nbsp;&nbsp; <span style="color:${latencyColor}">${m.avgDetectionLatencyMs} ms</span></div>
            <div style="color:#888;">  min ${m.minDetectionLatencyMs} / max ${m.maxDetectionLatencyMs} ms</div>
            <div>Frame Time&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <span style="color:#aaffdd">${m.avgFrameTimeMs} ms</span></div>
            <div>Gesture Acc.&nbsp;&nbsp;&nbsp;&nbsp; <span style="color:#88ddff">${m.gestureAccuracyPct}%</span></div>
            <div style="color:#555;font-size:10px;margin-top:4px;">session: ${m.sessionUptime}s</div>
        `;
    }

    _updateHUD() {
        if (!this.hudEl) return;
        this.hudEl.innerHTML = this._buildHUDHTML(this.getMetrics());
    }
}