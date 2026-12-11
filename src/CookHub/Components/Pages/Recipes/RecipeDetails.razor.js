// Cooking mode: full screen, keep the screen awake, and stop the page behind from scrolling.
// The page is told when either changes (the user can leave full screen with Esc, and the
// browser drops the wake lock whenever the tab is hidden), so its buttons stay accurate.
//
// iPad notes:
// - Blazor handles clicks on the server, so by the time enter() runs the tap no longer counts as a
//   user gesture. init() listens for the tap on the Cooking Mode button in the browser itself and asks
//   for full screen and the wake lock straight away (prime), while the tap still counts.
// - Safari drops the screen wake lock now and then (leaving full screen, switching apps, some iPadOS
//   versions in home-screen apps). It's asked for again whenever cooking mode is tapped, and a silent,
//   muted, tiny video is played as a fallback where the wake lock isn't available or is refused.
// - In full screen, iPadOS treats a downward drag that the page doesn't scroll as "leave full screen".
//   So a drag in a panel is always given something to scroll (it's nudged 1px off the top and bottom
//   edges) and drags anywhere else in cooking mode are cancelled.

let session = null;
let primedAt = 0;
let primeTimer = null;
let initialized = false;

// Shared by prime() and enter(): the wake lock or the fallback video, whichever is keeping the screen on.
const awake = { lock: null, pending: null, video: null };

const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

const isIOS = () =>
    /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // iPadOS reports itself as a Mac.

// A web app added to the iOS home screen: the wake lock there didn't work before iOS 18.4.
const isIOSHomeScreenApp = () => isIOS() && navigator.standalone === true;

export function isFullscreenSupported() {
    return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
}

// Called once when the recipe page loads. Catches the tap on the Cooking Mode button in the browser.
export function init() {
    if (initialized) {
        return;
    }

    initialized = true;
    document.addEventListener("click", e => {
        if (!session && e.target instanceof Element && e.target.closest(".cooking-mode-start")) {
            prime();
        }
    }, true);
}

// Runs during the tap itself, before the server has handled it.
function prime() {
    primedAt = Date.now();
    clearTimeout(primeTimer);
    // If cooking mode never opens (the connection dropped, say), don't keep the screen on for nothing.
    primeTimer = setTimeout(() => {
        if (!session) {
            releaseAwake();
        }
    }, 15000);

    setFullscreen(true);
    keepAwake();
}

export async function enter(dotnet) {
    if (session) {
        return capabilities();
    }

    clearTimeout(primeTimer);
    session = { dotnet };
    const root = document.documentElement;
    root.classList.add("cooking-mode-open");

    session.onFullscreenChange = () => {
        notify("OnFullscreenChanged", fullscreenElement() !== null);
        // Safari can drop the wake lock as the page goes in or out of full screen.
        keepAwake();
    };
    session.onVisibilityChange = () => {
        if (document.visibilityState === "visible") {
            keepAwake();
        }
    };
    session.onKeyDown = e => {
        // Esc while in full screen is used by the browser to leave full screen; otherwise it leaves cooking mode.
        if (e.key === "Escape" && fullscreenElement() === null) {
            notify("OnEscape");
        }
    };
    session.onTouchStart = e => {
        if (!isCookingTarget(e.target)) {
            return;
        }

        // Each tap is a fresh chance to get the screen kept on again, if it was dropped.
        if (!isAwake()) {
            keepAwake();
        }

        session.scroller = scrollerFor(e.target);
        if (session.scroller) {
            nudgeOffEdges(session.scroller);
        }
    };
    session.onTouchMove = e => {
        if (!isCookingTarget(e.target) || e.touches.length > 1) {
            return;
        }

        // A drag with nothing to scroll would otherwise reach Safari, which leaves full screen or shows the address bar.
        if (!session.scroller || !canScroll(session.scroller)) {
            e.preventDefault();
        }
    };

    document.addEventListener("fullscreenchange", session.onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", session.onFullscreenChange);
    document.addEventListener("visibilitychange", session.onVisibilityChange);
    document.addEventListener("keydown", session.onKeyDown);
    document.addEventListener("touchstart", session.onTouchStart, { passive: true, capture: true });
    document.addEventListener("touchmove", session.onTouchMove, { passive: false, capture: true });

    // If prime() didn't run (keyboard, or an old page), try now; it may still work.
    if (Date.now() - primedAt > 2000) {
        await setFullscreen(true);
        keepAwake();
    }

    await awake.pending;
    return capabilities();
}

export async function leave() {
    if (!session) {
        return;
    }

    const current = session;
    session = null;

    document.removeEventListener("fullscreenchange", current.onFullscreenChange);
    document.removeEventListener("webkitfullscreenchange", current.onFullscreenChange);
    document.removeEventListener("visibilitychange", current.onVisibilityChange);
    document.removeEventListener("keydown", current.onKeyDown);
    document.removeEventListener("touchstart", current.onTouchStart, { capture: true });
    document.removeEventListener("touchmove", current.onTouchMove, { capture: true });
    document.documentElement.classList.remove("cooking-mode-open");

    await releaseAwake();
    await setFullscreen(false);
}

// Asks again to keep the screen on, e.g. from the screen icon in the cooking bar.
export async function retryKeepAwake() {
    keepAwake();
    await awake.pending;
    return isAwake();
}

export async function setFullscreen(on) {
    try {
        if (on && fullscreenElement() === null && isFullscreenSupported()) {
            const root = document.documentElement;
            await (root.requestFullscreen
                ? root.requestFullscreen({ navigationUI: "hide" })
                : root.webkitRequestFullscreen());
        } else if (!on && fullscreenElement() !== null) {
            await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen());
        }
    } catch {
        // The browser refused (for example, no recent tap). Cooking mode still works without it.
    }

    return fullscreenElement() !== null;
}

function capabilities() {
    return {
        fullscreenSupported: isFullscreenSupported(),
        fullscreen: fullscreenElement() !== null,
        // With the video fallback there's always a way to try.
        wakeLockSupported: true,
        screenAwake: isAwake(),
    };
}

// ---- Keeping the screen on ----

function isAwake() {
    return (!!awake.lock && !awake.lock.released) || (!!awake.video && !awake.video.paused);
}

function keepAwake() {
    if (document.visibilityState !== "visible" || isAwake()) {
        return;
    }

    if (awake.pending) {
        return;
    }

    awake.pending = (async () => {
        const locked = await requestWakeLock();
        if (!locked || isIOSHomeScreenApp()) {
            await playKeepAwakeVideo();
        }

        notify("OnScreenAwakeChanged", isAwake());
    })().finally(() => {
        awake.pending = null;
    });
}

async function requestWakeLock() {
    if (!("wakeLock" in navigator)) {
        // Only in a secure (https or localhost) page, and iPadOS 16.4 or later.
        return false;
    }

    if (awake.lock && !awake.lock.released) {
        return true;
    }

    try {
        const lock = await navigator.wakeLock.request("screen");
        awake.lock = lock;
        lock.addEventListener("release", () => {
            if (awake.lock === lock) {
                awake.lock = null;
            }

            notify("OnScreenAwakeChanged", isAwake());
            // Released by the browser while cooking mode is still open: ask again (it's refused while hidden).
            if (session) {
                setTimeout(keepAwake, 500);
            }
        });
        return true;
    } catch {
        // Refused, for example on Low Power Mode or battery saver.
        return false;
    }
}

// A playing video stops iOS and some older browsers from dimming the screen. It has a silent sound track
// (Safari only keeps the screen on for video with sound) and is muted, so it doesn't stop music playing.
// It isn't set to loop (Safari ignores looping videos for this); it's rewound by hand instead.
async function playKeepAwakeVideo() {
    if (!awake.video) {
        const video = document.createElement("video");
        video.className = "keep-awake-video";
        video.setAttribute("playsinline", "");
        video.setAttribute("webkit-playsinline", "");
        video.setAttribute("muted", "");
        video.setAttribute("aria-hidden", "true");
        video.setAttribute("title", "Keeping the screen on");
        video.muted = true;
        video.preload = "auto";
        video.src = "media/keep-awake.mp4";
        video.addEventListener("timeupdate", () => {
            if (video.currentTime > 1.5) {
                video.currentTime = 0.1;
            }
        });
        video.addEventListener("pause", () => notify("OnScreenAwakeChanged", isAwake()));
        video.addEventListener("ended", () => {
            video.currentTime = 0.1;
            video.play().catch(() => { });
        });
        document.body.appendChild(video);
        awake.video = video;
    }

    try {
        await awake.video.play();
        return true;
    } catch {
        // Autoplay refused (for example on Low Power Mode).
        return false;
    }
}

async function releaseAwake() {
    clearTimeout(primeTimer);
    const lock = awake.lock;
    awake.lock = null;
    try {
        await lock?.release();
    } catch {
        // Already released.
    }

    if (awake.video) {
        awake.video.pause();
        awake.video.remove();
        awake.video = null;
    }
}

// ---- Touch handling (iPad) ----

function isCookingTarget(target) {
    return target instanceof Element && !!target.closest(".cooking-mode, .cooking-video");
}

function scrollerFor(target) {
    return target instanceof Element ? target.closest(".cooking-panel-body") : null;
}

const canScroll = el => el.scrollHeight > el.clientHeight + 1;

// A panel sitting exactly at its top (or bottom) can't scroll any further that way, so Safari takes the drag.
// One pixel off the edge, the panel scrolls instead.
function nudgeOffEdges(el) {
    if (!canScroll(el)) {
        return;
    }

    if (el.scrollTop <= 0) {
        el.scrollTop = 1;
    } else if (el.scrollTop + el.clientHeight >= el.scrollHeight) {
        el.scrollTop = el.scrollHeight - el.clientHeight - 1;
    }
}

function notify(method, ...args) {
    session?.dotnet.invokeMethodAsync(method, ...args).catch(() => { /* The page has gone. */ });
}
