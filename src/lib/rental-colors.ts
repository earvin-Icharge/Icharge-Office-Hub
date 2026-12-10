/** iCharge green, light to strong: the stronger the colour, the higher the number (owner's choice, 10 Dec 2026). */
export const GREENS = ["#c5e88a", "#a6dc4b", "#8fd220", "#5fa50e", "#2f6b0a"] as const;
export const green = (share: number) => GREENS[Math.max(0, Math.min(GREENS.length - 1, Math.ceil(Math.max(0, Math.min(1, share)) * GREENS.length) - 1))];
