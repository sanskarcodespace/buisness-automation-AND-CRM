export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    (process.env.NODE_ENV === "development" || process.env.DATABASE_URL)
  ) {
    const { startWorker } = await import("./app/lib/worker");
    startWorker();
  }
}
