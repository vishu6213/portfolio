// Drives the woodblock print look (CompositeShader): colours spread on arrival, and the plates slip while scrolling.
(() => {
    if (window.parent !== window) document.documentElement.classList.add('in-portfolio');
    const REVEAL_SECONDS = 3.2;
    let started = 0, last = 0, page = null, slip = 0, wet = 1;
    const start = () => { started = performance.now(); };

    const frame = (now) => {
        requestAnimationFrame(frame);
        const print = window.PrintTheme;
        if (!print) return;
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        const k = Math.min(1, Math.max(0, (now - started) / 1000 / REVEAL_SECONDS));
        print.uReveal.value = 1 - (1 - k) ** 2.2;
        const speed = page === null || !dt ? 0 : (print.uPage.value - page) / dt;       // screens per second
        page = print.uPage.value;
        const wanted = Math.max(-1, Math.min(1, speed * 0.45));
        slip += (wanted - slip) * (1 - Math.exp(-dt * 7));
        print.uSlip.value = slip;
        // scrolling stirs the same fluid as the cursor does: keep it off the drawings until the page rests
        const rest = Math.abs(speed) < 0.02 ? 1 : 0;
        wet += (rest - wet) * (1 - Math.exp(-dt * (rest ? 0.9 : 12)));
        print.uWet.value = Math.max(0, wet * 1.25 - 0.25);
    };

    // the portfolio wakes the renderer each time a visitor walks in: play the arrival then
    const hook = setInterval(() => {
        if (!window.Render?.resume || !window.PrintTheme) return;
        clearInterval(hook);
        const resume = window.Render.resume;
        window.Render.resume = function (...args) { start(); return resume.apply(this, args); };
        start();
        requestAnimationFrame(frame);
    }, 50);
})();
