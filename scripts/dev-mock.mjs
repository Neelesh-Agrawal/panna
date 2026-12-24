// Starts the dev server with fixed replies, so building the interface costs no credits.
process.env.MOCK_SARVAM = '1';
const { createServer } = await import('vite');
const server = await createServer({ server: { port: Number(process.env.PORT) || 5180, strictPort: true } });
await server.listen();
server.printUrls();
