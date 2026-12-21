/** iCharge green, light to strong: the stronger the colour, the higher the number (owner's choice, 10 Dec 2026). */
export const GREENS = ["#a9c393", "#86a96b", "#628f44", "#437822", "#2a5c08"] as const;
export const green = (share: number) => GREENS[Math.max(0, Math.min(GREENS.length - 1, Math.ceil(Math.max(0, Math.min(1, share)) * GREENS.length) - 1))];
