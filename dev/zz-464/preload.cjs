// Moves Date.now() by KE_SHIFT_MS in every node process that loads it (the test runner, its workers, the fake core).
// The browser's clock is not touched.
const off = Number(process.env.KE_SHIFT_MS || 0);
if (off) { const real = Date.now.bind(Date); Date.now = () => real() + off; }
