import { getIsMuted } from '../../../../utils/audioManager';

/* Small synthesised cat sounds, so there are no audio files to download. */
let ctx, purr;
const context = () => {
    if (getIsMuted()) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
};

export function startPurr() {
    const c = context();
    if (!c || purr) return;
    const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = new AudioBufferSourceNode(c, { buffer, loop: true });
    const low = new BiquadFilterNode(c, { type: 'lowpass', frequency: 260, Q: 0.8 });
    const flutter = new GainNode(c, { gain: 0.5 }), out = new GainNode(c, { gain: 0 });
    const lfo = new OscillatorNode(c, { type: 'sawtooth', frequency: 25 }), depth = new GainNode(c, { gain: 0.5 });
    const breath = new OscillatorNode(c, { frequency: 0.55 }), breathDepth = new GainNode(c, { gain: 3 });
    lfo.connect(depth).connect(flutter.gain);
    breath.connect(breathDepth).connect(lfo.frequency);
    noise.connect(low).connect(flutter).connect(out).connect(c.destination);
    out.gain.linearRampToValueAtTime(0.32, c.currentTime + 0.4);
    [noise, lfo, breath].forEach((n) => n.start());
    purr = { out, nodes: [noise, lfo, breath] };
}

export function stopPurr() {
    if (!purr) return;
    const { out, nodes } = purr, t = ctx.currentTime;
    purr = null;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, 0.12);
    nodes.forEach((n) => n.stop(t + 0.8));
}

export function meow() {
    const c = context();
    if (!c) return;
    const t = c.currentTime + 0.02, k = 0.92 + Math.random() * 0.18, len = 0.62;
    const osc = new OscillatorNode(c, { type: 'sawtooth', frequency: 480 * k });
    osc.frequency.linearRampToValueAtTime(760 * k, t + 0.16);
    osc.frequency.linearRampToValueAtTime(690 * k, t + 0.34);
    osc.frequency.exponentialRampToValueAtTime(430 * k, t + len);
    const out = new GainNode(c, { gain: 0 });
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(0.1, t + 0.09);
    out.gain.linearRampToValueAtTime(0.075, t + 0.36);
    out.gain.linearRampToValueAtTime(0, t + len);
    // "mi-a-ow": two moving formants
    for (const [f, q, g] of [[[700, 1350, 620], 5, 1], [[2500, 1900, 1100], 7, 0.5]]) {
        const band = new BiquadFilterNode(c, { type: 'bandpass', Q: q, frequency: f[0] }), gain = new GainNode(c, { gain: g });
        band.frequency.setValueAtTime(f[0], t);
        band.frequency.linearRampToValueAtTime(f[1], t + 0.24);
        band.frequency.linearRampToValueAtTime(f[2], t + len);
        osc.connect(band).connect(gain).connect(out);
    }
    out.connect(c.destination);
    osc.start(t); osc.stop(t + len + 0.05);
}
