let context;

/** A small synthesized switch click, with a soft gas "whuff" when lighting up. */
export const playSwitchSound = (lighting, volume = 1) => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || volume <= 0) return;
    context ??= new AudioContextClass();
    context.resume();

    const noise = (start, duration, frequency, gain) => {
        const length = Math.ceil(context.sampleRate * duration);
        const buffer = context.createBuffer(1, length, context.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;

        const source = context.createBufferSource();
        source.buffer = buffer;
        const filter = context.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = frequency;
        const amp = context.createGain();
        amp.gain.value = gain * volume;
        source.connect(filter).connect(amp).connect(context.destination);
        source.start(context.currentTime + start);
    };

    noise(0, 0.035, lighting ? 2600 : 1700, 0.5);
    if (lighting) noise(0.05, 0.35, 420, 0.35);
};
