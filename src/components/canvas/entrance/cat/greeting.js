/** The cat's greeting: coloured comic lettering that pops in above her head, letter by letter. */
export const TEXT = { w: 960, h: 330 };
/** What she says: the word, its colours, seconds on screen, and what the cat does. */
export const WELCOME = [
    { word: 'Hello!', color: '#ffab2e', light: '#ffd87a', life: 2.6, act: 'wave' },
    { word: 'Welcome!', color: '#f2637a', light: '#ffa3ae', life: 2.8, act: 'tilt' },
    { word: 'Come in!', color: '#12aeb0', light: '#7fe3dd', life: 4.2, act: 'point' },
];
const INK = '#1b181d', FONT = '"Cabin Sketch", "Comic Sans MS", cursive';
const START = 0.25, LETTER = 0.065, GAP = 15, CLOSE = 0.3; // seconds, and space between letters
const { sin, cos, abs, min, max, exp } = Math;
const smooth = (u) => { const t = min(1, max(0, u)); return t * t * (3 - 2 * t); };
const spring = (t) => (t <= 0 ? 0 : 1 - exp(-9 * t) * cos(15 * t)); // settles with a jiggle

export const loadGreetingFont = () => document.fonts?.load(`700 80px ${FONT}`).catch(() => {});
/** True while letters are appearing, so the mouth can move along. */
export const isSpeaking = (line, age) => age > START && age < START + line.word.length * LETTER + 0.5;

/**
 * @param age seconds since this line began
 * @param still no motion at all (reduced motion)
 */
export function drawGreeting(g, size, { word, color, light, life }, age, still) {
    const k = size / TEXT.w, y0 = 238;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.lineCap = g.lineJoin = 'round';
    g.font = `700 168px ${FONT}`; g.textBaseline = 'alphabetic';
    const leave = still ? 0 : smooth((age - life + CLOSE) / CLOSE), widths = [...word].map((ch) => g.measureText(ch).width + GAP);
    const letters = []; let x = (TEXT.w - widths.reduce((a, b) => a + b, 0)) / 2;
    [...word].forEach((ch, i) => {
        const w = widths[i], t = age - START - i * LETTER, s = still ? 1 : spring(t) * (1 - leave);
        if (s > 0.01) letters.push({
            ch, w, s, x: TEXT.w / 2 + (x + w / 2 - TEXT.w / 2) * (1 - leave),
            y: y0 - (still ? 0 : 60 * exp(-7 * t) * abs(cos(9 * t)) + 7 * sin(age * 4.2 - i * 0.75)),
            r: still ? 0 : (i % 2 ? 0.05 : -0.05) + 0.5 * exp(-8 * t) * (i % 2 ? 1 : -1),
        });
        x += w;
    });
    // Ink outline first, colour on top, so neighbours never cut into each other
    const each = (paint) => { for (const l of letters) { g.save(); g.translate(l.x, l.y); g.rotate(l.r); g.scale(l.s, l.s); paint(l.ch, (GAP - l.w) / 2); g.restore(); } };
    g.strokeStyle = INK; g.lineWidth = 31; each((ch, dx) => { g.strokeText(ch, dx, 0); g.strokeText(ch, dx + 4, 7); });
    const fill = g.createLinearGradient(0, -120, 0, 6); fill.addColorStop(0, light); fill.addColorStop(0.55, color);
    g.fillStyle = g.strokeStyle = fill; g.lineWidth = 9; each((ch, dx) => { g.strokeText(ch, dx, 0); g.fillText(ch, dx, 0); });
}
