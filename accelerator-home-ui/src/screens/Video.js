import { Lightning, Utils, VideoPlayer } from "@lightningjs/sdk";

const SCREENSAVER_ASSET = "images/Screensaver.mp4";
// How often we check that playback is still progressing.
const WATCHDOG_INTERVAL_MS = 1000;
// Number of consecutive checks without progress before we force a restart.
const STALL_TICKS = 2;

export default class Splash extends Lightning.Component {
  constructor(...args) {
    super(...args);
    this.INFO = console.info;
    this.LOG = console.log;
    this.ERR = console.error;
    this.WARN = console.warn;
  }

  static _template() {
    return {};
  }

  _active() {
    this.LOG("Activevideo")
    this._looping = true;
    this._restarting = false;
    VideoPlayer.consumer(this);
    VideoPlayer.size(1920, 1080);
    VideoPlayer.position(0, 0);
    VideoPlayer.loop(true);
    this._openScreensaver();
    this._startWatchdog();
  }

  _inactive() {
    this.LOG("Inactivevideo - stopping screensaver loop")
    this._looping = false;
    clearTimeout(this._restartTimeout);
    this._restartTimeout = null;
    this._restarting = false;
    this._stopWatchdog();
    VideoPlayer.close();
  }

  _openScreensaver() {
    this.LOG("Screensaver: opening asset");
    this._lastTime = 0;
    this._stallTicks = 0;
    this._hasPlaybackProgress = false;
    VideoPlayer.open(Utils.asset(SCREENSAVER_ASSET));
  }

  /*
   * Looping is owned by the UI - RialtoServer only reports "End of stream reached"
   * and never restarts by itself.
   *
   * Two SDK mechanisms do NOT work on this platform:
   *  1. VideoPlayer.loop() only sets the HTML5 `loop` attribute, which the
   *     Rialto backed video element ignores.
   *  2. VideoPlayer.seek(0) clamps the target with `this.duration`, which is NaN
   *     here because the server logs "Failed to query duration" / "Get duration
   *     failed". The seek is silently dropped, producing the
   *     EOS -> PAUSED -> PLAYING -> EOS burst seen in the wpe logs.
   *
   * So we re-open the source. We also do not rely on the `ended` event alone,
   * because it is not guaranteed to reach the consumer once the pipeline has
   * already gone back to PAUSED; a watchdog detects the stall as well.
   */
  _restartScreensaver(reason) {
    if (!this._looping || this._restarting) return;
    this._restarting = true;
    this.LOG("Screensaver: restarting loop (" + reason + ")");

    try {
      VideoPlayer.close();
    } catch (e) {
      this.ERR("Screensaver: error while closing player " + e);
    }

    // Let the pipeline settle back to READY before attaching the source again.
    this._restartTimeout = setTimeout(() => {
      this._restartTimeout = null;
      this._restarting = false;
      if (this._looping) {
        this._openScreensaver();
      }
    }, 300);
  }

  _startWatchdog() {
    this._stopWatchdog();
    this._watchdog = setInterval(() => {
      if (!this._looping || this._restarting) return;
      const t = VideoPlayer.currentTime;
      if (typeof t !== "number" || isNaN(t)) return;
      if (t <= this._lastTime) {
        // A newly opened source may remain at zero while the pipeline starts.
        if (!this._hasPlaybackProgress) return;
        this._stallTicks++;
        if (this._stallTicks >= STALL_TICKS) {
          this._restartScreensaver("playback stalled at " + t + "s");
        }
      } else {
        this._hasPlaybackProgress = true;
        this._stallTicks = 0;
      }
      this._lastTime = t;
    }, WATCHDOG_INTERVAL_MS);
  }

  _stopWatchdog() {
    if (this._watchdog) {
      clearInterval(this._watchdog);
      this._watchdog = null;
    }
  }

  // The video element is reloaded asynchronously by VideoPlayer.open(),
  // so re-apply the loop flag once the media is actually loaded.
  $videoPlayerLoadedData() {
    if (this._looping) {
      VideoPlayer.loop(true);
    }
  }

  $videoPlayerEnded() {
    this._restartScreensaver("ended event");
  }

  // Temporary diagnostics: shows exactly which player events reach the consumer.
  $videoPlayerEvent(event) {
    if (event === 'TimeUpdate' || event === 'Progress') return; // too noisy
    this.LOG("Screensaver videoPlayer event: " + event);
  }

  _init() { }
}
