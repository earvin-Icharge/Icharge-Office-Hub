// Plain formatters for money, with no server code, so a page that runs in the browser can use them too (LESSONS L-057).
export const peso = (n: number, digits = 0) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
